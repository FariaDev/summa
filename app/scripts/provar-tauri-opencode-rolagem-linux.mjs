// @ts-check
/* Medição da barra fina do popover de modelos no porte Linux/WebKitGTK
   (fatia medir-rolagem-thin-linux 19296505, estendida na Opção A): reusa a
   sonda `modelosrolagem` (janela.rs + shim-boot), a semente `opencode-host`
   e o fake com `FAKE_OPENCODE_MANY_MODELS=60`; abre o chip por xdotool e lê
   as 5 posições em `ggb-kept`. `larguraBarra = larguraLista −
   paddingHorizontalLista − larguraLinha`, com o padding horizontal computado
   MEDIDO em `medirTextoLinhasModelos` (agora a sonda `.model-list` usa
   padding-right 16px no Linux → padding horizontal 4+16=20). A fiel 1.5.3
   Linux real é medida no MESMO dispatch pelo harness irmão
   `capturar-153-opencode-rolagem-linux.mjs` (condição 2 do Duet: o valor do
   `.model-list` sai da medição real, não de 294 previsto). O harness não
   decide aceite: falha nomeada só se a medição não sair. */
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, lancarAppIsolado,
} from './isolamento-captura.mjs';
import {POSICOES_ROLAGEM} from './modelos-rolagem.mjs';
import {montarEstadoTravado} from './semente-estado-travado.mjs';

const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const FAKE = path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
const MARCADOR = 'Estudo (B.1)';
const MODELO = 'opencode/deepseek-v4.1-flash-free';
const BOUNDS = {x: 40, y: 50, width: 1100, height: 700};
const FRACAO_CHIP = {x: 0.9131818181818182, y: 0.9142857142857143};
const MODELOS_FAKE = '60';
/** Padding horizontal do `.model-list` no CSS da fiel (`--space-1` 4px +
 *  `--space-2` 6px = 10px): fallback para fixture antiga sem o padding
 *  computado; a medição viva usa `paddingHorizontalLista` de
 *  `medirTextoLinhasModelos` (4+6=10 na fiel, 4+16=20 no porte com o shim). */
export const PADDING_HORIZONTAL_LISTA = 10;
export const TIMEOUT_PADRAO_MS = 240000;

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * @param {string[]} argv
 * @returns {{binario: string, tema: 'claro'|'escuro', saida: string, timeoutMs: number}}
 */
export function lerArgumentosRolagemLinux(argv) {
  /** @param {string} nome @returns {string|undefined} */
  const pegar = (nome) => {
    const indice = argv.indexOf(nome);
    return indice >= 0 ? argv[indice + 1] : undefined;
  };
  const binario = pegar('--binario');
  if (!binario) {
    throw new Error(`provar-tauri-opencode-rolagem-linux: recebido --binario=${JSON.stringify(binario ?? null)}; esperado o binário do porte compilado (tauri build --debug --no-bundle).`);
  }
  const tema = pegar('--tema') ?? 'claro';
  if (tema !== 'claro' && tema !== 'escuro') {
    throw new Error(`provar-tauri-opencode-rolagem-linux: recebido --tema=${JSON.stringify(tema)}; esperado claro|escuro.`);
  }
  const timeoutMs = Number(pegar('--timeout-ms') ?? TIMEOUT_PADRAO_MS);
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error(`provar-tauri-opencode-rolagem-linux: recebido --timeout-ms=${JSON.stringify(pegar('--timeout-ms'))}; esperado número de ms > 0.`);
  }
  return {binario: path.resolve(binario), tema, saida: path.resolve(pegar('--saida') ?? 'provas-rolagem-linux'), timeoutMs};
}

/**
 * @param {unknown} item
 * @param {number} indice
 * @param {string} rotulo
 * @returns {any}
 */
function decodificarItemKept(item, indice, rotulo) {
  const b64 = /** @type {any} */ (item)?.b64;
  if (typeof b64 !== 'string' || b64 === '') {
    throw new Error(`${rotulo}: item ${indice} sem b64 (${JSON.stringify(item)}); esperado {b64} da sonda.`);
  }
  try {
    return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
  } catch (erro) {
    throw new Error(`${rotulo}: item ${indice} b64 não decodifica em JSON (${String(/** @type {any} */ (erro)?.message ?? erro)}); esperado JSON da sonda.`);
  }
}

/**
 * @param {string} texto
 * @param {string} rotulo
 * @returns {{despejo: any, metricas: any}}
 */
export function decodificarKeptRolagem(texto, rotulo) {
  let itens;
  try {
    itens = JSON.parse(texto);
  } catch (erro) {
    throw new Error(`${rotulo}: JSON do kept ilegível (${String(/** @type {any} */ (erro)?.message ?? erro)}); esperado array [despejo, metricas] da sonda.`);
  }
  if (!Array.isArray(itens)) {
    throw new Error(`${rotulo}: kept recebido ${JSON.stringify(itens)}; esperado array [despejo, metricas] da sonda.`);
  }
  const despejo = decodificarItemKept(itens[0], 0, rotulo);
  const metricas = decodificarItemKept(itens[1], 1, rotulo);
  if (!metricas || typeof metricas !== 'object' || Array.isArray(metricas)) {
    throw new Error(`${rotulo}: item 1 recebido ${JSON.stringify(metricas)}; esperado objeto de métricas da sonda.`);
  }
  return {despejo, metricas};
}

/**
 * Largura da barra derivada da caixa da lista e da largura da linha:
 * `larguraLista − paddingHorizontal − larguraLinha` (314 − 10 − linha).
 * @param {number} larguraLista
 * @param {number} larguraLinha
 * @param {number} [paddingHorizontal]
 * @returns {number}
 */
export function larguraDaBarra(larguraLista, larguraLinha, paddingHorizontal = PADDING_HORIZONTAL_LISTA) {
  return Math.round((Number(larguraLista) - paddingHorizontal - Number(larguraLinha)) * 100) / 100;
}

/**
 * Padding horizontal computado da `.model-list` nas métricas da sonda/da
 * fiel: lê `textoLinhas.paddingHorizontal` (medido em
 * `medirTextoLinhasModelos`) ou a soma `paddingLeft + paddingRight`; sem
 * medição (fixture antiga) cai no CSS da fiel (`PADDING_HORIZONTAL_LISTA`).
 * @param {any} metricas
 * @returns {{padding: number, medido: boolean}}
 */
export function paddingHorizontalDaLista(metricas) {
  const tl = metricas?.textoLinhas;
  /** @param {any} valor @returns {number|null} */
  const ler = (valor) => {
    if (valor === null || valor === undefined || valor === '') return null;
    const numero = Number(valor);
    return Number.isFinite(numero) ? numero : null;
  };
  const somado = ler(tl?.paddingHorizontal);
  if (somado !== null) return {padding: somado, medido: true};
  const esquerdo = ler(tl?.paddingLeft);
  const direito = ler(tl?.paddingRight);
  if (esquerdo !== null && direito !== null) return {padding: esquerdo + direito, medido: true};
  return {padding: PADDING_HORIZONTAL_LISTA, medido: false};
}

/**
 * @param {any} metricas
 * @returns {{larguraLista: number, larguraLinha: number, larguraBarra: number,
 *   paddingHorizontalLista: number, paddingHorizontalMedido: boolean,
 *   linhasVisiveis: number, largurasLinhas: number[]}}
 */
export function resumirLargurasRolagem(metricas) {
  const caixaLista = metricas?.textoLinhas?.caixaLista;
  const caixa = Array.isArray(caixaLista) ? caixaLista : metricas?.listRect;
  if (!Array.isArray(caixa) || caixa.length < 4 || !(Number(caixa[2]) > 0)) {
    throw new Error(`resumirLargurasRolagem: recebido listRect=${JSON.stringify(metricas?.listRect ?? null)} e caixaLista=${JSON.stringify(caixaLista ?? null)}; esperado caixa da lista com largura > 0.`);
  }
  const linhas = Array.isArray(metricas?.textoLinhas?.linhas) ? metricas.textoLinhas.linhas : [];
  const larguras = linhas
    .map((linha) => Number(linha?.rect?.[2]))
    .filter((largura) => Number.isFinite(largura) && largura > 0);
  if (larguras.length === 0) {
    throw new Error(`resumirLargurasRolagem: recebido ${linhas.length} linha(s) visível(is) sem largura; esperado ao menos uma .model-row visível com rect[2] > 0.`);
  }
  const larguraLista = Math.round(Number(caixa[2]) * 100) / 100;
  const larguraLinha = Math.round(larguras[0] * 100) / 100;
  const padding = paddingHorizontalDaLista(metricas);
  const paddingHorizontalLista = Math.round(padding.padding * 100) / 100;
  const larguraBarra = larguraDaBarra(larguraLista, larguraLinha, paddingHorizontalLista);
  return {
    larguraLista,
    larguraLinha,
    larguraBarra,
    paddingHorizontalLista,
    paddingHorizontalMedido: padding.medido,
    linhasVisiveis: linhas.length,
    largurasLinhas: [...new Set(larguras.map((largura) => Math.round(largura * 100) / 100))].sort((a, b) => a - b),
  };
}

/** @param {string} runtime @returns {string} */
function lerDeskLog(runtime) {
  try {
    return readFileSync(path.join(runtime, 'desk.log'), 'utf8');
  } catch {
    return '';
  }
}

/**
 * @param {string} id
 * @returns {{x: number, y: number, width: number, height: number}}
 */
function geometriaDaJanela(id) {
  const texto = execFileSync('xdotool', ['getwindowgeometry', '--shell', id], {encoding: 'utf8'});
  /** @param {string} nome @returns {number} */
  const numero = (nome) => {
    const achado = new RegExp(`^${nome}=(-?\\d+)$`, 'm').exec(texto);
    if (!achado) {
      throw new Error(`provar-tauri-opencode-rolagem-linux: xdotool getwindowgeometry ${id} recebido sem ${nome} (${JSON.stringify(texto.slice(0, 200))}); esperado X/Y/WIDTH/HEIGHT.`);
    }
    return Number(achado[1]);
  };
  return {x: numero('X'), y: numero('Y'), width: numero('WIDTH'), height: numero('HEIGHT')};
}

/** @param {number} pid @returns {string|null} */
function procurarJanelaVisivel(pid) {
  let saida = '';
  try {
    saida = execFileSync('xdotool', ['search', '--onlyvisible', '--pid', String(pid)], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
  let melhor = null;
  let area = -1;
  for (const id of saida.split(/\s+/).filter(Boolean)) {
    try {
      const geometria = geometriaDaJanela(id);
      const atual = geometria.width * geometria.height;
      if (atual > area) {
        area = atual;
        melhor = id;
      }
    } catch { /* janela auxiliar incompleta: ignora */ }
  }
  return melhor;
}

/** @param {number} pid @param {number} timeoutMs @returns {Promise<string>} */
async function aguardarJanela(pid, timeoutMs) {
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    const id = procurarJanelaVisivel(pid);
    if (id) return id;
    await esperar(250);
  }
  throw new Error(`provar-tauri-opencode-rolagem-linux: janela visível do pid ${pid} não apareceu em ${Math.round(timeoutMs / 1000)} s; esperado a janela do porte sob Xvfb (DISPLAY=${process.env.DISPLAY}).`);
}

/** @param {string} id @returns {{x: number, y: number}} */
function clicarNoChip(id) {
  const geometria = geometriaDaJanela(id);
  const x = geometria.x + Math.round(geometria.width * FRACAO_CHIP.x);
  const y = geometria.y + Math.round(geometria.height * FRACAO_CHIP.y);
  try {
    execFileSync('xdotool', ['windowfocus', id], {stdio: ['ignore', 'ignore', 'pipe']});
  } catch { /* Xvfb sem WM: foco é opcional */ }
  execFileSync('xdotool', ['mousemove', String(x), String(y), 'click', '1'], {stdio: ['ignore', 'ignore', 'pipe']});
  return {x, y};
}

/**
 * @param {string} runtime
 * @param {import('node:child_process').ChildProcess} filho
 * @param {() => string} lerLogApp
 * @param {number} timeoutMs
 * @returns {Promise<void>}
 */
async function aguardarCatalogoFake(runtime, filho, lerLogApp, timeoutMs) {
  const arquivo = path.join(runtime, 'fake-serve.jsonl');
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    if (existsSync(arquivo) && readFileSync(arquivo, 'utf8').includes('/api/model')) return;
    if (filho.exitCode !== null) {
      throw new Error(`provar-tauri-opencode-rolagem-linux: app saiu com código=${filho.exitCode} antes de o fake registrar /api/model; recebido log ${JSON.stringify(lerLogApp().slice(-1500))}; esperado o connect do tutor fake.`);
    }
    await esperar(200);
  }
  const logFake = existsSync(arquivo) ? readFileSync(arquivo, 'utf8').slice(-800) : '(arquivo ausente)';
  throw new Error(`provar-tauri-opencode-rolagem-linux: fake não registrou /api/model em ${Math.round(timeoutMs / 1000)} s; recebido ${JSON.stringify(logFake)}; esperado o serve fake do tutor.`);
}

/**
 * @param {string} arquivo
 * @param {string} runtime
 * @param {import('node:child_process').ChildProcess} filho
 * @param {() => string} lerLogApp
 * @param {number} timeoutMs
 * @param {string} rotulo
 * @returns {Promise<string>}
 */
async function aguardarKept(arquivo, runtime, filho, lerLogApp, timeoutMs, rotulo) {
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    if (existsSync(arquivo)) return readFileSync(arquivo, 'utf8');
    const deskLog = lerDeskLog(runtime);
    if (/modelosRolagem[^\n]*erro=/.test(deskLog)) {
      const linhas = deskLog.split('\n').filter((linha) => /modelosRolagem/.test(linha)).slice(-5).join(' | ');
      throw new Error(`provar-tauri-opencode-rolagem-linux: ${rotulo} falhou na sonda (${JSON.stringify(linhas)}); esperado #model-pop .model-list com .model-row[data-row].`);
    }
    if (filho.exitCode !== null) {
      throw new Error(`provar-tauri-opencode-rolagem-linux: app saiu com código=${filho.exitCode} antes de ${rotulo}; recebido log ${JSON.stringify(`${deskLog}\n${lerLogApp()}`.slice(-1500))}; esperado a sonda modelosrolagem gravar.`);
    }
    await esperar(300);
  }
  throw new Error(`provar-tauri-opencode-rolagem-linux: ${rotulo} não saiu em ${Math.round(timeoutMs / 1000)} s; recebido log ${JSON.stringify(`${lerDeskLog(runtime)}\n${lerLogApp()}`.slice(-1800))}; esperado a sonda modelosrolagem gravar.`);
}

/** @param {string} runtime @param {string} posicao @returns {void} */
function escreverAck(runtime, posicao) {
  const pasta = path.join(runtime, 'ggb-kept');
  mkdirSync(pasta, {recursive: true});
  writeFileSync(path.join(pasta, `sonda-rolagem-ok-${posicao}.kept.json`),
    `${JSON.stringify([{origin: 'student', b64: 'eA==', at: Date.now()}])}\n`);
}

/**
 * @param {import('./isolamento-captura.mjs').BaseIsolada} iso
 * @param {string} tema
 * @returns {string}
 */
function prepararBaseDaRolagem(iso, tema) {
  const runtime = iso.runtimeDir;
  montarEstadoTravado('opencode-host', {
    lado: 'porte',
    raiz: runtime,
    tema,
    opencodePath: FAKE,
    modelo: MODELO,
    bounds: BOUNDS,
  });
  conferirSementeSintetica(runtime, MARCADOR);
  return runtime;
}

/**
 * @param {import('./isolamento-captura.mjs').BaseIsolada} iso
 * @param {string} runtime
 * @param {string} tema
 * @returns {Record<string, string>}
 */
function ambienteDaRolagem(iso, runtime, tema) {
  const ambienteBase = Object.fromEntries(Object.entries(process.env)
    .filter(([nome]) => !/^(LEARNING_DESK_|SUMMA_|WEBVIEW2_|DESK_TEST$|GDK_SCALE$|GDK_DPI_SCALE$|GDK_BACKEND$)/i.test(nome)));
  return ambienteIsolado(iso, {
    LEARNING_DESK_RUNTIME: runtime,
    LEARNING_DESK_OPENCODE: FAKE,
    LEARNING_DESK_LOCALE: 'pt-BR',
    SUMMA_NO_REDIRECT: '1',
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_DIR: runtime,
    SUMMA_NATIVO_TEMA: tema,
    SUMMA_NATIVO_LADO_PROVA: 'modelosrolagem',
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    SUMMA_NATIVO_FAKE_OPENCODE: FAKE,
    FAKE_OPENCODE_MANY_MODELS: MODELOS_FAKE,
    FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
    GDK_BACKEND: 'x11',
    XDG_RUNTIME_DIR: iso.tmpDir,
  }, {ambienteBase});
}

/** @param {import('node:child_process').ChildProcess} filho @returns {Promise<void>} */
async function encerrarFilho(filho) {
  if (filho.exitCode !== null) return;
  filho.kill('SIGTERM');
  await new Promise((resolve) => {
    const relogio = setTimeout(() => {
      try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
      resolve(undefined);
    }, 3000);
    filho.once('exit', () => { clearTimeout(relogio); resolve(undefined); });
  });
}

/**
 * @param {{binario: string, tema: 'claro'|'escuro', saida: string, timeoutMs: number}} opcoes
 * @returns {Promise<void>}
 */
async function medirTema(opcoes) {
  const {binario, tema, saida, timeoutMs} = opcoes;
  if (!existsSync(binario)) {
    throw new Error(`provar-tauri-opencode-rolagem-linux: binário ${JSON.stringify(binario)} não existe; esperado o build debug do porte.`);
  }
  mkdirSync(saida, {recursive: true});
  const iso = criarBaseIsolada('provar-tauri-opencode-rolagem-linux');
  const runtime = prepararBaseDaRolagem(iso, tema);
  const ambiente = ambienteDaRolagem(iso, runtime, tema);
  console.log(`[rolagem-linux] tema=${tema} bin=${binario} base=${iso.base} DISPLAY=${process.env.DISPLAY}`);
  const filho = lancarAppIsolado(iso, binario, [], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
  let logApp = '';
  /** @type {Error|null} */
  let erroSpawn = null;
  filho.on('error', (erro) => { erroSpawn = erro; });
  filho.stdout?.on('data', (pedaco) => { logApp += String(pedaco); });
  filho.stderr?.on('data', (pedaco) => { logApp += String(pedaco); });
  const lerLogApp = () => `${logApp}${erroSpawn ? erroSpawn.message : ''}`;
  try {
    const janela = await aguardarJanela(/** @type {number} */ (filho.pid), 45000);
    await aguardarCatalogoFake(runtime, filho, lerLogApp, Math.min(timeoutMs, 120000));
    await esperar(1500);
    const clique = clicarNoChip(janela);
    console.log(`[rolagem-linux] chip clicado em ${clique.x},${clique.y} (janela ${janela})`);
    await esperar(1200);
    try {
      execFileSync('xdotool', ['mousemove', '5', '5'], {stdio: ['ignore', 'ignore', 'pipe']});
    } catch { /* ponteiro fora da janela: só evita hover */ }
    /** @type {Array<Record<string, any>>} */
    const medicao = [];
    for (const posicao of POSICOES_ROLAGEM) {
      const arquivo = path.join(runtime, 'ggb-kept', `sonda-rolagem-${posicao.nome}.kept.json`);
      const texto = await aguardarKept(arquivo, runtime, filho, lerLogApp, timeoutMs, `sonda-rolagem-${posicao.nome}`);
      const {despejo, metricas} = decodificarKeptRolagem(texto, `sonda-rolagem-${posicao.nome}`);
      const larguras = resumirLargurasRolagem(metricas);
      writeFileSync(path.join(saida, `despejo-${tema}-${posicao.nome}.json`), `${JSON.stringify(despejo)}\n`);
      writeFileSync(path.join(saida, `metricas-${tema}-${posicao.nome}.json`), `${JSON.stringify(metricas)}\n`);
      medicao.push({
        posicao: posicao.nome,
        ...larguras,
        scrollTop: metricas.scrollTop,
        scrollHeight: metricas.scrollHeight,
        clientHeight: metricas.clientHeight,
        listRect: metricas.listRect,
        linhas: metricas.linhas,
        visiveis: metricas.visiveis,
      });
      escreverAck(runtime, posicao.nome);
      console.log(`[rolagem-linux] tema=${tema} pos=${posicao.nome} lista=${larguras.larguraLista} linha=${larguras.larguraLinha} barra=${larguras.larguraBarra} st=${metricas.scrollTop} sh=${metricas.scrollHeight} ch=${metricas.clientHeight} linhas=${metricas.linhas} vis=${metricas.visiveis}`);
    }
    const primeira = medicao[0];
    const uniforme = medicao.every((item) => Math.abs(item.larguraLista - primeira.larguraLista) <= 0.01
      && Math.abs(item.larguraLinha - primeira.larguraLinha) <= 0.01
      && Math.abs(item.larguraBarra - primeira.larguraBarra) <= 0.01
      && Math.abs(item.paddingHorizontalLista - primeira.paddingHorizontalLista) <= 0.01);
    const resumo = {
      tema,
      lado: 'porte',
      larguraLista: primeira.larguraLista,
      larguraLinha: primeira.larguraLinha,
      larguraBarra: primeira.larguraBarra,
      paddingHorizontalLista: primeira.paddingHorizontalLista,
      paddingHorizontalMedido: primeira.paddingHorizontalMedido,
      uniforme,
      posicoes: medicao,
    };
    writeFileSync(path.join(saida, `resumo-${tema}.json`), `${JSON.stringify(resumo, null, 2)}\n`);
    const linhasLog = lerDeskLog(runtime).split('\n').filter((linha) => /modelosrolagemEstilo|modelosRolagem/.test(linha));
    writeFileSync(path.join(saida, `desk-log-${tema}.txt`), `${linhasLog.join('\n')}\n`);
    console.log(`[rolagem-linux] tema=${tema} OK lista=${resumo.larguraLista} linha=${resumo.larguraLinha} barra=${resumo.larguraBarra} paddingH=${resumo.paddingHorizontalLista} paddingMedido=${resumo.paddingHorizontalMedido} uniforme=${resumo.uniforme}`);
  } catch (erro) {
    writeFileSync(path.join(saida, `app-${tema}.log`), `${logApp}\n`);
    throw erro;
  } finally {
    await encerrarFilho(filho);
  }
}

async function principal() {
  if (process.platform !== 'linux') {
    throw new Error(`provar-tauri-opencode-rolagem-linux: recebido plataforma=${JSON.stringify(process.platform)}; esperado linux com X11/Xvfb (a medição roda no CI Linux).`);
  }
  if (!process.env.DISPLAY) {
    throw new Error('provar-tauri-opencode-rolagem-linux: recebido DISPLAY ausente; esperado o DISPLAY do Xvfb (a janela do porte é clicada por X11).');
  }
  const opcoes = lerArgumentosRolagemLinux(process.argv.slice(2));
  await medirTema(opcoes);
}

const executadoDireto = Boolean(process.argv[1])
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executadoDireto) {
  principal().catch((erro) => {
    console.error(`provar-tauri-opencode-rolagem-linux ERRO ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  });
}
