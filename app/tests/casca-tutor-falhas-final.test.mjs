// @ts-check
/* Fechamento das falhas do tutor como a fiel 1.5.3:
   - `err.model.uncertain` em `pi-settings` (`tutor-session-ipc.cjs:145`) e o
     refresh recusado por `service.cjs:330`;
   - classificação HTTP única para principal e lateral (`opencode-http.cjs:21,142-144`,
     `opencode-delivery.cjs:96-116`, `sidechat-manager.cjs:634-643`);
   - `retryLastTurn` fiel (`service.cjs:358-419`, `opencode-revert.cjs:24-43`,
     `tutor-session-ipc.cjs:164-175`);
   - `session.error` com `model-not-found-session-error` (`opencode-events.cjs:293-302`,
     `opencode-adapter.cjs:282-289`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {createI18n, parseMessage} from '../casca-real/src/i18n.mjs';
import {criarLateral} from '../casca-real/sidechat-shim.mjs';
import {tratarComandoLateral} from './ajuda-loja-lateral.mjs';
import {
  MSG_MODELO_INDISPONIVEL, MSG_MODELO_TROCADO,
  classificarRespostaHttp, ehRecusaHttp,
} from '../casca-real/tutor-falhas.mjs';
import {MODEL_NOT_FOUND_400} from '../testes-fakes/fake-opencode.mjs';

const catalogo = (/** @type {string} */ idioma) => JSON.parse(
  fs.readFileSync(new URL(`../casca-real/src/locales/${idioma}.json`, import.meta.url), 'utf8'),
);
const i18n = createI18n({catalogs: {'pt-BR': catalogo('pt-BR'), en: catalogo('en')}});
const texto = (/** @type {'pt-BR' | 'en'} */ idioma, /** @type {string} */ mensagem) => {
  i18n.setLanguage(idioma);
  return i18n.text(mensagem);
};

const MODELOS = {data: [
  {id: 'gpt-6.2-astra', providerID: 'openai', name: 'GPT 6.2 Astra', capabilities: {input: ['text']}, variants: [], cost: [{input: 1, output: 1}], limit: {context: 200000}},
  {id: 'grok-4.7', providerID: 'xai', name: 'Grok 4.7', capabilities: {input: ['text']}, variants: [], cost: [{input: 1, output: 1}], limit: {context: 200000}},
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}},
]};

function adiar() {
  let resolver = (/** @type {any} */ _valor) => {};
  const promessa = new Promise((res) => { resolver = res; });
  return {promessa, resolver};
}

/** @type {any} */
let cena;

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};

globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-falhas-final', estadoJson: null, pdf: null, medir: false, tutorFake: true, tutorBinario: '/fake/opencode'};
    }
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_sse_abrir') return null;
    if (comando === 'casca_tutor_parar') return null;
    if (comando === 'casca_gravar_estado') { cena.estadoTexto = String(args?.estadoJson ?? '{}'); return null; }
    if (comando === 'casca_conversa_ler') return cena.conversas.get(String(args.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      cena.conversas.set(String(args.nome || ''), String(args.texto || ''));
      return `/tmp/casca-teste-falhas-final/conversations/${String(args.nome || '')}`;
    }
    if (comando === 'casca_conversa_turno_remover') { cena.conversas.delete(`${String(args.nome || '')}.turn`); return true; }
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-tutor-pasta/${args.id}`;
    if (comando === 'casca_estudo_ler') return cena.estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { cena.estudo.set(args.nome, args.texto); return null; }
    if (comando === 'registrar_log') { cena.logs.push(String(args?.mensagem ?? '')); return null; }
    if (comando === 'casca_zen_ao_vivo') return [];
    if (comando === 'casca_tutor_http') {
      const {metodo, rota} = args;
      cena.http.push(args);
      if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: (args.corpo ? JSON.parse(args.corpo).id : '') || 'ses_final'}}};
      if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: MODELOS};
      if (metodo === 'GET' && rota === '/api/model/default') {
        const dado = cena.pendentePadrao ? await cena.pendentePadrao.promessa : {providerID: 'opencode', id: 'deepseek-v4.1-flash-free'};
        return {status: 200, payload: {data: dado}};
      }
      if (metodo === 'POST' && rota.endsWith('/model')) return {status: 204, payload: null};
      if (metodo === 'POST' && rota.endsWith('/revert/stage')) return cena.stagear(args);
      if (metodo === 'DELETE' && rota.endsWith('/revert')) { cena.desfazerChamadas += 1; return cena.desfazer(args); }
      if (metodo === 'POST' && rota.endsWith('/prompt')) return cena.promptar(args);
      if (metodo === 'GET' && rota.includes('/message?')) return {status: 200, payload: {data: cena.mensagens}};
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
    estudo: new Map(), conversas: new Map(), estadoTexto: null, eventos: new Map(), http: [], logs: [], mensagens: [], desfazerChamadas: 0,
    pendentePadrao: null, promessasPrompt: [],
    promptar: (/** @type {any} */ args) => {
      const corpo = JSON.parse(args?.corpo || '{}');
      return {status: 200, payload: {data: {type: 'user', id: corpo.id || 'msg_u'}}};
    },
    stagear: () => ({status: 200, payload: {data: {}}}),
    desfazer: () => ({status: 204, payload: null}),
  };
  globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => { cena.eventos.set(canal, fn); }}};
  await import(`../casca-real/shim-boot.mjs?falhas-final-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  return {desk};
}

function emitirSse(/** @type {string} */ tipo, /** @type {Record<string, unknown>} */ dados) {
  cena.eventos.get('casca-tutor-sse')?.({payload: {type: tipo, data: dados}});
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

const postsRota = (/** @type {string} */ sufixo) => cena.http.filter((a) => a.metodo === 'POST' && String(a.rota).endsWith(sufixo));
const deletesRevert = () => cena.http.filter((a) => a.metodo === 'DELETE' && String(a.rota).endsWith('/revert'));

/** @param {any} desk @param {string} id */
async function conversaComTurno(desk, id) {
  await desk.connect(id);
  const envio = await desk.prompt({text: 'pergunta original', attemptId: 'run-1'});
  assert.deepEqual(envio, {streaming: true});
  emitirSse('session.execution.succeeded', {sessionID: 'ses_final'});
}

test('settings recusa troca de modelo/esforço com err.model.uncertain em conversa incerta, como pi-settings', async () => {
  const {desk} = await carregarApp('uncertain-settings');
  await desk.connect('id-incerta');
  cena.promptar = () => ({status: 503, payload: null});
  const envio = await desk.prompt({text: 'talvez tenha ido', attemptId: 't-incerta'});
  assert.equal(envio.uncertain, true);

  const troca = await desk.settings({model: {provider: 'opencode', id: 'gpt-6.2-astra'}}).then(() => null, (/** @type {any} */ e) => e);
  assert.ok(troca, 'settings de modelo recusa');
  assert.deepEqual(parseMessage(troca.message), {key: 'err.model.uncertain', args: {}});
  assert.equal(texto('pt-BR', troca.message), 'A entrega anterior está incerta; comece outra sessão para mudar os controles.');
  assert.equal(texto('en', troca.message), 'The previous delivery is uncertain; start another session to change the controls.');

  const nivel = await desk.settings({level: 'high'}).then(() => null, (/** @type {any} */ e) => e);
  assert.ok(nivel, 'settings de esforço recusa');
  assert.deepEqual(parseMessage(nivel.message), {key: 'err.model.uncertain', args: {}});

  const refresh = await desk.settings({}).then(() => null, (/** @type {any} */ e) => e);
  assert.ok(refresh, 'refresh também recusa enquanto incerta');
  assert.deepEqual(parseMessage(refresh.message), {key: 'opencode.svc.waitTurn', args: {}});
  assert.equal(postsRota('/model').length, 0, 'nenhum POST /model em conversa incerta');
});

test('classificação HTTP é uma só e o side chat segue refused/uncertain da fiel com o catálogo', async () => {
  for (const status of [400, 401, 404, 409]) assert.equal(ehRecusaHttp(status), true, `${status} é recusa provada`);
  for (const status of [200, 202, 429, 500, 503]) assert.equal(ehRecusaHttp(status), false, `${status} não é recusa provada`);
  assert.equal(classificarRespostaHttp(true, 503), 'aceita');
  assert.equal(classificarRespostaHttp(false, 409), 'recusa');
  assert.equal(classificarRespostaHttp(false, 503), 'incerta');

  /** @type {Map<string, string>} */
  const arquivos = new Map();
  let statusResposta = 409;
  let contador = 0;
  const lateral = criarLateral({
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-tutor-pasta/${args.id}`;
      if (comando === 'casca_estudo_ler') return arquivos.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { arquivos.set(String(args.nome), String(args.texto)); return null; }
      if (comando === 'casca_conversa_ler') return arquivos.get(`conversations/${args.nome}`) ?? null;
      if (comando === 'casca_conversa_gravar') {
        arquivos.set(`conversations/${args.nome}`, String(args.texto));
        return `/tmp/casca/conversations/${args.nome}`;
      }
      if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa: arquivos});
      return null;
    },
    tutorHttp: async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
      if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: {status: 'connected'}}]}};
      if (metodo === 'GET' && rota.includes('/instructions/entries')) return {status: 200, payload: {data: []}};
      if (metodo === 'PUT' && rota.includes('/instructions/entries')) return {status: 204, payload: null};
      if (metodo === 'DELETE') return {status: 204, payload: null};
      if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: corpo?.id || 'ses_side_1'}}};
      if (metodo === 'POST' && rota.endsWith('/prompt')) {
        if (statusResposta !== 200) return {status: statusResposta, payload: null};
        return {status: 200, payload: {data: {type: 'user', id: corpo?.id || 'msg_s'}}};
      }
      return {status: 200, payload: {}};
    },
    garantirTutor: async () => {},
    tutorLigado: () => true,
    registrarReal: () => {},
    registrarChamada: () => {},
    stubNomeado: () => async () => ({}),
    dirCasca: () => '/tmp/casca',
    sessaoPrincipal: () => ({id: 'ses_1', path: 'tutor/ses_1', courseId: 'curso-b1'}),
    historicoPrincipal: async () => [],
    estudoAtual: () => ({title: '', xopp: ''}),
    estudoDesligado: () => true,
    nomeCurso: () => '',
    caminhosAutorizados: () => [],
    xoppPermitido: () => false,
    idioma: () => 'pt-BR',
    modeloPrincipal: () => null,
    tradutorPrincipalOcupado: () => false,
    cartao: () => ({metodos: {cardList: async () => []}}),
    definirSessaoCartaoForcada: () => {},
    uuid: () => `00000000-0000-4000-8000-${String(++contador).padStart(12, '0')}`,
  });

  const recusado = await lateral.metodos.sidechatOpen({refs: []});
  const envio409 = await lateral.metodos.sidechatPrompt({id: recusado.id, text: 'vai falhar'});
  assert.equal(envio409.sent, false);
  assert.equal(envio409.retryable, true);
  assert.equal(envio409.uncertain, false);
  assert.deepEqual(parseMessage(envio409.error), {key: 'err.opencode.refused', args: {action: 'opencode.action.prompt'}});
  assert.equal(texto('pt-BR', envio409.error), 'O tutor recusou a mensagem. Nada foi enviado; tente de novo.');
  const lidaRecusada = await lateral.metodos.sidechatRead({id: recusado.id});
  assert.equal(lidaRecusada.messages.length, 0, 'recusa provada tira a bolha');
  assert.equal(lidaRecusada.delivery.status, 'refused');
  statusResposta = 200;
  const depois = await lateral.metodos.sidechatPrompt({id: recusado.id, text: 'agora sim'});
  assert.equal(depois.sent, true, 'recusa provada não trava o próximo envio');
  lateral.rotaSseQuadro({type: 'session.execution.succeeded', data: {sessionID: 'ses_side_1'}});

  const incerta = await lateral.metodos.sidechatOpen({refs: [], fresh: true});
  statusResposta = 503;
  const envio503 = await lateral.metodos.sidechatPrompt({id: incerta.id, text: 'talvez tenha ido'});
  assert.equal(envio503.sent, false);
  assert.equal(envio503.retryable, false);
  assert.equal(envio503.uncertain, true);
  assert.deepEqual(parseMessage(envio503.error), {key: 'err.opencode.unconfirmed', args: {action: 'opencode.action.prompt'}});
  assert.equal(texto('en', envio503.error), 'Could not confirm the message. It may have reached the tutor; nothing will be resent automatically.');
  const lidaIncerta = await lateral.metodos.sidechatRead({id: incerta.id});
  assert.equal(lidaIncerta.messages.length, 1, 'incerteza mantém a bolha');
  assert.equal(lidaIncerta.delivery.status, 'uncertain');
  assert.equal(lidaIncerta.uncertain, true);
  const proximo = await lateral.metodos.sidechatPrompt({id: incerta.id, text: 'de novo'});
  assert.equal(proximo.appended, false);
  /* Fiel `sidechat-manager.cjs:559` + `pt-BR.json:1045`: uiMsg('err.sidechat.uncertain'). */
  assert.deepEqual(parseMessage(proximo.error), {key: 'err.sidechat.uncertain', args: {}});
});

test('retryLastTurn reenvia o mesmo pacote, usa o messageId do aceite e recusa ocupado/sem turno/id/texto', async () => {
  const {desk} = await carregarApp('retry-happy');
  await conversaComTurno(desk, 'id-retry-happy');
  const primeiro = JSON.parse(String(cena.http.filter((a) => a.metodo === 'POST' && String(a.rota).endsWith('/prompt'))[0].corpo));
  const retorno = await desk.retryLastTurn();
  assert.equal(retorno.retried, true);
  assert.equal(retorno.streaming, true);
  assert.equal(typeof retorno.messageId, 'string');
  const stage = postsRota('/revert/stage')[0];
  assert.equal(JSON.parse(String(stage.corpo)).messageID, primeiro.id, 'stage recebe o id do motor guardado no aceite');
  const prompts = postsRota('/prompt');
  assert.equal(prompts.length, 2);
  const reenvio = JSON.parse(String(prompts[1].corpo));
  assert.equal(reenvio.text, primeiro.text, 'reenvia o texto exato montado no envio');
  assert.equal(reenvio.model, primeiro.model);
  assert.equal(reenvio.resume, true);
  const ordem = cena.http.filter((a) => a.metodo === 'POST' && (String(a.rota).endsWith('/revert/stage') || String(a.rota).endsWith('/prompt'))).map((a) => String(a.rota).split('/').at(-1));
  assert.deepEqual(ordem, ['prompt', 'stage', 'prompt'], 'stage antes do reenvio');
  emitirSse('session.execution.succeeded', {sessionID: 'ses_final'});

  /* Ocupado por outro envio em curso e por um segundo refazer durante o stage. */
  const {desk: desk2} = await carregarApp('retry-busy');
  await conversaComTurno(desk2, 'id-retry-busy');
  const portaoStage = adiar();
  cena.stagear = async () => { await portaoStage.promessa; return {status: 200, payload: {data: {}}}; };
  const primeiroRefazer = desk2.retryLastTurn();
  await esperarPor(() => postsRota('/revert/stage').length === 1, 'o stage do primeiro refazer');
  assert.deepEqual(await desk2.retryLastTurn(), {refused: true, code: 'RETRY_BUSY'}, 'segundo clique recusado durante o stage');
  const durante = await desk2.prompt({text: 'pergunta nova', attemptId: 'run-durante'});
  assert.equal(durante.sent, false);
  assert.equal(durante.retryable, true);
  assert.deepEqual(parseMessage(durante.error), {key: 'opencode.svc.busy', args: {}});
  assert.equal(postsRota('/revert/stage').length, 1, 'só um stage saiu');
  assert.equal(postsRota('/prompt').length, 1, 'só o prompt inicial saiu até aqui');
  portaoStage.resolver(null);
  assert.equal((await primeiroRefazer).retried, true);
  emitirSse('session.execution.succeeded', {sessionID: 'ses_final'});

  /* Falha no stage: nada reenviado e código fiel do revert recusado. */
  const {desk: desk3} = await carregarApp('retry-stage-falha');
  await conversaComTurno(desk3, 'id-retry-stage');
  cena.stagear = () => ({status: 409, payload: null});
  assert.deepEqual(await desk3.retryLastTurn(), {refused: true, code: 'OPENCODE_REVERT_REFUSED'});
  assert.equal(postsRota('/prompt').length, 1, 'falha no revert não reenvia nada');

  /* Sem turno, sem id do motor e texto vazio recusam antes do stage.
     `service.cjs:387-393` + `native-persistence.cjs:70-85`: texto vazio só
     chega ao RETRY_EMPTY depois do turno salvo em `nativeTurns` e da fala no
     histórico; descritor sem `nativeTurns` recusa RETRY_NO_TURN. */
  const {desk: desk4} = await carregarApp('retry-recusas');
  await desk4.connect('id-retry-vazio');
  assert.deepEqual(await desk4.retryLastTurn(), {refused: true, code: 'RETRY_NO_TURN'});
  const estado4 = JSON.parse(String(cena.estadoTexto || '{}'));
  const nome4 = String(estado4.session || '').split('/').pop();
  const baseDesc4 = JSON.parse(cena.conversas.get(nome4) || '{}');
  cena.conversas.set(nome4, JSON.stringify({...baseDesc4, nativeTurns: [{user: 'u', messageId: 'msg_vazio'}]}));
  cena.mensagens = [{id: 'msg_vazio', type: 'user', text: '   '}];
  assert.deepEqual(await desk4.retryLastTurn(), {refused: true, code: 'RETRY_EMPTY'});
  assert.equal(postsRota('/revert/stage').length, 0, 'texto vazio não chama stage');

  const {desk: desk5} = await carregarApp('retry-sem-id');
  await desk5.connect('id-retry-sem-id');
  cena.promptar = () => ({status: 200, payload: {data: {type: 'user'}}});
  await desk5.prompt({text: 'sem id', attemptId: 'run-sem-id'});
  emitirSse('session.execution.succeeded', {sessionID: 'ses_final'});
  assert.deepEqual(await desk5.retryLastTurn(), {refused: true, code: 'RETRY_NO_ENGINE_ID'});
  assert.equal(postsRota('/revert/stage').length, 0, 'sem id do motor não chama stage');
});

test('retryLastTurn: 409 desfaz o revert e relança err.opencode.refused; 503 marca uncertain e mantém o revert', async () => {
  const {desk} = await carregarApp('retry-409');
  await desk.connect('id-retry-409');
  let chamadas = 0;
  cena.promptar = (/** @type {any} */ args) => {
    chamadas += 1;
    const corpo = JSON.parse(args?.corpo || '{}');
    if (chamadas === 1) return {status: 200, payload: {data: {type: 'user', id: corpo.id}}};
    return {status: 409, payload: null};
  };
  await desk.prompt({text: 'pergunta original', attemptId: 'run-409'});
  emitirSse('session.execution.succeeded', {sessionID: 'ses_final'});
  await assert.rejects(() => desk.retryLastTurn(), (/** @type {any} */ erro) => {
    assert.deepEqual(parseMessage(erro.message), {key: 'err.opencode.refused', args: {action: 'opencode.action.prompt'}});
    assert.equal(erro.notSent, true);
    assert.equal(erro.status, 409);
    return true;
  });
  assert.equal(deletesRevert().length, 1, 'falha antes do aceite desfaz o revert');
  assert.equal(cena.desfazerChamadas, 1);
  assert.deepEqual((await desk.health()).conversationStatus, {uncertain: false, invalid: false}, 'recusa provada não marca incerteza');

  const {desk: desk2} = await carregarApp('retry-503');
  await desk2.connect('id-retry-503');
  let chamadas2 = 0;
  cena.promptar = (/** @type {any} */ args) => {
    chamadas2 += 1;
    const corpo = JSON.parse(args?.corpo || '{}');
    if (chamadas2 === 1) return {status: 200, payload: {data: {type: 'user', id: corpo.id}}};
    return {status: 503, payload: null};
  };
  await desk2.prompt({text: 'pergunta original', attemptId: 'run-503'});
  emitirSse('session.execution.succeeded', {sessionID: 'ses_final'});
  await assert.rejects(() => desk2.retryLastTurn(), (/** @type {any} */ erro) => {
    assert.deepEqual(parseMessage(erro.message), {key: 'err.opencode.unconfirmed', args: {action: 'opencode.action.prompt'}});
    assert.equal(erro.uncertain, true);
    assert.equal(erro.notSent, false);
    assert.equal(erro.status, 503);
    return true;
  });
  assert.equal(deletesRevert().length, 0, 'incerteza não desfaz o revert pendente');
  assert.deepEqual((await desk2.health()).conversationStatus, {uncertain: true, invalid: false}, '503 no reenvio marca uncertain');
  const stagesAntes = postsRota('/revert/stage').length;
  assert.deepEqual(await desk2.retryLastTurn(), {refused: true, code: 'RETRY_UNCERTAIN'});
  assert.equal(postsRota('/revert/stage').length, stagesAntes, 'conversa incerta não chama stage de novo');
});

test('session.error com model-not-found-session-error marca o turno e recupera o modelo como a fiel', async () => {
  const {desk} = await carregarApp('session-error-modelo');
  /** @type {Array<Record<string, any>>} */
  const eventos = [];
  desk.onEvent((/** @type {any} */ evento) => eventos.push(evento));
  await desk.connect('id-session-error');
  await desk.settings({model: {provider: 'openai', id: 'gpt-6.2-astra'}});
  await desk.prompt({text: 'pergunta', attemptId: 'run-session-error'});
  cena.pendentePadrao = adiar();
  emitirSse('session.error', {sessionID: 'ses_final', error: MODEL_NOT_FOUND_400});
  const marca = eventos.find((e) => e.type === 'turn_mark');
  assert.ok(marca, 'turn_mark emitido');
  assert.equal(marca.message, MSG_MODELO_INDISPONIVEL);
  assert.equal(eventos.some((e) => e.type === 'desk_error'), false, 'recusa de modelo não vira erro cru');
  assert.equal(eventos.at(-1)?.type, 'agent_settled');
  assert.equal(eventos.at(-1)?.isError, true);
  cena.pendentePadrao.resolver({providerID: 'opencode', id: 'deepseek-v4.1-flash-free'});
  await microtarefas(4);
  const aviso = eventos.find((e) => e.type === 'desk_warn' && e.code === 'OPENCODE_MODEL_UNAVAILABLE');
  assert.ok(aviso, 'aviso de recuperação emitido');
  assert.equal(aviso.message, MSG_MODELO_TROCADO);
  assert.equal(aviso.applied, true);
});
