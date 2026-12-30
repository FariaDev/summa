// @ts-check
/* Fatia 4 do redesenho: tudo em abas. A migração do estado da 1.5.3 e a ida e
   volta do que é salvo (`redesign/PLANO.md`, "Fatia 4: as abas e o estado salvo"). */
import assert from 'node:assert/strict';
import test from 'node:test';
import {MAX_PDF_TABS, pdfTabId, restoreTabs, sanitizeTabs} from '../casca-real/src/tabs-model.mjs';
import {aplicarCursoDoRestauroFiel, normalizarEstadoAoGravar, sanitizarEstadoCurso} from '../casca-real/estado-shim.mjs';

const A = '/m/Lista 3.pdf', B = '/m/Formulário.pdf', C = '/m/Prova.pdf';
const pdf = (/** @type {string} */ path, resto = {}) => ({path, page: 4, zoom: 1.2, rotation: 90, scrollX: 3, scrollY: 900, invert: false, minimized: false, ...resto});
const abas = (/** @type {string[]} */ ...paths) => paths.map(pdfTabId);

test('1.5.3 com os dois leitores à vista vira duas abas lado a lado, com página e zoom', () => {
  const r = restoreTabs({pdfs: [pdf(A), pdf(B)], secondVisible: true});
  assert.deepEqual(r.order, abas(A, B));
  assert.equal(r.beside, true);
  assert.equal(r.active, pdfTabId(A));
  assert.deepEqual(r.pdfs, [pdf(A), pdf(B)]);
});

test('1.5.3 com o segundo escondido abre só o primeiro, e o segundo continua numa aba', () => {
  const r = restoreTabs({pdfs: [pdf(A), pdf(B)], secondVisible: false});
  assert.deepEqual([r.order, r.beside, r.active], [abas(A, B), false, pdfTabId(A)]);
});

test('1.5.3 com o primeiro recolhido na faixa abre o segundo no primeiro leitor', () => {
  const r = restoreTabs({pdfs: [pdf(A, {minimized: true}), pdf(B)], secondVisible: true});
  assert.deepEqual([r.beside, r.active], [false, pdfTabId(B)]);
  assert.deepEqual(r.pdfs.map((p) => p.path), [B, A]);
  assert.deepEqual(r.order, abas(A, B), 'a ordem da tira não muda');
});

test('matéria nunca aberta: os PDFs que o app escolhia, uma aba de cada vez', () => {
  const r = restoreTabs({pdfs: [], preferred: [A, B], secondVisible: true});
  assert.deepEqual([r.order, r.beside, r.active], [abas(A, B), false, pdfTabId(A)]);
  assert.deepEqual(restoreTabs({pdfs: [], preferred: [null, null]}), {pdfs: [], order: [], active: '', beside: false});
});

test('segundo lugar vazio na 1.5.3 continua recebendo o PDF que o app escolhia', () => {
  const r = restoreTabs({pdfs: [pdf(A), {path: null}], preferred: [A, B], secondVisible: true});
  assert.deepEqual(r.pdfs.map((p) => p.path), [A, B]);
});

test('o mesmo PDF nos dois leitores vira uma aba só', () => {
  const r = restoreTabs({pdfs: [pdf(A), pdf(A)], secondVisible: true});
  assert.deepEqual([r.order, r.beside], [abas(A), false]);
});

test('estado novo: a lista de PDFs manda, e o resto de `tabs` só ordena', () => {
  const tabs = {order: ['review', pdfTabId(C), pdfTabId('/sumiu.pdf'), pdfTabId(C), 'lixo', pdfTabId(A)], active: pdfTabId(C), beside: false};
  const r = restoreTabs({pdfs: [pdf(A), pdf(B), pdf(C)], tabs, preferred: [B]});
  assert.deepEqual(r.order, ['review', ...abas(C, A, B)]);
  assert.equal(r.active, pdfTabId(C));
  assert.equal(r.pdfs[0].path, C, 'a aba aberta fica no primeiro leitor');
});

test('todas as abas fechadas continuam fechadas: o app não reabre o PDF preferido', () => {
  assert.deepEqual(restoreTabs({pdfs: [{path: null}], tabs: {order: [], active: '', beside: false}, preferred: [A]}).order, []);
});

test('gravar guarda as abas além dos dois leitores, e só caminho permitido entra', () => {
  const pdfs = [pdf(A), pdf(B), pdf(C), pdf('/fora/Outro.pdf')];
  const tabs = {order: abas(A, B, C), active: pdfTabId(B), beside: true};
  const salvo = normalizarEstadoAoGravar({}, {pdfs, tabs}, {allowed: new Set([A, B, C])});
  assert.deepEqual(/** @type {any[]} */ (salvo.pdfs).map((p) => p.path), [A, B, C]);
  assert.deepEqual(salvo.tabs, tabs);
  const volta = restoreTabs({pdfs: /** @type {any[]} */ (salvo.pdfs), tabs: salvo.tabs});
  assert.deepEqual([volta.order, volta.beside, volta.active], [tabs.order, true, tabs.active]);
  assert.equal(volta.pdfs[2].page, 4);
});

test('os lugares vazios dos leitores ficam; o corte é em quarenta', () => {
  assert.equal(/** @type {any[]} */ (normalizarEstadoAoGravar({}, {pdfs: [{path: null}, {path: null}]}, {}).pdfs).length, 2);
  const muitos = Array.from({length: 60}, (_, i) => pdf(`/m/${i}.pdf`));
  const salvo = normalizarEstadoAoGravar({}, {pdfs: muitos}, {allowed: new Set(muitos.map((p) => p.path))});
  assert.equal(/** @type {any[]} */ (salvo.pdfs).length, MAX_PDF_TABS);
});

test('as abas vão e voltam com a matéria', () => {
  const tabs = {order: [...abas(A, C), 'plan'], active: 'plan', beside: false};
  const estado = {theme: 'dark', courseStates: {fis: {pdfs: [pdf(A), pdf(C)], tabs}}};
  assert.deepEqual(aplicarCursoDoRestauroFiel(estado, 'fis', undefined).tabs, tabs);
  assert.equal(aplicarCursoDoRestauroFiel(estado, 'outra', undefined).tabs, null);
  assert.equal(sanitizarEstadoCurso({tabs: 'x'}).tabs, null);
});

test('`tabs` torto não derruba a carga', () => {
  assert.equal(sanitizeTabs([]), null);
  assert.equal(sanitizeTabs({order: 'x'}), null);
  assert.deepEqual(sanitizeTabs({order: [1, null, 'pdf:', 'plan'], active: 'plan', beside: 1}), {order: ['plan'], active: 'plan', beside: false});
});

test('a conversa lateral aberta na 1.5.3 vira aba atrás; quem já tem abas não ganha outra', () => {
  const migrado = restoreTabs({pdfs: [pdf(A)], sidechat: true});
  assert.deepEqual([migrado.order, migrado.active], [[pdfTabId(A), 'sidechat'], pdfTabId(A)]);
  const tabs = {order: [pdfTabId(A)], active: pdfTabId(A), beside: false};
  assert.deepEqual(restoreTabs({pdfs: [pdf(A)], tabs, sidechat: true}).order, [pdfTabId(A)]);
});
