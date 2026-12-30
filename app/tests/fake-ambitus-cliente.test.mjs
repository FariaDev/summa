// @ts-check
/* B.11 GUI: o cliente Ambitus sintético nomeado
   (`testes-fakes/fake-ambitus-cliente.mjs`) contra o manipulador REAL do
   porte (`casca-real/ambitus-rotas.mjs` via `criarPonteAmbitus`), servido
   por HTTP de teste que imita só a fronteira do ouvinte Rust (cabeçalhos
   + corpo → `manipular`). Prova o contrato fiel do cliente: descoberta
   0600, token errado 403, `/ler-tinta` com texto, `/mandar-pagina` com
   página+miniatura emitidas e o ciclo poll → `/pagina-atual` do Conferir.
   Sem GUI e sem matéria real; arquivo e PNG sintéticos em pasta temporária. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';

import {criarPonteAmbitus, ehPngAmbitus} from '../casca-real/ambitus-shim.mjs';
import {achatarPngSobreBrancoAmb} from '../casca-real/ambitus-png.mjs';
import {
  ErroClienteAmbitusFake, criarClienteAmbitusFake, lerIdentidadePonteAmbitusFake,
  pngSinteticoAmbitus, roteiroClienteAmbitusFake,
} from '../testes-fakes/fake-ambitus-cliente.mjs';

const TEXTO_TINTA_FAKE = 'texto da tinta sintética';
const XOPP_FAKE = '/tmp/caderno-sintetico-ambitus.xopp';
const TOKEN_FAKE = 'token-sintetico-da-ponte-fake';

/** @param {number} ms @returns {Promise<void>} */
const dormir = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/** Servidor HTTP mínimo da fronteira do ouvinte: repassa método, caminho,
 *  Host, token, content-type e corpo ao `manipular` real e devolve o JSON. */
async function subirServidorFakeFronteira() {
  /** @type {{paginas: Record<string, unknown>[], thumbs: Record<string, unknown>[], leituras: string[], links: boolean[]}} */
  const mundo = {paginas: [], thumbs: [], leituras: [], links: []};
  const identidade = {token: TOKEN_FAKE, porta: 0};
  const ponte = criarPonteAmbitus({
    log: () => {},
    identidade,
    lerInkReading: () => true,
    gravarInkReading: async () => {},
    lerCatalogo: async () => [
      {provider: 'pago', id: 'visao', name: 'Visão Paga', input: ['text', 'image'], cost: {input: 1, output: 2}, variants: []},
    ],
    selecaoTinta: async () => ({model: 'pago/visao', effort: null}),
    lerTextoTinta: async (pngBase64) => { mundo.leituras.push(pngBase64); return {text: TEXTO_TINTA_FAKE, reason: null}; },
    ehArquivo: async (caminho) => caminho === XOPP_FAKE,
    autorizarXopp: async () => {},
    janelaPresente: () => true,
    emitirPagina: (pagina) => { mundo.paginas.push(pagina); },
    emitirThumb: (thumb) => { mundo.thumbs.push(thumb); },
    temposBroker: {holdMs: 4000, answerMs: 2000, graceMs: 60, waitPollMs: 300},
    aoMudarLink: (conectado) => { mundo.links.push(conectado); },
  });
  const servidor = createServer((req, res) => {
    /** @type {Buffer[]} */
    const partes = [];
    req.on('data', (pedaco) => partes.push(pedaco));
    req.on('end', async () => {
      const controlador = new AbortController();
      const resposta = await ponte.manipular({
        metodo: req.method || '',
        caminho: req.url || '/',
        host: req.headers.host || '',
        token: typeof req.headers['x-summa-token'] === 'string' ? req.headers['x-summa-token'] : '',
        contentType: req.headers['content-type'] || '',
        corpo: new Uint8Array(Buffer.concat(partes)),
        sinal: controlador.signal,
      });
      res.writeHead(resposta.status, {'content-type': 'application/json'});
      res.end(resposta.corpoJson === null ? '' : JSON.stringify(resposta.corpoJson));
    });
  });
  await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  const {port} = /** @type {{port: number}} */ (servidor.address());
  identidade.porta = port;
  return {mundo, ponte, servidor, porta: port};
}

test('png sintético do cliente é PNG RGBA válido e achata sobre branco', async () => {
  const png = pngSinteticoAmbitus();
  assert.equal(ehPngAmbitus(png), true);
  const achatado = await achatarPngSobreBrancoAmb(png, () => {});
  assert.notEqual(achatado, png, 'RGBA semitransparente compõe sobre branco (bytes novos)');
});

test('identidade da ponte: modo diferente de 0600 é recusado com erro nomeado', {skip: process.platform === 'win32' ? 'modo POSIX não vale no Windows (Node reporta 0666)' : false}, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'fake-ambitus-'));
  try {
    const ponte = path.join(dir, 'ambitus-bridge.json');
    writeFileSync(ponte, JSON.stringify({version: 1, port: 1234, token: TOKEN_FAKE, pid: 7}), {mode: 0o644});
    assert.throws(
      () => lerIdentidadePonteAmbitusFake(ponte),
      (erro) => erro instanceof ErroClienteAmbitusFake && erro.codigo === 'ERRO_PONTE_MODO',
    );
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('roteiro do cliente fake: tinta, mandar-pagina e o ciclo do Conferir', async () => {
  const {mundo, ponte, servidor, porta} = await subirServidorFakeFronteira();
  const dir = mkdtempSync(path.join(tmpdir(), 'fake-ambitus-'));
  const caminhoPonte = path.join(dir, 'ambitus-bridge.json');
  writeFileSync(caminhoPonte, JSON.stringify({version: 1, port: porta, token: TOKEN_FAKE, pid: 7}), {mode: 0o600});
  const controlador = new AbortController();
  /** @type {Record<string, unknown>[]} */
  const marcos = [];
  try {
    const roteiro = roteiroClienteAmbitusFake({
      caminhoPonte,
      caminhoXopp: XOPP_FAKE,
      registrarMarco: (marco) => { marcos.push(marco); },
      sinal: controlador.signal,
    });
    roteiro.catch(() => { /* o abort do fim encerra o laço */ });
    /* Espera o poll ficar pendurado (link sobe) e pede a página como o Conferir. */
    const fim = Date.now() + 10000;
    while (!mundo.links.includes(true) && Date.now() < fim) await dormir(25);
    assert.deepEqual(mundo.links, [true]);
    const desfecho = await ponte.requestPage();
    assert.equal(desfecho.ok, true);
    assert.equal(desfecho.caminho, XOPP_FAKE);
    assert.equal(desfecho.pagina, 1);

    const fim2 = Date.now() + 10000;
    while (!marcos.some((m) => m.evento === 'pagina-atual-enviada') && Date.now() < fim2) await dormir(25);
    controlador.abort();
    await roteiro.catch(() => null);

    const porEvento = (evento) => marcos.find((m) => m.evento === evento);
    assert.equal(porEvento('token-errado')?.status, 403);
    assert.equal(porEvento('ler-tinta')?.status, 200);
    assert.equal(porEvento('ler-tinta')?.texto, TEXTO_TINTA_FAKE);
    assert.equal(porEvento('mandar-pagina')?.ok, true);
    assert.ok(porEvento('pagina-atual-enviada'), 'o cliente respondeu o pedido pelo /pagina-atual');
    assert.equal(mundo.leituras.length, 1, 'o texto veio de uma única leitura');
    assert.equal(mundo.paginas.length, 1, 'mandar-pagina emitiu uma página');
    assert.equal(mundo.thumbs.length, 1, 'só o mandar-pagina emite miniatura (a página pedida volta ao Conferir)');
  } finally {
    controlador.abort();
    servidor.closeAllConnections?.();
    await new Promise((resolver) => servidor.close(() => resolver(undefined)));
    ponte.close();
    rmSync(dir, {recursive: true, force: true});
  }
});

test('regressão B.11 GUI: catálogo vazio na criação recarrega na leitura (sem isto nascia no-model para sempre)', async () => {
  let chamadasCatalogo = 0;
  const ponte = criarPonteAmbitus({
    log: () => {},
    identidade: {token: TOKEN_FAKE, porta: 9},
    lerInkReading: () => true,
    gravarInkReading: async () => {},
    lerCatalogo: async () => {
      chamadasCatalogo += 1;
      /* A criação roda com o tutor fora do ar (catálogo vazio); a leitura,
         minutos depois, já encontra o servidor de pé. */
      return chamadasCatalogo === 1 ? [] : [
        {provider: 'pago', id: 'visao', name: 'Visão Paga', input: ['text', 'image'], cost: {input: 1, output: 2}, variants: []},
      ];
    },
    selecaoTinta: async () => ({model: 'pago/visao', effort: null}),
    lerTextoTinta: async () => ({text: TEXTO_TINTA_FAKE, reason: null}),
    ehArquivo: async () => true,
    autorizarXopp: async () => {},
    janelaPresente: () => true,
    emitirPagina: () => {},
    emitirThumb: () => {},
  });
  try {
    await dormir(30); /* o refresh da criação assenta (vazio) */
    const png = pngSinteticoAmbitus();
    const resposta = await ponte.manipular({
      metodo: 'POST', caminho: '/ler-tinta', host: '127.0.0.1:9', token: TOKEN_FAKE,
      contentType: 'image/png', corpo: png, sinal: new AbortController().signal,
    });
    assert.equal(resposta.status, 200);
    assert.equal(resposta.corpoJson?.text, TEXTO_TINTA_FAKE);
    assert.ok(chamadasCatalogo >= 2, 'a leitura recarregou o catálogo vazio');
  } finally {
    ponte.close();
  }
});

test('cliente standalone: token errado no /ler-tinta volta 403 sem leitura', async () => {
  const {mundo, servidor, porta} = await subirServidorFakeFronteira();
  try {
    const cliente = criarClienteAmbitusFake({identidade: {porta, token: TOKEN_FAKE, pid: 1}});
    const resposta = await cliente.lerTinta(pngSinteticoAmbitus(), {token: 'errado'});
    assert.equal(resposta.status, 403);
    assert.equal(resposta.corpo?.reason, 'forbidden');
    assert.equal(mundo.leituras.length, 0);
  } finally {
    servidor.closeAllConnections?.();
    await new Promise((resolver) => servidor.close(() => resolver(undefined)));
  }
});
