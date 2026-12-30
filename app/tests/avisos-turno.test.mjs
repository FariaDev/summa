// Avisos de fim de resposta: título com a matéria, frase fixa e destino do clique.
import test from 'node:test';
import assert from 'node:assert/strict';

const avisos = [];
/** @type {Record<string, (dado: any) => void>} */
const ouvintes = {};
let emFoco = false;

globalThis.document = /** @type {any} */ ({
  readyState: 'complete', visibilityState: 'visible', hasFocus: () => emFoco,
  querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {},
});
let comSom = false;
globalThis.localStorage = /** @type {any} */ ({getItem: () => JSON.stringify({sound: comSom, notify: true, focused: false}), setItem: () => {}});
const notas = [];
const parametro = () => ({setValueAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {}, cancelScheduledValues: () => {}});
class Audio {
  state = 'running'; currentTime = 0; destination = {};
  createOscillator() { return {frequency: {setValueAtTime: (f) => notas.push(f)}, connect: () => {}, start: () => {}, stop: () => {}, addEventListener: () => {}}; }
  createGain() { return {gain: parametro(), connect: () => {}}; }
}
const janela = new EventTarget();
globalThis.window = /** @type {any} */ (janela);
/** @type {any} */ (janela).AudioContext = Audio;
/** @type {any} */ (janela).desk = {
  testMode: async () => false,
  onEvent: (fn) => { ouvintes.tutor = fn; },
  onSidechatEvent: (fn) => { ouvintes.lateral = fn; },
  notify: async (aviso) => { avisos.push(aviso); return true; },
  badge: async () => {},
};

const {init, setNotifyHost, noticeText} = await import('../casca-real/src/notify.mjs');
setNotifyHost({context: () => ({course: 'calculo', name: 'Cálculo', session: 's1'}), open: async () => {}});
await init();

const emitir = (...eventos) => { avisos.length = 0; for (const e of eventos) ouvintes.tutor(e); return avisos; };

test('resposta pronta leva a matéria no título e o destino da conversa', () => {
  const [aviso, ...resto] = emitir({type: 'agent_start'}, {type: 'agent_settled'});
  assert.equal(resto.length, 0);
  assert.match(aviso.title, /^Cálculo: /);
  assert.deepEqual(aviso.destination, {kind: 'tutor', course: 'calculo', session: 's1'});
});

test('erro avisa uma vez só, com a frase do tutor', () => {
  const lista = emitir({type: 'agent_start'}, {type: 'desk_error', message: '\\frac{cru}'}, {type: 'agent_settled', isError: true});
  assert.equal(lista.length, 1);
  assert.deepEqual({title: lista[0].title, body: lista[0].body}, noticeText('Cálculo', true));
  assert.doesNotMatch(lista[0].body, /frac/);
});

test('erro que não encerra o turno não avisa; o fecho com erro avisa', () => {
  assert.equal(emitir({type: 'agent_start'}, {type: 'desk_error', fatal: false}).length, 0);
  assert.equal(emitir({type: 'agent_settled', isError: true})[0].body, noticeText('Cálculo', true).body);
});

test('quem parou a resposta não recebe aviso', () => {
  assert.equal(emitir({type: 'agent_start'}, {type: 'agent_settled', cancelled: true}).length, 0);
});

test('com a janela em foco, nada', () => {
  emFoco = true;
  assert.equal(emitir({type: 'agent_start'}, {type: 'agent_settled'}).length, 0);
  emFoco = false;
});

test('conversa à parte e livro também avisam', () => {
  avisos.length = 0;
  ouvintes.lateral({id: 'a', event: {type: 'agent_start'}});
  ouvintes.lateral({id: 'a', event: {type: 'agent_settled'}});
  janela.dispatchEvent(new CustomEvent('desk-book-turn-end', {detail: {id: 'l1', title: 'Geometria analítica', broke: false}}));
  assert.deepEqual(avisos.map((a) => a.destination), [{kind: 'side', course: 'calculo', session: 's1'}, {kind: 'book', book: 'l1'}]);
  assert.match(avisos[1].title, /^Geometria analítica: /);
});

test('o som de resposta pronta sobe e o de erro desce, mais grave', () => {
  comSom = true;
  notas.length = 0;
  emitir({type: 'agent_start'}, {type: 'agent_settled'});
  assert.deepEqual(notas, [523, 698]);
  notas.length = 0;
  emitir({type: 'agent_start'}, {type: 'agent_settled', isError: true});
  assert.deepEqual(notas, [440, 330]);
  comSom = false;
});

test('título longo é cortado; sem matéria, o nome do app', () => {
  assert.ok(noticeText('x'.repeat(200), false).title.length < 70);
  assert.match(noticeText('', false).title, /^Summa: /);
});
