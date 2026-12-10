/* Testes do chat lateral (backend puro): isolamento, escopo/id antigo,
   cancelamento independente, persistência/contexto e entregas ambíguas.
   Nenhum Electron, nenhum motor real: os canais são fakes injetados. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {ptText, ptMatches} from './pt-text.mjs';

const require = createRequire(import.meta.url);
const conversations = require('../src/agents/conversations.cjs');
const {saveDescriptor} = require('../sidechat-store.cjs');
const {createSideChatManager, conversationList, normalizeRefs, MAX_DRAFT, descriptorPath, sidechatsDir} = require('../sidechat-manager.cjs');

const PDF = '/biblioteca/Limites.pdf';
const PDF2 = '/biblioteca/Formulario.pdf';

function newRuntime(tag) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `mesa-sidechat-${tag}-`));
}

class FakeEngine {
  constructor({id, onEvent, behavior = 'ok', descriptor = null, runtime = ''}) {
    this.id = id;
    this.onEvent = onEvent;
    this.behavior = behavior;
    this.descriptor = descriptor;
    this.runtime = runtime;
    this.prompts = [];
    this.aborts = 0;
    this.responses = [];
    this.closes = 0;
    this.busy = false;
    this.uncertain = false;
    this.release = null;
    this.reject = null;
    this.history = [];
  }
  emit(event) {
    if (event?.type === 'message_end' && event.message) this.record(event.message);
    this.onEvent(event);
  }
  record(message) {
    const text = (message.content || []).filter((part) => part?.type === 'text').map((part) => part.text || '').join('\n');
    const last = this.history.at(-1);
    const lastText = (last?.content || []).filter((part) => part?.type === 'text').map((part) => part.text || '').join('\n');
    if (last?.role === message.role && lastText === text) return;
    if (last?.role === 'user' && message.role === 'user') return;
    this.history.push(message);
    if (this.descriptor?.nativePath) {
      conversations.updateNativeConversation(this.descriptor.nativePath, {messages: this.history}, {runtime: this.runtime});
    }
  }
  async prompt({text, readPaths = [], running}) {
    this.prompts.push({text, readPaths, running});
    this.record({role: 'user', content: [{type: 'text', text}]});
    if (this.behavior === 'refuse') {
      const error = Error('recusa de teste antes do aceite');
      error.notSent = true;
      throw error;
    }
    if (this.behavior === 'ambiguous') throw Error('transmissão sem confirmação');
    if (this.behavior === 'hang') {
      this.busy = true;
      return new Promise((resolve, reject) => {
        this.release = resolve;
        this.reject = reject;
      });
    }
    this.busy = true;
    if (this.behavior === 'echo-before') {
      /* Pi real emite `message_end` role=user com o texto que foi ao motor. */
      this.emit({type: 'message_end', message: {role: 'user', content: [{type: 'text', text}]}});
      return {accepted: true};
    }
    if (this.behavior === 'echo-assistant-before') {
      this.emit({type: 'message_end', message: {role: 'user', content: [{type: 'text', text}]}});
      this.emit({type: 'message_end', message: {role: 'assistant', content: [{type: 'text', text: 'resposta antes do aceite'}]}});
      return {accepted: true};
    }
    if (this.behavior === 'instant') {
      /* Turno inteiro síncrono: eco do usuário, assistant e settled ANTES de a
         promessa do envio resolver. */
      this.emit({type: 'message_end', message: {role: 'user', content: [{type: 'text', text}]}});
      this.emit({type: 'message_end', message: {role: 'assistant', content: [{type: 'text', text: 'turno inteiro'}]}});
      this.busy = false;
      this.emit({type: 'agent_settled'});
      return {accepted: true};
    }
    return {accepted: true};
  }
  async warm() {
    this.warms = (this.warms || 0) + 1;
    if (this.behavior !== 'warm-slow') return;
    /* O serviço real fica `_configuring` durante o aquecimento: o prompt que
       chega agora não pode ser recusado como se houvesse turno. */
    this.busy = true;
    await new Promise((resolve) => setTimeout(resolve, 30));
    this.busy = false;
  }
  async abort() {
    this.aborts += 1;
    this.busy = false;
    return {aborted: true};
  }
  respond(data) {
    this.responses.push(data);
    return {ok: true};
  }
  close() {
    this.closes += 1;
    this.busy = false;
    if (this.reject) this.reject(Error('canal encerrado'));
  }
  isBusy() {
    return this.busy;
  }
  isUncertain() {
    return this.uncertain === true;
  }
  messages() {
    return this.history;
  }
}

function harness({tag = 'geral', engine = 'opencode', roundRefusal} = {}) {
  const runtime = newRuntime(tag);
  const state = {session: '/principal/opencode-1.json', courseId: 'Calculo I', engine};
  const allowed = new Set([PDF, PDF2]);
  const emitted = [];
  const engines = new Map();
  const behaviors = new Map();
  let defaultBehavior = 'ok';
  let clock = 1000;
  let snapshots = 0;
  const deps = {
    runtime,
    current: () => ({...state}),
    roundRefusal,
    snapshot: ({refs}) => {
      snapshots += 1;
      const at = ++clock;
      const key = JSON.stringify([state.session, refs.map((ref) => `${ref.path}#${ref.page}`), at]);
      const digest = `[Contexto do chat lateral]\n- conversa principal: ${state.session}\n[Chat principal até aqui]\nvocê: resumo ${at}`;
      return {mainSession: state.session, refs, study: {title: 'Lista 1', xopp: ''}, at, digest, key};
    },
    validPdf: (value) => {
      if (!allowed.has(value)) throw Error('Escolha um PDF pela biblioteca ou pelo seletor.');
      return value;
    },
    createEngine: ({id, engine: engineName, descriptor, onEvent}) => {
      const channel = new FakeEngine({id, onEvent, behavior: behaviors.get(id) || defaultBehavior, descriptor, runtime});
      channel.engineName = engineName;
      channel.descriptor = descriptor;
      engines.set(id, channel);
      return channel;
    },
    emit: (payload) => emitted.push(payload),
    log: () => {},
    now: () => ++clock,
  };
  const manager = createSideChatManager(deps);
  return {
    runtime,
    state,
    allowed,
    emitted,
    engines,
    manager,
    deps,
    behaviors,
    snapshotCalls: () => snapshots,
    setDefaultBehavior: (value) => {
      defaultBehavior = value;
    },
  };
}

test('a rodada bloqueia o envio lateral sem iniciar o motor e só na própria sessão', async () => {
  const lockedSession = '/principal/opencode-1.json';
  const message = 'Sem dicas até você entregar';
  const h = harness({roundRefusal:() => h.state.session === lockedSession ? message : ''});
  const {id} = h.manager.open({});
  assert.deepEqual(await h.manager.prompt({id,text:'Pode dar uma dica?'}), {sent:false,retryable:false,error:message});
  assert.equal(h.engines.size, 0);
  h.state.session = '/principal/opencode-2.json';
  const other = h.manager.open({});
  assert.equal((await h.manager.prompt({id:other.id,text:'Pode dar uma dica?'})).sent, true);
});

function waitFor(predicate, timeoutMs = 2000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (predicate()) return resolve(true);
      if (Date.now() - start > timeoutMs) return reject(Error('waitFor: tempo esgotado'));
      setTimeout(check, 5);
    };
    check();
  });
}

test('open cria o chat lateral com contexto, sem iniciar motor, e persiste índice/descritor', () => {
  const h = harness({tag: 'open'});
  const payload = h.manager.open({refs: [{path: PDF, page: 7}]});
  assert.match(payload.id, /^sc-/);
  assert.equal(payload.engine, 'opencode');
  assert.deepEqual(payload.messages, []);
  assert.equal(payload.draft, '');
  assert.equal(payload.busy, false);
  assert.equal(payload.uncertain, false);
  assert.equal(payload.context.mainSession, h.state.session);
  assert.deepEqual(payload.context.refs, [{path: PDF, page: 7}]);
  assert.equal(payload.context.study.title, 'Lista 1');
  assert.equal(h.engines.size, 0, 'abrir não pode iniciar o motor');
  const descriptor = h.manager.peek(payload.id);
  assert.equal(descriptor.delivery, null);
  assert.ok(descriptor.context.digest.includes('[Contexto do chat lateral]'));
  assert.ok(fs.existsSync(descriptorPath(h.runtime, payload.id)));
  const index = JSON.parse(fs.readFileSync(path.join(sidechatsDir(h.runtime), 'index.json'), 'utf8'));
  assert.equal(index.mapping[h.state.session], payload.id);
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('prompt persiste transmitting antes de escrever, manda o contexto uma vez e aceita o envio seguinte ocioso', async () => {
  const h = harness({tag: 'prompt'});
  const opened = h.manager.open({refs: [{path: PDF, page: 3}]});
  const engine = h.manager;
  const result = await engine.prompt({id: opened.id, text: 'Explica o passo 2'});
  assert.deepEqual(result, {sent: true, id: opened.id, engine: 'opencode', streaming: true});
  const channel = h.engines.get(opened.id);
  assert.equal(channel.prompts.length, 1);
  assert.ok(channel.prompts[0].text.includes('[Contexto do chat lateral]'), 'o primeiro envio leva o contexto');
  assert.ok(channel.prompts[0].text.endsWith('Explica o passo 2'));

  const afterFirst = h.manager.peek(opened.id);
  assert.equal(afterFirst.delivery.status, 'accepted');
  /* Sem fila/follow-up: o próximo envio só sai depois do terminal do turno
     (aqui simulado como no Pi real: settled com a ponte já ociosa). */
  channel.busy = false;
  channel.emit({type: 'agent_settled'});
  assert.equal(h.manager.peek(opened.id).delivery.status, 'settled');
  const second = await engine.prompt({id: opened.id, text: 'E o passo 3?'});
  assert.equal(second.sent, true);
  assert.equal(channel.prompts[1].text, 'E o passo 3?', 'contexto igual não é reenviado');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('o envio é marcado como transmitting no disco ANTES de o motor ser chamado', async () => {
  const h = harness({tag: 'before-send'});
  const opened = h.manager.open({});
  const observed = [];
  const originalPrompt = FakeEngine.prototype.prompt;
  FakeEngine.prototype.prompt = async function patched(...args) {
    observed.push(h.manager.peek(opened.id).delivery.status);
    return originalPrompt.apply(this, args);
  };
  try {
    await h.manager.prompt({id: opened.id, text: 'oi'});
  } finally {
    FakeEngine.prototype.prompt = originalPrompt;
  }
  assert.deepEqual(observed, ['transmitting']);
  assert.equal(h.manager.peek(opened.id).delivery.status, 'accepted');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('recusa comprovada mantém o contexto pendente para a próxima tentativa', async () => {
  const h = harness({tag: 'refuse'});
  const opened = h.manager.open({});
  h.behaviors.set(opened.id, 'refuse');
  const refused = await h.manager.prompt({id: opened.id, text: 'primeira'});
  assert.deepEqual(refused, {sent: false, retryable: true, uncertain: false, error: 'recusa de teste antes do aceite'});
  const descriptor = h.manager.peek(opened.id);
  assert.equal(descriptor.delivery.status, 'refused');
  assert.equal(descriptor.contextDeliveredKey, '', 'recusa não marca o contexto como entregue');
  assert.deepEqual(descriptor.messages, [], 'recusa comprovada não entra no histórico de exibição');
  h.engines.get(opened.id).behavior = 'ok';
  const second = await h.manager.prompt({id: opened.id, text: 'segunda'});
  assert.equal(second.sent, true);
  const channel = h.engines.get(opened.id);
  assert.ok(channel.prompts[1].text.includes('[Contexto do chat lateral]'), 'a tentativa nova leva o contexto de novo');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('entrega ambígua vira incerta, sobrevive ao reinício e nunca é reenviada sozinha', async () => {
  const h = harness({tag: 'ambiguous'});
  const opened = h.manager.open({});
  h.behaviors.set(opened.id, 'ambiguous');
  const result = await h.manager.prompt({id: opened.id, text: 'talvez chegou'});
  assert.equal(result.sent, false);
  assert.equal(result.retryable, false);
  assert.equal(result.uncertain, true);
  assert.equal(h.manager.peek(opened.id).delivery.status, 'uncertain');
  h.manager.suspend('reinício');
  const restarted = createSideChatManager(h.deps);
  const payload = restarted.read({id: opened.id});
  assert.equal(payload.uncertain, true);
  assert.equal(payload.delivery.status, 'uncertain');
  assert.equal(payload.messages.length, 1, 'a mensagem explícita continua no histórico de exibição');
  assert.equal(h.engines.get(opened.id).prompts.length, 1, 'ler depois do reinício não chama o motor de novo');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('Claude com entrega incerta bloqueia novo envio sem cair para outro motor', async () => {
  const h = harness({tag: 'claude-uncertain', engine: 'claude'});
  const opened = h.manager.open({});
  assert.equal(opened.engine, 'claude');
  const descriptor = h.manager.peek(opened.id);
  descriptor.delivery = {id: 'm1', status: 'uncertain', at: 1};
  saveDescriptor(h.runtime, descriptor);
  h.manager.suspend('limpar');
  const restarted = createSideChatManager(h.deps);
  const blocked = await restarted.prompt({id: opened.id, text: 'de novo'});
  assert.equal(blocked.sent, false);
  assert.equal(blocked.retryable, false);
  assert.equal(blocked.uncertain, true);
  assert.equal(h.engines.size, 0, 'bloqueado não cria motor nenhum');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('id de outra conversa/matéria é recusado e evento antigo não infecta a conversa nova', async () => {
  const h = harness({tag: 'stale'});
  const first = h.manager.open({});
  await h.manager.prompt({id: first.id, text: 'na conversa 1'});
  const firstChannel = h.engines.get(first.id);
  h.state.session = '/principal/opencode-2.json';
  assert.throws(() => h.manager.read({id: first.id}), ptMatches(/não pertence à sessão atual/));
  const staleBefore = h.emitted.filter((payload) => payload.id === first.id).length;
  firstChannel.emit({type: 'message_update', assistantMessageEvent: {type: 'text_delta', delta: 'stale'}});
  assert.equal(h.emitted.filter((payload) => payload.id === first.id).length, staleBefore, 'canal da conversa antiga não entrega evento');
  const second = h.manager.open({});
  assert.notEqual(second.id, first.id);
  await h.manager.prompt({id: second.id, text: 'na conversa 2'});
  const secondChannel = h.engines.get(second.id);
  assert.ok(secondChannel, 'o canal do novo chat nasce no primeiro envio');
  secondChannel.emit({type: 'message_update', assistantMessageEvent: {type: 'text_delta', delta: 'nova'}});
  assert.equal(h.emitted.filter((payload) => payload.id === second.id).length, 1);
  assert.equal(h.emitted.filter((payload) => payload.id === first.id).length, staleBefore);
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('eventos só saem pelo canal ativo da conversa atual', async () => {
  const h = harness({tag: 'events'});
  const opened = h.manager.open({});
  await h.manager.prompt({id: opened.id, text: 'oi'});
  const channel = h.engines.get(opened.id);
  channel.emit({type: 'message_update', assistantMessageEvent: {type: 'text_delta', delta: 'olá'}});
  channel.emit({type: 'message_end', message: {role: 'assistant', content: [{type: 'text', text: 'olá'}]}});
  channel.emit({type: 'agent_settled'});
  assert.deepEqual(h.emitted.map((payload) => payload.event.type), ['message_update', 'message_end', 'agent_settled']);
  assert.equal(h.emitted[1].id, opened.id);
  assert.equal(h.emitted[1].engine, 'opencode');
  const descriptor = h.manager.peek(opened.id);
  assert.equal(descriptor.delivery.status, 'settled');
  assert.deepEqual(descriptor.messages.at(-1), {role: 'assistant', content: [{type: 'text', text: 'olá'}]});
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('abort cancela só o canal lateral e preserva histórico/draft do principal', async () => {
  const h = harness({tag: 'abort'});
  const opened = h.manager.open({});
  await h.manager.save({id: opened.id, draft: 'rascunho do lateral'});
  await h.manager.prompt({id: opened.id, text: 'mensagem'});
  const channel = h.engines.get(opened.id);
  const result = await h.manager.abort({id: opened.id});
  assert.deepEqual(result, {aborted: true, result: {aborted: true}});
  assert.equal(channel.aborts, 1);
  assert.equal(h.state.session, '/principal/opencode-1.json', 'a sessão principal não muda');
  assert.equal(h.manager.read({id: opened.id}).draft, 'rascunho do lateral');
  const beforeClose = h.manager.peek(opened.id);
  assert.equal(beforeClose.messages.length, 1, 'o histórico do lateral é preservado no abort');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('suspend marca envio em voo como incerto, fecha o canal e não perde o descritor', async () => {
  const h = harness({tag: 'suspend'});
  const opened = h.manager.open({});
  h.behaviors.set(opened.id, 'hang');
  const pending = h.manager.prompt({id: opened.id, text: 'em voo'});
  await waitFor(() => h.manager.peek(opened.id).delivery?.status === 'transmitting');
  const channel = h.engines.get(opened.id);
  const {closed} = h.manager.suspend('troca de matéria');
  assert.equal(closed, 1);
  assert.equal(channel.closes, 1);
  await pending;
  const descriptor = h.manager.peek(opened.id);
  assert.equal(descriptor.delivery.status, 'uncertain');
  assert.ok(fs.existsSync(descriptorPath(h.runtime, opened.id)), 'o descritor antigo continua recuperável');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

/* #685: o envio atravessava o suspend durante a criação do canal — a fala era
   entregue ao motor órfão, o processo vazava e `transmitting` ficava no disco. */
test('envio durante a criação do canal não atravessa o suspend: órfão é fechado e nada é gravado', async () => {
  const h = harness({tag: 'orphan-prompt'});
  let releaseCreation;
  const creationGate = new Promise((resolve) => { releaseCreation = resolve; });
  const channel = new FakeEngine({id: 'orfao', onEvent: () => {}, behavior: 'ok'});
  const manager = createSideChatManager({...h.deps, createEngine: () => creationGate.then(() => channel)});
  const opened = manager.open({});
  const sending = manager.prompt({id: opened.id, text: 'pergunta do aluno'});
  assert.equal(manager.suspend('troca de matéria').closed, 1);
  releaseCreation();
  const result = await sending;
  assert.equal(result.sent, false);
  assert.equal(result.retryable, false);
  assert.equal(result.uncertain, true);
  assert.equal(result.appended, false, 'interrompido antes do anexo: a pergunta volta como rascunho na UI');
  assert.match(result.error, /interrompido|err\.sidechat\.interrupted/, 'o desfecho é o interrompido existente');
  assert.equal(channel.prompts.length, 0, 'o motor órfão nunca recebe a pergunta');
  assert.equal(channel.closes, 1, 'o canal nascido depois do suspend é fechado na hora');
  const descriptor = manager.peek(opened.id);
  assert.equal(descriptor.delivery, null, 'transmitting nunca é gravado pelo envio interrompido');
  assert.equal(descriptor.messages.length, 0, 'a fala não é anexada ao descritor interrompido');
  assert.deepEqual(manager.activeIds(), []);
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('warm durante a criação do canal não aquece nem vaza o canal órfão do suspend', async () => {
  const h = harness({tag: 'orphan-warm'});
  let releaseCreation;
  const creationGate = new Promise((resolve) => { releaseCreation = resolve; });
  const channel = new FakeEngine({id: 'orfao-warm', onEvent: () => {}, behavior: 'ok'});
  const manager = createSideChatManager({...h.deps, createEngine: () => creationGate.then(() => channel)});
  const opened = manager.open({});
  const warming = manager.warm({id: opened.id});
  assert.equal(manager.suspend('troca de matéria').closed, 1);
  releaseCreation();
  assert.deepEqual(await warming, {warmed: false});
  assert.equal(channel.closes, 1, 'o canal nascido depois do suspend é fechado na hora');
  assert.equal(channel.warms || 0, 0, 'channel.warm nunca é chamado no canal órfão');
  assert.deepEqual(manager.activeIds(), []);
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('envio que espera o aquecimento não atravessa o suspend: nenhum motor novo sobe', async () => {
  const h = harness({tag: 'orphan-warming-prompt'});
  let releaseWarm;
  const warmGate = new Promise((resolve) => { releaseWarm = resolve; });
  class GatedWarmEngine extends FakeEngine {
    async warm() {
      this.warms = (this.warms || 0) + 1;
      await warmGate;
    }
  }
  /** @type {GatedWarmEngine|undefined} */
  let channel;
  let creations = 0;
  const manager = createSideChatManager({...h.deps, createEngine: ({id, onEvent, descriptor}) => {
    creations += 1;
    channel = new GatedWarmEngine({id, onEvent, behavior: 'ok', descriptor, runtime: h.runtime});
    return channel;
  }});
  const opened = manager.open({});
  const warming = manager.warm({id: opened.id});
  await waitFor(() => channel?.warms === 1);
  const sending = manager.prompt({id: opened.id, text: 'pergunta durante o aquecimento'});
  assert.equal(manager.suspend('troca de matéria').closed, 1);
  releaseWarm();
  const result = await sending;
  assert.equal(result.sent, false);
  assert.equal(result.uncertain, true);
  assert.equal(result.appended, false, 'interrompido antes do anexo, esperando o aquecimento');
  assert.equal(creations, 1, 'nenhum motor novo sobe para o envio interrompido');
  assert.equal(channel.prompts.length, 0, 'o motor nunca recebe a pergunta depois do suspend');
  assert.equal(channel.closes, 1, 'o canal aquecido é fechado no suspend');
  assert.deepEqual(await warming, {warmed: true});
  const descriptor = manager.peek(opened.id);
  assert.equal(descriptor.delivery, null, 'transmitting nunca é gravado pelo envio interrompido');
  assert.equal(descriptor.messages.length, 0, 'a fala não é anexada ao descritor interrompido');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

/* Revisão da #693: interrompido DEPOIS do anexo é o caso oposto — a fala já
   está no descritor, então o resultado marca `appended:true` e a UI não pode
   restaurar o texto como rascunho (duplicaria a bolha). */
test('interrompido depois do anexo devolve appended:true e mantém a fala no descritor', async () => {
  const h = harness({tag: 'appended-interrupted'});
  const opened = h.manager.open({});
  h.behaviors.set(opened.id, 'hang');
  const pending = h.manager.prompt({id: opened.id, text: 'pergunta anexada'});
  await waitFor(() => h.manager.peek(opened.id).delivery?.status === 'transmitting');
  assert.equal(h.manager.suspend('troca de matéria').closed, 1);
  const result = await pending;
  assert.equal(result.sent, false);
  assert.equal(result.uncertain, true);
  assert.equal(result.appended, true, 'a fala entrou no descritor antes do suspend');
  const descriptor = h.manager.peek(opened.id);
  assert.equal(descriptor.messages.length, 1, 'a fala anexada fica no histórico');
  assert.equal(descriptor.delivery.status, 'uncertain');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('contexto explícito troca refs validadas, reenvia o bloco novo e recusa PDF fora da biblioteca', async () => {
  const h = harness({tag: 'context'});
  const opened = h.manager.open({refs: [{path: PDF, page: 1}]});
  await h.manager.prompt({id: opened.id, text: 'primeira'});
  const channel = h.engines.get(opened.id);
  channel.busy = false;
  channel.emit({type: 'agent_settled'});
  const updated = h.manager.context({id: opened.id, refs: [{path: PDF2, page: 9}]});
  assert.deepEqual(updated.context.refs, [{path: PDF2, page: 9}]);
  await h.manager.prompt({id: opened.id, text: 'segunda'});
  assert.ok(channel.prompts[1].text.includes('[Contexto do chat lateral]'), 'atualização explícita reenvia o bloco');
  assert.throws(() => h.manager.context({id: opened.id, refs: [{path: '/invasor.pdf', page: 1}]}), ptMatches(/biblioteca|seletor/));
  assert.throws(() => h.manager.open({refs: [{path: PDF, page: 1}, {path: PDF2, page: 2}, {path: PDF, page: 3}]}), ptMatches(/no máximo duas/));
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('draft é próprio, limitado e sobrevive ao reinício', () => {
  const h = harness({tag: 'draft'});
  const opened = h.manager.open({});
  const big = 'x'.repeat(MAX_DRAFT + 50);
  const saved = h.manager.save({id: opened.id, draft: big});
  assert.equal(saved.draft.length, MAX_DRAFT);
  assert.throws(() => h.manager.save({id: opened.id, draft: 42}), /Rascunho inválido/);
  h.manager.suspend('reinício');
  const restarted = createSideChatManager(h.deps);
  assert.equal(restarted.read({id: opened.id}).draft.length, MAX_DRAFT);
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('mensagem grande demais e id inválido são recusados antes de qualquer escrita', async () => {
  const h = harness({tag: 'limits'});
  const opened = h.manager.open({});
  await assert.rejects(() => h.manager.prompt({id: opened.id, text: 'x'.repeat(MAX_DRAFT + 1)}), ptMatches(/grande demais/));
  await assert.rejects(() => h.manager.prompt({id: 'sc-nope', text: 'oi'}), /Chat lateral inválido|não encontrado/);
  assert.equal(h.engines.size, 0);
  assert.equal(h.manager.peek(opened.id).delivery, null);
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('permissões/perguntas são roteadas ao canal certo e ids alheios são recusados', async () => {
  const h = harness({tag: 'permissions'});
  const opened = h.manager.open({});
  await h.manager.prompt({id: opened.id, text: 'com permissão'});
  const channel = h.engines.get(opened.id);
  channel.emit({type: 'extension_ui_request', id: 'pedido-1', method: 'confirm', title: 'Permitir?'});
  const ok = h.manager.respond({id: opened.id, response: {id: 'pedido-1', confirmed: true}});
  assert.deepEqual(ok, {ok: true});
  assert.deepEqual(channel.responses, [{id: 'pedido-1', confirmed: true}]);
  assert.throws(() => h.manager.respond({id: opened.id, response: {id: 'pedido-2', confirmed: true}}), ptMatches(/Nenhum|pendente/));
  h.manager.suspend('troca');
  assert.throws(() => h.manager.respond({id: opened.id, response: {id: 'pedido-1', confirmed: true}}), ptMatches(/Nenhum pedido pendente/));
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('fresh cria um chat novo para a mesma conversa sem apagar o antigo', () => {
  const h = harness({tag: 'fresh'});
  const first = h.manager.open({});
  h.manager.save({id: first.id, draft: 'antigo'});
  const second = h.manager.open({fresh: true});
  assert.notEqual(second.id, first.id);
  assert.ok(fs.existsSync(descriptorPath(h.runtime, first.id)), 'o antigo fica preservado');
  const index = JSON.parse(fs.readFileSync(path.join(sidechatsDir(h.runtime), 'index.json'), 'utf8'));
  assert.equal(index.mapping[h.state.session], second.id);
  h.manager.suspend('reinício');
  const restarted = createSideChatManager(h.deps);
  assert.equal(restarted.open({}).id, second.id, 'sem fresh, retoma o apontado no índice');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('o chat lateral nunca escreve na sessão do principal', async () => {
  const h = harness({tag: 'main-untouched'});
  const mainFile = path.join(h.runtime, 'principal.jsonl');
  const original = '{"type":"message","message":{"role":"user","content":[{"type":"text","text":"histórico do principal"}]}}\n';
  fs.writeFileSync(mainFile, original);
  h.state.session = mainFile;
  const opened = h.manager.open({refs: [{path: PDF, page: 1}]});
  await h.manager.prompt({id: opened.id, text: 'pergunta lateral'});
  await h.manager.save({id: opened.id, draft: 'rascunho lateral'});
  h.manager.context({id: opened.id, refs: [{path: PDF2, page: 2}]});
  assert.equal(fs.readFileSync(mainFile, 'utf8'), original, 'a sessão principal fica byte a byte');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('fresh com canal antigo ativo fecha o antigo e não deixa evento velho vazar', async () => {
  const h = harness({tag: 'fresh-active'});
  const first = h.manager.open({});
  await h.manager.prompt({id: first.id, text: 'primeira'});
  const firstChannel = h.engines.get(first.id);
  const second = h.manager.open({fresh: true});
  assert.equal(firstChannel.closes, 1, 'o canal antigo é fechado ao abrir um novo');
  const staleBefore = h.emitted.filter((payload) => payload.id === first.id).length;
  firstChannel.emit({type: 'message_update', assistantMessageEvent: {type: 'text_delta', delta: 'velho'}});
  assert.equal(h.emitted.filter((payload) => payload.id === first.id).length, staleBefore);
  await h.manager.prompt({id: second.id, text: 'segunda'});
  const secondChannel = h.engines.get(second.id);
  secondChannel.emit({type: 'message_update', assistantMessageEvent: {type: 'text_delta', delta: 'novo'}});
  assert.equal(h.emitted.filter((payload) => payload.id === second.id).length, 1, 'o canal novo entrega eventos');
  assert.equal(h.manager.peek(first.id).delivery.status, 'accepted', 'aceite antigo não regride');
  assert.ok(fs.existsSync(descriptorPath(h.runtime, first.id)), 'o chat antigo fica preservado');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('fresh com envio em voo marca o chat antigo como incerto', async () => {
  const h = harness({tag: 'fresh-inflight'});
  const first = h.manager.open({});
  h.behaviors.set(first.id, 'hang');
  const pending = h.manager.prompt({id: first.id, text: 'em voo'});
  await waitFor(() => h.manager.peek(first.id).delivery?.status === 'transmitting');
  const second = h.manager.open({fresh: true});
  assert.notEqual(second.id, first.id);
  assert.equal(h.manager.peek(first.id).delivery.status, 'uncertain', 'envio em voo não fica transmitting para sempre');
  await pending;
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('reabrir retoma o snapshot original; só context() atualiza explicitamente', async () => {
  const h = harness({tag: 'resume-snapshot'});
  const first = h.manager.open({refs: [{path: PDF, page: 7}]});
  const original = h.manager.peek(first.id);
  assert.equal(h.snapshotCalls(), 1, 'a abertura copia o principal uma vez');
  /* O principal avançou: um snapshot novo teria at/key/digest diferentes. */
  const again = h.manager.open({refs: [{path: PDF2, page: 9}]});
  assert.equal(again.id, first.id, 'sem fresh, retoma o mesmo chat');
  assert.equal(h.snapshotCalls(), 1, 'reabrir NÃO recopia o principal');
  assert.deepEqual(again.context.refs, [{path: PDF, page: 7}], 'refs continuam as da abertura');
  assert.equal(again.context.at, original.context.at);
  const after = h.manager.peek(first.id);
  assert.equal(after.context.key, original.context.key, 'a chave do snapshot não muda ao reabrir');
  assert.equal(after.context.digest, original.context.digest, 'o digest não muda ao reabrir');
  h.manager.suspend('reinício');
  const restarted = createSideChatManager(h.deps);
  const resumed = restarted.open({refs: [{path: PDF2, page: 9}]});
  assert.equal(resumed.id, first.id);
  assert.equal(resumed.context.at, original.context.at, 'o reinício também não recopia');
  assert.equal(h.snapshotCalls(), 1);
  await restarted.prompt({id: first.id, text: 'primeira'});
  const channel = h.engines.get(first.id);
  assert.ok(channel.prompts[0].text.includes(original.context.digest), 'o primeiro envio leva o snapshot original');
  channel.busy = false;
  channel.emit({type: 'agent_settled'});
  const updated = restarted.context({id: first.id, refs: [{path: PDF2, page: 9}]});
  assert.equal(h.snapshotCalls(), 2, 'context() é a atualização explícita');
  assert.equal(updated.context.at > original.context.at, true);
  assert.deepEqual(updated.context.refs, [{path: PDF2, page: 9}]);
  await restarted.prompt({id: first.id, text: 'segunda'});
  assert.ok(channel.prompts[1].text.includes('[Contexto do chat lateral]'), 'a atualização explícita reenvia o bloco');
  assert.ok(channel.prompts[1].text.includes(restarted.peek(first.id).context.digest), 'o bloco reenviado é o snapshot atualizado');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('open recupera transmitting de execução anterior e mantém o envio bloqueado', async () => {
  const h = harness({tag: 'open-recover'});
  const first = h.manager.open({});
  h.behaviors.set(first.id, 'hang');
  const pending = h.manager.prompt({id: first.id, text: 'em voo'});
  await waitFor(() => h.manager.peek(first.id).delivery?.status === 'transmitting');
  h.manager.suspend('queda simulada');
  await pending.catch(() => {});
  const onDisk = h.manager.peek(first.id);
  onDisk.delivery = {id: onDisk.delivery.id, status: 'transmitting', at: onDisk.delivery.at};
  saveDescriptor(h.runtime, onDisk);
  const enginesBefore = h.engines.size;
  const restarted = createSideChatManager(h.deps);
  const recovered = restarted.open({});
  assert.equal(recovered.id, first.id, 'open retoma o descritor do índice');
  assert.equal(recovered.uncertain, true, 'open recupera a entrega em voo (nunca fica transmitting eterno)');
  assert.equal(recovered.delivery.status, 'uncertain');
  assert.equal(recovered.busy, false);
  assert.equal(h.engines.size, enginesBefore, 'recuperar no open não inicia motor');
  assert.equal(h.snapshotCalls(), 1, 'recuperar no open não recopia o principal');
  h.behaviors.set(first.id, 'ok');
  const sent = await restarted.prompt({id: first.id, text: 'depois da queda'});
  assert.equal(sent.sent, false, 'entrega incerta não é reenviada sozinha');
  assert.equal(sent.uncertain, true);
  assert.equal(restarted.peek(first.id).delivery.status, 'uncertain');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('reabrir com envio vivo NÃO marca a entrega como incerta', async () => {
  const h = harness({tag: 'live-reopen'});
  const first = h.manager.open({});
  h.behaviors.set(first.id, 'hang');
  const pending = h.manager.prompt({id: first.id, text: 'em voo vivo'});
  await waitFor(() => h.manager.peek(first.id).delivery?.status === 'transmitting');
  const reopened = h.manager.open({});
  assert.equal(reopened.id, first.id);
  assert.equal(reopened.delivery.status, 'transmitting');
  assert.equal(reopened.uncertain, false, 'o envio vivo do próprio processo não é tocado');
  assert.equal(reopened.busy, true);
  h.engines.get(first.id).release({accepted: true});
  const result = await pending;
  assert.equal(result.sent, true);
  assert.equal(h.manager.peek(first.id).delivery.status, 'accepted');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('aceite Claude em voo de execução anterior hidrata uncertain no open/read sem iniciar processo', async () => {
  const h = harness({tag: 'claude-hydrate', engine: 'claude'});
  const opened = h.manager.open({});
  h.manager.save({id: opened.id, draft: 'rascunho incerto'});
  /* Simula a queda no meio de um aceite: o descritor do lado e o NATIVO ficam
     `accepted`, sem canal vivo (o processo morreu antes do agent_settled). */
  const side = h.manager.peek(opened.id);
  side.delivery = {id: 'm-1', status: 'accepted', at: 1};
  saveDescriptor(h.runtime, side);
  const native = JSON.parse(fs.readFileSync(side.nativePath, 'utf8'));
  native.delivery = {id: 'm-1', status: 'accepted'};
  /* O histórico exibido do Claude vem do descritor NATIVO (cache do adaptador). */
  native.messages = [{role: 'user', content: [{type: 'text', text: 'fala anterior'}]}];
  fs.writeFileSync(side.nativePath, JSON.stringify(native));
  const nativeBytes = fs.readFileSync(side.nativePath, 'utf8');
  h.manager.suspend('queda simulada');
  const restarted = createSideChatManager(h.deps);
  const resumed = restarted.open({});
  assert.equal(resumed.id, opened.id, 'retoma o mesmo chat lateral');
  assert.equal(resumed.uncertain, true, 'a incerteza do aceite em voo aparece no payload do open');
  assert.equal(resumed.delivery.status, 'uncertain', 'payload e ledger dizem a mesma coisa');
  assert.equal(resumed.busy, false);
  assert.equal(resumed.draft, 'rascunho incerto', 'o rascunho é preservado');
  assert.deepEqual(resumed.messages.map((message) => message.content[0].text), ['fala anterior'], 'o histórico é preservado');
  assert.equal(h.engines.size, 0, 'hidratar incerteza NÃO inicia processo');
  assert.equal(JSON.parse(fs.readFileSync(descriptorPath(h.runtime, opened.id), 'utf8')).delivery.status, 'uncertain');
  /* O nativo é de motor fora da vista: a incerteza vale em memória e no
     ledger do lateral, mas o arquivo dele fica byte a byte (#888). */
  assert.equal(fs.readFileSync(side.nativePath, 'utf8'), nativeBytes, 'o nativo legado não é reescrito na hidratação');
  const blocked = await restarted.prompt({id: opened.id, text: 'nova mensagem'});
  assert.deepEqual({...blocked, error: ptText(blocked.error)}, {
    sent: false,
    retryable: false,
    uncertain: true,
    appended: false,
    error: 'A entrega anterior está incerta; abra um novo chat lateral para continuar sem repetir a mensagem.',
  });
  assert.equal(h.engines.size, 0, 'a recusa não cria canal nenhum');
  const fresh = restarted.open({fresh: true});
  assert.notEqual(fresh.id, opened.id, 'fresh continua disponível para continuar sem repetir');
  assert.equal(fresh.uncertain, false);
  assert.ok(fs.existsSync(descriptorPath(h.runtime, opened.id)), 'o chat incerto continua preservado em disco');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('canal Claude vivo manda na incerteza: nativo em voo não contamina o payload', async () => {
  const h = harness({tag: 'claude-live-uncertain', engine: 'claude'});
  const opened = h.manager.open({});
  await h.manager.prompt({id: opened.id, text: 'primeira'});
  const channel = h.engines.get(opened.id);
  const nativePath = h.manager.peek(opened.id).nativePath;
  const native = JSON.parse(fs.readFileSync(nativePath, 'utf8'));
  native.delivery = {id: 'n-1', status: 'accepted'};
  fs.writeFileSync(nativePath, JSON.stringify(native));
  assert.equal(h.manager.read({id: opened.id}).uncertain, false, 'com canal vivo o nativo não é consultado');
  channel.uncertain = true;
  assert.equal(h.manager.read({id: opened.id}).uncertain, true, 'a incerteza do canal vivo aparece no payload');
  const blocked = await h.manager.prompt({id: opened.id, text: 'segunda'});
  assert.equal(blocked.sent, false);
  assert.equal(blocked.uncertain, true);
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('settled Claude não vira incerto na hidratação (nativo accepted defasado não rebaixa o lado)', () => {
  const h = harness({tag: 'claude-settled-hydrate', engine: 'claude'});
  const opened = h.manager.open({});
  const side = h.manager.peek(opened.id);
  side.delivery = {id: 'm-1', status: 'settled', at: 1};
  saveDescriptor(h.runtime, side);
  const native = JSON.parse(fs.readFileSync(side.nativePath, 'utf8'));
  native.delivery = {id: 'm-1', status: 'accepted'};
  fs.writeFileSync(side.nativePath, JSON.stringify(native));
  h.manager.suspend('reinício');
  const restarted = createSideChatManager(h.deps);
  const resumed = restarted.read({id: opened.id});
  assert.equal(resumed.delivery.status, 'settled');
  assert.equal(resumed.uncertain, false, 'entrega settled do lado não é rebaixada para incerta');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('canal ocupado recusa o novo envio nos dois motores e o terminal do turno anterior não mascara o seguinte', async () => {
  const h = harness({tag: 'busy-refuse'});
  const opened = h.manager.open({});
  h.behaviors.set(opened.id, 'hang');
  const first = h.manager.prompt({id: opened.id, text: 'A'});
  await waitFor(() => h.manager.peek(opened.id).delivery?.status === 'transmitting');
  const channel = h.engines.get(opened.id);
  /* Enquanto o aceite de A não fechou, B nem sai do manager. */
  const early = await h.manager.prompt({id: opened.id, text: 'B cedo demais'});
  assert.equal(early.sent, false);
  assert.equal(early.retryable, true);
  assert.match(ptText(early.error), /aguarde/i);
  assert.equal(channel.prompts.length, 1, 'o envio recusado não chega ao motor');
  assert.equal(h.manager.peek(opened.id).messages.length, 1, 'a fala recusada não entra no histórico');
  channel.release({accepted: true});
  assert.equal((await first).sent, true);
  /* A foi aceito mas o turno segue: busy manda e o Pi também recusa (Aguarde). */
  assert.equal(channel.isBusy(), true);
  const busy = await h.manager.prompt({id: opened.id, text: 'B com turno rodando'});
  assert.equal(busy.sent, false);
  assert.equal(busy.retryable, true);
  assert.equal(ptText(busy.error), 'Aguarde o turno atual antes de enviar outra mensagem.');
  assert.equal(channel.prompts.length, 1, 'sem follow-up: A continua sendo o único envio');
  /* O terminal de A chega só depois; só então B entra e o terminal REAL de B
     (incerto) é o que fica no ledger. */
  channel.busy = false;
  channel.emit({type: 'agent_settled'});
  assert.equal(h.manager.peek(opened.id).delivery.status, 'settled', 'o terminal de A fecha a entrega de A');
  channel.behavior = 'ok';
  const second = await h.manager.prompt({id: opened.id, text: 'B'});
  assert.equal(second.sent, true);
  channel.emit({type: 'agent_settled', uncertain: true});
  assert.equal(h.manager.peek(opened.id).delivery.status, 'uncertain', 'a incerteza do B não é mascarada pelo terminal de A');
  assert.equal(h.manager.read({id: opened.id}).uncertain, true);
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('close que não liquida a promessa: suspend mantém incerto e o ACK tardio não regrava', async () => {
  const h = harness({tag: 'late-ack'});
  const opened = h.manager.open({});
  h.behaviors.set(opened.id, 'hang');
  const pending = h.manager.prompt({id: opened.id, text: 'em voo'});
  await waitFor(() => h.manager.peek(opened.id).delivery?.status === 'transmitting');
  const channel = h.engines.get(opened.id);
  channel.close = () => {
    channel.closes += 1; /* fecha sem liquidar a promessa (janela real do Claude) */
  };
  const {closed} = h.manager.suspend('troca de matéria');
  assert.equal(closed, 1);
  assert.equal(h.manager.peek(opened.id).delivery.status, 'uncertain');
  channel.release({accepted: true});
  const late = await pending;
  assert.deepEqual({...late, error: ptText(late.error)}, {
    sent: false,
    retryable: false,
    uncertain: true,
    appended: true,
    error: 'O envio foi interrompido antes da confirmação; a mensagem não é repetida automaticamente.',
  });
  const after = h.manager.peek(opened.id);
  assert.equal(after.delivery.status, 'uncertain', 'o ACK tardio não regride para accepted');
  assert.equal(after.contextDeliveredKey, '', 'o ACK tardio não consome o contexto');
  assert.equal(after.messages.length, 1, 'a fala do usuário é preservada');
  const restarted = createSideChatManager(h.deps);
  assert.equal(restarted.read({id: opened.id}).uncertain, true, 'o reinício mantém a incerteza');
  assert.equal(h.engines.size, 1, 'nenhum processo é reaberto pelo ACK tardio');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('recusa tardia depois do suspend não altera o estado incerto nem o contexto', async () => {
  const h = harness({tag: 'late-reject'});
  const first = h.manager.open({});
  h.behaviors.set(first.id, 'hang');
  const pending = h.manager.prompt({id: first.id, text: 'A'});
  await waitFor(() => h.manager.peek(first.id).delivery?.status === 'transmitting');
  const oldChannel = h.engines.get(first.id);
  oldChannel.close = () => {
    oldChannel.closes += 1;
  };
  h.manager.suspend('troca');
  h.behaviors.set(first.id, 'ok');
  const blocked = await h.manager.prompt({id: first.id, text: 'B'});
  assert.equal(blocked.sent, false, 'entrega incerta não é reenviada sozinha');
  assert.equal(blocked.uncertain, true);
  oldChannel.reject(Error('canal encerrado'));
  const late = await pending;
  assert.equal(late.sent, false);
  const after = h.manager.peek(first.id);
  assert.equal(after.delivery.status, 'uncertain', 'o desfecho tardio não altera a entrega incerta');
  assert.deepEqual(after.messages.map((message) => message.content[0].text), ['A']);
  assert.equal(after.contextDeliveredKey, '', 'o contexto não foi consumido');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('eco user do motor entra uma vez, em ordem, sem o bloco de contexto; reabrir preserva', async () => {
  const h = harness({tag: 'echo-before'});
  const opened = h.manager.open({refs: [{path: PDF, page: 2}]});
  h.behaviors.set(opened.id, 'echo-assistant-before');
  const result = await h.manager.prompt({id: opened.id, text: 'minha pergunta'});
  assert.equal(result.sent, true);
  const after = h.manager.peek(opened.id);
  assert.deepEqual(after.messages.map((message) => message.role), ['user', 'assistant'], 'ordem user antes de assistant mesmo com eventos antes do aceite');
  assert.equal(after.messages[0].content[0].text, 'minha pergunta', 'a fala guardada é o texto original');
  assert.ok(!JSON.stringify(after.messages).includes('[Contexto do chat lateral]'), 'o bloco interno não entra no histórico de exibição');
  assert.deepEqual(h.emitted.filter((payload) => payload.event?.type === 'message_end' && payload.event?.message?.role === 'user'), [], 'o eco user não é reemitido para a UI');
  assert.ok(!JSON.stringify(h.emitted).includes('[Contexto do chat lateral]'), 'nenhum evento expõe o digest do principal');
  h.manager.suspend('reinício');
  const restarted = createSideChatManager(h.deps);
  const resumed = restarted.read({id: opened.id});
  assert.deepEqual(resumed.messages.map((message) => message.role), ['user', 'assistant']);
  assert.equal(resumed.messages[0].content[0].text, 'minha pergunta');
  assert.ok(!JSON.stringify(resumed.messages).includes('[Contexto do chat lateral]'));
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('eco user depois do aceite não duplica a fala', async () => {
  const h = harness({tag: 'echo-after'});
  const opened = h.manager.open({});
  await h.manager.prompt({id: opened.id, text: 'primeira'});
  const channel = h.engines.get(opened.id);
  channel.emit({type: 'message_end', message: {role: 'user', content: [{type: 'text', text: '[Contexto do chat lateral]\n…\n\nprimeira'}]}});
  channel.emit({type: 'message_end', message: {role: 'assistant', content: [{type: 'text', text: 'ok'}]}});
  const payload = h.manager.read({id: opened.id});
  assert.deepEqual(payload.messages.map((message) => message.role), ['user', 'assistant']);
  assert.equal(payload.messages[0].content[0].text, 'primeira');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('turno inteiro síncrono antes do aceite: streaming=false e entrega settled, não accepted', async () => {
  const h = harness({tag: 'settled-first'});
  const opened = h.manager.open({});
  h.behaviors.set(opened.id, 'instant');
  const result = await h.manager.prompt({id: opened.id, text: 'tudo de uma vez'});
  assert.deepEqual(result, {sent: true, id: opened.id, engine: 'opencode', streaming: false});
  assert.equal(h.emitted.some((payload) => payload.event?.type === 'agent_settled'), true, 'o evento terminal continua chegando à UI mesmo antes do aceite');
  const descriptor = h.manager.peek(opened.id);
  assert.equal(descriptor.delivery.status, 'settled', 'settled antes do aceite não vira accepted contraditório');
  assert.deepEqual(h.manager.read({id: opened.id}).messages.map((message) => message.role), ['user', 'assistant']);
  assert.equal(h.manager.read({id: opened.id}).busy, false);
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('cache Claude projeta a fala sem o envelope de contexto, sem reescrever o descritor', async () => {
  const h = harness({tag: 'claude-display', engine: 'claude'});
  const opened = h.manager.open({refs: [{path: PDF, page: 1}]});
  await h.manager.prompt({id: opened.id, text: 'minha pergunta'});
  const channel = h.engines.get(opened.id);
  const digest = h.manager.peek(opened.id).context.digest;
  assert.ok(channel.prompts[0].text.startsWith(digest), 'o motor recebe o texto com o contexto');
  assert.ok(channel.prompts[0].text.includes('[Fim do contexto do chat lateral]'), 'o envelope fecha o bloco interno');
  /* O cache do motor guarda o texto que foi enviado (com envelope). */
  channel.history.push({role: 'assistant', content: [{type: 'text', text: 'resposta'}]});
  const payload = h.manager.read({id: opened.id});
  assert.equal(payload.messages[0].content[0].text, 'minha pergunta', 'a UI recebe só a fala');
  assert.equal(payload.messages[1].content[0].text, 'resposta');
  assert.ok(!JSON.stringify(payload.messages).includes('[Contexto do chat lateral]'));
  assert.ok(channel.history[0].content[0].text.includes('[Contexto do chat lateral]'), 'o cache do motor fica intacto (história nativa não é reescrita)');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('conversationList não apresenta conversa antiga do Pi como OpenCode', () => {
  const [entry] = conversationList([{path: '/s/antiga.jsonl', label: 'Antiga', engine: 'pi', started: 1}]);
  assert.equal(entry.engine, 'pi');
});

test('conversationList mapeia as conversas da matéria sem iniciar agente', () => {
  const sessions = [
    {path: '/s/opencode-1.json', label: '01/10, 10:00 · Limites', preview: 'uma prévia', started: 5, engine: 'opencode', model: 'openai/gpt-5-mini'},
    {path: '/s/claude-x.json', label: 'Claude Code · 02/10', preview: 'outra', started: 6, engine: 'claude'},
    {path: '', label: 'vazia'},
  ];
  assert.deepEqual(conversationList(sessions), [
    {id: '/s/opencode-1.json', title: '01/10, 10:00 · Limites', preview: 'uma prévia', at: 5, engine: 'opencode', model: 'openai/gpt-5-mini'},
    {id: '/s/claude-x.json', title: 'Claude Code · 02/10', preview: 'outra', at: 6, engine: 'claude'},
  ]);
  const long = conversationList([{path: '/s/p.jsonl', label: 'x', preview: 'y'.repeat(500), started: 1}])[0];
  assert.equal(long.preview.length, 200);
});

test('normalizeRefs valida a forma do IPC', () => {
  assert.deepEqual(normalizeRefs(undefined), []);
  assert.deepEqual(normalizeRefs([{path: PDF}]), [{path: PDF, page: 1}]);
  assert.throws(() => normalizeRefs('nope'), /Referências inválidas/);
  assert.throws(() => normalizeRefs([{page: 1}]), ptMatches(/Referência inválida/));
  assert.throws(() => normalizeRefs([{path: PDF, page: 0}]), ptMatches(/página fora/));
});

test('OpenCode (#74): descritor nativo próprio, no modelo e esforço da principal', async () => {
  const h = harness({tag: 'opencode', engine: 'opencode'});
  Object.assign(h.state, {model: 'deepseek-v4.1-flash-free', effort: 'high'});
  const opened = h.manager.open({});
  assert.equal(opened.engine, 'opencode');
  await h.manager.prompt({id: opened.id, text: 'pergunta lateral'});
  const channel = h.engines.get(opened.id);
  assert.equal(channel.engineName, 'opencode');
  const record = conversations.readNativeConversation(channel.descriptor.nativePath, {runtime: h.runtime});
  assert.equal(record.engine, 'opencode');
  assert.deepEqual([record.model, record.effort], ['deepseek-v4.1-flash-free', 'high']);
});

test('warm sobe o canal sem prompt; abrir continua sem motor', async () => {
  const h = harness({tag: 'warm'});
  const opened = h.manager.open({});
  assert.equal(h.engines.size, 0, 'abrir não pode iniciar o motor');
  const warmed = await h.manager.warm({id: opened.id});
  assert.equal(warmed.warmed, true);
  assert.equal(h.engines.size, 1);
  assert.equal(h.engines.get(opened.id).prompts.length, 0, 'aquecer não envia mensagem');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('primeiro envio espera o aquecimento em vez de recusar como turno ocupado', async () => {
  const h = harness({tag: 'warm-race'});
  const opened = h.manager.open({});
  h.behaviors.set(opened.id, 'warm-slow');
  const warming = h.manager.warm({id: opened.id});
  const sending = h.manager.prompt({id: opened.id, text: 'primeira'});
  const [warmed, sent] = await Promise.all([warming, sending]);
  assert.equal(warmed.warmed, true);
  assert.equal(sent.sent, true, 'o envio espera o warm e não é recusado');
  assert.equal(h.engines.get(opened.id).prompts.length, 1);
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('entrega incerta não aquece e não cria motor', async () => {
  const h = harness({tag: 'warm-uncertain', engine: 'claude'});
  const opened = h.manager.open({});
  const descriptor = h.manager.peek(opened.id);
  descriptor.delivery = {id: 'm1', status: 'uncertain', at: 1};
  saveDescriptor(h.runtime, descriptor);
  h.manager.suspend('limpar');
  const restarted = createSideChatManager(h.deps);
  assert.deepEqual(await restarted.warm({id: opened.id}), {warmed: false});
  assert.equal(h.engines.size, 0, 'incerto não sobe processo');
  fs.rmSync(h.runtime, {recursive: true, force: true});
});

test('cartões do lateral aparecem no payload, corrigem e concluem pelo prompt do próprio chat', async () => {
  const h = harness({tag: 'cartoes'});
  const opened = h.manager.open({});
  const shown = h.manager.showCard(opened.id, {kind: 'quiz', args: {question: '2+2?', options: [{label: '3'}, {label: '4'}], correctAnswer: '4'}});
  const payload = h.manager.read({id: opened.id});
  assert.equal(payload.cards.length, 1);
  assert.equal(payload.cards[0].correctIndices, undefined, 'resposta certa escondida antes de responder');
  assert.ok(h.emitted.some((entry) => entry.id === opened.id && entry.event.type === 'card' && entry.event.cardType === 'shown'));

  const answered = h.manager.cardAnswer({id: opened.id, cardId: shown.id, answer: {selected: [2]}});
  assert.equal(answered.correct, true);
  const result = await h.manager.cardConclude({id: opened.id, cardId: shown.id});
  const engine = h.engines.get(opened.id);
  assert.equal(result.ok, true);
  assert.equal(engine.prompts.length, 1);
  assert.match(engine.prompts[0].text, /Resultado do cartão/);
  assert.equal((await h.manager.cardConclude({id: opened.id, cardId: shown.id})).ok, false);
  assert.equal(engine.prompts.length, 1, 'não reenvia');
});

test('resultado de cartão no lateral não vira fala do aluno ao reabrir (#92)', () => {
  const {displayUserText} = require('../sidechat-store.cjs');
  const envelope = '[Contexto do chat lateral]\nx\n[Fim do contexto do chat lateral]\n\n';
  const quiz = displayUserText(`${envelope}[Resultado do cartão: card-1]\nQuiz: Quanto é 2+2?\nExplicação: Quatro.`);
  assert.equal(ptText(quiz), 'Resultado do quiz enviado ao tutor.');
  assert.equal(ptText(displayUserText('[Resultado do cartão: card-2]\nResposta: sim')), 'Respostas enviadas ao tutor.');
  assert.equal(displayUserText('fala comum'), 'fala comum');
});

test('motor do lateral que não sobe recusa o envio como seguro de repetir (#92)', async () => {
  const h = harness({tag: 'motor-ausente'});
  const manager = createSideChatManager({...h.deps, createEngine: () => { throw Error('motor indisponível'); }});
  const opened = manager.open({});
  const result = await manager.prompt({id: opened.id, text: 'oi'});
  assert.equal(result.sent, false);
  assert.equal(result.retryable, true, 'nada foi escrito, então pode reenviar');
  assert.notEqual(result.uncertain, true);
});

/* #717: o caminho nativo do lateral chama-se `nativePath` em memória, mas o
   formato em disco não muda — continua o campo `claude` que a versão anterior
   gravou. Descritor antigo abre, e regravar não troca o formato. */
test('descritor lateral antigo em disco abre como nativePath e regrava no mesmo formato', () => {
  const h = harness({tag: 'old-disk-nativepath'});
  const opened = h.manager.open({});
  const file = descriptorPath(h.runtime, opened.id);
  const disk = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(typeof disk.claude, 'string', 'o disco continua no formato antigo');
  assert.equal('nativePath' in disk, false);
  assert.equal(h.manager.peek(opened.id).nativePath, disk.claude, 'em memória o campo é nativePath');
  h.manager.suspend('reinício simulado');
  const restarted = createSideChatManager(h.deps);
  assert.equal(restarted.open({}).id, opened.id, 'o chat gravado pela versão anterior abre de novo');
  assert.equal(restarted.peek(opened.id).nativePath, disk.claude);
  const regravado = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(regravado.claude, disk.claude, 'regravar não muda o formato em disco');
  assert.equal('nativePath' in regravado, false);
  fs.rmSync(h.runtime, {recursive: true, force: true});
});
