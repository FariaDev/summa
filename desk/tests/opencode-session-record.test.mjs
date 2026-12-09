/* Adoção e gravação do `ses_` do OpenCode (#767/#771): o servidor cunha o id,
   o adaptador o adota e grava no descritor uma vez; a falha não derruba a
   ligação — loga uma vez por período pendente e a próxima chamada tenta de
   novo, porque sem nova tentativa a reabertura cunharia outra sessão vazia e
   o histórico do motor se perderia. O callback que declina (`false`, o host
   já trocou de conversa) mantém a gravação pendente.
   Sem Electron e sem servidor: adaptador falso com nome. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {adoptSession, recordSessionId} = require('../src/agents/opencode-session-record.mts');

function fakeAdapter(overrides = {}) {
  const calls = {recorded: [], logs: []};
  const adapter = {
    sessionId: 'ses_servidor',
    reader: {sessionId: ''},
    sessionIdRecorded: false,
    sessionIdFailureLogged: false,
    options: {onSessionId: async (id) => { calls.recorded.push(id); }},
    log: (engine, text) => calls.logs.push([engine, text]),
    ...overrides,
  };
  return {adapter, calls};
}

test('adoptSession fixa o ses_ no adaptador e no leitor, zera as flags e grava no descritor', async () => {
  const {adapter, calls} = fakeAdapter({sessionIdRecorded: true, sessionIdFailureLogged: true});
  await adoptSession(adapter, 'ses_novo');
  assert.equal(adapter.sessionId, 'ses_novo');
  assert.equal(adapter.reader.sessionId, 'ses_novo');
  assert.deepEqual(calls.recorded, ['ses_novo'], 'o id do servidor foi gravado uma vez');
  assert.equal(adapter.sessionIdRecorded, true);
  assert.equal(adapter.sessionIdFailureLogged, false);
});

test('recordSessionId já gravado, sem ses_ ou sem callback não chama o descritor', async () => {
  const recorded = fakeAdapter({sessionIdRecorded: true});
  await recordSessionId(recorded.adapter);
  assert.deepEqual(recorded.calls.recorded, []);

  const withoutId = fakeAdapter({sessionId: ''});
  await recordSessionId(withoutId.adapter);
  assert.deepEqual(withoutId.calls.recorded, [], 'sem ses_ conhecido nada é gravado');

  const withoutCallback = fakeAdapter({options: {}});
  await recordSessionId(withoutCallback.adapter);
  assert.equal(withoutCallback.adapter.sessionIdRecorded, false);
});

test('a gravação é idempotente: a segunda chamada boa não telefona de novo', async () => {
  const {adapter, calls} = fakeAdapter();
  await recordSessionId(adapter);
  await recordSessionId(adapter);
  assert.deepEqual(calls.recorded, ['ses_servidor']);
  assert.equal(adapter.sessionIdRecorded, true);
});

test('o callback que declina (false) mantém a gravação pendente para a próxima chamada', async () => {
  const {adapter, calls} = fakeAdapter();
  adapter.options.onSessionId = async (id) => { calls.recorded.push(id); return false; };
  adapter.sessionIdFailureLogged = true;
  await recordSessionId(adapter);
  assert.equal(adapter.sessionIdRecorded, false, 'declinado não é gravado');
  assert.equal(adapter.sessionIdFailureLogged, true, 'declinar não apaga o registro da falha anterior');
  adapter.options.onSessionId = async (id) => { calls.recorded.push(id); };
  await recordSessionId(adapter);
  assert.equal(adapter.sessionIdRecorded, true, 'a chamada seguinte tenta de novo e grava');
  assert.equal(adapter.sessionIdFailureLogged, false);
  assert.deepEqual(calls.recorded, ['ses_servidor', 'ses_servidor']);
});

test('se o ses_ troca durante a gravação, o registro não fecha no id velho', async () => {
  const {adapter} = fakeAdapter();
  adapter.options.onSessionId = async () => { adapter.sessionId = 'ses_trocado'; };
  await recordSessionId(adapter);
  assert.equal(adapter.sessionIdRecorded, false, 'o id capturado já não é o atual');
});

test('falha ao gravar loga uma vez por período pendente, com a causa, e não derruba a ligação', async () => {
  const {adapter, calls} = fakeAdapter();
  adapter.options.onSessionId = async () => { throw new Error('disco cheio'); };
  await recordSessionId(adapter);
  await recordSessionId(adapter);
  assert.equal(adapter.sessionIdRecorded, false);
  assert.equal(adapter.sessionIdFailureLogged, true);
  assert.deepEqual(calls.logs, [['opencode', 'id da sessão não gravado no descritor: disco cheio']],
    'a segunda falha tenta de novo mas não loga de novo');
});

test('a causa logada é a mensagem do erro, o texto lançado ou o valor lançado', async () => {
  const fromString = fakeAdapter();
  fromString.adapter.options.onSessionId = async () => { throw 'falha crua'; };
  await recordSessionId(fromString.adapter);
  assert.deepEqual(fromString.calls.logs, [['opencode', 'id da sessão não gravado no descritor: falha crua']]);

  const fromNull = fakeAdapter();
  fromNull.adapter.options.onSessionId = async () => { throw null; };
  await recordSessionId(fromNull.adapter);
  assert.deepEqual(fromNull.calls.logs, [['opencode', 'id da sessão não gravado no descritor: null']]);

  const fromObject = fakeAdapter();
  fromObject.adapter.options.onSessionId = async () => { throw {motivo: 'x'}; };
  await recordSessionId(fromObject.adapter);
  assert.deepEqual(fromObject.calls.logs, [['opencode', 'id da sessão não gravado no descritor: [object Object]']]);
});

test('depois da falha, uma gravação boa fecha o período e limpa o registro', async () => {
  const {adapter, calls} = fakeAdapter();
  let failing = true;
  adapter.options.onSessionId = async (id) => {
    calls.recorded.push(id);
    if (failing) throw new Error('temporário');
  };
  await recordSessionId(adapter);
  assert.equal(adapter.sessionIdFailureLogged, true);
  failing = false;
  await recordSessionId(adapter);
  assert.equal(adapter.sessionIdRecorded, true);
  assert.equal(adapter.sessionIdFailureLogged, false);
  assert.equal(calls.logs.length, 1);
});

test('adoptSession com gravação falhando fica pendente e a próxima recordSessionId repete', async () => {
  const {adapter, calls} = fakeAdapter();
  adapter.options.onSessionId = async () => { throw new Error('ainda não'); };
  await adoptSession(adapter, 'ses_adotado');
  assert.equal(adapter.sessionId, 'ses_adotado');
  assert.equal(adapter.reader.sessionId, 'ses_adotado');
  assert.equal(adapter.sessionIdRecorded, false);
  assert.deepEqual(calls.logs, [['opencode', 'id da sessão não gravado no descritor: ainda não']]);
});
