// @ts-check
/* Encerra SÓ o processo lançado pelo próprio roteiro (o ChildProcess
   devolvido por lancarAppIsolado) e os descendentes dele — nunca por
   nome ou linha de comando (pkill/killall/taskkill /IM ficam de fora).
   No POSIX a árvore vem de `ps`, partindo só do pid lançado; antes de
   cada sinal a hora de início do pid tem de bater com a da leitura que
   o pôs na árvore (pid reciclado não recebe sinal). Pid <= 1 e o próprio
   processo deste módulo nunca recebem sinal. No Windows a árvore é do
   `taskkill /PID <pid> /T /F`, também só pelo pid lançado. */

import {spawnSync} from 'node:child_process';
import {realpathSync} from 'node:fs';
import path from 'node:path';

/**
 * @typedef {{pid: number, ppid: number, estado?: string, inicio: string}} Processo
 * @typedef {{pid: number, comm: string, inicio: string}} ProcessoDaCopia
 * @typedef {{pid?: unknown, exitCode?: unknown, signalCode?: unknown}} FilhoLancado
 * @typedef {{
 *   listarProcessos?: () => Processo[] | null,
 *   matar?: (pid: number, sinal: string) => void,
 *   tetoMs?: number,
 *   esperaFimMs?: number,
 *   pausaMs?: number,
 * }} OpcoesEncerrarArvore
 * @typedef {{
 *   listarProcessos?: () => ProcessoDaCopia[] | null,
 *   desdeMs?: number,
 *   pidLancado?: number | null,
 * }} OpcoesListarCopia
 * @typedef {{
 *   desdeMs: number,
 *   pidLancado?: number | null,
 *   listarProcessos?: () => ProcessoDaCopia[] | null,
 *   matar?: (pid: number, sinal: string) => void,
 *   registrar?: (linha: string) => void,
 *   tetoMs?: number,
 *   esperaFimMs?: number,
 *   pausaMs?: number,
 * }} OpcoesEncerrarCopia
 * @typedef {{alvos: number[], sobreviventes: number[], metodo: string, erro?: string}} ResultadoEncerrarArvore
 */

/** @param {number} ms @returns {Promise<void>} */
function pausar(ms) {
  return new Promise((resolve) => { setTimeout(resolve, ms); });
}

/** @param {number} pid @returns {boolean} */
function pidVivo(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (erro) {
    return /** @type {NodeJS.ErrnoException} */ (erro)?.code === 'EPERM';
  }
}

/** @param {FilhoLancado|null|undefined} filho @returns {boolean} */
function filhoJaSaiu(filho) {
  if (!filho || typeof filho !== 'object') return false;
  if (!('exitCode' in filho) && !('signalCode' in filho)) return false;
  return (filho.exitCode !== undefined && filho.exitCode !== null)
    || (filho.signalCode !== undefined && filho.signalCode !== null);
}

/** @returns {Processo[] | null} */
function lerProcessosComPs() {
  const saida = spawnSync('ps', ['-eo', 'pid=,ppid=,stat=,lstart='], {
    encoding: 'utf8', timeout: 15000, maxBuffer: 16 * 1024 * 1024,
    env: {...process.env, LC_ALL: 'C', LANG: 'C', LANGUAGE: 'C'},
  });
  if (saida.error || saida.status !== 0) return null;
  /** @type {Processo[]} */
  const processos = [];
  for (const linha of String(saida.stdout ?? '').split('\n')) {
    const achado = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.+?)\s*$/.exec(linha);
    if (!achado) continue;
    const pid = Number(achado[1]);
    const ppid = Number(achado[2]);
    const inicio = achado[4].replace(/\s+/g, ' ');
    if (Number.isInteger(pid) && Number.isInteger(ppid) && inicio !== '') {
      processos.push({pid, ppid, estado: achado[3], inicio});
    }
  }
  return processos;
}

/**
 * Árvore em pós-ordem (descendentes antes do pai), partindo só do pid
 * lançado e descendo por ppid; pid <= 1 e este processo ficam de fora.
 * @param {number} raizPid @param {Processo[]} processos @returns {Processo[]}
 */
function coletarArvore(raizPid, processos) {
  /** @type {Map<number, Processo>} */
  const porPid = new Map();
  for (const processo of processos) {
    if (processo.pid <= 1 || processo.pid === process.pid) continue;
    porPid.set(processo.pid, processo);
  }
  const raiz = porPid.get(raizPid);
  if (!raiz) return [];
  /** @type {Map<number, Processo[]>} */
  const filhos = new Map();
  for (const processo of porPid.values()) {
    if (processo.ppid === processo.pid) continue;
    const lista = filhos.get(processo.ppid);
    if (lista) lista.push(processo);
    else filhos.set(processo.ppid, [processo]);
  }
  /** @type {Processo[]} */
  const ordem = [];
  /** @type {Set<number>} */
  const visitados = new Set();
  /** @param {Processo} processo */
  const visitar = (processo) => {
    if (visitados.has(processo.pid)) return;
    visitados.add(processo.pid);
    for (const filho of filhos.get(processo.pid) ?? []) visitar(filho);
    ordem.push(processo);
  };
  visitar(raiz);
  return ordem;
}

/**
 * @param {number} raizPid @param {OpcoesEncerrarArvore} opcoes
 * @returns {Promise<ResultadoEncerrarArvore>}
 */
async function encerrarNoWindows(raizPid, opcoes) {
  const esperaFimMs = opcoes.esperaFimMs ?? 1000;
  try {
    spawnSync('taskkill', ['/PID', String(raizPid), '/T', '/F'], {
      stdio: 'ignore', timeout: 15000, windowsHide: true,
    });
  } catch { /* taskkill ausente ou processo já saiu */ }
  const fim = Date.now() + esperaFimMs;
  while (pidVivo(raizPid) && Date.now() < fim) await pausar(20);
  return {
    alvos: [raizPid],
    sobreviventes: pidVivo(raizPid) ? [raizPid] : [],
    metodo: 'taskkill',
  };
}

/**
 * @param {number} raizPid @param {OpcoesEncerrarArvore} opcoes
 * @returns {Promise<ResultadoEncerrarArvore>}
 */
async function encerrarPorArvore(raizPid, opcoes) {
  const listar = opcoes.listarProcessos ?? lerProcessosComPs;
  const matar = opcoes.matar ?? ((/** @type {number} */ pid, /** @type {string} */ sinal) => {
    process.kill(pid, /** @type {NodeJS.Signals} */ (sinal));
  });
  const tetoMs = opcoes.tetoMs ?? 2000;
  const esperaFimMs = opcoes.esperaFimMs ?? 1000;
  const pausaMs = Math.max(10, opcoes.pausaMs ?? 50);

  const primeiraLeitura = listar();
  if (primeiraLeitura === null) {
    return {alvos: [], sobreviventes: [], metodo: 'ps', erro: 'ps indisponível'};
  }
  const arvore = coletarArvore(raizPid, primeiraLeitura);
  if (arvore.length === 0) return {alvos: [], sobreviventes: [], metodo: 'ps'};

  /** @param {string} sinal @returns {number[]} */
  const sinalizar = (sinal) => {
    const leitura = listar();
    if (leitura === null) return [];
    /** @type {Map<number, Processo>} */
    const agora = new Map();
    for (const processo of leitura) agora.set(processo.pid, processo);
    /** @type {number[]} */
    const enviados = [];
    for (const alvo of arvore) {
      if (alvo.pid <= 1 || alvo.pid === process.pid) continue;
      const atual = agora.get(alvo.pid);
      if (!atual || atual.inicio !== alvo.inicio) continue;
      try {
        matar(alvo.pid, sinal);
        enviados.push(alvo.pid);
      } catch { /* já saiu ou não é mais o mesmo processo */ }
    }
    return enviados;
  };

  /** @returns {Processo[]} */
  const restantes = () => {
    const leitura = listar();
    if (leitura === null) return [...arvore];
    /** @type {Map<number, Processo>} */
    const agora = new Map();
    for (const processo of leitura) agora.set(processo.pid, processo);
    return arvore.filter((alvo) => {
      const atual = agora.get(alvo.pid);
      if (!atual || atual.inicio !== alvo.inicio) return false;
      return !String(atual.estado ?? '').startsWith('Z');
    });
  };

  sinalizar('SIGTERM');
  let sobrando = restantes();
  const ateTermo = Date.now() + tetoMs;
  while (sobrando.length > 0 && Date.now() < ateTermo) {
    await pausar(pausaMs);
    sobrando = restantes();
  }
  if (sobrando.length > 0) {
    sinalizar('SIGKILL');
    sobrando = restantes();
    const ateKill = Date.now() + esperaFimMs;
    while (sobrando.length > 0 && Date.now() < ateKill) {
      await pausar(pausaMs);
      sobrando = restantes();
    }
  }
  return {alvos: arvore.map((processo) => processo.pid), sobreviventes: sobrando.map((processo) => processo.pid), metodo: 'ps'};
}

/**
 * Encerra o filho lançado (e os descendentes dele) sem tocar em nenhum
 * outro processo. Devolve os pids da árvore e os que resistiram.
 * @param {FilhoLancado|null|undefined} filho
 * @param {OpcoesEncerrarArvore} [opcoes]
 * @returns {Promise<ResultadoEncerrarArvore>}
 */
export async function encerrarArvoreDoFilho(filho, opcoes = {}) {
  if (filhoJaSaiu(filho)) return {alvos: [], sobreviventes: [], metodo: 'nenhum'};
  const bruto = filho && typeof filho === 'object' ? filho.pid : undefined;
  const raizPid = typeof bruto === 'number' ? bruto : NaN;
  if (!Number.isInteger(raizPid) || raizPid <= 1 || raizPid === process.pid) {
    return {alvos: [], sobreviventes: [], metodo: 'nenhum'};
  }
  if (process.platform === 'win32' && !opcoes.listarProcessos && !opcoes.matar) {
    return encerrarNoWindows(raizPid, opcoes);
  }
  return encerrarPorArvore(raizPid, opcoes);
}

const MESES_EM_INGLES = new Map([
  ['Jan', 0], ['Feb', 1], ['Mar', 2], ['Apr', 3], ['May', 4], ['Jun', 5],
  ['Jul', 6], ['Aug', 7], ['Sep', 8], ['Oct', 9], ['Nov', 10], ['Dec', 11],
]);

/**
 * Converte `lstart` do `ps` (locale C: `Wed Dec 18 10:00:05 2026`) na
 * hora local em ms; inválido devolve null e o processo nunca é sinalizado.
 * @param {string} inicio @returns {number | null}
 */
function inicioEmMs(inicio) {
  if (typeof inicio !== 'string') return null;
  const normalizado = inicio.trim().replace(/\s+/g, ' ');
  const achado = /^[A-Z][a-z]{2} ([A-Z][a-z]{2}) (\d{1,2}) (\d{2}):(\d{2}):(\d{2}) (\d{4})$/.exec(normalizado);
  if (!achado) return null;
  const mes = MESES_EM_INGLES.get(achado[1]);
  if (mes === undefined) return null;
  const ms = new Date(Number(achado[6]), mes, Number(achado[2]), Number(achado[3]),
    Number(achado[4]), Number(achado[5])).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Os caminhos aceitos do executável da cópia: o absoluto e o realpath
 * (symlink `/var` × `/private/var` no macOS). A comparação com `comm`
 * é sempre EXATA (===), nunca prefixo ou padrão.
 * @param {string} caminhoBinario @returns {string[]}
 */
export function caminhosExatosDaCopia(caminhoBinario) {
  if (typeof caminhoBinario !== 'string' || caminhoBinario.trim() === '') {
    throw new Error(`caminhoBinario=${JSON.stringify(caminhoBinario)}; esperado caminho do executável da cópia (ex.: .../Summa.app/Contents/MacOS/summa-nativo-tauri)`);
  }
  const absoluto = path.resolve(caminhoBinario);
  const caminhos = new Set([absoluto]);
  try { caminhos.add(realpathSync(absoluto)); } catch { /* sem arquivo em disco: vale só o absoluto */ }
  return [...caminhos];
}

/** @returns {ProcessoDaCopia[] | null} */
function lerProcessosCopiaComPs() {
  const saida = spawnSync('ps', ['-eo', 'pid=,lstart=,comm='], {
    encoding: 'utf8', timeout: 15000, maxBuffer: 16 * 1024 * 1024,
    env: {...process.env, LC_ALL: 'C', LANG: 'C', LANGUAGE: 'C'},
  });
  if (saida.error || saida.status !== 0) return null;
  /** @type {ProcessoDaCopia[]} */
  const processos = [];
  for (const linha of String(saida.stdout ?? '').split('\n')) {
    const achado = /^\s*(\d+)\s+(\S+\s+\S+\s+\S+\s+\S+\s+\S+)\s+(.+?)\s*$/.exec(linha);
    if (!achado) continue;
    const pid = Number(achado[1]);
    const inicio = achado[2].replace(/\s+/g, ' ');
    const comm = achado[3].trim();
    if (Number.isInteger(pid) && pid > 0 && comm !== '') processos.push({pid, comm, inicio});
  }
  return processos;
}

/**
 * Processo elegível pelo lançamento do teste? `lstart` tem resolução de
 * 1 s (segundo truncado): um processo do MESMO segundo do lançamento não
 * prova ter nascido depois e fica de fora; só o `pidLancado` (pid
 * original devolvido pelo spawn do teste) é aceito nesse mesmo segundo.
 * O app reaberto pelo `open`/LaunchServices nasce em segundo posterior.
 * @param {ProcessoDaCopia} processo @param {number} desdeMs
 * @param {number | null | undefined} pidLancado @returns {boolean}
 */
function nascidoPeloLancamento(processo, desdeMs, pidLancado) {
  if (!Number.isInteger(processo.pid) || processo.pid <= 1 || processo.pid === process.pid) return false;
  if (typeof desdeMs !== 'number' || !Number.isFinite(desdeMs)) return false;
  const inicioMs = inicioEmMs(processo.inicio);
  if (inicioMs === null) return false;
  const segundoLancamento = Math.floor(desdeMs / 1000) * 1000;
  if (Number.isInteger(pidLancado) && pidLancado > 1 && processo.pid === pidLancado) {
    return inicioMs >= segundoLancamento;
  }
  return inicioMs > segundoLancamento;
}

/**
 * Leitura SÓ de processos da cópia (nunca sinaliza): `ps` com pid +
 * lstart + comm, casando `comm` por igualdade EXATA com o caminho do
 * executável da cópia (absoluto ou realpath). Com `desdeMs`, aplica a
 * mesma regra de nascimento do encerramento.
 * @param {string} caminhoBinario @param {OpcoesListarCopia} [opcoes]
 * @returns {ProcessoDaCopia[]}
 */
export function listarProcessosDaCopia(caminhoBinario, opcoes = {}) {
  const caminhos = caminhosExatosDaCopia(caminhoBinario);
  const listar = opcoes.listarProcessos ?? lerProcessosCopiaComPs;
  const processos = listar();
  if (!Array.isArray(processos)) {
    throw new Error('ps não trouxe pid/lstart/comm; esperado leitura de processos para conferir a cópia');
  }
  const daCopia = processos.filter((p) => Number.isInteger(p.pid) && p.pid > 1 && p.pid !== process.pid
    && typeof p.comm === 'string' && caminhos.includes(p.comm));
  if (opcoes.desdeMs === undefined) return daCopia;
  return daCopia.filter((p) => nascidoPeloLancamento(p, /** @type {number} */ (opcoes.desdeMs), opcoes.pidLancado));
}

/**
 * Encerra os processos da cópia criada pelo teste, achados sem expressão
 * de busca: `ps` lista pid + lstart + comm e só aceita `comm === caminho
 * exato do executável da cópia` (absoluto ou realpath) e nascimento
 * depois do lançamento. Confere caminho e início de novo imediatamente
 * antes de CADA sinal; manda SIGTERM, espera, e SIGKILL só no mesmo pid
 * reconferecido. Registra pid + caminho no log a cada sinal. Sobrou
 * processo da cópia que não cumpra as regras: não mata, falha com pid,
 * caminho e início.
 * @param {string} caminhoBinario @param {OpcoesEncerrarCopia} opcoes
 * @returns {Promise<{alvos: number[], encerrados: number[], sinais: Array<{pid: number, sinal: string}>}>}
 */
export async function encerrarProcessosDaCopia(caminhoBinario, opcoes) {
  if (!opcoes || typeof opcoes.desdeMs !== 'number' || !Number.isFinite(opcoes.desdeMs)) {
    throw new Error(`desdeMs=${JSON.stringify(opcoes?.desdeMs)}; esperado instante do lançamento em ms`);
  }
  const caminhos = caminhosExatosDaCopia(caminhoBinario);
  const listar = opcoes.listarProcessos ?? lerProcessosCopiaComPs;
  const matar = opcoes.matar ?? ((/** @type {number} */ pid, /** @type {string} */ sinal) => {
    process.kill(pid, /** @type {NodeJS.Signals} */ (sinal));
  });
  const registrar = opcoes.registrar ?? ((/** @type {string} */ linha) => { console.log(linha); });
  const tetoMs = opcoes.tetoMs ?? 2000;
  const esperaFimMs = opcoes.esperaFimMs ?? 1000;
  const pausaMs = Math.max(10, opcoes.pausaMs ?? 50);
  const desdeMs = opcoes.desdeMs;
  const pidLancado = opcoes.pidLancado ?? null;

  /** @returns {ProcessoDaCopia[]} */
  const ler = () => {
    const lista = listar();
    if (!Array.isArray(lista)) {
      throw new Error('ps não trouxe pid/lstart/comm; esperado leitura de processos para conferir a cópia');
    }
    return lista;
  };
  /** @param {ProcessoDaCopia} p @returns {boolean} */
  const daCopiaExata = (p) => Number.isInteger(p.pid) && p.pid > 1 && p.pid !== process.pid
    && typeof p.comm === 'string' && caminhos.includes(p.comm);

  const alvos = listarProcessosDaCopia(caminhoBinario, {listarProcessos: listar, desdeMs, pidLancado});
  /** @type {Array<{pid: number, sinal: string}>} */
  const sinais = [];
  /** @type {Set<number>} */
  const encerrados = new Set();

  /** @param {ProcessoDaCopia} alvo @returns {ProcessoDaCopia | null} */
  const confirmar = (alvo) => {
    let lista;
    try { lista = listar(); } catch { return null; }
    if (!Array.isArray(lista)) return null;
    const atual = lista.find((p) => p.pid === alvo.pid);
    if (!atual || !daCopiaExata(atual)) return null;
    if (atual.comm !== alvo.comm || atual.inicio !== alvo.inicio) return null;
    if (!nascidoPeloLancamento(atual, desdeMs, pidLancado)) return null;
    return atual;
  };

  /** @returns {ProcessoDaCopia[]} */
  const vivosDosAlvos = () => {
    let lista;
    try { lista = listar(); } catch { return [...alvos]; }
    if (!Array.isArray(lista)) return [...alvos];
    /** @type {Map<number, ProcessoDaCopia>} */
    const porPid = new Map();
    for (const p of lista) if (Number.isInteger(p.pid)) porPid.set(p.pid, p);
    return alvos.filter((alvo) => {
      const atual = porPid.get(alvo.pid);
      if (!atual || !daCopiaExata(atual)) return false;
      if (atual.comm !== alvo.comm || atual.inicio !== alvo.inicio) return false;
      return nascidoPeloLancamento(atual, desdeMs, pidLancado);
    });
  };

  /** @param {string} sinal */
  const sinalizar = (sinal) => {
    for (const alvo of alvos) {
      const confirmado = confirmar(alvo);
      if (!confirmado) continue;
      registrar(`[copia] ${sinal} pid=${confirmado.pid} caminho=${confirmado.comm} inicio=${confirmado.inicio}`);
      try {
        matar(confirmado.pid, sinal);
        sinais.push({pid: confirmado.pid, sinal});
        encerrados.add(confirmado.pid);
      } catch { /* já morreu entre a conferência e o sinal */ }
    }
  };

  sinalizar('SIGTERM');
  let restam = vivosDosAlvos();
  const ateTermo = Date.now() + tetoMs;
  while (restam.length > 0 && Date.now() < ateTermo) {
    await pausar(pausaMs);
    restam = vivosDosAlvos();
  }
  if (restam.length > 0) {
    sinalizar('SIGKILL');
    restam = vivosDosAlvos();
    const ateKill = Date.now() + esperaFimMs;
    while (restam.length > 0 && Date.now() < ateKill) {
      await pausar(pausaMs);
      restam = vivosDosAlvos();
    }
  }

  const sobras = ler().filter(daCopiaExata);
  if (sobras.length > 0) {
    const detalhe = sobras
      .map((p) => `pid=${p.pid} caminho=${p.comm} inicio=${p.inicio}`).join('; ');
    throw new Error(`sobraram processos da cópia que não cumprem as regras de encerramento: ${detalhe}`);
  }
  return {alvos: alvos.map((p) => p.pid), encerrados: [...encerrados], sinais};
}
