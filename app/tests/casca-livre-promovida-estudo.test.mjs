// @ts-check
/* Livre promovida + abrir resultado da busca de estudo, fiéis a
   `desk/session-library-host.cjs:62-81` (openSessionWithinNav no escopo
   Livre) e `desk/study-host.cjs:30-88` (study-search-open):
   - abrir conversa Livre promovida leva à matéria de destino
     (`err.session.promotedMissing` quando ela sumiu da config);
   - resultado da busca resolve o destino, valida TUDO antes de trocar de
     matéria, só então troca (`persist; stopBridge; applyCourse`), abre a
     conversa (Livre ou de matéria) e devolve `{destination, data, sidechat?}`;
   - tutor ocupado recusa com `err.idle.switchSession`/`err.idle.openStudy`
     sem mudar nada;
   - a vaga do connect (`invalidarConnectTutor`) e o `escopoLegadoVar` só são
     zerados no sucesso (ponto do `stopBridge` fiel), nunca numa validação que
     falha. Os testes sobem o shim real em Node com invoke fake. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {parseMessage} from '../casca-real/src/i18n.mjs';
import {criarAberturaResultadoBusca, criarLeitorAlvoLateral} from '../casca-real/abrir-promovida-estudo.mjs';

const ID_LIVRE = 'mesa-free';
const CURSO_A = 'curso-a';
const CURSO_B = 'curso-b1';
const CURSO_C = 'curso-c';
const T = 1700000000000;
const MODELOS = [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek', capabilities: {input: ['text']}, variants: [{id: 'low'}, {id: 'high'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
  {id: 'gpt-5.5', providerID: 'opencode', name: 'GPT 5.5', capabilities: {input: ['text']}, variants: [], cost: [{input: 1, output: 1}], limit: {context: 400000}},
];
const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';
const UUID_SC = '33333333-3333-4333-8333-333333333333';
const SESSAO_A = `/sintetico/conversations/opencode-${UUID_A}.json`;
const SESSAO_B = `/sintetico/conversations/opencode-${UUID_B}.json`;
const SIDECHAT_ID = `sc-${UUID_SC}`;
const SIDECHAT_ARQUIVO = `${SIDECHAT_ID}.json`;
const SIDECHAT_NATIVO = `/sintetico/conversations/opencode-${UUID_SC}.json`;

function comPrazo(/** @type {Promise<any>} */ promessa, /** @type {number} */ ms, /** @type {string} */ rotulo) {
  promessa.catch(() => {});
  let timer;
  const limite = new Promise((_, rejeitar) => {
    timer = setTimeout(() => rejeitar(new Error(`tempo esgotado em ${rotulo}`)), ms);
  });
  return Promise.race([promessa, limite]).finally(() => clearTimeout(timer));
}

async function rejeitaCom(/** @type {Promise<any>} */ promessa, /** @type {string} */ texto, /** @type {string} */ rotulo) {
  let erro = null;
  try {
    await comPrazo(promessa, 1500, rotulo);
  } catch (capturado) {
    erro = capturado;
  }
  assert.ok(erro, `${rotulo}: esperava rejeição "${texto}"`);
  assert.equal(/** @type {Error} */ (erro).message, texto, `${rotulo}: mensagem fiel`);
}

async function microtarefasLogs(/** @type {number} */ voltas = 3) {
  for (let i = 0; i < voltas; i += 1) await new Promise((resolver) => setImmediate(resolver));
}

/** @param {string} id @param {{promocao?: any}} [extra] */
function registroLivre(id, {promocao = null} = {}) {
  return {
    version: 2, id, title: `Sessão ${id}`, draft: '', nativePath: `free-session:${id}`,
    materials: [], promotion: promocao, rev: 0,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

/** @param {string} cursoId */
function promocao(cursoId) {
  return {
    status: 'promoted', token: 'tok-1', folderName: 'Promovida', folderPath: '/sintetico/Promovida', parentDir: '/sintetico',
    materials: [], at: '2026-01-01T00:00:00.000Z', courseId: cursoId, courseName: 'Promovida',
    receipt: {courseId: cursoId, courseName: 'Promovida', createdAt: '2026-01-01T00:00:00.000Z'},
  };
}

/** @param {string} id */
function layoutLivre(id) {
  return {
    nativePath: `free-session:${id}`, engine: 'opencode', draft: '',
    pdfs: [], pdfRotations: {}, study: {title: '', xopp: ''},
    referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
  };
}

/** Livre com `s1` promovida e `s2` normal ativa. @param {string} cursoPromovido */
function estadoLivreComPromovida(cursoPromovido) {
  return {
    courseId: ID_LIVRE, activeCourseId: ID_LIVRE, session: 'free-session:s2',
    free: {
      activeId: 's2',
      sessions: {s2: layoutLivre('s2')},
      workspaces: {
        s1: registroLivre('s1', {promocao: promocao(cursoPromovido)}),
        s2: registroLivre('s2'),
      },
    },
    quadro: {'free:s2': {tabs: [], open: ''}},
    draft: '', study: {title: '', xopp: ''}, pdfs: [], pdfRotations: {},
    referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
  };
}

/** @param {{courseId?: string, session?: string, courseStates?: Record<string, any>}} opcoes */
function estadoDeCurso({courseId = CURSO_A, session = SESSAO_A, courseStates = {}} = {}) {
  return {
    courseId, activeCourseId: courseId, session,
    draft: '', study: {title: '', xopp: ''}, pdfs: [], pdfRotations: {},
    referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
    courseStates,
    free: {activeId: '', sessions: {}, workspaces: {}},
    quadro: {},
  };
}

/** @param {string} cursoId @param {string} sessao */
function estadoCursoComSessao(cursoId, sessao) {
  return {session: sessao, sessions: [{path: sessao, started: T, preview: `Conversa ${cursoId}`}]};
}

/** Descritor de conversa nativa (`conversations/opencode-<uuid>.json`). @param {string} uuid @param {string} cursoId */
function conversaNativa(uuid, cursoId, mensagens = []) {
  return JSON.stringify({
    schemaVersion: 1, engine: 'opencode', id: uuid, nativeSessionId: null, nativeEstablished: false,
    courseId: cursoId, started: T, preview: '', messages: mensagens,
  });
}

/** Descritor lateral em disco (`sidechats/sc-<uuid>.json`, com `claude`). */
function descritorLateral({id = SIDECHAT_ID, courseId = CURSO_B, mainSession = SESSAO_B, claude = SIDECHAT_NATIVO} = {}) {
  return JSON.stringify({
    schemaVersion: 1, id, engine: 'opencode', courseId, mainSession,
    createdAt: T, updatedAt: T + 1000, draft: '', messages: [],
    context: {mainSession, refs: [{path: '/sintetico/b1/aula.pdf', page: 1}], study: {title: '', xopp: ''}, at: T, digest: 'd', key: 'k'},
    contextDeliveredKey: '', claude, delivery: null,
  });
}

function aceitarPrompt(/** @type {any} */ args) {
  const corpo = args?.corpo ? JSON.parse(args.corpo) : {};
  return {status: 200, payload: {data: {type: 'user', id: corpo.id || 'msg_u'}}};
}

/**
 * Sobe o shim real com invoke fake configurável.
 * @param {{sufixo: string, estadoInicial: any, config?: any, estudio?: Map<string, string>,
 *   conversas?: Map<string, string>, laterais?: Map<string, string>, pdfsPorPasta?: Record<string, any[]>,
 *   tutorFake?: boolean}} cena
 */
async function subirCasca({sufixo, estadoInicial, config, estudio = new Map(), conversas = new Map(), laterais = new Map(), pdfsPorPasta = {}, tutorFake = false}) {
  let estadoJson = JSON.stringify(estadoInicial);
  let configAtual = JSON.parse(JSON.stringify(config || {courses: [{id: CURSO_B, name: 'Básico', path: '/sintetico/b1'}]}));
  /** @type {Array<[string, any]>} */
  const comandos = [];
  /** @type {Array<{area: string, level: string, msg: string}>} */
  const logs = [];
  /** @type {{comando: string, gate: Promise<void>, liberar: () => void, chegou: () => void} | null} */
  let bloqueio = null;
  const eventos = new Map();
  /** @type {any[]} */
  const http = [];
  /** @type {{promptar: (args: any) => any, lateralQuebrado: boolean, descritorLateral: string}} */
  const cena = {promptar: aceitarPrompt, lateralQuebrado: false, descritorLateral: ''};
  const descritorLateralDe = (/** @type {string} */ nome) => {
    if (cena.descritorLateral) return cena.descritorLateral;
    if (cena.lateralQuebrado) return '{ilegivel';
    return laterais.get(nome) ?? null;
  };
  const nomeSessao = typeof estadoInicial.session === 'string' ? String(estadoInicial.session).split('/').pop() || '' : '';
  const uuidSessao = /^opencode-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/.exec(nomeSessao)?.[1];
  if (uuidSessao && !conversas.has(nomeSessao)) {
    conversas.set(nomeSessao, conversaNativa(uuidSessao, String(estadoInicial.courseId || '')));
  }
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => { eventos.set(canal, fn); }}};
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      comandos.push([comando, args]);
      if (bloqueio?.comando === comando) {
        const atual = bloqueio;
        atual.chegou();
        await atual.gate;
      }
      if (comando === 'casca_desk_log') {
        logs.push({area: String(args.area || ''), level: String(args.level || ''), msg: String(args.mensagem || '')});
        return null;
      }
      if (comando === 'casca_config') {
        return {dir: '/sintetico', platform: 'darwin', estadoJson, medir: false, pdf: null, livre: false,
          tutorFake, tutorReal: false, tutorBinario: tutorFake ? '/fake/opencode' : '', capturarDisponivel: false, systemLocale: 'pt-BR'};
      }
      if (comando === 'casca_config_ler') return {existe: true, config: JSON.parse(JSON.stringify(configAtual)), vault_existe: false};
      if (comando === 'casca_config_gravar') { configAtual = JSON.parse(args.configJson); return {ok: true}; }
      if (comando === 'casca_conversa_ler') return conversas.get(String(args.nome || '')) ?? null;
      if (comando === 'casca_legado_listar') {
        if (String(args.pasta || '') !== 'conversations') return [];
        return [...conversas.keys()].filter((nome) => /^(?:claude|opencode)-[0-9a-f-]{36}\.json$/.test(nome)).map((nome) => `conversations/${nome}`);
      }
      if (comando === 'casca_legado_ler') {
        const rel = String(args.relativo || '');
        return rel.startsWith('conversations/') ? (conversas.get(rel.slice('conversations/'.length)) ?? null) : null;
      }
      if (comando === 'casca_conversa_gravar') {
        conversas.set(String(args.nome || ''), String(args.texto || ''));
        return `/sintetico/conversations/${String(args.nome || '')}`;
      }
      if (comando === 'casca_conversa_turno_ler') return null;
      if (comando === 'casca_conversa_turno_remover') return true;
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_gravar_estado') { estadoJson = args.estadoJson; return null; }
      if (comando === 'casca_estudo_ler') return estudio.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudio.set(args.nome, args.texto); return null; }
      if (comando === 'casca_estudo_quarentenar') return null;
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      if (comando === 'casca_listar_pdfs') return pdfsPorPasta[String(args.dir || '')] || [];
      if (comando === 'casca_curso_pdfs_listar') return [];
      if (comando === 'casca_curso_notas_listar') return [];
      if (comando === 'casca_livros_listar') return [];
      if (comando === 'casca_livro_referencia_existe') return false;
      if (comando === 'casca_stat_simples') return {tamanho: 10, mtimeMs: 0, ehArquivo: true};
      if (comando === 'casca_ggb_cache_ler') return '';
      if (comando === 'casca_ggb_cache_gravar') return null;
      if (comando === 'casca_ggb_guardados_ler') return [];
      if (comando === 'casca_ggb_guardados_gravar') return null;
      if (comando === 'casca_atividade_doc_gravar') return null;
      if (comando === 'casca_lateral_listar') return [...laterais.keys()].sort();
      if (comando === 'casca_lateral_ler') return descritorLateralDe(String(args.nome || ''));
      if (comando === 'casca_lateral_gravar') { laterais.set(String(args.nome || ''), String(args.texto || '')); return null; }
      if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
      if (comando === 'casca_tutor_sse_abrir') return null;
      if (comando === 'casca_tutor_parar') return null;
      if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
      if (comando === 'casca_tutor_pasta_conversa') return `/sintetico/runtime/opencode-workspaces/${String(args.id || '')}`;
      if (comando === 'casca_zen_ao_vivo') return [];
      if (comando === 'registrar_log') return null;
      if (comando === 'casca_tutor_http') {
        const {metodo, rota} = args;
        http.push(args);
        if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: (args.corpo ? JSON.parse(args.corpo).id : '') || 'ses_teste'}}};
        if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: {data: MODELOS}};
        if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {providerID: 'opencode', id: 'deepseek-v4.1-flash-free'}}};
        if (metodo === 'GET' && rota.includes('/message')) return {status: 200, payload: {data: []}};
        if (metodo === 'POST' && rota.endsWith('/prompt')) return cena.promptar(args);
        if (metodo === 'POST' && rota.endsWith('/model')) return {status: 204, payload: null};
        if (metodo === 'POST' && rota.endsWith('/compact')) return {status: 200, payload: {data: {type: 'compaction', id: 'msg_c', sessionID: 'ses_teste'}}};
        if (metodo === 'POST' && String(rota).includes('/interrupt')) return {status: 200, payload: null};
        if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
        if (metodo === 'PUT' && rota.startsWith('/api/experimental/')) return {status: 204, payload: null};
        if (metodo === 'DELETE' && rota.startsWith('/api/experimental/')) return {status: 204, payload: null};
        return {status: 404, payload: null};
      }
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?livre-promovida-estudo-${sufixo}`);
  const desk = globalThis.window.desk;
  return {
    http, desk,
    comandos,
    cena,
    logs,
    limparLogs: () => { logs.length = 0; },
    estadoAtual: () => JSON.parse(estadoJson),
    emitirSse(/** @type {string} */ tipo, /** @type {Record<string, unknown>} */ dados) {
      eventos.get('casca-tutor-sse')?.({payload: {type: tipo, data: dados}});
    },
    bloquear(/** @type {string} */ comando) {
      let liberarGate = () => {};
      let chegou = () => {};
      const gate = new Promise((resolver) => { liberarGate = resolver; });
      const chegada = new Promise((resolver) => { chegou = resolver; });
      bloqueio = {comando, gate, chegou, liberar: () => { if (bloqueio?.comando === comando) bloqueio = null; liberarGate(); }};
      return {liberar: () => bloqueio?.comando === comando ? bloqueio.liberar() : liberarGate(), chegada: () => chegada};
    },
  };
}

const CONFIG_DUAS = {courses: [{id: CURSO_A, name: 'Matéria A', path: '/sintetico/a'}, {id: CURSO_B, name: 'Matéria B', path: '/sintetico/b1'}]};
const ITEM_A = {question: 'Qual a questão da matéria A?', attempt: '', difficulty: '', ref: {name: 'aula.pdf', page: 1, path: '/sintetico/a/aula.pdf'}};
const ITEM_B = {question: 'Qual a questão da matéria B?', attempt: '', difficulty: '', ref: {name: 'aula.pdf', page: 1, path: '/sintetico/b1/aula.pdf'}};
const ITEM_SEM_PDF = {question: 'Questão sem PDF na biblioteca?', attempt: '', difficulty: '', ref: {name: 'sumiu.pdf', page: 1, path: '/sintetico/b1/sumiu.pdf'}};

test('abrir conversa Livre promovida leva à matéria de destino', async () => {
  const casca = await subirCasca({sufixo: 'promovida', estadoInicial: estadoLivreComPromovida(CURSO_B)});
  await casca.desk.init();
  const carga = await comPrazo(casca.desk.openSession('free-session:s1'), 1500, 'openSession promovida');
  assert.equal(carga.courseId, CURSO_B, 'a conversa promovida abre na matéria de destino');
  assert.equal(casca.estadoAtual().courseId, CURSO_B, 'a troca foi persistida');
});

test('conversa Livre promovida para matéria inexistente dá err.session.promotedMissing e não muda nada', async () => {
  const casca = await subirCasca({sufixo: 'promovida-sumiu', estadoInicial: estadoLivreComPromovida('curso-que-sumiu')});
  await casca.desk.init();
  const antes = JSON.stringify(casca.estadoAtual());
  const gravacoesAntes = casca.comandos.filter(([c]) => c === 'casca_gravar_estado').length;
  await rejeitaCom(casca.desk.openSession('free-session:s1'), 'Esta sessão já foi promovida para uma matéria que não está configurada.', 'promovida sem matéria');
  assert.equal(JSON.stringify(casca.estadoAtual()), antes, 'estado intacto depois da recusa');
  assert.equal(casca.comandos.filter(([c]) => c === 'casca_gravar_estado').length, gravacoesAntes, 'nenhuma gravação de estado');
});

test('logs 1.5.3 motivos: abrir conversa Livre promovida grava tutor/info abrir conversa promovida (session-library-host.cjs:73; tutor-bridge-host.cjs:105)', async () => {
  const casca = await subirCasca({sufixo: 'log-promovida', estadoInicial: estadoLivreComPromovida(CURSO_B)});
  await casca.desk.init();
  casca.limparLogs();
  const carga = await comPrazo(casca.desk.openSession('free-session:s1'), 1500, 'openSession promovida com log');
  assert.equal(carga.courseId, CURSO_B);
  await microtarefasLogs();
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'tutor'), [
    {area: 'tutor', level: 'info', msg: 'Ponte do tutor parada: abrir conversa promovida'},
  ]);
});

test('logs 1.5.3 motivos: abrir resultado de estudo de outra matéria grava tutor/info abrir resultado de estudo (study-host.cjs:79; tutor-bridge-host.cjs:105)', async () => {
  const estudio = new Map([['review.json', JSON.stringify({[CURSO_A]: [ITEM_A], [CURSO_B]: [ITEM_B]})]]);
  const casca = await subirCasca({
    sufixo: 'log-resultado-estudo',
    estadoInicial: estadoDeCurso({courseId: CURSO_A, session: SESSAO_A, courseStates: {
      [CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A), [CURSO_B]: estadoCursoComSessao(CURSO_B, SESSAO_B),
    }}),
    config: CONFIG_DUAS, estudio,
    pdfsPorPasta: {'/sintetico/a': [{name: 'aula.pdf', path: '/sintetico/a/aula.pdf'}]},
  });
  await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'questão da matéria A'});
  const hit = busca.hits.find((/** @type {any} */ h) => h.id.startsWith('rv:'));
  assert.ok(hit);
  await comPrazo(casca.desk.switchCourse(CURSO_B), 1500, 'troca para B');
  casca.limparLogs();
  const aberto = await comPrazo(casca.desk.studySearchOpen({id: hit.id}), 2000, 'abrir resultado de estudo com log');
  assert.equal(aberto.destination.courseId, CURSO_A);
  await microtarefasLogs();
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'tutor'), [
    {area: 'tutor', level: 'info', msg: 'Ponte do tutor parada: abrir resultado de estudo'},
  ]);
});

test('logs 1.5.3 motivos: library-chat-open de outra matéria grava abrir conversa de outra matéria e depois abrir conversa da matéria (session-library-host.cjs:99,87)', async () => {
  const conversas = new Map([
    [`opencode-${UUID_A}.json`, conversaNativa(UUID_A, CURSO_A)],
    [`opencode-${UUID_B}.json`, conversaNativa(UUID_B, CURSO_B)],
  ]);
  const casca = await subirCasca({
    sufixo: 'log-library-outra-materia',
    estadoInicial: estadoDeCurso({courseId: CURSO_A, session: SESSAO_A, courseStates: {
      [CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A),
      [CURSO_B]: estadoCursoComSessao(CURSO_B, SESSAO_B),
    }}),
    config: CONFIG_DUAS, conversas, tutorFake: true,
  });
  await casca.desk.init();
  const linhas = await casca.desk.libraryChats();
  const alvo = linhas.find((/** @type {any} */ linha) => linha.courseId === CURSO_B);
  assert.ok(alvo, `autorizada da matéria B na biblioteca: ${JSON.stringify(linhas)}`);
  casca.limparLogs();
  const carga = await comPrazo(casca.desk.libraryChatOpen(alvo.id), 4000, 'libraryChatOpen de outra matéria com log');
  assert.equal(carga.session, SESSAO_B);
  assert.equal(casca.estadoAtual().courseId, CURSO_B);
  await microtarefasLogs();
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'tutor'), [
    {area: 'tutor', level: 'info', msg: 'Ponte do tutor parada: abrir conversa de outra matéria'},
    {area: 'tutor', level: 'info', msg: 'Ponte do tutor parada: abrir conversa da matéria'},
  ]);
});

test('logs 1.5.3 motivos: library-chat-open de outra matéria para conversa Livre grava abrir conversa de outra matéria e abrir conversa da aba Livre (session-library-host.cjs:99,79)', async () => {
  const estado = estadoDeCurso({
    courseId: CURSO_A, session: SESSAO_A,
    courseStates: {[CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A)},
  });
  estado.free = {
    activeId: 's2',
    sessions: {s2: layoutLivre('s2'), s3: layoutLivre('s3')},
    workspaces: {
      s2: {...registroLivre('s2'), title: 'Livre atual'},
      s3: {...registroLivre('s3'), title: 'Livre alvo'},
    },
  };
  const conversas = new Map([[`opencode-${UUID_A}.json`, conversaNativa(UUID_A, CURSO_A)]]);
  const casca = await subirCasca({
    sufixo: 'log-library-livre', estadoInicial: estado, config: CONFIG_DUAS, conversas, tutorFake: true,
  });
  await casca.desk.init();
  const linhas = await casca.desk.libraryChats();
  const alvo = linhas.find((/** @type {any} */ linha) => linha.courseId === ID_LIVRE && linha.title === 'Livre alvo');
  assert.ok(alvo, `autorizada Livre alvo na biblioteca: ${JSON.stringify(linhas)}`);
  casca.limparLogs();
  const carga = await comPrazo(casca.desk.libraryChatOpen(alvo.id), 4000, 'libraryChatOpen de outra matéria para Livre');
  assert.equal(carga.courseId, ID_LIVRE);
  await microtarefasLogs();
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'tutor'), [
    {area: 'tutor', level: 'info', msg: 'Ponte do tutor parada: abrir conversa de outra matéria'},
    {area: 'tutor', level: 'info', msg: 'Ponte do tutor parada: abrir conversa da aba Livre'},
  ]);
});

test('tutor ocupado recusa abrir resultado de estudo (err.idle.openStudy) sem mudar nada; o fim do turno libera', async () => {
  const estudio = new Map([['review.json', JSON.stringify({[CURSO_A]: [ITEM_A], [CURSO_B]: [ITEM_B]})]]);
  const casca = await subirCasca({
    sufixo: 'ocupado-estudo', estadoInicial: estadoDeCurso({courseId: CURSO_A, session: SESSAO_A, courseStates: {[CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A)}}),
    config: CONFIG_DUAS, estudio, tutorFake: true, pdfsPorPasta: {'/sintetico/a': [{name: 'aula.pdf', path: '/sintetico/a/aula.pdf'}]},
  });
  await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'questão da matéria A'});
  const hit = busca.hits.find((/** @type {any} */ h) => h.id.startsWith('rv:'));
  assert.ok(hit, 'achou o item do Caderno');
  await casca.desk.connect('id-ocupado-estudo');
  assert.deepEqual(await casca.desk.prompt({text: 'Abre o turno.', attemptId: 't-ocupado'}), {streaming: true});
  const antes = JSON.stringify(casca.estadoAtual());
  await rejeitaCom(casca.desk.studySearchOpen({id: hit.id}), 'Pare a resposta antes de abrir outro estudo.', 'study-search-open com turno aberto');
  assert.equal(JSON.stringify(casca.estadoAtual()), antes, 'matéria/sessão intactas com o tutor ocupado');
  casca.emitirSse('session.execution.succeeded', {sessionID: 'ses_teste'});
  const aberto = await comPrazo(casca.desk.studySearchOpen({id: hit.id}), 2000, 'study-search-open depois do turno');
  assert.equal(aberto.data.courseId, CURSO_A);
  assert.equal(aberto.destination.kind, 'review');
});

test('tutor ocupado recusa abrir conversa Livre promovida (err.idle.switchSession) sem mudar nada; o fim do turno libera', async () => {
  const casca = await subirCasca({sufixo: 'ocupado-promovida', estadoInicial: estadoLivreComPromovida(CURSO_B), tutorFake: true});
  await casca.desk.init();
  await casca.desk.connect('id-ocupado-promovida');
  assert.deepEqual(await casca.desk.prompt({text: 'Abre o turno.', attemptId: 't-ocupado-livre'}), {streaming: true});
  const antes = JSON.stringify(casca.estadoAtual());
  await rejeitaCom(casca.desk.openSession('free-session:s1'), 'Pare a resposta antes de trocar de sessão.', 'promovida com turno aberto');
  assert.equal(JSON.stringify(casca.estadoAtual()), antes, 'Livre intacta com o tutor ocupado');
  /* O fim só vale quando vem da sessão que está respondendo. */
  const {rota} = casca.http.find((/** @type {any} */ a) => a.metodo === 'POST' && a.rota.endsWith('/prompt'));
  casca.emitirSse('session.execution.succeeded', {sessionID: rota.split('/')[3]});
  const carga = await comPrazo(casca.desk.openSession('free-session:s1'), 2000, 'openSession promovida depois do turno');
  assert.equal(carga.courseId, CURSO_B);
});

test('resultado de outra matéria troca de matéria antes de abrir', async () => {
  const estudio = new Map([['review.json', JSON.stringify({[CURSO_A]: [ITEM_A], [CURSO_B]: [ITEM_B]})]]);
  const casca = await subirCasca({
    sufixo: 'outra-materia', estadoInicial: estadoDeCurso({courseId: CURSO_A, session: SESSAO_A, courseStates: {
      [CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A), [CURSO_B]: estadoCursoComSessao(CURSO_B, SESSAO_B),
    }}),
    config: CONFIG_DUAS, estudio,
    pdfsPorPasta: {'/sintetico/a': [{name: 'aula.pdf', path: '/sintetico/a/aula.pdf'}]},
  });
  await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'questão da matéria A'});
  const hit = busca.hits.find((/** @type {any} */ h) => h.id.startsWith('rv:'));
  assert.ok(hit);
  await comPrazo(casca.desk.switchCourse(CURSO_B), 1500, 'troca para a matéria B');
  assert.equal(casca.estadoAtual().courseId, CURSO_B);
  const aberto = await comPrazo(casca.desk.studySearchOpen({id: hit.id}), 2000, 'abrir resultado de outra matéria');
  assert.equal(aberto.destination.courseId, CURSO_A, 'destino é da matéria A');
  assert.equal(aberto.data.courseId, CURSO_A, 'a mesa foi para a matéria do resultado');
  assert.equal(casca.estadoAtual().courseId, CURSO_A, 'a troca foi persistida');
  assert.ok(!aberto.destination.unavailable, 'PDF da biblioteca da matéria A está autorizado');
});

test('resultado de matéria removida da config falha com unauthorized sem mudar nada', async () => {
  const estudio = new Map([['review.json', JSON.stringify({[CURSO_A]: [ITEM_A], [CURSO_B]: [ITEM_B]})]]);
  const casca = await subirCasca({
    sufixo: 'curso-unset', estadoInicial: estadoDeCurso({courseId: CURSO_A, session: SESSAO_A, courseStates: {
      [CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A), [CURSO_B]: estadoCursoComSessao(CURSO_B, SESSAO_B),
    }}),
    config: CONFIG_DUAS, estudio,
  });
  const dados = await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'questão da matéria A'});
  const hit = busca.hits.find((/** @type {any} */ h) => h.id.startsWith('rv:'));
  assert.ok(hit);
  await comPrazo(casca.desk.switchCourse(CURSO_B), 1500, 'troca para a matéria B');
  const configSemA = {...dados.config, courses: dados.config.courses.filter((/** @type {any} */ c) => c.id !== CURSO_A)};
  await comPrazo(casca.desk.saveConfig(configSemA), 1500, 'remover a matéria A da config');
  const antes = JSON.stringify(casca.estadoAtual());
  const gravacoesAntes = casca.comandos.filter(([c]) => c === 'casca_gravar_estado').length;
  /* 1.5.3: `search.cjs:406-420` (`resolve` de `rv:` confere a matéria na config)
     devolve `search.error.unauthorized`; `study-host.cjs:31` lança antes de validar. */
  await rejeitaCom(casca.desk.studySearchOpen({id: hit.id}), 'O resultado saiu da biblioteca autorizada.', 'unauthorized');
  assert.equal(JSON.stringify(casca.estadoAtual()), antes, 'estado intacto');
  assert.equal(casca.comandos.filter(([c]) => c === 'casca_gravar_estado').length, gravacoesAntes, 'nenhuma gravação');
});

test('review com PDF fora da biblioteca marca destination.unavailable sem erro e sem trocar a matéria', async () => {
  const estudio = new Map([['review.json', JSON.stringify({[CURSO_B]: [ITEM_SEM_PDF]})]]);
  const casca = await subirCasca({
    sufixo: 'unavailable', estadoInicial: estadoDeCurso({courseId: CURSO_B, session: SESSAO_B, courseStates: {
      [CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A), [CURSO_B]: estadoCursoComSessao(CURSO_B, SESSAO_B),
    }}),
    config: CONFIG_DUAS, estudio,
  });
  await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'sem PDF na biblioteca'});
  const hit = busca.hits.find((/** @type {any} */ h) => h.id.startsWith('rv:'));
  assert.ok(hit);
  const aberto = await comPrazo(casca.desk.studySearchOpen({id: hit.id}), 2000, 'abrir review indisponível');
  assert.equal(aberto.destination.unavailable, true, 'o PDF sumiu da biblioteca: destino marcado indisponível');
  assert.equal(aberto.data.courseId, CURSO_B);
});

test('sidechat de outra matéria (real, ≠ curso-b1) troca de matéria, abre a conversa principal e devolve o sidechat', async () => {
  const SESSAO_C = `/sintetico/conversations/opencode-55555555-5555-4555-8555-555555555555.json`;
  const conversas = new Map([
    [`opencode-${UUID_A}.json`, conversaNativa(UUID_A, CURSO_A)],
    [`opencode-55555555-5555-4555-8555-555555555555.json`, conversaNativa('55555555-5555-4555-8555-555555555555', CURSO_C)],
    [`opencode-${UUID_SC}.json`, conversaNativa(UUID_SC, CURSO_A, [
      {role: 'user', content: [{type: 'text', text: '[Contexto do chat lateral]\nresumo do principal\n[Fim do contexto do chat lateral]\n\nPergunta sobre telescópios orbitais'}]},
      {role: 'assistant', content: [{type: 'text', text: 'Resposta sobre telescópios orbitais'}]},
    ])],
  ]);
  const laterais = new Map([[SIDECHAT_ARQUIVO, descritorLateral({courseId: CURSO_A, mainSession: SESSAO_A, claude: SIDECHAT_NATIVO})]]);
  const casca = await subirCasca({
    sufixo: 'sidechat', estadoInicial: estadoDeCurso({courseId: CURSO_C, session: SESSAO_C, courseStates: {
      [CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A), [CURSO_C]: estadoCursoComSessao(CURSO_C, SESSAO_C),
    }}),
    config: {courses: [{id: CURSO_A, name: 'Matéria A', path: '/sintetico/a'}, {id: CURSO_C, name: 'Matéria C', path: '/sintetico/c'}]},
    conversas, laterais, tutorFake: true,
  });
  await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'telescópios orbitais'});
  const hit = busca.hits.find((/** @type {any} */ h) => h.source === 'lateral');
  assert.ok(hit, 'a busca acha a fala do chat lateral');
  assert.ok(!busca.hits.some((/** @type {any} */ h) => /resumo do principal/.test(h.snippet)), 'o envelope de contexto não entra no índice');
  const aberto = await comPrazo(casca.desk.studySearchOpen({id: hit.id}), 3000, 'abrir sidechat');
  assert.equal(aberto.destination.kind, 'sidechat');
  assert.equal(aberto.data.courseId, CURSO_A, 'foi para a matéria do chat lateral');
  assert.equal(aberto.data.session, SESSAO_A, 'abriu a conversa principal do chat lateral');
  assert.equal(aberto.sidechat?.id, SIDECHAT_ID, 'devolveu o sidechat lido');
  assert.equal(aberto.sidechat?.engine, 'opencode');
});

/* ---- Correção 1: o curso do chat lateral é a matéria corrente viva ---- */

test('lateral aberto em matéria real grava o courseId dessa matéria no descritor', async () => {
  const conversas = new Map([[`opencode-${UUID_A}.json`, conversaNativa(UUID_A, CURSO_A)]]);
  const laterais = new Map();
  const casca = await subirCasca({
    sufixo: 'lateral-grava', estadoInicial: estadoDeCurso({courseId: CURSO_A, session: SESSAO_A, courseStates: {
      [CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A),
    }}),
    config: CONFIG_DUAS, conversas, laterais, tutorFake: true,
  });
  await casca.desk.init();
  const aberto = await comPrazo(casca.desk.sidechatOpen({refs: []}), 2500, 'sidechatOpen em matéria real');
  assert.ok(aberto?.id, 'abriu o lateral');
  const descritor = JSON.parse(String(laterais.get(`${aberto.id}.json`) || '{}'));
  assert.equal(descritor.courseId, CURSO_A, 'descritor lateral grava a matéria real, não curso-b1');
  const nativo = JSON.parse(conversas.get(`opencode-${UUID_B}.json`) || 'null')
    || JSON.parse([...conversas.entries()].find(([nome]) => nome !== `opencode-${UUID_A}.json`)?.[1] || '{}');
  assert.equal(nativo.courseId, CURSO_A, 'a conversa nativa do lateral nasce com a matéria real');
  assert.match(String(descritor.context?.digest || ''), /Matéria A/, 'o bloco de estudo do lateral cita o nome da matéria corrente');
});

test('descritor da 1.5.3 com matéria real e mesma conversa é lido sem erro', async () => {
  const conversas = new Map([
    [`opencode-${UUID_A}.json`, conversaNativa(UUID_A, CURSO_A)],
    [`opencode-${UUID_SC}.json`, conversaNativa(UUID_SC, CURSO_A, [
      {role: 'assistant', content: [{type: 'text', text: 'Fala do lateral na matéria real'}]},
    ])],
  ]);
  const laterais = new Map([[SIDECHAT_ARQUIVO, descritorLateral({courseId: CURSO_A, mainSession: SESSAO_A, claude: SIDECHAT_NATIVO})]]);
  const casca = await subirCasca({
    sufixo: 'lateral-le-153', estadoInicial: estadoDeCurso({courseId: CURSO_A, session: SESSAO_A, courseStates: {
      [CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A),
    }}),
    config: CONFIG_DUAS, conversas, laterais, tutorFake: true,
  });
  await casca.desk.init();
  const lido = await comPrazo(casca.desk.sidechatRead({id: SIDECHAT_ID}), 2500, 'sidechatRead da 1.5.3');
  assert.equal(lido?.id, SIDECHAT_ID, 'lateral da 1.5.3 na matéria real é lido');
  assert.equal(lido?.engine, 'opencode');
});

test('descritor de OUTRA matéria continua recusado com err.sidechat.wrongSession', async () => {
  const conversas = new Map([
    [`opencode-${UUID_A}.json`, conversaNativa(UUID_A, CURSO_A)],
    [`opencode-${UUID_SC}.json`, conversaNativa(UUID_SC, CURSO_B, [
      {role: 'assistant', content: [{type: 'text', text: 'Fala do lateral de outra matéria'}]},
    ])],
  ]);
  const laterais = new Map([[SIDECHAT_ARQUIVO, descritorLateral({courseId: CURSO_B, mainSession: SESSAO_A, claude: SIDECHAT_NATIVO})]]);
  const casca = await subirCasca({
    sufixo: 'lateral-outra-materia', estadoInicial: estadoDeCurso({courseId: CURSO_A, session: SESSAO_A, courseStates: {
      [CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A),
    }}),
    config: CONFIG_DUAS, conversas, laterais, tutorFake: true,
  });
  await casca.desk.init();
  let erro = null;
  try {
    await comPrazo(casca.desk.sidechatRead({id: SIDECHAT_ID}), 2500, 'sidechatRead de outra matéria');
  } catch (capturado) {
    erro = capturado;
  }
  assert.ok(erro, 'descritor de outra matéria recusa');
  assert.deepEqual(parseMessage(/** @type {Error} */ (erro).message), {key: 'err.sidechat.wrongSession', args: {}});
});

test('lateral na Livre: courseName vazio e o courseId da Livre no descritor', async () => {
  const laterais = new Map();
  const casca = await subirCasca({
    sufixo: 'lateral-livre', estadoInicial: estadoLivreComPromovida(CURSO_B), laterais, tutorFake: true,
  });
  await casca.desk.init();
  const aberto = await comPrazo(casca.desk.sidechatOpen({refs: []}), 2500, 'sidechatOpen na Livre');
  assert.ok(aberto?.id, 'abriu o lateral na Livre');
  const descritor = JSON.parse(String(laterais.get(`${aberto.id}.json`) || '{}'));
  assert.equal(descritor.courseId, ID_LIVRE, 'na Livre o descritor grava o id da Livre (mesa-free)');
  const digest = String(descritor.context?.digest || '');
  assert.ok(!digest.includes('- matéria:'), 'na Livre o bloco de estudo não cita matéria (courseName vazio)');
  assert.ok(!digest.includes('Estudo (B.1)'), 'na Livre o nome sintético não vaza para o lateral');
});

test('passividade usa a matéria corrente viva: dispensa vale na matéria real e recusa em outra', async () => {
  const casca = await subirCasca({
    sufixo: 'passividade', estadoInicial: estadoDeCurso({courseId: CURSO_A, session: SESSAO_A, courseStates: {
      [CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A),
    }}),
    config: CONFIG_DUAS,
  });
  await casca.desk.init();
  const errada = await casca.desk.passivityDismiss({courseId: CURSO_B, session: SESSAO_A, redo: false});
  assert.equal(errada.ok, false, 'matéria errada recusa');
  const certa = await casca.desk.passivityDismiss({courseId: CURSO_A, session: SESSAO_A, redo: false});
  assert.equal(certa.ok, true, 'a matéria real corrente é aceita (passivity-host.cjs:33-40, live.courseId)');
});

test('sidechat com conversa principal não autorizada falha com err.studyhost.sessionGone sem mudar nada', async () => {
  const conversas = new Map([
    [`opencode-${UUID_A}.json`, conversaNativa(UUID_A, CURSO_A)],
    [`opencode-${UUID_SC}.json`, conversaNativa(UUID_SC, CURSO_B, [
      {role: 'assistant', content: [{type: 'text', text: 'Fala sobre microscópios perdidos'}]},
    ])],
  ]);
  const principalSumida = `/sintetico/conversations/opencode-44444444-4444-4444-8444-444444444444.json`;
  const laterais = new Map([[SIDECHAT_ARQUIVO, descritorLateral({courseId: CURSO_B, mainSession: principalSumida, claude: SIDECHAT_NATIVO})]]);
  const casca = await subirCasca({
    sufixo: 'session-gone', estadoInicial: estadoDeCurso({courseId: CURSO_A, session: SESSAO_A, courseStates: {
      [CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A), [CURSO_B]: estadoCursoComSessao(CURSO_B, SESSAO_B),
    }}),
    config: CONFIG_DUAS, conversas, laterais,
  });
  await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'microscópios perdidos'});
  const hit = busca.hits.find((/** @type {any} */ h) => h.source === 'lateral');
  assert.ok(hit);
  const antes = JSON.stringify(casca.estadoAtual());
  await rejeitaCom(casca.desk.studySearchOpen({id: hit.id}), 'A sessão não está disponível nesta matéria.', 'sessionGone');
  assert.equal(JSON.stringify(casca.estadoAtual()), antes, 'não trocou de matéria');
});

test('sidechat com descritor ilegível falha com unauthorized sem mudar nada', async () => {
  const conversas = new Map([
    [`opencode-${UUID_A}.json`, conversaNativa(UUID_A, CURSO_A)],
    [`opencode-${UUID_SC}.json`, conversaNativa(UUID_SC, CURSO_B, [
      {role: 'assistant', content: [{type: 'text', text: 'Fala sobre binóculos quebrados'}]},
    ])],
  ]);
  const laterais = new Map([[SIDECHAT_ARQUIVO, descritorLateral({courseId: CURSO_B, mainSession: SESSAO_B, claude: SIDECHAT_NATIVO})]]);
  const casca = await subirCasca({
    sufixo: 'side-unreadable', estadoInicial: estadoDeCurso({courseId: CURSO_A, session: SESSAO_A, courseStates: {
      [CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A), [CURSO_B]: estadoCursoComSessao(CURSO_B, SESSAO_B),
    }}),
    config: CONFIG_DUAS, conversas, laterais,
  });
  await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'binóculos quebrados'});
  const hit = busca.hits.find((/** @type {any} */ h) => h.source === 'lateral');
  assert.ok(hit);
  casca.cena.lateralQuebrado = true;
  const antes = JSON.stringify(casca.estadoAtual());
  /* 1.5.3: descritor que não abre fica fora de `sidechatRecords`
     (`search-sources.cjs:184-189`) e `resolve` devolve `search.error.unauthorized`
     (`search.cjs:421-458`); `study-host.cjs:31` lança antes de validar. */
  await rejeitaCom(casca.desk.studySearchOpen({id: hit.id}), 'O resultado saiu da biblioteca autorizada.', 'unauthorized');
  assert.equal(JSON.stringify(casca.estadoAtual()), antes, 'não trocou de matéria');
});

test('conversa de matéria removida depois da busca falha com err.studyhost.courseUnset sem mudar nada', async () => {
  /* 1.5.3: `resolve` acha a conversa pelo descritor mesmo fora da config
     (`search.cjs:421-453`); `study-host.cjs:62` recusa com `courseUnset`. */
  const conversas = new Map([
    [`opencode-${UUID_A}.json`, conversaNativa(UUID_A, CURSO_A, [
      {role: 'user', content: [{type: 'text', text: 'Fala sobre transformada de Laplace na matéria A'}]},
    ])],
  ]);
  const casca = await subirCasca({
    sufixo: 'cv-curso-unset', estadoInicial: estadoDeCurso({courseId: CURSO_A, session: SESSAO_A, courseStates: {
      [CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A), [CURSO_B]: estadoCursoComSessao(CURSO_B, SESSAO_B),
    }}),
    config: CONFIG_DUAS, conversas,
  });
  const dados = await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'transformada de Laplace'});
  const hit = busca.hits.find((/** @type {any} */ h) => h.source === 'conversa' && h.id.startsWith('cv:'));
  assert.ok(hit, 'achou a conversa da matéria A');
  assert.equal(hit.courseId, CURSO_A);
  await comPrazo(casca.desk.switchCourse(CURSO_B), 1500, 'troca para a matéria B');
  const configSemA = {...dados.config, courses: dados.config.courses.filter((/** @type {any} */ c) => c.id !== CURSO_A)};
  await comPrazo(casca.desk.saveConfig(configSemA), 1500, 'remover a matéria A da config');
  const antes = JSON.stringify(casca.estadoAtual());
  const gravacoesAntes = casca.comandos.filter(([c]) => c === 'casca_gravar_estado').length;
  await rejeitaCom(casca.desk.studySearchOpen({id: hit.id}), 'A matéria deste estudo não está configurada.', 'courseUnset da conversa');
  assert.equal(JSON.stringify(casca.estadoAtual()), antes, 'estado intacto');
  assert.equal(casca.comandos.filter(([c]) => c === 'casca_gravar_estado').length, gravacoesAntes, 'nenhuma gravação');
});

test('descritor lateral sem mainSession depois da busca falha com err.studyhost.sideUnreadable sem mudar nada', async () => {
  /* 1.5.3: `sidechatRecords` aceita o descritor por schemaVersion/engine
     (`search-sources.cjs:184-189`), então `resolve` o acha; `study-host.cjs:8-18`
     relê o arquivo e recusa sem `mainSession`. */
  const conversas = new Map([
    [`opencode-${UUID_A}.json`, conversaNativa(UUID_A, CURSO_A)],
    [`opencode-${UUID_SC}.json`, conversaNativa(UUID_SC, CURSO_B, [
      {role: 'assistant', content: [{type: 'text', text: 'Fala sobre bússolas magnéticas'}]},
    ])],
  ]);
  const laterais = new Map([[SIDECHAT_ARQUIVO, descritorLateral({courseId: CURSO_B, mainSession: SESSAO_B, claude: SIDECHAT_NATIVO})]]);
  const casca = await subirCasca({
    sufixo: 'side-sem-main', estadoInicial: estadoDeCurso({courseId: CURSO_A, session: SESSAO_A, courseStates: {
      [CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A), [CURSO_B]: estadoCursoComSessao(CURSO_B, SESSAO_B),
    }}),
    config: CONFIG_DUAS, conversas, laterais,
  });
  await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'bússolas magnéticas'});
  const hit = busca.hits.find((/** @type {any} */ h) => h.source === 'lateral');
  assert.ok(hit);
  const semMain = JSON.parse(laterais.get(SIDECHAT_ARQUIVO) || '{}');
  delete semMain.mainSession;
  laterais.set(SIDECHAT_ARQUIVO, JSON.stringify(semMain));
  const antes = JSON.stringify(casca.estadoAtual());
  await rejeitaCom(casca.desk.studySearchOpen({id: hit.id}), 'Esta conversa à parte está ilegível; o arquivo foi preservado.', 'sideUnreadable');
  assert.equal(JSON.stringify(casca.estadoAtual()), antes, 'estado intacto');
});

test('connect em voo não é cancelado quando a validação do resultado falha', async () => {
  const estudio = new Map([['review.json', JSON.stringify({[CURSO_A]: [ITEM_A], [CURSO_B]: [ITEM_B]})]]);
  const casca = await subirCasca({
    sufixo: 'voo-falha', estadoInicial: estadoDeCurso({courseId: CURSO_A, session: SESSAO_A, courseStates: {
      [CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A), [CURSO_B]: estadoCursoComSessao(CURSO_B, SESSAO_B),
    }}),
    config: CONFIG_DUAS, estudio, tutorFake: true,
  });
  const dados = await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'questão da matéria A'});
  const hit = busca.hits.find((/** @type {any} */ h) => h.id.startsWith('rv:'));
  assert.ok(hit);
  await comPrazo(casca.desk.switchCourse(CURSO_B), 1500, 'troca para a matéria B');
  const configSemA = {...dados.config, courses: dados.config.courses.filter((/** @type {any} */ c) => c.id !== CURSO_A)};
  await comPrazo(casca.desk.saveConfig(configSemA), 1500, 'remover a matéria A da config');
  const trava = casca.bloquear('casca_tutor_subir');
  const voo = casca.desk.connect('id-voo-falha');
  await comPrazo(trava.chegada(), 1000, 'connect em voo');
  /* 1.5.3: `search.cjs:406-420` devolve `search.error.unauthorized`;
     `study-host.cjs:31` lança antes de validar e o connect em voo segue. */
  await rejeitaCom(casca.desk.studySearchOpen({id: hit.id}), 'O resultado saiu da biblioteca autorizada.', 'unauthorized com connect em voo');
  trava.liberar();
  const carga = await comPrazo(voo, 2000, 'connect segue depois da validação falha');
  assert.ok(carga && typeof carga.session === 'string', 'o connect em voo não foi cancelado pela validação que falhou');
});

test('connect em voo é cancelado no sucesso da troca de matéria', async () => {
  const estudio = new Map([['review.json', JSON.stringify({[CURSO_A]: [ITEM_A], [CURSO_B]: [ITEM_B]})]]);
  const casca = await subirCasca({
    sufixo: 'voo-sucesso', estadoInicial: estadoDeCurso({courseId: CURSO_A, session: SESSAO_A, courseStates: {
      [CURSO_A]: estadoCursoComSessao(CURSO_A, SESSAO_A), [CURSO_B]: estadoCursoComSessao(CURSO_B, SESSAO_B),
    }}),
    config: CONFIG_DUAS, estudio, tutorFake: true,
  });
  await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'questão da matéria A'});
  const hit = busca.hits.find((/** @type {any} */ h) => h.id.startsWith('rv:'));
  assert.ok(hit);
  await comPrazo(casca.desk.switchCourse(CURSO_B), 1500, 'troca para a matéria B');
  const trava = casca.bloquear('casca_tutor_subir');
  const voo = casca.desk.connect('id-voo-sucesso');
  await comPrazo(trava.chegada(), 1000, 'connect em voo');
  const aberto = await comPrazo(casca.desk.studySearchOpen({id: hit.id}), 2000, 'abrir resultado com connect em voo');
  assert.equal(aberto.data.courseId, CURSO_A);
  trava.liberar();
  await assert.rejects(comPrazo(voo, 2000, 'connect em voo cancelado'), /tutor\.error\.cancelled/, 'connect em voo cancelado no sucesso');
});

/* ---- validações do handler fiéis (pdf/material/free/conversação) ----
   O corpus do porte ainda não indexa PDF, material de pasta, sessão Livre nem
   conversa; o handler fiel é provado aqui com destinos injetados. */
function depsAbertura(/** @type {Record<string, any>} */ extra = {}) {
  /** @type {Array<[string, any]>} */
  const chamadas = [];
  return {
    chamadas,
    deps: {
      idLivre: ID_LIVRE,
      idioma: () => 'pt-BR',
      cursos: async () => [{id: CURSO_A, name: 'A', path: '/a'}, {id: CURSO_B, name: 'B', path: '/b'}],
      cursoAtualId: () => CURSO_B,
      estadoCursoSalvo: () => null,
      pdfsAtuais: () => [],
      bibliotecaDoCurso: async (/** @type {string} */ pasta) => ({library: pasta === '/a' ? [{path: '/a/ok.pdf'}] : []}),
      arquivoExiste: async (/** @type {string} */ p) => p === '/a/ok.pdf',
      registroLivrePorToken: () => null,
      buscarRegistroLivre: () => null,
      registrosLivres: () => [],
      conversasAutorizadas: async () => [],
      sessoesDoCurso: async () => [],
      trocarCurso: async (/** @type {string} */ id) => { chamadas.push(['trocarCurso', id]); return {courseId: id}; },
      abrirSessao: async (/** @type {string} */ arquivo) => { chamadas.push(['abrirSessao', arquivo]); return {}; },
      dadosIniciais: async () => ({courseId: CURSO_A}),
      lerAlvoLateral: async () => { throw new Error('não usado'); },
      lerLateral: async () => ({}),
      ...extra,
    },
  };
}

test('pdf fora da biblioteca autorizada falha com err.studyhost.pdfUnauthorized antes de trocar de matéria', async () => {
  const {deps, chamadas} = depsAbertura();
  const abrir = criarAberturaResultadoBusca(deps);
  await rejeitaCom(abrir({kind: 'pdf', path: '/b/nao-autorizado.pdf', courseId: CURSO_A}), 'O PDF saiu da biblioteca autorizada.', 'pdf não autorizado');
  assert.deepEqual(chamadas, [], 'nada trocou nem abriu');
  const aberto = await abrir({kind: 'pdf', path: '/a/ok.pdf', courseId: CURSO_A});
  assert.deepEqual(chamadas, [['trocarCurso', CURSO_A]], 'só depois de validar troca a matéria');
  assert.equal(aberto.data.courseId, CURSO_A);
});

test('material de matéria inexistente falha com err.studyhost.courseUnset sem trocar nada', async () => {
  const {deps, chamadas} = depsAbertura();
  const abrir = criarAberturaResultadoBusca(deps);
  await rejeitaCom(abrir({kind: 'material', path: '/a/ok.pdf', courseId: 'curso-sumiu'}), 'A matéria deste estudo não está configurada.', 'material sem matéria');
  assert.deepEqual(chamadas, []);
});

test('sessão Livre ausente falha com err.studyhost.freeGone e PDF fora da Livre com err.studyhost.freePdfGone', async () => {
  const {deps, chamadas} = depsAbertura();
  const abrir = criarAberturaResultadoBusca(deps);
  await rejeitaCom(abrir({kind: 'free', sessionId: 'sumiu'}), 'Esta sessão Livre não está mais disponível.', 'freeGone');
  await rejeitaCom(abrir({kind: 'pdf', scope: ID_LIVRE, path: '/a/ok.pdf'}), 'O PDF saiu da biblioteca do Livre.', 'freePdfGone');
  assert.deepEqual(chamadas, []);
});

test('conversa não autorizada na matéria falha com err.studyhost.sessionGone sem trocar nada', async () => {
  const {deps, chamadas} = depsAbertura();
  const abrir = criarAberturaResultadoBusca(deps);
  await rejeitaCom(abrir({kind: 'conversation', sessionPath: '/x/conversations/opencode-00000000-0000-4000-8000-000000000000.json', courseId: CURSO_A}), 'A sessão não está disponível nesta matéria.', 'sessionGone');
  assert.deepEqual(chamadas, []);
});

test('lerAlvoLateral fiel: descritor ausente ou torto vira err.studyhost.sideUnreadable', async () => {
  const ler = criarLeitorAlvoLateral(async () => '{torto', () => 'pt-BR');
  await rejeitaCom(ler('/sintetico/sidechats/sc-x.json'), 'Esta conversa à parte está ilegível; o arquivo foi preservado.', 'descritor torto');
  const lerSemCampo = criarLeitorAlvoLateral(async () => JSON.stringify({id: 'sc-1', courseId: 'curso-b1'}), () => 'en');
  await rejeitaCom(lerSemCampo('/sintetico/sidechats/sc-x.json'), 'This side chat is unreadable; the file was preserved.', 'descritor sem mainSession');
});
