import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as plan from '../src/study/study-plan.mjs';

class PlanNode extends EventTarget {
  constructor(tag) { super(); this.tag = tag; this.children = []; this.attrs = {}; }
  setAttribute(key, value) { this.attrs[key] = value; }
  hasAttribute(key) { return Object.hasOwn(this.attrs, key); }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  matches(selector) {
    return [...selector.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)].every(([, key, value]) =>
      Object.hasOwn(this.attrs, key) && (value === undefined || this.attrs[key] === value));
  }
  querySelector(selector) {
    for (const child of this.children) {
      if (!(child instanceof PlanNode)) continue;
      if (child.matches(selector)) return child;
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }
  focus() { if (!Object.hasOwn(this.attrs, 'disabled')) focused = this; }
}
let focused;
const source = fs.readFileSync(new URL('../src/study/study-plan-view.mjs', import.meta.url), 'utf8')
  .replace(/^import .*;\n/gm, '').replace('export function initStudyPlanView', 'function initStudyPlanView');
function harness(count) {
  let current = {tasks: Array.from({length: count}, (_, i) => ({id: String(i), text: `Task ${i}`, done: false, pdf: '', page: 0})), notes: '', exams: []};
  const root = new PlanNode('div');
  const menu = new PlanNode('div');
  let readerRefs = [];
  const context = vm.createContext({document: {createElement: tag => new PlanNode(tag)},
    plan: {...plan, studyPlanSnapshot: () => current, setStudyPlan: next => { current = next; }},
    visiblePageRef: () => readerRefs[0] ?? null, icon: () => '', t: key => key, save() {}, CSS: {escape: id => id},
    $: selector => selector === '#study-plan-menu' ? menu : root,
    S: {currentCourseId: 'course'}, planShown: () => true, FREE_COURSE_ID: 'free', window: new EventTarget(),
    isoOfDay: () => '2027-05-01', localDayOf: () => 0});
  vm.runInContext(`${source}\ninitStudyPlanView();`, context);
  return {root, move: (action, id) => vm.runInContext(`moveOrRemove('${action}', '${id}')`, context),
    setReaderRefs: refs => { readerRefs = refs; }, open: () => menu.dispatchEvent(new Event('desk-menu-open')),
    editExam: id => context.editExam(id), setCourse: id => { context.S.currentCourseId = id; }};
}
const button = (root, id, action) => root.querySelector(`[data-id="${id}"][data-action="${action}"]`);
for (const [name, count, id, up, down] of [
  ['first', 3, '0', true, false], ['middle', 3, '1', false, false],
  ['last', 3, '2', false, true], ['single', 1, '0', true, true],
]) test(`${name} task move controls`, () => {
  const {root} = harness(count);
  assert.equal(Object.hasOwn(button(root, id, 'up').attrs, 'disabled'), up);
  assert.equal(Object.hasOwn(button(root, id, 'down').attrs, 'disabled'), down);
});
test('empty plan has no move controls', () => {
  assert.equal(harness(0).root.querySelector('[data-action="up"]'), null);
});

test('propriedade: abrir o Plano atualiza a ação de link para o leitor atual (#168)', () => {
  for (const count of [1, 4]) {
    const {root, open, setReaderRefs} = harness(count);
    for (const refs of [[{path: 'A.pdf', page: 1}], [], [{path: 'B.pdf', page: 3}, {path: 'C.pdf', page: 2}], []]) {
      setReaderRefs(refs);
      open();
      for (let i = 0; i < count; i++) {
        assert.equal(!!button(root, String(i), 'link'), refs.length > 0, `tarefas=${count}, leitores=${refs.length}`);
      }
    }
  }
});
for (const [action, opposite] of [['up', 'down'], ['down', 'up']]) {
  test(`moving ${action} to a boundary focuses the enabled opposite control`, () => {
    const {root, move} = harness(3);
    move(action, '1');
    assert.equal(focused, button(root, '1', opposite));
  });
}

const examField = (root, id) => root.querySelector(`[id="plan-exam-${id}"]`);
function typeExamDraft(root) {
  for (const [id, value] of [['name', 'Midterm'], ['date', '2027-01-14']]) {
    examField(root, id).value = value;
    examField(root, id).dispatchEvent(new Event('input'));
  }
}
test('reabrir o Plano devolve a prova digitada e não salva', () => {
  const {root, open, editExam} = harness(0);
  editExam('');
  typeExamDraft(root);
  open();
  assert.deepEqual([examField(root, 'name')?.value, examField(root, 'date')?.value], ['Midterm', '2027-01-14']);
  editExam('');
  assert.equal(examField(root, 'name').value, 'Midterm', 'Add exam again keeps the draft');
});
function walkPlan(node, visit) {
  if (!(node instanceof PlanNode)) return;
  visit(node);
  for (const kid of node.children) walkPlan(kid, visit);
}
function emptyInvite(root) {
  const found = [];
  walkPlan(root, (node) => { if (node.attrs.class === 'study-plan-empty') found.push(node); });
  return found;
}

test('plano sem tarefas convida a escrever a primeira; com tarefas, o convite some', () => {
  const vazio = harness(0);
  vazio.open();
  const convites = emptyInvite(vazio.root);
  assert.equal(convites.length, 1, 'sem tarefas, o convite do vazio aparece uma vez');
  assert.equal(convites[0].tag, 'p');
  assert.deepEqual(convites[0].children, ['plan.empty'], 'o convite diz o que escrever');

  const comTarefas = harness(2);
  comTarefas.open();
  assert.equal(emptyInvite(comTarefas.root).length, 0, 'com tarefas, nada de convite');
  let pop = null;
  walkPlan(comTarefas.root, (node) => {
    if (node.children.some((kid) => kid instanceof PlanNode && kid.attrs['data-action'] === 'add')) pop = node;
  });
  assert.ok(pop, 'o popover pintou');
  assert.ok(pop.children.every((kid) => kid instanceof PlanNode), 'filho direto do popover é elemento, nunca texto solto');
});

test('o rascunho da prova não passa para outra matéria', () => {
  const {root, open, editExam, setCourse} = harness(0);
  editExam('');
  typeExamDraft(root);
  setCourse('other');
  open();
  assert.equal(examField(root, 'name'), null);
});
