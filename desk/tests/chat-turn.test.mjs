/* Turno do tutor — partes puras (#546): resultado de ferramenta nos dois
   formatos de host, identidade da atividade, sequência de mensagens do Pi e
   âncora lógica da fala. Rodar:
   node --test --test-force-exit tests/chat-turn.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';

installDom();
const {turnState, assistantAnchors, activitySlots} = await import('../src/chat/chat-turn-state.mjs');
const {
  toolResultFor, activityDetailsOf, nextAssistantId, ensureAssistantId,
  resetAssistantBuffers, assistantAnchorAfter, activitySlotElement,
  ensureActivitySlot, removeActivitySlot, settleTurn, openTurnLog,
} = await import('../src/chat/chat-turn.mjs');

function resetTurn() {
  resetAssistantBuffers(true);
  turnState.assistantSeq = 0;
  turnState.turnActivityCalls = new Set();
  activitySlots.clear();
}

test('toolResultFor: objeto do Pi passa como está; string do Claude vira content+details', () => {
  const piResult = {content: 'feito'};
  assert.equal(toolResultFor({result: piResult, details: {d: 1}}), piResult, 'objeto com details continua o objeto');
  assert.deepEqual(toolResultFor({result: 'texto', details: {d: 1}}), {content: 'texto', details: {d: 1}});
  assert.deepEqual(toolResultFor({result: null, details: {d: 1}}), {content: '', details: {d: 1}}, 'resultado nulo vira content vazio');
  assert.deepEqual(toolResultFor({result: 0, details: {d: 1}}), {content: 0, details: {d: 1}}, 'zero não é ausência');
  assert.deepEqual(toolResultFor({details: {d: 1}}), {content: '', details: {d: 1}});
  assert.equal(toolResultFor({result: 'texto'}), 'texto', 'sem details o resultado vai como está');
  assert.equal(toolResultFor({}), undefined);
  assert.equal(toolResultFor(null), undefined);
  assert.equal(toolResultFor(undefined), undefined);
});

test('activityDetailsOf: identidade estável do artefato, com fallbacks fiéis', () => {
  assert.deepEqual(activityDetailsOf(null), {});
  assert.deepEqual(activityDetailsOf('texto'), {});
  assert.deepEqual(activityDetailsOf({}), {});
  assert.deepEqual(activityDetailsOf({details: 'x'}), {});
  assert.deepEqual(activityDetailsOf({details: null}), {});
  assert.deepEqual(activityDetailsOf({details: {artifactId: 'a1', version: 2}}), {artifactId: 'a1', version: 2});
  assert.deepEqual(activityDetailsOf({details: {activityId: 'a2'}}), {artifactId: 'a2', version: null}, 'activityId antigo vale');
  assert.deepEqual(activityDetailsOf({details: {artifactId: '', activityId: 'a2', version: 0}}), {artifactId: '', version: 0}, 'vazio e zero são identidade, não ausência');
  assert.deepEqual(activityDetailsOf({details: {artifactId: null, activityId: 'a3'}}), {artifactId: 'a3', version: null}, 'null cai para o activityId');
});

test('a sequência de mensagens do Pi avança por mensagem e limpa os blocos', () => {
  resetTurn();
  assert.equal(ensureAssistantId(), 'host-msg-1', 'a primeira mensagem ganha a primeira identidade');
  assert.equal(ensureAssistantId(), 'host-msg-1', 'mensagem aberta conserva a identidade');
  turnState.assistantBlocks.set('host-msg-1:0', {el: {}, text: 'oi', key: 'host-msg-1:0'});
  assistantAnchors.set('t1', {index: 0, el: {}});
  turnState.assistantLoose = [{el: {}, text: '', key: null}];
  assert.equal(nextAssistantId(), 'host-msg-2', 'a seguinte é a identidade seguinte');
  assert.equal(turnState.assistantBlocks.size, 0, 'blocos da mensagem anterior saem');
  assert.equal(assistantAnchors.size, 0, 'âncoras da mensagem anterior saem');
  assert.deepEqual(turnState.assistantLoose, [], 'a fila solta sai');
});

test('resetAssistantBuffers zera fala, identidade e marcas', () => {
  resetTurn();
  turnState.assistant = {tag: 'fake'};
  turnState.assistantText = 'falando';
  turnState.assistantId = 'm1';
  turnState.assistantKey = 'm1:0';
  turnState.assistantEnded = true;
  turnState.messageEnded = true;
  turnState.thinkingOpenKey = 'm1:th';
  turnState.assistantBlocks.set('k', {el: {}, text: 'x', key: 'k'});
  assistantAnchors.set('t', {index: 1, el: {}});
  turnState.assistantLoose = [{el: {}, text: '', key: null}];
  resetAssistantBuffers();
  assert.equal(turnState.assistant, null);
  assert.equal(turnState.assistantText, '');
  assert.equal(turnState.assistantId, null);
  assert.equal(turnState.assistantKey, null);
  assert.equal(turnState.assistantEnded, false);
  assert.equal(turnState.messageEnded, false);
  assert.equal(turnState.thinkingOpenKey, null);
  assert.equal(turnState.assistantBlocks.size, 0);
  assert.equal(assistantAnchors.size, 0);
  assert.deepEqual(turnState.assistantLoose, []);
});

test('reset comum preserva a mensagem aberta; forçado zera tudo', () => {
  resetTurn();
  turnState.assistant = {tag: 'fake'};
  turnState.assistantText = 'falando';
  turnState.assistantId = 'm-aberta';
  turnState.assistantKey = 'm-aberta#0';
  turnState.messageEnded = false;
  turnState.assistantBlocks.set('m-aberta#0', {el: {}, text: 'falando', key: 'm-aberta#0'});
  resetAssistantBuffers();
  assert.equal(turnState.assistantId, 'm-aberta', 'a identidade aberta sobrevive ao reset comum');
  assert.equal(turnState.assistantBlocks.size, 1, 'os blocos da fala em voo ficam');
  resetAssistantBuffers(true);
  assert.equal(turnState.assistantId, null, 'o reset forçado (troca de conversa) zera');
  assert.equal(turnState.assistantBlocks.size, 0);
});

/* Revisão da #875: o reset não forçado preserva a mensagem aberta — certo
   para recolhimento atrasado de OUTRO turno, errado para o fecho do PRÓPRIO
   turno (Parar no meio da fala, sem `message_end`). Fronteira de turno limpa
   sempre; preservação é só para atraso alheio. */
function turnoParadoAberto() {
  resetTurn();
  clearInterval(turnState.liveTick);
  turnState.liveTick = 0;
  turnState.turnLog = null;
  turnState.turnTrack = null;
  openTurnLog();
  turnState.assistantId = 'm-parada';
  turnState.messageEnded = false;
  turnState.assistantText = 'parte da fala';
  turnState.assistantBlocks.set('m-parada#0', {el: {isConnected: true}, text: 'parte da fala', key: 'm-parada#0'});
}

test('(a) Parar no meio da fala: o fecho limpa a identidade para o turno novo sem id', () => {
  turnoParadoAberto();
  settleTurn({reason: 'stopped'});
  assert.equal(turnState.assistantId, null, 'a identidade parada não vaza: o message_start sem id do turno novo abre a próxima');
  assert.equal(turnState.assistantBlocks.size, 0, 'o bloco da bolha parada não recebe os deltas do turno novo');
});

test('(b) Parar no meio da fala: o fecho limpa âncoras e a fila solta do turno parado', () => {
  turnoParadoAberto();
  assistantAnchors.set('tool-parada', {index: 0, el: {isConnected: true}});
  turnState.assistantLoose = [{el: {isConnected: true}, text: 'solto', key: null}];
  settleTurn({reason: 'stopped'});
  assert.equal(assistantAnchors.size, 0, 'âncora de ferramenta do turno parado não sobrevive ao fecho');
  assert.deepEqual(turnState.assistantLoose, [], 'a fila solta do turno parado não é adotada pelo turno novo');
});

/* Rodada 4, achado 3: Parar no meio da fala sem segmento vivo (o do stream
   de texto nasce vazio e é destruído) deixava a resposta cortada sem marca.
   O fecho parado põe a cabeça "Você parou…" sob a resposta; sem resposta
   parcial ou com segmento vivo, nada nasce. */
test('Parar com fala parcial e sem segmento vivo: a marca entra sob a resposta', () => {
 turnoParadoAberto();
 turnState.turnHadAnswer = true;
 const box = document.querySelector('#messages');
 const before = box.children.length;
 const tailBefore = box.children.at(-1);
 settleTurn({reason: 'stopped'});
 assert.equal(box.children.length, before + 1, 'a marca entra no fim da conversa');
 assert.notEqual(box.children.at(-1), tailBefore, 'o último nó é a marca nova, não o segmento destruído');
 assert.equal(turnState.assistantId, null, 'a fronteira do Parar segue limpa');
});

test('Parar sem fala parcial não ganha marca; fecho comum com fala também não', () => {
 turnoParadoAberto();
 const box = document.querySelector('#messages');
 const before = box.children.length;
 settleTurn({reason: 'stopped'});
 assert.equal(box.children.length, before, 'sem resposta parada, nenhuma marca nasce');
 turnoParadoAberto();
 turnState.turnHadAnswer = true;
 const beforeCommon = box.children.length;
 settleTurn({});
 assert.equal(box.children.length, beforeCommon, 'só o Parar marca a resposta cortada');
});

test('fecho atrasado de outro turno preserva a mensagem aberta do turno corrente', () => {
  turnoParadoAberto();
  settleTurn({});
  assert.equal(turnState.assistantId, 'm-parada', 'sem motivo de fronteira, o atraso alheio não apaga a fala em voo');
  assert.equal(turnState.assistantBlocks.size, 1);
});

test('a âncora depois da fala é a ferramenta conectada de índice logo maior', () => {
  resetTurn();
  const at2 = {isConnected: true};
  const at5 = {isConnected: true};
  const gone3 = {isConnected: false};
  const fractional = {isConnected: true};
  assistantAnchors.set('a', {index: 2, el: at2});
  assistantAnchors.set('b', {index: 5, el: at5});
  assistantAnchors.set('c', {index: 3, el: gone3});
  assistantAnchors.set('d', {index: 2.5, el: fractional});
  assert.equal(assistantAnchorAfter(1), at2, 'primeira ferramenta depois da fala');
  assert.equal(assistantAnchorAfter(2), at5, 'índice igual não conta; desconectada e fracionária também não');
  assert.equal(assistantAnchorAfter(5), null, 'nada depois da última');
  assert.equal(assistantAnchorAfter(99), null);
  resetTurn();
  assert.equal(assistantAnchorAfter(0), null, 'sem âncoras nada volta');
});

test('activitySlotElement nasce slot com o estado pedido', () => {
  resetTurn();
  const running = activitySlotElement('call-1', 'running');
  assert.equal(running.className, 'activity-slot');
  assert.equal(running.dataset.activityCall, 'call-1');
  assert.equal(running.dataset.status, 'running');
  const pending = activitySlotElement('call-2');
  assert.equal(pending.dataset.status, 'pending', 'o padrão é pending');
  assert.equal(activitySlotElement(null).dataset.activityCall, '', 'sem chamada o slot nasce sem identidade');
});

function seededSlot(id, status = 'pending') {
  const el = {
    isConnected: true,
    removed: 0,
    dataset: {status},
    remove() { this.removed += 1; this.isConnected = false; },
  };
  activitySlots.set(id, el);
  return el;
}

test('ensureActivitySlot atualiza estado e identidade sem trocar o elemento', () => {
  resetTurn();
  const el = seededSlot('c1');
  assert.equal(ensureActivitySlot('c1', {status: 'running', artifactId: 'art-1', version: 3}), el);
  assert.equal(el.dataset.status, 'running');
  assert.equal(el.dataset.activityId, 'art-1', 'a publicação nomeia o artefato');
  assert.equal(el.dataset.activityVersion, '3');
  assert.ok(turnState.turnActivityCalls.has('c1'), 'a chamada fica no turno');
  ensureActivitySlot('c1', {});
  assert.equal(el.dataset.activityId, 'art-1', 'chamada sem identidade conserva a anterior');
  ensureActivitySlot('c1', {artifactId: '', version: ''});
  assert.equal(el.dataset.activityId, 'art-1', 'identidade vazia não apaga a anterior');
  assert.equal(el.dataset.activityVersion, '3');
  assert.equal(ensureActivitySlot(''), null, 'sem chamada nada nasce');
  assert.equal(ensureActivitySlot(null), null);
});

test('removeActivitySlot tira o slot do DOM e dos dois registros', () => {
  resetTurn();
  const el = seededSlot('c1');
  turnState.turnActivityCalls.add('c1');
  assert.equal(removeActivitySlot('c1'), true);
  assert.equal(el.removed, 1, 'o slot sai da conversa');
  assert.equal(activitySlots.has('c1'), false);
  assert.equal(turnState.turnActivityCalls.has('c1'), false);
  assert.equal(removeActivitySlot('c1'), false, 'remover de novo não finge sucesso');
  assert.equal(removeActivitySlot(''), false);
  assert.equal(removeActivitySlot(null), false);
  const detached = seededSlot('c2');
  detached.isConnected = false;
  assert.equal(removeActivitySlot('c2'), true, 'slot já fora do DOM ainda estava registrado');
  assert.equal(detached.removed, 0, 'mas o remove não é chamado à toa');
});
