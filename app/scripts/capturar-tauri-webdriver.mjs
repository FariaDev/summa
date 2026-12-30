// @ts-check
/* Captura do porte Tauri via tauri-driver (protocolo WebDriver por
   HTTP, só fetch global do Node 22 — sem dependência nova):
   sobe o driver, cria a sessão contra o binário empacotado, fixa o
   tamanho da janela, espera a pintura e lê o screenshot da webview
   (POST /session/:id/screenshot). O PNG é o viewport lógico, par do
   Page.captureScreenshot da fiel — mesmo tamanho, sem chrome.
   Limites honestos por SO (provar-tauri-driver no doc):
   o tauri-driver 2.x só tem servidor em Linux (WebKitGTK, exige
   WebKitWebDriver no PATH e display/xvfb) e Windows (WebView2);
   no macOS o binário morre na hora com "not supported on this
   platform" e este script imprime essa saída como bloqueio.
   Uso:
     node scripts/capturar-tauri-webdriver.mjs --binario <app> --saida PNG
       [--largura 1600 --altura 1020 --porta 4444 --driver <tauri-driver>] */

import {spawn, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ErroNomeadoCaptura, VIEWPORT_PADRAO, dimensoesPng} from './captura-cdp.mjs';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';

/* Marcador da matéria sintética semeada no runtime isolado (revisão
   Testes A2): sem ele na fonte da página, o driver pode ter lançado o
   porte sobre os dados reais — aborta antes de qualquer screenshot. */
const MARCADOR_SINTETICO = 'Curso Sintético WebDriver';

const USO_WEBDRIVER = 'uso: capturar-tauri-webdriver.mjs --binario <app> --saida PNG '
  + '[--largura N --altura N --porta 4444 --driver <tauri-driver>]';

/** @typedef {{binario: string|null, saida: string|null, largura: number, altura: number, porta: number, driver: string|null}} ArgumentosWebDriver */

/**
 * @param {string[]} argv @returns {ArgumentosWebDriver}
 */
export function analisarArgumentosWebDriver(argv) {
  /** @type {ArgumentosWebDriver} */
  const argumentos = {
    binario: null, saida: null,
    largura: VIEWPORT_PADRAO.largura, altura: VIEWPORT_PADRAO.altura,
    porta: 4444, driver: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const valor = argv[++i];
    if (valor === undefined || valor.startsWith('--')) {
      throw new ErroNomeadoCaptura('ERRO_USO', `${flag} sem valor; ${USO_WEBDRIVER}`);
    }
    if (flag === '--binario') argumentos.binario = valor;
    else if (flag === '--saida') argumentos.saida = valor;
    else if (flag === '--driver') argumentos.driver = valor;
    else if (flag === '--largura' || flag === '--altura' || flag === '--porta') {
      const numero = Number(valor);
      if (!Number.isInteger(numero) || numero <= 0) {
        throw new ErroNomeadoCaptura('ERRO_USO', `${flag}=${valor}; esperado inteiro positivo`);
      }
      if (flag === '--largura') argumentos.largura = numero;
      else if (flag === '--altura') argumentos.altura = numero;
      else argumentos.porta = numero;
    } else {
      throw new ErroNomeadoCaptura('ERRO_USO', `flag desconhecida ${flag}; ${USO_WEBDRIVER}`);
    }
  }
  if (!argumentos.binario) throw new ErroNomeadoCaptura('ERRO_USO', `--binario ausente; ${USO_WEBDRIVER}`);
  if (!argumentos.saida) throw new ErroNomeadoCaptura('ERRO_USO', `--saida ausente; ${USO_WEBDRIVER}`);
  return argumentos;
}

/**
 * Localiza o tauri-driver: --driver, $TAURI_DRIVER_BIN, PATH ou o
 * ~/.cargo/bin padrão do `cargo install tauri-driver`.
 * @param {string|null} informado @returns {string}
 */
export function localizarTauriDriver(informado) {
  if (informado) return informado;
  if (process.env.TAURI_DRIVER_BIN) return process.env.TAURI_DRIVER_BIN;
  const sufixo = process.platform === 'win32' ? '.exe' : '';
  const noCargo = path.join(homedir(), '.cargo', 'bin', `tauri-driver${sufixo}`);
  if (existsSync(noCargo)) return noCargo;
  return `tauri-driver${sufixo}`;
}

/**
 * Busca um executável no PATH sem ferramenta de sistema além do
 * próprio SO (where no Windows, which em POSIX), para avisar o
 * pré-requisito WebKitWebDriver do Linux antes da sessão.
 * @param {string} nome @returns {boolean}
 */
function executavelNoPath(nome) {
  const localizador = process.platform === 'win32' ? 'where' : 'which';
  const resultado = spawnSync(localizador, [nome], {encoding: 'utf8'});
  return resultado.status === 0;
}

/**
 * Uma chamada HTTP ao driver; corpo não-2xx vira erro nomeado com o
 * status e o corpo recebidos.
 * @param {number} porta @param {string} metodo @param {string} caminho
 * @param {Record<string, unknown>|undefined} corpo @returns {Promise<any>}
 */
async function chamarDriver(porta, metodo, caminho, corpo) {
  const resposta = await fetch(`http://127.0.0.1:${porta}${caminho}`, {
    method: metodo,
    headers: {'Content-Type': 'application/json'},
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const texto = await resposta.text();
  let json;
  try { json = JSON.parse(texto); } catch { json = {valorBruto: texto}; }
  if (!resposta.ok) {
    throw new ErroNomeadoCaptura('ERRO_WEBDRIVER_HTTP',
      `${metodo} ${caminho} -> HTTP ${resposta.status}: ${texto.slice(0, 400)}`);
  }
  return json?.value ?? json;
}

/** @param {string[]} argv @returns {Promise<number>} */
async function principal(argv) {
  const argumentos = analisarArgumentosWebDriver(argv);
  const binario = path.resolve(argumentos.binario);
  if (!existsSync(binario)) {
    throw new ErroNomeadoCaptura('ERRO_BINARIO_AUSENTE',
      `${binario}; esperado binário do porte (build do CI/local)`);
  }
  if (process.platform === 'linux' && !executavelNoPath('WebKitWebDriver')) {
    console.error('AVISO: WebKitWebDriver não está no PATH; o tauri-driver do Linux precisa dele para dirigir o WebKitGTK');
  }
  const driver = localizarTauriDriver(argumentos.driver);
  const iso = criarBaseIsolada('capturar-tauri-webdriver');
  const pastaCurso = path.join(iso.runtimeDir, 'curso-webdriver');
  mkdirSync(pastaCurso, {recursive: true});
  writeFileSync(path.join(iso.runtimeDir, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: iso.runtimeDir, piPath: '', claudePath: '', xournalPath: '',
    opencodePath: '', courses: [{id: 'curso-webdriver', name: MARCADOR_SINTETICO, path: pastaCurso, color: '#graphite'}],
    hiddenCourses: [],
  })}\n`);
  writeFileSync(path.join(iso.runtimeDir, 'estado.json'), `${JSON.stringify({
    theme: 'light', chatWidth: 390, pdfSplit: 0.5, releaseNotesSeen: '1.5.3',
  })}\n`);
  conferirSementeSintetica(iso.runtimeDir, MARCADOR_SINTETICO);
  const filho = lancarAppIsolado(iso, driver, ['--port', String(argumentos.porta)], {
    env: ambienteIsolado(iso, {
      SUMMA_NATIVO_CASCA: '1',
      SUMMA_NATIVO_CASCA_DIR: iso.runtimeDir,
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let saidaDriver = '';
  const acumular = (/** @type {Buffer} */ pedaco) => { saidaDriver += String(pedaco); };
  filho.stderr.on('data', acumular);
  filho.stdout.on('data', acumular);
  /** @type {string|null} */
  let sessaoId = null;
  try {
    const limiteDriver = Date.now() + 20000;
    for (;;) {
      if (filho.exitCode !== null) {
        throw new ErroNomeadoCaptura('ERRO_DRIVER_MORREU',
          `${driver} saiu com código ${filho.exitCode} antes de servir; saída: ${saidaDriver.trim().slice(-400) || '(sem saída)'}`);
      }
      try {
        await chamarDriver(argumentos.porta, 'GET', '/status');
        break;
      } catch {
        if (Date.now() > limiteDriver) {
          throw new ErroNomeadoCaptura('ERRO_DRIVER_SEM_RESPOSTA',
            `driver sem /status em 20 s; saída: ${saidaDriver.trim().slice(-400) || '(sem saída)'}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
    const sessao = await chamarDriver(argumentos.porta, 'POST', '/session', {
      capabilities: {alwaysMatch: {'tauri:options': {application: binario}}},
    }).catch((erro) => {
      throw new ErroNomeadoCaptura('ERRO_SESSAO_WEBDRIVER',
        `${erro.message}; saída do driver: ${saidaDriver.trim().slice(-400) || '(sem saída)'}`);
    });
    sessaoId = sessao?.sessionId ?? null;
    if (!sessaoId) {
      throw new ErroNomeadoCaptura('ERRO_SESSAO_WEBDRIVER',
        `resposta sem sessionId: ${JSON.stringify(sessao).slice(0, 300)}`);
    }
    try {
      await chamarDriver(argumentos.porta, 'POST', `/session/${sessaoId}/window/rect`, {
        width: argumentos.largura, height: argumentos.altura, x: 0, y: 0,
      });
    } catch (erro) {
      console.error(`AVISO: window/rect recusado (${erro.message}); seguindo com o tamanho padrão da janela`);
    }
    /* Guarda verificável (A2): sonda a fonte da página até o marcador
       sintético aparecer; sem ele, nada é capturado. Substitui o sleep
       fixo de 3 s (pintura confirmada pelo conteúdo, não pelo relógio). */
    const limiteGuarda = Date.now() + 30000;
    for (;;) {
      let fonte = '';
      try {
        fonte = String(await chamarDriver(argumentos.porta, 'GET', `/session/${sessaoId}/source`) ?? '');
      } catch { /* página ainda não servindo a fonte; segue sondando */ }
      if (fonte.includes(MARCADOR_SINTETICO)) break;
      if (Date.now() > limiteGuarda) {
        try {
          exigirMateriaSintetica(fonte, MARCADOR_SINTETICO);
        } catch (erro) {
          throw new ErroNomeadoCaptura('ERRO_ISOLAMENTO_WEBDRIVER',
            `${erro instanceof Error ? erro.message : String(erro)}; runtime isolado: ${iso.runtimeDir}`);
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    const base64 = await chamarDriver(argumentos.porta, 'POST', `/session/${sessaoId}/screenshot`, {});
    if (typeof base64 !== 'string' || base64.length === 0) {
      throw new ErroNomeadoCaptura('ERRO_SCREENSHOT_VAZIO', 'screenshot sem base64; esperado PNG em base64');
    }
    const png = Buffer.from(base64, 'base64');
    const dimensoes = dimensoesPng(png);
    if (!dimensoes) {
      throw new ErroNomeadoCaptura('ERRO_PNG_INVALIDO', `${argumentos.saida}; esperado PNG válido vindo do WebDriver`);
    }
    mkdirSync(path.dirname(path.resolve(argumentos.saida)), {recursive: true});
    writeFileSync(argumentos.saida, png);
    console.log(JSON.stringify({
      ok: true, saida: argumentos.saida,
      largura: dimensoes.largura, altura: dimensoes.altura, bytes: png.length,
    }));
    return 0;
  } finally {
    if (sessaoId) {
      await chamarDriver(argumentos.porta, 'DELETE', `/session/${sessaoId}`).catch(() => null);
    }
    try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
    await new Promise((resolve) => setTimeout(resolve, 400));
    if (filho.exitCode === null && filho.signalCode === null) {
      try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
    }
  }
}

const caminhoDesteArquivo = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === caminhoDesteArquivo) {
  try {
    process.exitCode = await principal(process.argv.slice(2));
  } catch (erro) {
    if (erro instanceof ErroNomeadoCaptura) console.error(erro.message);
    else console.error(`ERRO_INESPERADO: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  }
}
