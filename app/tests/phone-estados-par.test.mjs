// @ts-check
/* Foto do celular por estado (phone-estados-recaptura, phone-estados-sonda e
   phone-expired-sonda): os estados extras do renderer byte-fiel (`stateText` de
   cada estado, catálogo pt-BR), o validador do escopo #phone-pop e o hash do
   contrato de cada estado, incluindo `expired` pela ociosidade real de 600 s
   no par phonepar. Não abre o app: monta despejos sintéticos no formato do
   `despejarEstrutura`. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {
  CHAVE_PEDIDO_SEGUNDO_DESPEJO, CHAVE_SEGUNDO_DESPEJO, ESTADOS_PHONE,
  ESTADOS_PHONEPAR, ESTADOS_SONDA_PHONE, HOST_PHONE_LOOPBACK, HOST_PHONE_TESTNET,
  TEXTO_ESTADO_PHONE, TEXTO_LIGAR_DE_NOVO, TEXTO_PARAR,
  b64PedidoSegundoDespejo, estadoPhone, exigirUrlLoopback, hashEstadoPhone,
  hostDoSondaPhone, jpegSintetico, resolverEstadosPhonepar, resolverTemasPhonepar,
  urlDoPost, validarDespejoPhone, validarPhoneEstado,
} from '../scripts/par-telas/phone-apoio.mjs';
import {TELAS} from '../scripts/par-telas/index.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ptBR = JSON.parse(readFileSync(path.join(RAIZ_TAURI, 'src/locales/pt-BR.json'), 'utf8'));
const FONTE_RENDERER = readFileSync(path.join(RAIZ_TAURI, 'casca-real/src/phone/phone-photo.mjs'), 'utf8');
const CASCA_HTML = readFileSync(path.join(RAIZ_TAURI, 'casca.html'), 'utf8');

/** Linha no formato expandido do despejo (só o que o validador lê). */
function linha(caminho, tag, texto, attrs = {}) {
  return {caminho, tag, texto, attrs, rect: [0, 0, 10, 10], estilo: {}};
}

/** Despejo sintético do escopo #phone-pop para o estado pedido. */
function linhasDoEstado(id) {
  const definicao = estadoPhone(id);
  const pop = 'body>main:nth-of-type(1)>aside:nth-of-type(1)>section:nth-of-type(1)>div:nth-of-type(7)>div:nth-of-type(9)';
  const linhas = [
    linha(pop, 'div', '', {id: 'phone-pop', role: 'dialog'}),
    linha(`${pop}>p:nth-of-type(1)`, 'p', 'Aponte a câmera do celular para o código.'),
    linha(`${pop}>p:nth-of-type(3)`, 'p', definicao.texto, {id: 'phone-state', role: 'status'}),
  ];
  if (definicao.vivo) {
    linhas.push(
      linha(`${pop}>div:nth-of-type(1)`, 'div', '', {id: 'phone-qr'}),
      linha(`${pop}>p:nth-of-type(2)`, 'p', 'Ou digite no navegador do celular:', {id: 'phone-address-row'}),
      linha(`${pop}>p:nth-of-type(2)>code:nth-of-type(1)`, 'code', 'http://192.168.0.10:53211/TOKENsintetico', {id: 'phone-address'}),
      linha(`${pop}>div:nth-of-type(2)>button:nth-of-type(1)`, 'button', TEXTO_PARAR, {id: 'phone-stop'}),
    );
  } else {
    linhas.push(linha(`${pop}>div:nth-of-type(2)>button:nth-of-type(2)`, 'button', TEXTO_LIGAR_DE_NOVO, {id: 'phone-restart'}));
  }
  return linhas;
}

function textoDoEstado(linhas) {
  return String(linhas.find((l) => l.attrs?.id === 'phone-state')?.texto ?? '');
}

/** Despejo compacto (formato do `despejarEstrutura`) com #phone-pop, QR e URL efêmera. */
function despejoCompacto(textoEstado, token, extra = []) {
  return {
    locale: 'pt-BR',
    propriedades: ['color'],
    estilos: [['rgb(0, 0, 0)']],
    tags: ['div', 'p', 'div', 'svg', 'path', 'code', 'button'],
    linhas: [
      [-1, 0, 1, '', {}, [0, 0, 1191, 731], 0],
      [0, 0, 1, '', {id: 'phone-pop'}, [0, 0, 320, 200], 0],
      [1, 1, 3, textoEstado, {id: 'phone-state', role: 'status'}, [0, 20, 300, 20], 0],
      [1, 1, 2, 'Ou digite no navegador do celular:', {id: 'phone-address-row'}, [0, 120, 300, 20], 0],
      [1, 2, 1, '', {id: 'phone-qr'}, [0, 30, 100, 100], 0],
      [4, 3, 1, '', {'aria-hidden': 'true'}, [0, 0, 100, 100], 0],
      [5, 4, 1, '', {d: `M0 0h1v1h-1z-${token}`}, [0, 0, 10, 10], 0],
      [1, 5, 1, `http://127.0.0.1:55555/${token}`, {id: 'phone-address'}, [0, 140, 200, 20], 0],
      [1, 6, 1, TEXTO_PARAR, {id: 'phone-stop'}, [0, 170, 40, 20], 0],
      ...extra,
    ],
  };
}

/** Despejo compacto de estado desligado (expired/error): sem QR/endereço/Parar,
 *  com "Ligar de novo" (exceto quando `semReiniciar`). */
function despejoDesligadoCompacto(textoEstado, semReiniciar = false) {
  return {
    locale: 'pt-BR',
    propriedades: ['color'],
    estilos: [['rgb(0, 0, 0)']],
    tags: ['div', 'p', 'button'],
    linhas: [
      [-1, 0, 1, '', {}, [0, 0, 1191, 731], 0],
      [0, 0, 1, '', {id: 'phone-pop'}, [0, 0, 320, 200], 0],
      [1, 1, 3, textoEstado, {id: 'phone-state', role: 'status'}, [0, 20, 300, 40], 0],
      ...(semReiniciar ? [] : [[1, 2, 2, TEXTO_LIGAR_DE_NOVO, {id: 'phone-restart'}, [0, 170, 100, 20], 0]]),
    ],
  };
}

/** Despejo compacto do estado error: sem QR/endereço/Parar, com "Ligar de novo". */
function despejoErroCompacto(semReiniciar = false) {
  return despejoDesligadoCompacto(TEXTO_ESTADO_PHONE.error, semReiniciar);
}

test('estados: os seis do renderer têm texto igual ao catálogo pt-BR e ao stateText', () => {
  assert.deepEqual(ESTADOS_PHONE.map((e) => e.id), ['waiting', 'seen', 'received', 'stopped', 'expired', 'error']);
  assert.deepEqual(TEXTO_ESTADO_PHONE, {
    waiting: ptBR['phone.state.waiting'],
    seen: ptBR['phone.state.seen'],
    received: ptBR['phone.state.received.one'].replace('{count}', '1'),
    stopped: ptBR['phone.state.stopped'],
    expired: ptBR['phone.state.expired'],
    error: ptBR['phone.state.error'],
  });
  assert.equal(TEXTO_PARAR, 'Parar', 'o botão da 1.5.3; no redesenho, fechar o diálogo desliga');
  assert.equal(TEXTO_LIGAR_DE_NOVO, ptBR['phone.restart']);
  for (const chave of ['phone.state.received', 'phone.state.waiting', 'phone.state.seen',
    'phone.state.expired', 'phone.state.error', 'phone.state.stopped']) {
    assert.ok(FONTE_RENDERER.includes(chave), `renderer byte-fiel sem a chave ${chave} usada pelo validador`);
  }
  for (const chave of ['phone.close', 'phone.restart']) {
    assert.ok(CASCA_HTML.includes(`data-i18n="${chave}"`), `casca.html sem ${chave} usada pelo validador`);
  }
  for (const definicao of ESTADOS_PHONE) {
    assert.equal(typeof definicao.nome, 'string');
    assert.ok(definicao.nome.length > 0, `${definicao.id}: nome vazio`);
    assert.equal(definicao.vivo, ['waiting', 'seen', 'received'].includes(definicao.id), `${definicao.id}: vivo`);
    assert.equal(typeof definicao.fluxo?.state, 'string', `${definicao.id}: fluxo.state`);
    assert.equal(typeof definicao.fluxo?.count, 'number', `${definicao.id}: fluxo.count`);
    assert.equal(typeof definicao.fluxo?.seen, 'boolean', `${definicao.id}: fluxo.seen`);
    assert.ok(['ok', 'bloqueado'].includes(definicao.alcance?.fiel), `${definicao.id}: alcance.fiel`);
    assert.ok(['ok', 'bloqueado'].includes(definicao.alcance?.porte), `${definicao.id}: alcance.porte`);
    if (definicao.alcance.fiel === 'bloqueado') assert.ok(String(definicao.bloqueioFiel || '').length > 0, `${definicao.id}: bloqueioFiel vazio`);
    if (definicao.alcance.porte === 'bloqueado') assert.ok(String(definicao.bloqueioPorte || '').length > 0, `${definicao.id}: bloqueioPorte vazio`);
  }
});

test('alcance: os seis estados têm par nos dois lados no harness; PARIDADE segue [~] até captura/Duet', () => {
  const ambos = ESTADOS_PHONE.filter((e) => e.alcance.fiel === 'ok' && e.alcance.porte === 'ok').map((e) => e.id);
  assert.deepEqual(ambos.sort(), ['error', 'expired', 'received', 'seen', 'stopped', 'waiting']);
  assert.ok(ESTADOS_PHONE.every((e) => e.alcance.fiel === 'ok'), 'fiel alcança os seis estados');
  assert.equal(estadoPhone('expired').alcance.porte, 'ok');
  assert.equal(estadoPhone('expired').bloqueioPorte, undefined, 'expired sem bloqueioPorte: o par phonepar cobre a ociosidade');
  assert.equal(estadoPhone('expired').bloqueioFiel, undefined);
  for (const id of ['seen', 'received', 'error', 'expired']) {
    assert.equal(estadoPhone(id).bloqueioFiel, undefined, `${id}: sem bloqueioFiel`);
    assert.equal(estadoPhone(id).bloqueioPorte, undefined, `${id}: sem bloqueioPorte`);
    assert.equal(estadoPhone(id).tela, undefined, `${id} não pode ter tela sem par no phonepar`);
  }
  assert.equal(estadoPhone('stopped').tela, 'phone-stopped');
  assert.equal(estadoPhone('expired').tela, undefined, 'expired não pode ter tela sem par');
  assert.throws(() => estadoPhone('off'), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  });
});

test('validador: aceita os seis estados e recusa texto/elementos trocados nomeando recebido e esperado', () => {
  for (const definicao of ESTADOS_PHONE) {
    const linhas = linhasDoEstado(definicao.id);
    assert.doesNotThrow(() => validarPhoneEstado(definicao.id, linhas, {lado: 'fiel'}), `${definicao.id}: despejo válido recusado`);
    const trocadas = linhas.map((l) => (l.attrs?.id === 'phone-state' ? {...l, texto: 'texto de outro estado'} : l));
    assert.throws(() => validarPhoneEstado(definicao.id, trocadas, {lado: 'porte'}), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      assert.ok(erro.message.includes(definicao.texto), `${definicao.id}: erro sem o texto esperado`);
      return true;
    }, `${definicao.id}: texto trocado aceito`);
    const semEstado = linhas.filter((l) => l.attrs?.id !== 'phone-state');
    assert.throws(() => validarPhoneEstado(definicao.id, semEstado, {lado: 'fiel'}), /#phone-state/);
    assert.throws(() => validarPhoneEstado(definicao.id, [], {lado: 'fiel'}), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, `${definicao.id}: despejo vazio aceito`);
  }
  const vivo = linhasDoEstado('waiting');
  assert.throws(() => validarPhoneEstado('waiting', vivo.filter((l) => l.attrs?.id !== 'phone-qr'), {lado: 'fiel'}), /#phone-qr/);
  assert.throws(() => validarPhoneEstado('waiting', vivo.filter((l) => l.attrs?.id !== 'phone-address-row'), {lado: 'fiel'}), /#phone-address-row/);
  assert.throws(() => validarPhoneEstado('waiting', vivo.filter((l) => l.attrs?.id !== 'phone-stop'), {lado: 'fiel'}), /#phone-stop/);
  assert.throws(() => validarPhoneEstado('waiting', [...vivo, linha('x', 'button', TEXTO_LIGAR_DE_NOVO, {id: 'phone-restart'})], {lado: 'fiel'}), /#phone-restart/);
  const parado = linhasDoEstado('stopped');
  assert.throws(() => validarPhoneEstado('stopped', [...parado, linha('x', 'div', '', {id: 'phone-qr'})], {lado: 'fiel'}), /#phone-qr/);
  assert.throws(() => validarPhoneEstado('stopped', [...parado, linha('x', 'button', TEXTO_PARAR, {id: 'phone-stop'})], {lado: 'fiel'}), /#phone-stop/);
  assert.throws(() => validarPhoneEstado('stopped', parado.filter((l) => l.attrs?.id !== 'phone-restart'), {lado: 'fiel'}), /#phone-restart/);
  const semPop = parado.filter((l) => l.attrs?.id !== 'phone-pop');
  assert.throws(() => validarPhoneEstado('stopped', semPop, {lado: 'fiel'}), /#phone-pop/);
});

test('hash: sha256 estável por estado e distinto entre os seis estados', () => {
  const hashes = ESTADOS_PHONE.map((e) => hashEstadoPhone(e.id));
  for (const hash of hashes) assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(new Set(hashes).size, ESTADOS_PHONE.length, `hashes repetidos: ${hashes.join(', ')}`);
  assert.equal(hashEstadoPhone('stopped'), hashEstadoPhone('stopped'));
  assert.equal(hashEstadoPhone('received'), hashEstadoPhone('received'));
  /* Contratos cobertos pelo par phonepar (alcance ok nos dois lados). */
  assert.equal(hashEstadoPhone('seen'), 'ac2018dbfd8bea93405f3632d72a00c34280bab02b73d8fb00a160b689e06538');
  assert.equal(hashEstadoPhone('received'), '4d54ecf38692714a69460f7c38bb2e59a411f3b0feeb4a89c5d87cc487076637');
  assert.equal(hashEstadoPhone('error'), '3da1e5b0db3582507f47d3dc0f80762d5b4a5c668a15ab3f37e947eb5cfbca37');
  assert.equal(hashEstadoPhone('expired'), '71d2a61778aded1b3bcb9784118537f6aa0c0db07e09df7cdd868eebcb48f6e6');
  assert.throws(() => hashEstadoPhone('starting'), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  });
});

test('tela phone-stopped: estado travado caderno-vazio com o viewport medido e validador do par', () => {
  const tela = TELAS['phone-stopped'];
  assert.ok(tela, 'phone-stopped ausente do registro de telas');
  assert.equal(tela.estado, 'caderno-vazio');
  assert.deepEqual(tela.opcoesEstado?.bounds, {x: 20, y: 40, width: 1191, height: 763});
  assert.equal(tela.escopo?.descricao, '#phone-pop');
  assert.equal(typeof tela.fiel, 'function');
  assert.ok(Array.isArray(tela.porte?.ops) && tela.porte.ops.length > 0);
  for (let i = 0; i < tela.porte.ops.length; i++) {
    if (tela.porte.ops[i] !== 'wait') continue;
    const ms = Number(tela.porte.ops[i + 1]);
    assert.ok(Number.isFinite(ms) && ms > 0 && ms <= 2000, `phone-stopped: pausa ${tela.porte.ops[i + 1]} ms; esperado até 2000 ms`);
  }
  assert.doesNotThrow(() => tela.validar(linhasDoEstado('stopped'), {lado: 'porte'}));
  assert.throws(() => tela.validar(linhasDoEstado('waiting'), {lado: 'porte'}), /recebido/);
  const comB7 = [...linhasDoEstado('stopped'), linha('body>header', 'span', 'Plano · agora: Fazer o exercício 1.2 (f(3))', {})];
  assert.throws(() => tela.validar(linhasDoEstado('stopped'), {lado: 'fiel', todas: comB7}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    assert.match(erro.message, /agora|B\.7/);
    return true;
  }, 'phone-stopped: recusa Plano · agora no despejo completo');
});

test('sonda phonepar: hosts por estado, JPEG sintético, URLs só em loopback e pedido do segundo despejo', () => {
  assert.deepEqual([...ESTADOS_SONDA_PHONE], ['seen', 'received', 'error', 'expired']);
  assert.equal(HOST_PHONE_LOOPBACK, '127.0.0.1');
  assert.equal(HOST_PHONE_TESTNET, '192.0.2.1');
  assert.equal(hostDoSondaPhone('seen'), '127.0.0.1');
  assert.equal(hostDoSondaPhone('received'), '127.0.0.1');
  assert.equal(hostDoSondaPhone('error'), '192.0.2.1');
  assert.equal(hostDoSondaPhone('expired'), '127.0.0.1', 'expired usa o loopback do par (sem GET/POST; a ociosidade real expira o host)');
  assert.throws(() => hostDoSondaPhone('stopped'), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  });
  /* Mesmos 24 bytes do `jpeg_sintetico` do teste Rust (phone.rs:990-1001). */
  const jpeg = jpegSintetico();
  assert.equal(jpeg.length, 24);
  assert.deepEqual([...jpeg], [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x07, 0x4a, 0x46, 0x49, 0x46, 0x00,
    0xff, 0xda, 0x00, 0x06, 0x01, 0x02, 0x03, 0x04, 0x09, 0x09, 0x09, 0xff, 0xd9]);
  assert.equal(urlDoPost('http://127.0.0.1:54321/TOKEN_sintetico'), 'http://127.0.0.1:54321/TOKEN_sintetico/photo');
  for (const fora of ['http://192.168.0.10:53211/TOKEN', 'http://192.0.2.1:53211/TOKEN', 'https://127.0.0.1:1/TOKEN', '']) {
    assert.throws(() => exigirUrlLoopback(fora), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, `aceitou URL fora do loopback: ${fora}`);
    assert.throws(() => urlDoPost(fora), /recebido/);
  }
  assert.equal(CHAVE_PEDIDO_SEGUNDO_DESPEJO, 'sonda-phonepar-2-pedido');
  assert.equal(CHAVE_SEGUNDO_DESPEJO, 'sonda-phonepar-2');
  for (const id of ['seen', 'received', 'expired']) {
    const pedido = JSON.parse(Buffer.from(b64PedidoSegundoDespejo(id), 'base64').toString('utf8'));
    assert.deepEqual(pedido, {estado: id, texto: TEXTO_ESTADO_PHONE[id]});
  }
  assert.throws(() => b64PedidoSegundoDespejo('error'), /recebido/);
  assert.equal(resolverTemasPhonepar('ambos').join(','), 'claro,escuro');
  assert.equal(resolverTemasPhonepar('claro').join(','), 'claro');
  assert.throws(() => resolverTemasPhonepar('medio'), /recebido/);
});

test('sonda phonepar: validador do despejo compacto aceita seen/received/error/expired e recusa troca', () => {
  assert.deepEqual(estadoPhone('seen').fluxo, {state: 'waiting', count: 0, seen: true});
  assert.deepEqual(estadoPhone('received').fluxo, {state: 'received', count: 1, seen: false});
  assert.deepEqual(estadoPhone('error').fluxo, {state: 'error', count: 0, seen: false});
  assert.deepEqual(estadoPhone('expired').fluxo, {state: 'expired', count: 0, seen: false});
  const seen = despejoCompacto(TEXTO_ESTADO_PHONE.seen, 'TOKENseen');
  const received = despejoCompacto(TEXTO_ESTADO_PHONE.received, 'TOKENrec');
  assert.doesNotThrow(() => validarDespejoPhone('seen', seen, {lado: 'fiel'}));
  assert.doesNotThrow(() => validarDespejoPhone('received', received, {lado: 'porte'}));
  assert.doesNotThrow(() => validarDespejoPhone('error', despejoErroCompacto(), {lado: 'fiel'}));
  const expirado = despejoDesligadoCompacto(TEXTO_ESTADO_PHONE.expired);
  assert.doesNotThrow(() => validarDespejoPhone('expired', expirado, {lado: 'fiel'}));
  assert.doesNotThrow(() => validarDespejoPhone('expired', despejoDesligadoCompacto(TEXTO_ESTADO_PHONE.expired), {lado: 'porte'}));
  assert.throws(() => validarDespejoPhone('expired', despejoDesligadoCompacto(TEXTO_ESTADO_PHONE.error), {lado: 'porte'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    assert.ok(erro.message.includes(TEXTO_ESTADO_PHONE.expired));
    return true;
  });
  assert.throws(() => validarDespejoPhone('expired', despejoDesligadoCompacto(TEXTO_ESTADO_PHONE.expired, true), {lado: 'fiel'}), /#phone-restart/);
  assert.throws(() => validarDespejoPhone('expired', despejoCompacto(TEXTO_ESTADO_PHONE.expired, 'TOKENexp'), {lado: 'fiel'}), /#phone-qr/);
  const trocado = despejoCompacto(TEXTO_ESTADO_PHONE.waiting, 'TOKENseen');
  assert.throws(() => validarDespejoPhone('seen', trocado, {lado: 'fiel'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    assert.ok(erro.message.includes(TEXTO_ESTADO_PHONE.seen));
    return true;
  });
  assert.throws(() => validarDespejoPhone('error', despejoErroCompacto(true), {lado: 'porte'}), /#phone-restart/);
  const fora = despejoCompacto(TEXTO_ESTADO_PHONE.seen, 'TOKENseen', [[0, 2, 2, 'fora', {id: 'fora-do-pop'}, [0, 0, 10, 10], 0]]);
  assert.doesNotThrow(() => validarDespejoPhone('seen', fora, {lado: 'fiel'}));
  assert.throws(() => validarDespejoPhone('seen', {locale: 'pt-BR', propriedades: [], estilos: [], tags: [], linhas: []}, {lado: 'fiel'}), /#phone-pop/);
});

test('filtro phonepar: resolverEstadosPhonepar devolve os seis por padrão, filtra CSV em ordem fixa e recusa desconhecido', () => {
  const seis = ['popover', 'pagina', 'seen', 'received', 'error', 'expired'];
  assert.deepEqual([...ESTADOS_PHONEPAR], seis);
  assert.deepEqual(resolverEstadosPhonepar(), seis);
  assert.deepEqual(resolverEstadosPhonepar(''), seis);
  assert.deepEqual(resolverEstadosPhonepar('   '), seis);
  assert.deepEqual(resolverEstadosPhonepar(null), seis);
  assert.deepEqual(resolverEstadosPhonepar('popover,pagina,seen,received,error'), ['popover', 'pagina', 'seen', 'received', 'error']);
  assert.deepEqual(resolverEstadosPhonepar('expired'), ['expired']);
  assert.deepEqual(resolverEstadosPhonepar(' received , popover , received '), ['popover', 'received'], 'duplicatas removidas e ordem fixa mantida');
  assert.deepEqual(resolverEstadosPhonepar('expired,popover,seen,popover'), ['popover', 'seen', 'expired']);
  const copia = resolverEstadosPhonepar();
  copia.push('x');
  assert.deepEqual(resolverEstadosPhonepar(), seis, 'lista devolvida não altera o conjunto fixo');
  for (const invalido of ['waiting', 'stopped', 'popover,waiting', 'popover,', ',seen', 'popover;pagina']) {
    assert.throws(() => resolverEstadosPhonepar(invalido), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, `aceitou filtro inválido: ${JSON.stringify(invalido)}`);
  }
  assert.throws(() => resolverEstadosPhonepar('waiting'), /waiting/);
  assert.throws(() => resolverEstadosPhonepar('popover,off'), /off/);
});

test('comparador phonepar: seis estados×dois temas, máscara URL/QR e recorte #phone-pop', async () => {
  const {ESTADOS_PHONEPAR, TEMAS_PHONEPAR, apagarUrlQr, apagarUrlELimparQr, prepararEscopoPhonepar, compararParPhonepar} =
    await import('../scripts/comparar-phonepar.mjs');
  assert.deepEqual([...ESTADOS_PHONEPAR], ['popover', 'pagina', 'seen', 'received', 'error', 'expired']);
  assert.deepEqual([...TEMAS_PHONEPAR], ['claro', 'escuro']);
  assert.equal(apagarUrlQr('url=http://127.0.0.1:51234/TOKENabc fim'), 'url=<URL-QR> fim');
  const limpas = apagarUrlELimparQr([{caminho: 'body>code:nth-of-type(1)', tag: 'code', texto: 'http://127.0.0.1:1/T',
    attrs: {id: 'phone-address', title: 'http://127.0.0.1:1/T'}, rect: [0, 0, 10, 10], estilo: {}}]);
  assert.equal(limpas[0].texto, '<URL-QR>');
  assert.equal(limpas[0].attrs.title, '<URL-QR>');
  const seenFiel = despejoCompacto(TEXTO_ESTADO_PHONE.seen, 'TOKfiel');
  const seenPorte = despejoCompacto(TEXTO_ESTADO_PHONE.seen, 'TOKporte');
  assert.deepEqual(compararParPhonepar(seenFiel, seenPorte, 'seen'), {falhas: [], avisos: []});
  const recFiel = despejoCompacto(TEXTO_ESTADO_PHONE.received, 'TOKfiel');
  const recPorte = despejoCompacto(TEXTO_ESTADO_PHONE.received, 'TOKporte');
  assert.deepEqual(compararParPhonepar(recFiel, recPorte, 'received'), {falhas: [], avisos: []});
  const errado = despejoCompacto(TEXTO_ESTADO_PHONE.waiting, 'TOKporte');
  assert.ok(compararParPhonepar(recFiel, errado, 'received').falhas.some((f) => f.startsWith('TEXTO ')));
  assert.deepEqual(compararParPhonepar(despejoErroCompacto(), despejoErroCompacto(), 'error'), {falhas: [], avisos: []});
  assert.ok(compararParPhonepar(despejoErroCompacto(), despejoErroCompacto(true), 'error').falhas.some((f) => f.startsWith('FALTA-NO-PORTE ')));
  const expiradoFiel = despejoDesligadoCompacto(TEXTO_ESTADO_PHONE.expired);
  const expiradoPorte = despejoDesligadoCompacto(TEXTO_ESTADO_PHONE.expired);
  assert.deepEqual(compararParPhonepar(expiradoFiel, expiradoPorte, 'expired'), {falhas: [], avisos: []});
  assert.ok(compararParPhonepar(expiradoFiel, despejoDesligadoCompacto(TEXTO_ESTADO_PHONE.expired, true), 'expired').falhas.some((f) => f.startsWith('FALTA-NO-PORTE ')));
  assert.ok(compararParPhonepar(expiradoFiel, despejoDesligadoCompacto(TEXTO_ESTADO_PHONE.error), 'expired').falhas.some((f) => f.startsWith('TEXTO ')));
  const fora = [[0, 2, 2, 'fora do popover', {id: 'fora-do-pop'}, [0, 0, 10, 10], 0]];
  const comFora = despejoCompacto(TEXTO_ESTADO_PHONE.seen, 'TOKfiel', fora);
  assert.equal(prepararEscopoPhonepar(comFora, 'seen').some((l) => l.texto === 'fora do popover'), false);
  assert.equal(prepararEscopoPhonepar(comFora, 'pagina').some((l) => l.texto === 'fora do popover'), true);
  const semQr = despejoCompacto(TEXTO_ESTADO_PHONE.seen, 'TOKfiel');
  assert.equal(prepararEscopoPhonepar(semQr, 'seen').some((l) => l.tag === 'path'), false, 'descendentes do svg do QR saem do escopo');
});

test('harness phonepar: ambiente loopback/TEST-NET, win.show pelo inspector e pedido do segundo despejo', async () => {
  const fiel = await import('../scripts/capturar-153-phonepar.mjs');
  const porte = await import('../scripts/provar-tauri-phonepar.mjs');
  assert.deepEqual(fiel.opcoesAmbientePhoneparFiel('popover'), {});
  assert.deepEqual(fiel.opcoesAmbientePhoneparFiel('pagina'), {DESK_TEST: '1', LEARNING_DESK_PHONE_HOST: '127.0.0.1'});
  assert.deepEqual(fiel.opcoesAmbientePhoneparFiel('seen'), {DESK_TEST: '1', LEARNING_DESK_PHONE_HOST: '127.0.0.1'});
  assert.deepEqual(fiel.opcoesAmbientePhoneparFiel('received'), {DESK_TEST: '1', LEARNING_DESK_PHONE_HOST: '127.0.0.1'});
  assert.deepEqual(fiel.opcoesAmbientePhoneparFiel('error'), {DESK_TEST: '1', LEARNING_DESK_PHONE_HOST: '192.0.2.1'});
  assert.deepEqual(fiel.opcoesAmbientePhoneparFiel('expired'), {DESK_TEST: '1', LEARNING_DESK_PHONE_HOST: '127.0.0.1'});
  const {LIMITE_OCIOSIDADE_MS} = await import('../scripts/par-telas/phone-apoio.mjs');
  assert.ok(Number.isFinite(LIMITE_OCIOSIDADE_MS) && LIMITE_OCIOSIDADE_MS >= 600000, 'teto da espera de ociosidade cobre os 600 s do host');
  const expr = fiel.expressaoMostrarJanela();
  assert.ok(expr.includes('BrowserWindow.getAllWindows()'), 'win.show usa BrowserWindow.getAllWindows()');
  assert.ok(expr.includes('.show()'), 'win.show chama show()');
  assert.ok(expr.includes('isVisible()'), 'win.show confere isVisible()');
  assert.equal(porte.hostDaFasePorte('popover', '192.168.1.9'), '192.168.1.9');
  assert.equal(porte.hostDaFasePorte('pagina', '192.168.1.9'), '127.0.0.1');
  assert.equal(porte.hostDaFasePorte('seen', '192.168.1.9'), '127.0.0.1');
  assert.equal(porte.hostDaFasePorte('received', '192.168.1.9'), '127.0.0.1');
  assert.equal(porte.hostDaFasePorte('error', '192.168.1.9'), '192.0.2.1');
  assert.equal(porte.hostDaFasePorte('expired', '192.168.1.9'), '127.0.0.1');
  const fonteFiel = readFileSync(path.join(RAIZ_TAURI, 'scripts/capturar-153-phonepar.mjs'), 'utf8');
  const fontePorte = readFileSync(path.join(RAIZ_TAURI, 'scripts/provar-tauri-phonepar.mjs'), 'utf8');
  assert.ok(fonteFiel.includes('--inspect='), 'fiel abre o inspector do main');
  assert.ok(fonteFiel.includes('mostrarJanelaFiel('), 'fiel mostra a janela oculta do DESK_TEST pelo inspector');
  assert.ok(fonteFiel.includes('validarDespejoPhone('), 'fiel valida o despejo de cada estado');
  assert.ok(fonteFiel.includes('jpegSintetico('), 'fiel manda o JPEG sintético no POST');
  assert.ok(fonteFiel.includes('urlDoPost('), 'fiel usa a URL da foto em loopback');
  assert.ok(fonteFiel.includes('fiel-${tema}-${fase}'), 'fiel despeja o segundo despejo no arquivo por estado');
  const iGet = fonteFiel.indexOf('const respGet');
  const iPost = fonteFiel.indexOf("method: 'POST'");
  assert.ok(iGet > 0 && iPost > iGet, 'GET loopback antes do POST no estado received');
  assert.ok(fontePorte.includes('hostDaFasePorte(fase, lan)'), 'porte escolhe o host por fase (loopback/TEST-NET)');
  assert.ok(fontePorte.includes('b64PedidoSegundoDespejo('), 'porte pede o segundo despejo pelo kept do harness');
  assert.ok(fontePorte.includes('CHAVE_SEGUNDO_DESPEJO'), 'porte lê o despejo da chave sonda-phonepar-2');
  assert.ok(fontePorte.includes('validarDespejoPhone('), 'porte valida o despejo de cada estado');
  assert.ok(fontePorte.includes('gravado2 b64='), 'porte espera o log do segundo despejo');
  const iExpFiel = fonteFiel.indexOf("if (fase === 'expired')");
  const iSeenFiel = fonteFiel.indexOf("if (fase === 'seen')");
  assert.ok(iExpFiel > 0 && iSeenFiel > iExpFiel, 'fiel trata expired antes de seen/received');
  const trechoExpFiel = fonteFiel.slice(iExpFiel, iSeenFiel);
  assert.equal(/fetch\(/.test(trechoExpFiel), false, 'fiel não faz GET/POST no expired (pedido válido reinicia a ociosidade)');
  assert.ok(trechoExpFiel.includes('LIMITE_OCIOSIDADE_MS'), 'fiel espera a ociosidade real pelo teto declarado');
  assert.ok(trechoExpFiel.includes('expired pintado (ociosidade 600 s)'), 'fiel espera o texto e o estado expired pintados');
  assert.ok(fontePorte.includes("fase === 'seen' || fase === 'received' || fase === 'expired'"), 'porte inclui expired no caminho do segundo despejo');
  const iExpPorte = fontePorte.indexOf("fase === 'seen' || fase === 'received' || fase === 'expired'");
  const iFimPorte = fontePorte.indexOf('gravado2 b64=', iExpPorte);
  const trechoExpPorte = fontePorte.slice(iExpPorte, iFimPorte);
  assert.ok(trechoExpPorte.includes("fase !== 'expired'"), 'porte só faz GET/POST fora do expired');
  assert.ok(trechoExpPorte.includes('b64PedidoSegundoDespejo(fase)'), 'porte pede o segundo despejo do expired pelo kept');
  assert.ok(fontePorte.slice(iFimPorte, iFimPorte + 200).includes('LIMITE_OCIOSIDADE_MS'), 'porte espera o segundo despejo do expired pelo teto de ociosidade');
});
