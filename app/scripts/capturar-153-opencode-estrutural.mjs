// @ts-check
/* Par estrutural TRAVADO da fiel 1.5.3 (lado fiel da fatia
   opencode-paridade-estrutural): Electron do ref153 (só leitura) com
   --user-data-dir temporário, runtime semeado sintético identico ao do
   porte (curso sem PDF, bounds 1100x700, pt-BR) e XDG apontando para a
   CÓPIA do login do Lucas (nunca os reais). Dirige por CDP e despeja a
   estrutura (mesma fonte do porte, entre marcadores) em três estados
   travados, sem enviar prompt: chip (modelo grátis selecionado),
   provedores (Configurações > Pastas e programas) e modelos (popover
   do chip com o catálogo do connect). Uso:
   node scripts/capturar-153-opencode-estrutural.mjs \
     --copia <pasta xdg da fiel> --saida <dir> [--tema claro|escuro] [--base <dir>]
   Fora do CI (rede + login copiado); nunca imprime segredo. */
import {execFile} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada,
  exigirMateriaSintetica, encerrarOpencodeServeDaBaseSincrono, exigirSemServeSobrevivente,
  registrarRaizDaProva,
} from './isolamento-captura.mjs';
import {expandirDespejo, extrairFonteDespejo} from './estrutural.mjs';
import {modeloGratisDaCopia} from './modelo-gratis-ao-vivo.mjs';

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
if (!copia || !saida) throw new Error('uso: --copia <pasta xdg> --saida <dir> [--tema claro|escuro] [--base <dir>]');
if (!existsSync(BINARIO_ELECTRON)) throw new Error(`Electron da fiel não achado em ${BINARIO_ELECTRON}`);
mkdirSync(saida, {recursive: true});
const base = valor('--base') || path.join(saida, `iso-fiel-estrutural-${tema}`);
const iso = criarBaseIsolada('opencode-estrutural-fiel', base);
writeFileSync(path.join(saida, `meta-fiel-${tema}.json`), `${JSON.stringify({base: iso.base, runtime: path.join(iso.base, 'runtime153')}, null, 2)}\n`);
const xdgDataCopia = path.join(copia, 'xdg-data');
const xdgConfigCopia = path.join(copia, 'xdg-config');
registrarRaizDaProva(iso, xdgDataCopia);
registrarRaizDaProva(iso, xdgConfigCopia);
const RUNTIME = path.join(iso.base, 'runtime153');
const BINARIO_OPENCODE_REAL = path.join(process.env.HOME || '', '.opencode/bin/opencode');
if (!existsSync(BINARIO_OPENCODE_REAL)) throw new Error(`OpenCode real não achado em ${BINARIO_OPENCODE_REAL}`);
/* Modelo grátis escolhido AO VIVO na cópia (regra do projeto de 16/12:
   nada do mundo externo fixo no script; o antigo grátis fixo saiu do
   plano gratuito e travou capturas por horas). Mesma escolha do porte
   (provar-tauri-opencode-estrutural): custo zero no /api/model, ordem
   determinística. */
const {modelo: GRATIS_AO_VIVO, candidatos: GRATIS_CANDIDATOS} = await modeloGratisDaCopia(copia);
const MODELO_GRATIS = GRATIS_AO_VIVO.idCompleto;
const NOME_GRATIS = GRATIS_AO_VIVO.name;
console.log(`modelo grátis ao vivo: ${MODELO_GRATIS} (${JSON.stringify(NOME_GRATIS)}); `
  + `${GRATIS_CANDIDATOS.length} custo-zero na cópia`);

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

/** Cliente CDP mínimo (padrão provar-fiel-opencode-real-copia). */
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
  enviar(metodo, params = {}, timeoutMs = 60000) {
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
  async avaliar(expressao, timeoutMs = 60000) {
    const resultado = await this.enviar('Runtime.evaluate', {expression: expressao, returnByValue: true, awaitPromise: true}, timeoutMs);
    if (resultado?.exceptionDetails) throw new Error(`CDP avaliar: ${resultado.exceptionDetails.text || JSON.stringify(resultado.exceptionDetails)}`);
    return resultado?.result?.value;
  }
  /**
   * @param {string} nome @param {string} expressao @param {number} timeoutMs
   * @returns {Promise<any>}
   */
  async esperar(nome, expressao, timeoutMs = 120000) {
    const limite = Date.now() + timeoutMs;
    for (;;) {
      try { const v = await this.avaliar(expressao); if (v) return v; } catch { /* alvo subindo */ }
      if (Date.now() > limite) throw new Error(`CDP: tempo esgotado esperando ${nome}`);
      await new Promise((r) => setTimeout(r, 400));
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
/**
 * Move o ponteiro para fora da janela: o despejo lê o estilo computado e
 * um chip sob o cursor ganharia `:hover` (`--selected`), sujando o par.
 * @param {number} pid @returns {Promise<void>}
 */
async function afastarPonteiro(pid) {
  await new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), 'moveabs', '5', '5'], () => resolve(undefined));
  });
}
/**
 * Clique de mouse de verdade pelo CDP (detail=1): o `.click()` programático
 * tem detail=0 e o renderer foca a busca ao abrir o popover (anel de foco
 * que o clique real não põe — divergência de harness, não de layout).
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
/**
 * Dispensa o diálogo Novidades pelo DOM se estiver aberto.
 * @param {ClienteCdp} cdp
 */
async function dispensarNovidades(cdp) {
  /* O diálogo pode (re)aparecer depois do pick (host confere as
     notas ao salvar a seleção — medido: dump do chip escuro com o
     diálogo aberto); dispensa em laço até não restar Entendi visível. */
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
 * Sobe a fiel na base e devolve o cliente CDP com a matéria conferida.
 * @returns {Promise<{filho: import('node:child_process').ChildProcess, cdp: ClienteCdp}>}
 */
async function subir() {
  const filho = lancarAppIsolado(iso, BINARIO_ELECTRON,
    [REF_DESK, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR'],
    {cwd: REF_DESK, env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
  let devtools = '';
  filho.stderr?.on('data', (/** @type {Buffer} */ pedaco) => { devtools += String(pedaco); });
  filho.on('exit', (codigo, sinal) => {
    writeFileSync(path.join(saida, `fiel-${tema}.log`), `codigo=${codigo} sinal=${sinal}\n${devtools.slice(-3000)}`);
  });
  const wsDevtools = await new Promise((resolve, reject) => {
    const limite = Date.now() + 180000;
    const sondar = setInterval(() => {
      const achado = /DevTools listening on (ws:\/\/\S+)/.exec(devtools);
      if (achado) { clearInterval(sondar); resolve(achado[1]); return; }
      if (Date.now() > limite) { clearInterval(sondar); reject(new Error(`CDP: DevTools não anunciou; stderr: ${devtools.slice(-400)}`)); }
    }, 300);
  });
  const baseHttp = wsDevtools.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');
  const alvoPrincipal = await (async () => {
    const limite = Date.now() + 180000;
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
  await cdp.esperar('shell da fiel', `!!document.querySelector('#settings-dialog')`, 180000);
  const textoShell = String(await cdp.esperar('matéria sintética no cabeçalho',
    `document.body && document.body.textContent.includes(${JSON.stringify(CURSO)}) ? document.body.textContent : ''`, 120000));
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
/**
 * Despejo estrutural da fiel (mesma fonte do porte) com trava de locale.
 * @param {ClienteCdp} cdp @param {string} destino
 */
async function despejar(cdp, destino) {
  const fonteShim = readFileSync(path.join(RAIZ_SCRIPTS, '..', 'casca-real', 'shim-boot.mjs'), 'utf8');
  const despejo = await cdp.avaliar(`(${extrairFonteDespejo(fonteShim)})()`, 120000);
  if (!String(despejo?.locale || '').startsWith('pt')) {
    throw new Error(`locale da fiel ≠ pt-BR (recebido: ${JSON.stringify(despejo?.locale)}; esperado: pt*; despejo recusado)`);
  }
  writeFileSync(destino, `${JSON.stringify(despejo, null, 2)}\n`);
  console.log(`estrutura salva: ${destino} (${despejo?.linhas?.length} linhas, locale ${despejo?.locale})`);
  return despejo;
}
/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let atual;
try {
  atual = await subir();
  const pid = atual.filho.pid;
  await afastarPonteiro(/** @type {number} */ (pid));
  /* Connect: espera o catálogo aquecer (quatro leituras iguais a 5 s):
     duas leituras paravam no platô de 92 do aquecimento (medido) antes
     do catálogo filtrado completo (126). */
  let modelos = [];
  let anterior = -1;
  let leiturasIguais = 0;
  const limiteConnect = Date.now() + 300000;
  for (;;) {
    const chat = await atual.cdp.avaliar(`window.desk.connect()`, 120000).catch(() => null);
    const lista = Array.isArray(chat?.models) ? chat.models : [];
    if (lista.length > 0 && lista.length === anterior) {
      leiturasIguais += 1;
      modelos = lista;
      if (leiturasIguais >= 4) break;
    } else {
      leiturasIguais = 0;
    }
    anterior = lista.length;
    if (Date.now() > limiteConnect) throw new Error(`connect não estabilizou em 300 s (última contagem: ${anterior})`);
    await esperar(5000);
  }
  const gratisNaLista = modelos.some((/** @type {{id: string, provider: string}} */ m) => `${m.provider}/${m.id}` === MODELO_GRATIS);
  const porProvedor = {};
  for (const m of modelos) porProvedor[m.provider] = (porProvedor[m.provider] || 0) + 1;
  writeFileSync(path.join(saida, `fiel-${tema}-modelos.json`), JSON.stringify(modelos.map(
    (/** @type {{id: string, provider: string, name?: string}} */ m) => ({provider: m.provider, id: m.id, name: m.name ?? null})), null, 2));
  console.log(`connect: ${modelos.length} modelos em ${Object.keys(porProvedor).length} provedores ${JSON.stringify(porProvedor)}; grátis presente: ${gratisNaLista}`);
  const chatFinal = await atual.cdp.avaliar(`window.desk.connect()`, 120000);
  writeFileSync(path.join(saida, `fiel-${tema}-connect.json`), JSON.stringify({
    stateModel: chatFinal?.state?.model ?? null,
    sessions: (Array.isArray(chatFinal?.sessions) ? chatFinal.sessions : []).map(
      (/** @type {{label?: string, title?: string}} */ s) => ({label: s.label ?? null, title: s.title ?? null})),
    modelsCount: modelos.length, provedores: porProvedor, gratisNaLista,
  }, null, 2));
  const provRes = await atual.cdp.avaliar(`window.desk.opencodeProviders()`);
  writeFileSync(path.join(saida, `fiel-${tema}-provedores-api.json`), JSON.stringify({
    state: provRes?.state ?? null,
    providers: (Array.isArray(provRes?.providers) ? provRes.providers : []).map(
      (/** @type {{id: string, status: string}} */ p) => ({id: p.id, status: p.status})),
    others: (Array.isArray(provRes?.others) ? provRes.others : []).map(
      (/** @type {{id: string, name?: string, status: string}} */ p) => ({id: p.id, name: p.name ?? null, status: p.status})),
  }, null, 2));
  /* Estado CHIP travado: a seleção vai pelo caminho de UI (o pick do
     popover repinta o chip via updateSettings; chamar desk.settings
     por CDP não repinta e o chip fica "Tutor sem resposta" — medido).
     Abrir o popover, clicar no item do modelo grátis e esperar o nome
     real no chip. Sem prompt (estado travado). */
  /* Rodadas de pick: a repintura do chip é intermitente ("Tutor sem
     resposta" em ~metade das corridas mesmo com o popover quente —
     medido); cada rodada abre o popover, espera a lista encher
     (≥50 itens estáveis), pica o item e dá 24 s ao chip. */
  let chipResolveu = false;
  for (let rodada = 1; rodada <= 3 && !chipResolveu; rodada++) {
    const popFechado = await atual.cdp.avaliar(
      `(() => { const pop = document.querySelector('#model-pop'); return !pop || pop.hidden; })()`).catch(() => true);
    if (popFechado) await atual.cdp.avaliar(`document.querySelector('#model-indicator')?.click()`);
    let itensLista = 0;
    let leiturasIguais = 0;
    const limiteLista = Date.now() + 120000;
    for (;;) {
      const n = Number(await atual.cdp.avaliar(
        `document.querySelector('#model-pop')?.querySelectorAll('button, [role="option"], li, a').length || 0`).catch(() => 0));
      if (n > 0 && n === itensLista) {
        leiturasIguais += 1;
        if (leiturasIguais >= 2 && n >= 50) break;
      } else {
        leiturasIguais = 0;
      }
      itensLista = n;
      if (Date.now() > limiteLista) throw new Error(`popover de modelos não encheu em 120 s (${itensLista} itens)`);
      await esperar(3000);
    }
    console.log(`rodada ${rodada}: popover cheio para o pick: ${itensLista} itens`);
    let clicou = '';
    const limitePick = Date.now() + 60000;
    for (;;) {
      clicou = String(await atual.cdp.avaliar(`(() => {
        const pop = document.querySelector('#model-pop');
        if (!pop || pop.hidden) return 'pop fechado';
        const itens = [...pop.querySelectorAll('button, [role="option"], li')];
        /* O nome "Muse Ember 1.1 Free" pode aparecer em mais de um provedor;
           o estado alvo é o grátis do OpenCode Zen (por uso). */
        const alvo = itens.find((el) => el.textContent.includes(${JSON.stringify(NOME_GRATIS)}) && el.textContent.includes('Sem informação de privacidade'));
        if (!alvo) return 'item ausente (' + itens.length + ' itens): ' + itens.slice(0, 6).map((e) => e.textContent.trim().slice(0, 40)).join(' | ');
        alvo.click();
        return 'clicado: ' + alvo.textContent.trim().slice(0, 80);
      })()`).catch(() => 'erro de avaliacao'));
      console.log(`pick do modelo: ${clicou}`);
      if (clicou.startsWith('clicado')) break;
      if (Date.now() > limitePick) throw new Error(`pick do modelo grátis ${MODELO_GRATIS} não clicou em 60 s (último: ${clicou})`);
      await esperar(4000);
    }
    const limiteChip = Date.now() + 24000;
    for (;;) {
      const textoChip = String(await atual.cdp.avaliar(`document.querySelector('.mi-model')?.textContent || ''`).catch(() => '(sem chip)'));
      console.log(`chip corrente: ${JSON.stringify(textoChip)}`);
      if (textoChip.includes(NOME_GRATIS)) { chipResolveu = true; break; }
      if (Date.now() > limiteChip) break;
      await esperar(4000);
    }
  }
  if (!chipResolveu) throw new Error(`chip não resolveu para ${JSON.stringify(NOME_GRATIS)} após 3 rodadas de pick`);
  /* O pick nem sempre fecha o popover (medido: dump do chip escuro
     com 1160 linhas = popover aberto); o estado CHIP é com ele
     fechado — fecha pelo toggle e confere. */
  await atual.cdp.avaliar(`(() => {
    const pop = document.querySelector('#model-pop');
    if (pop && !pop.hidden) document.querySelector('#model-indicator')?.click();
    return 'ok';
  })()`);
  await atual.cdp.esperar('popover fechado no estado chip',
    `(() => { const pop = document.querySelector('#model-pop'); return !pop || pop.hidden; })()`, 30000);
  await dispensarNovidades(atual.cdp);
  await esperar(1500);
  await despejar(atual.cdp, path.join(saida, `fiel-${tema}-chip.json`));
  await capturarJanela(/** @type {number} */ (pid), path.join(saida, `fiel-${tema}-chip.png`));
  /* Estado PROVEDORES: diálogo de Configurações na seção de pastas,
     SEM focus no bloco (o focus rolava o conteúdo ~74 px e o par
     nascia com cascata de CAIXA; o porte abre sem rolar — medido). */
  await atual.cdp.avaliar(`dispatchEvent(new CustomEvent('desk-open-settings', {detail: {section: 'pastas'}}))`);
  await atual.cdp.esperar('provedores conectados na tela',
    `document.body.innerText.includes('ChatGPT') && document.body.innerText.includes('Conectado')`, 60000);
  await esperar(1500);
  await despejar(atual.cdp, path.join(saida, `fiel-${tema}-provedores.json`));
  await capturarJanela(/** @type {number} */ (pid), path.join(saida, `fiel-${tema}-provedores.png`));
  await atual.cdp.avaliar(`document.querySelector('#settings-dialog')?.close()`);
  await esperar(1200);
  /* Estado MODELOS (connect): popover do chip aberto, lista estável. O
     clique é de mouse (detail=1), como o gesto real do porte: o `.click()`
     programático (detail=0) faz o renderer focar a busca e pinta um anel de
     foco que o par do porte não tem (divergência de harness, não de tela). */
  await clicarComMouse(atual.cdp, '#model-indicator');
  let linhasLista = Number(await atual.cdp.esperar('popover de modelos aberto',
    `(() => { const pop = document.querySelector('#model-pop'); if (!pop || pop.hidden) return 0;
       return pop.querySelectorAll('button, [role="option"], li, a').length; })()`, 60000));
  for (let tentativa = 0; tentativa < 30; tentativa++) {
    await esperar(1000);
    const n = Number(await atual.cdp.avaliar(
      `document.querySelector('#model-pop')?.querySelectorAll('button, [role="option"], li, a').length || 0`).catch(() => 0));
    if (n === linhasLista && n > 0) break;
    linhasLista = n;
  }
  console.log(`popover de modelos: ${linhasLista} itens de lista`);
  await esperar(1000);
  await despejar(atual.cdp, path.join(saida, `fiel-${tema}-modelos-estrutural.json`));
  await capturarJanela(/** @type {number} */ (pid), path.join(saida, `fiel-${tema}-modelos.png`));
  await derrubar(atual.filho, atual.cdp);
  atual = undefined;
  console.log('[capturar-153-opencode-estrutural] fim sem erro');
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
/* Os pipes do filho Electron seguram o loop mesmo após a limpeza
   (medido: o processo ficava vivo depois de "fim sem erro"). */
process.exit(process.exitCode || 0);
