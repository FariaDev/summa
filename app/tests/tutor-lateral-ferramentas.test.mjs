// @ts-check
/* O chat lateral tem as sete ferramentas da 1.5.3 (`pdfOnly`,
   `opencode-tutor-host.cjs:41-62`), e não as dezessete da conversa principal. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from './apoio-tutor-ferramentas.mjs';

const DA_LATERAL = ['calcular', 'ler_pdf', 'buscar_material', 'listar_materiais', 'ler_caderno', 'quiz', 'perguntar'];
const NATIVA = '66666666-6666-4666-8666-666666666666', PRINCIPAL = '77777777-7777-4777-8777-777777777777';
const ANTIGA = 'sc-88888888-8888-4888-8888-888888888888';
const caminho = (/** @type {string} */ id) => `/iso/conversations/opencode-${id}.json`;
const FALA = [{role: 'user', content: [{type: 'text', text: 'pergunta antiga'}]}];
/* Uma lateral de antes da atualização, com conversa, na matéria aberta. */
for (const [id, messages] of /** @type {Array<[string, any[]]>} */ ([[NATIVA, FALA], [PRINCIPAL, []]])) {
  P.conversas.set(`opencode-${id}.json`, JSON.stringify({
    schemaVersion: 1, engine: 'opencode', id, nativeSessionId: `ses_${id.slice(0, 8)}`, nativeEstablished: messages.length > 0, courseId: 'calculo', started: 1, preview: '', messages,
  }));
}
P.laterais.set(`sidechats/${ANTIGA}.json`, JSON.stringify({
  schemaVersion: 1, id: ANTIGA, engine: 'opencode', courseId: 'calculo', mainSession: caminho(PRINCIPAL), createdAt: 1, updatedAt: 1, draft: '', delivery: null,
  context: {mainSession: caminho(PRINCIPAL), refs: [], study: {title: '', xopp: ''}, at: 0, digest: '[Contexto do chat lateral]', key: 'k'},
  contextDeliveredKey: '', messages: FALA, session: null, claude: caminho(NATIVA),
}));
P.laterais.set('sidechats/index.json', JSON.stringify({version: 1, mapping: {[caminho(PRINCIPAL)]: ANTIGA}}));
P.estado.salvo = JSON.stringify({courseId: 'calculo', activeCourseId: 'calculo', session: caminho(PRINCIPAL), courseStates: {calculo: {session: caminho(PRINCIPAL)}}});

const {desk} = await P.abrirApp();
test.after(P.encerrar);
const pastaDe = (/** @type {string} */ id) => `/iso/opencode-workspaces/${id}`;

test('a lateral de antes da atualização muda na primeira abertura, e guarda a conversa', async () => {
  const {id} = await desk.sidechatOpen({});
  assert.equal(id, ANTIGA);
  await desk.sidechatWarm({id});
  assert.match(JSON.stringify((await desk.sidechatRead({id})).messages), /pergunta antiga/);
  assert.deepEqual(await P.ferramentas(pastaDe(NATIVA)), DA_LATERAL);
});

test('se o MCP cair, a lateral religa com a mesma lista', async () => {
  const antes = P.registrosMcp.length;
  P.estado.caiuMcp.add(pastaDe(NATIVA));
  await desk.sidechatPrompt({id: ANTIGA, text: 'mais uma', attemptId: 'x1'});
  assert.equal(P.registrosMcp.length, antes + 1);
  assert.equal(P.registrosMcp.at(-1).replace, true);
  assert.deepEqual(await P.ferramentas(pastaDe(NATIVA)), DA_LATERAL);
});

test('a lateral nova também; a conversa principal segue com dezessete e o livro com três', async () => {
  const {id} = await desk.sidechatOpen({fresh: true});
  await desk.sidechatWarm({id});
  assert.deepEqual(await P.ferramentas(P.ultimaPasta()), DA_LATERAL);
  assert.equal((await P.ferramentas(pastaDe(PRINCIPAL))).length, 18);
  await desk.livrosTutorAbrir(P.LIVRO);
  await desk.livrosTutorEnviar(P.LIVRO, {text: 'oi', ponto: null});
  assert.deepEqual(await P.ferramentas(P.ultimaPasta()), ['calcular', 'conferir_conta', 'ler_livro', 'ver_figura']);
});
