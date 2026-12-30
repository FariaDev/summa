// @ts-check
/* Phone par estrutural — lado PORTE (Tauri): par travado do popover com
   QR (estado waiting) e da página do telefone nos dois temas. Estende o
   fluxo de provar-tauri-b11d23phone.mjs (mesma semente mesa-limpa,
   mesmos boots LAN/loopback) com a sonda `phonepare`: clica o botão
   real `#phone-photo`, espera o popover assentar, despeja a estrutura
   nas guardadas (sonda-phonepar.kept.json) com o QR no ar; este
   roteiro decodifica, fotografa a janela e despeja a página servida a
   127.0.0.1 no viewer Electron isolado (janela 1191×763, CDP, fontes
   carregadas), como no lado fiel. Fatias phone-estados-sonda e
   phone-expired-sonda: os estados `seen`, `received`, `error` e `expired`
   usam loopback/TEST-NET-1 na costura existente `SUMMA_NATIVO_PHONE_HOST`;
   seen/received pedem o segundo despejo pelo kept `sonda-phonepar-2-pedido`
   depois do GET/POST, `error` sai pelo ramo sem QR da sonda e `expired` não
   faz GET/POST: o pedido do segundo despejo sai logo após o primeiro despejo
   e espera a ociosidade real de 600 s (LIMITE_OCIOSIDADE_MS) desligar o host
   e pintar o estado no renderer.
   Saída: capturas-phone-par-estrutural/porte-{tema}-{popover,pagina,seen,received,error,expired}.{json,png}
   Bundle: SUMMA_D23_BUNDLE_APP ou o padrão do cache compartilhado.
   Uso: node scripts/provar-tauri-phonepar.mjs [claro|escuro|ambos] [popover,pagina,seen,received,error,expired] */
import {execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {networkInterfaces} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {
  CHAVE_PEDIDO_SEGUNDO_DESPEJO, CHAVE_SEGUNDO_DESPEJO, CHAVE_SONDA_PHONEPAR,
  ESTADOS_SONDA_PHONE, HOST_PHONE_LOOPBACK, LIMITE_OCIOSIDADE_MS, b64PedidoSegundoDespejo,
  exigirUrlLoopback, hostDoSondaPhone, jpegSintetico, resolverEstadosPhonepar,
  resolverTemasPhonepar, urlDoPost, validarDespejoPhone,
} from './par-telas/phone-apoio.mjs';
import {escreverSementeMesaLimpa} from './semente-estado-travado.mjs';
import {extrairFonteDespejo} from './estrutural.mjs';
import {extrairUrlSonda} from './provar-tauri-b11d23phone.mjs';

const execFileP = promisify(execFile);
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.dirname(RAIZ_SCRIPTS);
const SAIDA = path.join(RAIZ, 'capturas-phone-par-estrutural');
const GESTOS = path.join(RAIZ_SCRIPTS, 'gestos.swift');
const ELECTRON = path.join(process.env.SUMMA153_REF_DESK || 'ref153', 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const VIEWER = path.join(RAIZ_SCRIPTS, 'phonepar-pagina-viewer.cjs');
const BUNDLE_APP = process.env.SUMMA_D23_BUNDLE_APP
  || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos/Summa.app');
const CURSO_ID = 'curso-b1';
const NOME_CURSO = 'Estudo (B.1)';
const FAKE = path.join(RAIZ, 'testes-fakes/fake-opencode.mjs');
const inicioSessao = (() => { const d = new Date(); d.setHours(5, 57, 0, 0); return d.getTime(); })();
/** @param {number} ms @returns {string} */
function rotuloDe(ms) {
  const d = new Date(ms);
  const dois = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}, ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}
const ROTULO = rotuloDe(inicioSessao);
const fonteDespejo = extrairFonteDespejo(readFileSync(path.join(RAIZ, 'casca-real/shim-boot.mjs'), 'utf8'));

/** Host forçado no porte por fase: popover=LAN (waiting), pagina/seen/received/
 *  expired=loopback, error=TEST-NET-1 (bind falha localmente, sem tráfego).
 *  @param {string} fase @param {string} lan */
export function hostDaFasePorte(fase, lan) {
  if (fase === 'popover') return lan;
  if (fase === 'pagina') return HOST_PHONE_LOOPBACK;
  return hostDoSondaPhone(fase);
}

/** @returns {string} endereço IPv4 LAN da máquina (en0 preferido). */
function enderecoLan() {
  const ifaces = networkInterfaces();
  for (const preferido of ['en0', 'en1']) {
    for (const e of ifaces[preferido] || []) {
      if ((e.family === 'IPv4' || e.family === 4) && !e.internal) return e.address;
    }
  }
  throw new Error(`endereço LAN não achado em ${JSON.stringify(Object.keys(ifaces))}; esperado um IPv4 não-interno (en0)`);
}
/** @param {number} ms @returns {Promise<void>} */
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** @param {number} pid @returns {Promise<{id: number, x: number, y: number, w: number, h: number}>} */
async function janelaDoPid(pid) {
  let ultimoErro = null;
  for (let tentativa = 0; tentativa < 20; tentativa++) {
    try {
      const {stdout} = await execFileP('/usr/bin/swift', [GESTOS, String(pid), 'janela'], {timeout: 30000});
      const [id, x, y, w, h] = stdout.trim().split(/\s+/).map(Number);
      if (id > 0) return {id, x, y, w, h};
    } catch (erroJanela) { ultimoErro = erroJanela; }
    await dormir(700);
  }
  throw new Error(`janela do pid ${pid} não apareceu em 14s: ${ultimoErro instanceof Error ? ultimoErro.message : String(ultimoErro)}`);
}

/** @param {number} pid @param {object} janela @param {string} destino @param {boolean} [jaAtivada] */
async function fotoArea(pid, janela, destino, jaAtivada = false) {
  if (!jaAtivada) {
    await execFileP('/usr/bin/swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pid)], {timeout: 30000}).catch(() => null);
    await dormir(800);
  }
  const tFoto = Date.now();
  await execFileP('/usr/sbin/screencapture', ['-l', String(/** @type {{id: number}} */ (janela).id), '-o', '-x', destino], {timeout: 30000});
  const {stdout} = await execFileP('/usr/bin/sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', destino], {timeout: 15000});
  console.log(`[foto] ${destino} em=${tFoto} delta=${Date.now() - tFoto}ms :: ${stdout.trim().split('\n').slice(1).join(' ')}`);
}

/** Cliente CDP mínimo (Runtime.evaluate) sobre o WebSocket do alvo. */
function clienteCdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let seq = 0;
  /** @type {Map<number, {res: (v: unknown) => void, rej: (e: Error) => void}>} */
  const pendentes = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    const p = pendentes.get(msg.id);
    if (p) {
      pendentes.delete(msg.id);
      if (msg.error) p.rej(new Error(JSON.stringify(msg.error))); else p.res(msg.result);
    }
  });
  const aberto = new Promise((res, rej) => {
    ws.addEventListener('open', () => res(undefined), {once: true});
    ws.addEventListener('error', () => rej(new Error('WebSocket CDP falhou ao abrir')), {once: true});
  });
  /** @type {(p: Promise<unknown>, rotulo: string) => Promise<unknown>} */
  const teto = (promessa, rotulo) => Promise.race([promessa, dormir(20000).then(() => { throw new Error(`CDP ${rotulo} estourou 20s`); })]);
  return {
    /** @param {string} expr @returns {Promise<unknown>} */
    ev: async (expr) => {
      await teto(aberto, 'não abriu o WebSocket');
      const id = ++seq;
      const promessa = teto(new Promise((res, rej) => pendentes.set(id, {res, rej})), `não respondeu a ${expr.slice(0, 60)}`);
      ws.send(JSON.stringify({id, method: 'Runtime.evaluate', params: {expression: expr, returnByValue: true, awaitPromise: true}}));
      const r = /** @type {{result?: {value?: unknown}, exceptionDetails?: unknown}} */ (await promessa);
      if (r.exceptionDetails) throw new Error(`evaluate falhou: ${JSON.stringify(r.exceptionDetails).slice(0, 300)}`);
      return r.result?.value;
    },
    fechar: () => { try { ws.close(); } catch { /* já fechado */ } },
  };
}

/** @param {number} porta @returns {Promise<string>} URL ws do alvo page */
async function alvoCdp(porta) {
  const fim = Date.now() + 180000;
  while (Date.now() < fim) {
    try {
      const lista = await (await fetch(`http://127.0.0.1:${porta}/json/list`, {signal: AbortSignal.timeout(5000)})).json();
      const alvo = lista.find((/** @type {{type?: string, webSocketDebuggerUrl?: string}} */ a) => a.type === 'page' && a.webSocketDebuggerUrl);
      if (alvo?.webSocketDebuggerUrl) return alvo.webSocketDebuggerUrl;
    } catch { /* CDP ainda não de pé */ }
    await dormir(400);
  }
  throw new Error(`CDP não apresentou a página em 180s (porta ${porta})`);
}

/**
 * Abre a página servida no viewer Electron isolado (1191×763), espera
 * fontes carregadas, despeja a estrutura via CDP e fotografa a janela
 * — o equivalente ao par Helium headless do B.11 (ausente nesta
 * máquina), mesmo método dos dois lados.
 * @param {{base: string, runtimeDir: string, homeIso: string, tmpDir: string, userDataDir: string}} iso
 * @param {string} url @param {string} perfilDir
 * @param {string} destinoPng @returns {Promise<object>}
 */
async function despejarEFotografarPagina(iso, url, perfilDir, destinoPng) {
  mkdirSync(perfilDir, {recursive: true});
  const porta = 20000 + Math.floor(Math.random() * 20000);
  /* O viewer roda também pelo lançamento isolado (HOME/TMPDIR e
     --user-data-dir sob a base; nunca o ambiente real do shell). */
  const envViewer = ambienteIsolado(iso, {PHONEPAR_URL: url, PATH: process.env.PATH || '/usr/bin:/bin:/usr/local/bin'});
  const filho = lancarAppIsolado(iso, ELECTRON, [VIEWER, `--remote-debugging-port=${porta}`, `--user-data-dir=${perfilDir}`, '-AppleShowScrollBars', 'WhenScrolling'],
    {env: envViewer, stdio: 'ignore', detached: true});
  try {
    const cliente = clienteCdp(await alvoCdp(porta));
    let despejo;
    try {
      const fim = Date.now() + 120000;
      let pronto = false;
      while (Date.now() < fim && !pronto) {
        try {
          pronto = Boolean(await cliente.ev(
            `document.readyState === 'complete' && !!document.querySelector('h1') && document.fonts.status === 'loaded' && document.fonts.check('600 18px "IBM Plex Sans"') && document.fonts.check('400 21px "STIX Two Text"')`));
        } catch { /* subindo */ }
        if (!pronto) await dormir(350);
      }
      if (!pronto) throw new Error('página do telefone não completou o carregamento no viewer em 120s');
      /* Retry: o alvo page pode aparecer antes da navegação (body ainda
         nulo) — o despejo lê document.body direto e lançaria. */
      let erroDespejo = null;
      for (let tentativa = 0; tentativa < 20 && !despejo; tentativa++) {
        try {
          /** @type {{locale?: string, linhas?: unknown[]}} */
          despejo = /** @type {{locale?: string, linhas?: unknown[]}} */ (await cliente.ev(`(${fonteDespejo})()`));
        } catch (erroAvaliar) { erroDespejo = erroAvaliar; await dormir(500); }
      }
      if (!despejo) throw new Error(`despejo da página falhou após 20 tentativas: ${erroDespejo instanceof Error ? erroDespejo.message : String(erroDespejo)}`);
      if (!Array.isArray(despejo.linhas) || !despejo.linhas.length) throw new Error(`despejo da página vazio: recebido ${despejo.linhas?.length ?? 'sem linhas'}; esperado linhas não-vazio`);
    } finally { cliente.fechar(); }
    const pid = filho.pid;
    if (!pid) throw new Error('viewer sem pid para a foto da página');
    const janela = await janelaDoPid(pid);
    await fotoArea(pid, janela, destinoPng);
    return despejo;
  } finally {
    if (filho.pid) { try { process.kill(-filho.pid, 'SIGKILL'); } catch { /* já morto */ } }
    await dormir(500);
  }
}

/** @param {{base: string, runtimeDir: string}} iso @returns {{runtime: string}} */
function semear(iso) {
  const runtime = iso.runtimeDir;
  const vault = path.join(iso.base, 'vault-sintetico');
  const pastaCurso = path.join(iso.base, 'curso-sintetico');
  mkdirSync(path.join(vault, 'Summa'), {recursive: true});
  mkdirSync(path.join(pastaCurso, 'material'), {recursive: true});
  mkdirSync(path.join(runtime, 'estudo'), {recursive: true});
  writeFileSync(path.join(runtime, 'config.json'), JSON.stringify({
    vaultPath: vault, runtimePath: runtime, opencodePath: FAKE, uiLanguage: 'pt-BR',
    courses: [{id: CURSO_ID, name: NOME_CURSO, path: pastaCurso}],
  }, null, 1));
  const mesaLimpa = escreverSementeMesaLimpa(path.join(runtime, 'estudo'));
  writeFileSync(path.join(runtime, 'estado.json'), JSON.stringify({
    theme: 'light', uiLanguage: 'pt-BR', chatWidth: 390,
    bounds: {x: 20, y: 40, width: 1191, height: 763},
    studyPlan: mesaLimpa.plano, releaseNotesSeen: '1.5.3',
  }));
  writeFileSync(path.join(runtime, 'estudo/tutor-sessoes.json'), JSON.stringify({
    counter: 2, current: 'ses_local_1',
    sessions: [{
      id: 'ses_local_1', path: 'tutor/ses_local_1',
      started: inicioSessao, label: ROTULO, preview: '', engine: 'opencode', origin: 'mesa', model: '',
    }],
  }));
  console.log(`[semente] mesa limpa: plano só marcado; revisão due=${mesaLimpa.due} (hoje=${mesaLimpa.hoje})`);
  return {runtime};
}

/** @param {import('node:child_process').ChildProcessWithoutNullStreams | null} filho */
async function derrubarFilho(filho) {
  if (!filho?.pid) return;
  try {
    const {stdout} = await execFileP('/bin/ps', ['-o', 'pid=,ppid=', '-ax'], {timeout: 15000});
    const filhos = new Map();
    for (const linha of stdout.split('\n')) {
      const m = linha.trim().match(/^(\d+)\s+(\d+)$/);
      if (m) filhos.set(Number(m[2]), Number(m[1]));
    }
    const alvos = [filho.pid];
    let achou = true;
    while (achou) {
      achou = false;
      for (const [ppid, pid] of filhos) {
        if (alvos.includes(ppid) && !alvos.includes(pid)) { alvos.push(pid); achou = true; }
      }
    }
    for (const pid of alvos) { try { process.kill(pid, 'SIGKILL'); } catch { /* já morto */ } }
  } catch { /* ps falhou: mata o filho direto abaixo */ }
  try { filho.kill('SIGKILL'); } catch { /* já morto */ }
  await dormir(800);
}

/** Decodifica o item 0 de um kept das guardadas; recusa ausente/ilegível. @param {string} arquivo @param {string} contexto */
function lerKeptDespejo(arquivo, contexto) {
  if (!existsSync(arquivo)) throw new Error(`despejo da sonda ausente: recebido sem ${arquivo}; esperado o arquivo das guardadas após ${contexto}`);
  const itens = JSON.parse(readFileSync(arquivo, 'utf8'));
  const despejo = JSON.parse(Buffer.from(String(itens?.[0]?.b64 || ''), 'base64').toString('utf8'));
  if (!String(despejo.locale || '').startsWith('pt')) throw new Error(`locale do porte ≠ pt-BR em ${contexto} (recebido: ${JSON.stringify(despejo.locale)}; despejo recusado)`);
  return despejo;
}

/**
 * Uma fase de um tema: popover (waiting, sonda despeja) ou página (viewer)
 * ou um dos estados da sonda (seen/received: GET/POST em loopback + segundo
 * despejo por pedido no kept; error: ramo sem QR da sonda; expired: segundo
 * despejo por pedido no kept sem GET/POST, esperando a ociosidade real).
 * @param {string} bin @param {string} tema @param {'popover'|'pagina'|'seen'|'received'|'error'|'expired'} fase
 * @param {{base: string, runtimeDir: string}} iso
 * @param {{runtime: string}} paths @param {string} lan
 * @returns {Promise<{url: string}>}
 */
async function fotografarTema(bin, tema, fase, iso, paths, lan) {
  const env = ambienteIsolado(iso, {
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_DIR: paths.runtime,
    SUMMA_NATIVO_LADO_PROVA: 'phonepare',
    SUMMA_NATIVO_PHONE_HOST: hostDaFasePorte(fase, lan),
    SUMMA_NATIVO_TEMA: tema,
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    SUMMA_NATIVO_FAKE_OPENCODE: FAKE,
    LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8',
    PATH: process.env.PATH || '/usr/bin:/bin:/usr/local/bin',
  });
  const ggbKept = path.join(paths.runtime, 'ggb-kept');
  for (const chave of [CHAVE_PEDIDO_SEGUNDO_DESPEJO, CHAVE_SEGUNDO_DESPEJO]) {
    rmSync(path.join(ggbKept, `${chave}.kept.json`), {force: true});
  }
  const caminhoDeskLog = path.join(paths.runtime, 'desk.log');
  const inicioDeskLog = existsSync(caminhoDeskLog) ? statSync(caminhoDeskLog).size : 0;
  const lerDeskLogNovo = () => {
    if (!existsSync(caminhoDeskLog)) return '';
    const buf = readFileSync(caminhoDeskLog);
    return buf.length > inicioDeskLog ? buf.subarray(inicioDeskLog).toString('utf8') : '';
  };
  /* -AppleLanguages (pt-BR): o WKWebView lê o locale do SO; sem isto o
     despejo sai en-GB e o par recusa (padrão b6). */
  const filho = lancarAppIsolado(iso, bin, ['-AppleLanguages', '(pt-BR)', '-AppleShowScrollBars', 'WhenScrolling'], {env, stdio: ['ignore', 'pipe', 'pipe']});
  let log = '';
  filho.stdout.on('data', (/** @type {Buffer} */ c) => { log += String(c); });
  filho.stderr.on('data', (/** @type {Buffer} */ c) => { log += String(c); });
  const saidaJson = path.join(SAIDA, `porte-${tema}-${fase}.json`);
  const saidaPng = path.join(SAIDA, `porte-${tema}-${fase}.png`);
  try {
    const esperarNoLog = async (/** @type {string} */ trecho, /** @type {string} */ rotulo, /** @type {number} */ limiteMs = 90000) => {
      const fim = Date.now() + limiteMs;
      while (Date.now() < fim) {
        const texto = lerDeskLogNovo() + log;
        if (texto.includes(trecho)) return texto;
        if (filho.exitCode !== null) break;
        await dormir(400);
      }
      const tail = lerDeskLogNovo().slice(-1500) || '(sem linhas novas no desk.log)';
      throw new Error(`timeout esperando ${rotulo} (${JSON.stringify(trecho)}); desk.log=${tail}; stdout=${log.slice(-800)}`);
    };
    const esperarGuarda = async () => {
      const textoGuarda = await esperarNoLog('guarda sintetica visivel=', 'guarda de matéria da sonda');
      try {
        exigirMateriaSintetica(textoGuarda, 'guarda sintetica visivel=sim');
      } catch (erroGuarda) {
        const linhasSonda = textoGuarda.split('\n').filter((l) => l.includes('sondaPhonePop') || l.includes('sondaPhonePar')).join('\n').slice(-2000);
        throw new Error(`${erroGuarda instanceof Error ? erroGuarda.message : String(erroGuarda)}; linhas da sonda:\n${linhasSonda}`);
      }
    };
    await esperarGuarda();
    const textoPop = await esperarNoLog('popover qr=', 'popover com QR da sonda');
    const linhaPop = textoPop.split('\n').filter((l) => l.includes('popover qr=')).pop() || '';
    console.log(`[tauri-${tema}] ${linhaPop.trim()}`);
    if (fase === 'error') {
      /* Sem QR: o endereço forçado (TEST-NET-1) falha no bind local e a
         sonda despeja o estado error pelo ramo sem QR (chave sonda-phonepar). */
      await esperarNoLog('gravado b64=', 'despejo do erro da sonda phonepare');
      const despejo = lerKeptDespejo(path.join(ggbKept, `${CHAVE_SONDA_PHONEPAR}.kept.json`), `${tema}/${fase}`);
      validarDespejoPhone('error', despejo, {lado: 'porte'});
      writeFileSync(saidaJson, `${JSON.stringify(despejo, null, 2)}\n`);
      console.log(`[tauri-${tema}] estrutura ${fase}: ${despejo.linhas?.length} linhas`);
      await dormir(1200);
      const pid = filho.pid;
      if (!pid) throw new Error('processo do porte sem pid para os gestos');
      const janela = await janelaDoPid(pid);
      await fotoArea(pid, janela, saidaPng);
      return {url: ''};
    }
    const url = extrairUrlSonda(linhaPop);
    if (!/^http:\/\//.test(url)) {
      const linhasPhone = textoPop.split('\n')
        .filter((l) => /phoneStart|phoneStop|\[phone\]|sondaPhonePop/.test(l))
        .join('\n').slice(-2000);
      throw new Error(`URL do QR inválida na sonda: recebido ${JSON.stringify(url)} (linha ${JSON.stringify(linhaPop)}); esperado url=http://<endereço>:<porta>/<token>; linhas phone:\n${linhasPhone}`);
    }
    if (fase === 'seen' || fase === 'received' || fase === 'expired') {
      exigirUrlLoopback(url);
      await esperarNoLog('gravado b64=', 'despejo inicial da sonda phonepare');
      /** @type {object|null} */
      let janelaRecebida = null;
      /** @type {number|null} */
      let pidRecebida = null;
      let tPostRecebida = 0;
      if (fase === 'received') {
        pidRecebida = filho.pid ?? null;
        if (!pidRecebida) throw new Error('processo do porte sem pid para os gestos');
        await execFileP('/usr/bin/swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pidRecebida)], {timeout: 30000}).catch(() => null);
        await dormir(800);
        janelaRecebida = await janelaDoPid(pidRecebida);
        console.log(`[foto] janela pid=${pidRecebida} ${JSON.stringify(janelaRecebida)}`);
      }
      /* expired não faz GET/POST: qualquer pedido válido chama `touch()` e
         reinicia a ociosidade de 600 s (phone.rs:613; phone-host.cjs:210-211);
         o host expira sozinho e o renderer pinta o texto de `#phone-state`. */
      if (fase !== 'expired') {
        const respGet = await fetch(url, {signal: AbortSignal.timeout(15000)});
        if (respGet.status !== 200) throw new Error(`GET loopback (${fase}): recebido HTTP ${respGet.status}; esperado 200 da página do celular`);
        await respGet.text();
        if (fase === 'received') {
          const respPost = await fetch(urlDoPost(url), {method: 'POST', headers: {'Content-Type': 'image/jpeg'}, body: jpegSintetico(), signal: AbortSignal.timeout(15000)});
          tPostRecebida = Date.now();
          const corpo = await respPost.json().catch(() => ({}));
          if (respPost.status !== 201 || corpo?.ok !== true || Number(corpo?.count) < 1) {
            throw new Error(`POST sintético (received): recebido HTTP ${respPost.status} corpo=${JSON.stringify(corpo)}; esperado 201 {ok:true,count:1}`);
          }
        }
      }
      mkdirSync(ggbKept, {recursive: true});
      const caminhoPedido = path.join(ggbKept, `${CHAVE_PEDIDO_SEGUNDO_DESPEJO}.kept.json`);
      writeFileSync(caminhoPedido, JSON.stringify([{origin: 'student', b64: b64PedidoSegundoDespejo(fase), at: Date.now()}]));
      if (fase === 'received') {
        await dormir(500);
        await fotoArea(/** @type {number} */ (pidRecebida), /** @type {object} */ (janelaRecebida), saidaPng, true);
        console.log(`[received] post=${tPostRecebida} foto=${Date.now()} delta=${Date.now() - tPostRecebida}ms`);
      }
      await esperarNoLog('gravado2 b64=', `segundo despejo da sonda phonepare (${fase})`, fase === 'expired' ? LIMITE_OCIOSIDADE_MS : 90000);
      const despejo = lerKeptDespejo(path.join(ggbKept, `${CHAVE_SEGUNDO_DESPEJO}.kept.json`), `${tema}/${fase}`);
      validarDespejoPhone(fase, despejo, {lado: 'porte'});
      writeFileSync(saidaJson, `${JSON.stringify(despejo, null, 2)}\n`);
      console.log(`[tauri-${tema}] estrutura ${fase}: ${despejo.linhas?.length} linhas`);
      rmSync(caminhoPedido, {force: true});
      rmSync(path.join(ggbKept, `${CHAVE_SEGUNDO_DESPEJO}.kept.json`), {force: true});
      if (fase !== 'received') {
        await dormir(1200);
        const pid = filho.pid;
        if (!pid) throw new Error('processo do porte sem pid para os gestos');
        const janela = await janelaDoPid(pid);
        await fotoArea(pid, janela, saidaPng);
      }
      return {url};
    }
    /* Só a fase popover precisa do despejo da sonda; a fase página usa
       a URL e despeja no Helium — esperar o fim ali só gastaria tempo. */
    if (fase === 'popover') {
      await esperarNoLog('gravado b64=', 'despejo da sonda phonepare');
      const despejo = lerKeptDespejo(path.join(ggbKept, `${CHAVE_SONDA_PHONEPAR}.kept.json`), `${tema}/${fase}`);
      writeFileSync(saidaJson, `${JSON.stringify(despejo, null, 2)}\n`);
      console.log(`[tauri-${tema}] estrutura popover: ${despejo.linhas?.length} linhas`);
      await dormir(1200);
      const pid = filho.pid;
      if (!pid) throw new Error('processo do porte sem pid para os gestos');
      const janela = await janelaDoPid(pid);
      await fotoArea(pid, janela, saidaPng);
      console.log(`[tauri-${tema}] janela principal: ${JSON.stringify(janela)}`);
    } else {
      if (!url.startsWith('http://127.0.0.1:')) throw new Error(`URL da fase página fora do loopback: recebido ${JSON.stringify(url)}; esperado http://127.0.0.1:<porta>/<token>`);
      const despejoPag = await despejarEFotografarPagina(iso, url, path.join(iso.base, `viewer-${tema}`), saidaPng);
      writeFileSync(saidaJson, `${JSON.stringify(despejoPag, null, 2)}\n`);
      console.log(`[tauri-${tema}] estrutura pagina (viewer): ${despejoPag.linhas?.length} linhas`);
    }
    return {url};
  } finally {
    await derrubarFilho(/** @type {import('node:child_process').ChildProcessWithoutNullStreams} */ (filho));
  }
}

async function principal() {
  const binOrigem = path.join(BUNDLE_APP, 'Contents/MacOS/summa-nativo-tauri');
  if (!existsSync(binOrigem)) throw new Error(`bundle do porte ausente: ${binOrigem} esperado; recebido: sem o binário — build via scripts/build-macos-assinado.sh direto antes da captura`);
  if (!existsSync(ELECTRON)) throw new Error(`Electron do viewer ausente: ${ELECTRON} esperado; recebido: sem o binário`);
  let temas;
  let estados;
  try {
    temas = resolverTemasPhonepar(process.argv[2] || 'ambos');
    estados = resolverEstadosPhonepar(process.argv[3]);
  } catch (erro) {
    console.error(erro instanceof Error ? erro.message : String(erro));
    process.exit(2);
  }
  const lan = enderecoLan();
  const iso = criarBaseIsolada('provar-tauri-phonepar');
  const paths = semear(iso);
  conferirSementeSintetica(paths.runtime, NOME_CURSO);
  const app = path.join(iso.base, 'bundle-meu.app');
  cpSync(BUNDLE_APP, app, {recursive: true});
  const bin = path.join(app, 'Contents/MacOS/summa-nativo-tauri');
  console.log(`[isolamento] base=${iso.base} casca=${paths.runtime} lan=${lan} (temporários, apagados no fim)`);
  mkdirSync(SAIDA, {recursive: true});
  try {
    for (const tema of temas) {
      if (estados.includes('popover')) await fotografarTema(bin, tema, 'popover', iso, paths, lan);
      if (estados.includes('pagina')) {
        const {url} = await fotografarTema(bin, tema, 'pagina', iso, paths, lan);
        console.log(`[tauri-${tema}] página aberta de ${url}`);
      }
      for (const estado of ESTADOS_SONDA_PHONE) {
        if (estados.includes(estado)) await fotografarTema(bin, tema, estado, iso, paths, lan);
      }
    }
  } finally {
    rmSync(iso.base, {recursive: true, force: true});
    console.log('[isolamento] bases e cópia do bundle apagadas');
  }
}

const ehRoteiroPrincipal = !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (ehRoteiroPrincipal) {
  principal().catch((erro) => {
    console.error(`ERRO provar-tauri-phonepar: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exit(1);
  });
}
