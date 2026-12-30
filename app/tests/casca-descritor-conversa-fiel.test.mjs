// @ts-check
/* Descritor de conversa como a fiel 1.5.3: `id` é o UUID local do
   descritor (`record.id`, pasta `runtime/opencode-workspaces/<id>`) e o
   `ses_` do servidor mora à parte em `nativeSessionId`. O chat lateral novo
   tem descritor nativo próprio (`nativeId` UUID) e `nativeSessionId`; o
   `id` continua `sc-<uuid>`, como o descritor lateral da fiel. Entradas
   antigas do porte (`id` = `ses_`/`ses_local_N`, `registroId`/`serverId`)
   migram ao serem lidas, de forma idempotente, sem perder a conversa; a
   retomada legada da fiel continua igual (mesmo `ses_`, mesma pasta UUID). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {lerLojaLateralDoMapa, tratarComandoLateral} from './ajuda-loja-lateral.mjs';
import {criarEstadoLojaFiel, lojaTutorDaFila} from './ajuda-estado-loja.mjs';

const dirBase = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-descritor-fiel-'));
const RAIZ_WORKSPACES = path.join(dirBase, 'runtime', 'opencode-workspaces');
const CONVERSAS = path.join(dirBase, 'conversations');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const U_LEGADO = '33333333-3333-4333-8333-333333333333';
const SES_LEGADO = 'ses_legado_opencode1';
const U_SIDE_NAT = '44444444-4444-4444-8444-444444444444';
const SC_SIDE = 'sc-55555555-5555-4555-8555-555555555555';
const SC_ANTIGO = 'sc-66666666-6666-4666-8666-666666666666';
const U_ANTIGO = '77777777-7777-4777-8777-777777777777';
const SES_SIDE_LEGADO = 'ses_lateral_legado1';
const BASE_ANTIGA = '/pasta-antiga-da-1.5.3';
const ARQ_LEGADO = `conversations/opencode-${U_LEGADO}.json`;
const T = (s) => 1700000000000 + s * 1000;

const descritorLegado = {
  schemaVersion: 1, engine: 'opencode', id: U_LEGADO, nativeSessionId: SES_LEGADO,
  nativeEstablished: true, courseId: 'curso-b1', started: T(2), preview: 'Equações do 1º grau',
  messages: [
    {role: 'user', content: [{type: 'text', text: 'Monte a equação'}]},
    {role: 'assistant', content: [{type: 'text', text: 'x + 3 = 10, então x = 7.'}]},
  ],
};
const nativoLateralLegado = {
  schemaVersion: 1, engine: 'opencode', id: U_SIDE_NAT, nativeSessionId: SES_SIDE_LEGADO,
  nativeEstablished: true, courseId: 'curso-b1', started: T(3), preview: '',
  messages: [{role: 'user', content: [{type: 'text', text: 'Me ajude com fração'}]}],
};
const lateralLegado = {
  schemaVersion: 1, id: SC_SIDE, engine: 'opencode',
  mainSession: `${BASE_ANTIGA}/${ARQ_LEGADO}`, courseId: 'curso-b1',
  createdAt: T(3), updatedAt: T(3), draft: '', delivery: null,
  messages: [{role: 'user', content: [{type: 'text', text: 'Me ajude com fração'}]}],
  context: {
    mainSession: `${BASE_ANTIGA}/${ARQ_LEGADO}`, refs: [], study: {title: '', xopp: ''}, at: T(3),
    digest: '[Contexto do chat lateral]\nresumo', key: 'chave-1',
  },
  contextDeliveredKey: '', claude: `${BASE_ANTIGA}/conversations/opencode-${U_SIDE_NAT}.json`,
};

const legadoVirtual = new Map([
  [ARQ_LEGADO, JSON.stringify(descritorLegado)],
  [`conversations/opencode-${U_SIDE_NAT}.json`, JSON.stringify(nativoLateralLegado)],
  [`sidechats/${SC_SIDE}.json`, JSON.stringify(lateralLegado)],
  ['sidechats/index.json', JSON.stringify({version: 1, mapping: {[`${BASE_ANTIGA}/${ARQ_LEGADO}`]: SC_SIDE}})],
]);
const estudo = new Map();
const chamadasTutor = [];
const servidorSessoes = new Map();
let contadorServe = 0;

const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
]};

function tutorHttpFake(metodo, rota, corpoTexto) {
  /** @type {any} */
  let corpo = null;
  try { corpo = corpoTexto ? JSON.parse(corpoTexto) : null; } catch { corpo = null; }
  chamadasTutor.push({metodo, rota, corpo});
  if (metodo === 'POST' && rota === '/api/session') {
    const id = typeof corpo?.id === 'string' && corpo.id ? corpo.id : `ses_servidor_${++contadorServe}`;
    if (!servidorSessoes.has(id)) servidorSessoes.set(id, {id, messages: []});
    return {status: 200, payload: {data: {id}}};
  }
  if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: MODELOS_HTTP};
  if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}}};
  if (metodo === 'GET' && rota.startsWith('/api/integration')) return {status: 200, payload: {data: []}};
  if (metodo === 'GET' && rota.startsWith('/api/command')) return {status: 200, payload: {data: []}};
  if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
  if (metodo === 'PUT' && rota.includes('/instructions/entries/')) return {status: 204, payload: null};
  const casa = /^\/api\/session\/([^/]+)(\/.*)?$/.exec(rota.split('?')[0]);
  if (casa) {
    const id = decodeURIComponent(casa[1]);
    const cauda = casa[2] || '';
    const sessao = servidorSessoes.get(id);
    if (!sessao) return {status: 404, payload: {_tag: 'SessionNotFound'}};
    if (metodo === 'GET' && cauda === '') return {status: 200, payload: {data: {id}}};
    if (metodo === 'GET' && cauda === '/message') return {status: 200, payload: {data: sessao.messages}};
    if (metodo === 'POST' && cauda === '/prompt') {
      const idMensagem = String(corpo?.id || `msg_${Date.now()}`);
      sessao.messages.push({id: idMensagem, type: 'user', text: String(corpo?.text || ''), time: {created: Date.now()}});
      return {status: 200, payload: {data: {type: 'user', id: idMensagem, sessionID: id}}};
    }
    if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
    if (metodo === 'POST' && cauda.startsWith('/interrupt')) return {status: 200, payload: {data: {interrupted: false}}};
    return {status: 404, payload: null};
  }
  return {status: 404, payload: null};
}

async function invokeFake(comando, args = {}) {
  if (comando === 'casca_config') {
    return {dir: dirBase, estadoJson: null, pdf: null, medir: false,
      tutorFake: false, tutorReal: true, tutorBinario: '/fake/opencode', capturarDisponivel: true};
  }
  if (comando === 'casca_config_ler') {
    return {existe: true, vault_existe: false, config: {
      vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
      courses: [{id: 'curso-b1', name: 'Cálculo', path: path.join(dirBase, 'curso-b1')}],
      hiddenCourses: [], desk: {panels: {}},
    }};
  }
  if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
  if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
  if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
  if (comando === 'casca_tutor_pasta_conversa') {
    const id = String(args?.id ?? '');
    const valido = id.length > 0 && id.length <= 100 && !id.includes('..') && id !== 'notebook-ink'
      && /^[A-Za-z0-9._-]+$/.test(id);
    if (!valido) throw Error(`casca_tutor_pasta_conversa: recebido id ${JSON.stringify(id)}; esperado segmento seguro.`);
    const pasta = path.join(RAIZ_WORKSPACES, id);
    fs.mkdirSync(pasta, {recursive: true});
    return pasta;
  }
  if (comando === 'casca_tutor_http') return tutorHttpFake(String(args.metodo || ''), String(args.rota || ''), args.corpo ?? null);
  if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
  if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return undefined; }
  if (comando === 'casca_conversa_ler') {
    const arquivo = path.join(CONVERSAS, String(args.nome || ''));
    return fs.existsSync(arquivo) ? fs.readFileSync(arquivo, 'utf8') : null;
  }
  if (comando === 'casca_conversa_gravar') {
    fs.mkdirSync(CONVERSAS, {recursive: true});
    const arquivo = path.join(CONVERSAS, String(args.nome || ''));
    fs.writeFileSync(arquivo, String(args.texto));
    return arquivo;
  }
  if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa: estudo});
  if (comando === 'casca_legado_listar') {
    return [...legadoVirtual.keys()].filter((rel) => rel.startsWith(`${args.pasta}/`)).sort();
  }
  if (comando === 'casca_legado_ler') return legadoVirtual.get(args.relativo) ?? null;
  if (comando === 'casca_legado_ler_base64') {
    const texto = legadoVirtual.get(args.relativo);
    return texto === undefined ? null : Buffer.from(texto, 'utf8').toString('base64');
  }
  return undefined;
}

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
const eventosTutor = new Map();
globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => {
  eventosTutor.set(canal, fn);
  return () => { eventosTutor.delete(canal); };
}}};
const __estadoLoja = criarEstadoLojaFiel();
globalThis.__TAURI_INTERNALS__ = {invoke: __estadoLoja.embrulhar(invokeFake)};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;
await desk.init();
function emitirSseTutorSettled() {
  eventosTutor.get('casca-tutor-sse')?.({payload: {type: 'session.execution.succeeded', data: {}}});
}

test.after(() => fs.rmSync(dirBase, {recursive: true, force: true}));

const lerDescritor = (/** @type {string} */ id) => JSON.parse(fs.readFileSync(path.join(CONVERSAS, `opencode-${id}.json`), 'utf8'));
const lojaTutor = () => lojaTutorDaFila(__estadoLoja, lerDescritor);
const caminhoDoDescritor = (/** @type {string} */ id) => path.join(CONVERSAS, `opencode-${id}.json`);
const lojaLateral = () => lerLojaLateralDoMapa(estudo);

test('conversa nova: id UUID do descritor, nativeSessionId ses_ à parte, pasta = UUID', async () => {
  const carga = await desk.connect('identidade-descritor');
  const loja = lojaTutor();
  const registro = loja.sessions[0];
  assert.match(registro.id, UUID_RE, 'id do descritor é o UUID local, como o record.id da fiel');
  assert.match(registro.nativeSessionId, /^ses_/, 'o ses_ do servidor mora à parte em nativeSessionId');
  assert.equal(registro.id === registro.nativeSessionId, false);
  assert.equal(Object.hasOwn(registro, 'registroId'), false, 'registroId foi apagado');
  assert.equal(loja.current, registro.id);
  assert.equal(carga.session, registro.path);
  assert.equal(registro.path, caminhoDoDescritor(registro.id));
  const pasta = path.join(RAIZ_WORKSPACES, registro.id);
  assert.ok(fs.existsSync(pasta), `pasta da conversa em opencode-workspaces/<UUID>: ${pasta}`);
  const criacao = chamadasTutor.find((c) => c.metodo === 'POST' && c.rota === '/api/session');
  assert.deepEqual(criacao?.corpo, {title: 'Summa', location: {directory: pasta}},
    'POST nasce sem id (o servidor cunha o ses_), como createNativeConversation + admitSession');
  const antes = chamadasTutor.length;
  assert.equal((await desk.prompt({text: 'oi', attemptId: 't-1'})).streaming, true);
  assert.ok(chamadasTutor.slice(antes).some((c) => c.metodo === 'POST' && c.rota === `/api/session/${registro.nativeSessionId}/prompt`),
    'o turno vai ao ses_ guardado em nativeSessionId, não ao UUID');
  emitirSseTutorSettled();
});

test('tutor-sessoes.json antigo fica parado e é ignorado; lateral antigo migra por conta própria', async () => {
  const antigo = JSON.stringify({
    counter: 1, current: 'ses_antigo_1',
    sessions: [{id: 'ses_antigo_1', path: 'tutor/ses_antigo_1', label: 'Conversa 1',
      preview: 'Porte antigo', started: T(10), engine: 'opencode', origin: 'mesa', model: ''}],
    selecao: null, resumos: {},
  });
  estudo.set('tutor-sessoes.json', antigo);
  const carga = await desk.connect('identidade-migracao');
  assert.equal(path.dirname(String(carga.session)), CONVERSAS,
    'a conversa principal usa a loja fiel (estado + descritor), não a loja antiga');
  assert.match(path.basename(String(carga.session)), /^opencode-[0-9a-f-]{36}\.json$/,
    'a conversa principal usa a loja fiel (estado + descritor), não a loja antiga');
  assert.equal(Object.hasOwn(lojaTutor(), 'sessions'), true);
  assert.equal(lojaTutor().sessions.some((/** @type {any} */ s) => s.path === 'tutor/ses_antigo_1'), false,
    'a entrada antiga de tutor-sessoes.json não é lida para a conversa principal');
  assert.equal(estudo.get('tutor-sessoes.json'), antigo, 'tutor-sessoes.json fica parado, sem escrita nova');

  /* Lateral antigo do porte (`estudo/sidechats.json`) migra para `sidechats/`
     e continua abrindo, agora escopado ao caminho do descritor da fiel. */
  estudo.set('sidechats.json', JSON.stringify({
    mapping: {[carga.session]: SC_SIDE},
    descriptors: {[SC_SIDE]: {
      schemaVersion: 1, id: SC_SIDE, engine: 'opencode', courseId: 'curso-b1',
      mainSession: carga.session, createdAt: T(3), updatedAt: T(3), draft: '', delivery: null,
      messages: [{role: 'user', content: [{type: 'text', text: 'fala antiga do lateral'}]}],
      context: {mainSession: carga.session, refs: [], study: {title: '', xopp: ''}, at: T(3), digest: 'd', key: 'k'},
      contextDeliveredKey: '', serverId: 'ses_side_antigo', model: null,
    }, [SC_ANTIGO]: {
      schemaVersion: 1, id: SC_ANTIGO, nativeId: U_ANTIGO, engine: 'opencode', courseId: 'curso-b1',
      mainSession: carga.session, createdAt: T(3), updatedAt: T(3), draft: '', delivery: null,
      messages: [{role: 'user', content: [{type: 'text', text: 'fala do lateral antigo'}]}],
      context: {mainSession: carga.session, refs: [], study: {title: '', xopp: ''}, at: T(3), digest: 'd', key: 'k'},
      contextDeliveredKey: '', nativeSessionId: 'ses_side_7', model: null,
    }},
    counter: 1,
  }));

  const aberto = await desk.sidechatOpen({});
  assert.equal(aberto.id, SC_SIDE);
  assert.deepEqual(aberto.messages.map((m) => m.content[0].text), ['fala antiga do lateral'], 'a conversa lateral antiga continua abrindo');
  const migradaLateral = lojaLateral().descriptors[SC_SIDE];
  assert.equal(Object.hasOwn(migradaLateral, 'serverId'), false);
  assert.equal(Object.hasOwn(migradaLateral, 'registroId'), false);
  assert.equal(Object.hasOwn(migradaLateral, 'nativeId'), false);
  assert.equal(Object.hasOwn(migradaLateral, 'nativeSessionId'), false);
  assert.match(path.basename(String(migradaLateral.claude)), new RegExp(`^opencode-${UUID_RE.source.slice(1, -1)}\\.json$`));
  const nativoMigrado = JSON.parse(fs.readFileSync(String(migradaLateral.claude), 'utf8'));
  assert.match(nativoMigrado.id, UUID_RE, 'descritor nativo migrado tem UUID próprio');
  assert.equal(nativoMigrado.nativeSessionId, 'ses_side_antigo', 'serverId antigo vira nativeSessionId do nativo');
  await desk.sidechatSave({id: SC_SIDE, draft: 'rascunho'});
  assert.equal(lojaLateral().descriptors[SC_SIDE].draft, 'rascunho');
  assert.equal(Object.hasOwn(lojaLateral().descriptors[SC_SIDE], 'nativeSessionId'), false);
  assert.equal(estudo.get('tutor-sessoes.json'), antigo, 'tutor-sessoes.json continua parado depois do lateral');
});

test('lateral novo: descritor nativo em conversations/opencode-<uuid>.json, nativeSessionId à parte e pasta própria', async () => {
  const antes = chamadasTutor.length;
  const lateral = await desk.sidechatOpen({fresh: true});
  assert.match(String(lateral.id), /^sc-[0-9a-f-]{36}$/);
  assert.deepEqual(await desk.sidechatWarm({id: lateral.id}), {warmed: true});
  const loja = lojaLateral();
  const descritor = loja.descriptors[String(lateral.id)];
  assert.equal(Object.hasOwn(descritor, 'nativeId'), false, 'nativeId não fica embutido na entrada do lateral');
  assert.equal(Object.hasOwn(descritor, 'nativeSessionId'), false, 'nativeSessionId mora no descritor nativo');
  assert.equal(Object.hasOwn(descritor, 'serverId'), false, 'serverId foi apagado');
  assert.equal(Object.hasOwn(descritor, 'registroId'), false, 'registroId foi apagado');
  const arquivoNativo = String(descritor.claude);
  assert.match(path.basename(arquivoNativo), /^opencode-[0-9a-f-]{36}\.json$/);
  const nativo = JSON.parse(fs.readFileSync(arquivoNativo, 'utf8'));
  assert.match(nativo.id, UUID_RE, 'descritor nativo do lateral tem UUID próprio, como record.id da fiel');
  assert.match(nativo.nativeSessionId, /^ses_servidor_\d+$/, 'o ses_ do lateral é o cunhado pelo servidor e guardado em nativeSessionId');
  assert.equal(nativo.nativeSessionId.startsWith('ses_side_'), false, 'não cunha mais ses_side_N localmente');
  assert.ok(servidorSessoes.has(nativo.nativeSessionId), 'a sessão adotada existe no servidor fake');
  const pasta = path.join(RAIZ_WORKSPACES, nativo.id);
  assert.ok(fs.existsSync(pasta), `pasta do lateral = opencode-workspaces/<record.id>: ${pasta}`);
  assert.equal(fs.existsSync(path.join(RAIZ_WORKSPACES, String(lateral.id))), false, 'não usa o sc- como pasta');
  const post = chamadasTutor.slice(antes).find((c) => c.metodo === 'POST' && c.rota === '/api/session'
    && c.corpo?.location?.directory === pasta);
  assert.deepEqual(post?.corpo, {title: 'Summa', location: {directory: pasta}},
    'POST do lateral novo nasce sem id: o servidor cunha o ses_, como admitSession fiel');
});

test('lateral antigo gravado com ses_side_N continua abrindo sem migração inventada', async () => {
  const antes = chamadasTutor.length;
  assert.deepEqual(await desk.sidechatWarm({id: SC_ANTIGO}), {warmed: true});
  const pasta = path.join(RAIZ_WORKSPACES, U_ANTIGO);
  const post = chamadasTutor.slice(antes).find((c) => c.metodo === 'POST' && c.rota === '/api/session');
  assert.deepEqual(post?.corpo, {id: 'ses_side_7', title: 'Summa', location: {directory: pasta}},
    'id antigo é retomado no POST com o mesmo id, como o admitSession fiel quando sessionId já existe');
  const nativoAntigo = JSON.parse(fs.readFileSync(String(lojaLateral().descriptors[SC_ANTIGO].claude), 'utf8'));
  assert.equal(nativoAntigo.nativeSessionId, 'ses_side_7', 'o id antigo fica como está no descritor nativo: sem migração inventada');
});

test('retomada legada da fiel inalterada: mesmo ses_, pasta UUID do descritor, arquivo intacto', async () => {
  const antes = chamadasTutor.length;
  const carga = await desk.openSession(`legado:${ARQ_LEGADO}`);
  const loja = lojaTutor();
  const adotada = loja.sessions.find((s) => s.id === U_LEGADO);
  assert.ok(adotada, 'conversa legada adotada na loja própria');
  assert.equal(adotada.id, U_LEGADO, 'id do descritor = record.id UUID da fiel');
  assert.equal(adotada.nativeSessionId, SES_LEGADO, 'nativeSessionId = ses_ do descritor legado');
  assert.equal(adotada.path, caminhoDoDescritor(U_LEGADO));
  assert.equal(carga.session, caminhoDoDescritor(U_LEGADO));
  assert.deepEqual(carga.messages.map((m) => m.content[0].text),
    ['Monte a equação', 'x + 3 = 10, então x = 7.'], 'mensagens do descritor legado preservadas');
  const pasta = path.join(RAIZ_WORKSPACES, U_LEGADO);
  assert.ok(fs.existsSync(pasta), 'pasta = opencode-workspaces/<UUID do descritor>');
  assert.equal(fs.existsSync(path.join(RAIZ_WORKSPACES, SES_LEGADO)), false);
  const chamadas = chamadasTutor.slice(antes);
  assert.ok(chamadas.some((c) => c.metodo === 'GET' && c.rota === `/api/session/${SES_LEGADO}`), 'GET pelo ses_ legado');
  assert.ok(chamadas.some((c) => c.metodo === 'POST' && c.rota === '/api/session'
    && c.corpo?.id === SES_LEGADO && c.corpo?.location?.directory === pasta), 'POST idempotente com o mesmo ses_ e pasta UUID');
  assert.deepEqual(JSON.parse(legadoVirtual.get(ARQ_LEGADO) || '{}'), descritorLegado, 'arquivo legado byte a byte intacto');
});
