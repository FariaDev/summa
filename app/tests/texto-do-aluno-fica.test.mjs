// @ts-check
/* O que o aluno escreveu ou desistiu de fazer vale: rascunhos, fila, proposta
   do tutor que não gravou e mudança de matéria cancelada. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';
import {converterHistoricoTutor} from '../casca-real/tutor-fake.mjs';

registrarGanchoNodeModules();
instalarDomRenderer();
const g = /** @type {any} */ (globalThis);
const guardado = new Map();
Object.defineProperty(g, 'localStorage', {configurable: true, value: {
  getItem: (/** @type {string} */ k) => guardado.get(k) ?? null,
  setItem: (/** @type {string} */ k, /** @type {string} */ v) => guardado.set(k, v),
  removeItem: (/** @type {string} */ k) => guardado.delete(k),
}});
const assentar = async () => { for (let i = 0; i < 10; i++) await new Promise((ok) => setImmediate(ok)); };

test('o rascunho de um livro separa tutor e exercícios e some quando esvazia', async () => {
  const {guardarRascunho, lerRascunho} = await import('../casca-real/src/livros/rascunho.mjs');
  guardarRascunho('l1', 'tutor', 'dúvida');
  guardarRascunho('l1', 'exercicio:2', '3x');
  assert.equal(lerRascunho('l1', 'tutor'), 'dúvida');
  assert.equal(lerRascunho('l1', 'exercicio:2'), '3x');
  assert.equal(lerRascunho('l2', 'tutor'), '');
  guardarRascunho('l1', 'tutor', ''); guardarRascunho('l1', 'exercicio:2', '');
  assert.equal(guardado.size, 0);
});

test('pedido pronto entra embaixo do que já estava escrito e não se repete', async () => {
  const {addComposerText} = await import('../casca-real/src/composer/composer-field.mjs');
  const campo = {value: ''};
  const doc = /** @type {any} */ ({getElementById: () => campo});
  addComposerText('Monte um plano', doc);
  assert.equal(campo.value, 'Monte um plano');
  campo.value = 'minha pergunta';
  addComposerText('Monte um plano', doc);
  addComposerText('Monte um plano', doc);
  assert.equal(campo.value, 'minha pergunta\n\nMonte um plano');
});

test('card do tutor aprovado que não gravou volta com o texto; descartado, não', async () => {
  const {finishProposal} = await import('../casca-real/src/review-proposal.mjs');
  /** @type {any[]} */
  const voltou = [];
  const fechar = async (/** @type {string} */ returnValue, /** @type {() => Promise<any>} */ respond) => {
    finishProposal(/** @type {any} */ ({_proposalId: 'p1', returnValue}), {question: 'q'}, {respond, toast() {}, message: (k) => k, onItems() {}, onFailed: (item) => voltou.push(item)});
    await assentar();
  };
  await fechar('ok', async () => ({ok: false, error: 'disco cheio'}));
  await fechar('ok', async () => { throw Error('caiu'); });
  assert.equal(voltou.length, 2);
  await fechar('ok', async () => ({ok: true, items: []}));
  await fechar('', async () => ({ok: false, error: 'x'}));
  /* Proposta vencida pode ser de outra matéria: não volta para gravar no lugar errado. */
  await fechar('ok', async () => ({ok: false, stale: true}));
  assert.equal(voltou.length, 2);
});

test('cancelar a matéria enquanto o tutor responde desiste da mudança', async () => {
  const {cancelConfig, initSettingsSave, saveConfig} = await import('../casca-real/src/settings/settings-save.mjs');
  /** @type {Function[]} */
  const aoMudar = [];
  g.window.addEventListener = (/** @type {string} */ nome, /** @type {Function} */ fn) => { if (nome === 'desk-busy') aoMudar.push(fn); };
  let ocupado = true;
  /** @type {any[]} */
  const gravadas = [];
  g.window.desk = {getConfig: async () => ({config: {courses: [{id: 'a'}, {id: 'b'}]}}), saveConfig: async (/** @type {any} */ c) => { gravadas.push(c.courses); return {}; }};
  initSettingsSave({busy: () => ocupado, adopt: async () => {}, adoptDesk() {}, paintHint() {}});
  const remover = (/** @type {string} */ id) => saveConfig(`course:${id}`, (config) => ({...config, courses: config.courses.filter((/** @type {any} */ c) => c.id !== id)}));
  const desistida = remover('a'), mantida = remover('b');
  await assentar();
  cancelConfig('course:a');
  assert.equal(await desistida, 'cancelled');
  ocupado = false;
  for (const fn of aoMudar) fn();
  assert.equal(await mantida, 'saved');
  assert.deepEqual(gravadas, [[{id: 'a'}]]);
});

test('redesenhar a conversa à parte reaproveita o cartão que o aluno está preenchendo', async () => {
  g.window.desk = new Proxy({}, {get: () => async () => ({})});
  const {renderSideCards} = await import('../casca-real/src/sidechat/sidechat-cards.mjs');
  const cartao = (/** @type {any} */ extra = {}) => ({id: 'c1', kind: 'ask', createdAt: 1, questions: [{question: 'Qual?', options: []}], ...extra});
  const state = {id: 'sc-1', cards: [cartao()]};
  const api = /** @type {any} */ ({});
  const [antes] = renderSideCards(state, api);
  state.cards = [cartao({draft: {answers: [{selected: [], text: 'velho'}]}})];
  assert.equal(renderSideCards(state, api)[0], antes);
  state.id = 'sc-2';
  assert.notEqual(renderSideCards(state, api)[0], antes, 'outra conversa, outro cartão');
});

test('o raciocínio do OpenCode de verdade continua no histórico', () => {
  const lista = /** @type {any[]} */ (converterHistoricoTutor(/** @type {any} */ ({data: [{id: 'm1', type: 'assistant', time: {created: 1}, content: [{type: 'reasoning', text: 'penso'}, {type: 'text', text: 'digo'}]}]})));
  assert.deepEqual(lista[0].content.map((/** @type {any} */ p) => p.type), ['thinking', 'text']);
});

test('atalho que só ganha ou perde o Shift passa a valer, e o antigo para', async () => {
  const {decidirTecla} = await import('../casca-real/atalhos-shim.mjs');
  const tecla = (/** @type {boolean} */ shiftKey) => ({key: 'd', code: 'KeyD', metaKey: true, ctrlKey: false, altKey: false, shiftKey});
  const entradas = [{id: 'density', current: tecla(false), defaults: [tecla(true)], loose: false}];
  assert.deepEqual(decidirTecla(tecla(false), entradas, false), {replay: tecla(true)});
  assert.deepEqual(decidirTecla(tecla(true), entradas, false), {replay: null});
});

test('a foto do celular sem lugar espera na conversa dela, sem ir para outra nem segurar as de trás', async () => {
  const {createPhoneQueue} = await import('../casca-real/src/phone/phone-queue.mjs');
  let aberta = 'A', lugar = false;
  /** @type {string[]} */
  const anexadas = [];
  const fila = createPhoneQueue({
    run: async (/** @type {string} */ foto) => { anexadas.push(foto); },
    canRun: (/** @type {string} */ foto) => foto[0] === aberta && (lugar || aberta !== 'A'),
  });
  await fila.push('A1');
  aberta = 'B';
  await fila.push('B1');
  assert.deepEqual([anexadas, fila.size()], [['B1'], 1]);
  aberta = 'A'; lugar = true;
  await fila.release();
  assert.deepEqual([anexadas, fila.size()], [['B1', 'A1'], 0]);
});

test('a foto que a troca de conversa interrompe volta para a fila', async () => {
  const {createPhoneQueue} = await import('../casca-real/src/phone/phone-queue.mjs');
  let tentativas = 0;
  const fila = createPhoneQueue({run: async () => ++tentativas > 1});
  await fila.push('foto');
  assert.deepEqual([tentativas, fila.size()], [2, 0]);
});
