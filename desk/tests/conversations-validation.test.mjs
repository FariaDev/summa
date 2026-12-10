/* Validação e projeções do descritor de conversa (#546, rodada 2): cada
   campo do schema nos dois lados da fronteira, a mensagem de erro com o
   valor recebido e o formato esperado, a imutabilidade de
   importedTranscript/origin/handoff, a contenção por caminho real e os
   metadados que a lista mostra. Um descritor adulterado nunca vira conversa
   silenciosa — é null ou erro nomeado, porque a alternativa é o aluno
   reabrir a conversa errada. Só fs temporário, sem Electron nem motor. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {tempDir} from './temp-dir.mjs';

const require = createRequire(import.meta.url);
const conversations = require('../src/agents/conversations.cjs');
const turn = require('../src/agents/conversation-turn.cjs');
const {MAX_PATH, MAX_HANDOFF_BYTES} = require('../src/agents/conversation-handoff.cjs');

const MAX_DESCRIPTOR_BYTES = 13 * 1024 * 1024;
const MAX_MESSAGES_BYTES = 12 * 1024 * 1024;
const stored = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, value) => fs.writeFileSync(file, JSON.stringify(value));
const fala = (text) => ({role: 'user', content: [{type: 'text', text}]});
const sidecarOf = (file) => `${file}${conversations.TURN_METADATA_SUFFIX}`;

function setup(options = {}) {
  const runtime = tempDir('mesa-conv-validation');
  const file = conversations.createNativeConversation({runtime, engine: 'claude', courseId: 'c1', ...options});
  return {runtime, file, base: stored(file)};
}

function readWith(runtime, file, descriptor) {
  writeJson(file, descriptor);
  return conversations.readNativeConversation(file, {runtime});
}

test('cada campo do descritor reprova fora do contrato e passa na fronteira exata', () => {
  const {runtime, file, base} = setup();
  const invalid = [
    ['courseId com 401', {...base, courseId: 'x'.repeat(401)}],
    ['courseId que é array de 1', {...base, courseId: ['x']}],
    ['courseId número', {...base, courseId: 42}],
    ['started negativo', {...base, started: -1}],
    ['started texto', {...base, started: 'agora'}],
    ['model com 401', {...base, model: 'm'.repeat(401)}],
    ['model número', {...base, model: 42}],
    ['effort com 25', {...base, effort: 'e'.repeat(25)}],
    ['effort número', {...base, effort: 42}],
    ['pinnedExecutable além do teto', {...base, pinnedExecutable: 'p'.repeat(MAX_PATH + 1)}],
    ['delivery inválida', {...base, delivery: {id: '', status: 'accepted'}}],
    ['nativeTurns texto', {...base, nativeTurns: 'x'}],
    ['nativeTurns com user número', {...base, nativeTurns: [{user: 1, messageId: 'm'}]}],
    ['nativeTurns com 201', {...base, nativeTurns: Array.from({length: 201}, () => ({user: 'u', messageId: 'm'}))}],
    ['importedTranscript com 50001', {...base, importedTranscript: 't'.repeat(50_001)}],
    ['importedPrefixLength negativo', {...base, importedPrefixLength: -1}],
    ['importedPrefixLength fracionário', {...base, importedPrefixLength: 1.5}],
    ['importedPrefixLength com 5001', {...base, importedPrefixLength: 5001}],
    ['origin sem sessão', {...base, origin: {session: '', engine: 'pi'}}],
    ['origin com engine estranho', {...base, origin: {session: 's', engine: 'gpt'}}],
    ['origin texto', {...base, origin: 'x'}],
    ['handoff com kind estranho', {...base, handoff: {kind: 'x', bytes: 1, createdAt: 1}}],
    ['handoff com bytes negativo', {...base, handoff: {kind: 'digest', bytes: -1, createdAt: 1}}],
    ['handoff fracionário', {...base, handoff: {kind: 'digest', bytes: 1.5, createdAt: 1}}],
    ['handoff acima do teto de bytes', {...base, handoff: {kind: 'digest', bytes: MAX_HANDOFF_BYTES + 1, createdAt: 1}}],
    ['handoff com createdAt negativo', {...base, handoff: {kind: 'digest', bytes: 1, createdAt: -1}}],
    ['id que é array com o uuid dentro', {...base, id: [base.id]}],
    ['id de outro arquivo', {...base, id: '11111111-2222-4333-8444-555555555555'}],
    ['schemaVersion 2', {...base, schemaVersion: 2}],
    ['engine que não é o do nome do arquivo', {...base, engine: 'opencode'}],
    ['messages texto', {...base, messages: 'x'}],
  ];
  for (const [name, descriptor] of invalid) {
    assert.equal(readWith(runtime, file, descriptor), null, name);
  }

  const valid = [
    ['courseId com 400', {...base, courseId: 'x'.repeat(400)}],
    ['started zero', {...base, started: 0}],
    ['started fracionário positivo', {...base, started: 0.5}],
    ['model com 400', {...base, model: 'm'.repeat(400)}],
    ['effort com 24', {...base, effort: 'e'.repeat(24)}],
    ['pinnedExecutable no teto', {...base, pinnedExecutable: 'p'.repeat(MAX_PATH)}],
    ['nativeTurns com 200', {...base, nativeTurns: Array.from({length: 200}, () => ({user: 'u', messageId: 'm'}))}],
    ['importedTranscript com 50000', {...base, importedTranscript: 't'.repeat(50_000)}],
    ['importedPrefixLength zero', {...base, importedPrefixLength: 0}],
    ['importedPrefixLength com 5000', {...base, importedPrefixLength: 5000}],
    ['origin mínima', {...base, origin: {session: 's', engine: 'pi'}}],
    ['handoff mínimo', {...base, handoff: {kind: 'digest', bytes: 0, createdAt: 0}}],
    ['handoff no teto de bytes', {...base, handoff: {kind: 'none', bytes: MAX_HANDOFF_BYTES, createdAt: 1}}],
  ];
  for (const [name, descriptor] of valid) {
    assert.notEqual(readWith(runtime, file, descriptor), null, name);
  }
});

test('mensagem fora do contrato reprova nos limites de contagem, partes e campos', () => {
  const {runtime, file, base} = setup();
  const part = {type: 'text', text: 'x'};
  const withMessage = (message) => ({...base, messages: [message]});
  const invalid = [
    ['mensagem texto', 'x'],
    ['mensagem nula', null],
    ['papel system', {role: 'system', content: [part]}],
    ['content texto', {role: 'user', content: 'x'}],
    ['201 partes', {role: 'user', content: Array.from({length: 201}, () => part)}],
    ['timestamp zero', {...fala('x'), timestamp: 0}],
    ['timestamp negativo', {...fala('x'), timestamp: -1}],
    ['timestamp texto', {...fala('x'), timestamp: 'x'}],
    ['model da mensagem com 401', {...fala('x'), model: 'm'.repeat(401)}],
    ['modelName com 401', {...fala('x'), modelName: 'm'.repeat(401)}],
    ['toolCallId com 201', {...fala('x'), toolCallId: 't'.repeat(201)}],
    ['toolCallId número', {...fala('x'), toolCallId: 42}],
    ['isError texto', {...fala('x'), isError: 'sim'}],
    ['parte desconhecida', {role: 'user', content: [{type: 'mystery'}]}],
  ];
  for (const [name, message] of invalid) {
    assert.equal(readWith(runtime, file, withMessage(message)), null, name);
  }

  const valid = [
    ['papel toolResult', {role: 'toolResult', content: [part]}],
    ['200 partes', {role: 'user', content: Array.from({length: 200}, () => part)}],
    ['timestamp 1', {...fala('x'), timestamp: 1}],
    ['model com 400', {...fala('x'), model: 'm'.repeat(400)}],
    ['modelName com 400', {...fala('x'), modelName: 'm'.repeat(400)}],
    ['toolCallId com 200', {...fala('x'), toolCallId: 't'.repeat(200)}],
    ['isError verdadeiro', {...fala('x'), isError: true}],
  ];
  for (const [name, message] of valid) {
    assert.notEqual(readWith(runtime, file, withMessage(message)), null, name);
  }

  const unit = {role: 'user', content: [part]};
  assert.notEqual(readWith(runtime, file, {...base, messages: Array.from({length: 5000}, () => unit)}), null, '5000 mensagens exatas cabem');
  assert.equal(readWith(runtime, file, {...base, messages: Array.from({length: 5001}, () => unit)}), null, '5001 não');
});

function sizedPartsMessage(total) {
  const parts = [];
  let rest = total;
  while (rest > 0) {
    const length = Math.min(rest, 400_000);
    parts.push({type: 'text', text: 'x'.repeat(length)});
    rest -= length;
  }
  return {role: 'user', content: parts};
}

test('o teto de bytes das mensagens é exato: MAX_MESSAGES_BYTES lê, um byte além é null', () => {
  const {runtime, file, base} = setup();
  const bytesOf = (messages) => Buffer.byteLength(JSON.stringify(messages), 'utf8');
  let total = 0;
  for (let attempt = 0; attempt < 6; attempt++) {
    const current = bytesOf([sizedPartsMessage(total)]);
    if (current === MAX_MESSAGES_BYTES) break;
    total += MAX_MESSAGES_BYTES - current;
  }
  const exact = [sizedPartsMessage(total)];
  assert.equal(bytesOf(exact), MAX_MESSAGES_BYTES);
  assert.notEqual(readWith(runtime, file, {...base, messages: exact}), null);

  const over = [sizedPartsMessage(total + 1)];
  assert.equal(bytesOf(over), MAX_MESSAGES_BYTES + 1);
  assert.equal(readWith(runtime, file, {...base, messages: over}), null);
});

test('o teto do arquivo do descritor é exato: 13 MiB lê, um byte além é null', () => {
  const {runtime, file, base} = setup();
  const overhead = Buffer.byteLength(JSON.stringify({...base, pad: ''}), 'utf8');
  const exactPad = 'x'.repeat(MAX_DESCRIPTOR_BYTES - overhead);
  const exact = readWith(runtime, file, {...base, pad: exactPad});
  assert.notEqual(exact, null, 'exatamente no teto o descritor ainda lê');
  assert.equal(readWith(runtime, file, {...base, pad: `${exactPad}x`}), null, 'um byte além, nem o descritor');
});

test('create recusa runtime, engine e effort fora do formato, com a mensagem completa', () => {
  const runtime = tempDir('mesa-conv-validation-create');
  const cases = [
    [{runtime: ''}, 'runtime inválido: recebido ""; esperado string(1..)'],
    [{runtime: 0}, 'runtime inválido: recebido 0; esperado string(1..)'],
    [{runtime: undefined}, 'runtime inválido: recebido undefined; esperado string(1..)'],
    [{runtime: 42}, 'runtime inválido: recebido 42; esperado string(1..)'],
    [{runtime, engine: 'gpt'}, 'engine inválido: recebido "gpt"; esperado claude|opencode'],
    [{runtime, engine: 'claude', effort: 'e'.repeat(25)}, `effort inválido: recebido "${'e'.repeat(25)}"; esperado string(0..24)`],
    [{runtime, engine: 'claude', effort: 42}, 'effort inválido: recebido 42; esperado string(0..24)'],
    [{runtime, engine: 'claude', importedTranscript: 't'.repeat(50_001)}, 'importedTranscript inválido: recebido string(50001); esperado string(0..50000)'],
    [{runtime, engine: 'claude', origin: {session: '', engine: 'pi'}}, 'origin inválido: recebido {session, engine}; esperado {session: string(1..4096), engine: pi|claude|opencode}'],
    [{runtime, engine: 'claude', handoff: {kind: 'x', bytes: 1, createdAt: 1}}, 'handoff inválido: recebido {kind, bytes, createdAt}; esperado {kind: digest|none, bytes: integer(0..10485760), createdAt: number(0..)}'],
  ];
  for (const [options, message] of cases) {
    assert.throws(() => conversations.createNativeConversation(options), (error) => error.message === message, message);
  }
});

test('create trunca curso e modelo no teto e ignora tipo errado sem lançar', () => {
  const runtime = tempDir('mesa-conv-validation-truncate');
  const long = conversations.createNativeConversation({runtime, engine: 'claude', courseId: 'c'.repeat(500), model: 'm'.repeat(500), effort: 'high'});
  const longRecord = conversations.readNativeConversation(long, {runtime});
  assert.equal(longRecord.courseId.length, 400);
  assert.equal(longRecord.model.length, 400);
  assert.equal(longRecord.effort, 'high');

  const odd = conversations.createNativeConversation({runtime, engine: 'claude', courseId: 42, model: 42});
  const oddRecord = conversations.readNativeConversation(odd, {runtime});
  assert.equal(oddRecord.courseId, '');
  assert.equal(oddRecord.model, undefined);

  const emptyModel = conversations.createNativeConversation({runtime, engine: 'claude', model: ''});
  assert.equal(conversations.readNativeConversation(emptyModel, {runtime}).model, undefined);
});

test('update recusa patch e campos fora do formato, com valor, esperado e código, sem tocar no arquivo', () => {
  const {runtime, file} = setup();
  const before = fs.readFileSync(file, 'utf8');
  const mid = MAX_PATH;
  const cases = [
    [null, 'patch da sessão nativa inválido: recebido null; esperado object'],
    ['texto', 'patch da sessão nativa inválido: recebido "texto"; esperado object'],
    [{nativeEstablished: 'sim'}, 'nativeEstablished inválido: recebido "sim"; esperado boolean'],
    [{courseId: 'x'.repeat(401)}, 'courseId inválido: recebido string(401); esperado string(0..400)'],
    [{courseId: 42}, 'courseId inválido: recebido 42; esperado string(0..400)'],
    [{started: -1}, 'started inválido: recebido -1; esperado number(0..)'],
    [{started: 'x'}, 'started inválido: recebido "x"; esperado number(0..)'],
    [{preview: 'p'.repeat(4001)}, 'preview inválido: recebido string(4001); esperado string(0..4000)'],
    [{model: 'm'.repeat(401)}, 'model inválido: recebido string(401); esperado string(0..400)|null'],
    [{effort: 'e'.repeat(25)}, `effort inválido: recebido "${'e'.repeat(25)}"; esperado string(0..24)|null`],
    [{pinnedExecutable: 'p'.repeat(mid + 1)}, `pinnedExecutable inválido: recebido string(${mid + 1}); esperado string(0..${mid})|null`],
    [{delivery: {id: '', status: 'accepted'}}, 'delivery inválido: recebido {id, status}; esperado {id: string(1..200), status}|null'],
    [{importedPrefixLength: -1}, 'importedPrefixLength inválido: recebido -1; esperado integer(0..5000)'],
    [{importedPrefixLength: 1.5}, 'importedPrefixLength inválido: recebido 1.5; esperado integer(0..5000)'],
    [{importedPrefixLength: 5001}, 'importedPrefixLength inválido: recebido 5001; esperado integer(0..5000)'],
    [{messages: 'x'}, 'messages inválido: recebido "x"; esperado array|null'],
    [{importedTranscript: 't'.repeat(50_001)}, 'importedTranscript inválido: recebido string(50001); esperado string(0..50000)'],
    [{origin: {session: '', engine: 'pi'}}, 'origin inválido: recebido {session, engine}; esperado {session: string(1..4096), engine: pi|claude|opencode}'],
    [{handoff: {kind: 'x', bytes: 1, createdAt: 1}}, 'handoff inválido: recebido {kind, bytes, createdAt}; esperado {kind: digest|none, bytes: integer(0..10485760), createdAt: number(0..)}'],
  ];
  for (const [patch, message] of cases) {
    assert.throws(
      () => conversations.updateNativeConversation(file, patch, {runtime}),
      (error) => error.code === 'CLAUDE_DESCRIPTOR_PATCH' && error.message === message,
      message,
    );
  }
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'nenhum patch inválido chegou ao disco');
});

test('update aceita as fronteiras exatas e null remove os opcionais', () => {
  const {runtime, file} = setup({model: 'm1', effort: 'low'});
  assert.equal(conversations.updateNativeConversation(file, {started: 0}, {runtime}).started, 0);
  assert.equal(conversations.updateNativeConversation(file, {importedPrefixLength: 5000}, {runtime}).importedPrefixLength, 5000);
  assert.equal(conversations.updateNativeConversation(file, {importedPrefixLength: 0}, {runtime}).importedPrefixLength, 0);
  assert.equal(conversations.updateNativeConversation(file, {effort: 'e'.repeat(24)}, {runtime}).effort.length, 24);
  assert.equal(conversations.updateNativeConversation(file, {courseId: 'novo-curso'}, {runtime}).courseId, 'novo-curso');

  let next = conversations.updateNativeConversation(file, {model: null, effort: null, pinnedExecutable: null, delivery: null}, {runtime});
  assert.equal('model' in next, false);
  assert.equal('effort' in next, false);
  next = conversations.updateNativeConversation(file, {nativeTurns: [{user: 'u1', messageId: 'm1'}]}, {runtime});
  assert.deepEqual(next.nativeTurns, [{user: 'u1', messageId: 'm1'}]);
  next = conversations.updateNativeConversation(file, {nativeTurns: null}, {runtime});
  assert.equal('nativeTurns' in next, false);
});

test('descritor corrompido nomeado: update e engine lançam o código de corrupção, nunca viram Pi nem null calado', () => {
  const {runtime, file, base} = setup();
  writeJson(file, {...base, schemaVersion: 2});
  const corrupt = (error) => error.code === 'CLAUDE_DESCRIPTOR_INVALID'
    && /^Descritor de sessão inválido: claude-[0-9a-f-]{36}\.json$/.test(error.message);
  assert.throws(() => conversations.updateNativeConversation(file, {preview: 'x'}, {runtime}), corrupt);
  assert.throws(() => conversations.conversationEngine(file, {runtime}), corrupt);

  const missing = conversations.descriptorPath(runtime, '11111111-2222-4333-8444-555555555555', 'claude');
  assert.equal(conversations.updateNativeConversation(missing, {preview: 'x'}, {runtime}), null, 'ausente não é corrupção');
  assert.equal(conversations.conversationEngine(missing, {runtime}), 'pi');
  assert.throws(
    () => conversations.descriptorPath(runtime, '11111111-2222-4333-8444-555555555555', 'gpt'),
    (error) => error.message === 'engine inválido: recebido "gpt"; esperado claude|opencode',
  );
});

test('importedTranscript, origin e handoff são imutáveis: o mesmo valor passa, outro é recusado', () => {
  const origin = {session: 'sessao-origem', engine: 'pi'};
  const handoff = {kind: 'digest', bytes: 10, createdAt: 5};
  const {runtime, file} = setup({importedTranscript: 'texto importado', origin, handoff});

  assert.equal(conversations.updateNativeConversation(file, {importedTranscript: 'texto importado'}, {runtime}).importedTranscript, 'texto importado');
  assert.throws(() => conversations.updateNativeConversation(file, {importedTranscript: 'outro texto'}, {runtime}), /importedTranscript é imutável/);

  assert.deepEqual(conversations.updateNativeConversation(file, {origin: {engine: 'pi', session: 'sessao-origem'}}, {runtime}).origin, origin);
  assert.throws(() => conversations.updateNativeConversation(file, {origin: {session: 'outra', engine: 'pi'}}, {runtime}), /origin é imutável/);

  assert.deepEqual(conversations.updateNativeConversation(file, {handoff}, {runtime}).handoff, handoff);
  assert.throws(() => conversations.updateNativeConversation(file, {handoff: {...handoff, bytes: 11}}, {runtime}), /handoff é imutável/);

  const fresh = setup();
  assert.equal(conversations.updateNativeConversation(fresh.file, {importedTranscript: 'abc'}, {runtime: fresh.runtime}).importedTranscript, 'abc');
  assert.deepEqual(conversations.updateNativeConversation(fresh.file, {origin}, {runtime: fresh.runtime}).origin, origin);
  assert.deepEqual(conversations.updateNativeConversation(fresh.file, {handoff}, {runtime: fresh.runtime}).handoff, handoff);
});

test('messages null apaga as falas e zera o prefixo importado; sem prefixo, não inventa a chave', () => {
  const first = setup();
  conversations.updateNativeConversation(first.file, {messages: [fala('um'), fala('dois')], importedPrefixLength: 2}, {runtime: first.runtime});
  const cleared = conversations.updateNativeConversation(first.file, {messages: null}, {runtime: first.runtime});
  assert.equal('messages' in cleared, false);
  assert.equal(cleared.importedPrefixLength, 0);

  const second = setup();
  conversations.updateNativeConversation(second.file, {messages: [fala('um')]}, {runtime: second.runtime});
  const clearedSecond = conversations.updateNativeConversation(second.file, {messages: null}, {runtime: second.runtime});
  assert.equal('importedPrefixLength' in clearedSecond, false);

  const emptied = conversations.updateNativeConversation(second.file, {messages: []}, {runtime: second.runtime});
  assert.equal('messages' in emptied, false, 'lista vazia não fica como chave com []');
});

test('o prefixo importado acompanha o corte das falas na gravação', () => {
  const {runtime, file} = setup();
  const many = (count) => Array.from({length: count}, () => fala('fala'));
  const seeded = conversations.updateNativeConversation(file, {messages: many(5000), importedPrefixLength: 4000}, {runtime});
  assert.equal(seeded.importedPrefixLength, 4000);
  const shrunk = conversations.updateNativeConversation(file, {messages: many(6000)}, {runtime});
  assert.equal(shrunk.messages.length, 5000, 'o teto de mensagens cortou as mil mais antigas');
  assert.equal(shrunk.importedPrefixLength, 3000, 'o prefixo encolheu junto com o corte');
});

test('turnMarks entram, saem com lista vazia, e appendTurnMark respeita arquivo ausente', () => {
  const mark = {turnKey: 'u1', text: 'Modelo indisponível.', state: 'pending', at: 1};
  const {runtime, file} = setup();
  const withMark = conversations.updateNativeConversation(file, {turnMarks: [mark]}, {runtime});
  assert.deepEqual(withMark.turnMarks, [mark]);
  const cleared = conversations.updateNativeConversation(file, {turnMarks: []}, {runtime});
  assert.equal('turnMarks' in cleared, false);

  const appended = conversations.appendTurnMark(file, mark, {runtime});
  assert.deepEqual(appended.turnMarks, [mark]);
  const missing = conversations.descriptorPath(runtime, '11111111-2222-4333-8444-555555555555', 'claude');
  assert.equal(conversations.appendTurnMark(missing, mark, {runtime}), null);
});

test('gravação sem messages preserva a fala pendente; com messages, o arquivo pequeno sai de vez', () => {
  const {runtime, file} = setup();
  turn.writeTurnMetadata(file, {pendingMessages: [fala('pergunta')]});
  conversations.updateNativeConversation(file, {preview: 'nova prévia'}, {runtime});
  assert.deepEqual(turn.pendingMessagesOf(file), [fala('pergunta')], 'a pendente sobrevive à gravação sem falas');

  conversations.updateNativeConversation(file, {messages: [fala('pergunta')]}, {runtime});
  assert.equal(fs.existsSync(sidecarOf(file)), false, 'a gravação completa apaga o arquivo pequeno');
  assert.equal(turn.pendingMessagesOf(file), null);
});

test('a entrega do arquivo do turno aparece na leitura comum mesclada', () => {
  const {runtime, file} = setup();
  turn.writeTurnMetadata(file, {delivery: {id: 'd1', status: 'settled'}});
  assert.deepEqual(conversations.readNativeConversation(file, {runtime}).delivery, {id: 'd1', status: 'settled'});
});

test('recuperação leva a pendente ao descritor mesmo sem entrega em voo, e dobra metadado órfão', () => {
  /* Motor vivo: só ele persiste a recuperação; sessão antiga projeta em
     memória (#888, em atualizacao-152.test.mjs). */
  const {runtime, file} = setup({engine: 'opencode'});
  turn.writeTurnMetadata(file, {pendingMessages: [fala('pergunta')]});
  const recovered = conversations.recoverNativeConversation(file, {runtime});
  assert.deepEqual(recovered.messages, [fala('pergunta')]);
  assert.deepEqual(stored(file).messages, [fala('pergunta')]);

  fs.writeFileSync(sidecarOf(file), JSON.stringify({nativeEstablished: true}));
  const folded = conversations.recoverNativeConversation(file, {runtime});
  assert.equal(folded.nativeEstablished, true);
  assert.equal(stored(file).nativeEstablished, true, 'o metadado órfão foi dobrado no descritor');
  assert.equal(fs.existsSync(sidecarOf(file)), false, 'e o arquivo pequeno foi apagado');
});

test('gravação sem messages externaliza a imagem inline do descritor antigo', () => {
  const {runtime, file, base} = setup();
  const withImage = {...base, messages: [{role: 'user', content: [{type: 'image', data: 'AAAA', mimeType: 'image/png'}]}]};
  writeJson(file, withImage);
  conversations.updateNativeConversation(file, {preview: 'nova prévia'}, {runtime});
  const part = stored(file).messages[0].content[0];
  assert.equal(part.data, undefined, 'o data inline sai do descritor');
  assert.equal(typeof part.attachment, 'string', 'a imagem vira anexo nomeado');
});

test('nome gerenciado é ancorado: prefixo ou sufixo estranho não é descritor', () => {
  const {runtime, file, base} = setup();
  const dir = path.dirname(file);
  const prefixed = path.join(dir, `x${path.basename(file)}`);
  fs.copyFileSync(file, prefixed);
  assert.equal(conversations.readNativeConversation(prefixed, {runtime}), null);
  assert.equal(conversations.conversationEngine(prefixed, {runtime}), 'pi');

  const suffixed = `${file}.bak`;
  fs.copyFileSync(file, suffixed);
  assert.equal(conversations.readNativeConversation(suffixed, {runtime}), null);
  assert.equal(conversations.conversationEngine(suffixed, {runtime}), 'pi');
  assert.equal(stored(file).id, base.id);
});

test('runtime que não é texto é tratado como ausente, sem lançar', () => {
  const {file} = setup();
  assert.notEqual(conversations.readNativeConversation(file, {runtime: 42}), null);
  assert.equal(conversations.conversationEngine(file, {runtime: 42}), 'claude');
  assert.equal(conversations.conversationEngine(42), 'pi');
});

test('metadados da lista: entrega e handoff projetados, effort vazio não vira null, Pi zerado', () => {
  const {runtime, file} = setup({effort: '', handoff: {kind: 'digest', bytes: 3, createdAt: 7}});
  conversations.updateNativeConversation(file, {delivery: {id: 'd1', status: 'accepted'}}, {runtime});
  const metadata = conversations.conversationMetadata(file, {runtime});
  assert.deepEqual(metadata.delivery, {id: 'd1', status: 'accepted'});
  assert.deepEqual(metadata.handoff, {kind: 'digest', bytes: 3, createdAt: 7});
  assert.equal(metadata.effort, '', 'string vazia é valor, não ausência');

  const bare = setup();
  const bareMetadata = conversations.conversationMetadata(bare.file, {runtime: bare.runtime});
  assert.equal(bareMetadata.effort, null, 'effort ausente projeta null, não undefined');
  assert.equal(bareMetadata.pinnedExecutable, null);

  const second = setup();
  conversations.updateNativeConversation(second.file, {pinnedExecutable: ''}, {runtime: second.runtime});
  assert.equal(conversations.conversationMetadata(second.file, {runtime: second.runtime}).pinnedExecutable, '');
  assert.equal(conversations.conversationMetadata(second.file, {runtime: second.runtime}).delivery, null);

  const pi = conversations.conversationMetadata('pi-123.jsonl');
  assert.equal(pi.engine, 'pi');
  assert.equal(pi.started, 123);
  assert.equal(pi.nativeEstablished, false);
  assert.equal(conversations.conversationMetadata('xpi-123.jsonl').started, 0);
  assert.equal(conversations.conversationMetadata('pi-123.jsonl.bak').started, 0);
  assert.equal(conversations.conversationMetadata(42).started, 0);
});

test('metadados com outro runtime classificam como Pi em vez de lançar', () => {
  const {file} = setup();
  const other = tempDir('mesa-conv-validation-other');
  const metadata = conversations.conversationMetadata(file, {runtime: other});
  assert.equal(metadata.engine, 'pi');
});

test('symlink para fora de runtime/conversations é recusado na leitura, na gravação e na marca', () => {
  const {runtime: originRuntime, base} = setup();
  const runtime = tempDir('mesa-conv-validation-link');
  const outside = tempDir('mesa-conv-validation-outside');
  const outsideFile = path.join(outside, 'descritor.json');
  writeJson(outsideFile, base);
  fs.mkdirSync(path.join(runtime, 'conversations'));
  const link = path.join(runtime, 'conversations', `claude-${base.id}.json`);
  fs.symlinkSync(outsideFile, link);

  assert.equal(conversations.readNativeConversation(link, {runtime}), null, 'leitura não segue o escape');
  assert.throws(
    () => conversations.updateNativeConversation(link, {preview: 'x'}, {runtime}),
    (error) => error.code === 'CLAUDE_DESCRIPTOR_INVALID',
  );
  assert.throws(
    () => conversations.recoverNativeConversation(link, {runtime}),
    (error) => error.code === 'CLAUDE_DESCRIPTOR_INVALID',
  );
  assert.equal(conversations.appendTurnMark(link, {turnKey: 'u1', text: 'x', state: 'pending', at: 1}, {runtime}), null);
  assert.equal(stored(outsideFile).preview, base.preview, 'nada foi escrito fora');
  assert.notEqual(originRuntime, runtime);
});

test('leitura pelo caminho real quando runtime/conversations é symlink para outro lugar é recusada', () => {
  const runtime = tempDir('mesa-conv-validation-dirlink');
  const alt = tempDir('mesa-conv-validation-alt');
  fs.symlinkSync(alt, path.join(runtime, 'conversations'));
  const file = conversations.createNativeConversation({runtime, engine: 'claude', courseId: 'c1'});
  assert.notEqual(conversations.readNativeConversation(file, {runtime}), null, 'pelo caminho do runtime, lê');
  const realPath = path.join(alt, path.basename(file));
  assert.equal(conversations.readNativeConversation(realPath, {runtime}), null, 'pelo caminho real, o lexical barra');
});

