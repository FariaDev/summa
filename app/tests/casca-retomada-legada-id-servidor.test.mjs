// @ts-check
/* Conversa legada opencode sem `ses_` no descritor: a adoção não inventa
   `ses_local_N`; o `POST /api/session` vai sem `id`, o servidor cunha o `ses_`
   e o descritor grava esse id uma vez, na fila da conversa certa (fiel 1.5.3:
   `native-identity.cjs:7-16`, `opencode-adapter.cjs:191-211`,
   `opencode-session-record.mts:16-58`, `conversations.cjs:246`). A prova sobe
   o shim real em Node com invoke fake e um OpenCode fake com estado (sessões
   por `ses_`, histórico por sessão); cada teste carrega uma instância nova. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMessage} from '../casca-real/src/i18n.mjs';

const DIR = '/tmp/casca-retomada-id-servidor';
const CURSO = 'curso-retomada-id';
const T = (s) => 1700000000000 + s * 1000;
const U_BASE = 'b0000000-0000-4000-8000-000000000001';
const NOME_BASE = `opencode-${U_BASE}.json`;
const CAMINHO_BASE = `${DIR}/conversations/${NOME_BASE}`;

const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free',
    capabilities: {input: ['text']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}],
    limit: {context: 200000}},
]};

/** @param {number} ms @param {string} rotulo @returns {Promise<any>} */
async function comPrazo(promessa, ms, rotulo) {
  let timer;
  const limite = new Promise((_, rejeitar) => {
    timer = setTimeout(() => rejeitar(Error(`tempo esgotado em ${rotulo}`)), ms);
  });
  try {
    return await Promise.race([promessa, limite]);
  } finally {
    clearTimeout(timer);
  }
}

/** @returns {{promessa: Promise<void>, resolver: () => void}} */
function diferida() {
  /** @type {() => void} */
  let resolver = () => {};
  const promessa = new Promise((/** @type {(v?: any) => void} */ r) => { resolver = () => r(undefined); });
  return {promessa, resolver};
}

/** @param {{id: string, preview: string, text?: string, textoTutor?: string, nativeSessionId?: string | null, nativeEstablished?: boolean, started?: number}} o */
function descritorLegado({id, preview, text = '', textoTutor = '', nativeSessionId = null, nativeEstablished = false, started = T(2)}) {
  /** @type {Array<Record<string, any>>} */
  const messages = [];
  if (text) messages.push({role: 'user', content: [{type: 'text', text}]});
  if (textoTutor) messages.push({role: 'assistant', content: [{type: 'text', text: textoTutor}]});
  return {
    schemaVersion: 1, engine: 'opencode', id, nativeSessionId,
    nativeEstablished, courseId: CURSO, started, preview, messages,
  };
}

/** @param {Array<Record<string, any>>} mensagens @returns {string[]} */
function textosDe(mensagens) {
  return (Array.isArray(mensagens) ? mensagens : []).map((m) => (Array.isArray(m?.content) ? m.content : [])
    .filter((/** @type {any} */ p) => p?.type === 'text')
    .map((/** @type {any} */ p) => String(p.text || '')).join(' '));
}

/**
 * Sobe o shim real com o tutor fake ligado e um OpenCode fake com estado.
 * @param {{sufixo: string, conversas?: Map<string, string>, legado?: Map<string, string>, estadoInicial?: Record<string, any>}} opcoes
 */
async function subirCasca({sufixo, conversas = new Map(), legado = new Map(), estadoInicial = null}) {
  const conversasVirtual = new Map(conversas);
  const legadoVirtual = new Map(legado);
  estadoInicial = estadoInicial || {
    courseId: CURSO, activeCourseId: CURSO, session: CAMINHO_BASE,
    courseStates: {[CURSO]: {session: CAMINHO_BASE, sessions: [
      {path: CAMINHO_BASE, started: T(1), preview: 'Base'},
    ]}},
  };
  let estadoJson = JSON.stringify(estadoInicial);
  const estudoVirtual = new Map();

  /** @type {Map<string, {id: string, messages: Array<Record<string, any>>}>} */
  const sessoesServidor = new Map();
  let contadorServidor = 0;
  /** @type {Array<{metodo: string, rota: string, corpo: any, pasta?: string, idDevolvido?: string, resposta?: any}>} */
  const chamadasTutor = [];
  /** @type {Array<{pasta: string, id: string}>} */
  const idsDevolvidos = [];
  /** @type {null | ((dados: {corpo: any, pasta: string, chamada: Record<string, any>}) => Promise<any> | any)} */
  let postHook = null;

  /**
   * @param {string} metodo @param {string} rota @param {any} corpo
   * @param {Record<string, any>} chamada
   * @returns {Promise<{status: number, payload: any}>}
   */
  async function tutorHttpFake(metodo, rota, corpo, chamada) {
    if (metodo === 'POST' && rota === '/api/session') {
      const pasta = String(corpo?.location?.directory || '');
      chamada.pasta = pasta;
      if (postHook) {
        const resposta = await postHook({corpo, pasta, chamada});
        if (resposta) return resposta;
      }
      const idPedido = typeof corpo?.id === 'string' && corpo.id ? corpo.id : '';
      const id = idPedido || `ses_servidor_${++contadorServidor}`;
      if (!sessoesServidor.has(id)) sessoesServidor.set(id, {id, messages: []});
      if (!idPedido) idsDevolvidos.push({pasta, id});
      chamada.idDevolvido = id;
      return {status: 200, payload: {data: {id}}};
    }
    if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: MODELOS_HTTP};
    if (metodo === 'GET' && rota === '/api/model/default') {
      return {status: 200, payload: {data: {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}}};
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
      if (metodo === 'POST' && cauda === '/prompt') {
        const idMensagem = String(corpo?.id || `msg_${Date.now()}`);
        sessao.messages.push({id: idMensagem, type: 'user', text: String(corpo?.text || ''), time: {created: Date.now()}});
        sessao.messages.push({id: `${idMensagem}-resp`, type: 'assistant', content: [{type: 'text', text: 'Resposta do tutor retomado.'}], time: {created: Date.now()}});
        return {status: 200, payload: {data: {type: 'user', id: idMensagem, sessionID: id}}};
      }
      if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
      if (metodo === 'PUT' && cauda.startsWith('/instructions/entries/')) return {status: 204, payload: null};
      return {status: 404, payload: null};
    }
    return {status: 404, payload: null};
  }

  /** @type {Record<string, (evento: any) => void>} */
  const escutasTauri = {};
  globalThis.window = globalThis;
  Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
  globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
  globalThis.__TAURI__ = {
    event: {
      listen: async (/** @type {string} */ canal, /** @type {(evento: any) => void} */ tratar) => {
        escutasTauri[canal] = tratar;
        return () => {};
      },
    },
  };
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_config') {
        return {dir: DIR, estadoJson, pdf: null, medir: false, tutorFake: true, tutorReal: false,
          tutorBinario: '/fake/opencode', tutorVersaoAntiga: '', capturarDisponivel: true, platform: 'darwin'};
      }
      if (comando === 'casca_gravar_estado') { estadoJson = String(args?.estadoJson || '{}'); return undefined; }
      if (comando === 'casca_conversa_ler') return conversasVirtual.get(String(args?.nome || '')) ?? null;
      if (comando === 'casca_conversa_gravar') {
        conversasVirtual.set(String(args?.nome || ''), String(args?.texto || ''));
        return `${DIR}/conversations/${String(args?.nome || '')}`;
      }
      if (comando === 'casca_conversa_turno_ler') return null;
      if (comando === 'casca_conversa_turno_remover') return false;
      if (comando === 'casca_estudo_ler') return estudoVirtual.get(args?.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudoVirtual.set(args?.nome, String(args?.texto || '')); return undefined; }
      if (comando === 'casca_config_ler') {
        return {existe: true, vault_existe: false, config: {
          vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
          courses: [{id: CURSO, name: 'Curso Retomada', path: '/tmp/curso-retomada-id'}],
          hiddenCourses: [], desk: {panels: {}},
        }};
      }
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
      if (comando === 'casca_tutor_pasta_conversa') return `${DIR}/runtime/opencode-workspaces/${String(args?.id || '')}`;
      if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
      if (comando === 'casca_tutor_http') {
        let corpo = null;
        try { corpo = typeof args?.corpo === 'string' && args.corpo ? JSON.parse(args.corpo) : null; } catch { corpo = null; }
        const chamada = {metodo: String(args?.metodo || ''), rota: String(args?.rota || ''), corpo};
        const resposta = await tutorHttpFake(chamada.metodo, chamada.rota, corpo, chamada);
        chamada.resposta = resposta;
        chamadasTutor.push(chamada);
        return resposta;
      }
      if (comando === 'casca_legado_listar') {
        return [...legadoVirtual.keys()].filter((rel) => rel.startsWith(`${args?.pasta}/`)).sort();
      }
      if (comando === 'casca_legado_ler') return legadoVirtual.get(String(args?.relativo || '')) ?? null;
      if (comando === 'casca_legado_ler_base64') {
        const texto = legadoVirtual.get(String(args?.relativo || ''));
        return texto === undefined ? null : Buffer.from(texto, 'utf8').toString('base64');
      }
      return undefined;
    },
  };

  await import(`../casca-real/shim-boot.mjs?retomada-id-servidor-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  return {
    desk,
    chamadasTutor,
    idsDevolvidos,
    sessoesServidor,
    conversasVirtual,
    legadoVirtual,
    /** @param {null | ((dados: {corpo: any, pasta: string, chamada: Record<string, any>}) => Promise<any> | any)} fn */
    definirPostHook(fn) { postHook = fn; },
  };
}

/** @param {string} uuid @returns {{nome: string, caminho: string, token: string}} */
function alvoLegado(uuid) {
  const nome = `opencode-${uuid}.json`;
  return {nome, caminho: `${DIR}/conversations/${nome}`, token: `legado:conversations/${nome}`};
}

/** @param {Map<string, string>} conversas */
function conversasBase(conversas = new Map()) {
  conversas.set(NOME_BASE, JSON.stringify({
    schemaVersion: 1, engine: 'opencode', id: U_BASE, nativeSessionId: 'ses_base_0',
    nativeEstablished: true, courseId: CURSO, started: T(1), preview: 'Base', messages: [],
  }));
  return conversas;
}

test('(a) duas conversas antigas sem ses_ ao mesmo tempo: ids distintos do servidor e sem misturar mensagens', async () => {
  const U_A = '10000000-0000-4000-8000-0000000000a1';
  const U_B = '10000000-0000-4000-8000-0000000000b2';
  const A = alvoLegado(U_A);
  const B = alvoLegado(U_B);
  const legado = new Map([
    [`conversations/${A.nome}`, JSON.stringify(descritorLegado({id: U_A, preview: 'Antiga A', text: 'fala antiga A'}))],
    [`conversations/${B.nome}`, JSON.stringify(descritorLegado({id: U_B, preview: 'Antiga B', text: 'fala antiga B'}))],
  ]);
  const casca = await subirCasca({sufixo: 'a', conversas: conversasBase(), legado});
  const chegouA = diferida();
  const chegouB = diferida();
  const liberarA = diferida();
  const liberarB = diferida();
  /** @type {Set<string>} */
  const seguradas = new Set();
  casca.definirPostHook(async ({pasta}) => {
    const alvo = pasta.includes(U_A) ? 'A' : pasta.includes(U_B) ? 'B' : '';
    if (!alvo || seguradas.has(alvo)) return null;
    seguradas.add(alvo);
    if (alvo === 'A') { chegouA.resolver(); await liberarA.promessa; }
    else { chegouB.resolver(); await liberarB.promessa; }
    return null;
  });

  const abertaA = casca.desk.openSession(A.token);
  const abertaB = casca.desk.openSession(B.token);
  let recusaB = null;
  const observaB = abertaB.then((carga) => ({ok: true, carga}), (erro) => ({ok: false, erro}));
  const primeiroB = await comPrazo(Promise.race([
    Promise.all([chegouA.promessa, chegouB.promessa]).then(() => ({tipo: 'posts'})),
    observaB.then((resultado) => ({tipo: 'fim', resultado})),
  ]), 3000, 'POSTs das conversas ou recusa da guarda');

  /** @type {any} */
  let cargaA;
  /** @type {any} */
  let cargaB;
  if (primeiroB.tipo === 'fim') {
    assert.equal(primeiroB.resultado.ok, false, 'a segunda abertura concorrente recusou');
    recusaB = primeiroB.resultado.erro;
    assert.equal(recusaB?.code, 'BUSY', `recusa esperada da guarda de navegação: ${String(recusaB?.message || '')}`);
    assert.match(String(recusaB?.message || ''), /Aguarde a troca de sessão terminar/);
    liberarA.resolver();
    cargaA = await comPrazo(abertaA, 4000, 'fim da abertura A');
    const abertaB2 = casca.desk.openSession(B.token);
    await comPrazo(chegouB.promessa, 3000, 'POST da conversa B após a recusa');
    liberarB.resolver();
    cargaB = await comPrazo(abertaB2, 4000, 'fim da abertura B');
  } else {
    liberarB.resolver();
    const resultadoB = await comPrazo(observaB, 4000, 'fim da abertura B');
    assert.equal(resultadoB.ok, true, `abertura B falhou: ${String(resultadoB.erro?.message || '')}`);
    cargaB = resultadoB.carga;
    liberarA.resolver();
    cargaA = await comPrazo(abertaA, 4000, 'fim da abertura A');
  }

  const descA = JSON.parse(casca.conversasVirtual.get(A.nome) || '{}');
  const descB = JSON.parse(casca.conversasVirtual.get(B.nome) || '{}');
  assert.notEqual(descA.nativeSessionId, descB.nativeSessionId,
    `ids distintos para A e B: A=${JSON.stringify(descA.nativeSessionId)} B=${JSON.stringify(descB.nativeSessionId)}`);
  assert.match(String(descA.nativeSessionId), /^ses_servidor_\d+$/,
    `A grava o id cunhado pelo servidor, não ses_local_N: ${JSON.stringify(descA.nativeSessionId)}`);
  assert.match(String(descB.nativeSessionId), /^ses_servidor_\d+$/,
    `B grava o id cunhado pelo servidor, não ses_local_N: ${JSON.stringify(descB.nativeSessionId)}`);
  const idDevolvidoA = casca.idsDevolvidos.find((item) => item.pasta.includes(U_A))?.id;
  const idDevolvidoB = casca.idsDevolvidos.find((item) => item.pasta.includes(U_B))?.id;
  assert.equal(descA.nativeSessionId, idDevolvidoA, 'A grava o id que o servidor devolveu para o POST sem id dela');
  assert.equal(descB.nativeSessionId, idDevolvidoB, 'B grava o id que o servidor devolveu para o POST sem id dela');
  assert.notEqual(idDevolvidoA, idDevolvidoB);
  assert.deepEqual(textosDe(cargaA.messages), ['fala antiga A'], 'carga A só tem as mensagens de A');
  assert.deepEqual(textosDe(cargaB.messages), ['fala antiga B'], 'carga B só tem as mensagens de B');
  assert.deepEqual(textosDe(descA.messages), ['fala antiga A'], 'descritor A sem mensagem de B');
  assert.deepEqual(textosDe(descB.messages), ['fala antiga B'], 'descritor B sem mensagem de A');
  assert.equal(cargaA.session, A.caminho);
  assert.equal(cargaB.session, B.caminho);
});

test('(b) conversa antiga sem ses_: o POST não tem a chave id e o descritor grava o id do servidor', async () => {
  const U = '20000000-0000-4000-8000-0000000000b1';
  const B = alvoLegado(U);
  const legado = new Map([
    [`conversations/${B.nome}`, JSON.stringify(descritorLegado({id: U, preview: 'Sem id do servidor', text: 'pergunta antiga'}))],
  ]);
  const casca = await subirCasca({sufixo: 'b', conversas: conversasBase(), legado});
  const carga = await casca.desk.openSession(B.token);
  const posts = casca.chamadasTutor.filter((c) => c.metodo === 'POST' && c.rota === '/api/session'
    && String(c.pasta || '').includes(U));
  assert.ok(posts.length >= 1, 'houve POST /api/session para a pasta da conversa');
  const criacao = posts.find((c) => !Object.hasOwn(c.corpo || {}, 'id'));
  assert.ok(criacao, `o POST de criação não pode levar a chave id: ${JSON.stringify(posts.map((c) => c.corpo))}`);
  assert.equal(Object.hasOwn(posts[0].corpo || {}, 'id'), false,
    `o primeiro POST da conversa nova não leva a chave id: ${JSON.stringify(posts[0].corpo)}`);
  const devolvido = casca.idsDevolvidos.find((item) => item.pasta.includes(U))?.id;
  assert.ok(devolvido, 'o servidor devolveu um id para o POST sem id');
  const desc = JSON.parse(casca.conversasVirtual.get(B.nome) || '{}');
  assert.equal(desc.nativeSessionId, devolvido, 'o descritor grava o id criado pelo servidor');
  assert.equal(String(desc.nativeSessionId).startsWith('ses_local_'), false, 'não inventa ses_local_N');
  assert.deepEqual(textosDe(carga.messages), ['pergunta antiga']);
});

test('(c) troca de conversa durante o POST não grava o id na conversa errada', async () => {
  const U_A = '30000000-0000-4000-8000-0000000000c1';
  const U_C = '30000000-0000-4000-8000-0000000000c2';
  const A = alvoLegado(U_A);
  const C = alvoLegado(U_C);
  const legado = new Map([
    [`conversations/${A.nome}`, JSON.stringify(descritorLegado({id: U_A, preview: 'Antiga A', text: 'fala antiga A'}))],
  ]);
  const conversas = conversasBase();
  conversas.set(C.nome, JSON.stringify({
    schemaVersion: 1, engine: 'opencode', id: U_C, nativeSessionId: 'ses_C_existente',
    nativeEstablished: true, courseId: CURSO, started: T(4), preview: 'Conversa C',
    messages: [{role: 'user', content: [{type: 'text', text: 'fala da C'}]}],
  }));
  const estadoC = {
    courseId: CURSO, activeCourseId: CURSO, session: CAMINHO_BASE,
    courseStates: {[CURSO]: {session: CAMINHO_BASE, sessions: [
      {path: CAMINHO_BASE, started: T(1), preview: 'Base'},
      {path: C.caminho, started: T(4), preview: 'Conversa C'},
    ]}},
  };
  const casca = await subirCasca({sufixo: 'c', conversas, legado, estadoInicial: estadoC});
  casca.sessoesServidor.set('ses_C_existente', {id: 'ses_C_existente', messages: []});
  const chegouA = diferida();
  const liberarA = diferida();
  let segurouA = false;
  casca.definirPostHook(async ({pasta}) => {
    if (segurouA || !pasta.includes(U_A)) return null;
    segurouA = true;
    chegouA.resolver();
    await liberarA.promessa;
    return null;
  });
  const abertaA = casca.desk.openSession(A.token);
  await comPrazo(chegouA.promessa, 3000, 'POST da conversa A');
  /** @type {any} */
  let cargaC = null;
  /** @type {any} */
  let recusaC = null;
  try { cargaC = await comPrazo(casca.desk.openSession(C.caminho), 3000, 'troca para C durante o POST'); }
  catch (erro) { recusaC = erro; }
  if (recusaC) {
    assert.equal(recusaC?.code, 'BUSY', `segunda navegação durante o POST recusa BUSY: ${String(recusaC?.message || '')}`);
  } else {
    assert.deepEqual(textosDe(cargaC.messages), ['fala da C']);
  }
  liberarA.resolver();
  const cargaA = await comPrazo(abertaA, 4000, 'fim da abertura A');
  if (!cargaC) cargaC = await comPrazo(casca.desk.openSession(C.caminho), 4000, 'abertura C depois da recusa');
  const descA = JSON.parse(casca.conversasVirtual.get(A.nome) || '{}');
  const descC = JSON.parse(casca.conversasVirtual.get(C.nome) || '{}');
  const idDevolvidoA = casca.idsDevolvidos.find((item) => item.pasta.includes(U_A))?.id;
  assert.match(String(descA.nativeSessionId), /^ses_servidor_\d+$/,
    `A grava o id cunhado pelo servidor: ${JSON.stringify(descA.nativeSessionId)}`);
  assert.equal(descA.nativeSessionId, idDevolvidoA, 'o id de A é o que o servidor devolveu para A');
  assert.equal(descC.nativeSessionId, 'ses_C_existente', 'C mantém o ses_ dela, nunca recebe o id de A');
  assert.deepEqual(textosDe(descC.messages), ['fala da C'], 'mensagem de A não entra no descritor de C');
  assert.deepEqual(textosDe(cargaA.messages), ['fala antiga A'], 'carga A só tem A');
  assert.deepEqual(textosDe(cargaC.messages), ['fala da C'], 'carga C só tem C');
});

test('(d) conversa antiga com ses_ do servidor continua reutilizando o dela', async () => {
  const U = '40000000-0000-4000-8000-0000000000d1';
  const SES = 'ses_servidor_antigo_D';
  const D = alvoLegado(U);
  const legado = new Map([
    [`conversations/${D.nome}`, JSON.stringify(descritorLegado({
      id: U, preview: 'Já tinha ses_', text: 'fala antiga D', nativeSessionId: SES, nativeEstablished: true,
    }))],
  ]);
  const casca = await subirCasca({sufixo: 'd', conversas: conversasBase(), legado});
  casca.sessoesServidor.set(SES, {id: SES, messages: []});
  const carga = await casca.desk.openSession(D.token);
  const desc = JSON.parse(casca.conversasVirtual.get(D.nome) || '{}');
  assert.equal(desc.nativeSessionId, SES, 'o descritor mantém o ses_ que já era do servidor');
  assert.equal(casca.idsDevolvidos.some((item) => item.pasta.includes(U)), false, 'não pede id novo ao servidor');
  const posts = casca.chamadasTutor.filter((c) => c.metodo === 'POST' && c.rota === '/api/session'
    && String(c.pasta || '').includes(U));
  assert.ok(posts.length >= 1, 'POST idempotente da retomada');
  assert.ok(posts.every((c) => c.corpo?.id === SES),
    `todo POST leva o mesmo ses_: ${JSON.stringify(posts.map((c) => c.corpo))}`);
  assert.deepEqual(textosDe(carga.messages), ['fala antiga D']);
});

test('(e) POST recusado: erro como a 1.5.3, descritor segue null, sem mensagem perdida', async () => {
  const U = '50000000-0000-4000-8000-0000000000e1';
  const E = alvoLegado(U);
  const original = JSON.stringify(descritorLegado({
    id: U, preview: 'Servidor recusa', text: 'pergunta antiga', textoTutor: 'resposta antiga',
  }));
  const legado = new Map([[`conversations/${E.nome}`, original]]);
  const casca = await subirCasca({sufixo: 'e', conversas: conversasBase(), legado});
  casca.definirPostHook(({pasta}) => (pasta.includes(U) ? {status: 500, payload: null} : null));
  const carga = await comPrazo(casca.desk.openSession(E.token), 4000, 'abertura com POST recusado');
  assert.deepEqual(textosDe(carga.messages), ['pergunta antiga', 'resposta antiga'], 'histórico legado aparece');
  let desc = JSON.parse(casca.conversasVirtual.get(E.nome) || '{}');
  assert.equal(desc.nativeSessionId, null, 'com POST recusado o descritor segue com nativeSessionId null');
  const envio = await comPrazo(casca.desk.prompt({text: 'pergunta nova', attemptId: 'tentativa-recusada'}), 4000, 'envio com POST recusado');
  assert.equal(envio?.sent, false, 'o envio não é aceito');
  assert.equal(envio?.retryable, true, 'como a 1.5.3, a recusa antes do POST é repetível');
  assert.equal(Object.hasOwn(envio || {}, 'uncertain'), false, 'não vira incerteza');
  assert.deepEqual(parseMessage(String(envio?.error || '')), {key: 'err.opencode.sessionRefused', args: {}},
    `erro marcado fiel da fiel: ${String(envio?.error || '')}`);
  assert.equal(casca.chamadasTutor.some((c) => c.metodo === 'POST' && c.rota.includes('/prompt')), false,
    'não mandou prompt sem sessão');
  desc = JSON.parse(casca.conversasVirtual.get(E.nome) || '{}');
  assert.equal(desc.nativeSessionId, null, 'depois da recusa o descritor continua null');
  assert.deepEqual(textosDe(desc.messages), ['pergunta antiga', 'resposta antiga'],
    'as mensagens antigas continuam no descritor (nenhuma perdida)');
  assert.equal(casca.legadoVirtual.get(`conversations/${E.nome}`), original, 'arquivo legado intacto');
});
