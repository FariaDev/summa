/* Compatibilidade do descritor da #551: a marca de turno recusado vive no
   TOPO (`turnMarks`), então o validador de c781453 continua lendo a conversa.
   A fixture `descriptor-validator-c781453.mjs` é a cópia congelada daquela
   função; não a modernize. O teste também fixa a injeção por identidade (uuid
   da pergunta), nunca por posição. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {validDescriptorC781453} from './fixtures/descriptor-validator-c781453.mjs';

const require = createRequire(import.meta.url);
const conversations = require('../src/agents/conversations.cjs');
const {injectTurnMarks, sanitizeTurnMarks, upsertTurnMark} = require('../src/agents/turn-marks.mts');

function withRuntime(fn) {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-551-'));
  try {
    return fn(runtime);
  } finally {
    fs.rmSync(runtime, {recursive: true, force: true});
  }
}

function openCodeDescriptor(runtime) {
  const file = conversations.createNativeConversation({runtime, engine: 'opencode', courseId: 'calc'});
  const id = path.basename(file, '.json').replace(/^opencode-/, '');
  conversations.updateNativeConversation(file, {
    nativeSessionId: 'ses_551Compatibilidade000000000000000',
    nativeEstablished: true,
    messages: [{role: 'user', uuid: 'u1', content: [{type: 'text', text: 'Explique o limite.'}], timestamp: 1}],
    turnMarks: [{turnKey: 'u1', text: 'Modelo indisponível.', state: 'pending', at: 2}],
  }, {runtime});
  return {file, id};
}

test('descritor com turnMarks no topo continua legível pelo validador de c781453 (#551)', () => {
  withRuntime((runtime) => {
    const {file, id} = openCodeDescriptor(runtime);
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(validDescriptorC781453(raw, id, 'opencode'), true, 'o validador antigo ignora turnMarks');
    const read = conversations.readNativeConversation(file, {runtime});
    assert.ok(read, 'o app novo lê a mesma conversa');
    assert.deepEqual(read.turnMarks, [{turnKey: 'u1', text: 'Modelo indisponível.', state: 'pending', at: 2}]);
    assert.equal(read.messages[0].uuid, 'u1', 'o uuid da pergunta sobrevive no descritor');
  });
});

test('marca malformada no topo é descartada sem invalidar o descritor (#551)', () => {
  withRuntime((runtime) => {
    const {file, id} = openCodeDescriptor(runtime);
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    raw.turnMarks = [
      {turnKey: '', text: 'sem chave', state: 'pending', at: 1},
      {turnKey: 'u1', text: 'Modelo indisponível.', state: 'pending', at: 2},
      {turnKey: 'u2', text: 'sem estado válido', state: 'talvez', at: 3},
      null,
    ];
    fs.writeFileSync(file, JSON.stringify(raw));
    assert.equal(validDescriptorC781453(JSON.parse(fs.readFileSync(file, 'utf8')), id, 'opencode'), true, 'o validador antigo continua aceitando');
    const read = conversations.readNativeConversation(file, {runtime});
    assert.ok(read, 'o descritor não é descartado por uma marca ruim');
    assert.deepEqual(read.turnMarks, [
      {turnKey: 'u1', text: 'Modelo indisponível.', state: 'pending', at: 2},
      {turnKey: 'u2', text: 'sem estado válido', state: 'pending', at: 3},
    ], 'entradas incompletas somem; as completas ficam');
  });
});

test('injeção posiciona a marca pelo uuid/id do servidor, não pelo índice (#551)', () => {
  const messages = [
    {role: 'user', uuid: 'u2', content: [{type: 'text', text: 'Q2'}]},
    {role: 'user', uuid: 'u1', serverId: 'msg_u1', content: [{type: 'text', text: 'Q1'}]},
  ];
  const out = injectTurnMarks(messages, [{turnKey: 'msg_u1', text: 'Modelo indisponível.', state: 'pending', at: 7}]);
  assert.equal(out.length, 3);
  assert.equal(out[0].uuid, 'u2');
  assert.equal(out[1].uuid, 'u1');
  assert.equal(out[2].turnMark?.turnKey, 'msg_u1', 'a marca vem depois da Q1, mesmo com a Q2 antes no array');
  assert.equal(out[2].timestamp, 7);
});

test('upsert mantém o instante da recusa e sanitiza a lista (#551)', () => {
  const first = {turnKey: 'u1', text: 'Modelo indisponível.', state: 'pending', at: 10};
  const updated = upsertTurnMark([first], {turnKey: 'u1', text: 'Modelo indisponível; escolha outro.', state: 'pick', at: 99});
  assert.deepEqual(updated, [{...first, text: 'Modelo indisponível; escolha outro.', state: 'pick'}]);
  assert.deepEqual(sanitizeTurnMarks([first, first]), [first], 'uma marca por turno');
});
