// @ts-check
/* A janela escondida do material, de verdade: `material-print.html` montada
   pelo Vite (a mesma entrada do app) e aberta num Chrome sem tela, dirigido
   por CDP. `gerar` faz o papel do `material_pdf.rs`: dispara
   `__summaGerarMaterialPdf`, espera `__summaMaterialResultado`, traduz o
   transbordo em `OVERFLOW` e imprime o PDF, como no Windows e no Linux. O
   corte de folhas do macOS é medido à parte, por `__summaMedirFolhas`. */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const esperar = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/** O Chrome ou Chromium da máquina, ou `null`. `SUMMA_CHROME` manda. */
export function acharChrome() {
  const windows = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]
    .filter(Boolean).flatMap((base) => [`${base}\\Google\\Chrome\\Application\\chrome.exe`, `${base}\\Microsoft\\Edge\\Application\\msedge.exe`]);
  return [process.env.SUMMA_CHROME, '/opt/pw-browsers/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', ...windows]
    .find((caminho) => caminho && fs.existsSync(caminho)) || null;
}

/** Monta só a página de impressão. O `casca-real/` importa `../../node_modules`
 * como no app, onde o `vite.config.js` faz o mesmo desvio. */
async function montarPagina(/** @type {string} */ saida) {
  const {build} = await import('vite');
  await build({
    configFile: false, root: RAIZ, logLevel: 'silent', publicDir: false, base: './',
    build: {outDir: saida, emptyOutDir: true, target: 'es2022', minify: false, modulePreload: {polyfill: false},
      rollupOptions: {input: path.join(RAIZ, 'material-print.html')}},
    plugins: [{
      name: 'node-modules-do-porte', enforce: 'pre',
      async resolveId(origem, importador, opcoes) {
        if (!origem.startsWith('.') || !origem.includes('node_modules/')) return null;
        const resto = origem.slice(origem.indexOf('node_modules/') + 'node_modules/'.length);
        return this.resolve(path.join(RAIZ, 'node_modules', resto), importador, {...opcoes, skipSelf: true});
      },
    }],
  });
}

const TIPOS = /** @type {Record<string, string>} */ ({'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2'});

/** Sobe o servidor, o Chrome e uma aba. */
export async function abrirImpressora() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'impressao-material-'));
  const dist = path.join(temp, 'dist');
  await montarPagina(dist);
  const servidor = http.createServer((req, res) => {
    const arquivo = path.join(dist, decodeURIComponent(String(req.url).split('?')[0]));
    if (!arquivo.startsWith(dist) || !fs.existsSync(arquivo)) { res.writeHead(404).end(); return; }
    res.writeHead(200, {'content-type': TIPOS[path.extname(arquivo)] || 'application/octet-stream'}).end(fs.readFileSync(arquivo));
  });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', () => r(null)));
  const url = `http://127.0.0.1:${/** @type {any} */ (servidor.address()).port}/material-print.html`;

  const perfil = path.join(temp, 'perfil');
  const chrome = spawn(/** @type {string} */ (acharChrome()), ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, 'about:blank'], {stdio: 'ignore'});
  const saiu = new Promise((r) => chrome.once('exit', r));
  const portaEm = path.join(perfil, 'DevToolsActivePort');
  const fim = Date.now() + 30000;
  while (!(fs.existsSync(portaEm) && fs.readFileSync(portaEm, 'utf8').includes('\n'))) {
    if (Date.now() > fim) { chrome.kill(); throw new Error('o Chrome não abriu a porta de depuração em 30 s'); }
    await esperar(50);
  }
  const porta = fs.readFileSync(portaEm, 'utf8').split('\n')[0];
  const abas = /** @type {any[]} */ (await (await fetch(`http://127.0.0.1:${porta}/json/list`)).json());
  const ws = new WebSocket(abas.find((a) => a.type === 'page').webSocketDebuggerUrl);
  await new Promise((ok, erro) => { ws.onopen = () => ok(null); ws.onerror = erro; });
  let serie = 0;
  /** @type {Map<number, {ok: (v: any) => void, erro: (e: Error) => void}>} */
  const pendentes = new Map();
  ws.onmessage = (evento) => {
    const m = JSON.parse(String(evento.data));
    const p = pendentes.get(m.id);
    if (!p) return;
    pendentes.delete(m.id);
    if (m.error) p.erro(new Error(m.error.message)); else p.ok(m.result);
  };
  const cdp = (/** @type {string} */ method, /** @type {any} */ params = {}) => new Promise((ok, erro) => {
    pendentes.set(++serie, {ok, erro});
    ws.send(JSON.stringify({id: serie, method, params}));
  });
  const avaliar = async (/** @type {string} */ expression) => {
    const r = /** @type {any} */ (await cdp('Runtime.evaluate', {expression, returnByValue: true}));
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const ate = async (/** @type {string} */ expression, /** @type {string} */ oque) => {
    for (const limite = Date.now() + 30000; Date.now() < limite; await esperar(30)) {
      const valor = await avaliar(expression).catch(() => null);
      if (valor) return valor;
    }
    throw new Error(`a página de impressão não entregou ${oque} em 30 s`);
  };
  await cdp('Emulation.setDeviceMetricsOverride', {width: 794, height: 1123, deviceScaleFactor: 1, mobile: false});

  /** Uma janela nova, como a que o Rust abre para cada material. */
  async function abrir() {
    await cdp('Page.navigate', {url: 'about:blank'});
    await cdp('Page.navigate', {url});
    await ate("location.href.endsWith('material-print.html') && window.__summaMaterialPronto === true", 'o módulo');
  }
  /** Dispara o render na página aberta e devolve o que ela publicou. */
  async function renderizar(/** @type {any} */ carga) {
    await avaliar(`window.__summaGerarMaterialPdf(${JSON.stringify(carga)}); 0`);
    return JSON.parse(await ate('window.__summaMaterialResultado', 'o resultado'));
  }
  /** O retorno de `casca_material_gerar_pdf` para os argumentos do shim. */
  async function gerar(/** @type {any} */ a) {
    await abrir();
    const r = await renderizar({title: a.titulo, markdown: a.markdown, model: a.modelo,
      options: a.opcoesJson ? JSON.parse(a.opcoesJson) : null, context: a.contexto});
    if (r.ok !== true) return r;
    if (r.transbordos.length) return {ok: false, codigo: 'OVERFLOW', diagnosticos: r.diagnosticos, transbordos: r.transbordos};
    const pdf = /** @type {any} */ (await cdp('Page.printToPDF', {preferCSSPageSize: true, printBackground: true}));
    return {...r, pdfBase64: pdf.data};
  }
  async function fechar() {
    /* `Browser.close` leva junto os processos filhos, que ainda escrevem no
       perfil; o sinal é a reserva. */
    cdp('Browser.close').catch(() => {});
    const teimoso = setTimeout(() => chrome.kill('SIGKILL'), 5000);
    await saiu;
    clearTimeout(teimoso);
    ws.close();
    servidor.closeAllConnections?.();
    servidor.close();
    /* Pasta temporária que um filho atrasado segura não pode reprovar o teste. */
    try { fs.rmSync(temp, {recursive: true, force: true, maxRetries: 5, retryDelay: 100}); } catch { /* fica no tmp */ }
  }
  return {abrir, renderizar, gerar, avaliar, fechar};
}

/** O texto de cada folha de um PDF, com os espaços reduzidos a um. */
export async function textoDasFolhas(/** @type {string} */ base64) {
  const pdfjs = await import(pathToFileURL(path.join(RAIZ, 'node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href);
  const tarefa = pdfjs.getDocument({data: new Uint8Array(Buffer.from(base64, 'base64')), verbosity: 0});
  const doc = await tarefa.promise;
  const folhas = [];
  for (let i = 1; i <= doc.numPages; i += 1) {
    const conteudo = await (await doc.getPage(i)).getTextContent();
    folhas.push(conteudo.items.map((/** @type {any} */ item) => item.str + (item.hasEOL ? ' ' : '')).join('').replace(/\s+/g, ' ').trim());
  }
  await tarefa.destroy();
  return folhas;
}
