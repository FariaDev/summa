// @ts-check
/* Vaga global de connect (fiel `tutor-bridge-host.cjs:27,43-56,106,137`): dois
   connects sem troca no meio dividem a mesma carga; a navegação zera a vaga e
   avança a geração, então A -> B -> A com a primeira A ainda em voo não faz a
   segunda A receber a promessa velha, e a carga velha não limpa a vaga nova
   nem mexe na sessão/escopo da conversa nova. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMessage} from '../casca-real/src/i18n.mjs';

const DIR = '/tmp/casca-connect-vaga-global';
const CURSO = 'curso-vaga-global';
const T = (s) => 1700000000000 + s * 1000;
const U_A = 'a0000000-0000-4000-8000-000000000001';
const U_B = 'b0000000-0000-4000-8000-000000000002';
const NOME_A = `opencode-${U_A}.json`;
const NOME_B = `opencode-${U_B}.json`;
const CAMINHO_A = `${DIR}/conversations/${NOME_A}`;
const CAMINHO_B = `${DIR}/conversations/${NOME_B}`;
const SES_A = 'ses_vaga_A';
const SES_B = 'ses_vaga_B';

/** @returns {{promessa: Promise<void>, resolver: () => void}} */
function diferida() {
  /** @type {() => void} */
  let resolver = () => {};
  const promessa = new Promise((/** @type {(v?: any) => void} */ r) => { resolver = () => r(undefined); });
  return {promessa, resolver};
}

/** @param {number} ms @param {string} rotulo @returns {Promise<any>} */
async function comPrazo(promessa, ms, rotulo) {
  let timer;
  const limite = new Promise((_, rejeitar) => {
    timer = setTimeout(() => rejeitar(Error(`tempo esgotado em ${rotulo}`)), ms);
  });
  try { return await Promise.race([promessa, limite]); } finally { clearTimeout(timer); }
}

/** @param {string} id @param {string} texto */
function descritorConversa(id, texto) {
  const ses = id === U_A ? SES_A : SES_B;
  return {
    schemaVersion: 1, engine: 'opencode', id, nativeSessionId: ses, nativeEstablished: true,
    courseId: CURSO, started: id === U_A ? T(1) : T(2), preview: texto,
    messages: [{role: 'user', content: [{type: 'text', text: texto}]}],
  };
}

/** @param {Array<Record<string, any>>} mensagens @returns {string[]} */
function textosDe(mensagens) {
  return (Array.isArray(mensagens) ? mensagens : []).map((m) => (Array.isArray(m?.content) ? m.content : [])
    .filter((/** @type {any} */ p) => p?.type === 'text').map((/** @type {any} */ p) => String(p.text || '')).join(' '));
}

/**
 * @param {{sufixo: string, hookHttp?: (chamada: {metodo: string, rota: string, corpo: any}) => Promise<void> | void}} opcoes
 */
async function subirCasca({sufixo, hookHttp = null}) {
  const conversas = new Map([
    [NOME_A, JSON.stringify(descritorConversa(U_A, 'fala da A'))],
    [NOME_B, JSON.stringify(descritorConversa(U_B, 'fala da B'))],
  ]);
  const estadoInicial = {
    courseId: CURSO, activeCourseId: CURSO, session: CAMINHO_A,
    courseStates: {[CURSO]: {session: CAMINHO_A, sessions: [
      {path: CAMINHO_A, started: T(1), preview: 'fala da A'},
      {path: CAMINHO_B, started: T(2), preview: 'fala da B'},
    ]}},
  };
  let estadoJson = JSON.stringify(estadoInicial);
  /** @type {Array<Record<string, any>>} */
  const estadosGravados = [];
  const estudo = new Map();
  /** @type {Map<string, {id: string, messages: Array<Record<string, any>>}>} */
  const sessoesServidor = new Map([
    [SES_A, {id: SES_A, messages: []}],
    [SES_B, {id: SES_B, messages: []}],
  ]);
  /** @type {Array<{metodo: string, rota: string, corpo: any, timeoutMs?: number}>} */
  const chamadasHttp = [];

  /**
   * @param {string} metodo @param {string} rota @param {any} corpo
   * @returns {Promise<{status: number, payload: any}>}
   */
  async function responderHttp(metodo, rota, corpo) {
    if (metodo === 'POST' && rota === '/api/session') {
      const id = typeof corpo?.id === 'string' && corpo.id ? corpo.id : `ses_nova_${sessoesServidor.size + 1}`;
      if (!sessoesServidor.has(id)) sessoesServidor.set(id, {id, messages: []});
      return {status: 200, payload: {data: {id}}};
    }
    if (metodo === 'GET' && rota === '/api/model') {
      return {status: 200, payload: {data: [{id: 'modelo-vaga', providerID: 'opencode', name: 'Modelo Vaga',
        capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 100000}}]}};
    }
    if (metodo === 'GET' && rota === '/api/model/default') {
      return {status: 200, payload: {data: {id: 'modelo-vaga', providerID: 'opencode'}}};
    }
    if (metodo === 'GET' && (rota.startsWith('/api/integration') || rota.startsWith('/api/command'))) {
      return {status: 200, payload: {data: []}};
    }
    if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
    const casa = /^\/api\/session\/([^/]+)(\/.*)?$/.exec(rota.split('?')[0]);
    if (casa) {
      const id = decodeURIComponent(casa[1]);
      const cauda = casa[2] || '';
      const sessao = sessoesServidor.get(id);
      if (!sessao) return {status: 404, payload: {_tag: 'SessionNotFound'}};
      if (metodo === 'GET' && cauda === '') return {status: 200, payload: {data: {id}}};
      if (metodo === 'GET' && cauda === '/message') return {status: 200, payload: {data: sessao.messages}};
      if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
      return {status: 200, payload: {data: {}}};
    }
    return {status: 404, payload: null};
  }

  globalThis.window = globalThis;
  Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
  globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
  globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_config') {
        return {dir: DIR, estadoJson, pdf: null, medir: false, tutorFake: true, tutorReal: false,
          tutorBinario: '/fake/opencode', tutorVersaoAntiga: '', capturarDisponivel: true, platform: 'darwin'};
      }
      if (comando === 'casca_gravar_estado') {
        estadoJson = String(args?.estadoJson || '{}');
        try { estadosGravados.push(JSON.parse(estadoJson)); } catch { /* estado inválido do teste */ }
        return undefined;
      }
      if (comando === 'casca_conversa_ler') return conversas.get(String(args?.nome || '')) ?? null;
      if (comando === 'casca_conversa_gravar') {
        conversas.set(String(args?.nome || ''), String(args?.texto || ''));
        return `${DIR}/conversations/${String(args?.nome || '')}`;
      }
      if (comando === 'casca_conversa_turno_ler') return null;
      if (comando === 'casca_conversa_turno_remover') return false;
      if (comando === 'casca_estudo_ler') return estudo.get(args?.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudo.set(args?.nome, String(args?.texto || '')); return undefined; }
      if (comando === 'casca_config_ler') {
        return {existe: true, vault_existe: false, config: {
          vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
          courses: [{id: CURSO, name: 'Curso Vaga', path: '/tmp/curso-vaga'}],
          hiddenCourses: [], desk: {panels: {}},
        }};
      }
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
      if (comando === 'casca_tutor_pasta_conversa') return `${DIR}/runtime/opencode-workspaces/${String(args?.id || '')}`;
      if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
      if (comando === 'casca_tutor_http') {
        const metodo = String(args?.metodo || '');
        const rota = String(args?.rota || '');
        let corpo = null;
        try { corpo = typeof args?.corpo === 'string' && args.corpo ? JSON.parse(args.corpo) : null; } catch { corpo = null; }
        const chamada = {metodo, rota, corpo, timeoutMs: typeof args?.timeoutMs === 'number' ? args.timeoutMs : undefined};
        chamadasHttp.push(chamada);
        if (hookHttp) await hookHttp(chamada);
        return responderHttp(metodo, rota, corpo);
      }
      if (comando === 'casca_legado_listar') return [];
      if (comando === 'casca_legado_ler') return null;
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?connect-vaga-global-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  return {desk, chamadasHttp, estadosGravados, estadoAtual: () => JSON.parse(estadoJson)};
}

test('dois connects juntos sem troca dividem uma carga só', async () => {
  const chegou = diferida();
  const liberar = diferida();
  let bloqueou = false;
  const casca = await subirCasca({
    sufixo: 'juntos',
    hookHttp: async (chamada) => {
      if (!bloqueou && chamada.metodo === 'GET' && chamada.rota === '/api/model') {
        bloqueou = true;
        chegou.resolver();
        await liberar.promessa;
      }
    },
  });
  const antes = casca.chamadasHttp.filter((c) => c.metodo === 'GET' && c.rota === '/api/model').length;
  const p1 = casca.desk.connect();
  await comPrazo(chegou.promessa, 2000, 'primeiro connect no GET /api/model');
  const p2 = casca.desk.connect();
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  const durante = casca.chamadasHttp.filter((c) => c.metodo === 'GET' && c.rota === '/api/model').length;
  assert.equal(durante - antes, 1, 'o segundo connect pendurado não abre outra carga');
  liberar.resolver();
  const [c1, c2] = await Promise.all([p1, p2]);
  const depois = casca.chamadasHttp.filter((c) => c.metodo === 'GET' && c.rota === '/api/model').length;
  assert.equal(depois - antes, 1, 'uma carga só para os dois connects');
  assert.equal(c1.session, CAMINHO_A);
  assert.equal(c2.session, CAMINHO_A);
  assert.deepEqual(textosDe(c1.messages), ['fala da A']);
  assert.deepEqual(textosDe(c2.messages), ['fala da A']);
});

test('A -> B -> A em voo: a segunda A não recebe a promessa velha e a carga velha é cancelada', async () => {
  const chegouVelha = diferida();
  const liberarVelha = diferida();
  let mensagensA = 0;
  const casca = await subirCasca({
    sufixo: 'aba',
    hookHttp: async (chamada) => {
      if (chamada.metodo !== 'GET' || !chamada.rota.startsWith(`/api/session/${SES_A}/message`) || chamada.rota.includes('limit=50')) return;
      mensagensA += 1;
      if (mensagensA === 1) {
        chegouVelha.resolver();
        await liberarVelha.promessa;
      }
    },
  });
  const velha = casca.desk.connect();
  await comPrazo(chegouVelha.promessa, 2000, 'connect A velho no GET /message');
  const cargaB = await comPrazo(casca.desk.openSession(CAMINHO_B), 3000, 'abertura B');
  assert.equal(cargaB.session, CAMINHO_B);
  assert.deepEqual(textosDe(cargaB.messages), ['fala da B']);
  const cargaA = await comPrazo(casca.desk.openSession(CAMINHO_A), 3000, 'abertura A');
  assert.equal(cargaA.session, CAMINHO_A);
  assert.deepEqual(textosDe(cargaA.messages), ['fala da A']);
  const nova = await comPrazo(casca.desk.connect(), 2000, 'connect A novo enquanto o velho está em voo');
  assert.equal(nova.session, CAMINHO_A);
  assert.deepEqual(textosDe(nova.messages), ['fala da A'], 'a segunda A recebe carga própria, não a promessa velha');
  assert.ok(mensagensA >= 3, `a A nova leu de novo (GET /message): ${mensagensA}`);
  liberarVelha.resolver();
  await assert.rejects(comPrazo(velha, 2000, 'fim da carga velha'), (/** @type {any} */ erro) => {
    assert.deepEqual(parseMessage(String(erro?.message || '')), {key: 'tutor.error.cancelled', args: {}});
    return true;
  });
});

test('carga velha terminando depois não limpa a vaga nova nem mexe na sessão/escopo novo', async () => {
  const chegouVelha = diferida();
  const liberarVelha = diferida();
  const chegouNova = diferida();
  const liberarNova = diferida();
  let mensagensA = 0;
  const casca = await subirCasca({
    sufixo: 'velha-depois',
    hookHttp: async (chamada) => {
      if (chamada.metodo !== 'GET' || !chamada.rota.startsWith(`/api/session/${SES_A}/message`) || chamada.rota.includes('limit=50')) return;
      mensagensA += 1;
      if (mensagensA === 1) {
        chegouVelha.resolver();
        await liberarVelha.promessa;
      } else if (mensagensA === 3) {
        chegouNova.resolver();
        await liberarNova.promessa;
      }
    },
  });
  const velha = casca.desk.connect();
  await comPrazo(chegouVelha.promessa, 2000, 'carga A velha bloqueada');
  await comPrazo(casca.desk.openSession(CAMINHO_B), 3000, 'troca para B');
  await comPrazo(casca.desk.openSession(CAMINHO_A), 3000, 'volta para A');
  const nova = casca.desk.connect();
  await comPrazo(chegouNova.promessa, 2000, 'carga A nova bloqueada');
  const outraNova = casca.desk.connect();
  await new Promise((r) => setImmediate(r));
  const leiturasComCargaNova = mensagensA;
  const gravacoesAntes = casca.estadosGravados.length;
  liberarVelha.resolver();
  await assert.rejects(comPrazo(velha, 2000, 'carga velha rejeita cancelada'), (/** @type {any} */ erro) => {
    assert.deepEqual(parseMessage(String(erro?.message || '')), {key: 'tutor.error.cancelled', args: {}});
    return true;
  });
  await new Promise((r) => setImmediate(r));
  assert.equal(mensagensA, leiturasComCargaNova, 'o connect pendente continua na vaga da carga nova');
  assert.equal(casca.estadosGravados.length, gravacoesAntes, 'a carga velha não grava estado da conversa nova');
  liberarNova.resolver();
  const [cargaNova, cargaOutraNova] = await Promise.all([nova, outraNova]);
  assert.equal(cargaNova.session, CAMINHO_A);
  assert.equal(cargaNova.messages[0].content[0].text, 'fala da A');
  assert.equal(cargaOutraNova.session, CAMINHO_A);
  assert.equal(casca.estadoAtual().session, CAMINHO_A, 'a sessão corrente continua sendo a conversa nova');
});
