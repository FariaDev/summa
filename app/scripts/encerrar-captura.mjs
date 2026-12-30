// @ts-check
/* Limpeza comum das provas (fix-isolamento): apaga SÓ o
   armazenamento webview da própria base (identificador derivado
   do caminho absoluto da pasta da casca — o mesmo que o Rust usa
   no `profile_identifier`, ver isolamento_webview.rs) e encerra o
   `opencode serve` que a própria prova subiu, identificado pelo
   banco aberto dentro da base isolada — nunca pelo nome, nunca o
   serve que usa ~/.local/share real nem o `opencode serve
   --service`. O ponto de entrada dos roteiros é
   `encerrarCapturaIsolada` (assíncrono, para o finally) e, para o
   gancho de saída de isolamento-captura.mjs, a versão síncrona
   `encerrarCapturaIsoladaSincrono`. */

import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, realpathSync, rmSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

/** Erro nomeado da limpeza (mesmo formato do isolamento). */
export class ErroEncerramentoCaptura extends Error {
  /** @param {string} codigo @param {string} detalhe */
  constructor(codigo, detalhe) {
    super(`${codigo}: ${detalhe}`);
    this.codigo = codigo;
  }
}

/**
 * As pastas de dados REAIS do usuário (porte e fiel), por plataforma:
 * espelho de `dir_casca_de`/`PASTA_DE_DADOS` no Rust (`lib.rs`) mais o
 * userData default da fiel — macOS
 * `Library/Application Support/<pasta>`, Windows `%APPDATA%/<pasta>`
 * (reserva `AppData/Roaming` sob a casa), demais
 * `<XDG_CONFIG_HOME|~/.config>/<pasta>`, com <pasta> sendo `Summa`,
 * `Mesa de Estudos` (1.5.3) e `Summa Nativo` (porte). É a lista que o
 * validador de ambiente recusa e a que o retrato fotografa por `lstat`.
 * @param {{casaReal?: string, plataforma?: string, appdata?: string,
 *          xdgConfig?: string, incluirRuntimeDoConfig?: boolean}} [opcoes]
 * @returns {string[]}
 */
export function caminhosDeDadosReais(opcoes = {}) {
  const base = pastaBaseDeDados(opcoes);
  const caminhos = ['Summa', 'Mesa de Estudos', 'Summa Nativo'].map((pasta) => path.join(base, pasta));
  if (opcoes.incluirRuntimeDoConfig) {
    const runtime = pastaRuntimeDoConfigReal(opcoes);
    if (runtime !== null && !caminhos.includes(runtime)) caminhos.push(runtime);
  }
  return caminhos;
}

/**
 * A pasta-base dos dados reais (`Application Support`, `%APPDATA%` ou
 * `<XDG_CONFIG_HOME|~/.config>`), sem a pasta do app.
 * @param {{casaReal?: string, plataforma?: string, appdata?: string,
 *          xdgConfig?: string}} [opcoes]
 * @returns {string}
 */
function pastaBaseDeDados(opcoes = {}) {
  const plataforma = opcoes.plataforma ?? process.platform;
  const casa = opcoes.casaReal ?? homedir();
  if (plataforma === 'darwin') return path.join(casa, 'Library', 'Application Support');
  if (plataforma === 'win32') {
    return opcoes.appdata && opcoes.appdata !== ''
      ? opcoes.appdata : path.join(casa, 'AppData', 'Roaming');
  }
  return opcoes.xdgConfig && opcoes.xdgConfig !== ''
    ? opcoes.xdgConfig : path.join(casa, '.config');
}

/**
 * A pasta de dados do usuário apontada por `runtimePath` no
 * `config.json` real de "Mesa de Estudos" (na 1.5.3, desk.json,
 * review.json, study-stats.json, livros/ e free/ moram nela — pode
 * estar em qualquer lugar do disco). Lê só essa chave; o caminho
 * nunca vai para mensagens. Sem config ou sem a chave: null (valem
 * só as pastas fixas). Chave presente apontando para pasta
 * inexistente, ou config ilegível: erro claro — seguir sem esse
 * caminho seria validar/fotografar uma lista furada.
 * @param {{casaReal?: string, plataforma?: string, appdata?: string,
 *          xdgConfig?: string}} [opcoes]
 * @returns {string|null}
 */
export function pastaRuntimeDoConfigReal(opcoes = {}) {
  const pastaMesa = path.join(pastaBaseDeDados(opcoes), 'Mesa de Estudos');
  const caminhoConfig = path.join(pastaMesa, 'config.json');
  if (!existsSync(caminhoConfig)) return null;
  /** @type {unknown} */
  let config;
  try {
    config = JSON.parse(readFileSync(caminhoConfig, 'utf8'));
  } catch {
    throw new ErroEncerramentoCaptura('ERRO_CONFIG_RUNTIME',
      'config.json real ilegível (JSON inválido); esperado JSON com a chave runtimePath legível — recusando seguir sem saber a pasta de dados real');
  }
  const runtimePath = /** @type {{runtimePath?: unknown}|null} */ (config)?.runtimePath;
  if (typeof runtimePath !== 'string' || runtimePath.trim() === '') return null;
  const resolvido = path.resolve(pastaMesa, runtimePath.trim());
  if (!existsSync(resolvido)) {
    throw new ErroEncerramentoCaptura('ERRO_CONFIG_RUNTIME',
      'runtimePath do config.json real aponta para pasta inexistente; esperado pasta existente — recusando validar/fotografar sem esse caminho');
  }
  return resolvido;
}

/**
 * Caminho absoluto com os symlinks resolvidos no trecho que existe
 * em disco; o restante é lexical (como `path.resolve`). Um caminho
 * que chega à pasta real por symlink resolve para ela e cai na
 * comparação do validador.
 * @param {string} caminho @returns {string}
 */
export function caminhoRealResolvido(caminho) {
  let atual = path.resolve(caminho);
  /** @type {string[]} */
  const resto = [];
  while (!existsSync(atual)) {
    const pai = path.dirname(atual);
    if (pai === atual) break;
    resto.unshift(path.basename(atual));
    atual = pai;
  }
  let resolvido = atual;
  try { resolvido = realpathSync(atual); } catch { resolvido = atual; }
  return resto.length > 0 ? path.join(resolvido, ...resto) : resolvido;
}

/**
 * @typedef {{base: string, userDataDir: string, homeIso: string,
 *            tmpDir: string, runtimeDir: string}} BaseIsoladaLimpeza
 * @typedef {{plataforma?: string, casa?: string, bundleId?: string,
 *            localAppData?: string}} OpcoesCaminhoWebview
 * @typedef {{pid: number, comando: string, arquivos: string[]}} ProcessoServe
 * @typedef {{raizes?: string[], casaReal?: string, plataforma?: string,
 *            listarProcessos?: (raizes: string[]) => ProcessoServe[],
 *            matar?: (pid: number, sinal: string) => void,
 *            tetoMs?: number}} OpcoesEncerrarServe
 * @typedef {{sobreviventes: ProcessoServe[], verificavel: boolean}} VerificacaoServes
 * @typedef {{raizes?: string[], casaReal?: string, plataforma?: string,
 *            casa?: string, bundleId?: string, localAppData?: string,
 *            listarProcessos?: (raizes: string[]) => ProcessoServe[],
 *            matar?: (pid: number, sinal: string) => void,
 *            tetoMs?: number}} OpcoesEncerrarCaptura
 */

/**
 * O identificador do armazenamento da base: primeiros 16 bytes do
 * SHA-256 do caminho absoluto da pasta da casca, em hex minúsculo
 * (32 caracteres) — o espelho exato de `identificador_armazenamento`
 * no Rust. Pura.
 * @param {string} dirCascaEfetivo @returns {string}
 */
export function identificadorArmazenamentoWebview(dirCascaEfetivo) {
  if (typeof dirCascaEfetivo !== 'string' || dirCascaEfetivo.trim() === '') {
    throw new ErroEncerramentoCaptura('ERRO_USO',
      `dirCascaEfetivo=${JSON.stringify(dirCascaEfetivo)}; esperado caminho não vazio da pasta da casca da prova (ex.: o runtime semeado)`);
  }
  const absoluto = path.resolve(dirCascaEfetivo);
  return createHash('sha256').update(absoluto, 'utf8').digest('hex').slice(0, 32);
}

/**
 * O UUID (8-4-4-4-12 maiúsculo) do identificador: é o nome que o
 * WebKit dá à pasta do perfil com `WKWebsiteDataStore(forIdentifier:)`.
 * @param {string} hex 32 hex do identificador @returns {string}
 */
export function uuidDoIdentificador(hex) {
  if (typeof hex !== 'string' || !/^[0-9a-f]{32}$/.test(hex)) {
    throw new ErroEncerramentoCaptura('ERRO_ISOLAMENTO',
      `identificador=${JSON.stringify(hex)}; esperado 32 hex minúsculos (sha256 truncado do caminho absoluto)`);
  }
  const maiusculo = hex.toUpperCase();
  return `${maiusculo.slice(0, 8)}-${maiusculo.slice(8, 12)}-${maiusculo.slice(12, 16)}-${maiusculo.slice(16, 20)}-${maiusculo.slice(20)}`;
}

/** O bundle-id do conf do Tauri (lido uma vez; literal é o reserva). */
let bundleIdEmCache = null;
/** @returns {string} */
function bundleIdPadrao() {
  if (bundleIdEmCache !== null) return bundleIdEmCache;
  const aqui = path.dirname(fileURLToPath(import.meta.url));
  bundleIdEmCache = JSON.parse(readFileSync(
    path.join(aqui, '..', 'src-tauri', 'tauri.conf.json'), 'utf8')).identifier;
  return bundleIdEmCache;
}

/**
 * O caminho do armazenamento webview da base, por plataforma:
 * macOS `~/Library/WebKit/<bundle>/WebsiteDataStore/<uuid>`; Windows
 * `<LOCALAPPDATA>/<bundle>/EBWebView/WV2Profile_<hex>` (pasta do
 * perfil WebView2); Linux `<casca>/xdg-data/principal/webview-<hex>`
 * (o `data_directory` derivado no Rust). Plataforma sem caminho
 * derivado devolve null (nada a apagar por esta conta).
 * @param {string} dirCascaEfetivo
 * @param {OpcoesCaminhoWebview} [opcoes]
 * @returns {{caminho: string|null, hex: string, plataforma: string}}
 */
export function caminhoArmazenamentoWebview(dirCascaEfetivo, opcoes = {}) {
  const plataforma = opcoes.plataforma ?? process.platform;
  const hex = identificadorArmazenamentoWebview(dirCascaEfetivo);
  const casa = opcoes.casa ?? homedir();
  const bundleId = opcoes.bundleId ?? bundleIdPadrao();
  if (plataforma === 'darwin') {
    /* O WebKit guarda cada loja por identificador em
       `WebsiteDataStore/<uuid minúsculo>` (medido no disco), ao
       lado do `WebsiteData` compartilhado, que nunca se apaga. */
    return {
      caminho: path.join(casa, 'Library/WebKit', bundleId, 'WebsiteDataStore', uuidDoIdentificador(hex).toLowerCase()),
      hex, plataforma,
    };
  }
  if (plataforma === 'win32') {
    const local = opcoes.localAppData
      ?? path.join(path.dirname(path.resolve(dirCascaEfetivo)), 'local');
    return {
      caminho: path.join(local, bundleId, 'EBWebView', `WV2Profile_${hex}`),
      hex, plataforma,
    };
  }
  if (plataforma === 'linux') {
    return {
      caminho: path.join(path.resolve(dirCascaEfetivo), 'xdg-data', 'principal', `webview-${hex}`),
      hex, plataforma,
    };
  }
  return {caminho: null, hex, plataforma};
}

/**
 * Valida o caminho derivado ANTES de apagar: o último segmento tem
 * de ser exatamente o identificador desta base, com os pais
 * esperados da plataforma. Qualquer desvio recusa — apagar a pasta
 * `WebsiteData` compartilhada ou o armazenamento alheio é o erro
 * que esta função existe para não cometer.
 * @param {string} caminho @param {{hex: string, plataforma: string,
 *   dirCascaEfetivo: string, bundleId: string}} esperado
 * @returns {true}
 */
function validarCaminhoDoArmazenamento(caminho, esperado) {
  const partes = caminho.split(path.sep).filter((p) => p !== '');
  const ultimo = partes.at(-1) ?? '';
  const penultimo = partes.at(-2) ?? '';
  const invalido = () => new ErroEncerramentoCaptura('ERRO_ISOLAMENTO',
    `caminho=${JSON.stringify(caminho)}; esperado só a pasta do identificador ${esperado.hex} `
    + `(${esperado.plataforma}) sob ${JSON.stringify(penultimo)} — recusando apagar`);
  if (esperado.plataforma === 'darwin') {
    const uuid = uuidDoIdentificador(esperado.hex).toLowerCase();
    if (ultimo !== uuid || penultimo !== 'WebsiteDataStore') throw invalido();
  } else if (esperado.plataforma === 'win32') {
    if (ultimo !== `WV2Profile_${esperado.hex}` || penultimo !== 'EBWebView') throw invalido();
  } else if (esperado.plataforma === 'linux') {
    const dentroDaCasca = path.resolve(caminho)
      .startsWith(path.join(path.resolve(esperado.dirCascaEfetivo), 'xdg-data', 'principal'));
    if (ultimo !== `webview-${esperado.hex}` || penultimo !== 'principal' || !dentroDaCasca) {
      throw invalido();
    }
  } else {
    throw invalido();
  }
  return true;
}

/**
 * Apaga só o armazenamento webview DESTA base (síncrono: serve
 * para o finally e para o gancho de saída). Devolve o caminho
 * apagado, ou null quando ele não existia. Nunca apaga a pasta
 * compartilhada: valida o identificador antes (acima).
 * @param {string} dirCascaEfetivo
 * @param {OpcoesCaminhoWebview} [opcoes]
 * @returns {{caminho: string, apagado: boolean, hex: string}|null}
 */
export function apagarArmazenamentoWebview(dirCascaEfetivo, opcoes = {}) {
  const {caminho, hex, plataforma} = caminhoArmazenamentoWebview(dirCascaEfetivo, opcoes);
  if (caminho === null) return null;
  validarCaminhoDoArmazenamento(caminho, {
    hex, plataforma, dirCascaEfetivo,
    bundleId: opcoes.bundleId ?? bundleIdPadrao(),
  });
  const existia = existsSync(caminho);
  if (!existia) return {caminho, apagado: false, hex};
  rmSync(caminho, {recursive: true, force: true});
  return {caminho, apagado: !existsSync(caminho), hex};
}

/**
 * É o `opencode serve` DESTA prova? Pura: comando com opencode +
 * serve, banco `opencode/opencode.db` aberto sob uma das raízes
 * da prova, sem `--service` e fora do `~/.local/share` real. O
 * banco aberto é a identificação — nome parecido, de outra prova
 * ou do usuário, nunca encerra.
 * @param {ProcessoServe} processo
 * @param {{raizes: string[], casaReal?: string}} alvos
 * @returns {boolean}
 */
export function ehOpencodeServeDaBase(processo, alvos) {
  const {pid, comando, arquivos} = processo;
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return false;
  if (!/\bopencode\b/.test(comando) || !/\bserve\b/.test(comando)) return false;
  if (comando.includes('--service')) return false;
  const casaReal = alvos.casaReal ?? homedir();
  /* Resolvido como os arquivos abaixo: no Windows o `path.join` não
     traz a letra do disco e a guarda do banco real não casava. */
  const compartilhoReal = path.resolve(casaReal, '.local', 'share');
  const raizes = alvos.raizes.filter((r) => typeof r === 'string' && r !== '')
    .map((r) => path.resolve(r));
  return arquivos.some((arquivo) => {
    if (!/(^|[\\/])opencode[\\/]opencode\.db(-wal|-shm)?$/.test(arquivo)) return false;
    const absoluto = path.resolve(arquivo);
    if (absoluto === compartilhoReal || absoluto.startsWith(compartilhoReal + path.sep)) {
      return false;
    }
    return raizes.some((raiz) => absoluto === raiz || absoluto.startsWith(raiz + path.sep));
  });
}

/**
 * Coleta os processos a encerrar: `lsof +D` em cada raiz (quem tem
 * arquivo aberto na base), com o comando lido do `ps`. Sem
 * lsof/ps (Windows), devolve [] — sem o banco aberto à vista, não
 * se encerra processo pelo nome.
 * @param {string[]} raizes @returns {ProcessoServe[]}
 */
function coletarProcessosDaBase(raizes) {
  /** @type {Map<number, Set<string>>} */
  const porPid = new Map();
  for (const raiz of raizes) {
    const absoluta = path.resolve(raiz);
    if (!existsSync(absoluta)) continue;
    const saida = spawnSync('lsof', ['-n', '-a', '-F', 'n', '+D', absoluta],
      {encoding: 'utf8', timeout: 30000});
    let pidAtual = 0;
    for (const linha of String(saida.stdout ?? '').split('\n')) {
      if (linha.startsWith('p')) {
        pidAtual = Number(linha.slice(1));
        if (Number.isInteger(pidAtual) && pidAtual > 0 && !porPid.has(pidAtual)) {
          porPid.set(pidAtual, new Set());
        }
      } else if (linha.startsWith('n') && pidAtual > 0 && porPid.has(pidAtual)) {
        porPid.get(pidAtual)?.add(linha.slice(1));
      }
    }
  }
  return [...porPid.entries()].map(([pid, arquivos]) => {
    const comando = spawnSync('ps', ['-o', 'command=', '-p', String(pid)],
      {encoding: 'utf8', timeout: 10000});
    return {pid, comando: String(comando.stdout ?? '').trim(), arquivos: [...arquivos]};
  });
}

/** @param {number} ms */
function dormirSincrono(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * Encerra (SIGTERM, teto, SIGKILL) os serves da base — versão
 * síncrona para o gancho de saída. Devolve os pids encerrados.
 * @param {string[]} raizes @param {OpcoesEncerrarServe} [opcoes]
 * @returns {number[]}
 */
export function encerrarOpencodeServeDaBaseSincrono(raizes, opcoes = {}) {
  const tetoMs = opcoes.tetoMs ?? 3000;
  const listar = opcoes.listarProcessos ?? coletarProcessosDaBase;
  const matar = opcoes.matar ?? ((/** @type {number} */ pid, /** @type {string} */ sinal) => {
    process.kill(pid, /** @type {NodeJS.Signals} */ (sinal));
  });
  const alvos = listar(raizes).filter((p) =>
    ehOpencodeServeDaBase(p, {raizes, casaReal: opcoes.casaReal}));
  /** @type {number[]} */
  const encerrados = [];
  for (const alvo of alvos) {
    try { matar(alvo.pid, 'SIGTERM'); } catch { continue; }
    const fim = Date.now() + tetoMs;
    let vivo = true;
    while (Date.now() < fim) {
      try { process.kill(alvo.pid, 0); } catch { vivo = false; break; }
      dormirSincrono(100);
    }
    if (vivo) {
      try { matar(alvo.pid, 'SIGKILL'); } catch { /* já morreu */ }
      const fimKill = Date.now() + 2000;
      while (Date.now() < fimKill) {
        try { process.kill(alvo.pid, 0); } catch { vivo = false; break; }
        dormirSincrono(100);
      }
    }
    if (!vivo) encerrados.push(alvo.pid);
  }
  return encerrados;
}

/**
 * Coleta com declaração de capacidade: sem `lsof`/`ps` no PATH não há
 * como identificar o serve pela base — o chamador declara a lacuna em
 * vez de fingir que conferiu.
 * @param {string[]} raizes
 * @returns {{processos: ProcessoServe[], verificavel: boolean}}
 */
function coletarProcessosComVerificacao(raizes) {
  for (const ferramenta of ['lsof', 'ps']) {
    const sondagem = spawnSync(ferramenta, ferramenta === 'lsof' ? ['-v'] : ['-o', 'command=', '-p', '1'],
      {encoding: 'utf8', timeout: 10000});
    if (sondagem.error) return {processos: [], verificavel: false};
  }
  return {processos: coletarProcessosDaBase(raizes), verificavel: true};
}

/**
 * A base (raiz da prova) a que um processo serve pertence: a raiz
 * sob a qual está o banco aberto dele. Sem casamento, a raiz crua
 * (o erro nomeia onde procurou).
 * @param {ProcessoServe} processo @param {string[]} raizes @returns {string}
 */
function baseDoProcessoServe(processo, raizes) {
  for (const raiz of raizes) {
    const absoluta = path.resolve(raiz);
    if (processo.arquivos.some((arquivo) => {
      const arquivoAbs = path.resolve(arquivo);
      return arquivoAbs === absoluta || arquivoAbs.startsWith(absoluta + path.sep);
    })) return absoluta;
  }
  return raizes[0] ?? '(sem base)';
}

/**
 * Os `opencode serve` DESTA base que ainda vivem agora. No Windows
 * não há `lsof` e o filho não anuncia o PID ao roteiro (o porte lê só
 * a porta no stdout dele): identificação pela base não é verificável
 * — `verificavel: false` declara a lacuna; serve alheio (`--service`,
 * banco real, outra base) nunca conta como sobrevivente.
 * @param {string[]} raizes @param {OpcoesEncerrarServe} [opcoes]
 * @returns {VerificacaoServes}
 */
export function servesSobreviventesDaBase(raizes, opcoes = {}) {
  if (!Array.isArray(raizes) || raizes.length === 0) return {sobreviventes: [], verificavel: true};
  const plataforma = opcoes.plataforma ?? process.platform;
  /** @type {{processos: ProcessoServe[], verificavel: boolean}} */
  let coletados;
  if (opcoes.listarProcessos) {
    coletados = {processos: opcoes.listarProcessos(raizes), verificavel: true};
  } else if (plataforma === 'win32') {
    return {sobreviventes: [], verificavel: false};
  } else {
    coletados = coletarProcessosComVerificacao(raizes);
  }
  if (!coletados.verificavel) return {sobreviventes: [], verificavel: false};
  return {
    sobreviventes: coletados.processos.filter((p) =>
      ehOpencodeServeDaBase(p, {raizes, casaReal: opcoes.casaReal})),
    verificavel: true,
  };
}

/**
 * Guarda pós-limpeza: sobrou serve da base, o roteiro reprova com o
 * PID e a base na mensagem (o gancho de saída traduz isto em código
 * de saída diferente de zero). Lacuna declarada (Windows/sem lsof)
 * não reprova — devolve `verificavel: false` para o chamador avisar.
 * @param {string[]} raizes @param {OpcoesEncerrarServe} [opcoes]
 * @returns {VerificacaoServes}
 */
export function exigirSemServeSobrevivente(raizes, opcoes = {}) {
  const verificacao = servesSobreviventesDaBase(raizes, opcoes);
  if (verificacao.sobreviventes.length === 0) return verificacao;
  const detalhe = verificacao.sobreviventes
    .map((p) => `pid=${p.pid} base=${baseDoProcessoServe(p, raizes)}`).join('; ');
  throw new ErroEncerramentoCaptura('ERRO_SERVE_SOBREVIVENTE',
    `${detalhe}; esperado nenhum opencode serve da base após a limpeza — o roteiro tem de sair com código diferente de zero`);
}

/**
 * A mesma limpeza, assíncrona (para o `finally` do roteiro):
 * SIGTERM nos serves da base, espera o teto, SIGKILL nos teimosos.
 * @param {string[]} raizes @param {OpcoesEncerrarServe} [opcoes]
 * @returns {Promise<number[]>}
 */
export async function encerrarOpencodeServeDaBase(raizes, opcoes = {}) {
  /* O trabalho é curto e já bloqueia nos subprocessos (lsof/ps);
     a versão síncrona é a única implementação, chamada daqui. */
  return encerrarOpencodeServeDaBaseSincrono(raizes, opcoes);
}

/**
 * As raízes e pastas da casca da limpeza a partir da base e das
 * opções: raiz padrão é a própria base; pasta padrão é o runtime
 * da base. `opcoes.raizes` cobre o roteiro legado cujo HOME de
 * prova mora fora da base do módulo.
 * @param {BaseIsoladaLimpeza|null} iso
 * @param {string|string[]} [dirsCasca]
 * @param {OpcoesEncerrarCaptura} [opcoes]
 * @returns {{raizes: string[], dirsCasca: string[]}}
 */
function alvosDaLimpeza(iso, dirsCasca, opcoes) {
  const raizes = opcoes?.raizes && opcoes.raizes.length > 0
    ? opcoes.raizes
    : (iso ? [iso.base] : []);
  const lista = dirsCasca === undefined
    ? (iso ? [iso.runtimeDir] : [])
    : (Array.isArray(dirsCasca) ? dirsCasca : [dirsCasca]);
  return {raizes, dirsCasca: lista.filter((d) => typeof d === 'string' && d !== '')};
}

/**
 * O fim da prova, síncrono (gancho de saída): encerra os serves
 * da base e apaga o armazenamento webview de cada pasta da casca.
 * @param {BaseIsoladaLimpeza|null} iso
 * @param {string|string[]} [dirsCasca]
 * @param {OpcoesEncerrarCaptura} [opcoes]
 * @returns {{opencodeEncerrados: number[], armazenamentosApagados: string[], serveNaoVerificavel: string[]}}
 */
export function encerrarCapturaIsoladaSincrono(iso, dirsCasca, opcoes = {}) {
  const alvos = alvosDaLimpeza(iso, dirsCasca, opcoes);
  const opencodeEncerrados = alvos.raizes.length > 0
    ? encerrarOpencodeServeDaBaseSincrono(alvos.raizes, opcoes) : [];
  /** @type {string[]} */
  const armazenamentosApagados = [];
  for (const dir of alvos.dirsCasca) {
    const resultado = apagarArmazenamentoWebview(dir, opcoes);
    if (resultado?.apagado) armazenamentosApagados.push(resultado.caminho);
  }
  /* Pós-limpeza: serve sobrevivente da base lança (gancho de saída
     traduz em código ≠ 0 com PID e base); lacuna de plataforma avisa
     no stderr em vez de passar em silêncio. */
  const verificacao = exigirSemServeSobrevivente(alvos.raizes, opcoes);
  const serveNaoVerificavel = verificacao.verificavel ? [] : [...alvos.raizes];
  if (serveNaoVerificavel.length > 0) {
    console.error(`AVISO_SERVE_NAO_VERIFICAVEL: sem lsof/ps para identificar o opencode serve pela base; sobrevivência não conferida em: ${serveNaoVerificavel.join(', ')}`);
  }
  return {opencodeEncerrados, armazenamentosApagados, serveNaoVerificavel};
}

/**
 * O fim da prova para o `finally` do roteiro (também em erro —
 * finally corre nos dois caminhos): encerra os serves da base e
 * apaga o armazenamento webview de cada pasta da casca da prova.
 * @param {BaseIsoladaLimpeza|null} iso
 * @param {string|string[]} [dirsCasca]
 * @param {OpcoesEncerrarCaptura} [opcoes]
 * @returns {Promise<{opencodeEncerrados: number[], armazenamentosApagados: string[], serveNaoVerificavel: string[]}>}
 */
export async function encerrarCapturaIsolada(iso, dirsCasca, opcoes = {}) {
  const alvos = alvosDaLimpeza(iso, dirsCasca, opcoes);
  const opencodeEncerrados = alvos.raizes.length > 0
    ? await encerrarOpencodeServeDaBase(alvos.raizes, opcoes) : [];
  /** @type {string[]} */
  const armazenamentosApagados = [];
  for (const dir of alvos.dirsCasca) {
    const resultado = apagarArmazenamentoWebview(dir, opcoes);
    if (resultado?.apagado) armazenamentosApagados.push(resultado.caminho);
  }
  /* Mesma guarda pós-limpeza da versão síncrona: sobrevivente lança
     (no `finally` do roteiro, isto sai com código ≠ 0). */
  const verificacao = exigirSemServeSobrevivente(alvos.raizes, opcoes);
  const serveNaoVerificavel = verificacao.verificavel ? [] : [...alvos.raizes];
  if (serveNaoVerificavel.length > 0) {
    console.error(`AVISO_SERVE_NAO_VERIFICAVEL: sem lsof/ps para identificar o opencode serve pela base; sobrevivência não conferida em: ${serveNaoVerificavel.join(', ')}`);
  }
  return {opencodeEncerrados, armazenamentosApagados, serveNaoVerificavel};
}
