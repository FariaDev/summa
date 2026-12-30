// @ts-check
/* B.11 Ambitus (D27/D28): produtor → evento → ramo, com fakes nomeados.
   O produtor é o Ambitus fake falando com o manipulador de rotas do shim
   (a fronteira de transporte injetada); os ramos são o Conferir (página
   pelo long-poll) e a tinta (interruptor conferido + /ler-tinta). Nada
   toca disco, rede ou matéria real: arquivo, catálogo, leitura e
   miniatura são fakes com nome. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync, inflateSync} from 'node:zlib';

import {criarPonteAmbitus, selecionarModeloTintaAmbitus} from '../casca-real/ambitus-shim.mjs';
import {achatarPngSobreBrancoAmb} from '../casca-real/ambitus-png.mjs';
import {
  criarMetodosConferir, ERRO_AMBITUS_SEM_PAGINA_CONFERIR, ERRO_AMBITUS_SEM_RESPOSTA_CONFERIR,
} from '../casca-real/conferir-shim.mjs';

/** @param {number} ms @returns {Promise<void>} */
const dormir = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/** PNG 1×1 RGB sintético (o mesmo em toda a prova). */
const PNG_1X1_RGB_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
const PNG_1X1_BYTES = new Uint8Array(Buffer.from(PNG_1X1_RGB_B64, 'base64'));
const CAMINHO_FAKE = '/tmp/caderno-sintetico.xopp';
const TOKEN_FAKE = 'token-sintetico-da-ponte';
const PORTA_FAKE = 43210;
const CATALOGO_FAKE = [
  {provider: 'pago', id: 'visao', name: 'Visão Paga', input: ['text', 'image'], cost: {input: 1, output: 2}, variants: ['high']},
  {provider: 'zen', id: 'gratis-visao', name: 'Grátis com Visão', input: ['text', 'image'], cost: {input: 0, output: 0}, variants: []},
  {provider: 'pago', id: 'so-texto', name: 'Só Texto', input: ['text'], cost: {input: 1, output: 1}, variants: []},
];

/** O mundo fake da ponte: estado da tinta, catálogo, arquivos e emissões. @param {Record<string, unknown>} [opcoes] */
function criarMundoAmbitusFake(opcoes = {}) {
  const mundo = {
    inkReading: opcoes.inkReading === true,
    catalogo: opcoes.catalogo || CATALOGO_FAKE,
    selecao: opcoes.selecao !== undefined ? opcoes.selecao : {model: 'pago/visao', effort: 'high'},
    arquivos: new Set(opcoes.arquivos || [CAMINHO_FAKE]),
    gravacoes: /** @type {boolean[]} */ ([]),
    autorizados: /** @type {string[]} */ ([]),
    paginas: /** @type {Record<string, unknown>[]} */ ([]),
    thumbs: /** @type {Record<string, unknown>[]} */ ([]),
    leituras: /** @type {Array<{pngBase64: string, selecao: unknown}>} */ ([]),
    links: /** @type {boolean[]} */ ([]),
    logs: /** @type {string[]} */ ([]),
    catalogoLido: {vezes: 0},
    textoLido: opcoes.textoLido !== undefined ? opcoes.textoLido : 'texto manuscrito sintético',
    lerTextoTinta: opcoes.lerTextoTinta || null,
    renderizarThumb: opcoes.renderizarThumb !== undefined ? opcoes.renderizarThumb : null,
    requestTimeoutMs: opcoes.requestTimeoutMs,
    temposBroker: opcoes.temposBroker || {holdMs: 2000, answerMs: 1000, graceMs: 60, waitPollMs: 400},
  };
  const ponte = criarPonteAmbitus({
    log: (linha) => { mundo.logs.push(linha); },
    lerInkReading: () => mundo.inkReading,
    gravarInkReading: async (ligado) => { mundo.gravacoes.push(ligado); mundo.inkReading = ligado; },
    lerCatalogo: async () => { mundo.catalogoLido.vezes += 1; return mundo.catalogo; },
    selecaoTinta: async () => mundo.selecao,
    lerTextoTinta: async (pngBase64, {selection}) => {
      mundo.leituras.push({pngBase64, selecao: selection});
      if (mundo.lerTextoTinta) return mundo.lerTextoTinta(pngBase64, {selection});
      return {text: mundo.textoLido, reason: null};
    },
    ehArquivo: async (caminho) => mundo.arquivos.has(caminho),
    autorizarXopp: async (caminho) => { mundo.autorizados.push(caminho); },
    janelaPresente: () => true,
    emitirPagina: (pagina) => { mundo.paginas.push(pagina); },
    emitirThumb: (thumb) => { mundo.thumbs.push(thumb); },
    renderizarThumb: mundo.renderizarThumb,
    identidade: {token: TOKEN_FAKE, porta: PORTA_FAKE},
    temposBroker: mundo.temposBroker,
    requestTimeoutMs: mundo.requestTimeoutMs,
    aoMudarLink: (conectado) => { mundo.links.push(conectado); },
  });
  return {mundo, ponte};
}

/** O Ambitus fake: fala as quatro rotas como o cliente externo fiel falaria. @param {ReturnType<typeof criarPonteAmbitus>} ponte @param {Record<string, string>} [cabecalhosExtra] */
function criarProdutorAmbitusFake(ponte, cabecalhosExtra = {}) {
  const base = {host: `127.0.0.1:${PORTA_FAKE}`, token: TOKEN_FAKE, ...cabecalhosExtra};
  /** @param {Record<string, unknown>} objeto @returns {Uint8Array} */
  const jsonBytes = (objeto) => new TextEncoder().encode(JSON.stringify(objeto));
  return {
    /** Long-poll aberto: resolve quando o poll termina (200 com pedido, 409 se outro poll o substitui, 204 no fim). */
    pedirPaginaAtual: () => ponte.manipular({metodo: 'GET', caminho: '/pedido-pagina', contentType: '', corpo: new Uint8Array(0), ...base}),
    /** @param {string} pedido @param {Record<string, unknown>} corpo */
    responderPaginaAtual: (pedido, corpo) => ponte.manipular({
      metodo: 'POST', caminho: '/pagina-atual', contentType: 'application/json',
      corpo: jsonBytes({pedido, ...corpo}), ...base,
    }),
    /** @param {Record<string, unknown>} corpo */
    mandarPagina: (corpo) => ponte.manipular({
      metodo: 'POST', caminho: '/mandar-pagina', contentType: 'application/json',
      corpo: jsonBytes(corpo), ...base,
    }),
    /** @param {Uint8Array} pngBytes @param {Record<string, string>} [extra] */
    lerTinta: (pngBytes, extra = {}) => ponte.manipular({
      metodo: 'POST', caminho: '/ler-tinta', contentType: 'image/png',
      corpo: pngBytes, ...base, ...extra,
    }),
  };
}

/** Os métodos do Conferir sobre a ponte fake; o invoke de janela fica só de testemunha. @param {ReturnType<typeof criarPonteAmbitus>} ponte @param {{escolha?: unknown}} [opcoes] */
function criarConferirSobrePonteFake(ponte, opcoes = {}) {
  const chamadasInvoke = /** @type {string[]} */ ([]);
  const registros = /** @type {Array<Array<unknown>>} */ ([]);
  const metodos = criarMetodosConferir({
    invoke: async (comando) => {
      chamadasInvoke.push(comando);
      if (String(comando).includes('listar')) {
        return {permission: true, windows: [{id: '7', app: 'Xournal++', title: 'Caderno', bounds: {}}]};
      }
      if (String(comando).includes('janela')) return 'data:image/png;base64,AAAA';
      throw Error(`comando inesperado no fake: ${String(comando)}`);
    },
    registrarReal: (metodo, detalhe) => { registros.push([metodo, detalhe]); },
    lerEscolha: () => (opcoes.escolha !== undefined ? opcoes.escolha : null),
    gravarEscolha: async () => {},
    lerGlobalSalvo: () => false,
    gravarGlobal: async () => {},
    capturaDisponivel: () => true,
    ambitusLigado: () => ponte.linked(),
    ambitusPedido: () => ponte.requestPage(),
  });
  return {metodos, chamadasInvoke, registros};
}

test('modelo da tinta: sem modelo, sem visão e grátis recusam; pago com visão (e esforço válido) passa', () => {
  assert.deepEqual(selecionarModeloTintaAmbitus({}, CATALOGO_FAKE), {model: null, effort: null, reason: 'no-model'});
  assert.deepEqual(selecionarModeloTintaAmbitus({model: 'sem-barra'}, CATALOGO_FAKE), {model: null, effort: null, reason: 'no-model'});
  assert.deepEqual(selecionarModeloTintaAmbitus({model: 'pago/fora-do-catalogo'}, CATALOGO_FAKE), {model: null, effort: null, reason: 'no-model'});
  assert.deepEqual(selecionarModeloTintaAmbitus({model: 'pago/so-texto'}, CATALOGO_FAKE), {model: null, effort: null, reason: 'no-vision'});
  assert.deepEqual(selecionarModeloTintaAmbitus({model: 'zen/gratis-visao'}, CATALOGO_FAKE), {model: null, effort: null, reason: 'free'});
  assert.deepEqual(
    selecionarModeloTintaAmbitus({model: 'pago/visao', effort: 'high'}, CATALOGO_FAKE),
    {model: 'pago/visao', effort: 'high', reason: null},
  );
  assert.deepEqual(
    selecionarModeloTintaAmbitus({model: 'pago/visao', effort: 'turbo'}, CATALOGO_FAKE),
    {model: 'pago/visao', effort: null, reason: null},
  );
});

test('Conferir pelo Ambitus: poll do produtor → resposta → página Ambitus, sem tocar a captura de janela', async () => {
  const {mundo, ponte} = criarMundoAmbitusFake();
  const produtor = criarProdutorAmbitusFake(ponte);
  const {metodos, chamadasInvoke, registros} = criarConferirSobrePonteFake(ponte);
  const poll = produtor.pedirPaginaAtual();
  await dormir(10);
  const conferir = metodos.captureReady();
  const respostaPoll = await poll;
  assert.equal(respostaPoll.status, 200);
  const pedido = String(respostaPoll.corpoJson?.pedido || '');
  assert.match(pedido, /^[0-9a-f]{24}$/);
  const recorte = {x: 10, y: 20, largura: 100, altura: 50};
  const resposta = await produtor.responderPaginaAtual(pedido, {
    caminho: CAMINHO_FAKE, pagina: 3, nome: 'Caderno Sintético', png: PNG_1X1_RGB_B64, recorte,
  });
  assert.deepEqual(resposta, {status: 200, corpoJson: {ok: true}});
  const pagina = await conferir;
  assert.deepEqual(pagina, {
    title: 'Caderno Sintético · p. 3',
    dataUrl: `data:image/png;base64,${PNG_1X1_RGB_B64}`,
    app: 'Ambitus',
    ambitus: {caminho: CAMINHO_FAKE, pagina: 3, nome: 'Caderno Sintético', recorte},
  });
  assert.deepEqual(chamadasInvoke, []);
  assert.deepEqual(mundo.links, [true]);
  assert.deepEqual(mundo.autorizados, [CAMINHO_FAKE]);
  assert.ok(mundo.logs.some((linha) => linha.includes('ambitus: conectado')));
  assert.ok(registros.some(([metodo, detalhe]) => metodo === 'captureReady' && String(detalhe).includes('Ambitus')));
  ponte.close();
});

test('Conferir pelo Ambitus: sem página e sem resposta viram os textos fiéis', async () => {
  {
    const {ponte} = criarMundoAmbitusFake();
    const produtor = criarProdutorAmbitusFake(ponte);
    const {metodos} = criarConferirSobrePonteFake(ponte);
    const poll = produtor.pedirPaginaAtual();
    await dormir(10);
    const conferir = metodos.captureReady();
    const pedido = String((await poll).corpoJson?.pedido || '');
    await produtor.responderPaginaAtual(pedido, {erro: 'sem-pagina'});
    await assert.rejects(conferir, (erro) => erro instanceof Error && erro.message === ERRO_AMBITUS_SEM_PAGINA_CONFERIR);
    ponte.close();
  }
  {
    const {ponte} = criarMundoAmbitusFake({temposBroker: {holdMs: 2000, answerMs: 80, graceMs: 60, waitPollMs: 400}});
    const produtor = criarProdutorAmbitusFake(ponte);
    const {metodos} = criarConferirSobrePonteFake(ponte);
    void produtor.pedirPaginaAtual();
    await dormir(10);
    await assert.rejects(
      metodos.captureReady(),
      (erro) => erro instanceof Error && erro.message === ERRO_AMBITUS_SEM_RESPOSTA_CONFERIR,
    );
    ponte.close();
  }
});

test('Conferir com escolha salva ignora o Ambitus e captura a janela como antes', async () => {
  const {ponte} = criarMundoAmbitusFake();
  const produtor = criarProdutorAmbitusFake(ponte);
  void produtor.pedirPaginaAtual();
  await dormir(10);
  const {metodos, chamadasInvoke} = criarConferirSobrePonteFake(ponte, {escolha: {app: 'Xournal++'}});
  const pagina = await metodos.captureReady();
  assert.equal(pagina.app, 'Xournal++');
  assert.ok(chamadasInvoke.includes('casca_capturar_listar'));
  ponte.close();
});

test('mandar-pagina: arquivo vivo emite página e miniatura; sumido responde not-found; inválido, 400', async () => {
  const {mundo, ponte} = criarMundoAmbitusFake();
  const produtor = criarProdutorAmbitusFake(ponte);
  const recorte = {x: 1, y: 2, largura: 30, altura: 40};
  const ok = await produtor.mandarPagina({caminho: CAMINHO_FAKE, pagina: 2, nome: 'Caderno Sintético', png: PNG_1X1_RGB_B64, recorte});
  assert.deepEqual(ok, {status: 200, corpoJson: {ok: true}});
  assert.deepEqual(mundo.paginas, [{caminho: CAMINHO_FAKE, pagina: 2, nome: 'Caderno Sintético', recorte}]);
  assert.deepEqual(mundo.thumbs, [{caminho: CAMINHO_FAKE, pagina: 2, recorte, thumb: `data:image/png;base64,${PNG_1X1_RGB_B64}`}]);
  assert.deepEqual(mundo.autorizados, [CAMINHO_FAKE]);

  const sumido = await produtor.mandarPagina({caminho: '/tmp/nao-existe.xopp', pagina: 1, nome: ''});
  assert.deepEqual(sumido, {status: 200, corpoJson: {reason: 'not-found'}});
  const invalido = await produtor.mandarPagina({caminho: 'relativo.xopp', pagina: 1});
  assert.equal(invalido.status, 400);
  ponte.close();
});

test('mandar-pagina sem PNG: a miniatura é renderizada depois, sem segurar a resposta', async () => {
  const {mundo, ponte} = criarMundoAmbitusFake({renderizarThumb: async () => 'data:image/png;base64,UkVOREVSTA=='});
  const produtor = criarProdutorAmbitusFake(ponte);
  const resposta = await produtor.mandarPagina({caminho: CAMINHO_FAKE, pagina: 5, nome: 'Caderno Sintético'});
  assert.deepEqual(resposta.corpoJson, {ok: true});
  await dormir(20);
  assert.equal(mundo.thumbs.length, 1);
  assert.equal(mundo.thumbs[0].thumb, 'data:image/png;base64,UkVOREVSTA==');
  ponte.close();

  const falho = criarMundoAmbitusFake({renderizarThumb: async () => { throw Error('sem renderer'); }});
  await criarProdutorAmbitusFake(falho.ponte).mandarPagina({caminho: CAMINHO_FAKE, pagina: 5, nome: ''});
  await dormir(20);
  assert.deepEqual(falho.mundo.thumbs, []);
  assert.ok(falho.mundo.logs.some((linha) => linha.includes('sem miniatura')));
  falho.ponte.close();
});

test('tinta: ligar confere o catálogo antes de gravar; motivo não grava; payload estranho lança o texto fiel', async () => {
  const {mundo, ponte} = criarMundoAmbitusFake();
  assert.deepEqual(await ponte.inkStatus(), {enabled: false, reason: null});
  assert.equal(mundo.catalogoLido.vezes, 0);
  assert.deepEqual(await ponte.setInkReading({on: true}), {ok: true});
  assert.deepEqual(mundo.gravacoes, [true]);
  assert.deepEqual(await ponte.inkStatus(), {enabled: true, reason: null});
  assert.deepEqual(await ponte.setInkReading({on: false}), {ok: true});
  assert.deepEqual(mundo.gravacoes, [true, false]);
  await assert.rejects(
    ponte.setInkReading({on: 'sim'}),
    (erro) => erro instanceof Error && erro.message === 'ambitus-ink-set: recebido {"on":"sim"}; esperado {on: boolean}',
  );
  ponte.close();

  const gratis = criarMundoAmbitusFake({selecao: {model: 'zen/gratis-visao', effort: null}});
  assert.deepEqual(await gratis.ponte.setInkReading({on: true}), {ok: false, reason: 'free'});
  assert.deepEqual(gratis.mundo.gravacoes, []);
  gratis.ponte.close();
});

test('ler-tinta: produtor → texto lido; token/Host errados 403; desligado disabled; concorrente busy; teto timeout', async () => {
  const {mundo, ponte} = criarMundoAmbitusFake({inkReading: true});
  const produtor = criarProdutorAmbitusFake(ponte);
  const lido = await produtor.lerTinta(PNG_1X1_BYTES);
  assert.deepEqual(lido, {status: 200, corpoJson: {text: 'texto manuscrito sintético'}});
  assert.equal(mundo.leituras[0].pngBase64, PNG_1X1_RGB_B64);
  assert.deepEqual(mundo.leituras[0].selecao, {model: 'pago/visao', effort: 'high'});

  assert.equal((await produtor.lerTinta(PNG_1X1_BYTES, {token: 'errado'})).status, 403);
  assert.equal((await produtor.lerTinta(PNG_1X1_BYTES, {host: `evil.example:${PORTA_FAKE}`})).status, 403);
  assert.equal((await produtor.lerTinta(PNG_1X1_BYTES, {contentType: 'text/plain'})).status, 400);
  assert.equal((await produtor.lerTinta(new TextEncoder().encode('isto não é png'))).status, 400);
  assert.equal((await produtor.lerTinta(PNG_1X1_BYTES, {caminho: '/outra-rota'})).status, 404);
  ponte.close();

  const desligado = criarMundoAmbitusFake();
  assert.deepEqual(
    (await criarProdutorAmbitusFake(desligado.ponte).lerTinta(PNG_1X1_BYTES)).corpoJson,
    {reason: 'disabled'},
  );
  desligado.ponte.close();

  /** A leitura pendente nomeada: segura a primeira chamada até o teste liberar. */
  let liberarLeitura = () => {};
  const leituraPendente = new Promise((resolver) => { liberarLeitura = resolver; });
  const ocupado = criarMundoAmbitusFake({
    inkReading: true,
    lerTextoTinta: async () => { await leituraPendente; return {text: 'lenta', reason: null}; },
  });
  const produtorOcupado = criarProdutorAmbitusFake(ocupado.ponte);
  const primeira = produtorOcupado.lerTinta(PNG_1X1_BYTES);
  await dormir(20);
  assert.deepEqual((await produtorOcupado.lerTinta(PNG_1X1_BYTES)).corpoJson, {reason: 'busy'});
  liberarLeitura();
  assert.deepEqual((await primeira).corpoJson, {text: 'lenta'});
  ocupado.ponte.close();

  const teto = criarMundoAmbitusFake({
    inkReading: true, requestTimeoutMs: 60,
    lerTextoTinta: async () => { await dormir(500); return {text: 'tarde', reason: null}; },
  });
  assert.deepEqual(
    (await criarProdutorAmbitusFake(teto.ponte).lerTinta(PNG_1X1_BYTES)).corpoJson,
    {reason: 'timeout'},
  );
  teto.ponte.close();
});

test('link: poll novo substitui o anterior (409) e a queda só vale depois da graça', async () => {
  const {mundo, ponte} = criarMundoAmbitusFake({temposBroker: {holdMs: 60, answerMs: 1000, graceMs: 180, waitPollMs: 400}});
  const produtor = criarProdutorAmbitusFake(ponte);
  const primeiro = produtor.pedirPaginaAtual();
  await dormir(10);
  void produtor.pedirPaginaAtual();
  assert.equal((await primeiro).status, 409);
  assert.deepEqual(mundo.links, [true]);
  await dormir(120);
  assert.equal(ponte.linked(), true);
  await dormir(220);
  assert.equal(ponte.linked(), false);
  assert.deepEqual(mundo.links, [true, false]);
  ponte.close();
});

/** CRC-32 local do fake (o mesmo do PNG), para montar o RGBA da prova. @param {Uint8Array} bytes @returns {number} */
function crcFake(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** @param {string} tipo @param {Uint8Array} dados @returns {Uint8Array} */
function blocoFake(tipo, dados) {
  const cabeca = new Uint8Array(8);
  new DataView(cabeca.buffer).setUint32(0, dados.length);
  for (let i = 0; i < 4; i += 1) cabeca[4 + i] = tipo.charCodeAt(i);
  const corpo = new Uint8Array([...cabeca, ...dados]);
  const crc = new Uint8Array(4);
  /* CRC do PNG: tipo+data, sem os 4 bytes de comprimento (png-flatten.cjs:43). */
  new DataView(crc.buffer).setUint32(0, crcFake(corpo.subarray(4)));
  return new Uint8Array([...corpo, ...crc]);
}

test('achatamento #105: RGBA semitransparente compõe sobre branco; RGB e lixo passam com o original', async () => {
  const ihdr = new Uint8Array(13);
  const vista = new DataView(ihdr.buffer);
  vista.setUint32(0, 1);
  vista.setUint32(4, 1);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = deflateSync(new Uint8Array([0, 255, 0, 0, 128]));
  const rgba = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...blocoFake('IHDR', ihdr), ...blocoFake('IDAT', idat), ...blocoFake('IEND', new Uint8Array(0)),
  ]);
  const achatado = await achatarPngSobreBrancoAmb(rgba);
  assert.notEqual(achatado, rgba);
  const dadosIdat = achatado.subarray(41, achatado.length - 12);
  assert.deepEqual([...inflateSync(dadosIdat)], [0, 255, 127, 127]);
  /* Regressão B.11-GUI: o CRC saía sobre comprimento+tipo+data e o WebView
     (ImageIO estrito) rejeitava a miniatura; cada bloco confere tipo+data. */
  for (let at = 8; at + 12 <= achatado.length;) {
    const vistaChunk = new DataView(achatado.buffer, achatado.byteOffset + at, 8);
    const tamanho = vistaChunk.getUint32(0);
    const esperado = crcFake(achatado.subarray(at + 4, at + 8 + tamanho));
    const guardado = new DataView(achatado.buffer, achatado.byteOffset + at + 8 + tamanho, 4).getUint32(0);
    assert.equal(guardado, esperado, `CRC do bloco em ${at}`);
    at += 12 + tamanho;
  }

  assert.equal(await achatarPngSobreBrancoAmb(PNG_1X1_BYTES), PNG_1X1_BYTES);
  const linhas = /** @type {string[]} */ ([]);
  const lixo = new TextEncoder().encode('não é png');
  assert.equal(await achatarPngSobreBrancoAmb(lixo, (linha) => { linhas.push(linha); }), lixo);
  assert.ok(linhas.some((linha) => linha.includes('PNG não achatado')));
});
