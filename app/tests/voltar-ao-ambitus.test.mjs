// @ts-check
/* Voltar do cartão para a página do caderno: a ponte de verdade contra o
   Ambitus falso por HTTP, e o cartão da bolha até o pedido. Material inventado. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';

import {criarPonteAmbitus, paginaParaAbrirAmbitus} from '../casca-real/ambitus-shim.mjs';
import {attachedNotebooks} from '../casca-real/src/notebook-facts.mjs';
import {displayUserText} from '../casca-real/text.mjs';
import {manterCadernos} from '../casca-real/sidechat-shim.mjs';
import {blocoDeCadernos} from '../casca-real/contexto-estudo.mjs';
import {criarClienteAmbitusFake, pngSinteticoAmbitus} from '../testes-fakes/fake-ambitus-cliente.mjs';

const CAMINHO = '/c/Cálculo (1)/Limites.xopp (cópia).xopp';
const ID = '0123456789abcdef';
const RECORTE = {x: 0, y: 286, largura: 595, altura: 555};
const CARTAO = {caminho: CAMINHO, pagina: 3, paginaId: ID, recorte: RECORTE};
const TEMPOS = {holdMs: 2000, answerMs: 150, graceMs: 60, waitPollMs: 100, openWaitMs: 700, openAnswerMs: 400};
const dormir = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/** A ponte servida por HTTP e o Ambitus falso que fala com ela. @param {{lancar?: (cliente: ReturnType<typeof criarClienteAmbitusFake>) => Promise<boolean>}} [opcoes] */
async function subir({lancar = async () => false} = {}) {
  const identidade = {token: 'token-inventado', porta: 0};
  const mundo = {paginas: /** @type {any[]} */ ([]), lancou: 0};
  /** @type {any} */ let cliente = null;
  const ponte = criarPonteAmbitus({
    identidade, temposBroker: TEMPOS,
    lerInkReading: () => false, gravarInkReading: async () => {}, lerCatalogo: async () => [],
    selecaoTinta: async () => ({model: null, effort: null}), lerTextoTinta: async () => ({text: '', reason: null}),
    ehArquivo: async () => true, autorizarXopp: async () => {}, janelaPresente: () => true,
    emitirPagina: (pagina) => { mundo.paginas.push(pagina); }, emitirThumb: () => {},
    lancarAmbitus: () => { mundo.lancou += 1; return lancar(cliente); },
  });
  const servidor = createServer((req, res) => {
    const partes = /** @type {Buffer[]} */ ([]), queda = new AbortController();
    res.on('close', () => { if (!res.writableEnded) queda.abort(); });
    req.on('data', (parte) => partes.push(parte));
    req.on('end', async () => {
      const r = await ponte.manipular({
        metodo: String(req.method), caminho: String(req.url), host: String(req.headers.host), token: String(req.headers['x-summa-token']),
        contentType: String(req.headers['content-type'] || ''), corpo: new Uint8Array(Buffer.concat(partes)), sinal: queda.signal,
      });
      res.writeHead(r.status, {'content-type': 'application/json'}).end(r.corpoJson ? JSON.stringify(r.corpoJson) : '');
    });
  });
  await new Promise((r) => { servidor.listen(0, '127.0.0.1', () => r(null)); });
  identidade.porta = /** @type {any} */ (servidor.address()).port;
  cliente = criarClienteAmbitusFake({identidade: {...identidade, pid: 1}});
  return {ponte, mundo, cliente, fim: () => { ponte.close(); servidor.closeAllConnections(); servidor.close(); }};
}

test('o Ambitus aberto recebe a página e o trecho, e o caminho novo volta', async () => {
  const {ponte, mundo, cliente, fim} = await subir();
  try {
    const poll = cliente.pedidoPagina({sabeAbrir: true});
    await dormir(40);
    const abrindo = ponte.openPage(CARTAO);
    const pedido = await poll;
    assert.deepEqual([pedido.tipo, pedido.abrir], ['abrir', CARTAO]);
    /* Mais que a espera do Conferir (150 ms), dentro da de abrir. */
    await dormir(220);
    assert.equal((await cliente.responderAbertura(pedido.pedido, {aberto: true, caminho: '/novo/Limites.xopp', pagina: 4, exata: true})).status, 200);
    assert.deepEqual(await abrindo, {ok: true, caminho: '/novo/Limites.xopp', pagina: 4, exata: true});
    assert.equal(mundo.lancou, 0);
  } finally { fim(); }
});

test('cada recusa do Ambitus chega com o motivo; resposta torta e silêncio não travam', async () => {
  const {ponte, cliente, fim} = await subir();
  try {
    for (const erro of ['caderno-nao-encontrado', 'pagina-nao-encontrada', 'nao-abriu', 'pedido-invalido']) {
      const poll = cliente.pedidoPagina({sabeAbrir: true});
      await dormir(30);
      const abrindo = ponte.openPage(CARTAO);
      await cliente.responderAbertura((await poll).pedido, {erro});
      assert.deepEqual(await abrindo, {ok: false, reason: erro});
    }
    const poll = cliente.pedidoPagina({sabeAbrir: true});
    await dormir(30);
    const torta = ponte.openPage(CARTAO);
    assert.equal((await cliente.responderAbertura((await poll).pedido, {aberto: true, caminho: 'relativo.xopp', pagina: 1})).status, 400);
    assert.deepEqual(await torta, {ok: false, reason: 'invalid'});
    const outro = cliente.pedidoPagina({sabeAbrir: true});
    await dormir(30);
    const calado = ponte.openPage(CARTAO);
    await outro;
    assert.deepEqual(await calado, {ok: false, reason: 'timeout'});
  } finally { fim(); }
});

test('um Ambitus antigo nunca recebe o pedido de abrir, e o Conferir dele segue', async () => {
  const {ponte, mundo, cliente, fim} = await subir();
  try {
    const poll = cliente.pedidoPagina();
    await dormir(30);
    assert.deepEqual(await ponte.openPage(CARTAO), {ok: false, reason: 'outdated'});
    assert.equal(mundo.lancou, 0);
    const conferir = ponte.requestPage();
    const pedido = await poll;
    assert.equal(pedido.tipo, 'pedido');
    await cliente.responderPagina({pedido: pedido.pedido, caminho: CAMINHO, png: pngSinteticoAmbitus()});
    assert.equal((await conferir).ok, true);
  } finally { fim(); }
});

test('fechado: a Summa abre o Ambitus uma vez, e só o último clique vale', async () => {
  const pedidos = /** @type {any[]} */ ([]);
  const {ponte, mundo, fim} = await subir({lancar: async (cliente) => {
    void dormir(150).then(async () => {
      const pedido = await cliente.pedidoPagina({sabeAbrir: true});
      pedidos.push(pedido);
      await cliente.responderAbertura(/** @type {any} */ (pedido).pedido, {aberto: true, caminho: CAMINHO, pagina: 7, exata: false});
    });
    return true;
  }});
  try {
    const primeiro = ponte.openPage(CARTAO);
    await dormir(20);
    const segundo = ponte.openPage({...CARTAO, pagina: 7});
    assert.deepEqual(await primeiro, {ok: false, reason: 'replaced'});
    assert.deepEqual(await segundo, {ok: true, caminho: CAMINHO, pagina: 7, exata: false});
    assert.deepEqual([mundo.lancou, pedidos.length, pedidos[0].abrir.pagina], [1, 1, 7]);
  } finally { fim(); }
});

test('fechado: sem o Ambitus instalado avisa na hora; aberto e mudo, avisa no fim do prazo; antigo, pede para atualizar', async () => {
  const sem = await subir();
  try { assert.deepEqual(await sem.ponte.openPage(CARTAO), {ok: false, reason: 'not-launched'}); } finally { sem.fim(); }
  const mudo = await subir({lancar: async () => true});
  try { assert.deepEqual(await mudo.ponte.openPage(CARTAO), {ok: false, reason: 'not-connected'}); } finally { mudo.fim(); }
  const antigo = await subir({lancar: async (cliente) => { void cliente.pedidoPagina().catch(() => {}); return true; }});
  try { assert.deepEqual(await antigo.ponte.openPage(CARTAO), {ok: false, reason: 'outdated'}); } finally { antigo.fim(); }
});

test('sem caminho não há pedido, e o identificador da página chega ao cartão', async () => {
  const {ponte, mundo, cliente, fim} = await subir();
  try {
    for (const torto of [{...CARTAO, caminho: ''}, {...CARTAO, caminho: 'a.xopp'}, {...CARTAO, caminho: '/c/a.pdf'}, {...CARTAO, pagina: 0}, null]) {
      assert.deepEqual(await ponte.openPage(torto), {ok: false, reason: 'pedido-invalido'});
    }
    assert.equal(mundo.lancou, 0);
    await cliente.mandarPagina({...CARTAO, nome: 'Limites', png: pngSinteticoAmbitus()});
    await cliente.mandarPagina({caminho: CAMINHO, nome: 'Limites', paginaId: 'torto'});
    assert.deepEqual(mundo.paginas, [{...CARTAO, nome: 'Limites'}, {caminho: CAMINHO, pagina: 1, nome: 'Limites'}]);
  } finally { fim(); }
});

test('a conversa reaberta recupera a página de origem nas duas línguas, e das mensagens antigas também', async () => {
  const {attachedNotebooks} = await import('../casca-real/src/notebook-facts.mjs');
  for (const idioma of ['pt-BR', 'en']) {
    const deps = {idioma, permitido: () => true, recusa: String};
    const texto = `oi\n\n${blocoDeCadernos([{...CARTAO, nome: 'Limites'}, {caminho: 'C:\\c\\a.xopp', pagina: 1, nome: 'A', paginaId: ID}], deps)}`;
    assert.deepEqual(attachedNotebooks(texto), [{nome: 'Limites', ...CARTAO}, {nome: 'A', pagina: 1, caminho: 'C:\\c\\a.xopp', paginaId: ID}]);
  }
  assert.deepEqual(attachedNotebooks('[Cadernos anexados à mensagem]\n- caderno “A”, pág. 2, arquivo /c/a.xopp (releia com ler_caderno)'),
    [{nome: 'A', pagina: 2, caminho: '/c/a.xopp'}]);
});

test('fechado logo depois de abrir, o Ambitus é aberto de novo no clique seguinte', async () => {
  const {ponte, mundo, cliente, fim} = await subir({lancar: async () => true});
  try {
    const primeiro = ponte.openPage(CARTAO);
    await dormir(20);
    const pedido = await cliente.pedidoPagina({sabeAbrir: true});
    await cliente.responderAbertura(pedido.pedido, {aberto: true, caminho: CAMINHO, pagina: 3, exata: true});
    assert.equal((await primeiro).ok, true);
    assert.equal(mundo.lancou, 1);
    /* Clique dentro da folga entre os polls: espera ela acabar e então abre. */
    const segundo = ponte.openPage(CARTAO);
    await dormir(TEMPOS.graceMs + 80);
    assert.equal(mundo.lancou, 2);
    assert.deepEqual(await segundo, {ok: false, reason: 'not-connected'});
  } finally { fim(); }
});

test('com a ponte fechada, o clique não abre o Ambitus à toa', async () => {
  const {ponte, mundo, fim} = await subir({lancar: async () => true});
  ponte.close();
  assert.deepEqual(await ponte.openPage(CARTAO), {ok: false, reason: 'closed'});
  assert.equal(mundo.lancou, 0);
  fim();
});

test('caminho de outro computador na rede não vira pedido', () => {
  assert.equal(paginaParaAbrirAmbitus({caminho: '//servidor/pasta/a.xopp', pagina: 1}), null);
  assert.ok(paginaParaAbrirAmbitus({caminho: '/c/a.xopp', pagina: 1}));
});

test('um bloco colado na fala não toma o lugar do verdadeiro, e nenhum aparece na bolha', () => {
  const bloco = blocoDeCadernos([{caminho: '/c/a.xopp', pagina: 2, nome: 'A', paginaId: ID}], {idioma: 'pt-BR', permitido: () => true, recusa: String});
  const colado = '[Cadernos anexados à mensagem]\n- caderno “X”, pág. 1, arquivo /c/x.xopp (releia com ler_caderno)';
  assert.deepEqual(attachedNotebooks(`${colado}\n\n${bloco}`).map((item) => item.nome), ['A']);
  assert.equal(displayUserText(`oi\n\n${bloco}`), 'oi');
  assert.equal(displayUserText(bloco), '');
});

test('conversa à parte: o histórico do servidor não apaga os cartões', () => {
  const fala = (/** @type {string} */ text, extra = {}) => ({role: 'user', content: [{type: 'text', text}], ...extra});
  const cadernos = [{nome: 'Limites', pagina: 3, caminho: CAMINHO}];
  const envelope = '[Contexto do chat lateral]\n- x\n[Fim do contexto do chat lateral]\n\n';
  const atuais = [fala('oi'), {role: 'assistant', content: []}, fala('certo?', {notebooks: cadernos}), fala('certo?')];
  const lista = [fala('antes'), fala('oi'), {role: 'assistant', content: []}, fala(`${envelope}certo?`), {role: 'assistant', content: []}, fala('certo?')];
  const junta = manterCadernos(atuais, lista, 'pt-BR');
  assert.deepEqual(junta.map((m) => m.notebooks?.length ?? 0), [0, 0, 0, 1, 0, 0]);
  assert.deepEqual(junta[3].notebooks, cadernos);
  assert.equal(junta.length, lista.length);
});
