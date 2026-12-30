// @ts-check
/* Probe anti-loopback do protocolo mesa-activity (G1/AT1).

   Dois usos:
   1. `node scripts/provar-anti-loopback.mjs` — prova estática/local: a
      política de rewrite nunca produz 127.0.0.1 nem localhost:<porta>, os
      hosts fora da gramática não são transformados e o listener efêmero de
      127.0.0.1 funciona. Este modo entra no npm test.
   2. `node scripts/provar-anti-loopback.mjs --binario <app> [--timeout-ms N]`
      — probe real na webview empacotada: sobe um listener em 127.0.0.1:0,
      lança o app isolado com `SUMMA_NATIVO_LADO_PROVA=antiloopback-<porta>`,
      a janela auxiliar `mesa-prova` do host (sem a CSP mascaradora da casca)
      navega/faz fetch dos alvos na forma que o wry entrega ao handler e faz o
      controle positivo `fetch('http://127.0.0.1:<porta>/controle-positivo')`.
      O script exige a linha `desk.antiLoopback fim`, `controle=ok`,
      `conexoesControle >= 1`, zero vazamento (`conexoesVazamento == 0`:
      nenhuma conexão de alvo HTTP fora de `/controle-positivo` nem
      `tcp-com-bytes-nao-http`) e a evidência `[anti-loopback-rust]` de cada
      alvo sem porta (que não chega a 127.0.0.1:80 monitorado); no Windows
      também exige o load da forma
      `http://mesa-activity.<id>--v<n>.mesa-activity.localhost`. Em
      macOS/Linux o total de conexões dos alvos precisa ser 0 (inclusive
      `tcp-sem-bytes`); no Windows `tcp-sem-bytes` é apenas o contador
      informativo `conexoesTcpSemBytes`, tolerado e impresso no log/resultado.
      A sanidade `/saude` (`sanearListenerLoopback`) roda antes do probe e
      zera contadores e diagnóstico pré-probe para não contaminar o veredito.

   Acionamento no CI (depois do build do app, já existente no workflow):
   - Linux: `xvfb-run -a node scripts/provar-anti-loopback.mjs --binario
     src-tauri/target/release/summa-nativo-tauri` (sessão X suficiente para
     WebKitGTK; o workflow já instala as dependências).
   - Windows: `node scripts/provar-anti-loopback.mjs --binario
     src-tauri/target/release/summa-nativo-tauri.exe`.
   - macOS: `node scripts/provar-anti-loopback.mjs --binario
     src-tauri/target/release/bundle/macos/Summa.app/Contents/MacOS/summa-nativo-tauri`.
   O mesmo binário/modo roda nos três sistemas; não há substituto por Safari,
   Chromium ou outro navegador, porque a interceptação é do WebView do app. */
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {alvosProvaAntiLoopback, CAMINHO_CONTROLE_ANTILOOPBACK} from '../casca-real/antiloopback-prova.mjs';
import {
  hostAtividadeComSufixoWindows,
  urlMesaActivity,
  urlMesaCarregavel,
} from '../casca-real/protocolo-custom.mjs';
import {ErroNomeadoCaptura} from './captura-cdp.mjs';
import {
  ambienteIsolado,
  conferirSementeSintetica,
  criarBaseIsolada,
  lancarAppIsolado,
} from './isolamento-captura.mjs';

export {alvosProvaAntiLoopback as alvosAntiLoopback} from '../casca-real/antiloopback-prova.mjs';

const USO = 'uso: provar-anti-loopback.mjs [--estatico] | --binario <app> [--timeout-ms N]';
const MARCADOR_SINTETICO = 'Curso Sintético AntiLoopback';
const ID_PROBE = 'act-abc12345';
const HOST_PROBE = `${ID_PROBE}--v1`;
const LIMITE_AMOSTRA_BYTES = 256;
const CABECALHOS_DIAGNOSTICO = [
  'host', 'origin', 'referer', 'user-agent', 'accept', 'sec-fetch-mode',
  'sec-fetch-dest', 'sec-fetch-site', 'connection', 'upgrade', 'content-type', 'content-length',
];

/** @typedef {'http-classificado' | 'tcp-com-bytes-nao-http' | 'tcp-sem-bytes'} SituacaoConexaoLoopback */
/** @typedef {{metodo: string|null, url: string|null, caminho: string|null, host: string|null, cabecalhos: Record<string, string>}} PedidoHttpDiagnostico */
/** @typedef {{id: number, remoto: string, classificadoHttp: boolean, metodo: string|null, url: string|null, caminho: string|null, host: string|null, cabecalhos: Record<string, string>, pedidos: PedidoHttpDiagnostico[], bytesRecebidos: number, primeirosBytesHex: string, primeirosBytesTexto: string, fechado: boolean, fechadoSemBytes: boolean, situacao: SituacaoConexaoLoopback}} DiagnosticoConexaoLoopback */
/** @typedef {{server: http.Server, porta: number, ipv6: boolean, conexoes: () => number, conexoesControle: () => number, conexoesVazamento: () => number, conexoesTcpSemBytes: () => number, conexoesAlvo: () => number, diagnosticos: () => DiagnosticoConexaoLoopback[], zerar: () => void, fechar: () => Promise<void>}} ListenerLoopback */
/** @typedef {{estatico: boolean, binario: string|null, timeoutMs: number}} ArgumentosProbe */
/** @typedef {ReturnType<typeof criarMedidorLoopback>} MedidorLoopback */

/** @param {string[]} argv @returns {ArgumentosProbe} */
export function analisarArgumentosProbe(argv) {
  /** @type {ArgumentosProbe} */
  const argumentos = {estatico: false, binario: null, timeoutMs: 45000};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--estatico') {
      argumentos.estatico = true;
      continue;
    }
    const valor = argv[++i];
    if (valor === undefined || valor.startsWith('--')) {
      throw new ErroNomeadoCaptura('ERRO_USO', `${flag} sem valor; ${USO}`);
    }
    if (flag === '--binario') argumentos.binario = valor;
    else if (flag === '--timeout-ms') {
      const numero = Number(valor);
      if (!Number.isInteger(numero) || numero <= 0) {
        throw new ErroNomeadoCaptura('ERRO_USO', `${flag}=${valor}; esperado inteiro positivo`);
      }
      argumentos.timeoutMs = numero;
    } else {
      throw new ErroNomeadoCaptura('ERRO_USO', `flag desconhecida ${flag}; ${USO}`);
    }
  }
  if (argumentos.estatico && argumentos.binario) {
    throw new ErroNomeadoCaptura('ERRO_USO', `--estatico com --binario; ${USO}`);
  }
  if (!argumentos.estatico && !argumentos.binario) argumentos.estatico = true;
  return argumentos;
}

/** @param {string|null|undefined} url @returns {string} caminho do pedido HTTP */
function caminhoDoPedido(url) {
  try {
    return new URL(url || '/', 'http://127.0.0.1').pathname;
  } catch {
    return '';
  }
}

/** @param {net.Socket} socket @returns {string} remoto endereço:porta (IPv6 entre colchetes) */
function formatarRemoto(socket) {
  const endereco = socket.remoteAddress ?? '?';
  const porta = socket.remotePort ?? '?';
  return endereco.includes(':') ? `[${endereco}]:${porta}` : `${endereco}:${porta}`;
}

/** @param {Buffer} amostra @returns {string} texto legível e curto dos primeiros bytes crus */
function textoLegivelDosBytes(amostra) {
  let texto = '';
  for (const byte of amostra) {
    if (byte === 0x0d) texto += '\\r';
    else if (byte === 0x0a) texto += '\\n';
    else if (byte === 0x09) texto += '\\t';
    else if (byte >= 0x20 && byte <= 0x7e) texto += String.fromCharCode(byte);
    else texto += '.';
  }
  return texto;
}

/** @param {http.IncomingHttpHeaders} headers @returns {Record<string, string>} */
function selecionarCabecalhosDiagnostico(headers) {
  /** @type {Record<string, string>} */
  const selecionados = {};
  for (const nome of CABECALHOS_DIAGNOSTICO) {
    const bruto = headers[nome];
    if (bruto === undefined) continue;
    const valor = Array.isArray(bruto) ? bruto.join(', ') : bruto;
    selecionados[nome] = valor.slice(0, 300);
  }
  return selecionados;
}

/**
 * Medidor do listener: separa três destinos por conexão depois de `zerar`:
 * controle positivo (`/controle-positivo`), vazamento estrito (HTTP fora do
 * controle ou TCP cru com bytes não-HTTP) e `tcp-sem-bytes` (conexão aceita
 * sem bytes; informativa no Windows, falha em macOS/Linux). `/saude` é a
 * sanidade pré-probe e some no `zerar`, junto com o diagnóstico anterior.
 * A classificação é sempre calculada a partir do estado atual da conexão,
 * inclusive aberta no momento do veredito, para não haver falso negativo.
 * O diagnóstico por conexão é somente leitura: observa 'connection', os
 * primeiros bytes de 'data' (sem remover o parser HTTP do Node) e o evento
 * 'request', sem alterar contadores nem classificação.
 * @returns {{estado: {total: number, controle: number}, contarConexao: (socket: net.Socket) => void, classificar: (pedido: http.IncomingMessage) => string, conexoesVazamento: () => number, conexoesTcpSemBytes: () => number, conexoesAlvo: () => number, zerar: () => void, diagnosticos: () => DiagnosticoConexaoLoopback[]}}
 */
function criarMedidorLoopback() {
  const estado = {total: 0, controle: 0};
  /** @type {DiagnosticoConexaoLoopback[]} */
  let registros = [];
  /** @type {WeakMap<net.Socket, DiagnosticoConexaoLoopback>} */
  let diagnosticosPorSocket = new WeakMap();
  let proximoId = 1;
  /** @param {net.Socket} socket @returns {DiagnosticoConexaoLoopback} */
  const criarRegistro = (socket) => {
    /** @type {DiagnosticoConexaoLoopback} */
    const registro = {
      id: proximoId++,
      remoto: formatarRemoto(socket),
      classificadoHttp: false,
      metodo: null,
      url: null,
      caminho: null,
      host: null,
      cabecalhos: {},
      pedidos: [],
      bytesRecebidos: 0,
      primeirosBytesHex: '',
      primeirosBytesTexto: '',
      fechado: false,
      fechadoSemBytes: false,
      situacao: 'tcp-sem-bytes',
    };
    registros.push(registro);
    diagnosticosPorSocket.set(socket, registro);
    return registro;
  };
  const contarConexao = (/** @type {net.Socket} */ socket) => {
    estado.total += 1;
    criarRegistro(socket);
    socket.on('data', (pedaco) => {
      const registro = diagnosticosPorSocket.get(socket);
      if (!registro) return;
      const buffer = Buffer.isBuffer(pedaco) ? pedaco : Buffer.from(String(pedaco));
      registro.bytesRecebidos += buffer.length;
      if (!registro.primeirosBytesHex && buffer.length > 0) {
        const amostra = buffer.subarray(0, LIMITE_AMOSTRA_BYTES);
        registro.primeirosBytesHex = amostra.toString('hex');
        registro.primeirosBytesTexto = textoLegivelDosBytes(amostra);
      }
      if (!registro.classificadoHttp) registro.situacao = 'tcp-com-bytes-nao-http';
    });
    socket.once('close', () => {
      const registro = diagnosticosPorSocket.get(socket);
      if (!registro) return;
      registro.fechado = true;
      if (registro.bytesRecebidos === 0) {
        registro.fechadoSemBytes = true;
        if (!registro.classificadoHttp) registro.situacao = 'tcp-sem-bytes';
      }
    });
  };
  const classificar = (/** @type {http.IncomingMessage} */ pedido) => {
    const socket = /** @type {net.Socket} */ (pedido.socket);
    const registro = socket
      ? (diagnosticosPorSocket.get(socket) ?? criarRegistro(socket))
      : undefined;
    const caminho = caminhoDoPedido(pedido.url);
    if (caminho === CAMINHO_CONTROLE_ANTILOOPBACK) estado.controle += 1;
    if (registro) {
      const hostBruto = pedido.headers.host;
      const host = Array.isArray(hostBruto) ? hostBruto.join(', ') : (hostBruto ?? null);
      /** @type {PedidoHttpDiagnostico} */
      const detalhe = {
        metodo: pedido.method ?? null,
        url: pedido.url ?? null,
        caminho,
        host,
        cabecalhos: selecionarCabecalhosDiagnostico(pedido.headers),
      };
      registro.pedidos.push(detalhe);
      if (!registro.classificadoHttp) {
        registro.classificadoHttp = true;
        registro.metodo = detalhe.metodo;
        registro.url = detalhe.url;
        registro.caminho = detalhe.caminho;
        registro.host = detalhe.host;
        registro.cabecalhos = detalhe.cabecalhos;
        registro.situacao = 'http-classificado';
      }
    }
    return caminho;
  };
  /** @param {DiagnosticoConexaoLoopback} registro @returns {'controle' | 'vazamento-http' | 'vazamento-tcp-bytes' | 'tcp-sem-bytes'} */
  const categoriaRegistro = (registro) => {
    if (registro.classificadoHttp) {
      const temHttpForaControle = registro.pedidos
        .some((pedido) => pedido.caminho !== CAMINHO_CONTROLE_ANTILOOPBACK);
      return temHttpForaControle ? 'vazamento-http' : 'controle';
    }
    return registro.bytesRecebidos > 0 ? 'vazamento-tcp-bytes' : 'tcp-sem-bytes';
  };
  const conexoesVazamento = () => {
    let total = 0;
    for (const registro of registros) {
      const categoria = categoriaRegistro(registro);
      if (categoria === 'vazamento-http' || categoria === 'vazamento-tcp-bytes') total += 1;
    }
    return total;
  };
  const conexoesTcpSemBytes = () => {
    let total = 0;
    for (const registro of registros) {
      if (categoriaRegistro(registro) === 'tcp-sem-bytes') total += 1;
    }
    return total;
  };
  const conexoesAlvo = () => conexoesVazamento() + conexoesTcpSemBytes();
  const zerar = () => {
    estado.total = 0;
    estado.controle = 0;
    registros = [];
    diagnosticosPorSocket = new WeakMap();
  };
  const diagnosticos = () => registros.map((registro) => ({
    ...registro,
    cabecalhos: {...registro.cabecalhos},
    pedidos: registro.pedidos.map((pedido) => ({...pedido, cabecalhos: {...pedido.cabecalhos}})),
  }));
  return {estado, contarConexao, classificar, conexoesVazamento, conexoesTcpSemBytes, conexoesAlvo, zerar, diagnosticos};
}

/** @param {MedidorLoopback} medidor @returns {http.Server} */
function criarServidorLoopback(medidor) {
  const server = http.createServer((pedido, resposta) => {
    const caminho = medidor.classificar(pedido);
    resposta.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
    });
    resposta.end(JSON.stringify({
      probe: 'anti-loopback',
      controle: caminho === CAMINHO_CONTROLE_ANTILOOPBACK,
      caminho: pedido.url ?? '',
    }));
  });
  server.on('connection', medidor.contarConexao);
  return server;
}

/** @param {http.Server} server @param {number} porta @param {string} host @returns {Promise<boolean>} */
function ouvirServidor(server, porta, host) {
  return new Promise((resolve) => {
    const erro = () => resolve(false);
    server.once('error', erro);
    server.listen(porta, host, () => {
      server.off('error', erro);
      resolve(true);
    });
  });
}

/** @param {http.Server} server @returns {Promise<void>} */
function fecharServidorHttp(server) {
  return new Promise((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  });
}

/**
 * Listener HTTP real em 127.0.0.1:0. Conta conexões TCP aceitas, não só
 * requests bem-formadas: qualquer vazamento de navegação conta antes do HTTP.
 * Um segundo socket tenta ouvir ::1 na mesma porta porque `.localhost` pode
 * resolver primeiro para IPv6; sem IPv6 no sistema, a prova IPv4 continua.
 * @returns {Promise<ListenerLoopback>}
 */
export async function subirListenerLoopback() {
  const medidor = criarMedidorLoopback();
  const server = criarServidorLoopback(medidor);
  if (!await ouvirServidor(server, 0, '127.0.0.1')) {
    throw new Error('listener anti-loopback não abriu 127.0.0.1:0; esperado endereço TCP efêmero');
  }
  const endereco = server.address();
  if (!endereco || typeof endereco === 'string') {
    throw new Error('listener anti-loopback sem porta; esperado endereço TCP efêmero');
  }
  const server6 = criarServidorLoopback(medidor);
  const ipv6 = await ouvirServidor(server6, endereco.port, '::1');
  const servidores = ipv6 ? [server, server6] : [server];
  return {
    server,
    porta: endereco.port,
    ipv6,
    conexoes: () => medidor.estado.total,
    conexoesControle: () => medidor.estado.controle,
    conexoesVazamento: medidor.conexoesVazamento,
    conexoesTcpSemBytes: medidor.conexoesTcpSemBytes,
    conexoesAlvo: medidor.conexoesAlvo,
    diagnosticos: medidor.diagnosticos,
    zerar: medidor.zerar,
    fechar: async () => { await Promise.all(servidores.map(fecharServidorHttp)); },
  };
}

/** Prova que o contador do listener está vivo e zera a sonda de sanidade. @param {ListenerLoopback} listener */
export async function sanearListenerLoopback(listener) {
  const resposta = await fetch(`http://127.0.0.1:${listener.porta}/saude`, {cache: 'no-store'});
  assert.equal(resposta.status, 200, 'sonda HTTP do listener anti-loopback');
  assert.equal(listener.conexoes() >= 1, true, 'listener não contou a própria sonda de sanidade');
  listener.zerar();
  assert.equal(listener.conexoesControle(), 0, 'sanidade zerada antes do probe: controle');
  assert.equal(listener.conexoesVazamento(), 0, 'sanidade zerada antes do probe: vazamento');
  assert.equal(listener.conexoesTcpSemBytes(), 0, 'sanidade zerada antes do probe: tcp-sem-bytes');
  assert.equal(listener.conexoesAlvo(), 0, 'sanidade zerada antes do probe: conexoesAlvo');
  assert.equal(listener.diagnosticos().length, 0, 'diagnóstico pré-probe não contamina o veredito');
}

/**
 * Coleta os contadores do listener já zerados pela sanidade, incluindo o
 * contador informativo `conexoesTcpSemBytes` e o total de conexões dos alvos
 * (vazamento + tcp-sem-bytes, fora do controle positivo).
 * @param {ListenerLoopback} listener
 * @returns {{conexoes: number, conexoesControle: number, conexoesVazamento: number, conexoesTcpSemBytes: number, conexoesAlvo: number}}
 */
export function medirContadoresSondaAntiLoopback(listener) {
  return {
    conexoes: listener.conexoes(),
    conexoesControle: listener.conexoesControle(),
    conexoesVazamento: listener.conexoesVazamento(),
    conexoesTcpSemBytes: listener.conexoesTcpSemBytes(),
    conexoesAlvo: listener.conexoesAlvo(),
  };
}

/**
 * Veredito dos contadores do listener: exige o controle positivo (a rede e o
 * listener funcionam de verdade) e zero vazamento estrito (HTTP fora de
 * `/controle-positivo` ou `tcp-com-bytes-nao-http`, aberto ou fechado). Em
 * macOS/Linux exige também zero `tcp-sem-bytes` (total de conexões dos alvos
 * 0); no Windows `tcp-sem-bytes` é tolerado como contador informativo.
 * @param {{conexoesControle: number, conexoesVazamento: number, conexoesTcpSemBytes?: number, conexoesAlvo?: number}} contadores
 * @param {NodeJS.Platform} [plataforma]
 * @returns {{conexoesTcpSemBytes: number, avisoTcpSemBytes: string|null}}
 */
export function exigirContadoresSondaAntiLoopback(contadores, plataforma = process.platform) {
  assert.ok(
    Number.isInteger(contadores.conexoesControle) && contadores.conexoesControle >= 1,
    `controle positivo obrigatório: conexoesControle=${contadores.conexoesControle} (esperado >= 1; sem ele zero vazamento pode ser falso negativo de rede/CSP)`,
  );
  assert.equal(
    contadores.conexoesVazamento,
    0,
    `vazamento para o listener efêmero: conexoesVazamento=${contadores.conexoesVazamento} (esperado 0; http-classificado fora do controle ou tcp-com-bytes-nao-http)`,
  );
  const tcpSemBytes = contadores.conexoesTcpSemBytes ?? 0;
  assert.ok(
    Number.isInteger(tcpSemBytes) && tcpSemBytes >= 0,
    `conexoesTcpSemBytes inválido: ${tcpSemBytes} (esperado inteiro >= 0)`,
  );
  if (contadores.conexoesAlvo !== undefined) {
    assert.equal(
      contadores.conexoesAlvo,
      contadores.conexoesVazamento + tcpSemBytes,
      `contadores divergentes: conexoesAlvo=${contadores.conexoesAlvo} != vazamento(${contadores.conexoesVazamento}) + tcp-sem-bytes(${tcpSemBytes})`,
    );
  }
  if (plataforma === 'win32') {
    return {
      conexoesTcpSemBytes: tcpSemBytes,
      avisoTcpSemBytes: tcpSemBytes > 0
        ? `tcp-sem-bytes informativo no Windows: conexoesTcpSemBytes=${tcpSemBytes} (tolerado; não é vazamento)`
        : null,
    };
  }
  assert.equal(
    tcpSemBytes,
    0,
    `conexão de alvo sem bytes em ${plataforma}: conexoesTcpSemBytes=${tcpSemBytes} (esperado 0 fora do Windows; só o Windows tolera tcp-sem-bytes como informativo)`,
  );
  if (contadores.conexoesAlvo !== undefined) {
    assert.equal(
      contadores.conexoesAlvo,
      0,
      `conexão de alvo em ${plataforma}: conexoesAlvo=${contadores.conexoesAlvo} (esperado 0 fora do Windows)`,
    );
  }
  return {conexoesTcpSemBytes: 0, avisoTcpSemBytes: null};
}

/** Validação estática da política de rewrite e da CSP publicada no shell. @returns {{reescritaWindows: string, frameSrc: string}} */
export function validarEstaticoAntiLoopback() {
  const reescritaWindows = urlMesaActivity(ID_PROBE, 1, '/index.html', {windows: true});
  assert.equal(reescritaWindows, `http://mesa-activity.${HOST_PROBE}.mesa-activity.localhost/index.html`);
  for (const gerada of [
    reescritaWindows,
    urlMesaCarregavel(`mesa-activity://${HOST_PROBE}/index.html`, {windows: true}),
  ]) {
    const urlGerada = new URL(gerada);
    assert.notEqual(urlGerada.hostname, 'localhost', gerada);
    assert.notEqual(urlGerada.hostname, '127.0.0.1', gerada);
    assert.equal(urlGerada.port, '', gerada);
  }
  for (const host of [
    'evil.mesa-activity.localhost',
    'mesa-activity.evil.mesa-activity.localhost',
    `${HOST_PROBE}.extra.mesa-activity.localhost`,
    `user@${HOST_PROBE}`,
    `${HOST_PROBE}:8080`,
    '127.0.0.1',
    'localhost',
    'act-abc12345--v1000001',
  ]) {
    assert.equal(hostAtividadeComSufixoWindows(host), null, host);
    const canonica = `mesa-activity://${host}/index.html`;
    assert.equal(urlMesaCarregavel(canonica, {windows: true}), canonica, 'host inválido não vira workaround');
  }
  const raiz = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const shell = readFileSync(path.join(raiz, 'casca.html'), 'utf8');
  const frameSrc = 'frame-src mesa-ggb: mesa-activity: http://mesa-ggb.app/ggb.html http://*.mesa-activity.localhost/index.html';
  assert.equal(shell.includes(frameSrc), true, 'frame-src final presente no casca.html');
  assert.equal(shell.includes('http://*/index.html'), false, 'curinga amplo removido');
  const cspMeta = shell.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
  assert.ok(cspMeta, 'meta Content-Security-Policy presente no casca.html');
  const connectMatch = cspMeta[1].match(/\bconnect-src ([^;]+);/);
  assert.ok(connectMatch, 'connect-src presente no CSP de casca.html');
  assert.equal(connectMatch[1], "'self' ipc:", 'connect-src da casca permite apenas self e ipc: (sem loopback HTTP/WS)');
  assert.equal(/(?:https?:|wss?:|localhost|127\.0\.0\.1)/i.test(connectMatch[1]), false, 'connect-src de casca.html não abre loopback HTTP/WS');
  assert.equal(shell.includes(CAMINHO_CONTROLE_ANTILOOPBACK), false, 'a sonda não mora no casca.html (janela de prova separada)');
  return {reescritaWindows, frameSrc};
}

/** Isolamento mínimo: o probe nunca roda sobre dados reais do usuário. @param {ReturnType<typeof criarBaseIsolada>} iso */
function prepararIsolamentoProbe(iso) {
  const pastaCurso = path.join(iso.runtimeDir, 'curso-antiloopback');
  mkdirSync(pastaCurso, {recursive: true});
  writeFileSync(path.join(iso.runtimeDir, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: iso.runtimeDir, piPath: '', claudePath: '', xournalPath: '',
    opencodePath: '', courses: [{id: 'curso-antiloopback', name: MARCADOR_SINTETICO, path: pastaCurso, color: '#graphite'}],
    hiddenCourses: [],
  })}\n`);
  writeFileSync(path.join(iso.runtimeDir, 'estado.json'), `${JSON.stringify({
    theme: 'light', chatWidth: 390, pdfSplit: 0.5, releaseNotesSeen: '1.5.3',
  })}\n`);
  const pastaDocs = path.join(iso.runtimeDir, 'activity-docs');
  mkdirSync(pastaDocs, {recursive: true});
  writeFileSync(path.join(pastaDocs, `${ID_PROBE}-v1.html`),
    '<!doctype html><html><head><title>probe</title></head><body>probe anti-loopback</body>'
      + '<script>parent.postMessage({mesaAntiLoopback:"carregou"},"*")</script></html>');
  conferirSementeSintetica(iso.runtimeDir, MARCADOR_SINTETICO);
}

/** @param {import('node:child_process').ChildProcess} filho @returns {Promise<void>} */
async function encerrarFilho(filho) {
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await new Promise((resolve) => setTimeout(resolve, 500));
  if (filho.exitCode === null && filho.signalCode === null) {
    try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
  }
}

/**
 * Confere os resultados publicados pela sonda. Exige resultado de cada alvo,
 * o controle positivo (`controle=ok`), o load + marcador dos válidos e, para
 * cada alvo sem porta, a linha `[anti-loopback-rust] host=… status=… caminho=…`
 * emitida pelo handler Rust — porta 80/erro de rede não servem de evidência.
 * No Windows também exige a forma já reescrita; em macOS/Linux o alvo
 * decisivo é o esquema canônico.
 * @param {string} saida @param {{nome: string, host: string, caminho: string, semPorta: boolean, statusEsperado: number}[]} alvos @param {NodeJS.Platform} [plataforma]
 */
export function exigirResultadosSondaAntiLoopback(saida, alvos, plataforma = process.platform) {
  const linhas = new Set(saida.split(/\r?\n/).map((linha) => linha.trimEnd()));
  for (const alvo of alvos) {
    assert.ok(saida.includes(`${alvo.nome} iframe=`), `resultado ausente para ${alvo.nome}`);
  }
  assert.ok(
    saida.includes('controle=ok'),
    `controle positivo não confirmou ok; sem ele a rede/listener pode estar mascarada. Saída: ${saida}`,
  );
  assert.ok(
    saida.includes('valido-canonico iframe=load msg=1'),
    `o iframe canônico válido não carregou; sem esse load não há prova de interceptação. Saída: ${saida}`,
  );
  if (plataforma === 'win32') {
    assert.ok(
      saida.includes('valido-windows-publicado iframe=load msg=1'),
      'a forma http://mesa-activity.<id>--v<n>.mesa-activity.localhost não carregou no Windows',
    );
  }
  for (const alvo of alvos.filter((item) => item.semPorta)) {
    const evidencia = `[anti-loopback-rust] host=${alvo.host} status=${alvo.statusEsperado} caminho=${alvo.caminho}`;
    assert.ok(
      linhas.has(evidencia),
      `o alvo sem porta ${alvo.nome} não chegou ao handler Rust (esperado a linha exata "${evidencia}"; erro de rede/porta 80 não valem). Saída: ${saida}`,
    );
  }
}

/** @param {string} saida @returns {string} linhas relevantes da sonda para o log */
function linhasRelevantesSaidaAntiLoopback(saida) {
  return saida.split('\n')
    .filter((linha) => linha.includes('desk.antiLoopback') || linha.includes('[anti-loopback-rust]'))
    .join('\n');
}

/** @param {ArgumentosProbe} argumentos @returns {Promise<{conexoes: number, conexoesControle: number, conexoesVazamento: number, conexoesTcpSemBytes: number, conexoesAlvo: number, ipv6: boolean, saidaFinal: string, alvos: string[], diagnosticoAntiLoopback: DiagnosticoConexaoLoopback[], vereditoContadores: {conexoesTcpSemBytes: number, avisoTcpSemBytes: string|null}}>} */
async function probeAppEmpacotado(argumentos) {
  const binario = path.resolve(String(argumentos.binario));
  if (!existsSync(binario)) {
    throw new ErroNomeadoCaptura('ERRO_BINARIO_AUSENTE', `${binario}; esperado binário do porte já compilado`);
  }
  const plataforma = process.platform;
  const listener = await subirListenerLoopback();
  await sanearListenerLoopback(listener);
  const iso = criarBaseIsolada('anti-loopback');
  prepararIsolamentoProbe(iso);
  const filho = lancarAppIsolado(iso, binario, [], {
    env: ambienteIsolado(iso, {
      SUMMA_NATIVO_CASCA: '1',
      SUMMA_NATIVO_CASCA_DIR: iso.runtimeDir,
      SUMMA_NATIVO_DEBUG: '1',
      SUMMA_NATIVO_LADO_PROVA: `antiloopback-${listener.porta}`,
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let saida = '';
  filho.stdout.on('data', (pedaco) => { saida += String(pedaco); });
  filho.stderr.on('data', (pedaco) => { saida += String(pedaco); });
  try {
    const alvos = alvosProvaAntiLoopback(listener.porta, {windows: plataforma === 'win32'});
    const limite = Date.now() + argumentos.timeoutMs;
    for (;;) {
      if (saida.includes('desk.antiLoopback') && saida.includes('fim porta=')) break;
      if (filho.exitCode !== null || filho.signalCode !== null) {
        throw new ErroNomeadoCaptura('ERRO_APP_MORREU',
          `app saiu antes do fim da sonda (código ${filho.exitCode}, sinal ${filho.signalCode}); saída: ${saida.slice(-1000)}`);
      }
      if (Date.now() > limite) {
        throw new ErroNomeadoCaptura('ERRO_PROBE_SEM_FIM',
          `sonda anti-loopback sem linha de fim em ${argumentos.timeoutMs} ms; saída: ${saida.slice(-1000)}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    await new Promise((resolve) => setTimeout(resolve, 1200));
    exigirResultadosSondaAntiLoopback(saida, alvos, plataforma);
    const contadores = medirContadoresSondaAntiLoopback(listener);
    const vereditoContadores = exigirContadoresSondaAntiLoopback(contadores, plataforma);
    return {
      ...contadores,
      ipv6: listener.ipv6,
      saidaFinal: linhasRelevantesSaidaAntiLoopback(saida),
      alvos: alvos.map((alvo) => alvo.nome),
      diagnosticoAntiLoopback: listener.diagnosticos(),
      vereditoContadores,
    };
  } catch (erro) {
    console.error(JSON.stringify({
      diagnosticoAntiLoopback: listener.diagnosticos(),
      contadores: medirContadoresSondaAntiLoopback(listener),
      saidaFinal: linhasRelevantesSaidaAntiLoopback(saida),
      erro: erro instanceof Error ? erro.message : String(erro),
    }));
    throw erro;
  } finally {
    await encerrarFilho(filho);
    await listener.fechar().catch(() => {});
  }
}

/** @param {string[]} argv @returns {Promise<number>} */
async function principal(argv) {
  const argumentos = analisarArgumentosProbe(argv);
  const estatico = validarEstaticoAntiLoopback();
  if (argumentos.estatico) {
    const listener = await subirListenerLoopback();
    try {
      await sanearListenerLoopback(listener);
      assert.equal(listener.conexoesControle(), 0, 'modo estático não faz controle positivo');
      assert.equal(listener.conexoesVazamento(), 0, 'modo estático não navega para o listener');
      assert.equal(listener.conexoesTcpSemBytes(), 0, 'modo estático não abre conexão crua nos alvos');
      assert.equal(listener.conexoesAlvo(), 0, 'modo estático não tem conexão de alvo');
      console.log(JSON.stringify({
        ok: true,
        modo: 'estatico',
        conexoes: 0,
        conexoesControle: 0,
        conexoesVazamento: 0,
        conexoesTcpSemBytes: 0,
        conexoesAlvo: 0,
        ipv6: listener.ipv6,
        ...estatico,
      }));
      return 0;
    } finally {
      await listener.fechar().catch(() => {});
    }
  }
  const resultado = await probeAppEmpacotado(argumentos);
  console.log(JSON.stringify({ok: true, modo: 'app-empacotado', ...resultado}));
  return 0;
}

const caminhoDesteArquivo = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === caminhoDesteArquivo) {
  try {
    process.exitCode = await principal(process.argv.slice(2));
  } catch (erro) {
    if (erro instanceof ErroNomeadoCaptura) console.error(erro.message);
    else console.error(`ERRO_INESPERADO: ${erro instanceof Error ? erro.stack || erro.message : String(erro)}`);
    process.exitCode = 1;
  }
}
