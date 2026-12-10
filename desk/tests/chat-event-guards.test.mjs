/* Guardas de evento do turno (#546): evento atrasado de outra geração ou de
   outra mensagem não pinta na conversa nova. Rodar:
   node --test --test-force-exit tests/chat-event-guards.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';

installDom();
const {S} = await import('../src/state.mjs');
const {turnState, retiredHostRuns, retiredTurnTools} = await import('../src/chat/chat-turn-state.mjs');
const {staleEvent, staleStart, staleSettled, retireTurnTools, retireHostRun} = await import('../src/chat/chat-event-guards.mjs');
const {settleTurn} = await import('../src/chat/chat-turn.mjs');

function resetGuards() {
  clearInterval(turnState.liveTick);
  turnState.liveTick = 0;
  turnState.turnLog = null;
  turnState.turnTrack = null;
  settleTurn({});
  turnState.messageEnded = false;
  turnState.assistantId = null;
  turnState.stoppedTurn = false;
  turnState.turnClosed = true;
  turnState.turnRunId = null;
  turnState.promptArmed = false;
  turnState.turnLog = null;
  turnState.turnTrack = null;
  turnState.turnActivityCalls = new Set();
  retiredHostRuns.clear();
  retiredTurnTools.clear();
  S.busy = false;
}

test('evento marcado stale é descartado, qualquer que seja o tipo', () => {
  resetGuards();
  assert.equal(staleEvent({type: 'message_start', stale: true}), true);
  assert.equal(staleEvent({type: 'agent_start', stale: true}), true);
});

test('evento que cita ferramenta aposentada é descartado nas três formas', () => {
  resetGuards();
  turnState.promptArmed = true;
  retiredTurnTools.add('tool-1');
  assert.equal(staleEvent({type: 'tool_execution_end', toolCallId: 'tool-1'}), true, 'id direto');
  assert.equal(staleEvent({type: 'message_update', assistantMessageEvent: {toolCall: {id: 'tool-1'}}}), true, 'toolcall do update');
  assert.equal(staleEvent({type: 'message_end', message: {content: [{type: 'text', text: 'oi'}, {type: 'toolCall', id: 'tool-1'}]}}), true, 'parte toolCall do content');
  assert.equal(staleEvent({type: 'tool_execution_end', toolCallId: 'tool-viva'}), false, 'ferramenta viva segue');
});

test('update depois do message_end da mesma mensagem é atraso; mensagem nova é adotada', () => {
  resetGuards();
  turnState.messageEnded = true;
  turnState.assistantId = 'm1';
  turnState.promptArmed = true;
  assert.equal(staleEvent({type: 'message_update', assistantMessageEvent: {messageId: 'm1', type: 'text_delta'}}), true, 'mesma mensagem encerrada');
  assert.equal(turnState.messageEnded, true, 'a marca não cai na mesma mensagem');
  assert.equal(staleEvent({type: 'message_update', assistantMessageEvent: {messageId: 'm2', type: 'text_delta'}}), false, 'mensagem nova sem message_start é adotada');
  assert.equal(turnState.messageEnded, false, 'a marca cai na adoção');
  assert.equal(turnState.assistantId, 'm2', 'a identidade vira a da mensagem nova');
});

test('ids numérico e texto da mesma mensagem não viram adoção', () => {
  resetGuards();
  turnState.messageEnded = true;
  turnState.assistantId = '42';
  turnState.promptArmed = true;
  assert.equal(staleEvent({type: 'message_update', assistantMessageEvent: {messageId: 42, type: 'text_delta'}}), true);
  assert.equal(turnState.assistantId, '42', 'identidade encerrada fica');
});

test('message_end de mensagem nova encerra a marca e adota a identidade', () => {
  resetGuards();
  turnState.messageEnded = true;
  turnState.assistantId = 'm1';
  turnState.promptArmed = true;
  assert.equal(staleEvent({type: 'message_end', message: {id: 'm9'}}), false);
  assert.equal(turnState.messageEnded, false);
  assert.equal(turnState.assistantId, 'm9');
});

test('message_end da própria mensagem encerrada passa com o turno armado', () => {
  resetGuards();
  turnState.messageEnded = true;
  turnState.assistantId = 'm1';
  turnState.promptArmed = true;
  assert.equal(staleEvent({type: 'message_end', message: {id: 'm1'}}), false);
});

test('turno parado descarta qualquer evento', () => {
  resetGuards();
  turnState.stoppedTurn = true;
  turnState.promptArmed = true;
  assert.equal(staleEvent({type: 'agent_start'}), true);
  assert.equal(staleEvent({type: 'message_start'}), true);
});

test('update de outra mensagem aberta é atraso; sem mensagem aberta segue', () => {
  resetGuards();
  turnState.assistantId = 'm1';
  turnState.promptArmed = true;
  assert.equal(staleEvent({type: 'message_update', assistantMessageEvent: {messageId: 'm2', type: 'text_delta'}}), true, 'outra mensagem');
  assert.equal(staleEvent({type: 'message_update', assistantMessageEvent: {messageId: 'm1', type: 'text_delta'}}), false, 'a mensagem aberta');
  resetGuards();
  turnState.promptArmed = true;
  assert.equal(staleEvent({type: 'message_update', assistantMessageEvent: {messageId: 'm2', type: 'text_delta'}}), false, 'sem mensagem aberta o host abre direto');
});

test('evento com corrida aposentada é atraso por runId e por hostRun', () => {
  resetGuards();
  turnState.promptArmed = true;
  retiredHostRuns.add('run-dead');
  assert.equal(staleEvent({type: 'message_start', runId: 'run-dead'}), true);
  assert.equal(staleEvent({type: 'message_start', hostRun: 'run-dead'}), true);
  assert.equal(staleEvent({type: 'message_start', runId: 'run-viva'}), false);
});

test('turno aberto: corrida diferente é atraso e sem corrida o evento segue', () => {
  resetGuards();
  turnState.turnClosed = false;
  turnState.turnRunId = 'run1';
  assert.equal(staleEvent({type: 'message_start', runId: 'run2'}), true, 'outra corrida');
  assert.equal(staleEvent({type: 'message_start'}), false, 'sem carimbo segue mesmo desarmado');
  turnState.promptArmed = true;
  assert.equal(staleEvent({type: 'message_start', runId: 'run1'}), false, 'a própria corrida');
});

test('turno fechado: evento de trabalho sem turno armado nem busy é atraso', () => {
  resetGuards();
  assert.equal(staleEvent({type: 'message_start'}), true, 'nada pediu turno e o app está livre');
  assert.equal(staleEvent({type: 'agent_start'}), false, 'tipo não rastreado segue');
  S.busy = true;
  assert.equal(staleEvent({type: 'message_start'}), false, 'ocupado: o evento vale');
  resetGuards();
  turnState.promptArmed = true;
  assert.equal(staleEvent({type: 'message_start'}), false, 'turno pedido: o evento vale');
});

test('evento de trabalho abre o diário ocupado; texto puro não abre', () => {
  resetGuards();
  S.busy = true;
  assert.equal(staleEvent({type: 'message_update', assistantMessageEvent: {type: 'text_delta'}}), false);
  assert.equal(turnState.turnLog, null, 'delta de texto continua sem diário');
  assert.equal(staleEvent({type: 'message_update', assistantMessageEvent: {type: 'thinking_delta'}}), false);
  assert.ok(turnState.turnLog, 'delta de pensamento abre o diário');
  resetGuards();
  S.busy = true;
  assert.equal(staleEvent({type: 'message_update', assistantMessageEvent: {type: 'thinking_start'}}), false);
  assert.ok(turnState.turnLog, 'início de pensamento abre o diário');
  resetGuards();
  S.busy = true;
  assert.equal(staleEvent({type: 'tool_execution_start'}), false);
  assert.ok(turnState.turnLog, 'execução de ferramenta abre o diário');
  resetGuards();
  S.busy = true;
  assert.equal(staleEvent({type: 'message_update', assistantMessageEvent: {type: 'toolcall_end'}}), false);
  assert.ok(turnState.turnLog, 'declaração de ferramenta abre o diário');
});

test('agent_settled duplicado do mesmo turno é atraso; o do cancelamento vale', () => {
  resetGuards();
  turnState.turnClosed = true;
  retiredHostRuns.add('r1');
  assert.equal(staleSettled({runId: 'r1'}), true, 'fecho duplicado');
  turnState.stoppedTurn = true;
  assert.equal(staleSettled({runId: 'r1'}), false, 'o fecho do cancelamento libera o composer');
  resetGuards();
  turnState.turnClosed = true;
  assert.equal(staleSettled({runId: 'r9'}), false, 'corrida não aposentada');
  assert.equal(staleSettled({}), false, 'sem corrida');
});

test('agent_settled de outro turno com o turno aberto é atraso', () => {
  resetGuards();
  turnState.turnClosed = false;
  turnState.turnRunId = 'r1';
  assert.equal(staleSettled({runId: 'r2'}), true, 'outro turno');
  assert.equal(staleSettled({hostRun: 'r2'}), true, 'outro turno pelo hostRun');
  assert.equal(staleSettled({runId: 'r1'}), false, 'o próprio turno');
  assert.equal(staleSettled({}), false, 'sem carimbo');
});

test('agent_start reentregue com o turno aberto é atraso, etiquetado ou não', () => {
  resetGuards();
  turnState.turnClosed = false;
  turnState.turnRunId = 'run1';
  turnState.assistantId = 'm-aberta';
  assert.equal(staleStart({type: 'agent_start'}), true, 'sem etiqueta: reentrega não reinicia os buffers');
  assert.equal(staleStart({runId: 'run1'}), true, 'mesma corrida');
  assert.equal(staleStart({hostRun: 'run1'}), true, 'mesma corrida pelo hostRun');
  assert.equal(staleStart({runId: 'run2'}), false, 'outra corrida é turno novo (steer)');
  turnState.turnRunId = null;
  assert.equal(staleStart({runId: 'run2'}), true, 'turno sem corrida: o start não prova ser outro turno');
  assert.equal(staleStart({}), true, 'nem um nem outro: sem prova, não reinicia');
});

test('turno aberto sem mensagem posta aceita o start: o turno novo não fica descartado para sempre', () => {
  resetGuards();
  turnState.turnClosed = false;
  turnState.turnRunId = null;
  turnState.assistantId = null;
  assert.equal(staleStart({type: 'agent_start'}), false, 'sem fala em voo, aceitar não apaga nada e o turno novo abre');
  turnState.assistantId = 'm-aberta';
  assert.equal(staleStart({type: 'agent_start'}), true, 'com a fala aberta, o start sem etiqueta é a reentrega do hunt');
});

test('agent_start com o turno recolhido nunca é reentrega', () => {
  resetGuards();
  assert.equal(turnState.turnClosed, true);
  assert.equal(staleStart({type: 'agent_start'}), false, 'sem etiqueta abre turno novo');
  turnState.turnRunId = 'run1';
  assert.equal(staleStart({runId: 'run1'}), false, 'mesma corrida depois de recolhida é turno novo');
});

test('recolher aposenta as ferramentas do diário e das chamadas do turno', () => {
  resetGuards();
  turnState.turnLog = {steps: [{id: 'a'}, {}, {id: null}, {id: ''}, null, {id: 'b'}]};
  turnState.turnActivityCalls = new Set(['c', 'a']);
  retireTurnTools();
  assert.deepEqual([...retiredTurnTools].sort(), ['a', 'b', 'c']);
});

test('o ledger de ferramentas aposentadas tem teto e expulsa as mais antigas', () => {
  resetGuards();
  turnState.turnActivityCalls = new Set(Array.from({length: 256}, (_, i) => `t${i}`));
  retireTurnTools();
  assert.equal(retiredTurnTools.size, 256, '256 ficam sem expulsar');
  assert.ok(retiredTurnTools.has('t0'));
  turnState.turnLog = {steps: [{id: 't256'}]};
  turnState.turnActivityCalls = new Set();
  retireTurnTools();
  assert.equal(retiredTurnTools.size, 256, 'a 257ª expulsa a mais antiga');
  assert.equal(retiredTurnTools.has('t0'), false);
  assert.ok(retiredTurnTools.has('t256'));
});

test('recolher aposenta a corrida do turno, com teto próprio', () => {
  resetGuards();
  retireHostRun();
  assert.equal(retiredHostRuns.size, 0, 'sem corrida nada aposenta');
  turnState.turnRunId = '';
  retireHostRun();
  assert.equal(retiredHostRuns.size, 0, 'corrida vazia nada aposenta');
  turnState.turnRunId = 'run9';
  retireHostRun();
  assert.ok(retiredHostRuns.has('run9'));
  resetGuards();
  for (let i = 0; i < 64; i++) retiredHostRuns.add(`r${i}`);
  turnState.turnRunId = 'r64';
  retireHostRun();
  assert.equal(retiredHostRuns.size, 64, 'a 65ª expulsa a mais antiga');
  assert.equal(retiredHostRuns.has('r0'), false);
  assert.ok(retiredHostRuns.has('r64'));
});

/* Mutantes (#546): eventos sem os campos opcionais do host não derrubam a
   guarda — valem como sem identidade citada. */
test('evento sem assistantMessageEvent nem message não derruba a guarda', () => {
  resetGuards();
  turnState.promptArmed = true;
  assert.equal(staleEvent({type: 'message_update'}), false, 'update sem evento interno segue');
  assert.equal(staleEvent({type: 'message_end'}), false, 'fim sem mensagem segue');
  turnState.messageEnded = true;
  turnState.assistantId = 'm1';
  assert.equal(staleEvent({type: 'message_update'}), true, 'update da mensagem encerrada é atraso');
  assert.equal(turnState.messageEnded, true, 'sem identidade citada nada é adotado');
  assert.equal(staleEvent({type: 'message_end'}), false, 'fim sem mensagem cai no caminho normal');
  assert.equal(turnState.assistantId, 'm1');
});

test('update com message.id (sem evento interno) não é lido como mensagem nova', () => {
  resetGuards();
  turnState.promptArmed = true;
  turnState.assistantId = 'm1';
  assert.equal(staleEvent({type: 'message_update', message: {id: 'm2'}}), false, 'só message_end cita pela mensagem');
  turnState.messageEnded = true;
  assert.equal(staleEvent({type: 'message_update', message: {id: 'm2'}}), true, 'encerrada: update atrasado, sem adoção');
  assert.equal(turnState.messageEnded, true);
});

test('adoção exige identidade encerrada e tipo update/fim', () => {
  resetGuards();
  turnState.promptArmed = true;
  turnState.messageEnded = true;
  turnState.assistantId = null;
  assert.equal(staleEvent({type: 'message_end', message: {id: 'm9'}}), false, 'sem identidade encerrada o fim segue sem adotar');
  assert.equal(turnState.messageEnded, true, 'a marca não cai sem identidade encerrada');
  assert.equal(turnState.assistantId, null);
  resetGuards();
  turnState.promptArmed = true;
  turnState.messageEnded = true;
  turnState.assistantId = 'm1';
  assert.equal(staleEvent({type: 'message_start', assistantMessageEvent: {messageId: 'm2'}}), true, 'message_start de outra mensagem é atraso pela identidade');
  assert.equal(turnState.messageEnded, true, 'message_start não adota por este caminho');
});

test('message_end de outra mensagem aberta é atraso pela identidade', () => {
  resetGuards();
  turnState.promptArmed = true;
  turnState.assistantId = 'm1';
  assert.equal(staleEvent({type: 'message_end', message: {id: 'm2'}}), true);
  assert.equal(staleEvent({type: 'message_end', message: {id: 'm1'}}), false);
});

test('todos os tipos de trabalho sem turno armado nem busy são atraso', () => {
  resetGuards();
  for (const type of ['message_start', 'message_end', 'tool_execution_end', 'message_update', 'tool_execution_start']) {
    assert.equal(staleEvent({type}), true, type);
  }
  assert.equal(staleEvent({type: 'agent_start'}), false, 'não rastreado segue');
});

test('turno aberto sem corrida carimbada aceita o evento com corrida citada', () => {
  resetGuards();
  turnState.turnClosed = false;
  turnState.turnRunId = null;
  assert.equal(staleEvent({type: 'message_start', runId: 'r2'}), false, 'sem corrida do turno nada é de outro');
  assert.equal(staleSettled({runId: 'r2'}), false, 'e o fecho também não é de outro');
  resetGuards();
  turnState.turnClosed = true;
  turnState.turnRunId = 'r1';
  assert.equal(staleSettled({runId: 'r2'}), false, 'turno fechado sem aposentadoria não é duplicado');
});

test('só o início de trabalho abre o diário: message_start com pensamento citado não', () => {
  resetGuards();
  S.busy = true;
  assert.equal(staleEvent({type: 'message_start', assistantMessageEvent: {type: 'thinking_delta'}}), false);
  assert.equal(turnState.turnLog, null, 'message_start nunca abre o diário por este caminho');
});

test('conteúdo: só toolCall com id aposentado conta; texto e buracos não', () => {
  resetGuards();
  turnState.promptArmed = true;
  retiredTurnTools.add('tool-1');
  const endWith = (content) => staleEvent({type: 'message_end', message: {content}});
  assert.equal(endWith([{type: 'text', text: 'oi', id: 'tool-1'}]), false, 'texto com o mesmo id não é ferramenta');
  assert.equal(endWith([{type: 'toolCall'}]), false, 'toolCall sem id não aposenta nada');
  assert.equal(endWith([null, {type: 'toolCall', id: 'tool-1'}]), true, 'buraco nulo não esconde a ferramenta aposentada');
  assert.equal(endWith([{type: 'toolCall', id: 'tool-viva'}]), false, 'ferramenta viva segue');
});

test('corrida aposentada chamada "null" não captura evento sem corrida', () => {
  resetGuards();
  turnState.promptArmed = true;
  retiredHostRuns.add('null');
  assert.equal(staleEvent({type: 'message_start'}), false, 'sem corrida citada nada é aposentado');
  turnState.turnClosed = true;
  assert.equal(staleSettled({}), false, 'fecho sem corrida não é duplicado');
});

test('fecho sem evento nenhum não é duplicado nem derruba a guarda', () => {
  resetGuards();
  assert.equal(staleSettled(null), false);
  assert.equal(staleSettled(undefined), false);
  assert.equal(staleSettled({}), false);
});

test('recolher ignora chamada nula ou vazia do turno', () => {
  resetGuards();
  turnState.turnActivityCalls = new Set([null, '', undefined]);
  retireTurnTools();
  assert.equal(retiredTurnTools.size, 0, 'nada sem identidade é aposentado');
});
