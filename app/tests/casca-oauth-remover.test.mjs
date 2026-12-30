// @ts-check
/* Regressão do fechamento OAuth na fronteira Rust: depois de complete/cancel/
   remove, um invoke direto de `casca_tutor_oauth_abrir` com o attemptID não pode
   reabrir a URL. O fake reproduz o mapa do `tutor.rs` para testar o contrato IPC. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {criarMetodosProvedores} from '../casca-real/provedores-shim.mjs';

const TENTATIVA_OAUTH = {
  data: {attemptID: 'con_1', url: 'https://exemplo.test/auth?code=segredo-sintetico', instructions: 'Entre no navegador', mode: 'auto', time: {created: 1000, expires: 601000}},
};

/** @typedef {{status: number, payload: Record<string, unknown> | null}} RespostaTutor */
/** @typedef {(metodo: string, rota: string) => Promise<RespostaTutor | undefined>} ResponderDepois */
/** @typedef {(metodo: string, rota: string, corpo?: unknown) => Promise<RespostaTutor>} TutorHttpFake */

/**
 * Invoke nomeado da fronteira OAuth: abrir exige o attemptID no mapa e remover o apaga.
 * @param {Array<[string, Record<string, unknown>]>} chamadas
 * @param {Map<string, string>} tentativasRust
 */
function fakeInvokeOAuth(chamadas, tentativasRust) {
  return async (/** @type {string} */ comando, /** @type {Record<string, unknown>} */ args = {}) => {
    chamadas.push([comando, args]);
    const attemptId = typeof args.attemptId === 'string' ? args.attemptId : '';
    if (comando === 'casca_tutor_oauth_abrir') {
      if (!tentativasRust.has(attemptId)) throw new Error('Nenhuma URL OAuth ativa para esta tentativa.');
      return undefined;
    }
    if (comando === 'casca_tutor_oauth_remover') tentativasRust.delete(attemptId);
    return undefined;
  };
}

/**
 * HTTP nomeado do tutor: entrega a tentativa inicial e delega os eventos seguintes.
 * @param {ResponderDepois} responderDepois
 * @returns {TutorHttpFake}
 */
function fakeTutorHttpOAuth(responderDepois) {
  return async (metodo, rota) => {
    if (metodo === 'POST' && rota === '/api/integration/openai/connect/oauth') return {status: 200, payload: TENTATIVA_OAUTH};
    const resposta = await responderDepois(metodo, rota);
    return resposta ?? {status: 200, payload: {data: []}};
  };
}

/**
 * Extrai a tentativa válida que o Rust registraria, sem aceitar payload solto.
 * @param {RespostaTutor} resposta
 * @returns {{attemptID: string, url: string} | null}
 */
function tentativaValidaDaResposta(resposta) {
  const dados = resposta.payload?.data;
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) return null;
  const registro = /** @type {Record<string, unknown>} */ (dados);
  if (typeof registro.attemptID !== 'string' || typeof registro.url !== 'string') return null;
  return {attemptID: registro.attemptID, url: registro.url};
}

/**
 * Registro nomeado que a fronteira Rust faria ao receber a tentativa inicial válida.
 * @param {Array<[string, Record<string, unknown>]>} chamadas
 * @param {Map<string, string>} tentativasRust
 * @param {TutorHttpFake} tutorHttp
 */
function fakeTutorOAuthIniciar(chamadas, tentativasRust, tutorHttp) {
  return async (/** @type {string} */ integrationId, /** @type {string} */ methodId) => {
    chamadas.push(['casca_tutor_oauth_iniciar', {integrationId, methodId}]);
    const resposta = await tutorHttp('POST', `/api/integration/${integrationId}/connect/oauth`, {methodID: methodId});
    const tentativa = resposta.status >= 200 && resposta.status < 300 ? tentativaValidaDaResposta(resposta) : null;
    if (tentativa) tentativasRust.set(tentativa.attemptID, tentativa.url);
    return resposta;
  };
}

/**
 * Monta o host de provedores com IO externo nomeado e o tutor ligado.
 * @param {ResponderDepois} responderDepois
 */
function montarProvedoresOAuth(responderDepois) {
  /** @type {Array<[string, Record<string, unknown>]>} */
  const chamadas = [];
  /** @type {Map<string, string>} */
  const tentativasRust = new Map();
  let estado = {opencodeModel: ''};
  const invoke = fakeInvokeOAuth(chamadas, tentativasRust);
  const tutorHttp = fakeTutorHttpOAuth(responderDepois);
  const deps = {
    invoke,
    registrarReal: () => {},
    registrarChamada: () => {},
    registrarLogFiel: () => {},
    tutorLigado: () => true,
    tutorHttp,
    tutorOAuthIniciar: fakeTutorOAuthIniciar(chamadas, tentativasRust, tutorHttp),
    tutorBinario: () => 'opencode-fake',
    lerEstado: () => estado,
    aplicarEstado: async (/** @type {Record<string, unknown>} */ patch) => { estado = {...estado, ...patch}; },
    relinkTutor: async () => ({relinked: true}),
    confirmar: async () => true,
    binarioConfigurado: () => '',
    idioma: () => 'pt-BR',
  };
  return {metodos: criarMetodosProvedores(deps), chamadas, invokeDireto: invoke};
}

/** @typedef {ReturnType<typeof montarProvedoresOAuth>} CenaOAuth */

/** Começa o login e prova que o invoke direto ainda abre antes do evento testado. @param {CenaOAuth} cena */
async function iniciarTentativaOAuthAtiva(cena) {
  const inicio = await cena.metodos.opencodeProviderLoginStart({integrationID: 'openai', methodID: 'device'});
  assert.equal(inicio.ok, true);
  await cena.invokeDireto('casca_tutor_oauth_abrir', {attemptId: 'con_1'});
}

/** Exige a remoção na fronteira e a recusa de um invoke direto posterior. @param {CenaOAuth} cena */
async function assertTentativaOAuthFechadaNoRust(cena) {
  assert.ok(cena.chamadas.some(([comando, args]) => comando === 'casca_tutor_oauth_remover' && args.attemptId === 'con_1'));
  await assert.rejects(
    cena.invokeDireto('casca_tutor_oauth_abrir', {attemptId: 'con_1'}),
    /Nenhuma URL OAuth ativa/,
  );
}

/**
 * Prova um fechamento OAuth completo: ativo antes, evento fiel, recusa depois.
 * @param {ResponderDepois} responderDepois
 * @param {(cena: CenaOAuth) => Promise<void>} agir
 */
async function provarFechoOAuth(responderDepois, agir) {
  const cena = montarProvedoresOAuth(responderDepois);
  await iniciarTentativaOAuthAtiva(cena);
  await agir(cena);
  await assertTentativaOAuthFechadaNoRust(cena);
}

test('regressão OAuth: complete no status fecha a tentativa no Rust para invoke direto', async () => {
  await provarFechoOAuth(
    async (metodo, rota) => metodo === 'GET' && rota === '/api/integration/openai/connect/oauth/con_1' ? {status: 200, payload: {data: {status: 'complete'}}} : undefined,
    async (cena) => assert.equal((await cena.metodos.opencodeProviderLoginStatus({attemptID: 'con_1'})).status, 'complete'),
  );
});

test('regressão OAuth: código concluído fecha a tentativa no Rust para invoke direto', async () => {
  await provarFechoOAuth(
    async (metodo, rota) => metodo === 'POST' && rota === '/api/integration/openai/connect/oauth/con_1/complete' ? {status: 200, payload: {}} : undefined,
    async (cena) => assert.equal((await cena.metodos.opencodeProviderLoginComplete({attemptID: 'con_1', code: 'codigo-sintetico'})).ok, true),
  );
});

test('regressão OAuth: cancelamento fecha a tentativa no Rust para invoke direto', async () => {
  await provarFechoOAuth(
    async (metodo) => metodo === 'DELETE' ? {status: 200, payload: null} : undefined,
    async (cena) => assert.equal((await cena.metodos.opencodeProviderLoginCancel({attemptID: 'con_1'})).ok, true),
  );
});

test('regressão OAuth: remoção 404 fecha a tentativa no Rust para invoke direto', async () => {
  await provarFechoOAuth(
    async (metodo, rota) => metodo === 'GET' && rota === '/api/integration/openai/connect/oauth/con_1' ? {status: 404, payload: null} : undefined,
    async (cena) => assert.equal((await cena.metodos.opencodeProviderLoginStatus({attemptID: 'con_1'})).status, 'expired'),
  );
});

test('regressão OAuth: expiração local fecha a tentativa no Rust para invoke direto', async () => {
  await provarFechoOAuth(
    async () => undefined,
    async (cena) => {
      const agora = Date.now;
      Date.now = () => agora() + 16 * 60 * 1000;
      try {
        assert.equal((await cena.metodos.opencodeProviderLoginStatus({attemptID: 'con_1'})).status, 'expired');
      } finally {
        Date.now = agora;
      }
    },
  );
});
