// @ts-check
/* Harness anti-loopback (G1/AT1): a parte executável aqui prova o listener
   TCP/HTTP real em 127.0.0.1:0 com contadores separados de controle positivo,
   vazamento estrito (HTTP fora do controle ou tcp-com-bytes-nao-http) e
   tcp-sem-bytes (informativo no Windows; falha em macOS/Linux), os alvos por
   plataforma e a política estática. A parte WebView2/WebKitGTK/WKWebView roda
   o mesmo script contra o binário empacotado no CI — os comandos estão no
   cabeçalho de scripts/provar-anti-loopback.mjs: a sonda roda na janela
   auxiliar `mesa-prova` (sem a CSP mascaradora da casca), exige controle
   positivo, zero vazamento, zero conexões de alvo em macOS/Linux e evidência
   `[anti-loopback-rust]` dos alvos sem porta. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {readFileSync} from 'node:fs';
import net from 'node:net';
import {dirname, join} from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

import {
  alvosAntiLoopback,
  analisarArgumentosProbe,
  exigirContadoresSondaAntiLoopback,
  exigirResultadosSondaAntiLoopback,
  medirContadoresSondaAntiLoopback,
  sanearListenerLoopback,
  subirListenerLoopback,
  validarEstaticoAntiLoopback,
} from '../scripts/provar-anti-loopback.mjs';
import {
  CAMINHO_CONTROLE_ANTILOOPBACK,
  executarProvaAntiLoopback,
  portaAntiLoopbackModo,
} from '../casca-real/antiloopback-prova.mjs';
import {adicionarIpcWindowsNoCsp} from '../scripts/shim-casca-prova.mjs';

const executar = promisify(execFile);
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

async function esperarAte(condicao, descricao) {
  const limite = Date.now() + 2000;
  while (!condicao()) {
    if (Date.now() > limite) assert.fail(`tempo esgotado esperando ${descricao}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function conectarCru(porta) {
  return new Promise((resolve, reject) => {
    const conexao = net.connect({host: '127.0.0.1', port: porta});
    conexao.once('connect', () => resolve(conexao));
    conexao.once('error', reject);
  });
}

test('anti-loopback estático: rewrite não vira loopback e CSP ficou estreita', () => {
  const prova = validarEstaticoAntiLoopback();
  assert.equal(prova.reescritaWindows, 'http://mesa-activity.act-abc12345--v1.mesa-activity.localhost/index.html');
  assert.equal(prova.frameSrc, 'frame-src mesa-ggb: mesa-activity: http://mesa-ggb.app/ggb.html http://*.mesa-activity.localhost/index.html');
  const shell = readFileSync(join(RAIZ, 'casca.html'), 'utf8');
  const cspDe = (/** @type {string} */ html) => {
    const m = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
    assert.ok(m, 'meta CSP presente');
    return m[1];
  };
  const cspRastreada = cspDe(shell);
  assert.ok(cspRastreada.includes("connect-src 'self' ipc:;"), 'CSP de casca.html permite apenas self e ipc:');
  assert.equal(cspRastreada.includes('http://ipc.localhost'), false, 'casca.html rastreada não abre http://ipc.localhost');
  assert.equal(cspDe(adicionarIpcWindowsNoCsp(shell, 'darwin')).includes('http://ipc.localhost'), false, 'macOS não recebe http://ipc.localhost');
  assert.equal(cspDe(adicionarIpcWindowsNoCsp(shell, 'linux')).includes('http://ipc.localhost'), false, 'Linux não recebe http://ipc.localhost');
  assert.equal(
    cspDe(adicionarIpcWindowsNoCsp(shell, 'win32')).includes("connect-src 'self' ipc: http://ipc.localhost;"),
    true,
    'build/dev Windows recebe http://ipc.localhost apenas para o IPC nativo do WebView2',
  );
});

test('anti-loopback listener: controle positivo e vazamento contam separados', async () => {
  const listener = await subirListenerLoopback();
  try {
    assert.equal(listener.conexoes(), 0);
    await sanearListenerLoopback(listener);
    assert.equal(listener.conexoesControle(), 0, 'sonda de sanidade zerada antes do probe: controle');
    assert.equal(listener.conexoesVazamento(), 0, 'sonda de sanidade zerada antes do probe: vazamento');
    const controle = await fetch(`http://127.0.0.1:${listener.porta}${CAMINHO_CONTROLE_ANTILOOPBACK}`, {cache: 'no-store'});
    assert.equal(controle.status, 200);
    assert.equal(listener.conexoesControle(), 1, 'controle positivo conta em conexoesControle');
    assert.equal(listener.conexoesVazamento(), 0, 'controle positivo não conta como vazamento');
    const alvo = await fetch(`http://127.0.0.1:${listener.porta}/alvo-qualquer`, {cache: 'no-store'});
    assert.equal(alvo.status, 200);
    assert.equal(listener.conexoesVazamento(), 1, 'qualquer outro caminho conta vazamento');
    assert.equal(listener.conexoesControle(), 1, 'vazamento não contamina o controle');
    const soquete = await new Promise((resolve, reject) => {
      const conexao = net.connect({host: '127.0.0.1', port: listener.porta});
      conexao.once('connect', () => resolve(conexao));
      conexao.once('error', reject);
    });
    soquete.write('x');
    soquete.destroy();
    await esperarAte(() => listener.conexoesVazamento() >= 2, 'conexão TCP crua contar como vazamento');
    assert.equal(listener.conexoesControle(), 1);
    assert.ok(listener.conexoes() >= 2, 'conexões totais contadas');
    if (listener.ipv6) {
      const antes = listener.conexoes();
      const soquete6 = await new Promise((resolve, reject) => {
        const conexao = net.connect({host: '::1', port: listener.porta});
        conexao.once('connect', () => resolve(conexao));
        conexao.once('error', reject);
      });
      soquete6.destroy();
      await esperarAte(() => listener.conexoes() > antes, '::1 na mesma porta também contado quando há IPv6');
    }
  } finally {
    await listener.fechar();
  }
});

test('anti-loopback diagnóstico: separa request HTTP de TCP cru sem bytes e com bytes não-HTTP', async () => {
  const listener = await subirListenerLoopback();
  try {
    const resposta = await fetch(`http://127.0.0.1:${listener.porta}${CAMINHO_CONTROLE_ANTILOOPBACK}`, {cache: 'no-store'});
    assert.equal(resposta.status, 200);
    await resposta.text();
    const idsAposHttp = new Set(listener.diagnosticos().map((item) => item.id));

    const conectar = () => new Promise((resolve, reject) => {
      const conexao = net.connect({host: '127.0.0.1', port: listener.porta});
      conexao.once('connect', () => resolve(conexao));
      conexao.once('error', reject);
    });

    const preconexao = await conectar();
    await esperarAte(
      () => listener.diagnosticos().some((item) => !idsAposHttp.has(item.id) && !item.classificadoHttp && item.bytesRecebidos === 0),
      'conexão TCP sem bytes aceita e diagnosticada',
    );
    preconexao.destroy();
    await esperarAte(
      () => listener.diagnosticos().some((item) => !idsAposHttp.has(item.id) && item.fechadoSemBytes),
      'conexão TCP sem bytes fechada',
    );

    const idsAntesCru = new Set(listener.diagnosticos().map((item) => item.id));
    const cruComBytes = await conectar();
    cruComBytes.write('x');
    await esperarAte(
      () => listener.diagnosticos().some((item) => !idsAntesCru.has(item.id) && !item.classificadoHttp && item.bytesRecebidos > 0),
      'bytes crus diagnosticados sem virar request HTTP',
    );
    cruComBytes.destroy();
    await esperarAte(
      () => listener.diagnosticos().some((item) => !idsAntesCru.has(item.id) && item.fechado && item.bytesRecebidos > 0),
      'conexão TCP crua fechada',
    );

    const diagnosticos = listener.diagnosticos();
    const http = diagnosticos.find((item) => item.classificadoHttp);
    assert.ok(http, 'request HTTP real diagnosticado');
    assert.equal(http.metodo, 'GET');
    assert.equal(http.caminho, CAMINHO_CONTROLE_ANTILOOPBACK);
    assert.equal(http.host, `127.0.0.1:${listener.porta}`);
    assert.ok(http.remoto.startsWith('127.0.0.1:'), http.remoto);
    assert.ok(
      http.primeirosBytesHex.startsWith(Buffer.from(`GET ${CAMINHO_CONTROLE_ANTILOOPBACK} HTTP/1.1`).toString('hex')),
      http.primeirosBytesHex,
    );
    assert.ok(http.primeirosBytesTexto.startsWith(`GET ${CAMINHO_CONTROLE_ANTILOOPBACK} HTTP/1.1\\r\\n`), http.primeirosBytesTexto);
    assert.equal(http.fechadoSemBytes, false);
    assert.equal(http.situacao, 'http-classificado');
    assert.equal(http.pedidos.length >= 1, true);
    assert.equal(http.pedidos[0].metodo, 'GET');
    assert.equal(http.pedidos[0].caminho, CAMINHO_CONTROLE_ANTILOOPBACK);
    assert.equal(http.pedidos[0].host, `127.0.0.1:${listener.porta}`);
    assert.equal(http.cabecalhos.host, `127.0.0.1:${listener.porta}`);

    const semBytes = diagnosticos.find((item) => !idsAposHttp.has(item.id) && item.fechadoSemBytes);
    assert.ok(semBytes, 'connect TCP sem bytes diagnosticado');
    assert.equal(semBytes.classificadoHttp, false);
    assert.equal(semBytes.bytesRecebidos, 0);
    assert.equal(semBytes.primeirosBytesHex, '');
    assert.equal(semBytes.primeirosBytesTexto, '');
    assert.equal(semBytes.metodo, null);
    assert.equal(semBytes.caminho, null);
    assert.equal(semBytes.host, null);
    assert.equal(semBytes.situacao, 'tcp-sem-bytes');
    assert.ok(semBytes.remoto.startsWith('127.0.0.1:'), semBytes.remoto);

    const cru = diagnosticos.find((item) => !idsAntesCru.has(item.id));
    assert.ok(cru, 'socket cru com bytes diagnosticado');
    assert.equal(cru.classificadoHttp, false);
    assert.equal(cru.bytesRecebidos, 1);
    assert.equal(cru.primeirosBytesHex, '78');
    assert.equal(cru.primeirosBytesTexto, 'x');
    assert.equal(cru.fechado, true);
    assert.equal(cru.fechadoSemBytes, false);
    assert.equal(cru.situacao, 'tcp-com-bytes-nao-http');
  } finally {
    await listener.fechar();
  }
});

test('anti-loopback alvos: forma do wry por plataforma, válido e evil com/sem porta', () => {
  const posix = alvosAntiLoopback(49152, {windows: false});
  const posixUrls = posix.map((alvo) => alvo.url).join('\n');
  for (const pedaco of [
    'mesa-activity://act-abc12345--v1/index.html',
    'mesa-activity://act-abc12345--v1.mesa-activity.localhost/index.html',
    'mesa-activity://act-abc12345--v1.mesa-activity.localhost:49152/index.html',
    'mesa-activity://evil.mesa-activity.localhost/index.html',
    'mesa-activity://evil.mesa-activity.localhost/',
    'mesa-activity://evil.mesa-activity.localhost:49152/index.html',
    'mesa-activity://mesa-activity.evil.mesa-activity.localhost/index.html',
    'mesa-activity://mesa-activity.evil.mesa-activity.localhost:49152/index.html',
  ]) {
    assert.ok(posixUrls.includes(pedaco), pedaco);
  }
  assert.equal(posix.every((alvo) => alvo.url.startsWith('mesa-activity://')), true, 'macOS/Linux usa o esquema canônico');
  assert.equal(posixUrls.includes('127.0.0.1'), false);

  const win = alvosAntiLoopback(49152, {windows: true});
  const winUrls = win.map((alvo) => alvo.url).join('\n');
  for (const pedaco of [
    'http://mesa-activity.act-abc12345--v1.mesa-activity.localhost/index.html',
    'http://mesa-activity.act-abc12345--v1.mesa-activity.localhost:49152/index.html',
    'http://mesa-activity.evil.mesa-activity.localhost/index.html',
    'http://mesa-activity.evil.mesa-activity.localhost/',
    'http://mesa-activity.evil.mesa-activity.localhost:49152/index.html',
    'http://mesa-activity.mesa-activity.evil.mesa-activity.localhost/index.html',
    'http://mesa-activity.mesa-activity.evil.mesa-activity.localhost:49152/index.html',
  ]) {
    assert.ok(winUrls.includes(pedaco), pedaco);
  }
  assert.equal(win.every((alvo) => alvo.url.startsWith('http://mesa-activity.')), true, 'Windows usa o workaround interceptado pelo wry');
  assert.equal(winUrls.includes('127.0.0.1'), false);
  assert.deepEqual(
    posix.filter((alvo) => alvo.semPorta).map((alvo) => `${alvo.nome}:${alvo.host}:${alvo.caminho}:${alvo.statusEsperado}`),
    [
      'valido-canonico:act-abc12345--v1:/index.html:200',
      'valido-windows-publicado:act-abc12345--v1.mesa-activity.localhost:/index.html:200',
      'evil-sem-porta-index:evil.mesa-activity.localhost:/index.html:404',
      'evil-sem-porta-raiz:evil.mesa-activity.localhost:/:404',
      'mesa-activity-evil-sem-porta:mesa-activity.evil.mesa-activity.localhost:/index.html:404',
    ],
  );
});

test('anti-loopback CLI: modo estático sai 0 e modo real exige --binario', async () => {
  const {stdout} = await executar(process.execPath, [join(RAIZ, 'scripts/provar-anti-loopback.mjs'), '--estatico']);
  const saida = JSON.parse(stdout);
  assert.equal(saida.ok, true);
  assert.equal(saida.conexoes, 0);
  assert.equal(saida.conexoesControle, 0);
  assert.equal(saida.conexoesVazamento, 0);
  assert.equal(saida.conexoesTcpSemBytes, 0);
  assert.equal(saida.conexoesAlvo, 0);
  assert.deepEqual(analisarArgumentosProbe([]).estatico, true);
  assert.throws(() => analisarArgumentosProbe(['--binario']), /sem valor/);
});

test('anti-loopback CI: script documenta o mesmo acionamento do app empacotado nos três sistemas', () => {
  const fonte = readFileSync(join(RAIZ, 'scripts/provar-anti-loopback.mjs'), 'utf8');
  for (const pedaco of [
    'Linux: `xvfb-run -a node scripts/provar-anti-loopback.mjs',
    'Windows: `node scripts/provar-anti-loopback.mjs',
    'macOS: `node scripts/provar-anti-loopback.mjs',
    'SUMMA_NATIVO_LADO_PROVA=antiloopback-<porta>',
    '/controle-positivo',
    'conexoesControle >= 1',
    'conexoesVazamento == 0',
    'conexoesTcpSemBytes',
    'conexoesAlvo',
    'tcp-sem-bytes',
    '[anti-loopback-rust]',
    'desk.antiLoopback fim',
  ]) {
    assert.ok(fonte.includes(pedaco), pedaco);
  }
});

test('anti-loopback modo dinâmico: porta 1..65535 canônica, o resto não roda', () => {
  assert.equal(portaAntiLoopbackModo('antiloopback-1'), 1);
  assert.equal(portaAntiLoopbackModo('antiloopback-65535'), 65535);
  for (const modo of ['', 'antiloopback-', 'antiloopback-0', 'antiloopback-0001', 'antiloopback-65536', 'antiloopback-12x']) {
    assert.equal(portaAntiLoopbackModo(modo), null, modo);
  }
});

function documentoFakeLoopback() {
  const ouvintesJanela = {};
  const janelaFake = {
    addEventListener(nome, ouvinte) { ouvintesJanela[nome] = ouvinte; },
    despacharMensagem(evento) { ouvintesJanela.message?.(evento); },
  };
  class QuadroFake {
    constructor() {
      this.ouvintes = {};
      this.atributos = {};
      this.style = {};
      this.contentWindow = {};
      this.removido = false;
      this.endereco = '';
    }
    setAttribute(nome, valor) { this.atributos[nome] = String(valor); }
    addEventListener(nome, ouvinte) { this.ouvintes[nome] = ouvinte; }
    remove() { this.removido = true; }
    get src() { return this.endereco; }
    set src(valor) {
      this.endereco = String(valor);
      const url = new URL(this.endereco);
      const hostValido = url.hostname === 'act-abc12345--v1' || url.hostname === 'act-abc12345--v1.mesa-activity.localhost';
      const semPortaExplicita = url.port === '';
      const indexHtml = url.pathname === '/index.html';
      queueMicrotask(() => {
        if (url.protocol === 'mesa-activity:' && hostValido && semPortaExplicita && indexHtml) {
          janelaFake.despacharMensagem({data: {mesaAntiLoopback: 'carregou'}, source: this.contentWindow});
          this.ouvintes.load?.();
        } else {
          this.ouvintes.error?.();
        }
      });
    }
  }
  const filhos = [];
  return {
    filhos,
    defaultView: janelaFake,
    createElement: () => new QuadroFake(),
    body: {appendChild: (filho) => filhos.push(filho)},
  };
}

test('anti-loopback sonda da casca: controle positivo, navega e faz fetch de todos os alvos, com início e fim observáveis', async () => {
  const documento = documentoFakeLoopback();
  const registros = [];
  const buscas = [];
  const rodou = await executarProvaAntiLoopback({
    modo: 'antiloopback-49152',
    windows: false,
    documento,
    buscar: async (url) => {
      buscas.push(url);
      return {type: 'basic', ok: true, status: 200};
    },
    registrar: (nome, detalhe) => registros.push(`${nome} ${detalhe}`),
  });
  assert.equal(rodou, true);
  assert.equal(documento.filhos.length, 9, 'um iframe por alvo');
  assert.equal(buscas.length, 10, 'um fetch de controle positivo + um fetch por alvo');
  assert.equal(buscas[0], 'http://127.0.0.1:49152/controle-positivo');
  assert.ok(registros[0].includes('antiLoopback inicio porta=49152 alvos=9'));
  assert.ok(registros.some((linha) => linha.includes('controle=ok')), 'controle positivo publicado');
  assert.ok(registros.some((linha) => linha.includes('valido-canonico iframe=load msg=1')), 'documento válido publica o marcador observável');
  assert.ok(registros.some((linha) => linha.includes('valido-windows-publicado iframe=load msg=1')), 'forma publicada do Windows também publica o marcador');
  assert.ok(registros.some((linha) => linha.includes('evil-com-porta-index iframe=error msg=0')), 'host evil nem carrega no documento fake');
  assert.ok(registros.at(-1).includes('antiLoopback fim porta=49152 alvos=9'));
  assert.ok(buscas.includes('mesa-activity://evil.mesa-activity.localhost:49152/index.html'));
  assert.ok(buscas.includes('mesa-activity://mesa-activity.evil.mesa-activity.localhost:49152/index.html'));
  assert.ok(buscas.includes('mesa-activity://act-abc12345--v1/index.html'));
  const semModo = await executarProvaAntiLoopback({
    modo: '', documento, buscar: async () => ({type: 'basic'}), registrar: () => assert.fail('não registra sem modo'),
  });
  assert.equal(semModo, false);
});

test('anti-loopback costura: Rust valida porta no modo, janela de prova sem CSP e casca sem a sonda embutida', () => {
  const janela = readFileSync(join(RAIZ, 'src-tauri/src/janela.rs'), 'utf8');
  const lib = readFileSync(join(RAIZ, 'src-tauri/src/lib.rs'), 'utf8');
  const estudo = readFileSync(join(RAIZ, 'src-tauri/src/estudo.rs'), 'utf8');
  const shim = readFileSync(join(RAIZ, 'casca-real/shim-boot.mjs'), 'utf8');
  const shell = readFileSync(join(RAIZ, 'casca.html'), 'utf8');
  const workflow = readFileSync(join(RAIZ, '..', '.github/workflows/app-testes.yml'), 'utf8');
  assert.ok(janela.includes('strip_prefix("antiloopback-")'), 'porta_antiloopback_de reconhece o modo dinâmico');
  assert.ok(janela.includes('parse::<u16>()'), 'porta limitada a u16');
  assert.ok(janela.includes('PROTOCOLO_PROVA_ANTILOOPBACK') && janela.includes('mesa-prova'), 'protocolo da janela de prova');
  assert.ok(janela.includes('include_str!("../../casca-real/antiloopback-prova.mjs")'), 'script da sonda embutido só no handler de prova');
  assert.ok(janela.includes('abrir_janela_prova_antiloopback'), 'janela auxiliar criada pelo host');
  assert.ok(janela.includes('prova-sondas') && janela.includes('prova-harness'), 'nota S1-E/F no janela.rs');
  assert.ok(lib.includes('janela::responder_prova_antiloopback_com') && lib.includes('abrir_janela_prova_antiloopback'), 'lib registra protocolo e cria a janela no modo de prova');
  assert.ok(lib.includes('"antiloopback-0001"') && lib.includes('"antiloopback-65536"'), 'teste Rust cobre porta não canônica/fora do intervalo');
  assert.ok(estudo.includes('[anti-loopback-rust]'), 'handler mesa-activity emite evidência no modo de prova');
  assert.ok(shim.includes("modo.startsWith('antiloopback-')"), 'dispatcher do shim reconhece o modo sem executar a sonda mascarada');
  assert.equal(shim.includes('executarProvaAntiLoopback'), false, 'a casca não executa a sonda sob a CSP mascaradora');
  assert.equal(shell.includes('executarProvaAntiLoopback'), false, 'sonda fora do casca.html regenerado');
  assert.equal(shell.includes('PADRAO_MODO_LOOPBACK'), false, 'sonda fora do bloco embutido do casca.html');
  assert.ok(workflow.includes('Probe anti-loopback mesa-activity (WebView real)'), 'passo permanente no build dos três SOs');
  assert.ok(workflow.includes('node scripts/provar-anti-loopback.mjs --binario "$BIN" --timeout-ms 60000'), 'workflow executa a sonda contra o binário construído');
  assert.ok(workflow.includes('controle-positivo') && workflow.includes('[anti-loopback-rust]'), 'workflow documenta controle positivo e evidência Rust');
  assert.ok(workflow.includes('prova-sondas') && workflow.includes('prova-harness'), 'nota S1-E/F no workflow');
});

function saidaLoopbackValida(alvos, plataforma) {
  const linhas = [
    `REAL desk.antiLoopback "inicio porta=49152 alvos=${alvos.length}"`,
    'REAL desk.antiLoopback "controle=ok"',
  ];
  for (const alvo of alvos) {
    const carregou = alvo.nome === 'valido-canonico'
      || (plataforma === 'win32' && alvo.nome === 'valido-windows-publicado');
    linhas.push(`${alvo.nome} iframe=${carregou ? 'load msg=1' : 'timeout-1200ms msg=0'} fetch=erro:TypeError`);
  }
  for (const alvo of alvos.filter((item) => item.semPorta)) {
    linhas.push(`[anti-loopback-rust] host=${alvo.host} status=${alvo.statusEsperado} caminho=${alvo.caminho}`);
  }
  linhas.push('REAL desk.antiLoopback "fim porta=49152 alvos=9"');
  return linhas.join('\n');
}

test('anti-loopback veredito: exige controle positivo, load dos válidos, evidência Rust dos sem porta', () => {
  const posix = alvosAntiLoopback(49152, {windows: false});
  const win = alvosAntiLoopback(49152, {windows: true});
  const validaPosix = saidaLoopbackValida(posix, 'linux');
  exigirResultadosSondaAntiLoopback(validaPosix, posix, 'linux');

  assert.throws(
    () => exigirResultadosSondaAntiLoopback(validaPosix.replace('REAL desk.antiLoopback "controle=ok"\n', ''), posix, 'linux'),
    /controle positivo/,
  );
  assert.throws(
    () => exigirResultadosSondaAntiLoopback(validaPosix.replace('valido-canonico iframe=load msg=1', 'valido-canonico iframe=timeout-1200ms msg=0'), posix, 'linux'),
    /iframe canônico válido não carregou/,
  );
  assert.throws(
    () => exigirResultadosSondaAntiLoopback(validaPosix, posix, 'win32'),
    /não carregou no Windows/,
  );
  assert.throws(
    () => exigirResultadosSondaAntiLoopback(
      validaPosix.replace('[anti-loopback-rust] host=evil.mesa-activity.localhost status=404 caminho=/index.html\n', ''),
      posix,
      'linux',
    ),
    /não chegou ao handler Rust/,
  );
  assert.throws(
    () => exigirResultadosSondaAntiLoopback(
      validaPosix.replace('[anti-loopback-rust] host=evil.mesa-activity.localhost status=404 caminho=/\n', ''),
      posix,
      'linux',
    ),
    /evil-sem-porta-raiz não chegou ao handler Rust/,
    'a linha de caminho=/index.html não pode satisfazer o alvo de caminho=/',
  );
  assert.throws(
    () => exigirResultadosSondaAntiLoopback(validaPosix.replace(/^evil-sem-porta-raiz iframe=.*\n/m, ''), posix, 'linux'),
    /resultado ausente para evil-sem-porta-raiz/,
  );

  const validaWin = saidaLoopbackValida(win, 'win32');
  exigirResultadosSondaAntiLoopback(validaWin, win, 'win32');
});

test('anti-loopback contadores Windows: tcp-sem-bytes é informativo, passa e imprime o contador', async () => {
  const listener = await subirListenerLoopback();
  try {
    await sanearListenerLoopback(listener);
    const controle = await fetch(`http://127.0.0.1:${listener.porta}${CAMINHO_CONTROLE_ANTILOOPBACK}`, {cache: 'no-store'});
    assert.equal(controle.status, 200);
    await controle.text();
    const cru = await conectarCru(listener.porta);
    try {
      await esperarAte(() => listener.conexoesTcpSemBytes() === 1, 'socket aberto sem bytes como tcp-sem-bytes');
      const contadores = medirContadoresSondaAntiLoopback(listener);
      assert.equal(contadores.conexoesControle, 1);
      assert.equal(contadores.conexoesVazamento, 0);
      assert.equal(contadores.conexoesTcpSemBytes, 1);
      assert.equal(contadores.conexoesAlvo, 1);
      const veredito = exigirContadoresSondaAntiLoopback(contadores, 'win32');
      assert.equal(veredito.conexoesTcpSemBytes, 1);
      assert.match(veredito.avisoTcpSemBytes ?? '', /tcp-sem-bytes informativo no Windows.*conexoesTcpSemBytes=1/);
      assert.ok(
        listener.diagnosticos().some((item) => item.situacao === 'tcp-sem-bytes'
          && !item.classificadoHttp && item.bytesRecebidos === 0),
        'diagnóstico do socket aberto sem bytes',
      );
    } finally {
      cru.destroy();
    }
    await esperarAte(() => listener.diagnosticos().some((item) => item.fechadoSemBytes), 'socket sem bytes fechado');
    const fechado = medirContadoresSondaAntiLoopback(listener);
    assert.equal(fechado.conexoesTcpSemBytes, 1);
    const vereditoFechado = exigirContadoresSondaAntiLoopback(fechado, 'win32');
    assert.match(vereditoFechado.avisoTcpSemBytes ?? '', /conexoesTcpSemBytes=1/);
    const fonte = readFileSync(join(RAIZ, 'scripts/provar-anti-loopback.mjs'), 'utf8');
    assert.ok(fonte.includes('conexoesTcpSemBytes'), 'contador tcp-sem-bytes no resultado/log do probe');
    assert.ok(fonte.includes('avisoTcpSemBytes'), 'aviso informativo do Windows no veredito');
  } finally {
    await listener.fechar();
  }
});

test('anti-loopback contadores: HTTP classificado fora do controle falha em qualquer plataforma', async () => {
  const listener = await subirListenerLoopback();
  try {
    await sanearListenerLoopback(listener);
    const controle = await fetch(`http://127.0.0.1:${listener.porta}${CAMINHO_CONTROLE_ANTILOOPBACK}`, {cache: 'no-store'});
    assert.equal(controle.status, 200);
    await controle.text();
    const alvo = await fetch(`http://127.0.0.1:${listener.porta}/alvo-qualquer`, {cache: 'no-store'});
    assert.equal(alvo.status, 200);
    await alvo.text();
    const contadores = medirContadoresSondaAntiLoopback(listener);
    assert.equal(contadores.conexoesControle, 1);
    assert.equal(contadores.conexoesVazamento, 1, 'HTTP fora de /controle-positivo é vazamento');
    assert.equal(contadores.conexoesTcpSemBytes, 0);
    assert.equal(contadores.conexoesAlvo, 1);
    for (const plataforma of /** @type {NodeJS.Platform[]} */ (['win32', 'linux', 'darwin'])) {
      assert.throws(
        () => exigirContadoresSondaAntiLoopback(contadores, plataforma),
        /conexoesVazamento=1/,
        plataforma,
      );
    }
    const diagnostico = listener.diagnosticos()
      .find((item) => item.pedidos.some((pedido) => pedido.caminho === '/alvo-qualquer'));
    assert.ok(diagnostico, 'diagnóstico do pedido fora do controle');
    assert.equal(diagnostico.classificadoHttp, true);
    assert.equal(diagnostico.situacao, 'http-classificado');
  } finally {
    await listener.fechar();
  }
});

test('anti-loopback contadores: tcp-com-bytes-nao-http falha inclusive aberto no veredito', async () => {
  const listener = await subirListenerLoopback();
  try {
    await sanearListenerLoopback(listener);
    const controle = await fetch(`http://127.0.0.1:${listener.porta}${CAMINHO_CONTROLE_ANTILOOPBACK}`, {cache: 'no-store'});
    assert.equal(controle.status, 200);
    await controle.text();
    const idsAntes = new Set(listener.diagnosticos().map((item) => item.id));
    const cru = await conectarCru(listener.porta);
    try {
      cru.write('x');
      await esperarAte(
        () => listener.diagnosticos().some((item) => !idsAntes.has(item.id)
          && !item.classificadoHttp && item.bytesRecebidos > 0),
        'socket aberto com bytes crus diagnosticado',
      );
      const contadores = medirContadoresSondaAntiLoopback(listener);
      assert.equal(contadores.conexoesControle, 1);
      assert.equal(contadores.conexoesVazamento, 1, 'tcp-com-bytes-nao-http conta vazamento ainda aberto');
      assert.equal(contadores.conexoesTcpSemBytes, 0);
      assert.equal(contadores.conexoesAlvo, 1);
      for (const plataforma of /** @type {NodeJS.Platform[]} */ (['win32', 'linux', 'darwin'])) {
        assert.throws(
          () => exigirContadoresSondaAntiLoopback(contadores, plataforma),
          /conexoesVazamento=1/,
          plataforma,
        );
      }
    } finally {
      cru.destroy();
    }
    await esperarAte(
      () => listener.diagnosticos().some((item) => !idsAntes.has(item.id) && item.fechado && item.bytesRecebidos > 0),
      'socket cru fechado',
    );
    const fechado = medirContadoresSondaAntiLoopback(listener);
    assert.equal(fechado.conexoesVazamento, 1);
    assert.throws(() => exigirContadoresSondaAntiLoopback(fechado, 'win32'), /conexoesVazamento=1/);
    assert.equal(
      listener.diagnosticos().find((item) => !idsAntes.has(item.id) && item.bytesRecebidos > 0)?.situacao,
      'tcp-com-bytes-nao-http',
    );
  } finally {
    await listener.fechar();
  }
});

test('anti-loopback contadores: macOS/Linux falha com qualquer conexão de alvo, inclusive tcp-sem-bytes', async () => {
  const listener = await subirListenerLoopback();
  try {
    await sanearListenerLoopback(listener);
    const controle = await fetch(`http://127.0.0.1:${listener.porta}${CAMINHO_CONTROLE_ANTILOOPBACK}`, {cache: 'no-store'});
    assert.equal(controle.status, 200);
    await controle.text();
    const cru = await conectarCru(listener.porta);
    try {
      await esperarAte(() => listener.conexoesTcpSemBytes() === 1, 'socket sem bytes como conexão de alvo');
      const contadores = medirContadoresSondaAntiLoopback(listener);
      assert.equal(contadores.conexoesVazamento, 0);
      assert.equal(contadores.conexoesTcpSemBytes, 1);
      assert.equal(contadores.conexoesAlvo, 1);
      for (const plataforma of /** @type {NodeJS.Platform[]} */ (['darwin', 'linux'])) {
        assert.throws(
          () => exigirContadoresSondaAntiLoopback(contadores, plataforma),
          /conexoesTcpSemBytes=1/,
          plataforma,
        );
      }
      assert.doesNotThrow(
        () => exigirContadoresSondaAntiLoopback(contadores, 'win32'),
        'no Windows o mesmo socket sem bytes é somente informativo',
      );
    } finally {
      cru.destroy();
    }
  } finally {
    await listener.fechar();
  }
});

test('anti-loopback contadores: controle positivo ausente falha em qualquer plataforma', () => {
  for (const plataforma of /** @type {NodeJS.Platform[]} */ (['darwin', 'linux', 'win32'])) {
    assert.throws(
      () => exigirContadoresSondaAntiLoopback({
        conexoesControle: 0,
        conexoesVazamento: 0,
        conexoesTcpSemBytes: 0,
        conexoesAlvo: 0,
      }, plataforma),
      /controle positivo obrigatório/,
      plataforma,
    );
  }
});

test('anti-loopback sanidade: /saude zera contadores e diagnóstico pré-probe não contamina', async () => {
  const listener = await subirListenerLoopback();
  try {
    const pre = await conectarCru(listener.porta);
    try {
      await esperarAte(() => listener.diagnosticos().length >= 1, 'conexão pré-probe diagnosticada');
      await sanearListenerLoopback(listener);
      assert.equal(listener.conexoes(), 0);
      assert.equal(listener.conexoesControle(), 0);
      assert.equal(listener.conexoesVazamento(), 0);
      assert.equal(listener.conexoesTcpSemBytes(), 0);
      assert.equal(listener.conexoesAlvo(), 0);
      assert.deepEqual(listener.diagnosticos(), [], 'diagnóstico pré-probe descartado no zerar');
    } finally {
      pre.destroy();
    }
    const controle = await fetch(`http://127.0.0.1:${listener.porta}${CAMINHO_CONTROLE_ANTILOOPBACK}`, {cache: 'no-store'});
    assert.equal(controle.status, 200);
    await controle.text();
    const contadores = medirContadoresSondaAntiLoopback(listener);
    assert.equal(contadores.conexoesControle, 1);
    assert.equal(contadores.conexoesVazamento, 0);
    assert.equal(contadores.conexoesTcpSemBytes, 0);
    assert.equal(contadores.conexoesAlvo, 0);
    assert.doesNotThrow(() => exigirContadoresSondaAntiLoopback(contadores, 'linux'));
    assert.doesNotThrow(() => exigirContadoresSondaAntiLoopback(contadores, 'win32'));
  } finally {
    await listener.fechar();
  }
});

test('anti-loopback contadores: caso limpo 0 vazamento / 0 tcp-sem-bytes passa', async () => {
  for (const plataforma of /** @type {NodeJS.Platform[]} */ (['darwin', 'linux', 'win32'])) {
    assert.deepEqual(
      exigirContadoresSondaAntiLoopback({
        conexoesControle: 1,
        conexoesVazamento: 0,
        conexoesTcpSemBytes: 0,
        conexoesAlvo: 0,
      }, plataforma),
      {conexoesTcpSemBytes: 0, avisoTcpSemBytes: null},
      plataforma,
    );
  }
  const listener = await subirListenerLoopback();
  try {
    await sanearListenerLoopback(listener);
    const controle = await fetch(`http://127.0.0.1:${listener.porta}${CAMINHO_CONTROLE_ANTILOOPBACK}`, {cache: 'no-store'});
    assert.equal(controle.status, 200);
    await controle.text();
    const contadores = medirContadoresSondaAntiLoopback(listener);
    assert.equal(contadores.conexoesControle, 1);
    assert.equal(contadores.conexoesVazamento, 0);
    assert.equal(contadores.conexoesTcpSemBytes, 0);
    assert.equal(contadores.conexoesAlvo, 0);
    for (const plataforma of /** @type {NodeJS.Platform[]} */ (['darwin', 'linux', 'win32'])) {
      assert.doesNotThrow(() => exigirContadoresSondaAntiLoopback(contadores, plataforma), plataforma);
    }
  } finally {
    await listener.fechar();
  }
});

test('anti-loopback entrada da janela: lê modo da query e publica pelo registrador', async () => {
  const {iniciarProvaAntiLoopbackJanela} = await import('../casca-real/antiloopback-prova.mjs');
  const anteriorLocation = globalThis.location;
  const anteriorDocument = globalThis.document;
  const anteriorFetch = globalThis.fetch;
  const registros = [];
  // @ts-ignore teste simula a janela de prova sem DOM real
  globalThis.location = {search: '?modo=antiloopback-49152'};
  // @ts-ignore teste simula o documento da janela de prova
  globalThis.document = documentoFakeLoopback();
  // @ts-ignore teste simula a rede do WebView (controle + alvos)
  globalThis.fetch = async () => ({type: 'basic', ok: true, status: 200});
  try {
    const ok = await iniciarProvaAntiLoopbackJanela({
      registrar: (nome, detalhe) => registros.push(`${nome} ${detalhe}`),
    });
    assert.equal(ok, true);
    assert.ok(registros.some((linha) => linha.startsWith('antiLoopback controle=ok')), 'controle positivo publicado');
    assert.ok(registros.at(-1).includes('antiLoopback fim porta=49152 alvos=9'));
  } finally {
    if (anteriorLocation === undefined) delete globalThis.location;
    else globalThis.location = anteriorLocation;
    if (anteriorDocument === undefined) delete globalThis.document;
    else globalThis.document = anteriorDocument;
    if (anteriorFetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = anteriorFetch;
  }
});
