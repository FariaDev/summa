/* Estado de carga do GeoGebra na Mesa (#869, rodada 3): enquanto o applet
   carrega ou depois da falha, o miolo mostra o estado do DOM e a view nativa
   fica coberta; o `ggb-ready` tardio descobre a view na transição certa, sem
   vai-e-vem a cada anúncio. Import direto sobre o `dom-shim` (a janela real
   é `ggb-estado-ui.mjs`).
   Rodar: node --test --test-force-exit tests/ggb-state.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';

installDom();

const shows = [];
let readyCb = null;
let loadingCb = null;
let boardCalls = 0;
let retryCalls = 0;
let retryError = null;
let overlayOpen = false;
let boardStatus = null;
const deskBase = {
  onGgbReady: (cb) => { readyCb = cb; },
  onGgbLoading: (cb) => { loadingCb = cb; },
  onGgbBoard: () => {},
  ggbBoard: async () => { boardCalls += 1; return boardStatus; },
  ggbShow: async (arg) => { shows.push(arg); return {ok: true}; },
  ggbRetry: async () => { retryCalls += 1; if (retryError) throw retryError; return {ok: true}; },
  ggbFreeze: async () => ({dataUrl: 'data:image/png;base64,iVBORw0KGgo='}),
  ggbRestore: async () => ({restored: true}),
  ggbShot: async () => ({}),
  ggbSnapshot: async () => ({}),
};
window.desk = new Proxy(deskBase, {
  get: (target, key) => (key in target ? target[key] : () => Promise.resolve(undefined)),
  set: (target, key, value) => { target[key] = value; return true; },
});
const references = document.querySelector('#references');
const rectCheio = () => ({left: 10, top: 100, width: 600, height: 400});
references.getBoundingClientRect = rectCheio;
document.querySelector('#ggb-bar').offsetHeight = 40;
const queryAllOriginal = document.querySelectorAll;
document.querySelectorAll = (sel) => (overlayOpen && String(sel).includes('dialog[open]')
  ? [document.createElement('div')]
  : queryAllOriginal.call(document, sel));

const {message} = await import('../src/i18n.mjs');
const {setUiLanguage} = await import('../src/ui-text.mjs');
const ggb = await import('../src/ggb.mjs');

const el = (sel) => document.querySelector(sel);
const stateEl = () => el('#ggb-state');
const titleEl = () => el('#ggb-state-title');
const bodyEl = () => el('#ggb-state-body');
const retryEl = () => el('#ggb-state-retry');
const noteEl = () => el('#ggb-board-note');
const hintEl = () => el('#ggb-hint');
function reset() {
  ggb.deactivateGeogebra();
  shows.length = 0;
  retryCalls = 0;
  retryError = null;
  overlayOpen = false;
  references.getBoundingClientRect = rectCheio;
  setUiLanguage('pt-BR');
}
function toastText() {
  const box = document.querySelector('#toast');
  const texts = [];
  const walk = (node) => { if (node.textContent) texts.push(node.textContent); for (const kid of node.children || []) walk(kid); };
  walk(box);
  return texts.join(' ');
}

test('abrir a aba: miolo em carregando, view coberta, barra sem repetir o aviso', async () => {
  reset();
  ggb.activateGeogebra();
  assert.equal(stateEl().hidden, false);
  assert.equal(titleEl().textContent, 'Carregando o GeoGebra…');
  assert.equal(bodyEl().textContent, 'Peça ao tutor para construir e conferir aqui.');
  assert.equal(retryEl().hidden, true, 'carregando não oferece retry');
  assert.equal(noteEl().hidden, true, 'a barra não repete o carregando');
  assert.equal(hintEl().hidden, true, 'carregando: a barra não repete a frase que o miolo já mostra');
  await ggb.sendGgbRect();
  const show = shows.at(-1);
  assert.equal(show.visible, true);
  assert.equal(show.covered, true, 'carregando: a view fica coberta sobre o aviso do DOM');
  assert.deepEqual({...show.rect}, {x: 10, y: 140, width: 600, height: 360});
});

test('applet pronto descobre a view uma vez só, na transição', async () => {
  reset();
  ggb.activateGeogebra();
  await ggb.sendGgbRect();
  const antes = shows.length;
  readyCb({ok: true});
  assert.equal(stateEl().hidden, true, 'pronto: o miolo some');
  assert.equal(noteEl().hidden, true);
  assert.equal(noteEl().textContent, '');
  assert.equal(shows.length, antes + 1, 'a transição manda o retângulo');
  assert.equal(shows.at(-1).covered, false, 'descoberta de novo');
  readyCb({ok: true});
  assert.equal(shows.length, antes + 1, 'anúncio repetido do host não vira vai-e-vem');
});

test('falha com a aba aberta: aviso com retry, view coberta e um envio só', async () => {
  reset();
  ggb.activateGeogebra();
  await ggb.sendGgbRect();
  const antes = shows.length;
  readyCb({ok: false});
  assert.equal(stateEl().hidden, false);
  assert.equal(titleEl().textContent, 'O GeoGebra não carregou');
  assert.equal(bodyEl().textContent, 'Tente de novo. Se continuar assim, feche e reabra a aba GeoGebra.');
  assert.equal(retryEl().hidden, false, 'falho oferece Tentar de novo');
  assert.equal(noteEl().hidden, true, 'a barra volta à dica em vez de repetir a falha');
  assert.equal(hintEl().hidden, false, 'falha: o miolo diz outra frase, então a dica volta à barra');
  assert.equal(shows.length, antes + 1);
  assert.equal(shows.at(-1).covered, true);
  readyCb({ok: false});
  assert.equal(shows.length, antes + 1, 'segunda falha anunciada não reenvia o retângulo');
});

test('falha ou pronto sem a aba aberta não acordam a view', async () => {
  reset();
  readyCb({ok: false});
  assert.equal(stateEl().hidden, true);
  assert.equal(shows.length, 0);
  ggb.activateGeogebra();
  ggb.deactivateGeogebra();
  shows.length = 0;
  readyCb({ok: false});
  readyCb({ok: true});
  assert.equal(shows.length, 0, 'fechada, a view não reaparece por anúncio atrasado');
  assert.equal(stateEl().hidden, true);
});

test('Tentar de novo volta ao carregando, chama o host e o erro vira toast', async () => {
  reset();
  ggb.activateGeogebra();
  readyCb({ok: false});
  const antesRetry = shows.length;
  await retryEl().onclick();
  assert.equal(retryCalls, 1);
  assert.equal(shows.length, antesRetry + 1, 'o retry já manda o retângulo coberto para a view');
  assert.equal(shows.at(-1).covered, true, 'voltou ao carregando: view coberta de novo');
  assert.equal(titleEl().textContent, 'Carregando o GeoGebra…');
  assert.equal(retryEl().hidden, true);
  readyCb({ok: false});
  retryError = new Error('o host não respondeu');
  await retryEl().onclick();
  assert.match(toastText(), /o host não respondeu/, 'a recusa do host aparece para o aluno');
});

test('trocar o idioma repinta o estado visível do miolo', async () => {
  reset();
  ggb.activateGeogebra();
  readyCb({ok: false});
  noteEl().hidden = false;
  const boardsAntes = boardCalls;
  setUiLanguage('en');
  try {
    assert.equal(titleEl().textContent, 'GeoGebra did not load');
    assert.equal(noteEl().hidden, true, 'a barra volta a esconder o aviso repetido ao repintar');
    assert.ok(boardCalls > boardsAntes, 'o quadro do tutor é reconsultado');
  } finally {
    setUiLanguage('pt-BR');
  }
});

test('estado escondido (pronto) não repinta texto algum na troca de idioma', async () => {
  reset();
  ggb.activateGeogebra();
  readyCb({ok: false});
  readyCb({ok: true});
  assert.equal(stateEl().hidden, true);
  setUiLanguage('en');
  try {
    assert.equal(titleEl().textContent, 'O GeoGebra não carregou', 'escondido, o miolo não é retocado');
  } finally {
    setUiLanguage('pt-BR');
  }
});

test('anúncio nulo do host vale como falha', async () => {
  reset();
  ggb.activateGeogebra();
  readyCb(null);
  assert.equal(titleEl().textContent, 'O GeoGebra não carregou');
  assert.equal(retryEl().hidden, false);
});

test('documento novo (reload) volta ao carregando até o pronto deste documento', async () => {
  reset();
  ggb.activateGeogebra();
  readyCb({ok: true});
  assert.equal(stateEl().hidden, true, 'pronto antes do reload');
  const antes = shows.length;
  loadingCb();
  assert.equal(stateEl().hidden, false, 'reload: o miolo volta a mostrar o carregando');
  assert.equal(titleEl().textContent, 'Carregando o GeoGebra…');
  assert.equal(retryEl().hidden, true, 'carregando de novo, sem botão de retry');
  assert.equal(shows.length, antes + 1, 'o reload manda o retângulo coberto na hora');
  assert.equal(shows.at(-1).covered, true, 'reload: a view fica coberta até o applet ficar pronto');
  readyCb({ok: true});
  assert.equal(stateEl().hidden, true, 'o pronto do documento novo limpa o carregando');
  assert.equal(shows.at(-1).covered, false, 'pronto de novo: a view descobre');
});

test('aviso de carga sem a aba aberta não acorda o miolo', async () => {
  reset();
  loadingCb();
  assert.equal(stateEl().hidden, true, 'fechada, a carga de fundo não mostra o estado');
  assert.equal(shows.length, 0);
});

test('quadro do tutor: voltar aparece com a contagem e o aviso toma a barra', async () => {
  reset();
  ggb.activateGeogebra();
  readyCb({ok: true});
  boardStatus = {canGoBack: true, kept: 2, note: message('ggb.bar.loading')};
  setUiLanguage('en');
  try {
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    const back = el('#ggb-back');
    assert.equal(back.hidden, false, 'com construção guardada, o voltar aparece');
    assert.match(back.title, /2/, 'o título do voltar traz a contagem');
    assert.equal(noteEl().textContent, 'Loading GeoGebra…');
    assert.equal(noteEl().hidden, false, 'pronto: o aviso do quadro fica visível na barra');
    assert.equal(hintEl().hidden, true, 'com aviso na barra, a dica estática sai de cena');
  } finally {
    boardStatus = null;
    setUiLanguage('pt-BR');
  }
});

test('pronto depois da falha descobre a view', async () => {
  reset();
  ggb.activateGeogebra();
  readyCb({ok: false});
  const antes = shows.length;
  readyCb({ok: true});
  assert.equal(stateEl().hidden, true);
  assert.equal(shows.length, antes + 1);
  assert.equal(shows.at(-1).covered, false);
});

test('sobreposição aberta cobre a view mesmo pronta; sem área, cobre sem retângulo', async () => {
  reset();
  ggb.activateGeogebra();
  readyCb({ok: true});
  overlayOpen = true;
  await ggb.sendGgbRect();
  assert.equal(shows.at(-1).covered, true, 'diálogo aberto: view coberta');
  overlayOpen = false;
  references.getBoundingClientRect = () => ({left: 0, top: 0, width: 0, height: 0});
  await ggb.sendGgbRect();
  const show = shows.at(-1);
  assert.equal(show.covered, true);
  assert.equal('rect' in show, false, 'sem área o retângulo guardado não vai');
});

test('congelar guarda o quadro e descongelar devolve a view no lugar', async () => {
  reset();
  ggb.activateGeogebra();
  readyCb({ok: true});
  const antesFilhos = references.children.length;
  await ggb.freezeGgbView();
  assert.ok(references.children.length > antesFilhos, 'o quadro sai em imagem e fica sobre o miolo antes de cobrir');
  const antes = shows.length;
  await ggb.sendGgbRect();
  assert.equal(shows.length, antes, 'congelado, o retângulo não vaza para a view');
  await ggb.thawGgbView();
  await ggb.sendGgbRect();
  assert.equal(shows.at(-1).visible, true, 'descongelado, a view volta a aparecer');
});
