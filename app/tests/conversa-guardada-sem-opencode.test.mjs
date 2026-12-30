// @ts-check
/* Sem o OpenCode, a conversa guardada aparece mesmo assim, como na 1.5.3
   (`conversationData`, tutor-engine-host.cjs:192): o `connect`, que lê o
   histórico no servidor, nem chega a acontecer. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from './apoio-tutor-ferramentas.mjs';

const IDS = {calculo: '11111111-1111-4111-8111-111111111111', fisica: '22222222-2222-4222-8222-222222222222', [P.LIVRE]: '33333333-3333-4333-8333-333333333333'};
const nome = (/** @type {string} */ curso) => `opencode-${IDS[curso]}.json`, caminho = (/** @type {string} */ curso) => `/iso/conversations/${nome(curso)}`;
for (const curso of Object.keys(IDS)) {
  P.conversas.set(nome(curso), JSON.stringify({schemaVersion: 1, engine: 'opencode', id: IDS[curso], nativeSessionId: `ses_${curso}`, nativeEstablished: true, courseId: curso, started: 1, preview: 'Pergunta',
    messages: [
      {role: 'user', content: [{type: 'text', text: `Pergunta de ${curso}`}], timestamp: 1000},
      {role: 'assistant', content: [{type: 'text', text: `Resposta de ${curso}`}], timestamp: 2000},
    ]}));
}
const sessao = (/** @type {string} */ curso) => ({session: caminho(curso), sessions: [{path: caminho(curso), started: 1, preview: 'Pergunta'}]});
P.estado.salvo = JSON.stringify({
  courseId: 'calculo', activeCourseId: 'calculo', session: caminho('calculo'), courseStates: {calculo: sessao('calculo'), fisica: sessao('fisica')},
  free: {activeId: 's1', sessions: {}, workspaces: {s1: {version: 2, id: 's1', title: 's1', draft: '', nativePath: caminho(P.LIVRE), promotion: null, rev: 0, materials: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z'}}},
});
P.comandosExtras.casca_config = () => ({dir: '/iso', platform: 'linux', estadoJson: P.estado.salvo, pdf: null, medir: false, tutorFake: false, tutorReal: false, tutorBinario: ''});
const textos = (/** @type {any} */ dados) => (dados.messages || []).flatMap((/** @type {any} */ m) => m.content.map((/** @type {any} */ parte) => parte.text));

test.after(P.encerrar);
const salvo = P.estado.salvo, semTutor = P.comandosExtras.casca_config;

test('sem o OpenCode, abrir o app e trocar de matéria mostram a conversa guardada, sem mexer nela', async () => {
  const antes = new Map(P.conversas);
  await import('../casca-real/shim-boot.mjs?sem-opencode');
  const {desk} = /** @type {any} */ (globalThis).window;
  assert.deepEqual(textos(await desk.init()), ['Pergunta de calculo', 'Resposta de calculo']);
  for (const curso of ['fisica', P.LIVRE, 'calculo']) assert.deepEqual(textos(await desk.switchCourse(curso)), [`Pergunta de ${curso}`, `Resposta de ${curso}`]);
  assert.deepEqual(textos(await desk.switchCourse('vazia')), []);
  for (const [arquivo, texto] of antes) assert.equal(P.conversas.get(arquivo), texto, arquivo);
});

test('com o OpenCode que não liga, a conversa guardada aparece, e as outras abrem', async () => {
  const antes = new Map(P.conversas);
  P.estado.salvo = salvo;
  P.comandosExtras.casca_config = () => ({...semTutor(), tutorReal: true, tutorBinario: '/fake/opencode'});
  P.comandosExtras.casca_tutor_subir = () => { throw new Error('o OpenCode não respondeu'); };
  await import('../casca-real/shim-boot.mjs?nao-liga');
  const {desk} = /** @type {any} */ (globalThis).window;
  assert.deepEqual(textos(await desk.init()), ['Pergunta de calculo', 'Resposta de calculo']);
  await assert.rejects(() => desk.connect(), /não respondeu/);
  assert.deepEqual(textos(await desk.openSession(caminho('calculo'))), ['Pergunta de calculo', 'Resposta de calculo']);
  assert.deepEqual(textos(await desk.switchCourse('fisica')), ['Pergunta de fisica', 'Resposta de fisica']);
  for (const [arquivo, texto] of antes) assert.equal(P.conversas.get(arquivo), texto, arquivo);
});

test('quando o tutor liga depois, é a mesma conversa e a lista não é remontada', async () => {
  delete P.comandosExtras.casca_tutor_subir;
  const {desk} = /** @type {any} */ (globalThis).window;
  const guardada = await desk.switchCourse('calculo'), ligada = await desk.connect();
  assert.equal(ligada.session, guardada.session);
  assert.deepEqual(textos(ligada), textos(guardada));
  assert.ok(guardada.historyIdentity);
  assert.equal(ligada.historyIdentity, guardada.historyIdentity);
  let fim = false;
  desk.onEvent((/** @type {any} */ evento) => { fim ||= evento?.type === 'agent_settled'; });
  await desk.prompt({attemptId: 't1', text: 'E o limite?'});
  await P.ate(() => fim, 'o fim do turno');
  const depois = await desk.connect();
  assert.notEqual(depois.historyIdentity, guardada.historyIdentity, 'mensagem nova muda a identidade');
});

test('reabrir o app depois de um turno: o histórico do servidor é o que já está na tela', async () => {
  await import('../casca-real/shim-boot.mjs?reaberto');
  const {desk} = /** @type {any} */ (globalThis).window;
  const guardada = await desk.init(), ligada = await desk.connect();
  assert.equal(textos(guardada).filter((/** @type {string} */ texto) => texto.includes('E o limite?')).length, 1);
  assert.deepEqual(textos(ligada), textos(guardada));
  assert.equal(ligada.historyIdentity, guardada.historyIdentity);
});
