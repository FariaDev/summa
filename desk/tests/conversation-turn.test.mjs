/* Metadado do turno (#119) na unidade: entrega válida nos limites, escrita
   atômica que limpa o temporário em falha, teto exato do arquivo pequeno,
   fitting das falas pendentes (imagem sai antes, mais antiga sai antes, a
   última nunca infla o arquivo) e recuperação sem duplicar a fala já gravada.
   Só fs temporário, sem Electron nem motor. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {tempDir} from './temp-dir.mjs';

const require = createRequire(import.meta.url);
const turn = require('../src/agents/conversation-turn.cjs');

const sidecarOf = (file) => `${file}.turn`;
const stored = (file) => JSON.parse(fs.readFileSync(sidecarOf(file), 'utf8'));
const fala = (text) => ({role: 'user', content: [{type: 'text', text}]});
const wrappedBytes = (list) => Buffer.byteLength(JSON.stringify({pendingMessages: list}), 'utf8');

test('os cinco estados de entrega valem, e só eles; o id vai de 1 a 200 caracteres exatos', () => {
  assert.deepEqual([...turn.DELIVERY_STATUSES], ['transmitting', 'accepted', 'settled', 'uncertain', 'refused']);
  assert.equal(Object.isFrozen(turn.DELIVERY_STATUSES), true);
  for (const status of turn.DELIVERY_STATUSES) assert.equal(turn.validateDelivery({id: 'd1', status}), true, status);
  assert.equal(turn.validateDelivery({id: 'd1', status: 'queued'}), false);
  assert.equal(turn.validateDelivery({id: 'd1', status: ''}), false);
  assert.equal(turn.validateDelivery({id: '', status: 'accepted'}), false);
  assert.equal(turn.validateDelivery({id: 'x'.repeat(turn.MAX_DELIVERY_ID), status: 'accepted'}), true, '200 exatos cabem');
  assert.equal(turn.validateDelivery({id: 'x'.repeat(turn.MAX_DELIVERY_ID + 1), status: 'accepted'}), false, '201 não');
  assert.equal(turn.validateDelivery({id: 42, status: 'accepted'}), false);
  assert.equal(turn.validateDelivery({id: ['x'], status: 'accepted'}), false, 'array não é string, mesmo com length dentro do teto');
  assert.equal(turn.validateDelivery({id: 'd1', status: 'accepted', extra: 1}), true, 'chave extra não invalida a entrega');
  assert.equal(turn.validateDelivery(null), false);
  assert.equal(turn.validateDelivery('accepted'), false);
});

test('patch fora do contrato é recusado com valor, formato esperado e código, sem tocar no disco', () => {
  const dir = tempDir('mesa-turn-unit-refuse');
  const file = path.join(dir, 'claude-x.json');
  const cases = [
    [null, 'patch do turno inválido: recebido null; esperado object'],
    [{delivery: {id: '', status: 'accepted'}}, 'delivery inválido: recebido {id, status}; esperado {id: string(1..200), status}|null'],
    [{nativeEstablished: 'sim'}, 'nativeEstablished inválido: recebido "sim"; esperado boolean'],
    [{pendingMessages: 'x'}, 'pendingMessages inválido: recebido "x"; esperado array|null'],
  ];
  for (const [patch, message] of cases) {
    assert.throws(
      () => turn.writeTurnMetadata(file, patch),
      (error) => error.code === turn.PATCH_ERROR_CODE && error.message === message,
      message,
    );
  }
  assert.equal(turn.PATCH_ERROR_CODE, 'CLAUDE_DESCRIPTOR_PATCH');
  assert.equal(fs.existsSync(sidecarOf(file)), false, 'nada inválido chegou ao arquivo pequeno');
});

test('null apaga campo opcional e lista vazia normalizada não deixa a chave para trás', () => {
  const dir = tempDir('mesa-turn-unit-null');
  const file = path.join(dir, 'claude-x.json');
  turn.writeTurnMetadata(file, {delivery: {id: 'd1', status: 'accepted'}, pendingMessages: [fala('oi')]});
  const afterDeliveryNull = turn.writeTurnMetadata(file, {delivery: null});
  assert.equal(Object.hasOwn(afterDeliveryNull, 'delivery'), false, 'delivery null remove, não recusa nem grava null');
  const afterPendingNull = turn.writeTurnMetadata(file, {pendingMessages: null});
  assert.equal(Object.hasOwn(afterPendingNull, 'pendingMessages'), false);
  const afterEmpty = turn.writeTurnMetadata(file, {pendingMessages: []});
  assert.equal(Object.hasOwn(afterEmpty, 'pendingMessages'), false, 'vazia não vira chave com []');
  const afterAssistantOnly = turn.writeTurnMetadata(file, {pendingMessages: [{role: 'assistant', content: [{type: 'text', text: 'minha'}]}]});
  assert.equal(Object.hasOwn(afterAssistantOnly, 'pendingMessages'), false, 'só fala do aluno fica pendente');
});

test('fala pendente é normalizada: só a fala do aluno entra no arquivo pequeno', () => {
  const dir = tempDir('mesa-turn-unit-normalize');
  const file = path.join(dir, 'claude-x.json');
  turn.writeTurnMetadata(file, {pendingMessages: [
    {role: 'assistant', content: [{type: 'text', text: 'minha fala'}]},
    fala('pergunta'),
  ]});
  assert.deepEqual(stored(file).pendingMessages, [fala('pergunta')]);
});

test('o teto do arquivo pequeno é exato: MAX bytes lê, MAX+1 é ignorado; JSON podre vira null', () => {
  const dir = tempDir('mesa-turn-unit-cap');
  const file = path.join(dir, 'claude-x.json');
  const overhead = Buffer.byteLength(JSON.stringify({pad: ''}), 'utf8');
  const exact = JSON.stringify({pad: 'x'.repeat(turn.MAX_TURN_METADATA_BYTES - overhead)});
  assert.equal(Buffer.byteLength(exact, 'utf8'), turn.MAX_TURN_METADATA_BYTES);
  fs.writeFileSync(sidecarOf(file), exact);
  assert.equal(turn.readTurnMetadata(file)?.pad.length, turn.MAX_TURN_METADATA_BYTES - overhead);
  assert.equal(turn.turnMetadataExists(file), true);

  fs.writeFileSync(sidecarOf(file), `${exact} `);
  assert.equal(turn.readTurnMetadata(file), null, 'um byte além do teto descarta o arquivo inteiro');

  fs.writeFileSync(sidecarOf(file), '{"delivery":');
  assert.equal(turn.readTurnMetadata(file), null, 'JSON truncado é null estrito, não undefined');
  assert.equal(turn.turnMetadataExists(file), false);

  fs.writeFileSync(sidecarOf(file), '[1,2]');
  assert.equal(turn.readTurnMetadata(file), null, 'topo não-objeto não é metadado');
  fs.rmSync(sidecarOf(file));
  assert.equal(turn.readTurnMetadata(file), null);
  assert.equal(turn.turnMetadataExists(file), false, 'sem arquivo, sem metadado');
});

test('turnMetadataPatch só leva o contrato do turno e nunca as falas pendentes', () => {
  const dir = tempDir('mesa-turn-unit-patch');
  const file = path.join(dir, 'claude-x.json');
  fs.writeFileSync(sidecarOf(file), JSON.stringify({
    delivery: {id: 'd1', status: 'accepted', sobra: 'x'},
    nativeEstablished: true,
    nativeTurns: [{user: 'u1', messageId: 'm1', sobra: true}],
    pendingMessages: [fala('pergunta')],
  }));
  assert.deepEqual(turn.turnMetadataPatch(file), {
    delivery: {id: 'd1', status: 'accepted'},
    nativeEstablished: true,
    nativeTurns: [{user: 'u1', messageId: 'm1'}],
  });

  fs.writeFileSync(sidecarOf(file), JSON.stringify({delivery: {id: '', status: 'accepted'}, pendingMessages: [fala('x')]}));
  assert.equal(turn.turnMetadataPatch(file), null, 'entrega inválida e fala pendente não montam patch nenhum');
});

test('writeJsonAtomic publica em caminho aninhado e, se o rename falha, limpa o tmp e propaga', () => {
  const dir = tempDir('mesa-turn-unit-atomic');
  const nested = path.join(dir, 'a', 'b', 'alvo.json');
  turn.writeJsonAtomic(nested, {ok: 1});
  assert.deepEqual(JSON.parse(fs.readFileSync(nested, 'utf8')), {ok: 1});

  const target = path.join(dir, 'ocupado');
  fs.mkdirSync(target);
  assert.throws(() => turn.writeJsonAtomic(target, {ok: 1}), undefined, 'renomear sobre um diretório falha');
  assert.equal(fs.statSync(target).isDirectory(), true, 'o anterior fica intacto');
  assert.deepEqual(fs.readdirSync(dir).filter((name) => name.includes('.tmp-')), [], 'o temporário foi limpo');
});

test('appendPendingMessage só age ao lado de descritor existente e acumula normalizado', () => {
  const dir = tempDir('mesa-turn-unit-append');
  const missing = path.join(dir, 'nao-existe.json');
  turn.appendPendingMessage(missing, fala('pergunta'));
  assert.equal(fs.existsSync(sidecarOf(missing)), false, 'sem descritor, nada é criado');

  const directory = path.join(dir, 'pasta');
  fs.mkdirSync(directory);
  turn.appendPendingMessage(directory, fala('pergunta'));
  assert.equal(fs.existsSync(sidecarOf(directory)), false, 'caminho que é diretório não ganha .turn');

  const file = path.join(dir, 'claude-x.json');
  fs.writeFileSync(file, '{}');
  turn.appendPendingMessage(file, fala('primeira'));
  turn.appendPendingMessage(file, {role: 'assistant', content: [{type: 'text', text: 'minha'}]});
  turn.appendPendingMessage(file, fala('segunda'));
  assert.deepEqual(turn.pendingMessagesOf(file), [fala('primeira'), fala('segunda')]);
});

test('pendingMessagesOf devolve null sem arquivo, sem lista e com lista que normaliza vazia', () => {
  const dir = tempDir('mesa-turn-unit-pendingof');
  const file = path.join(dir, 'claude-x.json');
  assert.equal(turn.pendingMessagesOf(file), null);
  fs.writeFileSync(sidecarOf(file), JSON.stringify({pendingMessages: []}));
  assert.equal(turn.pendingMessagesOf(file), null);
  fs.writeFileSync(sidecarOf(file), JSON.stringify({pendingMessages: [{role: 'assistant', content: [{type: 'text', text: 'x'}]}]}));
  assert.equal(turn.pendingMessagesOf(file), null);
  fs.writeFileSync(sidecarOf(file), JSON.stringify({pendingMessages: 'texto'}));
  assert.equal(turn.pendingMessagesOf(file), null);
});

test('recuperação não duplica a fala que já é o fim do descritor, nem confunde o miolo com o fim', () => {
  const dir = tempDir('mesa-turn-unit-recovery');
  const file = path.join(dir, 'claude-x.json');
  turn.writeTurnMetadata(file, {pendingMessages: [fala('c')]});
  assert.equal(turn.pendingMessagesForRecovery(file, [fala('a'), fala('b'), fala('c')]), null, 'a última é a mesma fala: já gravada');

  turn.writeTurnMetadata(file, {pendingMessages: [fala('a'), fala('x')]});
  assert.deepEqual(turn.pendingMessagesForRecovery(file, [fala('a'), fala('b')]),
    [fala('a'), fala('b'), fala('a'), fala('x')],
    'só o começo casar não basta: o fim difere e a pendente entra inteira');

  turn.writeTurnMetadata(file, {pendingMessages: [fala('c')]});
  assert.deepEqual(turn.pendingMessagesForRecovery(file, [fala('a'), null, fala('c')]), null,
    'null no histórico não quebra a comparação');

  assert.deepEqual(turn.pendingMessagesForRecovery(file, [fala('a'), null]),
    [fala('a'), null, fala('c')], 'cauda diferente, com null no meio, anexa sem lançar');

  assert.deepEqual(turn.pendingMessagesForRecovery(file, undefined), [fala('c')],
    'sem mensagens gravadas, a pendente é a lista inteira');
});

/* #904: a gravação completa levou pergunta e resposta para o descritor e o app
   morreu antes de apagar o sidecar; a cauda agora é a resposta, então quem diz
   que a pendente já está gravada é a entrega do descritor, lida do arquivo sem
   mesclar o sidecar. */
test('recuperação reconhece a pendente já gravada pela entrega, mesmo com a resposta depois dela (#904)', () => {
  const dir = tempDir('mesa-turn-unit-recovery-delivery');
  const file = path.join(dir, 'claude-x.json');
  const resposta = {role: 'assistant', content: [{type: 'text', text: 'resposta'}]};
  fs.writeFileSync(file, JSON.stringify({delivery: {id: 'envio-1', status: 'settled'}}));
  turn.writeTurnMetadata(file, {delivery: {id: 'envio-1', status: 'accepted'}, pendingMessages: [fala('pergunta')]});
  assert.equal(turn.pendingMessagesForRecovery(file, [fala('pergunta'), resposta]), null,
    'mesma entrega settled no descritor: a pergunta já está gravada, só a resposta estava depois dela');

  /* A fase settled pode não ter chegado ao sidecar antes da gravação: mesma
     entrega accepted nas duas pontas e a pergunta é a última fala do aluno. */
  fs.writeFileSync(file, JSON.stringify({delivery: {id: 'envio-1', status: 'accepted'}}));
  assert.equal(turn.pendingMessagesForRecovery(file, [fala('pergunta'), resposta]), null,
    'mesma entrega accepted nas duas pontas e a pergunta já é a última fala gravada');
});

test('entrega nova não é engolida nem pela cauda igual (#904)', () => {
  const dir = tempDir('mesa-turn-unit-recovery-new-delivery');
  const file = path.join(dir, 'claude-x.json');
  const resposta = {role: 'assistant', content: [{type: 'text', text: 'resposta'}]};
  fs.writeFileSync(file, JSON.stringify({delivery: {id: 'envio-1', status: 'settled'}}));
  turn.writeTurnMetadata(file, {delivery: {id: 'envio-2', status: 'accepted'}, pendingMessages: [fala('oi?')]});
  assert.deepEqual(turn.pendingMessagesForRecovery(file, [fala('oi?'), resposta]),
    [fala('oi?'), resposta, fala('oi?')],
    'pergunta repetida de propósito, com outra entrega: volta inteira');
  assert.deepEqual(turn.pendingMessagesForRecovery(file, [resposta, fala('oi?')]),
    [resposta, fala('oi?'), fala('oi?')],
    'mesmo sendo a última fala do descritor, a entrega diferente manda anexar');
});

test('mesma entrega ainda em voo sem a fala no descritor recupera a pendente (#904)', () => {
  const dir = tempDir('mesa-turn-unit-recovery-inflight');
  const file = path.join(dir, 'claude-x.json');
  const resposta = {role: 'assistant', content: [{type: 'text', text: 'resposta'}]};
  fs.writeFileSync(file, JSON.stringify({delivery: {id: 'envio-1', status: 'accepted'}}));
  turn.writeTurnMetadata(file, {delivery: {id: 'envio-1', status: 'accepted'}, pendingMessages: [fala('pergunta nova')]});
  assert.deepEqual(turn.pendingMessagesForRecovery(file, [fala('antiga'), resposta]),
    [fala('antiga'), resposta, fala('pergunta nova')],
    'uma gravação sem messages levou a entrega ao descritor, mas a fala não: ela volta');
});

function textMessage(fill, length) {
  return {role: 'user', content: [{type: 'text', text: fill.repeat(length)}]};
}

/* Mensagem de texto com `total` caracteres em partes de até 400 mil (o teto
   que a normalização aplica por parte em history.cjs). */
function sizedMessage(fill, total) {
  const parts = [];
  let rest = total;
  while (rest > 0) {
    const length = Math.min(rest, 400_000);
    parts.push({type: 'text', text: fill.repeat(length)});
    rest -= length;
  }
  return {role: 'user', content: parts.length ? parts : [{type: 'text', text: ''}]};
}

test('no teto exato a imagem fica; um byte além ela sai antes do texto', () => {
  const dir = tempDir('mesa-turn-unit-exactfit');
  const file = path.join(dir, 'claude-x.json');
  const imageMessage = (dataLength) => ({role: 'user', content: [{type: 'image', data: 'A'.repeat(dataLength), mimeType: 'image/png'}]});
  const base = wrappedBytes([imageMessage(0)]);
  const exactMessage = imageMessage(turn.MAX_TURN_METADATA_BYTES - base);
  assert.equal(wrappedBytes([exactMessage]), turn.MAX_TURN_METADATA_BYTES);
  turn.writeTurnMetadata(file, {pendingMessages: [exactMessage]});
  assert.equal(stored(file).pendingMessages[0].content[0].type, 'image', 'cabe exato: a imagem não é descartada');
});

test('acima do teto, a fala mais antiga sai primeiro e as mais novas ficam', () => {
  const dir = tempDir('mesa-turn-unit-oldest');
  const file = path.join(dir, 'claude-x.json');
  const fills = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
  const messages = fills.map((fill) => sizedMessage(fill, 400_000));
  assert.ok(wrappedBytes(messages) > turn.MAX_TURN_METADATA_BYTES, 'o conjunto estoura o teto');
  turn.writeTurnMetadata(file, {pendingMessages: messages});
  const kept = stored(file).pendingMessages;
  assert.deepEqual(kept.map((m) => m.content[0].text[0]), ['c', 'd', 'e', 'f', 'g', 'h', 'i'],
    'saem as duas mais antigas, na ordem, e nenhuma nova');
  assert.ok(fs.statSync(sidecarOf(file)).size <= turn.MAX_TURN_METADATA_BYTES);
});

test('caindo exatamente no teto ao descartar, para de descartar', () => {
  const dir = tempDir('mesa-turn-unit-landing');
  const file = path.join(dir, 'claude-x.json');
  const newest = textMessage('c', 100);
  let middleTotal = 0;
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = wrappedBytes([sizedMessage('b', middleTotal), newest]);
    if (current === turn.MAX_TURN_METADATA_BYTES) break;
    middleTotal += turn.MAX_TURN_METADATA_BYTES - current;
  }
  const middle = sizedMessage('b', middleTotal);
  assert.equal(wrappedBytes([middle, newest]), turn.MAX_TURN_METADATA_BYTES);
  turn.writeTurnMetadata(file, {pendingMessages: [textMessage('a', 1000), middle, newest]});
  assert.equal(stored(file).pendingMessages.length, 2, 'as duas últimas cabem exatas e ficam');
});

test('fala única grande demais para o arquivo é descartada sem deixar a chave', () => {
  const dir = tempDir('mesa-turn-unit-huge');
  const file = path.join(dir, 'claude-x.json');
  const huge = {role: 'user', content: Array.from({length: 10}, () => ({type: 'text', text: 'x'.repeat(400_000)}))};
  const returned = turn.writeTurnMetadata(file, {pendingMessages: [huge]});
  assert.equal(Object.hasOwn(returned, 'pendingMessages'), false);
  assert.equal(Object.hasOwn(stored(file), 'pendingMessages'), false);
  assert.ok(fs.statSync(sidecarOf(file)).size <= turn.MAX_TURN_METADATA_BYTES);
});

test('imagem com parte nula no caminho de corte não lança e guarda o resto', () => {
  const dir = tempDir('mesa-turn-unit-nullpart');
  const file = path.join(dir, 'claude-x.json');
  const withImage = {role: 'user', content: [
    {type: 'text', text: 'pergunta'},
    null,
    {type: 'image', data: 'A'.repeat(turn.MAX_TURN_METADATA_BYTES), mimeType: 'image/png'},
  ]};
  turn.writeTurnMetadata(file, {pendingMessages: [withImage]});
  const kept = stored(file).pendingMessages;
  assert.equal(kept.length, 1);
  assert.equal(kept[0].content.some((part) => part?.type === 'image'), false, 'a imagem saiu');
  assert.equal(kept[0].content[0].text, 'pergunta');
});
