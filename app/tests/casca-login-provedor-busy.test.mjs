// @ts-check
/* Regressão do achado médio da revisão de #1148: o host de provedores devolve
   `busy` plano ao renderer. Sem isso, um login concluído durante um turno
   religava a ponte no meio da resposta em vez de mostrar connectedButBusy. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {instalarDeskFake, instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';
import {criarMetodosProvedores} from '../casca-real/provedores-shim.mjs';

const CHAVE = 'sk-teste-sintetico-0123456789abcdef';
const TENTATIVA_OAUTH = {
  data: {
    attemptID: 'con_busy',
    url: 'https://exemplo.test/auth',
    instructions: 'Entre no navegador',
    mode: 'auto',
    time: {created: 1000, expires: 601000},
  },
};

/** @typedef {{relinked: boolean, busy?: boolean}} ResultadoRelink */
/** @typedef {{relinked?: boolean, busy?: boolean, ok?: boolean, kind?: string, status?: string}} ResultadoLoginPlano */
/** @typedef {{status: number, payload: Record<string, unknown> | null}} RespostaTutor */
/** @typedef {(metodo: string, rota: string, corpo?: unknown) => Promise<RespostaTutor>} TutorHttpFake */

async function relinkTutorOcupado() { return {relinked: false, busy: true}; }
async function relinkTutorLigado() { return {relinked: true}; }
async function relinkTutorSemReligar() { return {relinked: false}; }
async function relinkTutorRejeitado() { throw new Error('ponte ocupada'); }

/** Catálogo mínimo do serve: OpenAI entra por chave dentro da Mesa. */
function payloadIntegracoesLogin() {
  return {data: [{
    id: 'openai',
    name: 'OpenAI',
    methods: [{id: 'manual', type: 'key', label: 'API key'}],
    connections: [],
  }]};
}

/** HTTP nomeado do tutor para login por chave e OAuth completo. @returns {TutorHttpFake} */
function fakeTutorHttpLoginProvedor() {
  return async (metodo, rota) => {
    if (metodo === 'GET' && rota === '/api/integration') return {status: 200, payload: payloadIntegracoesLogin()};
    if (metodo === 'POST' && rota === '/api/integration/openai/connect/key') return {status: 204, payload: null};
    if (metodo === 'POST' && rota === '/api/integration/openai/connect/oauth') return {status: 200, payload: TENTATIVA_OAUTH};
    if (metodo === 'GET' && rota === '/api/integration/openai/connect/oauth/con_busy') return {status: 200, payload: {data: {status: 'complete'}}};
    if (metodo === 'POST' && rota === '/api/integration/openai/connect/oauth/con_busy/complete') return {status: 200, payload: {}};
    throw new Error(`rota inesperada no fake de login: ${metodo} ${rota}`);
  };
}

/**
 * Monta o host real do porte com IO externo nomeado.
 * @param {{relinkTutor?: () => Promise<ResultadoRelink>}} [opcoes]
 */
function montarLoginProvedores(opcoes = {}) {
  /** @type {Array<{area: string, level: string, msg: string}>} */
  const logs = [];
  let relinkChamadas = 0;
  /** @type {Record<string, unknown>} */
  let estado = {opencodeModel: ''};
  const relinkTutor = opcoes.relinkTutor || relinkTutorLigado;
  const tutorHttp = fakeTutorHttpLoginProvedor();
  const deps = {
    invoke: async () => undefined,
    registrarReal: () => {},
    registrarChamada: () => {},
    registrarLogFiel: (/** @type {string} */ area, /** @type {string} */ level, /** @type {string} */ msg) => logs.push({area, level, msg}),
    tutorLigado: () => true,
    tutorHttp,
    tutorOAuthIniciar: async (/** @type {string} */ integrationId, /** @type {string} */ methodId) => tutorHttp('POST', `/api/integration/${integrationId}/connect/oauth`, {methodID: methodId}),
    tutorBinario: () => 'opencode-fake',
    lerEstado: () => estado,
    aplicarEstado: async (/** @type {Record<string, unknown>} */ patch) => { estado = {...estado, ...patch}; },
    relinkTutor: async () => {
      relinkChamadas += 1;
      return relinkTutor();
    },
    confirmar: async () => true,
    binarioConfigurado: () => '',
    idioma: () => 'pt-BR',
  };
  return {
    metodos: criarMetodosProvedores(deps),
    logs,
    relinkChamadas: () => relinkChamadas,
  };
}

/** @typedef {ReturnType<typeof montarLoginProvedores>} CenaLoginProvedor */

/** @param {CenaLoginProvedor} cena */
async function iniciarOAuthProvedor(cena) {
  const inicio = await cena.metodos.opencodeProviderLoginStart({integrationID: 'openai', methodID: 'device'});
  assert.equal(inicio.ok, true);
  assert.equal(inicio.kind, 'oauth');
}

/** @type {Array<{nome: string, concluir: (cena: CenaLoginProvedor) => Promise<ResultadoLoginPlano>}>} */
const FLUXOS_COMPLETOS_LOGIN = [
  {
    nome: 'opencodeProviderLoginStart',
    concluir: (cena) => cena.metodos.opencodeProviderLoginStart({integrationID: 'openai', key: CHAVE}),
  },
  {
    nome: 'opencodeProviderLoginStatus',
    concluir: async (cena) => {
      await iniciarOAuthProvedor(cena);
      return cena.metodos.opencodeProviderLoginStatus({attemptID: 'con_busy'});
    },
  },
  {
    nome: 'opencodeProviderLoginComplete',
    concluir: async (cena) => {
      await iniciarOAuthProvedor(cena);
      return cena.metodos.opencodeProviderLoginComplete({attemptID: 'con_busy', code: 'codigo-sintetico'});
    },
  },
];

/** @type {Array<{nome: string, relinkTutor: () => Promise<ResultadoRelink>, esperado: ResultadoRelink, rejeita?: boolean}>} */
const RESULTADOS_RELINK_LOGIN = [
  {nome: 'busy=true sem religar', relinkTutor: relinkTutorOcupado, esperado: {relinked: false, busy: true}},
  {nome: 'relinked=true', relinkTutor: relinkTutorLigado, esperado: {relinked: true}},
  {nome: 'relinked=false', relinkTutor: relinkTutorSemReligar, esperado: {relinked: false}},
  {nome: 'rejeição', relinkTutor: relinkTutorRejeitado, esperado: {relinked: false}, rejeita: true},
];

for (const fluxo of FLUXOS_COMPLETOS_LOGIN) {
  for (const resultadoRelink of RESULTADOS_RELINK_LOGIN) {
    test(`relink de login do provedor: ${fluxo.nome} preserva ${resultadoRelink.nome} no retorno plano`, async () => {
      const cena = montarLoginProvedores({relinkTutor: resultadoRelink.relinkTutor});
      const resultado = await fluxo.concluir(cena);
      assert.equal(cena.relinkChamadas(), 1);
      assert.equal(resultado.relinked, resultadoRelink.esperado.relinked);
      assert.equal(resultado.busy, resultadoRelink.esperado.busy);
      assert.equal('busy' in resultado, resultadoRelink.esperado.busy === true);
      if (resultadoRelink.rejeita) {
        assert.ok(cena.logs.some((linha) => linha.msg === 'religação depois do login falhou: ponte ocupada'));
      }
    });
  }
}

/** @param {number} ms */
const tick = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {() => unknown} condicao @param {string} mensagem */
async function esperarAte(condicao, mensagem) {
  for (let tentativa = 0; tentativa < 30; tentativa += 1) {
    if (condicao()) return;
    await tick();
  }
  assert.fail(mensagem);
}

/** @param {HTMLElement} raiz @param {HTMLElement} alvo */
function clicarNoPainel(raiz, alvo) {
  raiz.dispatchEvent({type: 'click', target: alvo, preventDefault() {}});
}

test('renderer real opencode-providers.mjs: busy=true do host não chama connect e mostra connectedButBusy', async () => {
  registrarGanchoNodeModules();
  const doc = instalarDomRenderer();
  const cena = montarLoginProvedores({relinkTutor: relinkTutorOcupado});
  let conexoes = 0;
  instalarDeskFake({
    ...cena.metodos,
    connect: async () => {
      conexoes += 1;
      return {engine: 'opencode', models: [], session: '/sessao.jsonl', sessions: [], messages: [], cards: []};
    },
  });
  const {S} = await import('../casca-real/src/state.mjs');
  const {initOpenCodeProviders, refreshOpenCodeProviders} = await import('../casca-real/src/opencode-providers.mjs');
  initOpenCodeProviders();
  const raiz = /** @type {HTMLElement} */ (doc.querySelector('#cfg-opencode-providers'));
  S.connected = false;
  S.link = {state: 'offline', label: '', reason: ''};

  refreshOpenCodeProviders('settings', {force: true});
  await esperarAte(() => raiz.querySelector('[data-action="key"]'), 'painel de provedores não pintou a ação de chave');
  clicarNoPainel(raiz, raiz.querySelector('[data-action="key"]'));
  const campo = /** @type {HTMLInputElement} */ (raiz.querySelector('[data-role="key-input"]'));
  campo.value = CHAVE;
  clicarNoPainel(raiz, raiz.querySelector('[data-action="key-submit"]'));
  await esperarAte(() => raiz.querySelector('.op-login[data-phase="complete"]'), 'login por chave não terminou');

  const catalogo = JSON.parse(readFileSync(new URL('../casca-real/src/locales/pt-BR.json', import.meta.url), 'utf8'));
  assert.equal(cena.relinkChamadas(), 1);
  assert.equal(conexoes, 0, 'busy=true impede connect() indevido com turno em curso');
  assert.ok(raiz.textContent.includes(catalogo['opencodeProviders.connectedButBusy']));
});
