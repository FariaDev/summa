// @ts-check
/* ⌘⇧T: a aba fechada volta na posição e na página em que estava; repetir volta
   à anterior, até dez; arquivo que sumiu é pulado. Roda o `tabs.mjs` inteiro,
   com os leitores e o disco de mentira e a regra de verdade. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as fechadas from '../casca-real/src/closed-tabs.mjs';
import * as modelo from '../casca-real/src/tabs-model.mjs';

const A = '/m/Lista 3.pdf', B = '/m/Apostila.pdf', C = '/m/Prova.pdf';
const fonte = readFileSync(new URL('../casca-real/src/tabs.mjs', import.meta.url), 'utf8')
  .replaceAll('\r\n', '\n').replace(/^import [\s\S]*?;\n/gm, '').replaceAll(/^export /gm, '');
let materias = 0;

function montar(paths = [A, B, C]) {
  const materia = `materia-${materias += 1}`;
  const memoria = new Map(), sumidos = new Set();
  /** @type {any} */
  const S = {panels: [], refVisible: false, currentCourseId: materia, library: []};
  const window = {dispatchEvent() {}, desk: {pdfExists: async (/** @type {string} */ p) => !sumidos.has(p)}};
  const deps = {
    ...modelo, ...fechadas, S, $: () => null, save: () => {}, toast: () => {}, icon: () => '', LANGUAGE_EVENT: 'x',
    t: (/** @type {string} */ chave) => chave, pdfMemory: memoria, rememberPdfReader: () => {},
    pdfPaperChosenDark: () => false, createMaterialPicker: () => null, formOpen: () => false, toggleReferencePanel: () => {}, setBeside: () => {},
    menuStep: () => null, xournalMenuAvailable: () => false, window, document: {},
  };
  const abas = new Function(...Object.keys(deps), `${fonte}\nreturn {beginTabs, activeTab, showPdf, readerLoads, closeTab, reopenTab, tabsSnapshot};`)(...Object.values(deps));
  const leitor = {
    path: paths[0], page: 1,
    keepPlace() { if (this.path) memoria.set(this.path, {page: this.page}); },
    async load(/** @type {string} */ novo) {
      this.keepPlace();
      const lugar = memoria.get(novo)?.page ?? 1, antes = this.path;
      this.path = novo;
      abas.readerLoads(this, antes);
      this.page = lugar;
    },
    clear() { this.keepPlace(); this.path = null; },
  };
  S.panels = [leitor];
  abas.beginTabs(paths.map(modelo.pdfTabId), modelo.pdfTabId(paths[0]));
  const tira = () => abas.tabsSnapshot().order.map(modelo.tabPdfPath);
  return {abas, S, leitor, memoria, sumidos, tira, materia};
}

test('a aba volta na posição e na página em que estava', async () => {
  const {abas, leitor, memoria, tira} = montar();
  abas.showPdf(B);
  leitor.page = 42;
  await abas.closeTab(modelo.pdfTabId(B));
  assert.deepEqual(tira(), [A, C]);
  memoria.clear(); // a troca de matéria zera a memória dos leitores
  assert.equal(await abas.reopenTab(), true);
  assert.deepEqual([tira(), leitor.path, leitor.page], [[A, B, C], B, 42]);
});

test('repetir reabre a anterior, e sem nada fechado não faz nada', async () => {
  const {abas, tira} = montar();
  await abas.closeTab(modelo.pdfTabId(A));
  await abas.closeTab(modelo.pdfTabId(C));
  assert.deepEqual(tira(), [B]);
  await Promise.all([abas.reopenTab(), abas.reopenTab()]);
  assert.deepEqual(tira(), [A, B, C]);
  assert.equal(await abas.reopenTab(), false);
});

test('arquivo que sumiu do disco é pulado em silêncio', async () => {
  const {abas, sumidos, tira} = montar();
  await abas.closeTab(modelo.pdfTabId(A));
  await abas.closeTab(modelo.pdfTabId(B));
  sumidos.add(B);
  assert.equal(await abas.reopenTab(), true);
  assert.deepEqual(tira(), [A, C]);
  assert.equal(await abas.reopenTab(), false);
});

test('cabem as dez últimas', async () => {
  const paths = Array.from({length: 12}, (_, i) => `/m/${i}.pdf`);
  const {abas, tira} = montar(paths);
  for (const path of paths.slice(0, 11)) await abas.closeTab(modelo.pdfTabId(path));
  let voltas = 0;
  while (await abas.reopenTab()) voltas += 1;
  assert.equal(voltas, 10);
  assert.ok(!tira().includes(paths[0]), 'a mais antiga saiu da pilha');
});

test('cada matéria tem as suas, e elas seguem lá ao voltar', async () => {
  const {abas, S, tira, materia} = montar();
  await abas.closeTab(modelo.pdfTabId(C));
  S.currentCourseId = 'outra';
  assert.equal(await abas.reopenTab(), false);
  S.currentCourseId = materia;
  abas.beginTabs([A, B].map(modelo.pdfTabId), modelo.pdfTabId(A));
  assert.equal(await abas.reopenTab(), true);
  assert.deepEqual(tira(), [A, B, C]);
});
