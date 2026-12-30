// @ts-check
/* Novidades das versões grandes: o que aparece, o que some e o que acontece quando a experiência falha. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {instalarDeskFake, instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

registrarGanchoNodeModules();
const doc = /** @type {any} */ (instalarDomRenderer());
/** @type {string[]} */ const erros = [];
instalarDeskFake({openCodeInstallSupported: async () => false, getConfig: async () => ({}), logError: async (/** @type {string} */ texto) => { erros.push(texto); }});
/* O DOM falso não anima. */
doc.documentElement.dataset.motion = 'reduce';
const R = await import('../casca-real/src/novidades/roteiro.mjs');
const {RELEASE_NOTES} = await import('../casca-real/src/release-notes.mjs');
const {openReleaseNotes, showPendingReleaseNotes} = await import('../casca-real/src/release-notes-ui.mjs');
const {loadReleaseNotesSeen} = await import('../casca-real/src/release-notes.mjs');
const catalogos = ['pt-BR', 'en'].map((id) => JSON.parse(fs.readFileSync(new URL(`../casca-real/src/locales/${id}.json`, import.meta.url), 'utf8')));

const NADA = {materias: 0, conversas: 0, livros: 0, erros: false, cartoes: false};

test('só aparece a medida que melhorou de verdade', () => {
  const medida = (/** @type {number|null} */ antes, /** @type {number|null} */ agora) => R.ganhos({memoria: {antes, agora, unidade: 'MB'}}).map(({parte}) => parte);
  assert.deepEqual(medida(4, 1), [0.25]);
  assert.deepEqual(medida(4, 4.2), [], 'piorou');
  assert.deepEqual(medida(4, 3.9), [], 'diferença que se confunde com a variação');
  for (const [antes, agora] of [[null, 1], [4, null], [null, null], [0, 0]]) assert.deepEqual(medida(antes, agora), []);
});

test('o destaque é a comparação: vezes quando caiu à metade ou mais, por cento no resto', () => {
  const destaque = (/** @type {number} */ antes, /** @type {number} */ agora) => R.ganhos({memoria: {antes, agora, unidade: 'MB'}}).map(({forma, quanto}) => [forma, quanto])[0];
  assert.deepEqual(destaque(326.5, 250.4), ['porcento', 23]);
  assert.deepEqual(destaque(169, 10.5), ['vezes', 16]);
  assert.deepEqual(destaque(400, 200), ['vezes', 2]);
  assert.deepEqual(destaque(400, 201), ['porcento', 50]);
  assert.deepEqual(destaque(299, 100), ['vezes', 2.9], 'não arredonda para cima');
  assert.deepEqual(destaque(126, 10), ['vezes', 12], 'nem acima de dez');
});

test('cada sistema mostra os números dele, e nenhum fala do tempo de abrir', () => {
  const html = document.documentElement, antes = html.dataset.platform;
  const navegador = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const vistos = (/** @type {string|undefined} */ sistema, agente = 'Macintosh; Intel Mac OS X') => {
    Object.defineProperty(globalThis, 'navigator', {configurable: true, value: {userAgent: agente}});
    if (sistema) html.dataset.platform = sistema; else delete html.dataset.platform;
    return R.ganhos().map(({id, antes: de, agora}) => [id, de, agora]);
  };
  try {
    assert.deepEqual(vistos(undefined), [['memoria', 326.5, 250.4], ['instalador', 169, 10.5]], 'o Mac não se marca no html');
    assert.deepEqual(vistos('win32'), [['memoria', 245, 197], ['instalador', 126, 10]]);
    assert.deepEqual(vistos('linux'), [['instalador', 132, 91]], 'no Linux com o compositor a 2.0.0 gasta mais memória');
    assert.deepEqual(vistos('freebsd'), []);
    assert.deepEqual(vistos(undefined, 'X11; FreeBSD amd64'), [], 'sistema desconhecido não mostra os números do Mac');
  } finally {
    if (navegador) Object.defineProperty(globalThis, 'navigator', navegador);
    if (antes) html.dataset.platform = antes; else delete html.dataset.platform;
  }
  for (const catalogo of catalogos) assert.deepEqual(Object.keys(catalogo).filter((chave) => chave.startsWith('news.gain.')).sort(),
    ['news.gain.instalador.before', 'news.gain.instalador.porcento', 'news.gain.instalador.vezes', 'news.gain.memoria.before', 'news.gain.memoria.porcento', 'news.gain.memoria.vezes']);
});

test('nenhum texto diz que o app usa o navegador do sistema: o AppImage leva o WebKit dentro', () => {
  for (const catalogo of catalogos) for (const chave of ['news.rebuiltBody', 'about.credit.tauri']) assert.doesNotMatch(catalogo[chave], /do sistema|system['’]s/, chave);
});

test('o botão do vídeo só com um endereço https', () => {
  assert.equal(R.temVideo(''), false);
  assert.equal(R.temVideo('http://exemplo.invalid/v'), false);
  assert.equal(R.temVideo('javascript:alert(1)'), false);
  assert.equal(R.temVideo('https://exemplo.invalid/v'), true);
});

test('os números da abertura pulam os zeros e o Experimentar some quando não há o que abrir', () => {
  assert.deepEqual(R.numeros(NADA), []);
  assert.deepEqual(R.numeros({...NADA, conversas: 2}), [{chave: 'news.chats', count: 2}]);
  const cenas = R.TELAS.novidades.filter(R.temCena);
  assert.deepEqual(cenas.filter((tela) => R.podeExperimentar(tela, NADA)), ['foto']);
  assert.deepEqual(cenas.filter((tela) => R.podeExperimentar(tela, {...NADA, livros: 1, erros: true, cartoes: true})), ['cheia', 'foto', 'erros', 'anki']);
});

test('a contagem conta só as cenas', () => {
  assert.equal(R.contagem('novidades', 'abre'), null);
  assert.deepEqual(R.contagem('novidades', 'refeita'), {n: 1, total: 5});
  assert.deepEqual(R.contagem('novidades', 'anki'), {n: 5, total: 5});
  assert.deepEqual(R.contagem('boasVindas', 'foto'), {n: 3, total: 3});
});

test('o recorte em barras vai de nada a tudo, com os mesmos pontos no caminho todo', () => {
  const pontos = (/** @type {number} */ quanto) => R.recorteEmBarras(quanto).slice(8, -1).split(',').map((par) => par.split(' ').map(parseFloat));
  const topos = (/** @type {number} */ quanto) => pontos(quanto).slice(1, -1).map(([, y]) => y);
  assert.ok(topos(0).every((y) => y === 100));
  assert.ok(topos(1).every((y) => y === 0));
  for (const quanto of [0.1, 0.5, 0.9]) {
    assert.equal(pontos(quanto).length, pontos(0).length);
    const alturas = topos(quanto);
    assert.deepEqual(alturas, [...alturas].sort((a, b) => b - a), 'a direita vai na frente');
  }
});

test('a experiência cobre os cartões da nota, e cada texto existe nas duas línguas', () => {
  const nota = RELEASE_NOTES.find(({experience}) => experience);
  assert.equal(nota, RELEASE_NOTES[0]);
  const cartoes = (nota?.groups || []).flatMap(({cards}) => cards.map(({title}) => title)).sort();
  const cenas = R.TELAS.novidades.filter(R.temCena).map((tela) => R.TEXTOS[tela][0]).filter((chave) => chave.startsWith('releaseNotes.'));
  assert.deepEqual([...cenas, ...R.CONFERIR, ...R.TAMBEM].sort(), cartoes);
  const chaves = [...Object.values(R.TEXTOS).flat(), ...['memoria', 'instalador'].flatMap((id) => [`news.gain.${id}.vezes`, `news.gain.${id}.porcento`]),
    ...['courses', 'chats', 'books', 'cards'].flatMap((id) => [`news.${id}.one`, `news.${id}.other`])];
  for (const catalogo of catalogos) for (const chave of chaves) assert.ok(catalogo[chave], chave);
});

test('se a experiência falha, os cartões abrem e a Mesa não fica presa; versão pequena abre só os cartões', async () => {
  const fechar = () => { for (const no of doc.querySelectorAll('#release-notes-dialog')) no.remove(); };
  const mostrar = Object.getPrototypeOf(doc.createElement('dialog'));
  const antes = {show: mostrar.show, showModal: mostrar.showModal};
  mostrar.show = () => { throw new Error('sem janela'); };
  mostrar.showModal = () => {};
  try {
    loadReleaseNotesSeen('1.4.0');
    await showPendingReleaseNotes({releaseVersion: '2.0.0'}, {firstRun: false});
    assert.deepEqual(doc.querySelectorAll('.release-note').map((/** @type {any} */ no) => no.dataset.version), ['1.5.0', '2.0.0']);
    assert.match(erros[0], /release experience: /);
    /* `querySelector` do DOM falso cria o que não acha. */
    assert.equal(doc.querySelectorAll('#news').length, 0);
    assert.equal(doc.body.dataset.news, undefined);
    assert.ok([...doc.body.children].every((/** @type {any} */ no) => !no.inert));
    fechar();
    erros.length = 0;
    const [grande] = RELEASE_NOTES;
    try {
      /** @type {any} */ (grande).experience = false;
      await openReleaseNotes();
    } finally { grande.experience = true; }
    assert.equal(erros.length, 0, 'nem tentou');
    assert.equal(doc.querySelectorAll('.release-note').length, 1);
  } finally { Object.assign(mostrar, antes); fechar(); }
});

test('"Instalar o OpenCode" da coluna do tutor abre o instalador, e não a apresentação, e já começa', async () => {
  const {openOpenCodeSetup} = await import('../casca-real/src/release-notes-ui.mjs');
  let pedidos = 0;
  /* O DOM falso não tem janela modal, e o `querySelector` dele cria o que não acha. */
  doc.querySelector = (/** @type {string} */ seletor) => doc.querySelectorAll(seletor)[0] ?? null;
  const criar = doc.createElement.bind(doc);
  doc.createElement = (/** @type {string} */ tag) => Object.assign(criar(tag), tag === 'dialog' ? {showModal() {}, close() {}} : {});
  /** @type {any} */ (window).desk.openCodeInstallSupported = async () => true;
  /** @type {any} */ (window).desk.openCodeInstall = async () => { pedidos += 1; return {ok: false, code: 'network'}; };
  await openOpenCodeSetup();
  assert.equal(pedidos, 1);
  const quantos = (/** @type {string} */ seletor) => doc.querySelectorAll(seletor).length;
  assert.deepEqual([quantos('#release-notes-dialog'), quantos('.release-note'), quantos('#news')], [1, 0, 0]);
  assert.equal(quantos('.release-install-error'), 1, 'diz o que houve');
  assert.equal(quantos('#release-install'), 1, 'dá para tentar de novo');
});
