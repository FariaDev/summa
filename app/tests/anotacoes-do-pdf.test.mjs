// @ts-check
/* As anotações de um PDF não se perdem: salvar guarda no lugar certo, falha e
   fechar mantêm o que foi escrito, e Remover apaga com Desfazer. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

registrarGanchoNodeModules();
const doc = instalarDomRenderer();
const g = /** @type {any} */ (globalThis);
const criar = doc.createElement.bind(doc);
doc.createElement = (/** @type {string} */ tag) => {
  const el = criar(tag);
  if (tag === 'dialog') {
    el.showModal = () => { el.open = true; };
    el.close = () => { el.open = false; el.dispatchEvent({type: 'close'}); };
  }
  return el;
};
const resposta = {confirmar: true};
doc.defaultView = {confirm: () => resposta.confirmar, getSelection: () => null};

/** @type {Map<string, Function[]>} */
const ouvintes = new Map();
const janela = {addEventListener: (/** @type {string} */ n, /** @type {Function} */ fn) => ouvintes.set(n, [...(ouvintes.get(n) || []), fn])};

/** O host: guarda as notas em memória e devolve a lista inteira. */
const host = {
  /** @type {any[]} */ notas: [],
  falhar: false,
  studyNotesRead: async () => ({items: host.notas, scope: {courseId: 'calc'}}),
  studyNotesSave: async (/** @type {any} */ {mode, id, item}) => {
    if (host.falhar) throw Error('disco cheio');
    if (mode === 'add') host.notas = [...host.notas, {id: `n${host.notas.length + 1}`, ...item}];
    if (mode === 'edit') host.notas = host.notas.map((n) => (n.id === id ? {id, ...item} : n));
    if (mode === 'remove') host.notas = host.notas.filter((n) => n.id !== id);
    return {items: host.notas, scope: {courseId: 'calc'}};
  },
};

/** O leitor aberto, com o PDF e a página atuais. */
const leitor = criar('div'); leitor.className = 'pdf-panel';
const pdf = criar('select'); pdf.className = 'pdf-select';
const pagina = criar('input'); pagina.className = 'page-number';
leitor.append(pdf, pagina); doc.body.append(leitor);
const lendo = (/** @type {string} */ arquivo, /** @type {number} */ p) => { pdf.value = `/cursos/calc/${arquivo}`; pagina.value = String(p); };

const {initPdfNotes, openPdfNotes, closePdfNotes} = await import('../casca-real/src/pdf/pdf-notes.mjs');
const {setUiLanguage, LANGUAGE_EVENT} = await import('../casca-real/src/ui-text.mjs');
/** @type {any[][]} */ const idas = [];
initPdfNotes({document: doc, window: /** @type {any} */ (janela), host, openRef: (/** @type {any[]} */ ...args) => { idas.push(args); }});

const assentar = async () => { for (let i = 0; i < 20; i++) await new Promise((ok) => setImmediate(ok)); };
const dialogo = () => doc.body.querySelector('#study-notes-dialog');
const campo = (/** @type {string} */ id) => dialogo().querySelector(`#study-note-${id}`);
const salvar = async () => { dialogo().querySelector('.study-notes-form').dispatchEvent(new g.Event('submit')); await assentar(); };
const clicar = async (/** @type {string} */ seletor) => { dialogo().querySelector(seletor).dispatchEvent(new g.Event('click')); await assentar(); };
const naLista = () => dialogo().querySelectorAll('.study-note-body').map((/** @type {any} */ n) => n.textContent);
const aviso = () => dialogo().querySelector('#study-notes-status').textContent;

/** Começa do zero: formulário limpo e as notas dadas, lendo `limites.pdf`, p. 3. */
async function abrir(/** @type {any[]} */ notas = []) {
  if (dialogo()) await clicar('#study-note-cancel-edit');
  closePdfNotes();
  host.notas = notas; host.falhar = false; resposta.confirmar = true;
  lendo('limites.pdf', 3);
  openPdfNotes(); await assentar();
}
const nota = (/** @type {string} */ id, /** @type {string} */ texto, /** @type {number} */ p = 2) =>
  ({id, kind: 'nota', quote: '', note: texto, ref: {name: 'series.pdf', rel: 'series.pdf', path: '/cursos/calc/series.pdf', page: p}});

test('salvar guarda o texto no PDF e na página que estavam abertos, e mostra na lista', async () => {
  await abrir();
  campo('note').value = '  rever a definição  ';
  campo('kind').value = 'duvida';
  await salvar();
  assert.deepEqual(host.notas.map((n) => [n.note, n.kind, n.ref.name, n.ref.page]), [['rever a definição', 'duvida', 'limites.pdf', 3]]);
  assert.deepEqual(naLista(), ['rever a definição']);
});

test('nota sem trecho nem observação não é guardada, e a tela explica', async () => {
  await abrir();
  const antes = aviso();
  campo('note').value = '   ';
  await salvar();
  assert.equal(host.notas.length, 0);
  assert.notEqual(aviso(), antes);
});

test('falha ao salvar mantém o texto no formulário, e tentar de novo funciona', async () => {
  await abrir();
  campo('note').value = 'não pode sumir';
  host.falhar = true;
  await salvar();
  assert.equal(campo('note').value, 'não pode sumir');
  assert.match(aviso(), /disco cheio/);
  host.falhar = false;
  await salvar();
  assert.deepEqual(naLista(), ['não pode sumir']);
});

test('fechar sem salvar e abrir de novo mantém o que foi escrito', async () => {
  await abrir();
  campo('note').value = 'no meio da frase';
  await clicar('#study-notes-close');
  assert.equal(dialogo().open, false);
  openPdfNotes(); await assentar();
  assert.equal(campo('note').value, 'no meio da frase');
});

test('Cancelar descarta o rascunho sem guardar nada', async () => {
  await abrir();
  campo('note').value = 'desisti';
  await clicar('#study-note-cancel-edit');
  assert.equal(campo('note').value, '');
  assert.equal(host.notas.length, 0);
});

test('editar muda a nota escolhida e não a move para a página que está aberta', async () => {
  await abrir([nota('a', 'antiga'), nota('b', 'outra', 5)]);
  await clicar('.study-note-edit');
  assert.equal(campo('note').value, 'antiga');
  campo('note').value = 'revista';
  await clicar('#study-notes-close');
  lendo('limites.pdf', 9);
  openPdfNotes(); await assentar();
  assert.equal(campo('note').value, 'revista');
  await salvar();
  assert.deepEqual(host.notas.map((n) => [n.id, n.note, n.ref.name, n.ref.page]), [['a', 'revista', 'series.pdf', 2], ['b', 'outra', 'series.pdf', 5]]);
});

test('Remover apaga sem perguntar, porque o aviso oferece Desfazer', async () => {
  await abrir([nota('a', 'sai')]);
  resposta.confirmar = false;
  await clicar('.study-note-remove');
  assert.deepEqual([host.notas, naLista()], [[], []]);
});

test('trocar o idioma leva junto o rascunho', async () => {
  await abrir([nota('a', 'guardada')]);
  await clicar('#study-note-new');
  campo('note').value = 'half written';
  campo('kind').value = 'duvida';
  const titulo = () => dialogo().querySelector('#study-notes-title').textContent;
  const emPortugues = titulo();
  await setUiLanguage('en');
  for (const fn of ouvintes.get(LANGUAGE_EVENT) || []) fn();
  await assentar();
  assert.notEqual(titulo(), emPortugues);
  assert.deepEqual([campo('note').value, campo('kind').value], ['half written', 'duvida']);
  await salvar();
  assert.deepEqual(host.notas.map((n) => [n.note, n.ref.name, n.ref.page]), [['guardada', 'series.pdf', 2], ['half written', 'limites.pdf', 3]]);
});

test('editar outra nota no meio de uma nova não perde a nova: ela volta ao cancelar ou salvar', async () => {
  for (const terminar of [() => clicar('#study-note-cancel-edit'), salvar]) {
    await abrir([nota('a', 'antiga')]);
    await clicar('#study-note-new');
    campo('note').value = 'pela metade';
    campo('kind').value = 'duvida';
    await clicar('.study-note-edit');
    assert.equal(campo('note').value, 'antiga');
    await terminar();
    assert.deepEqual([campo('note').value, campo('kind').value], ['pela metade', 'duvida']);
    await salvar();
    assert.deepEqual(host.notas.map((n) => [n.note, n.ref.name, n.ref.page]), [['antiga', 'series.pdf', 2], ['pela metade', 'limites.pdf', 3]]);
  }
});

test('passar da edição de uma nota para outra pergunta antes de descartar', async () => {
  await abrir([nota('a', 'primeira'), nota('b', 'segunda', 5)]);
  const editar = async (/** @type {number} */ i) => { dialogo().querySelectorAll('.study-note-edit')[i].dispatchEvent(new g.Event('click')); await assentar(); };
  await editar(0);
  campo('note').value = 'primeira mudada';
  resposta.confirmar = false;
  await editar(1);
  assert.equal(campo('note').value, 'primeira mudada');
  resposta.confirmar = true;
  await editar(1);
  assert.equal(campo('note').value, 'segunda');
});

test('a anotação leva à página dela no PDF e fecha a lista', async () => {
  await abrir([nota('n1', 'a primeira', 7)]);
  const ir = dialogo().querySelector('.study-note-open');
  assert.match(ir.textContent, /a primeira.*p\. 7/);
  await clicar('.study-note-open');
  assert.deepEqual(idas.at(-1), ['series.pdf', 7, '/cursos/calc/series.pdf']);
  assert.equal(dialogo().open, false);
});

test('vinda da busca, a lista abre na anotação achada, sem formulário por cima', async () => {
  await abrir([nota('n1', 'a primeira', 1), nota('n2', 'a segunda', 2)]);
  closePdfNotes();
  openPdfNotes({path: '/cursos/calc/series.pdf', name: 'series.pdf', page: 2, find: 'n2'}); await assentar();
  assert.equal(dialogo().querySelector('.study-notes-compose').hidden, true);
  assert.deepEqual(dialogo().querySelectorAll('.study-note-card').map((/** @type {any} */ el) => el.classList.contains('found')), [false, true]);
});

test('com vários PDFs, o filtro de página só oferece páginas depois de escolher um deles', async () => {
  const outra = nota('c', 'outra', 9);
  await abrir([nota('a', 'uma', 1), nota('b', 'duas', 2), {...outra, ref: {...outra.ref, name: 'outro.pdf'}}]);
  const paginas = () => dialogo().querySelector('#study-notes-page-filter').children.length;
  const material = dialogo().querySelector('#study-notes-material-filter');
  assert.equal(paginas(), 1);
  material.value = 'series.pdf';
  material.dispatchEvent(new g.Event('change')); await assentar();
  assert.equal(paginas(), 3);
  assert.deepEqual(naLista(), ['uma', 'duas']);
  assert.match(aviso(), /^2 /);
});
