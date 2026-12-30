// @ts-check
/* O `ses_` cunhado pelo servidor sobrevive à falha de gravação no descritor:
   fica pendente em memória por conversa e a próxima admissão (ou o aceite da
   entrega) usa o mesmo id e tenta gravar de novo, como a 1.5.3
   (`opencode-session-record.mts:16-60`, `opencode-adapter.cjs:151,217,318`).
   Sem timer, log uma vez por período pendente, nunca troca de conversa nem
   sobrescreve um `ses_` já gravado; conversa removida esquece a pendência. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosTutor} from '../casca-real/apoio-shim.mjs';
import {removerConversaNativa} from '../casca-real/loja-conversa.mjs';

const CURSO = 'curso-ses-id';
const T = (s) => 1700000000000 + s * 1000;
const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free',
    capabilities: {input: ['text']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}],
    limit: {context: 200000}},
]};

/** @param {string} uuid @returns {Record<string, any>} */
function descritorBase(uuid) {
  return {
    schemaVersion: 1, engine: 'opencode', id: uuid, nativeSessionId: null,
    nativeEstablished: false, courseId: CURSO, started: T(1), preview: '',
  };
}

/**
 * Sobe uma instância nova do shim real (tutor real, invoke e OpenCode fake)
 * com arquivos de conversa em memória e um gancho de falha de gravação.
 * @param {{sufixo: string, conversas?: Record<string, string>, estadoInicial?: Record<string, any> | null}} opcoes
 */
async function subirCasca({sufixo, conversas = {}, estadoInicial = null}) {
  const DIR = `/tmp/casca-ses-id-regravar-${sufixo}`;
  /** @type {Map<string, string>} */
  const conversasVirtual = new Map(Object.entries(conversas));
  /** @type {Map<string, string>} */
  const estudoVirtual = new Map();
  let estadoJson = estadoInicial ? JSON.stringify(estadoInicial) : null;
  const cena = {
    /** @type {null | ((info: {nome: string, descritor: Record<string, any>}) => boolean)} */
    falharSessao: null,
    erroGravacao: 'disco cheio',
    /** @type {Array<{idPedido: string, id: string, pasta: string}>} */
    postsSessao: [],
    /** @type {Array<{metodo: string, rota: string, corpo: any}>} */
    http: [],
    /** @type {Array<{nome: string, texto: string}>} */
    gravacoes: [],
    /** @type {string[]} */
    logs: [],
    /** @type {Array<{area: string, level: string, mensagem: string}>} */
    logFiel: [],
    /** @type {Map<string, {id: string, messages: Array<Record<string, any>>}>} */
    sessoes: new Map(),
    contador: 0,
    /** @type {null | (() => void)} */
    aoPrompt: null,
  };

  /**
   * @param {string} metodo @param {string} rota @param {any} corpo
   * @returns {{status: number, payload: any}}
   */
  function tutorHttpFake(metodo, rota, corpo) {
    cena.http.push({metodo, rota, corpo});
    if (metodo === 'POST' && rota === '/api/session') {
      const idPedido = typeof corpo?.id === 'string' && corpo.id ? corpo.id : '';
      const id = idPedido || `ses_servidor_${++cena.contador}`;
      if (!cena.sessoes.has(id)) cena.sessoes.set(id, {id, messages: []});
      cena.postsSessao.push({idPedido, id, pasta: String(corpo?.location?.directory || '')});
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
    if (metodo === 'GET' && rota.includes('/instructions/entries')) return {status: 200, payload: {data: []}};
    if (metodo === 'PUT' && rota.includes('/instructions/entries')) return {status: 204, payload: null};
    if (metodo === 'DELETE' && rota.includes('/instructions/entries')) return {status: 204, payload: null};
    const casa = /^\/api\/session\/([^/]+)(\/.*)?$/.exec(rota.split('?')[0]);
    if (casa) {
      const id = decodeURIComponent(casa[1]);
      const cauda = casa[2] || '';
      const sessao = cena.sessoes.get(id);
      if (!sessao) return {status: 404, payload: {_tag: 'SessionNotFound'}};
      if (metodo === 'GET' && cauda === '') return {status: 200, payload: {data: {id}}};
      if (metodo === 'GET' && cauda === '/message') return {status: 200, payload: {data: sessao.messages}};
      if (metodo === 'POST' && cauda === '/prompt') {
        cena.aoPrompt?.();
        const msgId = String(corpo?.id || `msg_${Date.now()}`);
        sessao.messages.push({id: msgId, type: 'user', text: String(corpo?.text || ''), time: {created: Date.now()}});
        return {status: 200, payload: {data: {type: 'user', id: msgId, sessionID: id}}};
      }
      if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
      if (metodo === 'POST' && cauda.startsWith('/interrupt')) return {status: 200, payload: {data: {interrupted: false}}};
      return {status: 404, payload: null};
    }
    return {status: 404, payload: null};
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
        courses: [{id: CURSO, name: 'Curso Ses Id', path: `${DIR}/curso`}],
        hiddenCourses: [], desk: {panels: {}},
      }};
    }
    if (comando === 'casca_gravar_estado') { estadoJson = String(args.estadoJson || '{}'); return undefined; }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_sse_abrir' || comando === 'casca_tutor_parar') return null;
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_tutor_pasta_conversa') return `${DIR}/runtime/opencode-workspaces/${String(args?.id || '')}`;
    if (comando === 'casca_tutor_http') {
      let corpo = null;
      try { corpo = typeof args?.corpo === 'string' && args.corpo ? JSON.parse(args.corpo) : null; } catch { corpo = null; }
      return tutorHttpFake(String(args?.metodo || ''), String(args?.rota || ''), corpo);
    }
    if (comando === 'casca_conversa_ler') return conversasVirtual.get(String(args?.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      const nome = String(args?.nome || '');
      const texto = String(args?.texto || '');
      let descritor = null;
      if (!nome.endsWith('.turn')) {
        try { descritor = JSON.parse(texto); } catch { descritor = null; }
      }
      if (descritor && descritor.nativeSessionId && cena.falharSessao?.({nome, descritor})) {
        throw Error(cena.erroGravacao);
      }
      conversasVirtual.set(nome, texto);
      cena.gravacoes.push({nome, texto});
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
    if (comando === 'casca_lateral_ler') return null;
    if (comando === 'casca_legado_listar') return [];
    if (comando === 'casca_legado_ler' || comando === 'casca_legado_ler_base64') return null;
    if (comando === 'casca_relogio_prova') return null;
    if (comando === 'casca_desk_log') { cena.logFiel.push({area: args.area, level: args.level, mensagem: args.mensagem}); return null; }
    if (comando === 'registrar_log') { cena.logs.push(String(args?.mensagem ?? '')); return null; }
    return undefined;
  }

  globalThis.window = globalThis;
  globalThis.__summaB7 = {ajudantes, nucleos};
  Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
  globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
  globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
  globalThis.__TAURI_INTERNALS__ = {invoke};
  await import(`../casca-real/shim-boot.mjs?ses-id-regravar-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  return {desk, cena, conversasVirtual, invoke};
}

/** Só o `desk.log` fiel, na área/nível da 1.5.3 (`opencode-session-record.mts:59`):
 * um diagnóstico `STUB desk.opencode` não conta como a linha.
 * @param {{logFiel: Array<{area: string, level: string, mensagem: string}>}} cena @returns {string[]} */
function linhasDaFalha(cena) {
  return cena.logFiel.filter((l) => l.area === 'opencode' && l.level === 'info').map((l) => l.mensagem)
    .filter((linha) => linha.startsWith('id da sessão não gravado no descritor:'));
}

/** @param {Map<string, string>} conversas @param {string} uuid @returns {Record<string, any>} */
function descritorDe(conversas, uuid) {
  return JSON.parse(conversas.get(`opencode-${uuid}.json`) || '{}');
}

test('(a) novaDescricao: gravação falha uma vez; a segunda abertura reusa o id e grava o mesmo ses_', async () => {
  const {desk, cena, conversasVirtual} = await subirCasca({sufixo: 'a', estadoInicial: {courseId: CURSO, activeCourseId: CURSO}});
  let falhas = 0;
  cena.falharSessao = ({descritor}) => Boolean(descritor.nativeSessionId) && falhas++ === 0;
  const nova = await desk.newSession();
  const idNova = String(nova.session).split('/').pop().replace(/^opencode-/, '').replace(/\.json$/, '');
  const antes = descritorDe(conversasVirtual, idNova);
  assert.equal(antes.nativeSessionId, null, 'a primeira gravação do ses_ falhou: descritor fica sem id');
  assert.equal(cena.postsSessao.length, 1, 'a criação fez um POST /api/session');
  assert.equal(cena.postsSessao[0].idPedido, '', 'a conversa nova pediu ao servidor para cunhar o id (POST sem id)');
  const cunhado = cena.postsSessao[0].id;
  assert.match(cunhado, /^ses_servidor_\d+$/);
  assert.equal(linhasDaFalha(cena).length, 1, 'a falha da gravação logou uma vez a linha fiel');
  assert.ok(linhasDaFalha(cena)[0].includes('id da sessão não gravado no descritor: disco cheio'),
    `linha fiel da falha: ${JSON.stringify(linhasDaFalha(cena))}`);

  const aberta = await desk.openSession(nova.session);
  const depois = descritorDe(conversasVirtual, idNova);
  assert.equal(aberta.session, nova.session);
  assert.equal(depois.nativeSessionId, cunhado, 'a segunda abertura gravou o mesmo ses_ no descritor');
  assert.equal(cena.sessoes.size, 1, 'nenhuma sessão nova foi criada no servidor');
  assert.equal(cena.postsSessao.length, 2, 'a segunda abertura reusa o id num POST idempotente');
  assert.equal(cena.postsSessao[1].idPedido, cunhado, 'o POST da segunda abertura leva o ses_ pendente, nunca sem id');
  assert.equal(linhasDaFalha(cena).length, 1, 'a falha não loga de novo depois de gravar com sucesso');
});

test('(b) falha persistente: uma linha de log e o mesmo ses_ em todas as tentativas', async () => {
  const U = 'b1111111-1111-4111-8111-111111111111';
  const nome = `opencode-${U}.json`;
  const caminho = `/tmp/casca-ses-id-regravar-b/conversations/${nome}`;
  const estado = {
    courseId: CURSO, activeCourseId: CURSO, session: caminho,
    courseStates: {[CURSO]: {session: caminho, sessions: [{path: caminho, started: T(1), preview: ''}]}},
  };
  const {desk, cena, conversasVirtual} = await subirCasca({
    sufixo: 'b',
    conversas: {[nome]: JSON.stringify(descritorBase(U))},
    estadoInicial: estado,
  });
  cena.falharSessao = ({descritor}) => Boolean(descritor.nativeSessionId);
  await desk.openSession(caminho);
  await desk.openSession(caminho);
  const envio = await desk.prompt({text: 'pergunta com gravação falhando', attemptId: 'run-b'});
  assert.equal(envio.streaming, true);
  const descritor = descritorDe(conversasVirtual, U);
  assert.equal(descritor.nativeSessionId, null, 'a gravação persistente nunca vence: descritor continua sem id');
  assert.equal(cena.sessoes.size, 1, 'uma única sessão no servidor em todas as admissões');
  const criacoesSemId = cena.postsSessao.filter((p) => p.idPedido === '' && p.pasta.includes(U));
  assert.equal(criacoesSemId.length, 1, 'só a primeira admissão cunha sessão nova');
  const id = criacoesSemId[0].id;
  assert.match(id, /^ses_servidor_\d+$/);
  const posts = cena.postsSessao.filter((p) => p.pasta.includes(U));
  assert.ok(posts.length >= 3, `admissões tentam de novo: ${JSON.stringify(posts)}`);
  assert.ok(posts.slice(1).every((p) => p.idPedido === id),
    `depois da primeira, todo POST leva o mesmo ses_ pendente: ${JSON.stringify(posts)}`);
  const prompts = cena.http.filter((c) => c.metodo === 'POST' && c.rota.endsWith('/prompt'));
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].rota, `/api/session/${encodeURIComponent(id)}/prompt`, 'o envio usa o mesmo ses_ pendente');
  assert.equal(linhasDaFalha(cena).length, 1, 'falha persistente loga uma vez por período pendente');
  assert.equal(linhasDaFalha(cena)[0].includes('disco cheio'), true);
  assert.equal(cena.logs.some((linha) => linha.includes('conversaGravar')), false, 'nada além da linha fiel');
});

test('(c) duas conversas com pendência não trocam ids', async () => {
  const UA = 'c1111111-1111-4111-8111-111111111111';
  const UB = 'c2222222-2222-4222-8222-222222222222';
  const nomeA = `opencode-${UA}.json`;
  const nomeB = `opencode-${UB}.json`;
  const caminhoA = `/tmp/casca-ses-id-regravar-c/conversations/${nomeA}`;
  const caminhoB = `/tmp/casca-ses-id-regravar-c/conversations/${nomeB}`;
  const estado = {
    courseId: CURSO, activeCourseId: CURSO, session: caminhoA,
    courseStates: {[CURSO]: {session: caminhoA, sessions: [
      {path: caminhoA, started: T(1), preview: ''},
      {path: caminhoB, started: T(2), preview: ''},
    ]}},
  };
  const {desk, cena, conversasVirtual} = await subirCasca({
    sufixo: 'c',
    conversas: {[nomeA]: JSON.stringify(descritorBase(UA)), [nomeB]: JSON.stringify(descritorBase(UB))},
    estadoInicial: estado,
  });
  cena.falharSessao = ({descritor}) => Boolean(descritor.nativeSessionId);
  await desk.openSession(caminhoA);
  await desk.openSession(caminhoB);
  const idA = cena.postsSessao.find((p) => p.pasta.includes(UA))?.id || '';
  const idB = cena.postsSessao.find((p) => p.pasta.includes(UB))?.id || '';
  assert.match(idA, /^ses_servidor_\d+$/);
  assert.match(idB, /^ses_servidor_\d+$/);
  assert.notEqual(idA, idB, 'cada conversa recebeu o id do seu POST sem id');
  assert.equal(descritorDe(conversasVirtual, UA).nativeSessionId, null);
  assert.equal(descritorDe(conversasVirtual, UB).nativeSessionId, null);

  await desk.openSession(caminhoA);
  await desk.openSession(caminhoB);
  const postsA = cena.postsSessao.filter((p) => p.pasta.includes(UA));
  const postsB = cena.postsSessao.filter((p) => p.pasta.includes(UB));
  assert.ok(postsA.slice(1).every((p) => p.idPedido === idA), `A reusa o id de A: ${JSON.stringify(postsA)}`);
  assert.ok(postsB.slice(1).every((p) => p.idPedido === idB), `B reusa o id de B: ${JSON.stringify(postsB)}`);
  assert.ok(postsA.every((p) => p.idPedido !== idB), 'B nunca entra no POST de A');
  assert.ok(postsB.every((p) => p.idPedido !== idA), 'A nunca entra no POST de B');
  assert.equal(linhasDaFalha(cena).length, 2, 'uma linha por período pendente de cada conversa');

  cena.falharSessao = null;
  await desk.openSession(caminhoA);
  await desk.openSession(caminhoB);
  assert.equal(descritorDe(conversasVirtual, UA).nativeSessionId, idA, 'A grava o próprio ses_');
  assert.equal(descritorDe(conversasVirtual, UB).nativeSessionId, idB, 'B grava o próprio ses_');
  assert.equal(cena.sessoes.size, 2, 'duas sessões distintas no servidor');
});

test('(d) ses_ já gravado no descritor não é sobrescrito pelo id pendente', async () => {
  const U = 'd1111111-1111-4111-8111-111111111111';
  const nome = `opencode-${U}.json`;
  const caminho = `/tmp/casca-ses-id-regravar-d/conversations/${nome}`;
  const estado = {
    courseId: CURSO, activeCourseId: CURSO, session: caminho,
    courseStates: {[CURSO]: {session: caminho, sessions: [{path: caminho, started: T(1), preview: ''}]}},
  };
  const {desk, cena, conversasVirtual} = await subirCasca({
    sufixo: 'd',
    conversas: {[nome]: JSON.stringify(descritorBase(U))},
    estadoInicial: estado,
  });
  let falhou = false;
  cena.falharSessao = ({descritor}) => {
    if (!descritor.nativeSessionId || falhou) return false;
    falhou = true;
    return true;
  };
  await desk.openSession(caminho);
  const pendente = cena.postsSessao[0].id;
  assert.match(pendente, /^ses_servidor_\d+$/);
  assert.equal(descritorDe(conversasVirtual, U).nativeSessionId, null);

  /* No meio do período pendente, o descritor ganha outro `ses_` (ex.: outra
     gravação venceu a corrida). A pendência jamais pode sobrescrevê-lo. */
  const jaGravado = 'ses_ja_gravado_no_descritor';
  const textoGravado = JSON.stringify({...descritorBase(U), nativeSessionId: jaGravado});
  conversasVirtual.set(nome, textoGravado);
  cena.sessoes.set(jaGravado, {id: jaGravado, messages: []});
  const gravacoesAntes = cena.gravacoes.length;
  cena.falharSessao = null;
  await desk.openSession(caminho);
  assert.equal(conversasVirtual.get(nome), textoGravado, 'o descritor com ses_ já gravado fica intacto');
  assert.equal(descritorDe(conversasVirtual, U).nativeSessionId, jaGravado);
  const postsDepois = cena.postsSessao.filter((p) => p.pasta.includes(U)).slice(1);
  assert.ok(postsDepois.length >= 1);
  assert.ok(postsDepois.every((p) => p.idPedido === jaGravado),
    `usa o ses_ gravado, nunca o pendente antigo: ${JSON.stringify(postsDepois)}`);
  assert.equal(cena.postsSessao.some((p) => p.idPedido === pendente), false,
    'o id pendente antigo nunca vai para o POST depois do ses_ já gravado');
  assert.equal(cena.gravacoes.slice(gravacoesAntes).some((g) => g.nome === nome), false,
    'não reescreve o descritor por cima do ses_ já gravado');

  /* Depois disso a pendência antiga foi esquecida; abrir de novo não a traz. */
  await desk.openSession(caminho);
  assert.equal(descritorDe(conversasVirtual, U).nativeSessionId, jaGravado);
  assert.ok(cena.postsSessao.filter((p) => p.pasta.includes(U)).slice(1).every((p) => p.idPedido === jaGravado));
  assert.ok(pendente !== jaGravado);
});

test('(d2) conversa com ses_ já gravado não reescreve o descritor', async () => {
  const U = 'd2222222-2222-4222-8222-222222222222';
  const nome = `opencode-${U}.json`;
  const caminho = `/tmp/casca-ses-id-regravar-d2/conversations/${nome}`;
  const estado = {
    courseId: CURSO, activeCourseId: CURSO, session: caminho,
    courseStates: {[CURSO]: {session: caminho, sessions: [{path: caminho, started: T(1), preview: ''}]}},
  };
  const jaGravado = 'ses_servidor_existente';
  const texto = JSON.stringify({...descritorBase(U), nativeSessionId: jaGravado});
  const {desk, cena, conversasVirtual} = await subirCasca({
    sufixo: 'd2',
    conversas: {[nome]: texto},
    estadoInicial: estado,
  });
  cena.sessoes.set(jaGravado, {id: jaGravado, messages: []});
  await desk.openSession(caminho);
  await desk.openSession(caminho);
  assert.equal(conversasVirtual.get(nome), texto, 'descritor intocado');
  assert.ok(cena.postsSessao.every((p) => p.idPedido === jaGravado), JSON.stringify(cena.postsSessao));
  assert.equal(cena.gravacoes.some((g) => g.nome === nome), false, 'nenhuma gravação de descritor');
  assert.equal(linhasDaFalha(cena).length, 0);
});

test('(e) aceite da entrega tenta gravar o ses_ pendente, como opencode-adapter.cjs:318', async () => {
  const U = 'e1111111-1111-4111-8111-111111111111';
  const nome = `opencode-${U}.json`;
  const caminho = `/tmp/casca-ses-id-regravar-e/conversations/${nome}`;
  const estado = {
    courseId: CURSO, activeCourseId: CURSO, session: caminho,
    courseStates: {[CURSO]: {session: caminho, sessions: [{path: caminho, started: T(1), preview: ''}]}},
  };
  const {desk, cena, conversasVirtual} = await subirCasca({
    sufixo: 'e',
    conversas: {[nome]: JSON.stringify(descritorBase(U))},
    estadoInicial: estado,
  });
  cena.falharSessao = ({descritor}) => Boolean(descritor.nativeSessionId);
  /* A gravação falha na admissão, antes do POST /prompt; quando o aceite
     chega, o disco volta e o ponto natural seguinte grava o mesmo id. */
  cena.aoPrompt = () => { cena.falharSessao = null; };
  const envio = await desk.prompt({text: 'pergunta que aceita', attemptId: 'run-e'});
  assert.equal(envio.streaming, true);
  const descritor = descritorDe(conversasVirtual, U);
  const id = cena.postsSessao[0].id;
  assert.match(id, /^ses_servidor_\d+$/);
  assert.equal(descritor.nativeSessionId, id, 'o aceite grava o ses_ pendente sem nova admissão');
  assert.equal(cena.sessoes.size, 1);
  assert.equal(cena.postsSessao.filter((p) => p.idPedido === '').length, 1, 'só uma criação de sessão');
  assert.equal(linhasDaFalha(cena).length, 1, 'a falha da admissão logou uma vez; o sucesso cala');
  const prompts = cena.http.filter((c) => c.metodo === 'POST' && c.rota.endsWith('/prompt'));
  assert.equal(prompts[0].rota, `/api/session/${encodeURIComponent(id)}/prompt`);
});

test('(f) conversa removida esquece a pendência do ses_', async () => {
  const U = 'f1111111-1111-4111-8111-111111111111';
  const nome = `opencode-${U}.json`;
  const caminho = `/tmp/casca-ses-id-regravar-f/conversations/${nome}`;
  const estado = {
    courseId: CURSO, activeCourseId: CURSO, session: caminho,
    courseStates: {[CURSO]: {session: caminho, sessions: [{path: caminho, started: T(1), preview: ''}]}},
  };
  const {desk, cena, conversasVirtual, invoke} = await subirCasca({
    sufixo: 'f',
    conversas: {[nome]: JSON.stringify(descritorBase(U))},
    estadoInicial: estado,
  });
  cena.falharSessao = ({descritor}) => Boolean(descritor.nativeSessionId);
  await desk.openSession(caminho);
  const pendente = cena.postsSessao[0].id;
  assert.match(pendente, /^ses_servidor_\d+$/);
  await removerConversaNativa(invoke, nome);
  assert.equal(conversasVirtual.has(nome), false, 'descritor removido');

  /* Se o mesmo descritor reaparece sem id (outra cópia/recriação), a
     pendência da conversa removida não pode ser herdada. */
  conversasVirtual.set(nome, JSON.stringify(descritorBase(U)));
  cena.falharSessao = null;
  await desk.openSession(caminho);
  const descritor = descritorDe(conversasVirtual, U);
  const novo = cena.postsSessao.at(-1)?.id;
  assert.notEqual(novo, pendente, 'a conversa nova cunhou outro ses_ em vez de reusar o pendente removido');
  assert.equal(descritor.nativeSessionId, novo);
  assert.equal(cena.postsSessao.filter((p) => p.pasta.includes(U)).filter((p) => p.idPedido === '').length, 2,
    'o segundo POST sem id prova que a pendência foi esquecida');
  assert.equal(cena.postsSessao.some((p) => p.idPedido === pendente), false,
    'o id pendente da conversa removida nunca é reusado');
});

test('(g) envio aceito com caminho não nativo resolve normalmente, sem erro na tela', async () => {
  const U = '91111111-1111-4111-8111-111111111111';
  const nativo = `conversations/opencode-${U}.json`;
  const tokenNaoNativo = 'token-nao-nativo-da-conversa';
  let acessos = 0;
  const sessaoNova = {
    id: U, nativeSessionId: 'ses_servidor_g', label: 'Nova', preview: '', started: T(1),
    engine: 'opencode', model: '',
    get path() {
      acessos += 1;
      return acessos <= 3 ? nativo : tokenNaoNativo;
    },
  };
  const registro = {
    schemaVersion: 1, engine: 'opencode', id: U, nativeSessionId: 'ses_servidor_g',
    nativeEstablished: true, courseId: CURSO, started: T(1), preview: '', messages: [],
  };
  const invocar = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_conversa_ler') {
      return String(args?.nome || '') === `opencode-${U}.json` ? JSON.stringify(registro) : null;
    }
    if (comando === 'casca_conversa_gravar') return `/tmp/${String(args?.nome || '')}`;
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/pasta-${String(args?.id || '')}`;
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_tutor_perfil') return [];
    if (comando === 'casca_conversa_turno_ler') return null;
    if (comando === 'casca_conversa_turno_remover') return false;
    return undefined;
  };
  const tutorHttp = async (/** @type {string} */ metodo, /** @type {string} */ rota) => {
    if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
    if (metodo === 'GET' && rota.includes('/instructions/entries')) return {status: 200, payload: {data: []}};
    if (metodo === 'PUT' && rota.includes('/instructions/entries')) return {status: 204, payload: null};
    if (metodo === 'DELETE' && rota.includes('/instructions/entries')) return {status: 204, payload: null};
    if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: 'ses_servidor_g'}}};
    if (metodo === 'POST' && rota.endsWith('/prompt')) return {status: 200, payload: {data: {type: 'user', id: 'msg_g', sessionID: 'ses_servidor_g'}}};
    return {status: 404, payload: null};
  };
  const sessoes = {
    cursoAtualId: () => CURSO,
    caminhoAtualDoCurso: () => '',
    lerRegistro: async () => registro,
    novaSessao: async () => sessaoNova,
    proximoNumeroLocal: async () => 1,
    infoDaSessao: async () => registro,
    estado: () => ({courseId: CURSO, activeCourseId: CURSO, session: tokenNaoNativo}),
    estadoDoCurso: () => ({session: tokenNaoNativo, sessions: []}),
    listaDoCurso: async () => [],
    definirCorrenteDoCurso: async () => {},
    atualizarDescritor: async (/** @type {string} */ _caminho, /** @type {Record<string, unknown>} */ patch) => ({...registro, ...patch}),
  };
  const metodos = criarMetodosTutor({
    tutorLigado: () => true,
    registrarReal: () => {},
    registrarChamada: () => {},
    stubNomeado: () => () => undefined,
    garantirTutor: async () => {},
    tutorHttp,
    lerCatalogoTutor: async () => [],
    selecaoCorrenteTutor: async () => null,
    definirSelecaoTutor: async () => {},
    niveisTutor: () => [],
    estadoTutor: () => ({}),
    usoTutor: async () => null,
    metaTutor: async () => ({}),
    tradutorTutor: {
      ocupado: () => false,
      aguardarAceite: () => {},
      abrirTurno: () => {},
      recusar: () => {},
    },
    emitirParaRenderer: () => {},
    invoke: invocar,
    tutorReal: () => true,
    cursoDoPrompt: () => CURSO,
    trocarSessaoAtual: () => {},
    turnoPrincipal: {
      aguardar: async () => {},
      aceitar: async () => {},
      registrarEntrega: async () => {},
    },
    sessoes,
  });
  const envio = await metodos.prompt({text: 'pergunta aceita', attemptId: 'run-g'});
  assert.deepEqual(envio, {streaming: true});
  assert.equal(acessos >= 4, true, `o caminho não nativo chegou ao aceite: ${acessos}`);
});
