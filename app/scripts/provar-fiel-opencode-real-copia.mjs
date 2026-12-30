// @ts-check
/* Prova LOCAL (Mac) da fiel 1.5.3 com o OpenCode real e a MESMA cópia
   do login: Electron do ref153 (só leitura) com --user-data-dir
   temporário, HOME/TMPDIR temporários, runtime semeado sintético e
   XDG_* pré-populados a partir da cópia (nunca os dados reais).
   Dirige por CDP (padrão capturar-153-b6): connect (modelos),
   opencodeProviders, settings no modelo GRÁTIS, prompt curto pela UI,
   resposta, fechar e reabrir (“retomada”) na mesma base.
   Uso: node scripts/provar-fiel-opencode-real-copia.mjs \
     --copia <pasta xdg da fiel> --saida <dir PNG> [--tema claro|escuro] [--base <dir>] [--modelo <provider/id>]
   Fora do CI (rede + login copiado). */
import {execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada,
  exigirMateriaSintetica, encerrarOpencodeServeDaBaseSincrono, exigirSemServeSobrevivente,
  registrarRaizDaProva,
} from './isolamento-captura.mjs';
import {modeloGratisDaCopia} from './modelo-gratis-ao-vivo.mjs';

const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const REF_DESK = process.env.SUMMA153_REF_DESK || 'ref153';
const BINARIO_ELECTRON = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const CURSO = 'Curso sintético — opencode real';
const PERGUNTA = 'Responda apenas: ok';

const argv = process.argv.slice(2);
/** @param {string} nome @returns {string} */
const valor = (nome) => (argv.includes(nome) ? argv[argv.indexOf(nome) + 1] : '');
const copia = valor('--copia');
const saida = valor('--saida');
const tema = valor('--tema') === 'escuro' ? 'escuro' : 'claro';
const modeloPedido = valor('--modelo');
if (!copia || !saida) throw new Error('uso: --copia <pasta xdg> --saida <dir> [--tema claro|escuro] [--base <dir>] [--modelo <provider/id>]');
if (!existsSync(BINARIO_ELECTRON)) throw new Error(`Electron da fiel não achado em ${BINARIO_ELECTRON}`);
mkdirSync(saida, {recursive: true});
const base = valor('--base') || path.join(saida, `iso-fiel-${tema}-${Date.now()}`);
const iso = criarBaseIsolada('opencode-real-fiel', base);
/* Sem recópia por execução: XDG_* aponta DIRETO para a cópia exclusiva
   da fiel (registrada como raiz da prova). O serve filho da 1.5.3
   herda o env do Electron — lê/escreve só a cópia. */
const xdgDataCopia = path.join(copia, 'xdg-data');
const xdgConfigCopia = path.join(copia, 'xdg-config');
registrarRaizDaProva(iso, xdgDataCopia);
registrarRaizDaProva(iso, xdgConfigCopia);
const RUNTIME = path.join(iso.base, 'runtime153');
const PDF_ORIGEM = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b2-prova/sintetico-1000.pdf');
const BINARIO_OPENCODE_REAL = path.join(process.env.HOME || '', '.opencode/bin/opencode');
if (!existsSync(BINARIO_OPENCODE_REAL)) throw new Error(`OpenCode real não achado em ${BINARIO_OPENCODE_REAL}`);
/* Modelo grátis escolhido AO VIVO na cópia (regra do projeto de 16/12:
   nada do mundo externo fixo no script; o antigo padrão fixo saiu do
   plano gratuito e travou capturas por horas). `--modelo` segue como
   escolha explícita de quem chama; sem ele, o custo-zero do /api/model
   da cópia em ordem determinística. */
const {modelo: GRATIS_AO_VIVO, candidatos: GRATIS_CANDIDATOS} = await modeloGratisDaCopia(copia);
const modeloGratis = modeloPedido || GRATIS_AO_VIVO.idCompleto;
console.log(`modelos custo-zero ao vivo na cópia: ${GRATIS_CANDIDATOS.map((c) => c.idCompleto).join(', ')}; `
  + `usando ${modeloGratis}`);

function semearRuntime() {
  const pastaCurso = path.join(RUNTIME, 'Estudo (B.1)');
  mkdirSync(path.join(RUNTIME, 'config'), {recursive: true});
  mkdirSync(pastaCurso, {recursive: true});
  mkdirSync(path.join(RUNTIME, 'home'), {recursive: true});
  mkdirSync(path.join(RUNTIME, 'tmp'), {recursive: true});
  const pdfCopiado = path.join(pastaCurso, 'sintetico-1000.pdf');
  const paineis = [{label: 'Formulário & apoio', toggle: 'Formulário'}];
  if (existsSync(PDF_ORIGEM)) {
    cpSync(PDF_ORIGEM, pdfCopiado);
    paineis.unshift({label: 'Enunciado', document: 'sintetico-1000.pdf', page: 1});
  }
  const cursoId = 'curso-estudo-b1';
  const config = {
    vaultPath: RUNTIME, opencodePath: BINARIO_OPENCODE_REAL,
    courses: [{
      id: cursoId, name: CURSO, path: pastaCurso, folder: pastaCurso, workspaceId: cursoId,
      live: {structure: [{id: 'leitura-1', label: 'Enunciado', type: 'pdf'}]},
    }],
    desk: {panels: {[cursoId]: paineis}},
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
    ...(existsSync(PDF_ORIGEM) ? {pdfs: [{path: pdfCopiado, page: 1}]} : {}),
  };
  writeFileSync(path.join(RUNTIME, 'desk.json'), `${JSON.stringify(desk, null, 2)}\n`);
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

/** Cliente CDP mínimo (padrão capturar-153-b6). */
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
      this.ws.addEventListener('error', () => reject(new Error('CDP: websocket falhou ao abrir')));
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
 * Dispensa o diálogo Novidades pelo DOM se estiver aberto (ele surge
 * depois do connect, não no boot — por isso repetir antes das fotos).
 * @param {ClienteCdp} cdp
 */
async function dispensarNovidades(cdp) {
  await cdp.avaliar(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Entendi');
    if (b) { b.click(); return 'dispensado'; }
    return 'ausente';
  })()`).catch(() => 'erro');
}
/**
 * Sobe a fiel na base e devolve o cliente CDP já com a matéria conferida.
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
  /* O cabeçalho do curso só pinta depois do boot completo: espera o
     marcador sintético no DOM antes de exigir (corrida 1 abortou aqui). */
  const textoShell = String(await cdp.esperar('matéria sintética no cabeçalho',
    `document.body && document.body.textContent.includes(${JSON.stringify(CURSO)}) ? document.body.textContent : ''`, 120000));
  exigirMateriaSintetica(textoShell, CURSO);
  /* O diálogo Novidades (“A Summa agora usa o OpenCode”) cobre o chat na
     primeira corrida sem estado: dispensa pelo DOM se aparecer. */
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
 * @param {ClienteCdp} cdp
 */
async function enviarPrompt(cdp) {
  const estado = await cdp.avaliar(`(() => {
    const f = document.querySelector('#composer-field');
    if (!f) return 'sem #composer-field: ' + [...document.querySelectorAll('textarea,[contenteditable]')].map(e => e.id || e.tagName).join(',');
    f.focus(); f.value = ${JSON.stringify(PERGUNTA)};
    f.dispatchEvent(new Event('input', {bubbles: true}));
    const b = document.querySelector('#send');
    if (!b) return 'sem #send';
    if (b.disabled) return '#send desabilitado';
    b.click();
    return 'ok';
  })()`);
  if (estado !== 'ok') throw new Error(`envio pela UI falhou: ${estado}`);
}
/**
 * Espera a resposta: a pergunta ecoa "ok" uma vez na bolha do aluno; a
 * resposta ao "Responda apenas ok" traz a segunda ocorrência. Sem
 * resposta no teto, segue para a captura (a prova visual decide).
 * @param {ClienteCdp} cdp @returns {Promise<boolean>}
 */
async function esperarResposta(cdp) {
  const limite = Date.now() + 60_000;
  while (Date.now() < limite) {
    const n = await cdp.avaliar(`(document.querySelector('#messages')?.textContent.match(/\\bok\\b/gi) || []).length`).catch(() => 0);
    if (n >= 2) return true;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

let atual;
try {
  atual = await subir();
  await capturarJanela(atual.filho.pid, path.join(saida, `fiel-${tema}-inicial.png`));
  const chat = await atual.cdp.avaliar(`window.desk.connect()`, 240000);
  const modelos = Array.isArray(chat?.models) ? chat.models : [];
  const gratisNaLista = modelos.some((/** @type {{id: string, provider: string}} */ m) => `${m.provider}/${m.id}` === modeloGratis);
  writeFileSync(path.join(saida, `fiel-${tema}-modelos.json`), JSON.stringify(modelos.map(
    (/** @type {{id: string, provider: string, name?: string}} */ m) => ({provider: m.provider, id: m.id, name: m.name ?? null})), null, 2));
  console.log(`connect: ${modelos.length} modelos; grátis ${modeloGratis} presente: ${gratisNaLista}`);
  /* Despejo do connect para conferir seleção/chip e rótulos de sessão
     lado a lado com o porte (só ids, nomes e rótulos — sem segredo). */
  writeFileSync(path.join(saida, `fiel-${tema}-connect.json`), JSON.stringify({
    stateModel: chat?.state?.model ?? null,
    sessions: (Array.isArray(chat?.sessions) ? chat.sessions : []).map(
      (/** @type {{label?: string, title?: string, path?: string}} */ s) => ({label: s.label ?? null, title: s.title ?? null, path: s.path ?? null})),
    modelsCount: modelos.length,
    gratisNaLista,
  }, null, 2));
  /* Presença no connect é registro: o catálogo do host pode aceitar o
     modelo no settings mesmo sem ele na lista do connect. */
  const provedores = await atual.cdp.avaliar(`window.desk.opencodeProviders()`);
  const listaProv = (Array.isArray(provedores?.providers) ? provedores.providers : []).map(
    (/** @type {{id: string, status: string}} */ p) => ({id: p.id, status: p.status}));
  const outrosProv = (Array.isArray(provedores?.others) ? provedores.others : []).map(
    (/** @type {{id: string, name?: string, status: string}} */ p) => ({id: p.id, name: p.name ?? null, status: p.status}));
  writeFileSync(path.join(saida, `fiel-${tema}-provedores.json`), JSON.stringify({state: provedores?.state ?? null, providers: listaProv, others: outrosProv}, null, 2));
  console.log(`provedores: ${listaProv.map((/** @type {{id: string, status: string}} */ p) => `${p.id}=${p.status}`).join(' ')}`);
  /* A fiel espera model como objeto {provider, id} (selectionFromChange
     em opencode-controls.cjs); string "provider/id" é o formato do porte.
     Cadeia só-grátis ao vivo: o pedido primeiro, depois os custo-zero
     provados na cópia em ordem determinística (o host pode recusar o
     Zen fora do catálogo do connect; cada recusa segue para o próximo). */
  const cadeiaValida = [...new Set([modeloGratis, ...GRATIS_CANDIDATOS.map((c) => c.idCompleto)])];
  let modeloUsado = '';
  for (const candidato of cadeiaValida) {
    const [provModelo, idModelo] = candidato.split('/', 2);
    try {
      await atual.cdp.avaliar(`window.desk.settings({model: {provider: ${JSON.stringify(provModelo)}, id: ${JSON.stringify(idModelo)}}})`, 120000);
      modeloUsado = candidato;
      console.log(`settings aceitou: ${modeloUsado}`);
      break;
    } catch (erro) {
      console.log(`settings recusou ${candidato}: ${erro instanceof Error ? erro.message.slice(0, 200) : String(erro)}`);
    }
  }
  if (!modeloUsado) throw new Error(`settings recusou todos os modelos grátis da cadeia: ${cadeiaValida.join(', ')}`);
  /* Texto do chip do modelo no DOM após a escolha (conferência do (c)). */
  const chipAposSettings = await atual.cdp.avaliar(`document.querySelector('.mi-model')?.textContent || ''`).catch(() => '(erro)');
  console.log(`chip apos settings: ${JSON.stringify(chipAposSettings)}`);
  await atual.cdp.avaliar(`dispatchEvent(new CustomEvent('desk-open-settings', {detail: {section: 'pastas', focus: '#cfg-opencode-providers'}}))`);
  await new Promise((r) => setTimeout(r, 2500));
  await capturarJanela(atual.filho.pid, path.join(saida, `fiel-${tema}-provedores.png`));
  await atual.cdp.avaliar(`document.querySelector('#settings-dialog')?.close()`);
  await enviarPrompt(atual.cdp);
  console.log(`prompt enviado ao modelo grátis ${modeloUsado}: "${PERGUNTA}"`);
  console.log(`resposta detectada no DOM: ${await esperarResposta(atual.cdp)}`);
  await dispensarNovidades(atual.cdp);
  await capturarJanela(atual.filho.pid, path.join(saida, `fiel-${tema}-chat1.png`));
  await derrubar(atual.filho, atual.cdp);
  /* Retomada na mesma base/runtime/cópia. */
  atual = await subir();
  const chat2 = await atual.cdp.avaliar(`window.desk.connect()`, 240000);
  console.log(`retomada connect: ${Array.isArray(chat2?.models) ? chat2.models.length : 0} modelos`);
  await new Promise((r) => setTimeout(r, 4000));
  await capturarJanela(atual.filho.pid, path.join(saida, `fiel-${tema}-retomada.png`));
  await enviarPrompt(atual.cdp);
  await esperarResposta(atual.cdp);
  await new Promise((r) => setTimeout(r, 15000)); /* histórico já tem "ok": dá tempo à resposta nova */
  await dispensarNovidades(atual.cdp);
  await capturarJanela(atual.filho.pid, path.join(saida, `fiel-${tema}-chat2.png`));
  await derrubar(atual.filho, atual.cdp);
  atual = undefined;
  console.log('[provar-fiel-opencode-real-copia] fim sem erro');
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
