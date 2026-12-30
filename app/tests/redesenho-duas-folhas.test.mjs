// @ts-check
/* Dois PDFs lado a lado: qual folha está em foco, trocar o PDF pelo nome da
   folha e a aba que leva a cor. Roda o `tabs.mjs` inteiro, com os leitores e a
   tela de mentira. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as modelo from '../casca-real/src/tabs-model.mjs';

const A = '/m/Lista 3.pdf', B = '/m/Apostila.pdf', C = '/m/Prova.pdf';
const fonte = readFileSync(new URL('../casca-real/src/tabs.mjs', import.meta.url), 'utf8')
  .replaceAll('\r\n', '\n').replace(/^import [\s\S]*?;\n/gm, '').replaceAll(/^export /gm, '');

function montar({lado = true} = {}) {
  const memoria = new Map();
  /** @type {any} */
  const S = {panels: [], refVisible: lado, library: [A, B, C].map((path) => ({path, name: path.split('/').at(-1)}))};
  const deps = {
    ...modelo, S, $: () => null, save: () => {}, toast: () => {}, icon: () => '', LANGUAGE_EVENT: 'x',
    t: (/** @type {string} */ chave, /** @type {any} */ v) => `${chave} ${v?.name ?? ''}`, pdfMemory: memoria, rememberPdfReader: () => {},
    pdfPaperChosenDark: () => false, createMaterialPicker: () => null, formOpen: () => lado, toggleReferencePanel: () => {}, setBeside: () => {},
    menuStep: () => null, xournalMenuAvailable: () => false, window: {dispatchEvent() {}}, document: {},
  };
  const abas = new Function(...Object.keys(deps), `${fonte}\nreturn {beginTabs, activeTab, showPdf, showInReader, readerFocused, readerLoads, tabsSnapshot, faceOf, toggleBeside};`)(...Object.values(deps));
  /** O `load` do leitor na mesma ordem do real: guarda o seu, lê a memória, avisa a tira. */
  const leitor = (/** @type {string} */ path, /** @type {number} */ page) => {
    const este = {path, page,
      keepPlace() { memoria.set(este.path, este.page); },
      async load(/** @type {string} */ novo) {
        este.keepPlace();
        const lugar = memoria.get(novo) ?? 1, antes = este.path;
        este.path = novo;
        abas.readerLoads(este, antes);
        este.page = lugar;
      }};
    return este;
  };
  S.panels = [leitor(A, 3), leitor(B, 7)];
  abas.beginTabs([A, B, C].map(modelo.pdfTabId), modelo.pdfTabId(A));
  return {abas, S, estado: () => S.panels.map((/** @type {any} */ p) => [p.path, p.page])};
}
const ativa = (/** @type {any} */ abas) => modelo.tabPdfPath(abas.activeTab());

test('a aba em foco é a da última folha usada, e o foco não mexe nos PDFs', () => {
  const {abas, S, estado} = montar();
  assert.equal(ativa(abas), A);
  abas.readerFocused(S.panels[1]);
  assert.equal(ativa(abas), B);
  abas.showPdf(A);
  assert.equal(ativa(abas), A, 'clicar na aba de uma folha à vista só passa o foco');
  assert.deepEqual(estado(), [[A, 3], [B, 7]]);
  assert.deepEqual(Object.keys(abas.tabsSnapshot()), ['order', 'active', 'beside'], 'o formato salvo não muda');
});

test('aba fora de vista abre na folha em foco', () => {
  const {abas, S, estado} = montar();
  abas.readerFocused(S.panels[1]);
  abas.showPdf(C);
  assert.deepEqual(estado(), [[A, 3], [C, 1]]);
  assert.equal(ativa(abas), C);
});

test('escolher o PDF da outra folha troca os dois de lado, cada um na página dele', () => {
  const {abas, S, estado} = montar();
  abas.showInReader(S.panels[0], B);
  assert.deepEqual(estado(), [[B, 7], [A, 3]]);
  assert.equal(ativa(abas), B, 'o foco fica na folha em que se escolheu');
  abas.showInReader(S.panels[1], B);
  assert.deepEqual(estado(), [[A, 3], [B, 7]]);
});

test('escolher o PDF que já está na folha não troca nada', () => {
  const {abas, S, estado} = montar();
  abas.showInReader(S.panels[1], B);
  assert.deepEqual(estado(), [[A, 3], [B, 7]]);
});

test('o nome da folha é o da aba, sem a extensão', () => {
  assert.equal(montar().abas.faceOf(modelo.pdfTabId(A)).name, 'Lista 3');
});

test('com uma folha só, a aba aberta é sempre a do primeiro leitor', () => {
  const {abas, S} = montar({lado: false});
  abas.readerFocused(S.panels[1]);
  assert.equal(ativa(abas), A);
  abas.showPdf(C);
  assert.equal(S.panels[0].path, C);
});

test('"Só este PDF" deixa a folha em que se clicou, na página dela', () => {
  const {abas, S, estado} = montar();
  abas.toggleBeside(S.panels[1]);
  assert.deepEqual(estado(), [[B, 7], [A, 3]], 'a da direita passa para o primeiro lugar, que é o que fica');
  abas.toggleBeside(S.panels[0]);
  assert.deepEqual(estado(), [[B, 7], [A, 3]], 'a da esquerda já está no lugar');
});
