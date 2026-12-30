// @ts-check
/* O MCP `mesa` é da pasta e tem prazo próprio; o registro não pode segurar a
   fila de escrita da conversa (`naFilaDaConversa`). A ordem fiel continua:
   o MCP termina ANTES do GET/POST da sessão (`opencode-adapter.cjs:170-190`),
   a decisão "já tem id?" e o POST seguem juntos dentro da fila (dois
   connects simultâneos não criam duas sessões) e conversa removida/trocada
   durante o MCP não é ressuscitada nem recebe gravação em outra conversa. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {admitirSessaoNoServidor, abrirConversaNoServe} from '../casca-real/apoio-shim.mjs';
import {atualizarConversaNativa, removerConversaNativa} from '../casca-real/loja-conversa.mjs';
import {nomeDoCaminhoConversa} from '../casca-real/loja-sessoes.mjs';

const DIR = '/tmp/casca-mcp-fora-da-fila';
const CURSO = 'curso-mcp-fila';
const T = (s) => 1700000000000 + s * 1000;
const U = 'a0000000-0000-4000-8000-0000000000a1';
const NOME = `opencode-${U}.json`;
const CAMINHO = `${DIR}/conversations/${NOME}`;
const PASTA = `${DIR}/runtime/opencode-workspaces/${U}`;
const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free',
    capabilities: {input: ['text']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}],
    limit: {context: 200000}},
]};

/** @returns {{promessa: Promise<void>, resolver: () => void}} */
function diferida() {
  /** @type {() => void} */
  let resolver = () => {};
  const promessa = new Promise((/** @type {(v?: any) => void} */ r) => { resolver = () => r(undefined); });
  return {promessa, resolver};
}

/** @param {Promise<any>} promessa @param {number} ms @param {string} rotulo @returns {Promise<any>} */
async function comPrazo(promessa, ms, rotulo) {
  let timer;
  const limite = new Promise((_, rejeitar) => {
    timer = setTimeout(() => rejeitar(Error(`tempo esgotado em ${rotulo}`)), ms);
  });
  try { return await Promise.race([promessa, limite]); } finally { clearTimeout(timer); }
}

const volta = () => new Promise((resolver) => { setImmediate(resolver); });

/** @param {string} uuid @returns {Record<string, any>} */
function descritorBase(uuid) {
  return {
    schemaVersion: 1, engine: 'opencode', id: uuid, nativeSessionId: null,
    nativeEstablished: false, courseId: CURSO, started: T(1), preview: 'Conversa A', messages: [],
  };
}

/**
 * Sobe o shim real (tutor real, invoke fake e OpenCode fake em memória).
 * @param {{sufixo: string, conversas?: Record<string, string>, legado?: Record<string, string>,
 *   estadoInicial?: Record<string, any> | null,
 *   mcpPut?: null | ((dados: {pasta: string}) => Promise<void> | void)}} opcoes
 */
async function subirCasca({sufixo, conversas = {}, legado = {}, estadoInicial = null, mcpPut = null}) {
  const conversasVirtual = new Map(Object.entries(conversas));
  const legadoVirtual = new Map(Object.entries(legado));
  const estudoVirtual = new Map();
  let estadoJson = estadoInicial ? JSON.stringify(estadoInicial) : null;
  /** @type {Map<string, {id: string, messages: Array<Record<string, any>>}>} */
  const sessoesServidor = new Map();
  let contadorServidor = 0;
  /** @type {Array<{metodo: string, rota: string, corpo: any}>} */
  const http = [];
  /** @type {Array<{idPedido: string, id: string, pasta: string}>} */
  const postsSessao = [];
  /** @type {Array<{nome: string, texto: string}>} */
  const gravacoes = [];
  /** @type {Array<Record<string, any>>} */
  const eventos = [];
  /** @type {Array<{area: string, level: string, mensagem: string}>} */
  const logFiel = [];
  /** @type {Array<Record<string, any>>} */
  const estadosGravados = [];

  /**
   * @param {string} metodo @param {string} rota @param {any} corpo
   * @returns {Promise<{status: number, payload: any}>}
   */
  async function tutorHttpFake(metodo, rota, corpo) {
    if (metodo === 'GET' && rota.startsWith('/api/mcp')) {
      /* `failed` encerra a espera sem o quadro de folga real de 250 ms. */
      return {status: 200, payload: {data: [{name: 'mesa', status: 'failed'}]}};
    }
    if (metodo === 'POST' && rota === '/api/session') {
      const idPedido = typeof corpo?.id === 'string' && corpo.id ? corpo.id : '';
      const id = idPedido || `ses_servidor_${++contadorServidor}`;
      if (!sessoesServidor.has(id)) sessoesServidor.set(id, {id, messages: []});
      postsSessao.push({idPedido, id, pasta: String(corpo?.location?.directory || '')});
      return {status: 200, payload: {data: {id}}};
    }
    if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: MODELOS_HTTP};
    if (metodo === 'GET' && rota === '/api/model/default') {
      return {status: 200, payload: {data: {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}}};
    }
    if (metodo === 'GET' && (rota.startsWith('/api/integration') || rota.startsWith('/api/command'))) {
      return {status: 200, payload: {data: []}};
    }
    if (metodo === 'GET' && rota.includes('/instructions/entries')) return {status: 200, payload: {data: []}};
    if (metodo === 'PUT' && rota.includes('/instructions/entries')) return {status: 204, payload: null};
    if (metodo === 'DELETE' && rota.includes('/instructions/entries')) return {status: 204, payload: null};
    const casa = /^\/api\/session\/([^/]+)(\/.*)?$/.exec(rota.split('?')[0]);
    if (casa) {
      const id = decodeURIComponent(casa[1]);
      const cauda = casa[2] || '';
      const sessao = sessoesServidor.get(id);
      if (!sessao) return {status: 404, payload: {_tag: 'SessionNotFound'}};
      if (metodo === 'GET' && cauda === '') return {status: 200, payload: {data: {id}}};
      if (metodo === 'GET' && cauda === '/message') return {status: 200, payload: {data: sessao.messages}};
      if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
      if (metodo === 'POST' && cauda === '/prompt') {
        const msgId = String(corpo?.id || `msg_${Date.now()}`);
        return {status: 200, payload: {data: {type: 'user', id: msgId, sessionID: id}}};
      }
      if (metodo === 'POST' && cauda.startsWith('/interrupt')) return {status: 200, payload: {data: {interrupted: false}}};
      return {status: 404, payload: null};
    }
    return {status: 400, payload: null};
  }

  /** @param {string} comando @param {any} args */
  async function invoke(comando, args = {}) {
    if (comando === 'casca_config') {
      return {dir: DIR, estadoJson, pdf: null, medir: false,
        tutorFake: false, tutorReal: true, tutorBinario: '/fake/opencode', tutorVersaoAntiga: '',
        capturarDisponivel: false, platform: 'darwin'};
    }
    if (comando === 'casca_config_ler') {
      return {existe: true, vault_existe: false, config: {
        vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
        courses: [{id: CURSO, name: 'Curso MCP', path: `${DIR}/curso`}],
        hiddenCourses: [], desk: {panels: {}},
      }};
    }
    if (comando === 'casca_gravar_estado') {
      estadoJson = String(args.estadoJson || '{}');
      try { estadosGravados.push(JSON.parse(estadoJson)); } catch { /* estado inválido do teste */ }
      return undefined;
    }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_sse_abrir' || comando === 'casca_tutor_parar') return null;
    if (comando === 'casca_mesa_mcp_registrar') {
      if (mcpPut) await mcpPut({pasta: String(args?.pasta || '')});
      return {status: 200, connected: true};
    }
    if (comando === 'casca_tutor_perfil') return [];
    if (comando === 'casca_tutor_pasta_conversa') return `${DIR}/runtime/opencode-workspaces/${String(args?.id || '')}`;
    if (comando === 'casca_tutor_http') {
      let corpo = null;
      try { corpo = typeof args?.corpo === 'string' && args.corpo ? JSON.parse(args.corpo) : null; } catch { corpo = null; }
      const chamada = {metodo: String(args?.metodo || ''), rota: String(args?.rota || ''), corpo};
      http.push(chamada);
      return await tutorHttpFake(chamada.metodo, chamada.rota, corpo);
    }
    if (comando === 'casca_conversa_ler') return conversasVirtual.get(String(args?.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      const nome = String(args?.nome || '');
      const texto = String(args?.texto || '');
      conversasVirtual.set(nome, texto);
      gravacoes.push({nome, texto});
      return `${DIR}/conversations/${nome}`;
    }
    if (comando === 'casca_conversa_remover') {
      const nome = String(args?.nome || '');
      if (!/^(opencode|claude)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/.test(nome)) {
        throw Error(`casca_conversa_remover: recebido nome ${JSON.stringify(nome)}`);
      }
      const descriptor = conversasVirtual.delete(nome);
      conversasVirtual.delete(`${nome}.turn`);
      return {descriptor, attachments: false};
    }
    if (comando === 'casca_conversa_turno_ler') return null;
    if (comando === 'casca_conversa_turno_remover') return conversasVirtual.delete(`${String(args?.nome || '')}.turn`);
    if (comando === 'casca_estudo_ler') return estudoVirtual.get(String(args?.nome || '')) ?? null;
    if (comando === 'casca_estudo_gravar') { estudoVirtual.set(String(args?.nome || ''), String(args?.texto || '')); return undefined; }
    if (comando === 'casca_lateral_listar' || comando === 'casca_lateral_antiga_ler') return [];
    if (comando === 'casca_legado_listar') {
      const pasta = String(args?.pasta || '');
      return [...legadoVirtual.keys()].filter((rel) => rel.startsWith(`${pasta}/`)).sort();
    }
    if (comando === 'casca_legado_ler') return legadoVirtual.get(String(args?.relativo || '')) ?? null;
    if (comando === 'casca_legado_ler_base64') {
      const texto = legadoVirtual.get(String(args?.relativo || ''));
      return texto === undefined ? null : Buffer.from(texto, 'utf8').toString('base64');
    }
    if (comando === 'casca_lateral_ler') return null;
    if (comando === 'casca_relogio_prova') return null;
    if (comando === 'casca_desk_log') { logFiel.push({area: args.area, level: args.level, mensagem: args.mensagem}); return null; }
    if (comando === 'registrar_log') return null;
    return undefined;
  }

  globalThis.window = globalThis;
  globalThis.__summaB7 = {ajudantes, nucleos};
  Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
  globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
  globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
  globalThis.__TAURI_INTERNALS__ = {invoke};
  await import(`../casca-real/shim-boot.mjs?mcp-fora-da-fila-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  desk.onEvent?.((evento) => { eventos.push(evento); });
  return {desk, invoke, cena: {conversasVirtual, legadoVirtual, sessoesServidor, http, postsSessao, gravacoes, eventos, logFiel, estadosGravados}};
}

/** Estado com a conversa A corrente. @param {string} [session] */
function estadoComA(session = CAMINHO) {
  return {
    courseId: CURSO, activeCourseId: CURSO, session,
    courseStates: {[CURSO]: {session, sessions: [{path: CAMINHO, started: T(1), preview: 'Conversa A'}]}},
  };
}

test('(1) com o MCP pendurado, outra gravação da mesma conversa termina sem esperar', async () => {
  const mcpIniciado = diferida();
  const liberarMcp = diferida();
  let segurou = false;
  const casca = await subirCasca({
    sufixo: 'mcp-pendurado',
    conversas: {[NOME]: JSON.stringify(descritorBase(U))},
    estadoInicial: estadoComA(),
    mcpPut: async () => {
      if (segurou) return;
      segurou = true;
      mcpIniciado.resolver();
      await liberarMcp.promessa;
    },
  });
  /** @type {Promise<any> | null} */
  let escrita = null;
  const conexao = casca.desk.connect();
  try {
    await comPrazo(mcpIniciado.promessa, 2000, 'MCP PUT iniciado');
    escrita = atualizarConversaNativa(casca.invoke, NOME, {preview: 'gravação durante o MCP'});
    const atualizada = await comPrazo(escrita, 400, 'gravação concorrente na mesma conversa');
    assert.equal(atualizada?.preview, 'gravação durante o MCP');
    assert.equal(JSON.parse(casca.cena.conversasVirtual.get(NOME) || '{}').preview, 'gravação durante o MCP');
    liberarMcp.resolver();
    await comPrazo(conexao, 3000, 'fim do connect depois do MCP');
    const descritor = JSON.parse(casca.cena.conversasVirtual.get(NOME) || '{}');
    assert.equal(descritor.preview, 'gravação durante o MCP', 'a gravação concorrente não se perde na admissão');
    assert.equal(descritor.nativeSessionId, casca.cena.postsSessao.find((p) => p.pasta.includes(U))?.id);
  } finally {
    liberarMcp.resolver();
    await conexao.catch(() => {});
    if (escrita) await escrita.catch(() => {});
  }
});

test('(2) dois connects simultâneos: uma sessão só, um POST sem id só (guardas: vaga global + fila)', async () => {
  const casca = await subirCasca({
    sufixo: 'dois-connects',
    conversas: {[NOME]: JSON.stringify(descritorBase(U))},
    estadoInicial: estadoComA(),
  });
  const [c1, c2] = await comPrazo(Promise.all([casca.desk.connect(), casca.desk.connect()]), 4000, 'dois connects');
  assert.equal(c1.session, CAMINHO);
  assert.equal(c2.session, CAMINHO);
  const posts = casca.cena.postsSessao.filter((p) => p.pasta.includes(U));
  assert.equal(posts.length, 1, `um único POST de admissão: ${JSON.stringify(posts)}`);
  assert.equal(posts[0].idPedido, '', 'o POST de criação vai sem id');
  assert.equal(casca.cena.sessoesServidor.size, 1);
  const descritor = JSON.parse(casca.cena.conversasVirtual.get(NOME) || '{}');
  assert.equal(descritor.nativeSessionId, posts[0].id, 'o descritor grava o ses_ do servidor');
});

test('(2b) duas admissões simultâneas da mesma conversa: a fila relê e só a primeira cria (guarda da fila)', async () => {
  const U2 = 'b0000000-0000-4000-8000-0000000000b2';
  const nome = `opencode-${U2}.json`;
  const caminho = `${DIR}/conversations/${nome}`;
  const pasta = `${DIR}/runtime/opencode-workspaces/${U2}`;
  const arquivos = new Map([[nome, JSON.stringify(descritorBase(U2))]]);
  /** @type {Array<{idPedido: string, id: string, pasta: string}>} */
  const posts = [];
  let contador = 0;
  /** @type {Array<string>} */
  const ordem = [];
  /** @param {string} comando @param {any} args */
  const invoke = async (comando, args = {}) => {
    await volta();
    if (comando === 'casca_conversa_ler') return arquivos.get(String(args?.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      arquivos.set(String(args?.nome || ''), String(args?.texto || ''));
      return `${DIR}/conversations/${String(args?.nome || '')}`;
    }
    if (comando === 'casca_conversa_turno_ler') return null;
    if (comando === 'casca_conversa_turno_remover') return false;
    return undefined;
  };
  const sessoes = {
    lerRegistro: async (/** @type {string} */ alvo) => {
      await volta();
      const texto = arquivos.get(nomeDoCaminhoConversa(alvo));
      return texto ? JSON.parse(texto) : null;
    },
    existeNoDisco: async (/** @type {string} */ alvo) => {
      await volta();
      return arquivos.has(nomeDoCaminhoConversa(alvo));
    },
  };
  const tutorHttp = async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
    await volta();
    if (metodo === 'POST' && rota === '/api/session') {
      ordem.push(`post:${corpo?.id || ''}`);
      const idPedido = typeof corpo?.id === 'string' && corpo.id ? corpo.id : '';
      const id = idPedido || `ses_direto_${++contador}`;
      posts.push({idPedido, id, pasta: String(corpo?.location?.directory || '')});
      return {status: 200, payload: {data: {id}}};
    }
    return {status: 404, payload: null};
  };
  const registrarMcp = async (/** @type {string} */ alvo) => {
    ordem.push(`mcp:${alvo}`);
    await volta();
    return {connected: true};
  };
  const deps = {invoke, tutorHttp, sessoes};
  const [r1, r2] = await comPrazo(Promise.all([
    admitirSessaoNoServidor(deps, caminho, descritorBase(U2), pasta, {registrarMcp}),
    admitirSessaoNoServidor(deps, caminho, descritorBase(U2), pasta, {registrarMcp}),
  ]), 3000, 'duas admissões simultâneas');
  assert.equal(posts.filter((p) => p.idPedido === '').length, 1, `um único POST sem id: ${JSON.stringify(posts)}`);
  assert.equal(posts.filter((p) => p.idPedido === '' && p.pasta === pasta).length, 1, 'o POST sem id usa a pasta do MCP');
  assert.equal(new Set(posts.map((p) => p.id)).size, 1, `uma sessão só: ${JSON.stringify(posts)}`);
  assert.equal(contador, 1);
  assert.equal(JSON.parse(String(arquivos.get(nome))).nativeSessionId, r1?.nativeSessionId);
  assert.equal(r2?.nativeSessionId, r1?.nativeSessionId, 'a segunda admissão reusa o ses_ já gravado');
});

test('(3) ordem: o MCP termina antes do GET/POST da sessão (guarda: await mcp antes do admit)', async () => {
  const U3 = 'c0000000-0000-4000-8000-0000000000c3';
  const nome = `opencode-${U3}.json`;
  const caminho = `${DIR}/conversations/${nome}`;
  const pasta = `${DIR}/runtime/opencode-workspaces/${U3}`;
  const ses = 'ses_ordem_0';
  const desc = {...descritorBase(U3), nativeSessionId: ses, nativeEstablished: true};
  const arquivos = new Map([[nome, JSON.stringify(desc)]]);
  /** @type {Array<string>} */
  const ordem = [];
  const mcpIniciado = diferida();
  const liberarMcp = diferida();
  /** @param {string} comando @param {any} args */
  const invoke = async (comando, args = {}) => {
    if (comando === 'casca_conversa_ler') return arquivos.get(String(args?.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      arquivos.set(String(args?.nome || ''), String(args?.texto || ''));
      return `${DIR}/conversations/${String(args?.nome || '')}`;
    }
    if (comando === 'casca_conversa_turno_ler') return null;
    if (comando === 'casca_conversa_turno_remover') return false;
    return undefined;
  };
  const sessoes = {
    lerRegistro: async (/** @type {string} */ alvo) => {
      const texto = arquivos.get(nomeDoCaminhoConversa(alvo));
      return texto ? JSON.parse(texto) : null;
    },
    existeNoDisco: async (/** @type {string} */ alvo) => arquivos.has(nomeDoCaminhoConversa(alvo)),
  };
  const tutorHttp = async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
    ordem.push(`${metodo}:${rota}`);
    if (metodo === 'GET' && rota.startsWith('/api/session/')) return {status: 200, payload: {data: {id: ses}}};
    if (metodo === 'POST' && rota === '/api/session') {
      const id = String(corpo?.id || ses);
      return {status: 200, payload: {data: {id}}};
    }
    return {status: 404, payload: null};
  };
  const registrarMcp = async (/** @type {string} */ alvo) => {
    ordem.push(`mcp:inicio:${alvo}`);
    mcpIniciado.resolver();
    await liberarMcp.promessa;
    ordem.push('mcp:fim');
    return {connected: true};
  };
  const antesDoPost = async (/** @type {string} */ sessaoAtual) => {
    ordem.push('antesDoPost:inicio');
    const resposta = await tutorHttp('GET', `/api/session/${encodeURIComponent(sessaoAtual)}`);
    ordem.push(`antesDoPost:fim:${resposta.status}`);
    return false;
  };
  const admitindo = admitirSessaoNoServidor(
    {invoke, tutorHttp, sessoes}, caminho, desc, pasta, {registrarMcp, antesDoPost},
  );
  await comPrazo(mcpIniciado.promessa, 2000, 'MCP iniciado');
  await volta();
  assert.deepEqual(ordem, [`mcp:inicio:${pasta}`], 'nada de GET/POST antes de o MCP terminar');
  liberarMcp.resolver();
  await comPrazo(admitindo, 3000, 'admissão com MCP controlado');
  assert.deepEqual(ordem, [
    `mcp:inicio:${pasta}`, 'mcp:fim', 'antesDoPost:inicio',
    `GET:/api/session/${encodeURIComponent(ses)}`, 'antesDoPost:fim:200', 'POST:/api/session',
  ]);
});

test('(3b) abrirConversaNoServe mantém MCP antes do antesDoPost/GET e do POST (guardas: await mcp)', async () => {
  const U4 = 'd0000000-0000-4000-8000-0000000000d4';
  const pasta = `${DIR}/runtime/opencode-workspaces/${U4}`;
  const ses = 'ses_abrir_0';
  /** @type {Array<string>} */
  const ordem = [];
  const mcpIniciado = diferida();
  const liberarMcp = diferida();
  const tutorHttp = async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
    ordem.push(`${metodo}:${rota}`);
    if (metodo === 'GET' && rota.startsWith('/api/session/')) return {status: 200, payload: {data: {id: ses}}};
    if (metodo === 'POST' && rota === '/api/session') {
      const id = String(corpo?.id || ses);
      return {status: 200, payload: {data: {id}}};
    }
    return {status: 404, payload: null};
  };
  const abrindo = abrirConversaNoServe({
    invoke: async () => undefined,
    tutorHttp,
    idConversa: U4,
    sessaoAtual: ses,
    pasta,
    registrarMcp: async () => {
      ordem.push('mcp:inicio');
      mcpIniciado.resolver();
      await liberarMcp.promessa;
      ordem.push('mcp:fim');
      return {connected: true};
    },
    antesDoPost: async () => {
      await tutorHttp('GET', `/api/session/${encodeURIComponent(ses)}`);
      return false;
    },
  });
  await comPrazo(mcpIniciado.promessa, 2000, 'MCP iniciado');
  await volta();
  assert.deepEqual(ordem, ['mcp:inicio'], 'antesDoPost/GET e POST esperam o MCP');
  liberarMcp.resolver();
  const resultado = await comPrazo(abrindo, 3000, 'abrirConversaNoServe');
  assert.equal(resultado.idSessao, ses);
  assert.deepEqual(ordem, ['mcp:inicio', 'mcp:fim', `GET:/api/session/${encodeURIComponent(ses)}`, 'POST:/api/session']);
});

test('(3c) conversa legada (pasta vazia): o MCP e o POST usam a mesma pasta derivada do id (guarda de pasta)', async () => {
  const U5 = 'e0000000-0000-4000-8000-0000000000e5';
  const nome = `opencode-${U5}.json`;
  const caminho = `${DIR}/conversations/${nome}`;
  const arquivos = new Map([[nome, JSON.stringify(descritorBase(U5))]]);
  const esperada = `${DIR}/runtime/opencode-workspaces/${U5}`;
  /** @type {Array<string>} */
  const ordem = [];
  const mcpIniciado = diferida();
  const liberarMcp = diferida();
  /** @param {string} comando @param {any} args */
  const invoke = async (comando, args = {}) => {
    if (comando === 'casca_conversa_ler') return arquivos.get(String(args?.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      arquivos.set(String(args?.nome || ''), String(args?.texto || ''));
      return `${DIR}/conversations/${String(args?.nome || '')}`;
    }
    if (comando === 'casca_conversa_turno_ler') return null;
    if (comando === 'casca_conversa_turno_remover') return false;
    if (comando === 'casca_tutor_pasta_conversa') return `${DIR}/runtime/opencode-workspaces/${String(args?.id || '')}`;
    return undefined;
  };
  const sessoes = {
    lerRegistro: async (/** @type {string} */ alvo) => {
      const texto = arquivos.get(nomeDoCaminhoConversa(alvo));
      return texto ? JSON.parse(texto) : null;
    },
    existeNoDisco: async (/** @type {string} */ alvo) => arquivos.has(nomeDoCaminhoConversa(alvo)),
  };
  const tutorHttp = async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
    if (metodo === 'POST' && rota === '/api/session') {
      ordem.push(`post:${corpo?.location?.directory || ''}`);
      const id = String(corpo?.id || 'ses_legada_pasta');
      return {status: 200, payload: {data: {id}}};
    }
    return {status: 404, payload: null};
  };
  const admitindo = admitirSessaoNoServidor({invoke, tutorHttp, sessoes}, caminho, descritorBase(U5), '', {
    registrarMcp: async (/** @type {string} */ pasta) => {
      ordem.push(`mcp:${pasta}`);
      mcpIniciado.resolver();
      await liberarMcp.promessa;
      return {connected: true};
    },
  });
  await comPrazo(mcpIniciado.promessa, 2000, 'MCP da legada iniciado');
  await volta();
  assert.deepEqual(ordem, [`mcp:${esperada}`], 'MCP registrado na pasta derivada do id da conversa');
  liberarMcp.resolver();
  const admitida = await comPrazo(admitindo, 3000, 'admissão da legada');
  assert.deepEqual(ordem, [`mcp:${esperada}`, `post:${esperada}`], 'o POST usa exatamente a pasta do MCP');
  assert.equal(admitida.nativeSessionId, 'ses_legada_pasta');
});

test('(4) conversa removida durante o MCP: nada é gravado nem recriado', async () => {
  const mcpIniciado = diferida();
  const liberarMcp = diferida();
  let segurou = false;
  const casca = await subirCasca({
    sufixo: 'removida-durante-mcp',
    conversas: {[NOME]: JSON.stringify(descritorBase(U))},
    estadoInicial: estadoComA(),
    mcpPut: async () => {
      if (segurou) return;
      segurou = true;
      mcpIniciado.resolver();
      await liberarMcp.promessa;
    },
  });
  const conexao = casca.desk.connect();
  /** @type {Promise<any> | null} */
  let remocao = null;
  try {
    await comPrazo(mcpIniciado.promessa, 2000, 'MCP PUT iniciado');
    remocao = removerConversaNativa(casca.invoke, NOME);
    const resultadoRemocao = await comPrazo(remocao, 400, 'remoção durante o MCP');
    assert.equal(resultadoRemocao?.descriptor, true, 'a remoção corre na fila livre enquanto o MCP espera');
    assert.equal(casca.cena.conversasVirtual.has(NOME), false, 'descritor removido');
    const gravacoesDepoisDaRemocao = casca.cena.gravacoes.length;
    const postsDepoisDaRemocao = casca.cena.postsSessao.length;
    const estadosDepoisDaRemocao = casca.cena.estadosGravados.length;
    liberarMcp.resolver();
    await comPrazo(conexao, 3000, 'connect depois da remoção').then(
      () => ({ok: true}), (erro) => ({ok: false, erro}),
    );
    await new Promise((r) => setImmediate(r));
    assert.equal(casca.cena.conversasVirtual.has(NOME), false, 'o descritor removido não é recriado');
    assert.equal(casca.cena.gravacoes.slice(gravacoesDepoisDaRemocao).some((g) => g.nome === NOME), false,
      'nada é gravado no descritor removido');
    assert.equal(casca.cena.estadosGravados.slice(estadosDepoisDaRemocao).length, 0,
      'nada é gravado no estado depois da remoção');
    assert.equal(casca.cena.postsSessao.slice(postsDepoisDaRemocao).some((p) => p.pasta.includes(U)), false,
      'o POST da sessão não acontece para a conversa removida');
  } finally {
    liberarMcp.resolver();
    await conexao.catch(() => {});
    if (remocao) await remocao.catch(() => {});
  }
});

test('(4b) conversa trocada por outra durante o MCP: o id da sessão não é gravado na conversa nova', async () => {
  const U6 = 'f0000000-0000-4000-8000-0000000000f6';
  const U7 = 'f0000000-0000-4000-8000-0000000000f7';
  const nome = `opencode-${U6}.json`;
  const caminho = `${DIR}/conversations/${nome}`;
  const pasta = `${DIR}/runtime/opencode-workspaces/${U6}`;
  const textoOutro = JSON.stringify({...descritorBase(U7), preview: 'Outra conversa no mesmo caminho'});
  const arquivos = new Map([[nome, JSON.stringify(descritorBase(U6))]]);
  let gravacoesDepoisDaTroca = 0;
  /** @type {Array<any>} */
  const posts = [];
  const mcpIniciado = diferida();
  const liberarMcp = diferida();
  /** @param {string} comando @param {any} args */
  const invoke = async (comando, args = {}) => {
    if (comando === 'casca_conversa_ler') return arquivos.get(String(args?.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      arquivos.set(String(args?.nome || ''), String(args?.texto || ''));
      gravacoesDepoisDaTroca += 1;
      return `${DIR}/conversations/${String(args?.nome || '')}`;
    }
    if (comando === 'casca_conversa_turno_ler') return null;
    if (comando === 'casca_conversa_turno_remover') return false;
    return undefined;
  };
  const sessoes = {
    lerRegistro: async (/** @type {string} */ alvo) => {
      const texto = arquivos.get(nomeDoCaminhoConversa(alvo));
      return texto ? JSON.parse(texto) : null;
    },
    existeNoDisco: async (/** @type {string} */ alvo) => arquivos.has(nomeDoCaminhoConversa(alvo)),
  };
  const tutorHttp = async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
    if (metodo === 'POST' && rota === '/api/session') {
      posts.push(corpo);
      const id = String(corpo?.id || 'ses_da_troca');
      return {status: 200, payload: {data: {id}}};
    }
    return {status: 404, payload: null};
  };
  const admitindo = admitirSessaoNoServidor({invoke, tutorHttp, sessoes}, caminho, descritorBase(U6), pasta, {
    registrarMcp: async () => {
      mcpIniciado.resolver();
      await liberarMcp.promessa;
      return {connected: true};
    },
  });
  await comPrazo(mcpIniciado.promessa, 2000, 'MCP iniciado');
  arquivos.set(nome, textoOutro);
  gravacoesDepoisDaTroca = 0;
  liberarMcp.resolver();
  await comPrazo(admitindo, 3000, 'admissão após troca');
  assert.equal(posts.length, 0, 'não manda POST para a conversa trocada');
  assert.equal(gravacoesDepoisDaTroca, 0, 'não grava nada no descritor da outra conversa');
  assert.equal(arquivos.get(nome), textoOutro, 'descritor da outra conversa intacto');
});

test('(4c) conversa legada removida durante o MCP: não cai na retomada nem grava', async () => {
  const UL = 'a1000000-0000-4000-8000-0000000000a2';
  const nomeL = `opencode-${UL}.json`;
  const token = `legado:conversations/${nomeL}`;
  const legadoDesc = {
    schemaVersion: 1, engine: 'opencode', id: UL, nativeSessionId: 'ses_legado_removida',
    nativeEstablished: true, courseId: CURSO, started: T(2), preview: 'Legada removida',
    messages: [{role: 'user', content: [{type: 'text', text: 'fala legada'}]}],
  };
  const mcpIniciado = diferida();
  const liberarMcp = diferida();
  let segurou = false;
  const casca = await subirCasca({
    sufixo: 'legada-removida-mcp',
    conversas: {[NOME]: JSON.stringify(descritorBase(U))},
    legado: {[`conversations/${nomeL}`]: JSON.stringify(legadoDesc)},
    estadoInicial: estadoComA(),
    mcpPut: async () => {
      if (segurou) return;
      segurou = true;
      mcpIniciado.resolver();
      await liberarMcp.promessa;
    },
  });
  const abertura = casca.desk.openSession(token);
  /** @type {Promise<any> | null} */
  let remocao = null;
  try {
    await comPrazo(mcpIniciado.promessa, 2000, 'MCP PUT da legada iniciado');
    assert.ok(casca.cena.conversasVirtual.has(nomeL), 'a adoção copiou o descritor legado para a loja viva');
    remocao = removerConversaNativa(casca.invoke, nomeL);
    const resultadoRemocao = await comPrazo(remocao, 400, 'remoção da legada durante o MCP');
    assert.equal(resultadoRemocao?.descriptor, true);
    const gravacoesApos = casca.cena.gravacoes.length;
    const postsApos = casca.cena.postsSessao.length;
    const estadosApos = casca.cena.estadosGravados.length;
    liberarMcp.resolver();
    const desfecho = await comPrazo(abertura, 3000, 'abertura legada após remoção').then(
      () => ({ok: true}), (erro) => ({ok: false, erro}),
    );
    assert.equal(desfecho.ok, false, 'a retomada legada cancelada não continua sobre o descritor sumido');
    assert.equal(casca.cena.conversasVirtual.has(nomeL), false, 'descritor legado adotado não é recriado');
    assert.equal(casca.cena.gravacoes.slice(gravacoesApos).some((g) => g.nome === nomeL), false,
      'nada é gravado no descritor removido');
    assert.equal(casca.cena.estadosGravados.slice(estadosApos).length, 0, 'nada é gravado no estado depois da remoção');
    assert.equal(casca.cena.postsSessao.slice(postsApos).some((p) => p.pasta.includes(UL)), false,
      'nenhum POST para a pasta da legada removida');
  } finally {
    liberarMcp.resolver();
    await abertura.catch(() => {});
    if (remocao) await remocao.catch(() => {});
  }
});

test('(5) falha do MCP: aviso OPENCODE_MCP_FAILED e admissão seguem como hoje', async () => {
  const casca = await subirCasca({
    sufixo: 'mcp-falho',
    conversas: {[NOME]: JSON.stringify(descritorBase(U))},
    estadoInicial: estadoComA(),
  });
  const carga = await comPrazo(casca.desk.connect(), 4000, 'connect com MCP falho');
  assert.equal(carga.session, CAMINHO);
  const aviso = casca.cena.eventos.find((e) => e.type === 'desk_warn' && e.code === 'OPENCODE_MCP_FAILED');
  assert.ok(aviso, 'o desk_warn fiel do MCP falho continua chegando ao renderer');
  assert.equal(aviso.conversationId, CAMINHO);
  assert.equal(typeof aviso.message, 'string');
  assert.ok(aviso.message.length > 0);
  const posts = casca.cena.postsSessao.filter((p) => p.pasta.includes(U));
  assert.equal(posts.length, 1, 'a falha do MCP não impede a admissão');
  assert.equal(JSON.parse(casca.cena.conversasVirtual.get(NOME) || '{}').nativeSessionId, posts[0].id);
});
