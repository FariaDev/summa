// @ts-check
/* Ordem da invalidação da vaga de connect (fiel `tutor-bridge-host.cjs:106,137`
   chamado depois das guardas em `session-library-host.cjs:73,79,87,99,112,116`
   e nas demais navegações), `connectCancel` (`tutor-session-ipc.cjs:102-109`),
   abertura de conversa Livre e prazos por rota (`opencode-http.cjs:19,82-91`,
   `opencode-cancel.cjs:12,49`, `opencode-controls.cjs:56,86`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMessage} from '../casca-real/src/i18n.mjs';

const DIR = '/tmp/casca-navegacao-extra';
const CURSO = 'curso-nav-extra';
const ID_LIVRE = 'mesa-free';
const T = (s) => 1700000000000 + s * 1000;
const U_A = 'a1000000-0000-4000-8000-000000000001';
const U_B = 'b1000000-0000-4000-8000-000000000002';
const U_F1 = 'f1000000-0000-4000-8000-000000000001';
const U_F2 = 'f1000000-0000-4000-8000-000000000002';
const NOME_A = `opencode-${U_A}.json`;
const NOME_B = `opencode-${U_B}.json`;
const NOME_F1 = `opencode-${U_F1}.json`;
const NOME_F2 = `opencode-${U_F2}.json`;
const CAMINHO_A = `${DIR}/conversations/${NOME_A}`;
const CAMINHO_B = `${DIR}/conversations/${NOME_B}`;
const CAMINHO_F1 = `${DIR}/conversations/${NOME_F1}`;
const CAMINHO_F2 = `${DIR}/conversations/${NOME_F2}`;
const CAMINHO_F_INVALIDO = `${DIR}/conversations/opencode-${'f3000000-0000-4000-8000-000000000003'}.json`;
const U_LEGADO_LIVRE = 'c4000000-0000-4000-8000-000000000004';
const NOME_LEGADO_LIVRE = `claude-${U_LEGADO_LIVRE}.json`;
const TOKEN_LEGADO_LIVRE = `legado:conversations/${NOME_LEGADO_LIVRE}`;
const SES_A = 'ses_nav_A';
const SES_B = 'ses_nav_B';
const SES_F1 = 'ses_nav_F1';
const SES_F2 = 'ses_nav_F2';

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

/** @param {string} id @param {string} ses @param {string} texto */
function descritorConversa(id, ses, texto) {
  return {
    schemaVersion: 1, engine: 'opencode', id, nativeSessionId: ses, nativeEstablished: true,
    courseId: id.startsWith('f1') ? ID_LIVRE : CURSO, started: T(1), preview: texto,
    messages: [{role: 'user', content: [{type: 'text', text: texto}]}],
  };
}

/** @param {Array<Record<string, any>>} mensagens @returns {string[]} */
function textosDe(mensagens) {
  return (Array.isArray(mensagens) ? mensagens : []).map((m) => (Array.isArray(m?.content) ? m.content : [])
    .filter((/** @type {any} */ p) => p?.type === 'text').map((/** @type {any} */ p) => String(p.text || '')).join(' '));
}

/** @returns {Record<string, any>} */
function estadoNormal() {
  return {
    courseId: CURSO, activeCourseId: CURSO, session: CAMINHO_A,
    courseStates: {[CURSO]: {session: CAMINHO_A, sessions: [
      {path: CAMINHO_A, started: T(1), preview: 'fala da A'},
      {path: CAMINHO_B, started: T(2), preview: 'fala da B'},
    ]}},
  };
}

/** @returns {Record<string, any>} */
function estadoLivre() {
  const sessao = (/** @type {string} */ nativePath) => ({
    nativePath, engine: 'opencode', draft: '', pdfs: [], pdfRotations: {},
    study: {title: '', xopp: ''}, referenceVisible: true, chatWidth: 390,
    calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
  });
  const registro = (/** @type {string} */ id, /** @type {string} */ nativePath, /** @type {string} */ title) => ({
    version: 2, id, title, draft: '', nativePath, materials: [], promotion: null, rev: 0,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  });
  return {
    courseId: ID_LIVRE, activeCourseId: ID_LIVRE, session: CAMINHO_F1,
    draft: '', study: {title: '', xopp: ''}, pdfs: [], pdfRotations: {},
    referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
    free: {
      activeId: 'f1',
      sessions: {f1: sessao(CAMINHO_F1), f2: sessao(CAMINHO_F2)},
      workspaces: {f1: registro('f1', CAMINHO_F1, 'Livre 1'), f2: registro('f2', CAMINHO_F2, 'Livre 2')},
    },
    quadro: {'free:f1': {tabs: [], open: ''}, 'free:f2': {tabs: [], open: ''}},
  };
}

/**
 * @param {{sufixo: string, estadoInicial: Record<string, any>, conversas: Record<string, string>,
 *   legado?: Record<string, string>,
 *   hookHttp?: (chamada: {metodo: string, rota: string, corpo: any}) => Promise<void> | void}} opcoes
 */
async function subirCasca({sufixo, estadoInicial, conversas, legado = {}, hookHttp = null}) {
  const conversasVirtual = new Map(Object.entries(conversas));
  const legadoVirtual = new Map(Object.entries(legado));
  const estudo = new Map();
  let estadoJson = JSON.stringify(estadoInicial);
  /** @type {Map<string, {id: string, messages: Array<Record<string, any>>}>} */
  const sessoesServidor = new Map();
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
      return {status: 200, payload: {data: [{id: 'modelo-nav', providerID: 'opencode', name: 'Modelo Nav',
        capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 100000}}]}};
    }
    if (metodo === 'GET' && rota === '/api/model/default') {
      return {status: 200, payload: {data: {id: 'modelo-nav', providerID: 'opencode'}}};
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
      if (metodo === 'POST' && cauda === '/prompt') return {status: 200, payload: {data: {id: 'msg_nav', type: 'user'}}};
      if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
      if (metodo === 'POST' && cauda === '/interrupt') return {status: 200, payload: {data: {interrupted: false}}};
      if (metodo === 'DELETE' && cauda === '') return {status: 204, payload: null};
      return {status: 200, payload: {data: {}}};
    }
    return {status: 404, payload: null};
  }

  for (const ses of [SES_A, SES_B, SES_F1, SES_F2]) sessoesServidor.set(ses, {id: ses, messages: []});
  globalThis.window = globalThis;
  Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
  globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
  globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_config') {
        return {dir: DIR, estadoJson, pdf: null, medir: false, tutorFake: true, tutorReal: false,
          tutorBinario: '/fake/opencode', tutorVersaoAntiga: '', capturarDisponivel: true, platform: 'darwin', livre: estadoInicial.courseId === ID_LIVRE};
      }
      if (comando === 'casca_gravar_estado') { estadoJson = String(args?.estadoJson || '{}'); return undefined; }
      if (comando === 'casca_conversa_ler') return conversasVirtual.get(String(args?.nome || '')) ?? null;
      if (comando === 'casca_conversa_gravar') {
        conversasVirtual.set(String(args?.nome || ''), String(args?.texto || ''));
        return `${DIR}/conversations/${String(args?.nome || '')}`;
      }
      if (comando === 'casca_conversa_turno_ler') return null;
      if (comando === 'casca_conversa_turno_remover') return false;
      if (comando === 'casca_estudo_ler') return estudo.get(args?.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudo.set(args?.nome, String(args?.texto || '')); return undefined; }
      if (comando === 'casca_config_ler') {
        return {existe: true, vault_existe: false, config: {
          vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
          courses: [{id: CURSO, name: 'Curso Nav', path: '/tmp/curso-nav'}],
          hiddenCourses: [], desk: {panels: {}},
        }};
      }
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
      if (comando === 'casca_tutor_pasta_conversa') return `${DIR}/runtime/opencode-workspaces/${String(args?.id || '')}`;
      if (comando === 'casca_tutor_pasta_tinta') return `${DIR}/runtime/opencode-workspaces/notebook-ink`;
      if (comando === 'casca_listar_pdfs' || comando === 'casca_curso_pdfs_listar' || comando === 'casca_livros_listar') return [];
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
      if (comando === 'casca_legado_listar') {
        const pasta = String(args?.pasta || '');
        return [...legadoVirtual.keys()].filter((rel) => rel.startsWith(`${pasta}/`)).sort();
      }
      if (comando === 'casca_legado_ler') return legadoVirtual.get(String(args?.relativo || '')) ?? null;
      if (comando === 'casca_legado_ler_base64') {
        const texto = legadoVirtual.get(String(args?.relativo || ''));
        return texto === undefined ? null : Buffer.from(texto, 'utf8').toString('base64');
      }
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?nav-extra-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  return {desk, chamadasHttp};
}

const CONVERSAS_NORMAIS = {
  [NOME_A]: JSON.stringify(descritorConversa(U_A, SES_A, 'fala da A')),
  [NOME_B]: JSON.stringify(descritorConversa(U_B, SES_B, 'fala da B')),
};
const CONVERSAS_LIVRES = {
  [NOME_F1]: JSON.stringify(descritorConversa(U_F1, SES_F1, 'fala livre 1')),
  [NOME_F2]: JSON.stringify(descritorConversa(U_F2, SES_F2, 'fala livre 2')),
};

test('conversa inexistente em openSession/newSession/switchCourse não cancela o connect em voo', async () => {
  const chegou = diferida();
  const liberar = diferida();
  let bloqueou = false;
  const casca = await subirCasca({
    sufixo: 'ordem',
    estadoInicial: estadoNormal(),
    conversas: CONVERSAS_NORMAIS,
    hookHttp: async (chamada) => {
      if (!bloqueou && chamada.metodo === 'GET' && chamada.rota === '/api/model') {
        bloqueou = true;
        chegou.resolver();
        await liberar.promessa;
      }
    },
  });
  const voo = casca.desk.connect();
  await comPrazo(chegou.promessa, 2000, 'connect em voo');
  await assert.rejects(() => casca.desk.openSession(`${DIR}/conversations/opencode-${'d1000000-0000-4000-8000-000000000001'}.json`), /err\.session\.notFound/);
  await assert.rejects(() => casca.desk.newSession({engine: 'claude'}), /new-session: recebido engine/);
  await assert.rejects(() => casca.desk.switchCourse('materia-inexistente'), /err\.course\.notFound/);
  await new Promise((r) => setImmediate(r));
  let estadoVoo = 'pendente';
  voo.then(() => { estadoVoo = 'resolvido'; }, () => { estadoVoo = 'rejeitado'; });
  await new Promise((r) => setImmediate(r));
  assert.equal(estadoVoo, 'pendente', 'as recusas não podem cancelar o connect em voo');
  liberar.resolver();
  const carga = await comPrazo(voo, 2000, 'fim do connect original');
  assert.equal(carga.session, CAMINHO_A);
  assert.deepEqual(textosDe(carga.messages), ['fala da A']);
});

test('connectCancel cancela o voo em curso (true) e devolve false quando não há voo', async () => {
  const chegou = diferida();
  const liberar = diferida();
  let bloqueou = false;
  const casca = await subirCasca({
    sufixo: 'cancelar',
    estadoInicial: estadoNormal(),
    conversas: CONVERSAS_NORMAIS,
    hookHttp: async (chamada) => {
      if (!bloqueou && chamada.metodo === 'GET' && chamada.rota === '/api/model') {
        bloqueou = true;
        chegou.resolver();
        await liberar.promessa;
      }
    },
  });
  assert.equal(await casca.desk.connectCancel(), false, 'sem tentativa em voo devolve false como a fiel');
  const voo = casca.desk.connect();
  await comPrazo(chegou.promessa, 2000, 'connect em voo');
  assert.equal(await casca.desk.connectCancel(), true, 'cancelar tentativa em voo devolve true');
  liberar.resolver();
  await assert.rejects(comPrazo(voo, 2000, 'voo cancelado'), (/** @type {any} */ erro) => {
    assert.deepEqual(parseMessage(String(erro?.message || '')), {key: 'tutor.error.cancelled', args: {}});
    return true;
  });
  assert.equal(await casca.desk.connectCancel(), false, 'o voo cancelado não fica pendurado');
  const nova = await comPrazo(casca.desk.connect(), 2000, 'connect novo depois do cancelamento');
  assert.equal(nova.session, CAMINHO_A);
});

test('alvo Livre inválido não cancela o connect em voo', async () => {
  const chegou = diferida();
  const liberar = diferida();
  let bloqueou = false;
  const casca = await subirCasca({
    sufixo: 'livre-invalido',
    estadoInicial: estadoLivre(),
    conversas: CONVERSAS_LIVRES,
    hookHttp: async (chamada) => {
      if (!bloqueou && chamada.metodo === 'GET' && chamada.rota.startsWith(`/api/session/${SES_F1}/message`)) {
        bloqueou = true;
        chegou.resolver();
        await liberar.promessa;
      }
    },
  });
  const voo = casca.desk.connect();
  await comPrazo(chegou.promessa, 2000, 'connect da conversa Livre em voo');
  await assert.rejects(() => casca.desk.openSession(CAMINHO_F_INVALIDO), /err\.session\.notFound/);
  liberar.resolver();
  const carga = await comPrazo(voo, 2000, 'connect original depois do alvo Livre inválido');
  assert.equal(carga.session, CAMINHO_F1);
  assert.deepEqual(textosDe(carga.messages), ['fala livre 1']);
});

test('abertura de conversa Livre válida zera a vaga do connect em voo', async () => {
  const chegou = diferida();
  const liberar = diferida();
  let bloqueou = false;
  const casca = await subirCasca({
    sufixo: 'livre-valido',
    estadoInicial: estadoLivre(),
    conversas: CONVERSAS_LIVRES,
    hookHttp: async (chamada) => {
      if (!bloqueou && chamada.metodo === 'GET' && chamada.rota.startsWith(`/api/session/${SES_F1}/message`)) {
        bloqueou = true;
        chegou.resolver();
        await liberar.promessa;
      }
    },
  });
  const voo = casca.desk.connect();
  await comPrazo(chegou.promessa, 2000, 'connect da conversa Livre em voo');
  const aberta = await comPrazo(casca.desk.openSession(CAMINHO_F2), 3000, 'abertura da conversa Livre');
  assert.equal(aberta.session, CAMINHO_F2);
  liberar.resolver();
  await assert.rejects(comPrazo(voo, 2000, 'voo antigo cancelado pela abertura Livre'), (/** @type {any} */ erro) => {
    assert.deepEqual(parseMessage(String(erro?.message || '')), {key: 'tutor.error.cancelled', args: {}});
    return true;
  });
});

test('rotas com prazo próprio da fiel: /api/model 15 s e interrupt 500 ms', async () => {
  const casca = await subirCasca({sufixo: 'prazos', estadoInicial: estadoNormal(), conversas: CONVERSAS_NORMAIS});
  await comPrazo(casca.desk.connect(), 3000, 'connect inicial');
  const modelos = casca.chamadasHttp.filter((c) => c.metodo === 'GET' && c.rota === '/api/model');
  assert.ok(modelos.length >= 1);
  assert.ok(modelos.every((c) => c.timeoutMs === 15000),
    `GET /api/model com 15 s: ${JSON.stringify(modelos.map((c) => c.timeoutMs))}`);
  /* Sem turno aberto o Parar não fala com o servidor (`adapter.turn`, opencode-cancel.cjs). */
  assert.equal((await comPrazo(casca.desk.prompt({text: 'pergunta a parar'}), 4000, 'prompt')).streaming, true);
  await comPrazo(casca.desk.abort(), 2000, 'abort');
  const interrupcoes = casca.chamadasHttp.filter((c) => c.metodo === 'POST' && c.rota.endsWith('/interrupt'));
  assert.ok(interrupcoes.length >= 1, 'abort manda interrupt na sessão');
  assert.ok(interrupcoes.every((c) => c.timeoutMs === 500),
    `POST /interrupt com 500 ms: ${JSON.stringify(interrupcoes.map((c) => c.timeoutMs))}`);
});

const LEGADO_LIVRE = JSON.stringify({
  schemaVersion: 1, engine: 'claude', id: U_LEGADO_LIVRE, nativeSessionId: U_LEGADO_LIVRE,
  nativeEstablished: true, courseId: ID_LIVRE, started: T(5), preview: 'Pergunta livre antiga',
  messages: [{role: 'user', content: [{type: 'text', text: 'Dúvida solta'}]}],
});
const LEGADO_LIVRE_VIRTUAL = {[`conversations/${NOME_LEGADO_LIVRE}`]: LEGADO_LIVRE};

test('reabrir a conversa Livre ativa depois da legada somente leitura limpa o escopo legado', async () => {
  const casca = await subirCasca({
    sufixo: 'livre-legado-ativo',
    estadoInicial: estadoLivre(),
    conversas: CONVERSAS_LIVRES,
    legado: LEGADO_LIVRE_VIRTUAL,
  });
  const legada = await comPrazo(casca.desk.openSession(TOKEN_LEGADO_LIVRE), 3000, 'abertura da legada somente leitura');
  assert.equal(legada.session, TOKEN_LEGADO_LIVRE);
  assert.deepEqual(textosDe(legada.messages), ['Dúvida solta']);
  const reaberta = await comPrazo(casca.desk.openSession(CAMINHO_F1), 3000, 'reabertura da conversa Livre ativa');
  assert.equal(reaberta.session, CAMINHO_F1);
  const carga = await comPrazo(casca.desk.connect(), 3000, 'connect depois de reabrir a Livre');
  assert.equal(carga.session, CAMINHO_F1);
  assert.deepEqual(textosDe(carga.messages), ['fala livre 1']);
  const envio = await comPrazo(casca.desk.prompt({text: 'pergunta depois de voltar para a Livre'}), 4000, 'prompt na conversa Livre');
  assert.equal(envio.streaming, true);
  assert.equal(envio.error, undefined);
});

test('alvo inexistente com legada somente leitura aberta falha e mantém a legada', async () => {
  const casca = await subirCasca({
    sufixo: 'livre-legado-invalido',
    estadoInicial: estadoLivre(),
    conversas: CONVERSAS_LIVRES,
    legado: LEGADO_LIVRE_VIRTUAL,
  });
  await comPrazo(casca.desk.openSession(TOKEN_LEGADO_LIVRE), 3000, 'abertura da legada somente leitura');
  await assert.rejects(
    () => comPrazo(casca.desk.openSession(CAMINHO_F_INVALIDO), 3000, 'alvo inexistente'),
    /err\.session\.notFound/,
  );
  const carga = await comPrazo(casca.desk.connect(), 3000, 'connect mantém a legada');
  assert.equal(carga.session, TOKEN_LEGADO_LIVRE);
  assert.deepEqual(textosDe(carga.messages), ['Dúvida solta']);
  await assert.rejects(
    () => comPrazo(casca.desk.prompt({text: 'não deve enviar na legada'}), 3000, 'prompt recusado na legada'),
    /legacyReadOnly/,
  );
});
