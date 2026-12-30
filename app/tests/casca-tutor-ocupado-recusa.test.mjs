// @ts-check
/* Comportamento da fiel para tutor ocupado e incerteza de entrega:
   - `settings` recusa com `err.model.busy` durante turno aberto, envio em
     curso e compactação manual, como `pi-settings`/`isRunning`
     (`tutor-session-ipc.cjs:141-155`, `service.cjs:280-286`);
   - `prompt` não-steer durante turno aberto é recusado por `canBegin(_busy())`
     (`service.cjs:433-434`, `agentdelivery.core.js:canBegin`);
   - resposta HTTP não aceita fora das recusas provadas (400/401/404/409)
     vira incerteza e marca `conversationStatus.uncertain`
     (`opencode-delivery.cjs:96-116`, `opencode-http.cjs:21,142-144`);
   - `capabilities` segue `opencodeCaps()` sem controlsSnapshot e
     `opencodeControlCaps` com catálogo/níveis do snapshot
     (`tutor-engine-host.cjs:209`, `service.cjs:25-34`,
     `opencode-controls.cjs:155-159`);
   - restaurar backup com turno aberto mostra o diálogo e é recusado depois
     do "sim", sem aplicar, como o `idle` do `registerBackupHost`
     (`main.cjs:270`, `study-backup-host.cjs:14,33-42`). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {parseMessage} from '../casca-real/src/i18n.mjs';
import {mensagemBackup} from '../casca-real/backup-textos.mjs';

const MODELOS = [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek', capabilities: {input: ['text']}, variants: [{id: 'low'}, {id: 'high'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
  {id: 'gpt-5.5', providerID: 'opencode', name: 'GPT 5.5', capabilities: {input: ['text']}, variants: [], cost: [{input: 1, output: 1}], limit: {context: 400000}},
];

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};

/** @type {{estudo: Map<string, string>, eventos: Map<string, (carga: any) => void>, http: any[], logs: string[], copia: string[], confirmar: () => any, promptar: (args: any) => any, compactar: (args: any) => any, modelar: (args: any) => any}} */
let cena;

function aceitarPrompt(/** @type {any} */ args) {
  const corpo = args?.corpo ? JSON.parse(args.corpo) : {};
  return {status: 200, payload: {data: {type: 'user', id: corpo.id || 'msg_u'}}};
}

const ACEITA_COMPACTACAO = {status: 200, payload: {data: {type: 'compaction', id: 'msg_c', sessionID: 'ses_recusa'}}};

globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-ocupado-recusa', estadoJson: null, pdf: null, medir: false, tutorFake: true, tutorBinario: '/fake/opencode'};
    }
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_sse_abrir') return null;
    if (comando === 'casca_tutor_parar') return null;
    if (comando === 'casca_gravar_estado') { cena.estadoTexto = String(args?.estadoJson ?? '{}'); return null; }
    if (comando === 'casca_conversa_ler') return cena.conversas.get(String(args.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      cena.conversas.set(String(args.nome || ''), String(args.texto || ''));
      return `/tmp/casca-teste-ocupado-recusa/conversations/${String(args.nome || '')}`;
    }
    if (comando === 'casca_conversa_turno_remover') { cena.conversas.delete(`${String(args.nome || '')}.turn`); return true; }
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-tutor-pasta/${args.id}`;
    if (comando === 'casca_estudo_ler') return cena.estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { cena.estudo.set(args.nome, args.texto); return null; }
    if (comando === 'registrar_log') { cena.logs.push(String(args?.mensagem ?? '')); return null; }
    if (comando === 'casca_zen_ao_vivo') return [];
    if (comando === 'casca_copia_config_ler') return {destination: '/tmp/casca-teste-copia'};
    if (comando === 'casca_copia_preparar') { cena.copia.push(comando); return {planId: args.planId, materials: []}; }
    if (comando === 'casca_copia_confirmar_restauracao') { cena.copia.push(comando); return cena.confirmar(); }
    if (comando === 'casca_copia_aplicar') { cena.copia.push(comando); return {applied: true}; }
    if (comando === 'casca_tutor_http') {
      const {metodo, rota} = args;
      cena.http.push(args);
      if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: (args.corpo ? JSON.parse(args.corpo).id : '') || 'ses_recusa'}}};
      if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: {data: MODELOS}};
      if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {providerID: 'opencode', id: 'deepseek-v4.1-flash-free'}}};
      if (metodo === 'GET' && rota.includes('/message')) return {status: 200, payload: {data: []}};
      if (metodo === 'POST' && rota.endsWith('/prompt')) return cena.promptar(args);
      if (metodo === 'POST' && rota.endsWith('/model')) return cena.modelar(args);
      if (metodo === 'POST' && rota.endsWith('/compact')) return cena.compactar(args);
      if (metodo === 'POST' && String(rota).includes('/interrupt')) return {status: 200, payload: null};
      if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
      if (metodo === 'PUT' && rota.startsWith('/api/experimental/')) return {status: 204, payload: null};
      return {status: 404, payload: null};
    }
    return undefined;
  },
};

/** @param {string} sufixo */
async function carregarApp(sufixo) {
  cena = {
    estudo: new Map(), conversas: new Map(), estadoTexto: null, eventos: new Map(), http: [], logs: [], copia: [], confirmar: () => true,
    promptar: aceitarPrompt, compactar: () => ACEITA_COMPACTACAO, modelar: () => ({status: 204, payload: null}),
  };
  globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => { cena.eventos.set(canal, fn); }}};
  await import(`../casca-real/shim-boot.mjs?ocupado-recusa-${sufixo}`);
  const desk = globalThis.window.desk;
  const inicio = await desk.init();
  return {desk, inicio};
}

/** @param {number} [voltas] */
async function microtarefas(voltas = 1) {
  for (let i = 0; i < voltas; i += 1) await new Promise((resolver) => setImmediate(resolver));
}

/** @param {() => boolean} condicao @param {string} descricao */
async function esperarPor(condicao, descricao) {
  for (let volta = 0; volta < 500; volta += 1) {
    if (condicao()) return;
    await microtarefas(1);
  }
  throw Error(`esperava ${descricao}; não aconteceu em 500 voltas de microtarefa.`);
}

function diferida() {
  let resolver = (/** @type {any} */ _valor) => {};
  const promessa = new Promise((resolve) => { resolver = resolve; });
  return {promessa, resolver};
}

function emitirSse(/** @type {string} */ tipo, /** @type {Record<string, unknown>} */ dados) {
  cena.eventos.get('casca-tutor-sse')?.({payload: {type: tipo, data: dados}});
}

const postsRota = (/** @type {string} */ sufixo) => cena.http.filter((a) => a.metodo === 'POST' && String(a.rota).endsWith(sufixo));

/** @param {unknown} erro */
function erroModelBusy(erro) {
  assert.deepEqual(parseMessage(/** @type {Error} */ (erro)?.message), {key: 'err.model.busy', args: {}});
  return true;
}

test('settings recusa com err.model.busy em turno aberto, envio em curso e compactação como pi-settings/isRunning', async () => {
  const {desk} = await carregarApp('settings');
  await desk.connect('id-settings');
  cena.promptar = () => ({status: 503, payload: null});
  const antesIdle = postsRota('/model').length;
  assert.ok((await desk.settings({})).state, 'ocioso: refresh passa');
  assert.equal(postsRota('/model').length, antesIdle, 'refresh ocioso não escreve modelo');

  cena.promptar = aceitarPrompt;
  assert.deepEqual(await desk.prompt({text: 'Abre o turno.', attemptId: 't-turno'}), {streaming: true});
  await assert.rejects(() => desk.settings({}), erroModelBusy, 'turno aberto recusa refresh');
  await assert.rejects(() => desk.settings({model: {provider: 'opencode', id: 'gpt-5.5'}}), erroModelBusy, 'turno aberto recusa troca');
  assert.equal(postsRota('/model').length, antesIdle, 'nenhum POST /model durante turno aberto');
  emitirSse('session.execution.succeeded', {sessionID: 'ses_recusa'});
  assert.ok((await desk.settings({})).state, 'fim do turno libera settings');

  const respostaPrompt = diferida();
  cena.promptar = () => respostaPrompt.promessa;
  const antesEnvio = postsRota('/prompt').length;
  const envio = desk.prompt({text: 'Envio em curso.', attemptId: 't-envio'});
  await esperarPor(() => postsRota('/prompt').length === antesEnvio + 1, 'o POST /prompt do envio em curso');
  await assert.rejects(() => desk.settings({}), erroModelBusy, 'envio em curso recusa settings');
  respostaPrompt.resolver(aceitarPrompt(cena.http.filter((a) => a.metodo === 'POST' && String(a.rota).endsWith('/prompt')).at(-1)));
  assert.deepEqual(await envio, {streaming: true});
  emitirSse('session.execution.succeeded', {sessionID: 'ses_recusa'});

  const respostaCompact = diferida();
  cena.compactar = () => respostaCompact.promessa;
  const compactacao = desk.compact('');
  await esperarPor(() => postsRota('/compact').length === 1, 'o POST /compact manual');
  await assert.rejects(() => desk.settings({}), erroModelBusy, 'compactação manual recusa settings');
  respostaCompact.resolver(ACEITA_COMPACTACAO);
  await microtarefas(2);
  emitirSse('session.compaction.ended', {sessionID: 'ses_recusa', reason: 'manual', text: 'Resumo.'});
  assert.deepEqual(await compactacao, {summary: 'Resumo.', tokensBefore: 0});
  assert.ok((await desk.settings({})).state, 'fim da compactação libera settings');
});

test('prompt não-steer durante turno aberto é recusado com opencode.svc.busy; steer segue aceito como canSteer', async () => {
  const {desk} = await carregarApp('prompt');
  await desk.connect('id-prompt');
  assert.deepEqual(await desk.prompt({text: 'Abre o turno.', attemptId: 't-abre'}), {streaming: true});
  const antesRecusa = postsRota('/prompt').length;
  const recusa = await desk.prompt({text: 'Não é steer.', attemptId: 't-recusa'});
  assert.equal(recusa.sent, false);
  assert.equal(recusa.retryable, true);
  assert.deepEqual(parseMessage(recusa.error), {key: 'opencode.svc.busy', args: {}});
  assert.equal(postsRota('/prompt').length, antesRecusa, 'recusa por canBegin não faz POST /prompt');

  const steer = await desk.prompt({text: 'Agora.', attemptId: 't-steer', steer: true});
  assert.deepEqual(steer, {streaming: true});
  const posts = postsRota('/prompt');
  assert.equal(posts.length, antesRecusa + 1);
  assert.equal(JSON.parse(posts.at(-1).corpo).delivery, 'steer');
  assert.ok(cena.http.some((a) => a.metodo === 'POST' && String(a.rota).includes('/interrupt?resume=true')), 'steer interrompe o turno como a fiel');

  emitirSse('session.execution.succeeded', {sessionID: 'ses_recusa'});
  assert.deepEqual(await desk.prompt({text: 'Depois do fim.', attemptId: 't-depois'}), {streaming: true});
});

test('prompt: resposta HTTP não aceita segue o outcome da fiel e marca conversationStatus.uncertain fora das recusas provadas', async () => {
  const {desk} = await carregarApp('http');
  await desk.connect('id-http');

  cena.promptar = () => ({status: 409, payload: null});
  const recusado = await desk.prompt({text: 'Conflito.', attemptId: 't-409'});
  assert.equal(recusado.sent, false);
  assert.equal(recusado.retryable, true);
  assert.equal(recusado.uncertain, false);
  assert.deepEqual(parseMessage(recusado.error), {key: 'err.opencode.refused', args: {action: 'opencode.action.prompt'}});
  assert.deepEqual((await desk.health()).conversationStatus, {uncertain: false, invalid: false}, 'recusa provada não marca incerteza');

  const lojaAntes = cena.estudo.get('tutor-sessoes.json');
  cena.promptar = () => ({status: 503, payload: null});
  const semAceite = await desk.prompt({text: 'Indisponível.', attemptId: 't-503'});
  assert.equal(semAceite.sent, false);
  assert.equal(semAceite.retryable, false);
  assert.equal(semAceite.uncertain, true);
  assert.deepEqual(parseMessage(semAceite.error), {key: 'err.opencode.unconfirmed', args: {action: 'opencode.action.prompt'}});
  assert.deepEqual((await desk.health()).conversationStatus, {uncertain: true, invalid: false}, '503 marca uncertain no health');
  assert.deepEqual((await desk.getConfig()).conversationStatus, {uncertain: true, invalid: false}, '503 marca uncertain no getConfig');
  /* Fiel 1.5.3 grava `delivery.status='uncertain'` no descritor
     (`desk/src/agents/native-persistence.cjs:49-50` ->
     `desk/src/agents/conversation-turn.cjs:166-190`; lido em
     `desk/opencode-tutor-host.cjs:159` e `desk/tutor-engine-host.cjs:209`).
     A regra do Duet proíbe escrita nova em `tutor-sessoes.json`; nesta branch
     o descritor só chega com a cadeia B (`conversa-loja-fiel`). */
  assert.equal(cena.estudo.get('tutor-sessoes.json'), lojaAntes, '503 incerta não grava tutor-sessoes.json');

  const antesRecusa = postsRota('/prompt').length;
  const depois = await desk.prompt({text: 'Outra.', attemptId: 't-outra'});
  assert.equal(depois.sent, false);
  assert.equal(depois.retryable, false);
  assert.equal(depois.uncertain, true);
  assert.equal(postsRota('/prompt').length, antesRecusa, 'conversa incerta não reenvia sozinha');
  const nova = await desk.newSession();
  assert.deepEqual(nova.conversationStatus, {uncertain: false, invalid: false}, 'sessão nova nasce sem incerteza');
});

test('capabilities segue opencodeCaps sem catálogo e opencodeControlCaps com modelo/esforço do snapshot como a fiel', async () => {
  const {desk, inicio} = await carregarApp('caps');
  const semControles = {
    images: true, permissions: true, steer: true, compact: true,
    autoCompaction: false, modelSelection: false, effort: false,
    reviewDraft: true, commands: true, geogebra: true, quiz: true,
    contextUsage: true, retryLastTurn: true,
  };
  assert.deepEqual(inicio.capabilities, semControles, 'init sem controlsSnapshot: opencodeCaps()');
  assert.deepEqual(inicio.caps, inicio.capabilities, 'caps é o alias de capabilities');

  const conectado = await desk.connect('id-caps');
  assert.equal(conectado.capabilities.modelSelection, true, 'catálogo com modelos liga modelSelection no controlsSnapshot');
  assert.equal(conectado.capabilities.effort, false, 'sem níveis/seleção effort fica false');
  const comEsforco = await desk.settings({model: {provider: 'opencode', id: 'deepseek-v4.1-flash-free'}});
  assert.equal(comEsforco.capabilities.modelSelection, true);
  assert.equal(comEsforco.capabilities.effort, true, 'modelo com variantes liga effort');
  const semEsforco = await desk.settings({model: {provider: 'opencode', id: 'gpt-5.5'}});
  assert.equal(semEsforco.capabilities.modelSelection, true);
  assert.equal(semEsforco.capabilities.effort, false, 'modelo sem variantes desliga effort como o snapshot fiel');
  assert.deepEqual((await desk.health()).capabilities, semEsforco.capabilities, 'health lê o mesmo controlsSnapshot');
});

/** O texto segue o idioma da máquina que roda o teste: vale o do catálogo nos dois. @param {any} erro */
function recusaDeOperacaoAberta(erro) {
  return ['pt-BR', 'en'].map((idioma) => mensagemBackup(idioma, 'err.idle.operation')).includes(erro?.message);
}

test('restaurar backup com turno do tutor aberto mostra o diálogo, recusa depois do sim e não aplica; o fim do turno libera', async () => {
  const {desk} = await carregarApp('restaurar');
  await desk.connect('id-restaurar');
  const previa = await desk.backupRestorePreview('snap-sintetico');
  assert.deepEqual(await desk.prompt({text: 'Abre o turno.', attemptId: 't-restaurar'}), {streaming: true});

  await assert.rejects(() => desk.backupRestorePreview('snap-sintetico'), recusaDeOperacaoAberta, 'turno aberto recusa a prévia');
  await assert.rejects(() => desk.backupRestoreApply(previa.planId), recusaDeOperacaoAberta, 'turno aberto recusa a aplicação');
  assert.deepEqual(cena.copia, ['casca_copia_preparar', 'casca_copia_confirmar_restauracao'], 'o diálogo nativo do host aparece e o disco não é tocado');

  cena.confirmar = () => false;
  assert.deepEqual(await desk.backupRestoreApply(previa.planId), {cancelled: true, applied: false}, 'o "não" cancela sem recusa, mesmo com turno aberto');
  cena.confirmar = () => true;

  emitirSse('session.execution.succeeded', {sessionID: 'ses_recusa'});
  assert.equal((await desk.backupRestoreApply(previa.planId)).applied, true, 'o mesmo plano vale depois do turno');
  assert.deepEqual(cena.copia, ['casca_copia_preparar', 'casca_copia_confirmar_restauracao', 'casca_copia_confirmar_restauracao', 'casca_copia_confirmar_restauracao', 'casca_copia_aplicar']);
  assert.deepEqual(await desk.prompt({text: 'Depois do restauro.', attemptId: 't-pos'}), {streaming: true},
    'o restauro não deixa turno preso');
});

test('turno que abre com o diálogo do restauro na tela: confirmar é recusado e nada é aplicado', async () => {
  const {desk} = await carregarApp('restaurar-dialogo');
  await desk.connect('id-restaurar-dialogo');
  const previa = await desk.backupRestorePreview('snap-sintetico');
  cena.confirmar = async () => {
    assert.deepEqual(await desk.prompt({text: 'Abre com o diálogo na tela.', attemptId: 't-dialogo'}), {streaming: true});
    return true;
  };
  await assert.rejects(() => desk.backupRestoreApply(previa.planId), recusaDeOperacaoAberta);
  assert.deepEqual(cena.copia, ['casca_copia_preparar', 'casca_copia_confirmar_restauracao'], 'a cópia não é aplicada');

  cena.confirmar = () => true;
  emitirSse('session.execution.succeeded', {sessionID: 'ses_recusa'});
  assert.equal((await desk.backupRestoreApply(previa.planId)).applied, true, 'a recusa não prende o restauro seguinte');
});
