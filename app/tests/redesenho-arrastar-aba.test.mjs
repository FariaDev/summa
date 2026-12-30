// @ts-check
/* Arrastar a aba para um lado da folha: a metade certa, os dois PDFs lado a
   lado e cada um na página dele. Roda o `tabs.mjs` inteiro com a regra de
   verdade e os leitores de mentira. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import sideCore from '../casca-real/src/generated/sidedrop.core.js';
import {sideAt} from '../casca-real/src/tab-drag.mjs';
import * as modelo from '../casca-real/src/tabs-model.mjs';

const A = '/m/Lista 3.pdf', B = '/m/Apostila.pdf', C = '/m/Prova.pdf';
const fonte = readFileSync(new URL('../casca-real/src/tabs.mjs', import.meta.url), 'utf8')
  .replaceAll('\r\n', '\n').replace(/^import [\s\S]*?;\n/gm, '').replaceAll(/^export /gm, '');

function montar({lado = false, paths = [A, B, C], cabem = true} = {}) {
  const memoria = new Map();
  /** @type {any} */
  const S = {panels: [], refVisible: lado, currentCourseId: 'fis', library: []};
  const deps = {
    ...modelo, S, $: () => null, save: () => {}, toast: () => {}, icon: () => '', LANGUAGE_EVENT: 'x',
    t: (/** @type {string} */ chave) => chave, pdfMemory: memoria, rememberPdfReader: () => {},
    pdfPaperChosenDark: () => false, createMaterialPicker: () => null, formOpen: () => S.refVisible, toggleReferencePanel: () => {},
    setBeside: (/** @type {boolean} */ on) => { S.refVisible = on; }, roomForTwo: () => cabem, sideCore,
    menuStep: () => null, xournalMenuAvailable: () => false, window: {dispatchEvent() {}}, document: {},
  };
  const abas = new Function(...Object.keys(deps), `${fonte}\nreturn {beginTabs, activeTab, readerLoads, dropBeside, tabsSnapshot};`)(...Object.values(deps));
  const leitor = (/** @type {string|null} */ path, /** @type {number} */ page) => ({
    path, page,
    keepPlace() { if (this.path) memoria.set(this.path, this.page); },
    async load(/** @type {string} */ novo) {
      this.keepPlace();
      const lugar = memoria.get(novo) ?? 1, antes = this.path;
      this.path = novo;
      abas.readerLoads(this, antes);
      this.page = lugar;
    },
    clear() { this.path = null; },
  });
  S.panels = [leitor(paths[0], 3), leitor(lado ? paths[1] : null, lado ? 7 : 1)];
  abas.beginTabs(paths.map(modelo.pdfTabId), modelo.pdfTabId(paths[0]));
  const folhas = () => S.panels.map((/** @type {any} */ p) => [p.path, p.page]);
  return {abas, S, folhas};
}
const soltar = (/** @type {any} */ abas, /** @type {string} */ path, /** @type {boolean} */ direita) => abas.dropBeside(modelo.pdfTabId(path), direita);

test('a metade sob o ponteiro, e nada fora da folha', () => {
  const folha = {left: 100, top: 50, right: 300, bottom: 250};
  assert.deepEqual([sideAt(150, 100, folha), sideAt(250, 100, folha), sideAt(90, 100, folha), sideAt(150, 10, folha)], ['left', 'right', null, null]);
});

test('soltar à direita abre os dois, e a aberta fica à esquerda na página dela', () => {
  const {abas, S, folhas} = montar();
  soltar(abas, B, true);
  assert.equal(S.refVisible, true);
  assert.deepEqual(folhas(), [[A, 3], [B, 1]]);
  assert.equal(abas.activeTab(), modelo.pdfTabId(B));
});

test('soltar à esquerda manda a aberta para a direita sem perder a página', () => {
  const {abas, folhas} = montar();
  soltar(abas, B, false);
  assert.deepEqual(folhas(), [[B, 1], [A, 3]]);
});

test('com dois lados, o outro fica; o que já está à vista troca de lugar', () => {
  const {abas, folhas} = montar({lado: true});
  soltar(abas, C, false);
  assert.deepEqual(folhas(), [[C, 1], [B, 7]]);
  soltar(abas, C, true);
  assert.deepEqual(folhas(), [[B, 7], [C, 1]]);
});

test('arrastar a própria aba aberta traz outra para o lado que sobra, sem fechar nenhuma', () => {
  const {abas, folhas} = montar();
  soltar(abas, A, true);
  assert.deepEqual(folhas(), [[B, 1], [A, 3]]);
  assert.equal(abas.tabsSnapshot().order.length, 3);
});

test('um PDF só, ou janela estreita, não faz nada', () => {
  for (const opcoes of [{paths: [A]}, {cabem: false}]) {
    const {abas, S, folhas} = montar(opcoes);
    const antes = folhas();
    soltar(abas, A, true);
    assert.deepEqual([S.refVisible, folhas()], [false, antes]);
  }
});
