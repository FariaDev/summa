// @ts-check
/* Classificação das falhas do turno OpenCode no tradutor do tutor (#577):
   recusa de modelo, conta a reconectar, erro genérico e compactação
   automática que falhou — as frases curtas do catálogo, sem texto cru. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {criarTradutorTutor} from '../casca-real/tutor-fake.mjs';
import {parseMessage} from '../casca-real/src/i18n.mjs';
import {
  MSG_COMPACTACAO_FALHOU, MSG_COMPACTADA, MSG_MODELO_INDISPONIVEL, MSG_PROVEDOR_FALHOU, MSG_TURNO_FALHOU,
  detalheDoErro, ehRecusaDeConta, ehRecusaDeModelo, mensagemFalhaProvedor,
  mensagemRecusaConta,
} from '../casca-real/tutor-falhas.mjs';

const MODEL_NOT_FOUND = {
  type: 'provider.error', status: 400,
  message: "model_not_found: The 'gpt-6.2-astra' model is not supported when using Codex with a ChatGPT account.",
};
const INVALID_GRANT = {
  type: 'provider.auth', status: 400,
  message: 'xAI request failed (400): {"error":"invalid_grant","error_description":"Invalid or unknown refresh token"}',
};

test('falhas: classifica recusa de modelo, conta recusada e erro genérico', () => {
  assert.equal(ehRecusaDeModelo(MODEL_NOT_FOUND), true);
  assert.equal(ehRecusaDeModelo({message: 'quota exceeded'}), false);
  assert.equal(ehRecusaDeConta(INVALID_GRANT), true);
  assert.equal(ehRecusaDeConta({status: 401, message: 'unauthorized'}), true);
  assert.equal(ehRecusaDeConta({message: 'erro comum'}), false);
  assert.equal(parseMessage(mensagemRecusaConta('xai/grok-4.7'))?.args.provider, '\uE000opencodeProviders.grok');
  assert.equal(parseMessage(mensagemRecusaConta('openai/gpt-6.2-astra'))?.args.provider, '\uE000opencodeProviders.chatgpt');
  assert.equal(parseMessage(mensagemRecusaConta(''))?.key, 'opencode.event.providerAuthNoProvider');
  assert.equal(mensagemFalhaProvedor({message: 'Erro de teste do provedor.'}), MSG_PROVEDOR_FALHOU);
  assert.equal(mensagemFalhaProvedor({}), MSG_TURNO_FALHOU);
  assert.ok(detalheDoErro(MODEL_NOT_FOUND).includes('model_not_found'));
});


test('tradutor: recusa de modelo marca o turno e pede a troca para o padrão', () => {
  /** @type {Array<Record<string, any>>} */
  const eventos = [];
  /** @type {Array<{turnKey: string, model: string}>} */
  const recusas = [];
  const tradutor = criarTradutorTutor({
    emitir: (e) => eventos.push(e), conversationId: 'c',
    aoRecusarModelo: (info) => recusas.push(info),
  });
  tradutor.abrirTurno('run-modelo', 'openai/gpt-6.2-astra');
  tradutor.receberSse('session.step.started', {sessionID: 'ses_1', assistantMessageID: 'msg_a1'});
  tradutor.receberSse('session.step.failed', {sessionID: 'ses_1', assistantMessageID: 'msg_a1', error: MODEL_NOT_FOUND});
  tradutor.receberSse('session.execution.failed', {sessionID: 'ses_1', error: MODEL_NOT_FOUND});
  const marca = eventos.find((e) => e.type === 'turn_mark');
  assert.ok(marca, 'turn_mark emitido');
  assert.equal(marca.message, MSG_MODELO_INDISPONIVEL);
  assert.deepEqual(recusas, [{turnKey: 'run-modelo', model: 'openai/gpt-6.2-astra'}]);
  assert.equal(eventos.some((e) => e.type === 'desk_error'), false, 'recusa de modelo não vira erro genérico');
  assert.equal(eventos.at(-1)?.type, 'agent_settled');
  assert.equal(eventos.at(-1)?.isError, true);
});

test('tradutor: conta recusada cita o provedor do turno (Grok)', () => {
  const eventos = [];
  const tradutor = criarTradutorTutor({emitir: (e) => eventos.push(e), conversationId: 'c'});
  tradutor.abrirTurno('run-conta', 'xai/grok-4.7');
  tradutor.receberSse('session.step.started', {sessionID: 'ses_1', assistantMessageID: 'msg_a1'});
  tradutor.receberSse('session.execution.failed', {sessionID: 'ses_1', error: INVALID_GRANT});
  const marca = eventos.find((e) => e.type === 'turn_mark');
  assert.ok(marca, 'turn_mark emitido');
  assert.equal(marca.message, mensagemRecusaConta('xai/grok-4.7'));
  assert.equal(eventos.some((e) => e.type === 'desk_error'), false);
  assert.equal(eventos.at(-1)?.isError, true);
});

test('tradutor: erro genérico vira desk_error não fatal com a frase curta', () => {
  const eventos = [];
  const tradutor = criarTradutorTutor({emitir: (e) => eventos.push(e), conversationId: 'c'});
  tradutor.abrirTurno('run-erro', '');
  tradutor.receberSse('session.step.failed', {sessionID: 'ses_1', error: {message: 'Erro de teste do provedor.'}});
  tradutor.receberSse('session.execution.failed', {sessionID: 'ses_1', error: {message: 'Erro de teste do provedor.'}});
  const erro = eventos.find((e) => e.type === 'desk_error');
  assert.ok(erro, 'desk_error emitido');
  assert.equal(erro.message, MSG_PROVEDOR_FALHOU);
  assert.equal(erro.fatal, false);
  assert.equal(String(erro.message).includes('Erro de teste do provedor.'), false);
});

test('tradutor: compactação automática falha com cartão no histórico; sucesso avisa resumo', () => {
  const eventos = [];
  const tradutor = criarTradutorTutor({emitir: (e) => eventos.push(e), conversationId: 'c'});
  tradutor.abrirTurno('run-compact', '');
  tradutor.receberSse('session.compaction.started', {sessionID: 'ses_1', reason: 'threshold'});
  tradutor.receberSse('session.compaction.failed', {sessionID: 'ses_1', reason: 'threshold', error: {message: 'insufficient credits zzz'}});
  const erro = eventos.find((e) => e.type === 'desk_error');
  assert.ok(erro, 'desk_error da compactação emitido');
  assert.equal(erro.code, 'OPENCODE_COMPACT_FAILED');
  assert.equal(erro.message, MSG_COMPACTACAO_FALHOU);
  assert.equal(erro.fatal, false);

  const eventos2 = [];
  const tradutor2 = criarTradutorTutor({emitir: (e) => eventos2.push(e), conversationId: 'c'});
  tradutor2.abrirTurno('run-compact-ok', '');
  tradutor2.receberSse('session.compaction.started', {sessionID: 'ses_1', reason: 'threshold'});
  tradutor2.receberSse('session.compaction.ended', {sessionID: 'ses_1', reason: 'threshold', text: 'Resumo.'});
  const aviso = eventos2.find((e) => e.type === 'desk_warn' && e.code === 'OPENCODE_COMPACTED');
  assert.ok(aviso, 'aviso de compactação concluída');
  assert.equal(aviso.message, MSG_COMPACTADA);
});
