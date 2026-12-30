// @ts-check
/* Captura da baseline fiel 1.5.3 do painel do Sobre/atualizador, isolada
   por CDP (mesma família de capturar-153-cdp.mjs): semeia runtime
   sintético com o tema pedido, lança o Electron da cópia de consulta
   com --user-data-dir temporário, abre o Sobre pelo DOM do renderer e
   fotografa o viewport + despeja o texto de #about-update sanitizado.
   A checagem de rede da fiel roda como na vida real; o estado final é o
   que estiver pintado quando ela assentar (ou o teto de espera).
   Uso:
     node scripts/capturar-153-atualizador-local.mjs <claro|escuro>
   Saídas em capturas-atualizador-local/ (fiel-sobre-<tema>.png/.txt).
   Desk da consulta: $SUMMA_REF_DESK ou a cópia f1-ref153-base. */

import {execFile} from 'node:child_process';
import {existsSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  ClienteCdp, ambienteIsoladoCaptura, caminhoBinarioElectron, derrubarArvore,
  dimensoesPng,
} from './captura-cdp.mjs';
import {
  argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica, lancarAppIsolado,
} from './isolamento-captura.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const temaNome = process.argv[2];
if (temaNome !== 'claro' && temaNome !== 'escuro') {
  throw new Error(`tema=${JSON.stringify(temaNome ?? '')}; esperado claro ou escuro`);
}
const DESK = process.env.SUMMA_REF_DESK
  ?? 'ref153';
const SAIDA = process.env.SUMMA_ATUALIZADOR_LOCAL_SAIDA
  ?? path.join(RAIZ_TAURI, 'capturas-atualizador-local');
const fakeOpencode = path.join(RAIZ_TAURI, 'testes-fakes', 'fake-opencode.mjs');

/** @param {number} ms @returns {Promise<void>} */
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Runtime sintético descartável (mesmo formato de capturar-153-cdp.mjs).
 * @param {string} runtime @param {string} tema
 */
function semearRuntime(runtime, tema) {
  const pastaCurso = path.join(runtime, 'curso-b1');
  mkdirSync(pastaCurso, {recursive: true});
  writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: runtime, piPath: '', claudePath: '', xournalPath: '',
    opencodePath: existsSync(fakeOpencode) ? fakeOpencode : '',
    courses: [{id: 'curso-b1', name: 'Cálculo ILucas', path: pastaCurso, color: '#graphite'}],
    hiddenCourses: [],
  }, null, 2)}\n`);
  const temaValor = tema === 'escuro' ? 'dark' : 'light';
  writeFileSync(path.join(runtime, 'desk.json'), `${JSON.stringify({
    theme: temaValor, chatWidth: 390, pdfSplit: 0.5, passivityNotice: true,
    releaseNotesSeen: '1.5.3',
  }, null, 2)}\n`);
  writeFileSync(path.join(runtime, 'estado.json'), `${JSON.stringify({
    theme: temaValor, chatWidth: 390, pdfSplit: 0.5, passivityNotice: true,
    pdfs: [], releaseNotesSeen: '1.5.3',
  }, null, 2)}\n`);
}

/**
 * Abre o Sobre pelo DOM: botão direto com texto Sobre, senão o menu de
 * configurações primeiro e o item Sobre em seguida. Devolve o que achou.
 * @param {ClienteCdp} cdp @returns {Promise<string>}
 */
/**
 * Abre o Sobre abrindo a tela de Configurações pela engrenagem do
 * cabeçalho e clicando o "Ver no Sobre" da linha do atualizador dela
 * (#52 fiel: o Sobre abre por cima, sem fechar as Configurações).
 * @param {ClienteCdp} cdp @returns {Promise<string>}
 */
async function abrirSobre(cdp) {
  /* Caminho direto do renderer: o motor do Sobre é o módulo
     about-update.mjs que o main já carregou; importar o mesmo
     specifier devolve a mesma instância e openAbout() roda o gesto
     do menu (diálogo + checagem) sem nenhum clique cego. */
  const viaModulo = await cdp.avaliar(`(async () => {
    try {
      const base = new URL('.', location.href).href;
      const m = await import(base + 'src/about-update.mjs');
      await m.openAbout();
      return 'openAbout-modulo';
    } catch (erro) {
      return 'falhou: ' + (erro && erro.message ? erro.message : String(erro));
    }
  })()`).catch((erro) => `falhou: ${erro.message}`);
  if (String(viaModulo).startsWith('openAbout')) return String(viaModulo);
  console.log(`sobre-via-modulo: ${viaModulo}`);
  const engrenagem = await cdp.avaliar(`(() => {
    const botao = [...document.querySelectorAll('button')].find((el) =>
      /configura|settings/i.test((el.getAttribute('aria-label') || '') + ' ' + (el.title || '')));
    if (!botao) return '';
    botao.click();
    return 'engrenagem-configuracoes';
  })()`).catch(() => '');
  for (let tentativa = 0; tentativa < 10; tentativa++) {
    await dormir(800);
    const achou = await cdp.avaliar(`(() => {
      const alvo = [...document.querySelectorAll('button, a')].find((el) =>
        (el.innerText || '').includes('Sobre') && el.offsetParent !== null);
      if (!alvo) return '';
      alvo.click();
      return 'ver-no-sobre: ' + (alvo.innerText || '').trim().slice(0, 40);
    })()`).catch(() => '');
    if (achou) return `${engrenagem} -> ${achou}`;
  }
  const visiveis = await cdp.avaliar(`[...document.querySelectorAll('button')]
    .filter((el) => el.offsetParent !== null)
    .map((el) => (el.innerText || '').trim().slice(0, 30)).filter(Boolean).slice(0, 40).join(' | ')`)
    .catch(() => '');
  console.log(`botoes-visiveis-sem-sobre: ${visiveis}`);
  return String(engrenagem);
}


async function principal() {
  const binario = caminhoBinarioElectron(DESK);
  if (!existsSync(binario)) {
    throw new Error(`Electron da fiel ausente: ${binario}; esperado a cópia de consulta com node_modules (preparar-fiel-cdp.mjs)`);
  }
  const iso = criarBaseIsolada('capturar-153-atualizador-local');
  const runtime = path.join(iso.base, `runtime-${temaNome}`);
  rmSync(runtime, {recursive: true, force: true});
  for (const sub of ['home', 'tmp', 'roaming', 'local']) {
    mkdirSync(path.join(iso.base, sub), {recursive: true});
  }
  semearRuntime(runtime, temaNome);
  const ambiente = ambienteIsoladoCaptura(iso.base);
  Object.assign(ambiente, {
    LEARNING_DESK_RUNTIME: runtime,
    LEARNING_DESK_DIR: DESK,
    SUMMA_NATIVO_RUNTIME: runtime,
    SUMMA_DESK_SUPPRESS_FIRST_RUN: '1',
  });
  if (existsSync(fakeOpencode)) {
    ambiente.LEARNING_DESK_OPENCODE = fakeOpencode;
    ambiente.SUMMA_NATIVO_FAKE_OPENCODE = fakeOpencode;
    ambiente.SUMMA_NATIVO_TUTOR_FAKE = '1';
    ambiente.FAKE_OPENCODE_LOG = path.join(runtime, 'fake-serve.jsonl');
  }
  const filho = lancarAppIsolado(iso, binario, [
    DESK, ...argumentosElectronIsolados(iso), '--lang=pt-BR', '--remote-debugging-port=0',
    '--noerrdialogs', '--disable-gpu-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
  ], {cwd: DESK, env: ambiente, detached: true, stdio: ['ignore', 'pipe', 'pipe']});

  let despejo = '';
  const acumular = (/** @type {Buffer} */ pedaco) => { despejo += String(pedaco); };
  filho.stderr.on('data', acumular);
  filho.stdout.on('data', acumular);

  try {
    const urlWs = await new Promise((resolvePromise, reject) => {
      const limite = Date.now() + 60000;
      const sonda = setInterval(() => {
        const achado = /DevTools listening on (ws:\/\/\S+)/.exec(despejo);
        if (achado) { clearInterval(sonda); resolvePromise(achado[1]); return; }
        if (filho.exitCode !== null) {
          clearInterval(sonda);
          reject(new Error(`Electron saiu com código ${filho.exitCode}; saída: ${despejo.slice(-600)}`));
          return;
        }
        if (Date.now() > limite) {
          clearInterval(sonda);
          reject(new Error(`DevTools não anunciado em 60000 ms; saída: ${despejo.slice(-600)}`));
        }
      }, 250);
    });
    const baseHttp = urlWs.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');
    let alvo;
    const limiteAlvo = Date.now() + 60000;
    while (!alvo && Date.now() < limiteAlvo) {
      const lista = await fetch(`${baseHttp}/json/list`).then((r) => r.json()).catch(() => []);
      alvo = lista.find((/** @type {any} */ t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (!alvo) await dormir(400);
    }
    if (!alvo) throw new Error('/json/list sem página; esperado alvo type=page do renderer');

    const cdp = new ClienteCdp(alvo.webSocketDebuggerUrl);
    await cdp.conectar();
    await cdp.enviar('Page.enable');
    await cdp.esperar('boot do renderer',
      `!![...document.querySelectorAll('button, .aba')].find((el) => (el.innerText || el.textContent || '').includes('Caderno'))`);
    await cdp.avaliar(`(() => {
      const b = [...document.querySelectorAll('button')].find((x) =>
        (x.innerText || '').trim() === 'Entendi' && x.offsetParent !== null);
      if (b) b.click();
      return b ? 'clicou Entendi' : 'sem aviso';
    })()`).catch(() => '');
    await dormir(800);
    /* O curso sintético só entra no DOM quando o init assenta; sonda
       até o marcador aparecer (mesmo teto do capturarViaCdp). */
    let textoDom = '';
    const limiteMarcador = Date.now() + 45000;
    while (Date.now() < limiteMarcador) {
      textoDom = String(await cdp.avaliar(`document.body ? document.body.textContent : ''`).catch(() => ''));
      if (textoDom.includes('Cálculo ILucas')) break;
      await dormir(1000);
    }
    exigirMateriaSintetica(textoDom, 'Cálculo ILucas');

    const comoAbriu = await abrirSobre(cdp);
    console.log(`sobre: ${comoAbriu || '(não achado pelo DOM)'}`);
    await cdp.esperar('diálogo Sobre aberto',
      `!!document.querySelector('#about-dialog')?.open`, 30000).catch(() => null);

    /* Assenta: a linha nasce em UpdateIdle e a checagem troca pelo
       estado final; espera um estado final nomeado (ou o teto). */
    const limiteAssentar = Date.now() + 60000;
    let textoLinha = '';
    while (Date.now() < limiteAssentar) {
      textoLinha = String(await cdp.avaliar(
        `document.querySelector('#about-update')?.innerText ?? ''`).catch(() => ''));
      if (/Atualizada\.|disponível|Não foi possível|Sem internet/.test(textoLinha)) break;
      await dormir(1000);
    }
    const lead = String(await cdp.avaliar(
      `document.querySelector('#about-lead')?.innerText ?? ''`).catch(() => ''));
    const notice = String(await cdp.avaliar(
      `document.querySelector('#update-notice')?.innerText ?? ''`).catch(() => ''));

    const png = await cdp.capturarViewport({largura: 1600, altura: 1020, dsf: 1});
    const dimensoes = dimensoesPng(png);
    if (!dimensoes) throw new Error('PNG inválido vindo do CDP; esperado captura do viewport');
    mkdirSync(SAIDA, {recursive: true});
    const caminhoPng = path.join(SAIDA, `fiel-sobre-${temaNome}.png`);
    writeFileSync(caminhoPng, png);
    const sanitizar = (/** @type {string} */ texto) => texto
      .split(iso.base).join('<BASE>').split(homedir()).join('<HOME>')
      .split(DESK).join('<DESK>');
    const caminhoTxt = path.join(SAIDA, `fiel-sobre-${temaNome}.txt`);
    writeFileSync(caminhoTxt, sanitizar([
      `tema=${temaNome} abriu=${comoAbriu}`,
      `lead: ${lead}`,
      `about-update: ${textoLinha.replace(/\n+/g, ' | ')}`,
      `update-notice: ${notice}`,
    ].join('\n')) + '\n');
    console.log(JSON.stringify({ok: true, tema: temaNome, png: caminhoPng, txt: caminhoTxt, bytes: png.length}));
  } finally {
    await derrubarArvore(filho).catch(() => null);
  }
}

const caminhoDesteArquivo = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === caminhoDesteArquivo) {
  try {
    await principal();
  } catch (erro) {
    console.error(erro instanceof Error ? (erro.stack ?? erro.message) : String(erro));
    process.exitCode = 1;
  }
}
