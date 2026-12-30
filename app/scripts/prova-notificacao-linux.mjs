// @ts-check
/* Prova de notificação no Linux em CI (fatia runner-linux-notificacao):
   dispara a notificação pelo mesmo caminho do app — a sonda de boot que
   já existe, SUMMA_NATIVO_NOTIFICAR_PROVA, chama notificacao::mostrar e
   o plugin entrega pelo D-Bus (notificacao.rs:471-484 -> :118-130) — numa
   base isolada e confere o log real do dbus-monitor contra o que a fiel
   1.5.3 mandaria no mesmo cenário:
   - app_name "Summa": main.cjs:72 app.setName('Summa') -> libnotify
     notify_init(GetApplicationName());
   - summary (título) "Summa": desk/desk-notify-host.cjs:41 e
     desk/src/notify.mjs:15;
   - body numa linha, até 200 caracteres: desk/desk-notify-host.cjs:53
     (o preview da fiel já passa por notify.mjs:138-140 antes).
   Atenção ao app_name: o tauri-plugin-notification 2.8.1 (desktop.rs:488)
   não define appname e o notify-rust 4.19.0 usa o nome do executável
   (notification.rs:25,608). O porte em debug envia "summa-nativo-tauri",
   não "Summa"; a checagem abaixo segue a fiel e reprova essa divergência.
   Uso (Linux, dentro de dbus-run-session + Xvfb, com dbus-monitor
   gravando o log):
     node scripts/prova-notificacao-linux.mjs --binario <bin> --log <log> */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {
  ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, lancarAppIsolado,
} from './isolamento-captura.mjs';

export const APP_NAME_FIEL = 'Summa';
export const TITULO_FIEL = 'Summa';
export const MENSAGEM_CRUA = '  Resumo da matéria \n pronto   para revisar.  ';
export const CORPO_ESPERADO = 'Resumo da matéria pronto para revisar.';
export const NOTIFY_ESPERADO = Object.freeze({
  appName: APP_NAME_FIEL,
  summary: TITULO_FIEL,
  body: CORPO_ESPERADO,
});
export const TIMEOUT_PADRAO_MS = 45000;

/** Erro nomeado da prova (stderr do chamador, saída 1). */
export class ErroProvaNotificacao extends Error {
  /** @param {string} mensagem */
  constructor(mensagem) {
    super(mensagem);
    this.name = 'ErroProvaNotificacao';
  }
}

/**
 * @typedef {{tipo: string, remetente: string|null, destino: string|null,
 *            caminho: string|null, interface: string|null, membro: string|null,
 *            linhasArgumentos: string[]}} MensagemDbus
 * @typedef {{appName: string|null, replacesId: number|null, appIcon: string|null,
 *            summary: string|null, body: string|null, timeout: number|null,
 *            quantidadeArgumentos: number, mensagem: MensagemDbus}} NotifyDbus
 * @typedef {{appName: string, summary: string, body: string}} NotifyEsperado
 */

/**
 * O corpo como a fiel o entrega (`desk/desk-notify-host.cjs:53`): espaços
 * colapsados numa linha, sem sobras nas pontas, teto de 200 caracteres.
 * @param {string} bruto @returns {string}
 */
export function normalizarCorpoFiel(bruto) {
  if (typeof bruto !== 'string') {
    throw new ErroProvaNotificacao(
      `normalizarCorpoFiel: recebido ${JSON.stringify(bruto)}; esperado string`);
  }
  return bruto.replace(/\s+/g, ' ').trim().slice(0, 200);
}

/**
 * Cabeçalho de mensagem do dbus-monitor -> campos da mensagem.
 * @param {string} tipo @param {string} cabecalho @returns {MensagemDbus}
 */
function criarMensagem(tipo, cabecalho) {
  return {
    tipo,
    remetente: /\bsender=([^\s]+)/.exec(cabecalho)?.[1] ?? null,
    destino: /\bdestination=([^\s]+)/.exec(cabecalho)?.[1] ?? null,
    caminho: /\bpath=([^;\s]+);/.exec(cabecalho)?.[1] ?? null,
    interface: /\binterface=([^;\s]+);/.exec(cabecalho)?.[1] ?? null,
    membro: /\bmember=([^\s;]+)/.exec(cabecalho)?.[1] ?? null,
    linhasArgumentos: [],
  };
}

/**
 * Separa as mensagens (cabeçalho + linhas indentadas de argumento) de um
 * texto do dbus-monitor. Linhas que não começam em coluna 0 nem são
 * indentadas encerram a mensagem corrente.
 * @param {string} texto @returns {MensagemDbus[]}
 */
export function parsearLogDbusMonitor(texto) {
  if (typeof texto !== 'string') {
    throw new ErroProvaNotificacao(
      `parsearLogDbusMonitor: recebido ${JSON.stringify(texto)}; esperado o texto do log do dbus-monitor`);
  }
  /** @type {MensagemDbus[]} */
  const mensagens = [];
  /** @type {MensagemDbus|null} */
  let atual = null;
  for (const linha of texto.split(/\r?\n/)) {
    const cabecalho = /^(method call|method return|signal|error)\s+time=/.exec(linha);
    if (cabecalho) {
      atual = criarMensagem(cabecalho[1], linha);
      mensagens.push(atual);
      continue;
    }
    if (atual && /^\s+\S/.test(linha)) {
      atual.linhasArgumentos.push(linha);
      continue;
    }
    if (linha.trim() !== '') atual = null;
  }
  return mensagens;
}

/**
 * Argumentos de topo de uma mensagem (recuo igual ao do primeiro argumento,
 * sem as linhas de fechamento `]`/`)`/`}` dos contêineres).
 * @param {string[]} linhas @returns {string[]}
 */
function argumentosDeTopo(linhas) {
  const primeira = linhas.find((linha) => linha.trim() !== '');
  if (!primeira) return [];
  const recuoBase = (/^\s*/.exec(primeira)?.[0] ?? '').length;
  /** @type {string[]} */
  const argumentos = [];
  for (const linha of linhas) {
    const recuo = (/^\s*/.exec(linha)?.[0] ?? '').length;
    if (recuo !== recuoBase) continue;
    const conteudo = linha.trim();
    if (/^[\]\)\}]/.test(conteudo)) continue;
    argumentos.push(conteudo);
  }
  return argumentos;
}

/**
 * Valor de uma linha `string "..."` do dbus-monitor (null se não for string).
 * @param {string} linha @returns {string|null}
 */
function lerStringDbus(linha) {
  const achado = /^string\s+"(.*)"$/.exec(linha);
  if (!achado) return null;
  /** @type {Record<string, string>} */
  const escapes = {'"': '"', '\\': '\\', n: '\n', r: '\r', t: '\t'};
  return achado[1].replace(/\\(["\\nrt])/g, (_, codigo) => escapes[codigo] ?? codigo);
}

/**
 * Valor de uma linha inteira do dbus-monitor (null se não for inteiro).
 * @param {string} linha @returns {number|null}
 */
function lerInteiroDbus(linha) {
  const achado = /^(?:uint32|int32|uint64|int64)\s+(-?\d+)$/.exec(linha);
  return achado ? Number(achado[1]) : null;
}

/**
 * Todos os `method call ... member=Notify` da interface
 * org.freedesktop.Notifications presentes no texto do dbus-monitor.
 * @param {string} texto @returns {NotifyDbus[]}
 */
export function parsearNotifies(texto) {
  /** @type {NotifyDbus[]} */
  const notifies = [];
  for (const mensagem of parsearLogDbusMonitor(texto)) {
    if (mensagem.tipo !== 'method call' || mensagem.membro !== 'Notify'
      || mensagem.interface !== 'org.freedesktop.Notifications') continue;
    const argumentos = argumentosDeTopo(mensagem.linhasArgumentos);
    notifies.push({
      appName: lerStringDbus(argumentos[0] ?? ''),
      replacesId: lerInteiroDbus(argumentos[1] ?? ''),
      appIcon: lerStringDbus(argumentos[2] ?? ''),
      summary: lerStringDbus(argumentos[3] ?? ''),
      body: lerStringDbus(argumentos[4] ?? ''),
      timeout: lerInteiroDbus(argumentos[argumentos.length - 1] ?? ''),
      quantidadeArgumentos: argumentos.length,
      mensagem,
    });
  }
  return notifies;
}

/**
 * Confere os Notify extraídos contra o esperado da fiel. Falta ou
 * divergência lança ErroProvaNotificacao com o recebido e o esperado.
 * @param {NotifyDbus[]} notificacoes @param {NotifyEsperado} [esperado]
 * @returns {NotifyEsperado}
 */
export function conferirNotify(notificacoes, esperado = NOTIFY_ESPERADO) {
  if (!Array.isArray(notificacoes)) {
    throw new ErroProvaNotificacao(
      `conferirNotify: recebido ${JSON.stringify(notificacoes)}; esperado lista de Notify extraídos do log`);
  }
  if (!esperado || typeof esperado.appName !== 'string'
    || typeof esperado.summary !== 'string' || typeof esperado.body !== 'string') {
    throw new ErroProvaNotificacao(
      `conferirNotify: esperado recebido ${JSON.stringify(esperado)}; esperado {appName, summary, body} com strings`);
  }
  const alvo = {appName: esperado.appName, summary: esperado.summary, body: esperado.body};
  if (notificacoes.length === 0) {
    throw new ErroProvaNotificacao(
      `Notify ausente no log do dbus-monitor: recebido 0 mensagens Notify; esperado ${JSON.stringify(alvo)}`);
  }
  const candidato = notificacoes.find((n) => n.body === alvo.body && n.summary === alvo.summary)
    ?? notificacoes.find((n) => n.body === alvo.body)
    ?? notificacoes[0];
  const observado = {appName: candidato.appName, summary: candidato.summary, body: candidato.body};
  const divergentes = [];
  if (observado.appName !== alvo.appName) divergentes.push('appName');
  if (observado.summary !== alvo.summary) divergentes.push('summary');
  if (observado.body !== alvo.body) divergentes.push('body');
  if (divergentes.length > 0) {
    throw new ErroProvaNotificacao(
      `Notify divergente (${divergentes.join(', ')}): recebido ${JSON.stringify(observado)}; esperado ${JSON.stringify(alvo)}`);
  }
  return observado;
}

/**
 * Lê o texto do dbus-monitor, extrai os Notify e confere o esperado.
 * @param {string} texto @param {NotifyEsperado} [esperado]
 * @returns {{notificacoes: NotifyDbus[], observado: NotifyEsperado}}
 */
export function conferirLog(texto, esperado = NOTIFY_ESPERADO) {
  const notificacoes = parsearNotifies(texto);
  return {notificacoes, observado: conferirNotify(notificacoes, esperado)};
}

/**
 * Lê `--binario`, `--log` e `--timeout-ms` (opcional).
 * @param {string[]} argv @returns {{binario: string, log: string, timeoutMs: number}}
 */
function lerArgumentos(argv) {
  /** @type {Record<string, string>} */
  const valores = {};
  for (let i = 0; i < argv.length; i += 2) {
    const chave = argv[i];
    const valor = argv[i + 1];
    if (!['--binario', '--log', '--timeout-ms'].includes(chave ?? '') || valor === undefined) {
      throw new ErroProvaNotificacao(
        `argumentos inválidos: recebido ${JSON.stringify(argv)}; esperado --binario <binário> --log <arquivo> [--timeout-ms <ms>]`);
    }
    valores[chave] = valor;
  }
  const timeoutMs = valores['--timeout-ms'] === undefined
    ? TIMEOUT_PADRAO_MS : Number(valores['--timeout-ms']);
  if (!valores['--binario'] || !valores['--log'] || !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new ErroProvaNotificacao(
      `argumentos inválidos: recebido ${JSON.stringify(argv)}; esperado --binario <binário> --log <arquivo> [--timeout-ms <ms positivos>]`);
  }
  return {binario: valores['--binario'], log: valores['--log'], timeoutMs};
}

/**
 * Semeia o runtime sintético mínimo (curso sintético + fake do opencode)
 * para o porte abrir na casca real sem tocar dados reais.
 * @param {import('./isolamento-captura.mjs').BaseIsolada} iso
 * @returns {{runtime: string, fake: string}}
 */
function prepararRuntime(iso) {
  const runtime = iso.runtimeDir;
  const marcador = 'Curso sintético notificacao-linux';
  const cursoId = 'notificacao-linux';
  const curso = path.join(runtime, cursoId);
  mkdirSync(curso, {recursive: true});
  const fake = fileURLToPath(new URL('../testes-fakes/fake-opencode.mjs', import.meta.url));
  const estado = {
    courseId: cursoId,
    activeCourseId: cursoId,
    bounds: {x: 80, y: 80, width: 1100, height: 700},
    theme: 'light',
    uiLanguage: 'pt-BR',
    releaseNotesSeen: '2.0.0',
    passivityNotice: true,
  };
  /** @param {string} nome @param {unknown} valor */
  const gravarJson = (nome, valor) => writeFileSync(
    path.join(runtime, `${nome}.json`), JSON.stringify(valor));
  gravarJson('config', {
    vaultPath: runtime,
    runtimePath: runtime,
    opencodePath: fake,
    courses: [{id: cursoId, name: marcador, path: curso, color: '#4a4a4a'}],
  });
  gravarJson('desk', estado);
  gravarJson('estado', estado);
  gravarJson('janela-limites', estado.bounds);
  conferirSementeSintetica(runtime, marcador);
  return {runtime, fake};
}

/**
 * Ambiente isolado do porte com a sonda de boot que já existe
 * (notificacao.rs:471-484) e o FORCAR=1 que ignora o foco (notificacao.rs:36).
 * @param {import('./isolamento-captura.mjs').BaseIsolada} iso
 * @param {string} runtime @param {string} fake
 * @returns {Record<string, string>}
 */
function ambienteDaProva(iso, runtime, fake) {
  const ambienteBase = Object.fromEntries(Object.entries(process.env)
    .filter(([nome]) => !/^(LEARNING_DESK_|SUMMA_|WEBVIEW2_|DESK_TEST$)/i.test(nome)));
  return ambienteIsolado(iso, {
    LEARNING_DESK_RUNTIME: runtime,
    LEARNING_DESK_OPENCODE: fake,
    LEARNING_DESK_LOCALE: 'pt-BR',
    SUMMA_NO_REDIRECT: '1',
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_DIR: runtime,
    SUMMA_NATIVO_TEMA: 'claro',
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    SUMMA_NATIVO_FAKE_OPENCODE: fake,
    FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
    SUMMA_NATIVO_NOTIFICAR_PROVA: MENSAGEM_CRUA,
    SUMMA_NATIVO_NOTIFICAR_FORCAR: '1',
  }, {ambienteBase});
}

/**
 * Aguarda o Notify aparecer no log do dbus-monitor (ou o timeout/app morrer).
 * @param {string} logPath @param {import('node:child_process').ChildProcess} filho
 * @param {() => string} obterLogs @param {() => Error|null} obterFalhaSpawn
 * @param {number} timeoutMs @returns {Promise<string>}
 */
async function esperarNotifyNoLog(logPath, filho, obterLogs, obterFalhaSpawn, timeoutMs) {
  const fim = Date.now() + timeoutMs;
  while (Date.now() < fim) {
    const falhaSpawn = obterFalhaSpawn();
    if (falhaSpawn) throw new ErroProvaNotificacao(`spawn do app falhou: ${falhaSpawn.message}`);
    if (existsSync(logPath)) {
      const texto = readFileSync(logPath, 'utf8');
      if (parsearNotifies(texto).length > 0) return texto;
    }
    if (filho.exitCode !== null) {
      throw new ErroProvaNotificacao(
        `app encerrou antes do Notify: recebido exit=${filho.exitCode}; esperado Notify no log ${logPath}. log do app: ${JSON.stringify(obterLogs().slice(-1200))}`);
    }
    await delay(250);
  }
  return existsSync(logPath) ? readFileSync(logPath, 'utf8') : '';
}

/**
 * Encerra o app (SIGTERM, depois SIGKILL) antes da limpeza da base.
 * @param {import('node:child_process').ChildProcess} filho @returns {Promise<void>}
 */
async function encerrarFilho(filho) {
  if (filho.exitCode !== null || filho.signalCode !== null) return;
  filho.kill('SIGTERM');
  for (let i = 0; i < 20 && filho.exitCode === null && filho.signalCode === null; i++) await delay(100);
  if (filho.exitCode !== null || filho.signalCode !== null) return;
  filho.kill('SIGKILL');
  await delay(300);
}

/**
 * Executa a prova completa: base isolada, app em debug, espera o Notify
 * no log do dbus-monitor e confere app_name, summary e body da fiel.
 * @param {string[]} argv @returns {Promise<NotifyEsperado>}
 */
async function principal(argv) {
  if (process.platform !== 'linux') {
    throw new ErroProvaNotificacao(
      `plataforma recebida ${JSON.stringify(process.platform)}; esperado "linux" (a prova roda no CI com dbus-run-session e Xvfb)`);
  }
  const {binario, log, timeoutMs} = lerArgumentos(argv);
  if (!existsSync(binario)) {
    throw new ErroProvaNotificacao(
      `binário recebido ${JSON.stringify(binario)}; esperado o binário debug existente do porte`);
  }
  mkdirSync(path.dirname(log), {recursive: true});
  const iso = criarBaseIsolada('notificacao-linux');
  const {runtime, fake} = prepararRuntime(iso);
  const env = ambienteDaProva(iso, runtime, fake);
  const filho = lancarAppIsolado(iso, binario, [], {
    cwd: path.dirname(binario),
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  /** @type {Error|null} */
  let falhaSpawn = null;
  let logs = '';
  filho.on('error', (erro) => { falhaSpawn = erro; });
  for (const stream of [filho.stdout, filho.stderr]) {
    stream?.on('data', (pedaco) => { logs += String(pedaco); });
  }
  const appLogPath = path.join(path.dirname(log), 'app.log');
  try {
    const textoLog = await esperarNotifyNoLog(log, filho, () => logs, () => falhaSpawn, timeoutMs);
    const {observado} = conferirLog(textoLog);
    console.log(`prova-notificacao-linux: ok — Notify app_name=${JSON.stringify(observado.appName)} `
      + `summary=${JSON.stringify(observado.summary)} body=${JSON.stringify(observado.body)}`);
    return observado;
  } catch (erro) {
    const base = erro instanceof Error ? erro.message : String(erro);
    throw new ErroProvaNotificacao(`${base} | log do app (${logs.length} bytes): ${JSON.stringify(logs.slice(-1500))}`);
  } finally {
    writeFileSync(appLogPath, logs);
    await encerrarFilho(filho);
  }
}

const executadoDireto = Boolean(process.argv[1])
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executadoDireto) {
  principal(process.argv.slice(2)).catch((erro) => {
    console.error(`prova-notificacao-linux: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  });
}
