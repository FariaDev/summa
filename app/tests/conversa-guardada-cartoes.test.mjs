// @ts-check
/* Os cartões da conversa aparecem na abertura, junto do que está no disco, e o
   `connect` devolve a mesma identidade: a lista não é remontada nem perde cartão. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as P from './apoio-tutor-ferramentas.mjs';

const IDS = {calculo: '11111111-1111-4111-8111-111111111111', fisica: '22222222-2222-4222-8222-222222222222'};
const caminho = (/** @type {'calculo'|'fisica'} */ curso) => `/iso/conversations/opencode-${IDS[curso]}.json`;
const cartao = (/** @type {'calculo'|'fisica'} */ curso) => ({schemaVersion: 1, id: `card-${IDS[curso]}`, kind: 'note', session: caminho(curso), createdAt: 1500,
  title: `Nota de ${curso}`, content: 'Resumo inventado.', state: {$: 'NoteStatus.Pending'}});
/** @type {Record<string, any>} */ const sessions = {};
for (const curso of /** @type {const} */ (['calculo', 'fisica'])) {
  P.conversas.set(`opencode-${IDS[curso]}.json`, JSON.stringify({schemaVersion: 1, engine: 'opencode', id: IDS[curso], nativeSessionId: `ses_${curso}`, nativeEstablished: true, courseId: curso, started: 1, preview: 'Pergunta',
    messages: [{role: 'user', content: [{type: 'text', text: `Pergunta de ${curso}`}], timestamp: 1000}]}));
  sessions[createHash('sha256').update(caminho(curso)).digest('hex').slice(0, 40)] = {session: caminho(curso), cards: [cartao(curso)]};
}
P.estudo.set('cards.json', JSON.stringify({sessions}));
const sessao = (/** @type {'calculo'|'fisica'} */ curso) => ({session: caminho(curso), sessions: [{path: caminho(curso), started: 1, preview: 'Pergunta'}]});
P.estado.salvo = JSON.stringify({courseId: 'calculo', activeCourseId: 'calculo', session: caminho('calculo'), courseStates: {calculo: sessao('calculo'), fisica: sessao('fisica')}});
const titulos = (/** @type {any} */ dados) => (dados.cards || []).map((/** @type {any} */ c) => c.title);

test.after(P.encerrar);

test('ao abrir o app e ao trocar de matéria, os cartões vêm com a conversa e o connect não remonta a lista', async () => {
  await import('../casca-real/shim-boot.mjs?cartoes');
  const {desk} = /** @type {any} */ (globalThis).window;
  const aberta = await desk.init();
  assert.deepEqual(titulos(aberta), ['Nota de calculo']);
  const ligada = await desk.connect();
  assert.deepEqual(titulos(ligada), ['Nota de calculo']);
  assert.equal(ligada.historyIdentity, aberta.historyIdentity);
  const outra = await desk.switchCourse('fisica');
  assert.deepEqual(titulos(outra), ['Nota de fisica']);
  assert.equal((await desk.connect()).historyIdentity, outra.historyIdentity);
});

test('cartão novo muda a identidade', async () => {
  const {desk} = /** @type {any} */ (globalThis).window;
  const antes = await desk.connect();
  const loja = JSON.parse(P.estudo.get('cards.json') || '{}');
  for (const balde of Object.values(loja.sessions)) balde.cards.push({...balde.cards[0], id: 'card-44444444-4444-4444-8444-444444444444', title: 'Outra'});
  P.estudo.set('cards.json', JSON.stringify(loja));
  const depois = await desk.connect();
  assert.equal(titulos(depois).length, 2);
  assert.notEqual(depois.historyIdentity, antes.historyIdentity);
});
