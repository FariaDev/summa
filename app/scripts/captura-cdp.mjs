// @ts-check
/* Casca multiplataforma de captura por CDP (Chrome DevTools Protocol):
   lança o Electron da 1.5.3 isolada, dirige o renderer por
   Runtime.evaluate/Input e fotografa o VIEWPORT com
   Page.captureScreenshot — sem Swift, screencapture, sips, ditto ou
   caminho absoluto de sistema. Só Node ≥ 22 (WebSocket/fetch globais)
   e o binário do Electron já instalado pela cópia isolada
   (preparar-fiel-cdp.mjs). Vale em macOS, Windows e Linux (sob
   xvfb-run no Linux sem display). Ver CAPTURAS-MULTIPLATAFORMA.md.
   Os scripts históricos de captura seguem intactos
   no macOS; esta casca é o caminho que o Devin roda nos três SOs. */

import {spawn, spawnSync} from 'node:child_process';
import {join} from 'node:path';

import {ambienteIsolado, exigirMateriaSintetica, lancarAppIsolado} from './isolamento-captura.mjs';

/** @typedef {{largura: number, altura: number, dsf: number}} ViewportCaptura */
/** @typedef {{tema: string, desk: string|null, saida: string|null, largura: number, altura: number, dsf: number, base: string|null}} ArgumentosCaptura */

export const VIEWPORT_PADRAO = {largura: 1600, altura: 1020, dsf: 1};
const USO_CAPTURA = 'uso: capturar-153-cdp.mjs <claro|escuro> --desk DIR --saida PNG '
  + '[--largura N --altura N --dsf N --base DIR]';

/** Erro com código nomeado (stderr do chamador, saída 1). */
export class ErroNomeadoCaptura extends Error {
  /** @param {string} codigo @param {string} detalhe */
  constructor(codigo, detalhe) {
    super(`${codigo}: ${detalhe}`);
    this.codigo = codigo;
  }
}

/**
 * Binário do Electron dentro da cópia isolada, por plataforma: macOS
 * tem o .app, Windows o .exe solto, Linux o binário solto.
 * @param {string} dirDesk @param {string} [plataforma]
 * @returns {string}
 */
export function caminhoBinarioElectron(dirDesk, plataforma = process.platform) {
  const dist = join(dirDesk, 'node_modules', 'electron', 'dist');
  if (plataforma === 'darwin') {
    return join(dist, 'Electron.app', 'Contents', 'MacOS', 'Electron');
  }
  if (plataforma === 'win32') return join(dist, 'electron.exe');
  return join(dist, 'electron');
}

/**
 * Ambiente isolado da captura: nenhum caminho real do usuário é
 * tocado. No Windows o Chromium usa APPDATA/LOCALAPPDATA/USERPROFILE;
 * em POSIX usa HOME/TMPDIR. ELECTRON_RUN_AS_NODE sai sempre (com ele
 * o binário roda como Node puro e o main.cjs quebra — fatia 15).
 * @param {string} base @param {string} [plataforma]
 * @param {Record<string, string|undefined>} [ambienteBase]
 * @returns {Record<string, string>}
 */
export function ambienteIsoladoCaptura(base, plataforma = process.platform, ambienteBase = process.env) {
  /* Delega ao módulo de isolamento (mesmos caminhos de antes; a
     versão compartilhada só acrescenta XDG/pastas do porte). */
  return ambienteIsolado(
    {
      base,
      userDataDir: join(base, 'user-data'),
      homeIso: join(base, 'home'),
      tmpDir: join(base, 'tmp'),
      runtimeDir: join(base, 'runtime'),
    },
    {},
    {plataforma, ambienteBase},
  );
}

/**
 * Converte os argumentos do CLI de captura; desvio vira ERRO_USO com o
 * valor recebido e o formato esperado.
 * @param {string[]} argv @returns {ArgumentosCaptura}
 */
export function analisarArgumentosCaptura(argv) {
  const tema = argv[0];
  if (tema !== 'claro' && tema !== 'escuro') {
    throw new ErroNomeadoCaptura('ERRO_USO',
      `tema=${tema ?? '(ausente)'}; esperado claro ou escuro. ${USO_CAPTURA}`);
  }
  /** @type {ArgumentosCaptura} */
  const argumentos = {
    tema, desk: null, saida: null,
    largura: VIEWPORT_PADRAO.largura, altura: VIEWPORT_PADRAO.altura, dsf: VIEWPORT_PADRAO.dsf,
    base: null,
  };
  for (let i = 1; i < argv.length; i++) {
    const flag = argv[i];
    const valor = argv[++i];
    if (valor === undefined || valor.startsWith('--')) {
      throw new ErroNomeadoCaptura('ERRO_USO', `${flag} sem valor; ${USO_CAPTURA}`);
    }
    if (flag === '--desk') argumentos.desk = valor;
    else if (flag === '--saida') argumentos.saida = valor;
    else if (flag === '--base') argumentos.base = valor;
    else if (flag === '--largura' || flag === '--altura' || flag === '--dsf') {
      const numero = Number(valor);
      const campo = flag === '--largura' ? 'largura' : flag === '--altura' ? 'altura' : 'dsf';
      if (!Number.isFinite(numero) || numero <= 0) {
        throw new ErroNomeadoCaptura('ERRO_USO', `${flag}=${valor}; esperado número positivo`);
      }
      argumentos[campo] = numero;
    } else {
      throw new ErroNomeadoCaptura('ERRO_USO', `flag desconhecida ${flag}; ${USO_CAPTURA}`);
    }
  }
  if (!argumentos.desk) {
    throw new ErroNomeadoCaptura('ERRO_USO', `--desk ausente; ${USO_CAPTURA}`);
  }
  if (!argumentos.saida) {
    throw new ErroNomeadoCaptura('ERRO_USO', `--saida ausente; ${USO_CAPTURA}`);
  }
  return argumentos;
}

/**
 * Dimensões W×H do cabeçalho PNG (bytes 16..24, big-endian), para a
 * linha de saída conferir o tamanho fotografado sem ferramenta externa.
 * @param {Buffer} bytesPng @returns {{largura: number, altura: number}|null}
 */
export function dimensoesPng(bytesPng) {
  if (bytesPng.length < 24 || bytesPng.toString('latin1', 1, 4) !== 'PNG') return null;
  return {largura: bytesPng.readUInt32BE(16), altura: bytesPng.readUInt32BE(20)};
}

/** Cliente CDP mínimo sobre o WebSocket global do Node 22. */
export class ClienteCdp {
  /** @param {string} urlWs */
  constructor(urlWs) {
    this.ws = new WebSocket(urlWs);
    this.sequencia = 0;
    /** @type {Map<number, {resolve: (v: any) => void, reject: (e: Error) => void}>} */
    this.pendentes = new Map();
    this.ws.addEventListener('message', (evento) => {
      const mensagem = JSON.parse(String(evento.data));
      if (!mensagem.id || !this.pendentes.has(mensagem.id)) return;
      const pendente = this.pendentes.get(mensagem.id);
      this.pendentes.delete(mensagem.id);
      if (mensagem.error) pendente.reject(new Error(`CDP ${mensagem.error.message}`));
      else pendente.resolve(mensagem.result);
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
        if (this.pendentes.delete(id)) {
          reject(new ErroNomeadoCaptura('ERRO_CDP_TIMEOUT', `${metodo} sem resposta em 20 s; esperado alvo CDP vivo`));
        }
      }, 20000).unref?.();
    });
    this.ws.send(JSON.stringify({id, method: metodo, params}));
    return promessa;
  }

  /** @param {string} expressao @returns {Promise<any>} */
  async avaliar(expressao) {
    const resultado = await this.enviar('Runtime.evaluate', {
      expression: expressao, returnByValue: true, awaitPromise: true,
    });
    if (resultado?.exceptionDetails) {
      throw new Error(`CDP avaliar falhou: ${resultado.exceptionDetails.text || JSON.stringify(resultado.exceptionDetails)}`);
    }
    return resultado?.result?.value;
  }

  /**
   * @param {string} nome @param {string} expressao @param {number} [timeoutMs]
   * @returns {Promise<any>}
   */
  async esperar(nome, expressao, timeoutMs = 60000) {
    const limite = Date.now() + timeoutMs;
    for (;;) {
      try {
        const valor = await this.avaliar(expressao);
        if (valor) return valor;
      } catch { /* alvo ainda subindo */ }
      if (Date.now() > limite) {
        throw new ErroNomeadoCaptura('ERRO_CDP_TIMEOUT', `esperando ${nome}; condição não satisfeita em ${timeoutMs} ms`);
      }
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }

  /**
   * Fixa o viewport lógico (Emulation) e fotografa só esse retângulo:
   * o PNG sai com largura×altura CSS × dsf nos três SOs, sem chrome
   * de janela — é esse par (CDP × WebDriver) que o comparador mede.
   * @param {ViewportCaptura} viewport @returns {Promise<Buffer>}
   */
  async capturarViewport(viewport) {
    await this.enviar('Emulation.setDeviceMetricsOverride', {
      width: viewport.largura, height: viewport.altura,
      deviceScaleFactor: viewport.dsf, mobile: false,
    });
    await new Promise((resolve) => setTimeout(resolve, 350));
    const captura = await this.enviar('Page.captureScreenshot', {format: 'png', fromSurface: true});
    if (!captura?.data) {
      throw new ErroNomeadoCaptura('ERRO_CDP_CAPTURA', 'Page.captureScreenshot sem data; esperado PNG em base64');
    }
    return Buffer.from(captura.data, 'base64');
  }
}

/**
 * Derruba a árvore do Electron sem ferramenta de sistema: grupo de
 * processos em POSIX (filho lançado detached), taskkill no Windows.
 * @param {import('node:child_process').ChildProcess} filho
 * @param {string} [plataforma]
 * @returns {Promise<void>}
 */
export async function derrubarArvore(filho, plataforma = process.platform) {
  if (filho.pid === undefined) return;
  if (plataforma === 'win32') {
    spawnSync('taskkill', ['/PID', String(filho.pid), '/T', '/F'], {stdio: 'ignore'});
    return;
  }
  try { process.kill(-filho.pid, 'SIGTERM'); } catch { try { filho.kill('SIGTERM'); } catch { /* já saiu */ } }
  await new Promise((resolve) => setTimeout(resolve, 800));
  if (filho.exitCode === null && filho.signalCode === null) {
    try { process.kill(-filho.pid, 'SIGKILL'); } catch { try { filho.kill('SIGKILL'); } catch { /* já saiu */ } }
  }
}

/**
 * Lança o Electron, espera o boot do renderer, aplica o clique
 * opcional de boot e devolve o PNG do viewport. Porta a captura de
 * janela (janela.swift + screencapture) para CDP puro.
 * @param {{binario: string, argsApp: string[], cwd: string,
 *          ambiente: Record<string, string>, condicaoBoot: string,
 *          baseIsolada: {base: string, userDataDir: string, homeIso: string,
 *            tmpDir: string, runtimeDir: string},
 *          expressaoCliqueBoot?: string, viewport: ViewportCaptura,
 *          marcadorSintetico?: string, timeoutBootMs?: number}} opcoes
 * @returns {Promise<Buffer>}
 */
export async function capturarViaCdp(opcoes) {
  /* Lançamento pela função única: valida o ambiente isolado (HOME/
     TMPDIR temporários e --user-data-dir temporário obrigatório —
     incidente de 12/12) antes de o Electron nascer. */
  const filho = lancarAppIsolado(opcoes.baseIsolada, opcoes.binario, opcoes.argsApp, {
    cwd: opcoes.cwd, env: opcoes.ambiente, detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let despejo = '';
  const acumular = (/** @type {Buffer} */ pedaco) => { despejo += String(pedaco); };
  filho.stderr.on('data', acumular);
  filho.stdout.on('data', acumular);
  try {
    const urlWsDevtools = await new Promise((resolve, reject) => {
      const limite = Date.now() + (opcoes.timeoutBootMs ?? 60000);
      const sondar = setInterval(() => {
        const achado = /DevTools listening on (ws:\/\/\S+)/.exec(despejo);
        if (achado) { clearInterval(sondar); resolve(achado[1]); return; }
        if (filho.exitCode !== null) {
          clearInterval(sondar);
          reject(new ErroNomeadoCaptura('ERRO_CDP_SEM_PORTA',
            `Electron saiu com código ${filho.exitCode}; saída: ${despejo.slice(-600)}`));
          return;
        }
        if (Date.now() > limite) {
          clearInterval(sondar);
          reject(new ErroNomeadoCaptura('ERRO_CDP_SEM_PORTA',
            `DevTools não anunciado em ${opcoes.timeoutBootMs ?? 60000} ms; saída: ${despejo.slice(-600)}`));
        }
      }, 250);
    });
    const baseHttp = urlWsDevtools.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');
    const alvo = await (async () => {
      const limite = Date.now() + (opcoes.timeoutBootMs ?? 60000);
      for (;;) {
        const lista = await fetch(`${baseHttp}/json/list`).then((r) => r.json()).catch(() => []);
        const pagina = lista.find((/** @type {any} */ t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (pagina) return pagina;
        if (Date.now() > limite) {
          throw new ErroNomeadoCaptura('ERRO_CDP_TIMEOUT', '/json/list sem página; esperado alvo type=page do renderer');
        }
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    })();
    const cdp = new ClienteCdp(alvo.webSocketDebuggerUrl);
    await cdp.conectar();
    await cdp.enviar('Page.enable');
    await cdp.esperar('boot do renderer', opcoes.condicaoBoot, opcoes.timeoutBootMs ?? 60000);
    if (opcoes.expressaoCliqueBoot) {
      const clique = await cdp.avaliar(opcoes.expressaoCliqueBoot).catch((erro) => `erro: ${erro.message}`);
      console.log(`clique de boot: ${clique}`);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    if (opcoes.marcadorSintetico) {
      await cdp.esperar('matéria sintética da semente',
        `document.body && document.body.textContent.includes(${JSON.stringify(opcoes.marcadorSintetico)})`, 45000)
        .catch(() => null);
      const textoDom = await cdp.avaliar(`document.body ? document.body.textContent : ''`).catch(() => '');
      exigirMateriaSintetica(String(textoDom ?? ''), opcoes.marcadorSintetico);
    }
    return await cdp.capturarViewport(opcoes.viewport);
  } finally {
    await derrubarArvore(filho).catch(() => null);
  }
}
