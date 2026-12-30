// @ts-check
/* Par de rolagem do popover de modelos (fatia opencode-popover-rolagem),
   lado fiel 1.5.3: Electron do ref153 (só leitura) com --user-data-dir
   temporário, runtime sintético pt-BR (curso sem PDF, bounds 1100x700) e
   XDG apontando para a CÓPIA do login (nunca os reais). Trava o chip no
   modelo grátis de custo zero provado, abre o popover com clique de mouse
   real (sem o anel de foco do `.click()` detail=0) e, para cada posição
   (topo, y1200, y2400, y3600, fim), lê scrollTop/scrollHeight/clientHeight,
   despeja a estrutura no formato da varredura e fotografa a janela. Uso:
   node scripts/capturar-153-opencode-popover-rolagem.mjs \
     --copia <pasta xdg da fiel> --saida <dir> [--tema claro|escuro] [--base <dir>]
   Fora do CI (rede + login copiado); nunca imprime segredo. */
import {copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {execFile} from 'node:child_process';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada,
  exigirMateriaSintetica, encerrarOpencodeServeDaBaseSincrono, exigirSemServeSobrevivente,
  registrarRaizDaProva,
} from './isolamento-captura.mjs';
import {extrairFonteDespejo} from './estrutural.mjs';
import {POSICOES_ROLAGEM, lerModeloGratisDaProva} from './modelos-rolagem.mjs';
import {medirTextoLinhasModelos} from '../casca-real/modelos-rolagem-shim.mjs';

const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const REF_DESK = process.env.SUMMA153_REF_DESK || 'ref153';
const BINARIO_ELECTRON = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const CURSO = 'Curso sintético — opencode real';
const BOUNDS = {x: 40, y: 50, width: 1100, height: 700};

const argv = process.argv.slice(2);
/** @param {string} nome @returns {string} */
const valor = (nome) => (argv.includes(nome) ? argv[argv.indexOf(nome) + 1] : '');
const copia = valor('--copia');
const saida = valor('--saida');
const tema = valor('--tema') === 'escuro' ? 'escuro' : 'claro';
if (!copia || !saida) throw new Error('uso: --copia <pasta xdg> --saida <dir> --prova <custo-zero.json> [--tema claro|escuro] [--base <dir>]');
if (!existsSync(BINARIO_ELECTRON)) throw new Error(`Electron da fiel não achado em ${BINARIO_ELECTRON}`);
mkdirSync(saida, {recursive: true});
const modeloProva = lerModeloGratisDaProva(valor('--prova') || path.join(saida, 'custo-zero.json'));
const MODELO_GRATIS = modeloProva.modelo;
const CHAVE_GRATIS = modeloProva.chave;
const NOME_GRATIS = modeloProva.nome;
console.log(`modelo grátis da prova de custo zero: ${MODELO_GRATIS} (${NOME_GRATIS})`);
const base = valor('--base') || path.join(saida, `iso-fiel-rolagem-${tema}`);
const iso = criarBaseIsolada('opencode-rolagem-fiel', base);
const xdgDataCopia = path.join(copia, 'xdg-data');
const xdgConfigCopia = path.join(copia, 'xdg-config');
writeFileSync(path.join(saida, `meta-fiel-${tema}.json`),
  `${JSON.stringify({base: iso.base, runtime: path.join(iso.base, 'runtime153'), xdgData: xdgDataCopia, xdgConfig: xdgConfigCopia}, null, 2)}\n`);
registrarRaizDaProva(iso, xdgDataCopia);
registrarRaizDaProva(iso, xdgConfigCopia);
const RUNTIME = path.join(iso.base, 'runtime153');
const BINARIO_OPENCODE_REAL = path.join(process.env.HOME || '', '.opencode/bin/opencode');
if (!existsSync(BINARIO_OPENCODE_REAL)) throw new Error(`OpenCode real não achado em ${BINARIO_OPENCODE_REAL}`);

function semearRuntime() {
  const pastaCurso = path.join(RUNTIME, 'Estudo (B.1)');
  mkdirSync(path.join(RUNTIME, 'config'), {recursive: true});
  mkdirSync(pastaCurso, {recursive: true});
  mkdirSync(path.join(RUNTIME, 'home'), {recursive: true});
  mkdirSync(path.join(RUNTIME, 'tmp'), {recursive: true});
  const cursoId = 'curso-opencode-real';
  const config = {
    vaultPath: RUNTIME, opencodePath: BINARIO_OPENCODE_REAL,
    courses: [{
      id: cursoId, name: CURSO, path: pastaCurso, folder: pastaCurso, workspaceId: cursoId,
      live: {structure: [{id: 'leitura-1', label: 'Enunciado', type: 'pdf'}]},
    }],
    desk: {panels: {[cursoId]: [{label: 'Formulário & apoio', toggle: 'Formulário'}]}},
  };
  writeFileSync(path.join(RUNTIME, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
  const conversations = createRequire(path.join(REF_DESK, 'package.json'))('./src/agents/conversations.cjs');
  const sessao = conversations.createNativeConversation({runtime: RUNTIME, courseId: cursoId, engine: 'opencode'});
  const desk = {
    courseId: cursoId, session: sessao,
    courseStates: {[cursoId]: {session: sessao, sessions: [{path: sessao}]}},
    theme: tema === 'escuro' ? 'dark' : 'light',
    uiLanguage: 'pt-BR',
    state: {releaseNotesSeen: '1.5.3'},
    bounds: BOUNDS, pdfs: [],
  };
  writeFileSync(path.join(RUNTIME, 'desk.json'), `${JSON.stringify(desk, null, 2)}\n`);
  writeFileSync(path.join(RUNTIME, 'estado.json'),
    `${JSON.stringify({theme: desk.theme, uiLanguage: 'pt-BR', bounds: BOUNDS, releaseNotesSeen: '1.5.3'}, null, 2)}\n`);
}
semearRuntime();
const ambiente = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: RUNTIME,
  LEARNING_DESK_OPENCODE: BINARIO_OPENCODE_REAL,
  LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8',
  OPENCODE_DISABLE_AUTOUPDATE: '1', SUMMA_NATIVO_TUTOR_FAKE: '0',
});
ambiente.XDG_DATA_HOME = xdgDataCopia;
ambiente.XDG_CONFIG_HOME = xdgConfigCopia;
for (const k of Object.keys(ambiente)) {
  if (/^(OPENAI_API_KEY|OPENCODE_(API_KEY|CONFIG|CONFIG_DIR|CONFIG_CONTENT|MODELS_PATH|MODELS_URL|SERVER_PASSWORD|PASSWORD)|SUMMA_NATIVO_FAKE_OPENCODE)$/i.test(k)) delete ambiente[k];
}
delete ambiente.ELECTRON_RUN_AS_NODE;
const zenProva = valor('--zen');
if (zenProva) {
  const zenAbs = path.resolve(zenProva);
  if (!existsSync(zenAbs)) throw new Error(`--zen: arquivo ${zenAbs} ausente; esperado resposta gravada {data:[{id}]}`);
  const patchFonte = [
    "const fs = require('node:fs');",
    "const original = globalThis.fetch;",
    "globalThis.fetch = function(input, init) {",
    "  const url = typeof input === 'string' ? input : (input && input.url) || '';",
    "  if (/^https:\\/\\/opencode\\.ai\\/inference\\/v1\\/models(?:[?#]|$)/.test(url)) {",
    "    const arquivo = process.env.SUMMA_NATIVO_ZEN_PROVA || '';",
    "    const corpo = fs.readFileSync(arquivo, 'utf8');",
    "    return Promise.resolve(new Response(corpo, {status: 200, headers: {'content-type': 'application/json'}}));",
    "  }",
    "  return original.call(this, input, init);",
    "};",
    "",
  ].join('\n');
  const patch = path.join(tmpdir(), `opencode-zen-fetch-prova-${process.pid}.cjs`);
  writeFileSync(patch, patchFonte);
  ambiente.NODE_OPTIONS = `${ambiente.NODE_OPTIONS || ''} --require ${patch}`.trim();
  ambiente.SUMMA_NATIVO_ZEN_PROVA = zenAbs;
  console.log(`zen prova: ${zenAbs} (mesma resposta gravada para fiel e porte)`);
}

/** Cliente CDP mínimo (padrão capturar-153-opencode-estrutural). */
class ClienteCdp {
  /** @param {string} url ws do alvo */
  constructor(url) {
    this.ws = new WebSocket(url);
    this.sequencia = 0;
    /** @type {Map<number, {resolve: (v: any) => void, reject: (e: Error) => void}>} */
    this.pendentes = new Map();
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pendentes.has(msg.id)) {
        const pendente = this.pendentes.get(msg.id);
        this.pendentes.delete(msg.id);
        if (msg.error) pendente.reject(new Error(`CDP ${msg.error.message}`));
        else pendente.resolve(msg.result);
      }
    });
  }
  /** @returns {Promise<void>} */
  conectar() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(), {once: true});
      this.ws.addEventListener('error', () => reject(new Error('CDP: websocket falhou ao abrir')), {once: true});
    });
  }
  /**
   * @param {string} metodo @param {Record<string, unknown>} [params]
   * @param {number} [timeoutMs]
   * @returns {Promise<any>}
   */
  enviar(metodo, params = {}, timeoutMs = 180000) {
    const id = ++this.sequencia;
    const promessa = new Promise((resolve, reject) => {
      this.pendentes.set(id, {resolve, reject});
      setTimeout(() => {
        if (this.pendentes.delete(id)) reject(new Error(`CDP ${metodo} sem resposta em ${Math.round(timeoutMs / 1000)} s`));
      }, timeoutMs).unref?.();
    });
    this.ws.send(JSON.stringify({id, method: metodo, params}));
    return promessa;
  }
  /**
   * @param {string} expressao @param {number} [timeoutMs]
   * @returns {Promise<any>}
   */
  async avaliar(expressao, timeoutMs = 180000) {
    const resultado = await this.enviar('Runtime.evaluate', {expression: expressao, returnByValue: true, awaitPromise: true}, timeoutMs);
    if (resultado?.exceptionDetails) throw new Error(`CDP avaliar: ${resultado.exceptionDetails.text || JSON.stringify(resultado.exceptionDetails)}`);
    return resultado?.result?.value;
  }
  /**
   * @param {string} nome @param {string} expressao @param {number} timeoutMs
   * @returns {Promise<any>}
   */
  async esperar(nome, expressao, timeoutMs = 180000) {
    const limite = Date.now() + timeoutMs;
    for (;;) {
      try { const v = await this.avaliar(expressao); if (v) return v; } catch { /* alvo subindo */ }
      if (Date.now() > limite) throw new Error(`CDP: tempo esgotado esperando ${nome}`);
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  fechar() { try { this.ws.close(); } catch { /* já fechou */ } }
}
/** @param {number} pid @returns {Promise<string>} */
function idDaJanela(pid) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], (erro, texto) => {
      const wid = String(texto).trim().split(/\s+/)[0];
      if (erro || !wid) reject(new Error('janela.swift não achou janela do pid'));
      else resolve(wid);
    });
  });
}
/** @param {number} pid @returns {Promise<void>} */
async function afastarPonteiro(pid) {
  await new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), 'moveabs', '5', '5'], () => resolve(undefined));
  });
}
/**
 * Clique de mouse real pelo CDP (detail=1), como o gesto da pessoa: evita
 * o anel de foco que o `.click()` programático (detail=0) pinta na busca.
 * @param {ClienteCdp} cdp @param {string} seletor @returns {Promise<void>}
 */
async function clicarComMouse(cdp, seletor) {
  const ponto = await cdp.avaliar(`(() => {
    const el = document.querySelector(${JSON.stringify(seletor)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {x: r.left + r.width / 2, y: r.top + r.height / 2};
  })()`);
  if (!ponto) throw new Error(`CDP: elemento ${seletor} ausente para o clique de mouse`);
  await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseMoved', x: ponto.x, y: ponto.y});
  await cdp.enviar('Input.dispatchMouseEvent', {type: 'mousePressed', x: ponto.x, y: ponto.y, button: 'left', clickCount: 1});
  await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseReleased', x: ponto.x, y: ponto.y, button: 'left', clickCount: 1});
}
/**
 * @param {number} pid @param {string} destinoPng @returns {Promise<void>}
 */
async function capturarJanela(pid, destinoPng) {
  const wid = await idDaJanela(pid);
  await new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pid)], () => resolve(undefined));
  });
  await new Promise((resolve, reject) => {
    execFile('screencapture', ['-x', '-o', '-l', wid, destinoPng], (erro) => (erro ? reject(erro) : resolve(undefined)));
  });
  console.log(`foto: ${destinoPng}`);
}
/** @param {ClienteCdp} cdp */
async function dispensarNovidades(cdp) {
  for (let rodada = 0; rodada < 3; rodada++) {
    const resto = await cdp.avaliar(`(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Entendi' && x.getClientRects().length > 0);
      if (!b) return 'ausente';
      b.click();
      return 'dispensado';
    })()`).catch(() => 'erro');
    console.log(`novidades: ${resto}`);
    if (resto !== 'dispensado') break;
    await new Promise((r) => setTimeout(r, 800));
  }
}
/**
 * @returns {Promise<{filho: import('node:child_process').ChildProcess, cdp: ClienteCdp}>}
 */
async function subir() {
  const filho = lancarAppIsolado(iso, BINARIO_ELECTRON,
    [REF_DESK, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR'],
    {cwd: REF_DESK, env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
  let devtools = '';
  filho.stderr?.on('data', (/** @type {Buffer} */ pedaco) => { devtools += String(pedaco); });
  filho.on('exit', (codigo, sinal) => {
    writeFileSync(path.join(saida, `fiel-${tema}-rolagem.log`), `codigo=${codigo} sinal=${sinal}\n${devtools.slice(-3000)}`);
  });
  const wsDevtools = await new Promise((resolve, reject) => {
    const limite = Date.now() + 240000;
    const sondar = setInterval(() => {
      const achado = /DevTools listening on (ws:\/\/\S+)/.exec(devtools);
      if (achado) { clearInterval(sondar); resolve(achado[1]); return; }
      if (Date.now() > limite) { clearInterval(sondar); reject(new Error(`CDP: DevTools não anunciou; stderr: ${devtools.slice(-400)}`)); }
    }, 300);
  });
  const baseHttp = wsDevtools.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');
  const alvoPrincipal = await (async () => {
    const limite = Date.now() + 240000;
    for (;;) {
      const lista = await fetch(`${baseHttp}/json/list`).then((r) => r.json()).catch(() => []);
      const achado = lista.find((/** @type {{type: string, title?: string}} */ t) => t.type === 'page' && /Summa/.test(t.title || ''));
      if (achado) return achado;
      if (Date.now() > limite) throw new Error('CDP: página principal não apareceu');
      await new Promise((r) => setTimeout(r, 500));
    }
  })();
  const cdp = new ClienteCdp(alvoPrincipal.webSocketDebuggerUrl);
  await cdp.conectar();
  await cdp.esperar('shell da fiel', `!!document.querySelector('#settings-dialog')`, 240000);
  const textoShell = String(await cdp.esperar('matéria sintética no cabeçalho',
    `document.body && document.body.textContent.includes(${JSON.stringify(CURSO)}) ? document.body.textContent : ''`, 180000));
  exigirMateriaSintetica(textoShell, CURSO);
  await dispensarNovidades(cdp);
  if (typeof filho.pid !== 'number') throw new Error('filho Electron sem pid');
  return {filho, cdp};
}
/**
 * @param {import('node:child_process').ChildProcess} filho @param {ClienteCdp} cdp
 */
async function derrubar(filho, cdp) {
  cdp.fechar();
  const raizes = [iso.base, iso.homeIso, xdgDataCopia, xdgConfigCopia, RUNTIME];
  encerrarOpencodeServeDaBaseSincrono(raizes);
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await new Promise((resolve) => {
    const limite = Date.now() + 10000;
    const sondar = setInterval(() => {
      if (filho.exitCode !== null || Date.now() > limite) { clearInterval(sondar); resolve(undefined); }
    }, 200);
  });
  if (filho.exitCode === null) filho.kill('SIGKILL');
  encerrarOpencodeServeDaBaseSincrono(raizes);
  exigirSemServeSobrevivente(raizes);
  console.log('fechado: Electron encerrado e nenhum serve da base vivo');
}
/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * O serve do OpenCode na cópia pode demorar mais que o teto do boot da fiel
 * sob disco lento e o connect inicial cai em "Tutor sem resposta". Reabre o
 * popover e usa o botão real "Chamar o tutor" (`#model-pop-connect`), que
 * chama o connect do renderer já com o host quente, até o link ficar online.
 * @param {ClienteCdp} cdp @returns {Promise<boolean>}
 */
async function garantirTutorOnline(cdp) {
  for (let rodada = 1; rodada <= 6; rodada++) {
    const estado = await cdp.avaliar(`(() => {
      const chip = document.querySelector('.mi-model')?.textContent || '';
      const pop = document.querySelector('#model-pop');
      const nota = document.querySelector('#model-pop-connect');
      return {chip, popFechado: !pop || pop.hidden,
        notaVisivel: !!nota && !nota.hidden && nota.getClientRects().length > 0};
    })()`);
    console.log(`tutor estado ${rodada}: chip=${JSON.stringify(estado.chip)} popFechado=${estado.popFechado} notaVisivel=${estado.notaVisivel}`);
    if (estado.chip && !/Tutor sem resposta|Chamando o tutor/i.test(estado.chip)) return true;
    if (estado.popFechado) {
      await cdp.avaliar(`document.querySelector('#model-indicator')?.click()`);
      await esperar(900);
    }
    const clicou = await cdp.avaliar(`(() => {
      const b = document.querySelector('#model-pop-connect');
      if (!b || b.hidden || !b.getClientRects().length) return 'sem-botao';
      b.click();
      return 'clicou';
    })()`);
    console.log(`reconectar tutor rodada ${rodada}: ${clicou}`);
    const limite = Date.now() + 120000;
    while (Date.now() < limite) {
      await esperar(2000);
      const chip = String(await cdp.avaliar(`document.querySelector('.mi-model')?.textContent || ''`).catch(() => ''));
      if (chip && !/Tutor sem resposta|Chamando o tutor/i.test(chip)) {
        console.log(`chip online: ${JSON.stringify(chip)}`);
        return true;
      }
    }
  }
  return false;
}

let atual;
try {
  const fonteShim = readFileSync(path.join(RAIZ_SCRIPTS, '..', 'casca-real', 'shim-boot.mjs'), 'utf8');
  atual = await subir();
  const pid = /** @type {number} */ (atual.filho.pid);
  await afastarPonteiro(pid);
  /* Espera o voo de connect do boot da fiel assentar (sucesso ou erro) antes
     de reabrir o link, para não disputar com o connect inicial. */
  await atual.cdp.esperar('connect inicial da fiel assentar',
    `(() => {
       const chip = document.querySelector('.mi-model')?.textContent || '';
       const chamando = document.body?.innerText?.includes('Chamando o tutor') ?? false;
       return !chamando && chip.length > 0 && !/Chamando o tutor/i.test(chip);
     })()`, 300000);
  if (!await garantirTutorOnline(atual.cdp)) {
    throw new Error('tutor da fiel não ficou online após reabrir o link pelo botão real');
  }
  /* Connect: espera o catálogo aquecer e estabilizar (4 leituras iguais). */
  let modelos = [];
  let anterior = -1;
  let leiturasIguais = 0;
  const limiteConnect = Date.now() + 420000;
  for (;;) {
    const chat = await atual.cdp.avaliar(`window.desk.connect()`, 180000).catch(() => null);
    const lista = Array.isArray(chat?.models) ? chat.models : [];
    if (lista.length > 0 && lista.length === anterior) {
      leiturasIguais += 1;
      modelos = lista;
      if (leiturasIguais >= 4) break;
    } else {
      leiturasIguais = 0;
    }
    anterior = lista.length;
    console.log(`connect: ${lista.length} modelos (leitura igual ${leiturasIguais}/4)`);
    if (Date.now() > limiteConnect) throw new Error(`connect não estabilizou em 420 s (última contagem: ${anterior})`);
    await esperar(4000);
  }
  const gratisNaLista = modelos.some((/** @type {{id: string, provider: string}} */ m) => `${m.provider}/${m.id}` === MODELO_GRATIS);
  const porProvedor = {};
  for (const m of modelos) porProvedor[m.provider] = (porProvedor[m.provider] || 0) + 1;
  writeFileSync(path.join(saida, `fiel-${tema}-modelos.json`), JSON.stringify(modelos.map(
    (/** @type {{id: string, provider: string, name?: string}} */ m) => ({provider: m.provider, id: m.id, name: m.name ?? null})), null, 2));
  const chatFinal = await atual.cdp.avaliar(`window.desk.connect()`, 180000);
  writeFileSync(path.join(saida, `fiel-${tema}-connect.json`), JSON.stringify({
    stateModel: chatFinal?.state?.model ?? null,
    sessions: (Array.isArray(chatFinal?.sessions) ? chatFinal.sessions : []).map(
      (/** @type {{label?: string, title?: string}} */ s) => ({label: s.label ?? null, title: s.title ?? null})),
    modelsCount: modelos.length, provedores: porProvedor, gratisNaLista,
  }, null, 2));
  console.log(`connect: ${modelos.length} modelos em ${Object.keys(porProvedor).length} provedores ${JSON.stringify(porProvedor)}; grátis presente: ${gratisNaLista}`);
  /* Estado travado: pick do modelo grátis pelo caminho de UI (o clique
     repinta o chip via updateSettings), como na fiel do par estrutural. */
  let chipResolveu = false;
  for (let rodada = 1; rodada <= 5 && !chipResolveu; rodada++) {
    if (!await garantirTutorOnline(atual.cdp)) {
      console.log(`rodada ${rodada}: tutor ainda offline; nova tentativa`);
    }
    const popFechado = await atual.cdp.avaliar(
      `(() => { const pop = document.querySelector('#model-pop'); return !pop || pop.hidden; })()`).catch(() => true);
    if (popFechado) await atual.cdp.avaliar(`document.querySelector('#model-indicator')?.click()`);
    let itensLista = 0;
    let leiturasIguaisLista = 0;
    const limiteLista = Date.now() + 180000;
    for (;;) {
      const n = Number(await atual.cdp.avaliar(
        `document.querySelector('#model-pop')?.querySelectorAll('[role="option"][data-row]').length || 0`).catch(() => 0));
      if (n > 0 && n === itensLista) {
        leiturasIguaisLista += 1;
        if (leiturasIguaisLista >= 3 && n >= 20) break;
      } else {
        leiturasIguaisLista = 0;
      }
      itensLista = n;
      if (Date.now() > limiteLista) throw new Error(`popover de modelos não encheu em 180 s (${itensLista} itens)`);
      await esperar(3000);
    }
    console.log(`rodada ${rodada}: popover cheio para o pick: ${itensLista} itens`);
    let clicou = '';
    const limitePick = Date.now() + 60000;
    for (;;) {
      clicou = String(await atual.cdp.avaliar(`(() => {
        const pop = document.querySelector('#model-pop');
        if (!pop || pop.hidden) return 'pop fechado';
        const itens = [...pop.querySelectorAll('[role="option"][data-row]')];
        const alvo = itens.find((el) => el.dataset.key === ${JSON.stringify(CHAVE_GRATIS)})
          || itens.find((el) => el.textContent.includes(${JSON.stringify(NOME_GRATIS)}) && el.textContent.includes('Sem informação de privacidade'));
        if (!alvo) return 'item ausente (' + itens.length + ' itens): ' + itens.slice(0, 6).map((e) => e.textContent.trim().slice(0, 40)).join(' | ');
        alvo.click();
        return 'clicado: ' + (alvo.dataset.key || '') + ' ' + alvo.textContent.trim().slice(0, 80);
      })()`).catch(() => 'erro de avaliacao'));
      console.log(`pick do modelo: ${clicou}`);
      if (clicou.startsWith('clicado')) break;
      if (Date.now() > limitePick) throw new Error(`pick do modelo grátis ${MODELO_GRATIS} não clicou em 60 s (último: ${clicou})`);
      await esperar(4000);
    }
    const limiteChip = Date.now() + 30000;
    for (;;) {
      const textoChip = String(await atual.cdp.avaliar(`document.querySelector('.mi-model')?.textContent || ''`).catch(() => '(sem chip)'));
      console.log(`chip corrente: ${JSON.stringify(textoChip)}`);
      if (textoChip.includes(NOME_GRATIS)) { chipResolveu = true; break; }
      if (Date.now() > limiteChip) break;
      await esperar(4000);
    }
  }
  if (!chipResolveu) throw new Error(`chip não resolveu para ${JSON.stringify(NOME_GRATIS)} após 4 rodadas de pick`);
  /* Fecha o popover (o pick nem sempre fecha) e reabre pelo clique de mouse
     real (detail=1): o `.click()` com detail=0 foca a busca e pinta o anel. */
  await atual.cdp.avaliar(`(() => {
    const pop = document.querySelector('#model-pop');
    if (pop && !pop.hidden) document.querySelector('#model-indicator')?.click();
    return 'ok';
  })()`);
  await atual.cdp.esperar('popover fechado antes de reabrir',
    `(() => { const pop = document.querySelector('#model-pop'); return !pop || pop.hidden; })()`, 30000);
  await dispensarNovidades(atual.cdp);
  await esperar(1000);
  await clicarComMouse(atual.cdp, '#model-indicator');
  let linhasLista = Number(await atual.cdp.esperar('popover de modelos aberto',
    `(() => { const pop = document.querySelector('#model-pop'); if (!pop || pop.hidden) return 0;
       return pop.querySelectorAll('[role="option"][data-row]').length; })()`, 60000));
  for (let tentativa = 0; tentativa < 40; tentativa++) {
    await esperar(1000);
    const n = Number(await atual.cdp.avaliar(
      `document.querySelector('#model-pop')?.querySelectorAll('[role="option"][data-row]').length || 0`).catch(() => 0));
    if (n === linhasLista && n > 0) break;
    linhasLista = n;
  }
  console.log(`popover de modelos (clique real): ${linhasLista} opções`);
  /* Blur explícito antes da foto, além do gesto real: garante ausência do
     anel de foco da busca nos dois motores. */
  const focoAntes = await atual.cdp.avaliar(`(() => {
    const a = document.activeElement;
    const info = a instanceof HTMLElement ? a.tagName.toLowerCase() + (a.id ? '#' + a.id : '') : '-';
    if (a instanceof HTMLElement) a.blur();
    return info;
  })()`);
  console.log(`foco antes do blur: ${focoAntes}`);
  await afastarPonteiro(pid);
  await esperar(1200);
  /* Espera a geometria do popover/lista assentar (refresh do catálogo e
     fitPop assíncronos) antes de medir as posições. */
  let geometriaAnterior = '';
  let estavel = 0;
  for (let tentativa = 0; tentativa < 30 && estavel < 5; tentativa++) {
    const geometria = await atual.cdp.avaliar(`(() => {
      const pop = document.querySelector('#model-pop')?.getBoundingClientRect();
      const lista = document.querySelector('#model-pop .model-list')?.getBoundingClientRect();
      const n = document.querySelectorAll('#model-pop .model-row').length;
      return [pop ? [pop.x, pop.y, pop.width, pop.height] : [], lista ? [lista.x, lista.y, lista.width, lista.height] : [], n].join('|');
    })()`);
    if (geometria === geometriaAnterior) estavel += 1;
    else { estavel = 0; geometriaAnterior = String(geometria); }
    await esperar(500);
  }
  console.log(`geometria do popover estável: ${geometriaAnterior}`);
  const metricas = [];
  for (const posicao of POSICOES_ROLAGEM) {
    if (posicao.alvo === null) {
      let shAnterior = -1;
      for (let passo = 0; passo < 8; passo++) {
        await atual.cdp.avaliar(`(() => {
          const lista = document.querySelector('#model-pop .model-list');
          if (!lista) return false;
          lista.scrollTop = lista.scrollHeight;
          return true;
        })()`);
        await esperar(700);
        const estado = await atual.cdp.avaliar(`(() => {
          const lista = document.querySelector('#model-pop .model-list');
          return {sh: lista.scrollHeight, st: lista.scrollTop, ch: lista.clientHeight};
        })()`);
        if (estado.sh === shAnterior && estado.st + estado.ch >= estado.sh - 0.5) break;
        shAnterior = estado.sh;
      }
      await esperar(300);
    } else {
      await atual.cdp.avaliar(`(() => {
        const lista = document.querySelector('#model-pop .model-list');
        if (!lista) return false;
        lista.scrollTop = ${String(posicao.alvo)};
        return true;
      })()`);
      await esperar(900);
    }
    const metrica = await atual.cdp.avaliar(`(() => {
      const lista = document.querySelector('#model-pop .model-list');
      const busca = document.querySelector('#model-pop .model-search');
      const ativo = document.activeElement;
      const caixa = lista.getBoundingClientRect();
      const linhas = [...lista.querySelectorAll('.model-row')];
      const visiveis = linhas.filter((linha) => {
        const r = linha.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.left < caixa.right && r.right > caixa.left && r.top < caixa.bottom && r.bottom > caixa.top;
      }).length;
      const foco = ativo instanceof HTMLElement ? ativo.tagName.toLowerCase() + (ativo.id ? '#' + ativo.id : '') : '-';
      const focoVisivel = ativo instanceof Element && ativo.matches(':focus-visible') ? 1 : 0;
      return {
        posicao: ${JSON.stringify(posicao.nome)}, alvo: ${JSON.stringify(posicao.alvo)},
        scrollTop: Math.round(lista.scrollTop * 100) / 100,
        scrollHeight: lista.scrollHeight, clientHeight: lista.clientHeight,
        maxScrollTop: lista.scrollHeight - lista.clientHeight,
        listRect: [caixa.x, caixa.y, caixa.width, caixa.height].map((n) => Math.round(n)),
        linhas: linhas.length, visiveis,
        buscaFocada: busca instanceof Element && document.activeElement === busca,
        foco, focoVisivel,
      };
    })()`);
    metricas.push(metrica);
    console.log(`rolagem ${tema}/${posicao.nome}: st=${metrica.scrollTop} sh=${metrica.scrollHeight} ch=${metrica.clientHeight} max=${metrica.maxScrollTop} linhas=${metrica.linhas} vis=${metrica.visiveis} foco=${metrica.foco} fv=${metrica.focoVisivel}`);
    const textoLinhas = await atual.cdp.avaliar(`(${medirTextoLinhasModelos.toString()})(document)`, 180000);
    writeFileSync(path.join(saida, `texto-fiel-${tema}-${posicao.nome}.json`), `${JSON.stringify(textoLinhas, null, 2)}\n`);
    console.log(`texto fiel ${tema}/${posicao.nome}: ${textoLinhas?.linhas?.length ?? 0} linhas visíveis`);
    const despejo = await atual.cdp.avaliar(`(${extrairFonteDespejo(fonteShim)})()`, 180000);
    if (!String(despejo?.locale || '').startsWith('pt')) {
      throw new Error(`locale da fiel ≠ pt-BR (recebido: ${JSON.stringify(despejo?.locale)}; esperado: pt*; despejo recusado)`);
    }
    const destinoDump = path.join(saida, `fiel-${tema}-rolagem-${posicao.nome}.json`);
    writeFileSync(destinoDump, `${JSON.stringify(despejo, null, 2)}\n`);
    console.log(`estrutura salva: ${destinoDump} (${despejo?.linhas?.length} linhas)`);
    const destinoPng = path.join(saida, `fiel-${tema}-modelos-${posicao.nome}.png`);
    await capturarJanela(pid, destinoPng);
    if (posicao.nome === 'topo') copyFileSync(destinoPng, path.join(saida, `fiel-${tema}-modelos.png`));
  }
  writeFileSync(path.join(saida, `metricas-fiel-${tema}.json`), `${JSON.stringify(metricas, null, 2)}\n`);
  await derrubar(atual.filho, atual.cdp);
  atual = undefined;
  console.log('[capturar-153-opencode-popover-rolagem] fim sem erro');
} finally {
  if (atual) {
    try { await derrubar(atual.filho, atual.cdp); } catch (erro) {
      console.error(`AVISO limpeza fiel: ${erro instanceof Error ? erro.message : String(erro)}`);
      process.exitCode = 1;
      try { atual.filho.kill('SIGKILL'); } catch { /* já saiu */ }
    }
  }
  const raizes = [iso.base, iso.homeIso, xdgDataCopia, xdgConfigCopia, RUNTIME];
  try { encerrarOpencodeServeDaBaseSincrono(raizes); } catch { /* limpeza final */ }
}
process.exit(process.exitCode || 0);
