/* Abas do cabeçalho (#546): Home/End e as setas do tablist focam a aba certa
   e atalhos ⌘1–9 contam só as matérias visíveis. Rodar:
   node --test --test-force-exit tests/header-tabs.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';

const dom = installDom();
const {document} = dom;
const {S} = await import('../src/state.mjs');
const headerTabs = await import('../src/header-tabs.mjs');

const originalQuerySelectorAll = document.querySelectorAll;

function fakeTab(id, {active = false, visible = true} = {}) {
  const tab = {
    dataset: {id},
    disabled: false,
    focused: 0,
    classList: {contains: (name) => active && name === 'active'},
    getClientRects: () => (visible ? [{}] : []),
    focus() { tab.focused += 1; document.activeElement = tab; },
  };
  return tab;
}

function installTabs(tabs) {
  document.querySelectorAll = (selector) => (selector.includes('button[role="tab"]') ? tabs : originalQuerySelectorAll(selector));
  document.activeElement = document.body;
  /* Aba escondida nas preferências: selectTab sai cedo e o teste observa só o foco. */
  S.appConfig = {desk: {geogebraTab: false}};
  S.ggbActive = false;
  S.reviewActive = false;
}

test('Home foca a primeira aba e End foca a última, sem focar as outras', () => {
  const first = fakeTab('geogebra');
  const middle = fakeTab('geogebra');
  const last = fakeTab('geogebra');
  installTabs([first, middle, last]);
  headerTabs.focusEdgeTab('first');
  assert.equal(first.focused, 1, 'Home foca a primeira');
  assert.equal(middle.focused, 0);
  assert.equal(last.focused, 0);
  headerTabs.focusEdgeTab('last');
  assert.equal(last.focused, 1, 'End foca a última');
  assert.equal(first.focused, 1, 'End não refoca a primeira');
});

test('sem abas, Home e End não focam nada e não quebram', () => {
  installTabs([]);
  headerTabs.focusEdgeTab('first');
  headerTabs.focusEdgeTab('last');
  assert.equal(document.activeElement, document.body);
});

test('as setas andam a partir da aba focada e envolvem as pontas', () => {
  const first = fakeTab('geogebra');
  const middle = fakeTab('geogebra');
  const last = fakeTab('geogebra');
  installTabs([first, middle, last]);
  document.activeElement = middle;
  headerTabs.moveTabFocus(1);
  assert.equal(last.focused, 1, '→ avança da focada');
  document.activeElement = last;
  headerTabs.moveTabFocus(1);
  assert.equal(first.focused, 1, '→ da última volta à primeira');
  document.activeElement = first;
  headerTabs.moveTabFocus(-1);
  assert.equal(last.focused, 2, '← da primeira volta à última');
});

test('sem aba focada a seta anda a partir da primeira', () => {
  const first = fakeTab('geogebra');
  const middle = fakeTab('geogebra');
  installTabs([first, middle]);
  headerTabs.moveTabFocus(1);
  assert.equal(middle.focused, 1, '→ sem foco conhecido cai na segunda');
});

test('as abas numeradas são só as visíveis, na ordem da barra', () => {
  const hidden = fakeTab('mat-hidden', {visible: false});
  const one = fakeTab('mat-1');
  const two = fakeTab('mat-2');
  installTabs([hidden, one, two]);
  assert.deepEqual(headerTabs.numberedTabs().map((tab) => tab.dataset.id), ['mat-1', 'mat-2']);
});

test('⌘1 é a primeira matéria: a aba Livre não ocupa número', () => {
  const free = fakeTab('mesa-free');
  const one = fakeTab('mat-1');
  const two = fakeTab('mat-2');
  installTabs([free, one, two]);
  assert.equal(headerTabs.digitTab(1), one);
  assert.equal(headerTabs.digitTab(2), two);
  assert.equal(headerTabs.digitTab(3), undefined, 'número além do fim não abre nada');
  assert.equal(headerTabs.digitTab(9), undefined);
});

test('a lista de matérias das abas volta como foi entregue', () => {
  const courses = [{id: 'mat-1', name: 'Cálculo'}, {id: 'mesa-free', name: 'Livre'}];
  headerTabs.setTabsCourses(courses);
  assert.equal(headerTabs.getTabsCourses(), courses);
});
