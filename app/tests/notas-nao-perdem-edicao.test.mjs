// @ts-check
/* A nota editada no Caderno não se perde: trocar de matéria e fechar a janela
   gravam como o Esc, e o texto que não deu para gravar volta com a nota. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

registrarGanchoNodeModules();
instalarDomRenderer();
const g = /** @type {any} */ (globalThis);
/** @type {Map<string, Function[]>} */
const ouvintes = new Map();
g.window.addEventListener = (/** @type {string} */ nome, /** @type {Function} */ fn) => ouvintes.set(nome, [...(ouvintes.get(nome) || []), fn]);
Object.defineProperty(g, 'localStorage', {configurable: true, value: {getItem: () => 'notes', setItem() {}}});
g.window.confirm = () => { throw Error('não deveria perguntar'); };
const {createNotebookNotes} = await import('../casca-real/src/notebook-notes.mjs');
const assentar = async () => { for (let i = 0; i < 20; i++) await new Promise((ok) => setImmediate(ok)); };

function cena() {
  ouvintes.clear();
  /** @type {any} */
  const c = {materia: 'a', gravadas: [], erros: [], falhar: false, fechar: null, disco: {a: 'texto da a', b: 'texto da b'}};
  const antes = g.document.createElement;
  /** @type {any} */
  let campo = null;
  /** @type {any[]} */
  const criados = [];
  g.document.createElement = (/** @type {string} */ tag) => {
    const el = antes.call(g.document, tag);
    el.setSelectionRange = () => {};
    criados.push(el);
    if (tag === 'textarea') campo = el;
    return el;
  };
  const api = {
    courseNotesList: async () => [{rel: 'n.md', title: 'N', mtime: 1}],
    courseNotesRead: async (/** @type {any} */ {courseId}) => ({rel: 'n.md', title: 'N', content: c.disco[courseId], displayPath: 'n.md', mtime: 1, revision: 'r1'}),
    courseNotesWrite: async (/** @type {any} */ pedido) => {
      if (c.falhar) throw Error('note.error.changed');
      c.gravadas.push(pedido); c.disco[pedido.courseId] = pedido.content;
      return {mtime: 2, revision: 'r2'};
    },
    onSaveFlush: (/** @type {Function} */ fn) => { c.fechar = fn; },
  };
  const caderno = createNotebookNotes({course: () => c.materia, api, ask() {}, review() {}, error: (/** @type {string} */ e) => c.erros.push(e), shown() {}});
  c.campo = () => campo;
  c.esquecerCampo = () => { campo = null; };
  c.editar = async (/** @type {string} */ texto) => {
    const botao = criados.findLast((el) => el.className === 'notebook-note-edit');
    botao.dispatchEvent({type: 'click'});
    campo.value = texto;
  };
  c.trocar = async (/** @type {string} */ id) => { c.materia = id; for (const fn of ouvintes.get('desk-workspace') || []) fn(); await assentar(); };
  return {c, caderno};
}

test('trocar de matéria grava a edição na matéria de onde ela veio', async () => {
  const {c, caderno} = cena();
  caderno.open(); await assentar();
  await c.editar('texto novo');
  await c.trocar('b');
  assert.deepEqual(c.gravadas.map((/** @type {any} */ p) => [p.courseId, p.rel, p.content, p.revision]), [['a', 'n.md', 'texto novo', 'r1']]);
  assert.deepEqual([c.disco.b, c.erros], ['texto da b', []]);
});

test('fechar a janela grava; sem edição, não grava nada', async () => {
  const {c, caderno} = cena();
  caderno.open(); await assentar();
  await c.fechar();
  assert.equal(c.gravadas.length, 0);
  await c.editar('antes de fechar');
  await c.fechar();
  assert.equal(c.disco.a, 'antes de fechar');
});

test('nota que mudou fora: o texto volta ao editor quando ela é aberta de novo', async () => {
  const {c, caderno} = cena();
  caderno.open(); await assentar();
  await c.editar('não pode sumir');
  c.falhar = true;
  await c.trocar('b');
  assert.deepEqual(c.erros, ['note.error.changed']);
  c.esquecerCampo();
  await c.trocar('a');
  assert.equal(c.campo()?.value, 'não pode sumir');
});

test('ir a um PDF e voltar ao Caderno mantém a mesma nota em edição, sem perguntar', async () => {
  const {c, caderno} = cena();
  caderno.open(); await assentar();
  await c.editar('texto pela metade');
  const campo = c.campo();
  caderno.close(); caderno.open(); await assentar();
  assert.equal(c.campo(), campo, 'o campo é o mesmo');
  assert.equal(campo.value, 'texto pela metade');
});
