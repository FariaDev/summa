// @ts-check
/* O tutor sem as ferramentas da Summa: a janela fica sabendo, diz o que fazer
   e o aviso sai quando elas voltam. A janela inteira contra o servidor falso. */
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {abrirApp, encerrar, estado, perguntar} from './apoio-tutor-ferramentas.mjs';
import {createToolsNotice} from '../casca-real/src/tools-notice.mjs';
import {pickContextNotice} from '../casca-real/src/context-notice.mjs';
import {esperarMcpMesaNaPasta} from '../casca-real/tutor-mcp-shim.mjs';

after(() => encerrar());

test('o aviso é da conversa, oferece tentar de novo e sai quando as ferramentas voltam', async () => {
  let aberta = 'a';
  /** @type {(r: any) => void} */ let responder = () => {};
  const aviso = createToolsNotice({
    changed: () => {}, conversation: () => aberta,
    retry: () => new Promise((resolve) => { responder = resolve; }),
  });
  aviso.failed('b');
  assert.deepEqual(aviso.notices(), [], 'a falha de outra conversa não aparece nesta');
  aberta = 'b';
  assert.equal(aviso.notices()[0].id, 'tools');
  const semBotao = async (/** @type {any} */ resposta) => {
    aviso.notices()[0].actions[0].run();
    assert.equal(aviso.notices()[0].actions.length, 0, 'sem segundo clique enquanto tenta');
    responder(resposta);
    await new Promise((resolve) => setImmediate(resolve));
  };
  await semBotao({ok: false});
  assert.equal(aviso.notices()[0].actions.length, 1, 'não voltaram: segue avisando');
  await semBotao({ok: true});
  assert.deepEqual(aviso.notices(), []);
  aviso.failed('b');
  aviso.ready('b');
  assert.deepEqual(aviso.notices(), [], 'voltar sozinhas também tira');
});

test('vem depois de sem internet e antes da prova', () => {
  const de = (/** @type {string} */ id) => ({id, text: id, actions: []});
  assert.equal(pickContextNotice([de('exam'), de('tools')])?.id, 'tools');
  assert.equal(pickContextNotice([de('tools'), de('offline')])?.id, 'offline');
});

test('o motivo dado pelo OpenCode vai para o registro do app', async () => {
  const erro = 'Connection closed: MCP server process exited with code 1';
  const desfecho = await esperarMcpMesaNaPasta({
    pasta: '/p', tutorHttp: async () => ({status: 200, payload: {data: [{name: 'mesa', status: {status: 'failed', error: erro}}]}}),
  });
  assert.equal(desfecho.connected, false);
  assert.match(String(desfecho.reason), /exited with code 1/);
});

test('a falha avisa, "Tentar de novo" religa e a janela sabe que voltaram', async () => {
  const {desk} = await abrirApp('sem-ferramentas');
  /** @type {any[]} */ const eventos = [];
  desk.onEvent((/** @type {any} */ e) => { if (e?.code === 'OPENCODE_MCP_FAILED' || e?.type === 'desk_tools_ready') eventos.push(e); });
  estado.mcpFalha = 'Connection closed: MCP server process exited with code 1';
  try {
    const nova = await desk.newSession();
    await perguntar(desk, {text: 'monte um quadro'});
    assert.ok(eventos.length >= 1, 'a janela soube da falha');
    assert.ok(eventos.every((e) => e.type === 'desk_warn' && e.conversationId === nova.session), JSON.stringify(eventos));
    assert.deepEqual(await desk.tutorToolsRetry(), {ok: false});
    estado.mcpFalha = '';
    assert.deepEqual(await desk.tutorToolsRetry(), {ok: true});
    assert.equal(eventos.at(-1).type, 'desk_tools_ready');
    assert.equal(eventos.at(-1).conversationId, nova.session);
    const total = eventos.length;
    await perguntar(desk, {text: 'de novo'});
    assert.equal(eventos.length, total, 'com tudo ligado, nada a dizer');
  } finally {
    estado.mcpFalha = '';
  }
});
