/* Bolha da mensagem (#546): o stream nasce mudo (aria-live off) e a pintura
   final solta o mudo uma vez só; hora e modelo da resposta; rótulo acessível
   da página marcada. Rodar:
   node --test --test-force-exit tests/chat-message-view.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';

const {window, document} = installDom();
window.getSelection = () => ({isCollapsed: true, rangeCount: 0});
/* O shim não tem `title` sincronizado com o atributo — a linha de
   metadados escreve a propriedade e remove o atributo. */
const originalCreateElement = document.createElement;
document.createElement = (tag) => {
  const el = originalCreateElement(tag);
  let titleText = '';
  Object.defineProperty(el, 'title', {
    configurable: true,
    get: () => titleText,
    set: (value) => { titleText = String(value); if (value) el.setAttribute('title', titleText); },
  });
  return el;
};
const {updateMessage, setMessageTime, setMessageModel, markedPageAlt} = await import('../src/chat/chat-message-view.mjs');
const {turnState} = await import('../src/chat/chat-turn-state.mjs');

/* Lote de histórico: sem medir layout nem rolar a cada pintura. */
turnState.historyStick = {};

function fakeBubble({isUser = false} = {}) {
  const body = document.createElement('div');
  const attrs = new Map();
  const el = {
    dataset: {},
    _files: [],
    _imageSources: [],
    _notebooks: [],
    classList: {contains: (name) => isUser && name === 'user'},
    querySelector: (selector) => (selector === '.body' ? body : null),
    setAttribute: (name, value) => { attrs.set(name, String(value)); },
    removeAttribute: (name) => { attrs.delete(name); },
    getAttribute: (name) => attrs.get(name) ?? null,
  };
  el._body = body;
  el._attrs = attrs;
  return el;
}

/* A pintura completa (markup/DOMPurify) exige DOM real e não roda no shim
   de Node; o estado que `updateMessage` assenta antes dela é o comportamento
   sob teste aqui — a pintura em si é coberta pelos testes de janela. */
function paintFinal(el, text) {
  try {
    updateMessage(el, text, [], false);
  } catch { /* DOMPurify sem DOM real: o estado já assentou antes da pintura */ }
}

test('stream vivo liga o mudo uma vez e agenda uma pintura só', () => {
  const el = fakeBubble();
  updateMessage(el, 'primeiro pedaço', [], true);
  assert.equal(el._raw, 'primeiro pedaço');
  assert.equal(el._streamingLive, true);
  assert.equal(el.getAttribute('aria-live'), 'off', 'descendente cala a região polite');
  const scheduled = el._tick;
  assert.ok(scheduled, 'a pintura viva fica agendada');
  updateMessage(el, 'segundo pedaço', [], true);
  assert.equal(el._tick, scheduled, 'segundo delta não agenda outra');
  assert.equal(el._live, 'segundo pedaço', 'o texto vivo é o último delta');
  clearTimeout(scheduled);
});

test('pintura final solta o mudo, cancela o agendamento e guarda o texto cru', () => {
  const el = fakeBubble();
  updateMessage(el, 'começo', [], true);
  const scheduled = el._tick;
  const cleared = [];
  const realClearTimeout = globalThis.clearTimeout;
  globalThis.clearTimeout = (handle) => { cleared.push(handle); return realClearTimeout(handle); };
  try {
    paintFinal(el, 'resposta completa');
  } finally {
    globalThis.clearTimeout = realClearTimeout;
  }
  assert.ok(cleared.includes(scheduled), 'o agendamento vivo é cancelado');
  assert.equal(el._tick, 0);
  assert.equal(el._streamingLive, false, 'o mudo cai antes da repintura final');
  assert.equal(el.getAttribute('aria-live'), null, 'a região volta a anunciar uma vez');
  assert.equal(el._raw, 'resposta completa');
});

test('pintura final sem stream não inventa mudo nem apaga o cru com texto nulo', () => {
  const el = fakeBubble();
  paintFinal(el, 'chegou pronta');
  assert.ok(!el._streamingLive, 'nunca esteve muda');
  assert.equal(el.getAttribute('aria-live'), null);
  assert.equal(el._raw, 'chegou pronta');
  paintFinal(el, null);
  assert.equal(el._raw, 'chegou pronta', 'texto nulo não substitui o cru guardado');
});

function fakeTimedBubble({isUser = false} = {}) {
  const actions = {
    child: null,
    querySelector: (selector) => (selector === '.message-time' ? actions.child : null),
    prepend(child) { actions.child = child; },
  };
  const el = {
    classList: {contains: (name) => isUser && name === 'user'},
    querySelector: (selector) => (selector === '.message-actions' ? actions : null),
  };
  return {el, actions};
}

test('hora da resposta: carimbo válido aparece, inválido vale zero', () => {
  const {el, actions} = fakeTimedBubble();
  setMessageTime(el, Date.now());
  assert.ok(el._time > 0);
  assert.ok(actions.child, 'a linha de metadados nasce');
  assert.match(actions.child.textContent, /\d/, 'o relógio aparece na linha');
  for (const bad of [0, -5, Number.NaN, 'abc', undefined]) {
    const other = fakeTimedBubble();
    setMessageTime(other.el, bad);
    assert.equal(other.el._time, 0, String(bad));
    assert.equal(other.actions.child, null, 'sem hora nem modelo a linha não nasce');
  }
  setMessageTime(null, Date.now());
});

test('modelo da resposta: nome curto aparece, completo vai para o title', () => {
  const {el, actions} = fakeTimedBubble();
  setMessageTime(el, Date.now());
  setMessageModel(el, 'provedor/modelo-x', 'Modelo X');
  assert.equal(el._model, 'provedor/modelo-x');
  assert.equal(el._modelName, 'Modelo X');
  assert.match(actions.child.textContent, /Modelo X/);
  assert.equal(actions.child.getAttribute('title'), 'provedor/modelo-x');
  setMessageModel(el, 'provedor/modelo-x');
  assert.equal(el._modelName, 'provedor/modelo-x', 'sem nome curto o completo aparece');
  setMessageModel(el, 42);
  assert.equal(el._model, '', 'modelo que não é texto não aparece');
  assert.equal(actions.child.getAttribute('title'), null, 'sem modelo o title sai');
});

test('bolha do aluno não ganha hora nem modelo', () => {
  const {el, actions} = fakeTimedBubble({isUser: true});
  setMessageTime(el, Date.now());
  setMessageModel(el, 'provedor/modelo-x', 'Modelo X');
  assert.ok(el._time > 0, 'o carimbo é guardado');
  assert.equal(actions.child, null, 'a linha do aluno não é pintada');
});

test('página marcada: número e arquivo no rótulo; sem marca, rótulo vazio', () => {
  assert.match(markedPageAlt('mesa-pdf-mark:3:Aula.pdf'), /3/);
  assert.match(markedPageAlt('mesa-pdf-mark:3:Aula.pdf'), /Aula\.pdf/);
  const noFile = markedPageAlt('mesa-pdf-mark:7:');
  assert.match(noFile, /7/);
  assert.doesNotMatch(noFile, /Aula/);
  assert.equal(markedPageAlt('source-comum'), '');
  assert.equal(markedPageAlt(''), '');
  assert.equal(markedPageAlt(null), '');
  assert.equal(markedPageAlt(undefined), '');
});
