// @ts-check
/* B.8: quadros de ferramenta e diário, permissão auto-recusada fiel à
   1.5.3 e compactação manual por SSE — unidade do tradutor + integração
   contra o fake servindo (steps com ferramenta, compactação manual). */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

import {criarTradutorTutor} from '../casca-real/tutor-fake.mjs';
import {MSG_PERMISSAO_RECUSADA, MSG_PROVEDOR_FALHOU} from '../casca-real/tutor-falhas.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('tradutor B.8: tool.called/success viram execução + parte toolCall no fim', () => {
  /** @type {Array<Record<string, any>>} */
  const eventos = [];
  const tradutor = criarTradutorTutor({emitir: (e) => eventos.push(e), conversationId: 'conv-b8'});
  tradutor.abrirTurno('msg_u_b8a');
  tradutor.receberSse('session.step.started', {sessionID: 'ses_1', assistantMessageID: 'msg_a1'});
  tradutor.receberSse('session.tool.called', {sessionID: 'ses_1', assistantMessageID: 'msg_a1', id: 'call_1', name: 'mesa_geogebra', input: {codigo: 'A=(1,2)'}});
  tradutor.receberSse('session.tool.success', {sessionID: 'ses_1', assistantMessageID: 'msg_a1', id: 'call_1', content: [{type: 'text', text: 'feito'}]});
  tradutor.receberSse('session.text.ended', {sessionID: 'ses_1', assistantMessageID: 'msg_a1', text: 'Pronto.'});
  tradutor.receberSse('session.execution.succeeded', {sessionID: 'ses_1'});
  const inicio = eventos.find((e) => e.type === 'tool_execution_start');
  const fim = eventos.find((e) => e.type === 'tool_execution_end');
  assert.ok(inicio, 'tool_execution_start emitido');
  assert.equal(inicio.toolCallId, 'call_1');
  assert.ok(fim, 'tool_execution_end emitido');
  assert.equal(fim.isError, false);
  const fimMsg = eventos.find((e) => e.type === 'message_end');
  const parte = fimMsg.message.content.find((/** @type {any} */ c) => c.type === 'toolCall');
  assert.ok(parte, 'parte toolCall presente no message_end');
  assert.equal(parte.name, 'mesa_geogebra');
});

test('tradutor B.8: tool.failed vira tool_execution_end com erro', () => {
  /** @type {Array<Record<string, any>>} */
  const eventos = [];
  const tradutor = criarTradutorTutor({emitir: (e) => eventos.push(e), conversationId: 'conv-b8'});
  tradutor.abrirTurno('msg_u_b8b');
  tradutor.receberSse('session.tool.called', {sessionID: 'ses_1', assistantMessageID: 'msg_a2', id: 'call_2', name: 'mesa_quiz', input: {}});
  tradutor.receberSse('session.tool.failed', {sessionID: 'ses_1', assistantMessageID: 'msg_a2', id: 'call_2', error: {message: 'falhou feio'}});
  tradutor.receberSse('session.execution.succeeded', {sessionID: 'ses_1'});
  const fim = eventos.find((e) => e.type === 'tool_execution_end');
  assert.ok(fim);
  assert.equal(fim.isError, true);
});

test('tradutor B.8: permission.asked é auto-recusada com aviso fiel', () => {
  /** @type {any[]} */
  const recusadas = [];
  /** @type {Array<Record<string, any>>} */
  const eventos = [];
  const tradutor = criarTradutorTutor({
    emitir: (e) => eventos.push(e), conversationId: 'conv-b8',
    aoRecusarPermissao: (id, pedido) => recusadas.push([id, pedido]),
  });
  tradutor.abrirTurno('msg_u_b8c');
  tradutor.receberSse('permission.asked', {sessionID: 'ses_1', id: 'perm_1', action: 'read', resources: ['/fora/x.pdf']});
  assert.equal(recusadas.length, 1);
  assert.equal(recusadas[0][0], 'perm_1');
  const aviso = eventos.find((e) => e.type === 'desk_warn');
  assert.ok(aviso, 'desk_warn emitido');
  assert.equal(aviso.code, 'OPENCODE_PERMISSION_REFUSED');
  assert.equal(aviso.message, MSG_PERMISSAO_RECUSADA);
  assert.deepEqual(tradutor.permissoesPendentes(), []);
});

test('tradutor B.8: compactação manual resolve com o resumo; falha rejeita em PT', async () => {
  const eventos = [];
  const tradutor = criarTradutorTutor({emitir: (e) => eventos.push(e), conversationId: 'conv-b8'});
  const promessa = tradutor.aguardarCompactacao();
  tradutor.receberSse('session.compaction.started', {sessionID: 'ses_1', reason: 'manual'});
  tradutor.receberSse('session.compaction.ended', {sessionID: 'ses_1', reason: 'manual', text: 'Resumo falso da conversa.'});
  assert.equal(await promessa, 'Resumo falso da conversa.');

  const tradutor2 = criarTradutorTutor({emitir: () => {}, conversationId: 'conv-b8'});
  const promessa2 = tradutor2.aguardarCompactacao();
  tradutor2.receberSse('session.compaction.failed', {sessionID: 'ses_1', reason: 'manual', error: {message: 'boom interno'}});
  await assert.rejects(promessa2, /compact/i);
});

test('tradutor B.8: settle cancela permissões pendentes sem resposta', () => {
  /** @type {any[]} */
  const recusadas = [];
  const tradutor = criarTradutorTutor({
    emitir: () => {}, conversationId: 'conv-b8',
    aoRecusarPermissao: (id) => recusadas.push(id),
  });
  tradutor.abrirTurno('msg_u_b8d');
  tradutor.receberSse('permission.asked', {sessionID: 'ses_1', id: 'perm_9', action: 'bash'});
  tradutor.receberSse('session.execution.succeeded', {sessionID: 'ses_1'});
  // a recusa imediata já sai no pedido; nada fica pendente após o settle
  assert.deepEqual(tradutor.permissoesPendentes(), []);
  assert.ok(recusadas.includes('perm_9'));
});

test('integração B.8: turno com ferramenta + compactação manual contra o fake servindo', async () => {
  const caminhoFake = process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ, 'testes-fakes', 'fake-opencode.mjs');
  const fake = await import(pathToFileURL(caminhoFake).href).catch(() => {
    throw new Error(`fake-opencode.mjs não achado em ${caminhoFake}; esperado o fake do repo em testes-fakes/ (SUMMA_NATIVO_FAKE_OPENCODE sobrepõe).`);
  });
  const serve = await fake.createFakeOpencodeServe({
    password: 'segr3do-b8',
    steps: [
      {tool: {name: 'mesa_geogebra', id: 'call_int1', input: {codigo: 'B=(2,3)'}, output: 'ok'}, text: 'Desenhei o ponto.'},
    ],
    manualCompact: 'ended',
  });
  const autenticacao = `Basic ${Buffer.from('opencode:segr3do-b8').toString('base64')}`;
  /** @type {Array<Record<string, any>>} */
  const eventos = [];
  let liquidarTurno = () => {};
  const liquidado = new Promise((resolve) => { liquidarTurno = resolve; });
  const tradutor = criarTradutorTutor({
    emitir: (e) => { eventos.push(e); if (e.type === 'agent_settled') liquidarTurno(); },
    conversationId: 'conv-int-b8',
  });
  const controlador = new AbortController();
  try {
    const fluxo = await fetch(`${serve.url}/api/event`, {
      headers: {authorization: autenticacao, accept: 'text/event-stream'},
      signal: controlador.signal,
    });
    assert.equal(fluxo.ok, true);
    const leitura = (async () => {
      const leitor = fluxo.body.getReader();
      const decodificador = new TextDecoder();
      let resto = '';
      for (;;) {
        const {done, value} = await leitor.read();
        if (done) break;
        resto += decodificador.decode(value, {stream: true}).replace(/\r\n/g, '\n');
        let at;
        while ((at = resto.indexOf('\n\n')) >= 0) {
          const bloco = resto.slice(0, at);
          resto = resto.slice(at + 2);
          const bruto = bloco.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
          if (!bruto) continue;
          const quadro = JSON.parse(bruto);
          tradutor.receberSse(quadro.type, quadro.data || {});
        }
      }
    })();
    await fetch(`${serve.url}/api/session`, {
      method: 'POST', headers: {authorization: autenticacao, 'content-type': 'application/json'},
      body: JSON.stringify({id: 'ses_int-b8'}),
    });
    tradutor.aguardarAceite();
    const prompt = await fetch(`${serve.url}/api/session/ses_int-b8/prompt`, {
      method: 'POST', headers: {authorization: autenticacao, 'content-type': 'application/json'},
      body: JSON.stringify({id: 'msg_u_int', text: 'Desenha um ponto.', resume: true}),
    });
    const corpoPrompt = await prompt.json();
    tradutor.abrirTurno(corpoPrompt.data.id);
    await Promise.race([
      liquidado,
      new Promise((_, reject) => setTimeout(() => reject(new Error('turno com ferramenta não liquidou em 10 s')), 10000)),
    ]);
    const inicio = eventos.find((e) => e.type === 'tool_execution_start');
    assert.ok(inicio, 'tool_execution_start contra o fake');
    assert.equal(inicio.toolCallId, 'call_int1');

    const promessaResumo = tradutor.aguardarCompactacao();
    await fetch(`${serve.url}/api/session/ses_int-b8/compact`, {
      method: 'POST', headers: {authorization: autenticacao, 'content-type': 'application/json'},
      body: JSON.stringify({id: 'msg_c_int'}),
    });
    const resumo = await Promise.race([
      promessaResumo,
      new Promise((_, reject) => setTimeout(() => reject(new Error('compactação não resolveu em 10 s')), 10000)),
    ]);
    assert.equal(resumo, 'Resumo falso da conversa.');
    controlador.abort();
    await leitura.catch(() => {});
  } finally {
    controlador.abort();
    await serve.close();
  }
});

test('tradutor (adendo B8c): sessão morta após recusa mostra o texto do catálogo, não o genérico', () => {
  const eventos = [];
  const tradutor = criarTradutorTutor({emitir: (e) => eventos.push(e), conversationId: 'conv-b10'});
  tradutor.abrirTurno('msg_u_b8c10');
  tradutor.receberSse('permission.asked', {sessionID: 'ses_1', id: 'perm_10', action: 'read', resources: ['/fora/y.pdf']});
  tradutor.receberSse('session.error', {sessionID: 'ses_1', error: {message: 'algo interno'}});
  const erro = eventos.find((e) => e.type === 'desk_error');
  assert.ok(erro, 'desk_error emitido no fim da sessão');
  assert.equal(erro.message, MSG_PERMISSAO_RECUSADA);

  /* Sem recusa no turno, o erro genérico segue a classe fiel (providerFailed). */
  const eventos2 = [];
  const tradutor2 = criarTradutorTutor({emitir: (e) => eventos2.push(e), conversationId: 'conv-b10'});
  tradutor2.abrirTurno('msg_u_b8c11');
  tradutor2.receberSse('session.error', {sessionID: 'ses_1', error: {message: 'algo interno'}});
  const erro2 = eventos2.find((e) => e.type === 'desk_error');
  assert.equal(erro2.message, MSG_PROVEDOR_FALHOU);
});
