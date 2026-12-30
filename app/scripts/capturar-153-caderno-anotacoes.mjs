// @ts-check
/* Par travado Caderno × composer (lado FIEL 1.5.3 isolada): três boots no
   mesmo runtime semeado com a matéria sintética "Estudo (B.1)" (bounds
   1100×700, locale pt-BR). 1) composer: a página sintética chega pela
   ponte Ambitus real (HTTP /mandar-pagina do cliente fake nomeado) e o
   cartão do caderno aparece na bandeja; o pending persiste no disco.
   2) reaberto: relança o mesmo runtime; o cartão volta do pending.
   3) caderno: clique real na aba Caderno via CDP.
   Despejo estrutural por CDP no instante de cada estado, com locale
   pt-BR e trecho do estado recusando ≠ par (padrão b7).
   Uso: node scripts/capturar-153-caderno-anotacoes.mjs <claro|escuro> [composer|reaberto|caderno|todos] */
import {execFile, execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import zlib from 'node:zlib';
import {montarEstadoTravado} from './semente-estado-travado.mjs';
import {conferirAntesDoGesto, executarModoSeco, gravarEstadoPosGestoLado} from './estado-par-captura.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {expandirDespejo, extrairFonteDespejo} from './estrutural.mjs';
import {criarClienteAmbitusFake, esperarPonteAmbitusFake, pngSinteticoAmbitus} from '../testes-fakes/fake-ambitus-cliente.mjs';

const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const filtro = process.argv[3] || 'todos';
const qualquerEstado = filtro === 'todos';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE = process.env.CADERNO_PROVA_BASE
  || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/caderno-anotacoes-prova');
const TEMPLATE = process.env.B7_SEED_DIR
  || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b7-prova/virgem');
const REF_DESK = process.env.SUMMA153_REF_DESK || 'ref153';
const BINARIO = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const RUNTIME = path.join(BASE, `runtime153-caderno-${tema}`);
const SAIDA = path.join(RAIZ_PORT, 'capturas-caderno-anotacoes');
const FAKE_OPENCODE = process.env.SUMMA_NATIVO_FAKE_OPENCODE
  || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
const CURSO_ID = 'curso-b1';
const XOPP_NOME = 'caderno-sintetico.xopp';
const NOTEBOOK_NOME = 'Caderno sintético';
const PAGINA = 2;
const INSTANTE_CADERNO_MS = new Date(2026, 11, 15, 14, 32, 0).getTime();
let estadoMontado = null;
let conferenciaAntes = null;

function opcoesEstadoTravado(raiz, temaAtual) {
  const instanteMs = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CADERNO_MS;
  return {
    instanteMs,
    cursoId: CURSO_ID, nomeCurso: 'Estudo (B.1)', pastaCurso: 'Estudo (B.1)', vaultPath: raiz,
    rotuloSessao: 'Sessão de 15/12, 14:32',
    fixture: {livros: path.join(TEMPLATE, 'livros'), notas: TEMPLATE},
  };
}
if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'capturar-153-caderno-anotacoes', estado: 'plano-congelado', lado: 'fiel', tema, montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}
const iso = criarBaseIsolada(`capturar-153-caderno-${tema}`);
mkdirSync(SAIDA, {recursive: true});
mkdirSync(BASE, {recursive: true});
if (!existsSync(BINARIO)) throw new Error(`Electron da fiel 1.5.3 não achado em ${BINARIO}`);
if (!existsSync(path.join(TEMPLATE, 'livros'))) throw new Error(`template da semente não achado em ${TEMPLATE}/livros`);

/** @returns {Buffer} gzip do `.xopp` sintético de 2 páginas (mesmos bytes do porte) */
function xoppSintetico() {
  const xml = '<xournal><metadata/><page width="600" height="800">'
    + '<background type="solid" color="#ffffffff" style="plain"/>'
    + '<layer><text x="10" y="20" size="12">Página um</text></layer></page>'
    + '<page width="600" height="800"><background type="solid" color="#ffffffff" style="plain"/>'
    + '<layer><text x="10" y="20" size="12">Página dois</text></layer></page></xournal>';
  return zlib.gzipSync(Buffer.from(xml, 'utf8'));
}

/** Semeia o runtime da fiel a partir do template (fresco, só antes do composer). */
function semearRuntime() {
  rmSync(RUNTIME, {recursive: true, force: true});
  mkdirSync(RUNTIME, {recursive: true});
  writeFileSync(path.join(RUNTIME, XOPP_NOME), xoppSintetico());
  estadoMontado = montarEstadoTravado('plano-congelado', {
    ...opcoesEstadoTravado(RUNTIME, tema), lado: 'fiel', raiz: RUNTIME, tema,
  });
  conferenciaAntes = conferirAntesDoGesto({
    estado: 'plano-congelado', lado: 'fiel', raiz: RUNTIME, hashSemente: estadoMontado.hash,
  });
  console.log(`estado travado caderno: hash=${estadoMontado.hash}`);
}

/** @param {string} estado @param {string} temaAtual */
function registrarEstadoPar(estado, temaAtual) {
  gravarEstadoPosGestoLado({
    estado: 'plano-congelado', lado: 'fiel', raiz: RUNTIME,
    hashSemente: estadoMontado.hash, roteiro: `caderno-anotacoes/${estado}`,
    antes: conferenciaAntes, caminhoPar: path.join(SAIDA, `estado-${temaAtual}-${estado}.json`),
  });
}

let saidaDevtools = '';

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
   * @returns {Promise<any>}
   */
  enviar(metodo, params = {}) {
    const id = ++this.sequencia;
    const promessa = new Promise((resolve, reject) => {
      this.pendentes.set(id, {resolve, reject});
      setTimeout(() => {
        if (this.pendentes.delete(id)) reject(new Error(`CDP ${metodo} sem resposta em 15 s`));
      }, 15000).unref?.();
    });
    this.ws.send(JSON.stringify({id, method: metodo, params}));
    return promessa;
  }

  /** @param {string} expressao @returns {Promise<any>} */
  async avaliar(expressao) {
    const resultado = await this.enviar('Runtime.evaluate', {expression: expressao, returnByValue: true, awaitPromise: true});
    if (resultado?.exceptionDetails) {
      throw new Error(`CDP avaliar falhou: ${resultado.exceptionDetails.text || JSON.stringify(resultado.exceptionDetails)}`);
    }
    return resultado?.result?.value;
  }

  /** @param {string} nome @param {string} expressao @param {number} timeoutMs */
  async esperar(nome, expressao, timeoutMs = 45000) {
    const limite = Date.now() + timeoutMs;
    for (;;) {
      try {
        const valor = await this.avaliar(expressao);
        if (valor) return valor;
      } catch { /* alvo ainda subindo */ }
      if (Date.now() > limite) throw new Error(`CDP: tempo esgotado esperando ${nome}`);
      await new Promise((r) => setTimeout(r, 400));
    }
  }
}

/** @param {number} pid @returns {Promise<string>} */
function idDaJanela(pid) {
  return new Promise((resolve, reject) => {
    const limite = Date.now() + 30000;
    const tentar = () => {
      execFile('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], (erro, saida) => {
        const wid = !erro ? String(saida).trim().split(/\s+/)[0] : '';
        if (wid) return resolve(wid);
        if (Date.now() > limite) return reject(new Error(`janela.swift não achou janela do pid ${pid} em 30s`));
        setTimeout(tentar, 500);
      });
    };
    tentar();
  });
}

/** @param {number} pid @param {string} destinoPng @returns {Promise<void>} */
function capturarJanela(pid, destinoPng) {
  return idDaJanela(pid).then((wid) => new Promise((resolve, reject) => {
    execFile('screencapture', ['-x', '-o', '-l', wid, destinoPng], (erro) => (erro ? reject(erro) : resolve()));
  }));
}

/** @param {any} filho processo do Electron do boot */
async function derrubar(filho) {
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await new Promise((r) => setTimeout(r, 1200));
  let vivos = [];
  try {
    vivos = execFileSync('pgrep', ['-P', String(filho.pid)], {encoding: 'utf8'}).trim().split('\n').filter(Boolean);
  } catch { /* sem filhos vivos */ }
  for (const pid of vivos) { try { process.kill(Number(pid), 'SIGKILL'); } catch { /* já saiu */ } }
  if (filho.exitCode === null && filho.signalCode === null) { try { filho.kill('SIGKILL'); } catch { /* já saiu */ } }
  await new Promise((r) => setTimeout(r, 500));
}

/** Sobe um boot isolado da fiel e devolve processo + CDP na matéria sintética. @returns {Promise<{filho: any, cdp: ClienteCdp}>} */
async function lancarBoot() {
  saidaDevtools = '';
  const ambiente = ambienteIsolado(iso, {
    LEARNING_DESK_RUNTIME: RUNTIME, LEARNING_DESK_DIR: REF_DESK,
    SUMMA_DESK_SUPPRESS_FIRST_RUN: '1', LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8',
    LEARNING_DESK_OPENCODE: FAKE_OPENCODE, LEARNING_DESK_OPENCODE_BASE: 'http://127.0.0.1:9',
    SUMMA_NATIVO_TUTOR_FAKE: '1', SUMMA_NATIVO_FAKE_OPENCODE: FAKE_OPENCODE,
  });
  delete ambiente.ELECTRON_RUN_AS_NODE;
  const filho = lancarAppIsolado(iso, BINARIO, [REF_DESK, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR'], {cwd: REF_DESK, env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
  filho.stderr.on('data', (pedaco) => { saidaDevtools += String(pedaco); });
  const wsDevtools = await new Promise((resolve, reject) => {
    const limite = Date.now() + 45000;
    const sondar = setInterval(() => {
      const achado = /DevTools listening on (ws:\/\/\S+)/.exec(saidaDevtools);
      if (achado) { clearInterval(sondar); resolve(achado[1]); return; }
      if (Date.now() > limite) { clearInterval(sondar); reject(new Error(`CDP: DevTools não anunciou a porta; stderr: ${saidaDevtools.slice(-400)}`)); }
    }, 300);
  });
  const baseHttp = wsDevtools.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');
  const alvoPrincipal = await (async () => {
    const limite = Date.now() + 45000;
    for (;;) {
      let lista = [];
      try { lista = await (await fetch(`${baseHttp}/json/list`)).json(); } catch { lista = []; }
      const achado = lista.find((t) => t.type === 'page' && /Summa/.test(t.title || ''));
      if (achado) return achado;
      if (Date.now() > limite) throw new Error('CDP: página principal não apareceu');
      await new Promise((r) => setTimeout(r, 500));
    }
  })();
  console.log(`alvo principal: ${alvoPrincipal.title}`);
  const cdp = new ClienteCdp(alvoPrincipal.webSocketDebuggerUrl);
  await cdp.conectar();
  await cdp.esperar('matéria sintética da semente', `document.body && document.body.textContent.includes('Estudo (B.1)')`, 45000).catch(() => null);
  exigirMateriaSintetica(String(await cdp.avaliar(`document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), 'Estudo (B.1)');
  await cdp.esperar('casca pronta', `(() => document.body && document.body.innerText.length > 40)()`, 45000);
  await cdp.esperar('botão de fechar das Novidades', `(() => !!document.querySelector('#release-close'))()`, 15000).catch(() => null);
  const fechouNovidades = await cdp.avaliar(`(() => {
    const fechar = document.querySelector('#release-close');
    if (fechar) { fechar.click(); return true; }
    const botoes = [...document.querySelectorAll('button')];
    const entendi = botoes.find((el) => (el.textContent || '').trim() === 'Entendi');
    if (entendi) entendi.click();
    return !!entendi;
  })()`).catch(() => false);
  console.log(`modal de novidades fechado pelo botão real: ${fechouNovidades}`);
  await new Promise((r) => setTimeout(r, 1500));
  return {filho, cdp};
}

/**
 * Despeja a estrutura no estado e grava recusando locale ≠ pt ou sem o trecho.
 * @param {ClienteCdp} cdp @param {string} estado @param {string} trecho @returns {Promise<void>}
 */
async function despejar(cdp, estado, trecho) {
  const destino = path.join(SAIDA, `fiel-${tema}-${estado}.json`);
  const fonteShim = readFileSync(path.join(RAIZ_SCRIPTS, '..', 'casca-real', 'shim-boot.mjs'), 'utf8');
  const despejo = await cdp.avaliar(`(${extrairFonteDespejo(fonteShim)})()`);
  if (!String(despejo?.locale || '').startsWith('pt')) {
    throw new Error(`locale da fiel ≠ pt-BR em ${estado} (recebido: ${JSON.stringify(despejo?.locale)}; despejo recusado)`);
  }
  const textos = expandirDespejo(despejo).linhas.map((l) => String(l.texto || '')).join('\n');
  if (!textos.includes(trecho)) {
    throw new Error(`estado do par não atingido na fiel em ${estado} (esperado: ${JSON.stringify(trecho)})`);
  }
  writeFileSync(destino, `${JSON.stringify(despejo, null, 2)}\n`);
  console.log(`estrutura salva: ${destino} (${despejo?.linhas?.length} linhas, locale ${despejo?.locale})`);
}

/** @param {ClienteCdp} cdp @param {string} texto @returns {Promise<boolean>} */
async function clicarTexto(cdp, texto) {
  const clicou = await cdp.avaliar(`(() => {
    const alvos = [...document.querySelectorAll('button, [role="tab"], a')]
      .filter((el) => (el.textContent || '').trim().includes(${JSON.stringify(texto)}));
    const visivel = (el) => !!(el.offsetWidth || el.offsetHeight);
    const alvo = alvos.find((el) => visivel(el) && (el.textContent || '').trim() === ${JSON.stringify(texto)})
      || alvos.find(visivel) || alvos[0];
    if (!alvo) return false;
    alvo.click();
    return true;
  })()`);
  console.log(`clique "${texto}": ${clicou}`);
  return clicou;
}

/** Manda a página sintética pela ponte Ambitus real da fiel. @returns {Promise<void>} */
async function mandarPaginaAmbitus() {
  const ponte = path.join(RUNTIME, 'ambitus-bridge.json');
  const identidade = await esperarPonteAmbitusFake(ponte, 60000);
  const cliente = criarClienteAmbitusFake({identidade});
  const caminhoReal = realpathSync(path.join(RUNTIME, XOPP_NOME));
  const corpo = await cliente.mandarPagina({caminho: caminhoReal, pagina: PAGINA, nome: NOTEBOOK_NOME, png: pngSinteticoAmbitus()});
  console.log(`mandar-pagina: ${JSON.stringify(corpo)}`);
  if (corpo?.ok !== true) throw new Error(`mandarPagina recusado: recebido ${JSON.stringify(corpo)}; esperado {ok:true}`);
}

/** Espera o pending da fiel conter o caderno (prova do salvar). @returns {Promise<boolean>} */
async function esperarPendenteNotebook() {
  const fim = Date.now() + 30000;
  while (Date.now() < fim) {
    try {
      if (readFileSync(path.join(RUNTIME, 'pending.json'), 'utf8').includes(NOTEBOOK_NOME)) return true;
    } catch { /* ainda não gravou */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

const resultados = {};
if (qualquerEstado || filtro === 'composer') {
  semearRuntime();
  const {filho, cdp} = await lancarBoot();
  try {
    await mandarPaginaAmbitus();
    await cdp.esperar('cartão do caderno na bandeja', `(() => { const c = document.querySelector('.notebook-card'); return !!c && (c.textContent || '').includes('pág. 2'); })()`, 30000);
    await new Promise((r) => setTimeout(r, 1600));
    await despejar(cdp, 'composer', 'pág. 2');
    await capturarJanela(filho.pid, path.join(SAIDA, `fiel-${tema}-composer.png`));
    console.log(`captura salva: fiel-${tema}-composer.png`);
    const salvo = await esperarPendenteNotebook();
    console.log(`pending com caderno: ${salvo ? 'sim' : 'NÃO (reabertura sem prova)'}`);
    if (!salvo) throw new Error('pending.json da fiel sem o caderno após mandar-pagina');
    registrarEstadoPar('composer', tema);
    resultados.composer = true;
  } finally { await derrubar(filho); }
}
if (qualquerEstado || filtro === 'reaberto') {
  if (!existsSync(path.join(RUNTIME, 'livros'))) semearRuntime();
  const {filho, cdp} = await lancarBoot();
  try {
    await cdp.esperar('cartão do caderno restaurado', `(() => { const c = document.querySelector('.notebook-card'); return !!c && (c.textContent || '').includes('pág. 2'); })()`, 30000);
    await new Promise((r) => setTimeout(r, 1600));
    await despejar(cdp, 'reaberto', 'pág. 2');
    await capturarJanela(filho.pid, path.join(SAIDA, `fiel-${tema}-reaberto.png`));
    console.log(`captura salva: fiel-${tema}-reaberto.png`);
    registrarEstadoPar('reaberto', tema);
    resultados.reaberto = true;
  } finally { await derrubar(filho); }
}
if (qualquerEstado || filtro === 'caderno') {
  if (!existsSync(path.join(RUNTIME, 'livros'))) semearRuntime();
  const {filho, cdp} = await lancarBoot();
  try {
    await clicarTexto(cdp, 'Caderno');
    await cdp.esperar('caderno de revisão', `document.body.innerText.includes('Caderno de revisão')`, 30000);
    await new Promise((r) => setTimeout(r, 1600));
    await despejar(cdp, 'caderno', 'Caderno de revisão');
    await capturarJanela(filho.pid, path.join(SAIDA, `fiel-${tema}-caderno.png`));
    console.log(`captura salva: fiel-${tema}-caderno.png`);
    registrarEstadoPar('caderno', tema);
    resultados.caderno = true;
  } finally { await derrubar(filho); }
}
console.log(`resultado fiel ${tema}: ${JSON.stringify(resultados)}`);
if (Object.values(resultados).some((v) => !v)) process.exitCode = 2;
