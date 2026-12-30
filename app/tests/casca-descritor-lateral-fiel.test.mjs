// @ts-check
/* Descritor nativo do chat lateral em arquivo próprio como a fiel 1.5.3:
   `conversations/opencode-<uuid>.json` (createNativeConversation) e a
   entrada do lateral em `sidechats.json` só com os campos do descritor
   lateral fiel (`claude` = caminho nativo, sem `nativeId`/`nativeSessionId`/
   `model` embutidos). Laterais já gravados pelo porte (descritor embutido)
   migram uma vez, idempotentes, sem perder a conversa; o lateral legado da
   fiel continua abrindo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarLateral} from '../casca-real/sidechat-shim.mjs';
import {lerIndiceLateralDoMapa, lerLateralDoMapa, tratarComandoLateral} from './ajuda-loja-lateral.mjs';

const dirBase = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-descritor-lateral-'));
const CONVERSAS = path.join(dirBase, 'conversations');
const RAIZ_WORKSPACES = path.join(dirBase, 'runtime', 'opencode-workspaces');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const T = (s) => 1700000000000 + s * 1000;
const CAMPOS_NATIVO = ['schemaVersion', 'engine', 'id', 'nativeSessionId', 'nativeEstablished', 'courseId', 'started', 'preview'];
const CAMPOS_LATERAL = ['schemaVersion', 'id', 'engine', 'courseId', 'mainSession', 'createdAt', 'updatedAt',
  'draft', 'messages', 'delivery', 'context', 'contextDeliveredKey', 'session', 'claude'];

const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
  {id: 'm2', providerID: 'opencode', name: 'M2', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}},
]};

function tutorHttpFake(metodo, rota, corpoTexto, chamadas, servidorSessoes, contador) {
  /** @type {any} */
  let corpo = null;
  try { corpo = corpoTexto ? JSON.parse(corpoTexto) : null; } catch { corpo = null; }
  chamadas.push({metodo, rota, corpo});
  if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
  if (metodo === 'PUT' && rota.includes('/instructions/entries/')) return {status: 204, payload: null};
  if (metodo === 'POST' && rota === '/api/session') {
    const id = typeof corpo?.id === 'string' && corpo.id ? corpo.id : `ses_servidor_${++contador.n}`;
    if (!servidorSessoes.has(id)) servidorSessoes.set(id, {id, messages: []});
    return {status: 200, payload: {data: {id}}};
  }
  if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: MODELOS_HTTP};
  if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}}};
  if (metodo === 'GET' && (rota.startsWith('/api/integration') || rota.startsWith('/api/command'))) return {status: 200, payload: {data: []}};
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

/* ---- fiação real do shim-boot (window.desk) com FS real em conversations/ ---- */

const estudo = new Map();
const chamadas = [];
const servidorSessoes = new Map();
const contador = {n: 0};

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
  if (comando === 'casca_tutor_http') {
    return tutorHttpFake(String(args.metodo || ''), String(args.rota || ''), args.corpo ?? null, chamadas, servidorSessoes, contador);
  }
  if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
  if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return undefined; }
  if (comando === 'casca_conversa_ler') {
    const arquivo = path.join(CONVERSAS, String(args.nome || ''));
    return fs.existsSync(arquivo) ? fs.readFileSync(arquivo, 'utf8') : null;
  }
  if (comando === 'casca_conversa_gravar') {
    const nome = String(args.nome || '');
    if (!/^(opencode|claude)-[0-9a-f-]{36}\.json(?:\.turn)?$/.test(nome)) {
      throw Error(`casca_conversa_gravar: recebido nome ${JSON.stringify(nome)}; esperado (opencode|claude)-<uuid>.json[.turn].`);
    }
    fs.mkdirSync(CONVERSAS, {recursive: true});
    const arquivo = path.join(CONVERSAS, nome);
    fs.writeFileSync(arquivo, String(args.texto));
    return arquivo;
  }
  if (comando === 'casca_conversa_anexo_gravar') {
    const nome = String(args.nome || '');
    if (!/^(opencode|claude)-[0-9a-f-]{36}\.json$/.test(nome)) throw Error(`casca_conversa_anexo_gravar: nome inválido ${nome}`);
    const pasta = path.join(CONVERSAS, 'attachments', nome.slice(0, -'.json'.length));
    const alvo = path.join(pasta, String(args.anexo || ''));
    if (fs.existsSync(alvo)) return alvo;
    fs.mkdirSync(pasta, {recursive: true});
    fs.writeFileSync(alvo, Buffer.from(String(args.base64 || ''), 'base64'));
    return alvo;
  }
  if (comando === 'casca_conversa_turno_remover') {
    const arquivo = path.join(CONVERSAS, `${String(args.nome || '')}.turn`);
    if (!fs.existsSync(arquivo)) return false;
    fs.unlinkSync(arquivo);
    return true;
  }
  if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa: estudo});
  if (comando === 'casca_legado_listar') return [];
  if (comando === 'casca_legado_ler' || comando === 'casca_legado_ler_base64') return null;
  return undefined;
}

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI_INTERNALS__ = {invoke: invokeFake};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;
await desk.init();

test.after(() => fs.rmSync(dirBase, {recursive: true, force: true}));


test('lateral novo grava conversations/opencode-<uuid>.json igual ao da fiel e a entrada só com os campos da fiel', async () => {
  await desk.connect('descritor-lateral-novo');
  const lateral = await desk.sidechatOpen({fresh: true, refs: []});
  const id = String(lateral.id);
  const entrada = lerLateralDoMapa(estudo, id);
  assert.ok(entrada, 'lateral na loja própria');
  const indice = lerIndiceLateralDoMapa(estudo);
  assert.equal(indice?.version, 1);
  assert.deepEqual(Object.values(indice?.mapping || {}), [id], 'índice em sidechats/index.json aponta a sessão principal para o lateral');
  assert.deepEqual(Object.keys(entrada), CAMPOS_LATERAL, 'entrada do lateral com os campos (e ordem) do descritor lateral fiel');
  for (const campo of ['nativeId', 'nativeSessionId', 'serverId', 'registroId', 'model']) {
    assert.equal(Object.hasOwn(entrada, campo), false, `${campo} não fica embutido na entrada do lateral`);
  }
  assert.equal(path.dirname(String(entrada.claude)), CONVERSAS, 'descritor nativo em conversations/');
  assert.match(path.basename(String(entrada.claude)), /^opencode-[0-9a-f-]{36}\.json$/);
  const nome = path.basename(entrada.claude);
  const arquivo = path.join(CONVERSAS, nome);
  assert.ok(fs.existsSync(arquivo), `descritor nativo em conversations/: ${arquivo}`);
  const texto = fs.readFileSync(arquivo, 'utf8');
  assert.equal(texto.endsWith('\n'), false, 'JSON.stringify fiel, sem newline final');
  const nativo = JSON.parse(texto);
  const idNativo = nome.slice('opencode-'.length, -'.json'.length);
  assert.match(idNativo, UUID_RE);
  assert.equal(nativo.id, idNativo);
  const chaves = Object.keys(nativo);
  const esperado = nativo.model !== undefined ? [...CAMPOS_NATIVO, 'model'] : CAMPOS_NATIVO;
  assert.deepEqual(chaves, esperado, 'campos e ordem do createNativeConversation fiel');
  assert.equal(nativo.schemaVersion, 1);
  assert.equal(nativo.engine, 'opencode');
  assert.equal(nativo.nativeSessionId, null, 'OpenCode nasce sem ses_ (o servidor cunha)');
  assert.equal(nativo.nativeEstablished, false);
  assert.equal(nativo.courseId, 'curso-b1');
  assert.equal(nativo.preview, '');
  const modoEsperado = process.platform === 'win32' ? 0o666 : 0o644;
  assert.equal((fs.statSync(arquivo).mode & 0o777), modoEsperado, 'permissão padrão de escrita da fiel (0666 & umask; no Windows o Node reporta 0666)');

  const antes = chamadas.length;
  assert.deepEqual(await desk.sidechatWarm({id}), {warmed: true});
  const nativoAquecido = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  assert.match(String(nativoAquecido.nativeSessionId), /^ses_servidor_\d+$/, 'ses_ cunhado pelo servidor gravado no descritor nativo');
  assert.equal(lerLateralDoMapa(estudo, id)?.nativeSessionId, undefined, 'entrada do lateral continua sem nativeSessionId');
  const pasta = path.join(RAIZ_WORKSPACES, idNativo);
  assert.ok(fs.existsSync(pasta), `pasta da conversa = opencode-workspaces/<record.id>: ${pasta}`);
  const post = chamadas.slice(antes).find((c) => c.metodo === 'POST' && c.rota === '/api/session');
  assert.deepEqual(post?.corpo, {title: 'Summa', location: {directory: pasta}},
    'POST do lateral novo nasce sem id: o servidor cunha o ses_, como admitSession fiel');

  const trocado = await desk.sidechatSetModel({id, model: {id: 'm2', provider: 'opencode'}});
  assert.equal(trocado.model, 'opencode/m2');
  assert.equal(JSON.parse(fs.readFileSync(arquivo, 'utf8')).model, 'opencode/m2', 'modelo gravado no descritor nativo');
  assert.equal(Object.hasOwn(lerLateralDoMapa(estudo, id) || {}, 'model'), false);

  const envio = await desk.sidechatPrompt({id, text: 'me ajude com fração'});
  assert.equal(envio.sent, true, JSON.stringify(envio));
  const chamadaPrompt = chamadas.filter((/** @type {any} */ c) => c.metodo === 'POST' && c.rota.endsWith('/prompt')).at(-1);
  const idMotor = String(chamadaPrompt?.corpo?.id || '');
  const descritorDepois = lerLateralDoMapa(estudo, id);
  const usuarioDescritor = descritorDepois?.messages?.filter((/** @type {any} */ m) => m.role === 'user').at(-1);
  assert.deepEqual(usuarioDescritor, {
    role: 'user',
    content: [{type: 'text', text: 'me ajude com fração'}],
  }, 'descritor lateral grava a fala visível crua com a forma da 1.5.3 (sem uuid nem serverId; sidechat-manager.cjs:605-606)');
  assert.deepEqual(Object.keys(usuarioDescritor || {}), ['role', 'content'],
    'fala do usuário no descritor lateral com os campos e ordem da 1.5.3');
  for (const campo of ['uuid', 'serverId']) {
    assert.equal(Object.hasOwn(usuarioDescritor || {}, campo), false,
      `${campo} não é campo do descritor lateral persistido (sidechat-manager.cjs:605-606)`);
  }
  const textoFio = String(chamadaPrompt?.corpo?.text || '');
  assert.ok(textoFio.includes('[Contexto do chat lateral]'), 'o fio mantém a mensagem com o envelope');
  assert.ok(textoFio.endsWith('me ajude com fração'), 'o fio termina com a fala crua');
  const nativoDepois = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  const ladoTurno = JSON.parse(fs.readFileSync(`${arquivo}.turn`, 'utf8'));
  assert.equal(nativoDepois.nativeEstablished, false, 'o aceite não reescreve o descritor: o turno mora no .turn (conversations.cjs:200-202,368-373)');
  assert.equal(Object.hasOwn(nativoDepois, 'messages'), false, 'aceite não reescreve messages no descritor: o turno mora no .turn até o flush (conversations.cjs:200-202,368-373)');
  assert.equal(ladoTurno.delivery?.status, 'accepted', 'fase accepted gravada no .turn (native-persistence.cjs:52-54)');
  assert.equal(ladoTurno.nativeEstablished, true, 'nativeEstablished vira true no aceite no .turn (native-persistence.cjs:52-54)');
  assert.equal(ladoTurno.pendingMessages.length, 1, 'fala aceita pendente no .turn (conversation-turn.cjs:207-218)');
  assert.ok(ladoTurno.pendingMessages[0].content[0].text.includes('me ajude com fração'));
  assert.ok(ladoTurno.pendingMessages[0].content[0].text.includes('[Contexto do chat lateral]'),
    'o .turn mantém a mensagem com o envelope (só o descritor grava falada crua)');
  assert.equal(ladoTurno.nativeTurns.length, 1, 'nativeTurns no .turn (native-persistence.cjs:78-86)');
  assert.equal(ladoTurno.pendingMessages[0].uuid, ladoTurno.delivery.id, 'identidade local é a mesma da entrega');
  assert.equal(ladoTurno.pendingMessages[0].serverId, idMotor, 'serverId do motor mora no .turn nativo, não no descritor');
  assert.equal(ladoTurno.nativeTurns[0].user, ladoTurno.delivery.id);
  assert.equal(nativoDepois.model, 'opencode/m2', 'modelo continua no descritor nativo');
  assert.equal(lerLateralDoMapa(estudo, id)?.delivery?.status, 'accepted');
  assert.equal(Object.hasOwn(lerLateralDoMapa(estudo, id) || {}, 'model'), false, 'modelo mora no descritor nativo');

  const conversas = await desk.conversations();
  assert.equal(conversas.some((linha) => String(linha?.path || linha?.id || '').includes(nome)),
    false, 'descritor nativo do lateral não vira conversa principal no seletor');
});

/* ---- laterais do porte antigo (descritor embutido) e legado da fiel ---- */

/** @param {{estudoMapa: Map<string, string>, legadoMapa?: Map<string, string>, modelo?: string | null}} opcoes */
function montarLateralDireto({estudoMapa, legadoMapa = new Map(), modelo = 'opencode/fake-1'}) {
  const http = [];
  const servidor = new Map();
  const n = {v: 0};
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_estudo_ler') return estudoMapa.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { estudoMapa.set(String(args.nome), String(args.texto)); return null; }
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
    if (comando === 'casca_conversa_anexo_gravar') {
      const pasta = path.join(CONVERSAS, 'attachments', String(args.nome || '').slice(0, -'.json'.length));
      const alvo = path.join(pasta, String(args.anexo || ''));
      if (fs.existsSync(alvo)) return alvo;
      fs.mkdirSync(pasta, {recursive: true});
      fs.writeFileSync(alvo, Buffer.from(String(args.base64 || ''), 'base64'));
      return alvo;
    }
    if (comando === 'casca_conversa_turno_remover') {
      const arquivo = path.join(CONVERSAS, `${String(args.nome || '')}.turn`);
      if (!fs.existsSync(arquivo)) return false;
      fs.unlinkSync(arquivo);
      return true;
    }
    if (comando === 'casca_tutor_pasta_conversa') return path.join(RAIZ_WORKSPACES, String(args.id));
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa: estudoMapa});
    if (comando === 'casca_legado_listar') return [...legadoMapa.keys()].filter((rel) => rel.startsWith(`${args.pasta}/`)).sort();
    if (comando === 'casca_legado_ler') return legadoMapa.get(args.relativo) ?? null;
    if (comando === 'casca_legado_ler_base64') {
      const texto = legadoMapa.get(args.relativo);
      return texto === undefined ? null : Buffer.from(texto, 'utf8').toString('base64');
    }
    return null;
  };
  const tutorHttp = async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
    http.push({metodo, rota, corpo});
    return tutorHttpFake(metodo, rota, corpo === undefined ? null : JSON.stringify(corpo), chamadas, servidor, n);
  };
  let contadorIds = 0;
  const lateral = criarLateral({
    invoke, tutorHttp,
    garantirTutor: async () => {},
    tutorLigado: () => true,
    registrarReal: () => {},
    registrarChamada: () => {},
    stubNomeado: () => async () => ({}),
    sessaoPrincipal: () => ({id: 'ses_local_1', path: 'tutor/ses_local_1', courseId: 'curso-b1'}),
    historicoPrincipal: async () => [],
    estudoAtual: () => ({title: '', xopp: ''}),
    estudoDesligado: () => true,
    nomeCurso: () => '',
    caminhosAutorizados: () => [],
    xoppPermitido: () => false,
    idioma: () => 'pt-BR',
    modeloPrincipal: () => modelo,
    tradutorPrincipalOcupado: () => false,
    cartao: () => ({metodos: {cardList: async () => []}}),
    definirSessaoCartaoForcada: () => {},
    uuid: () => `00000000-0000-4000-8000-${String(++contadorIds).padStart(12, '0')}`,
    lerLateralLegado: async () => ({mapping: {}, descriptors: {}}),
  });
  return {lateral, http, servidor};
}

test('lateral antigo do porte (descritor embutido) migra uma vez, idempotente, e reabre sem perder a conversa', async () => {
  const SC_ANTIGO = 'sc-77777777-7777-4777-8777-777777777777';
  const U_ANTIGO = '88888888-8888-4888-8888-888888888888';
  const estudoMapa = new Map([['sidechats.json', JSON.stringify({
    mapping: {'tutor/ses_local_1': SC_ANTIGO},
    descriptors: {[SC_ANTIGO]: {
      schemaVersion: 1, id: SC_ANTIGO, engine: 'opencode', courseId: 'curso-b1',
      mainSession: 'tutor/ses_local_1', createdAt: T(3), updatedAt: T(3), draft: 'rascunho antigo', delivery: null,
      messages: [
        {role: 'user', content: [{type: 'text', text: 'fala antiga do lateral'}]},
        {role: 'assistant', content: [{type: 'text', text: 'resposta antiga'}]},
      ],
      context: {mainSession: 'tutor/ses_local_1', refs: [], study: {title: '', xopp: ''}, at: T(3), digest: '[Contexto do chat lateral]\nd', key: 'k'},
      contextDeliveredKey: '', serverId: 'ses_side_antigo', nativeId: U_ANTIGO, nativeSessionId: 'ses_side_antigo', model: 'opencode/modelo-antigo',
    }},
    counter: 1,
  })]]);

  const primeira = montarLateralDireto({estudoMapa});
  const lido = await primeira.lateral.metodos.sidechatRead({id: SC_ANTIGO});
  assert.deepEqual(lido.messages.map((m) => m.content[0].text), ['fala antiga do lateral', 'resposta antiga'], 'conversa preservada');
  assert.equal(lido.model, 'opencode/modelo-antigo', 'modelo lido do descritor nativo migrado');
  assert.equal(lido.draft, 'rascunho antigo');

  const entrada = lerLateralDoMapa(estudoMapa, SC_ANTIGO);
  assert.ok(entrada, 'descritor migrado em sidechats/sc-<uuid>.json');
  assert.equal(estudoMapa.has('sidechats.json'), false, 'loja antiga removida após migrar');
  assert.deepEqual(Object.keys(entrada), CAMPOS_LATERAL, 'entrada migrada só com os campos da fiel');
  for (const campo of ['nativeId', 'nativeSessionId', 'serverId', 'registroId', 'model']) {
    assert.equal(Object.hasOwn(entrada, campo), false, `${campo} removido da entrada`);
  }
  const arquivo = path.join(CONVERSAS, `opencode-${U_ANTIGO}.json`);
  assert.equal(entrada.claude, arquivo, 'claude aponta para o descritor nativo próprio');
  const nativo = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  assert.equal(nativo.id, U_ANTIGO);
  assert.equal(nativo.nativeSessionId, 'ses_side_antigo');
  assert.equal(nativo.nativeEstablished, true);
  assert.equal(nativo.model, 'opencode/modelo-antigo');
  assert.deepEqual(nativo.messages.map((m) => m.content[0].text), ['fala antiga do lateral', 'resposta antiga']);
  assert.equal(nativo.preview, 'fala antiga do lateral');
  assert.equal(nativo.courseId, 'curso-b1');
  assert.equal(nativo.started, T(3));

  /* Idempotência: nova instância relê a loja migrada sem reescrever nada. */
  const textoDescritor = estudoMapa.get(`sidechats/${SC_ANTIGO}.json`);
  const textoIndice = estudoMapa.get('sidechats/index.json');
  const textoNativo = fs.readFileSync(arquivo, 'utf8');
  const segunda = montarLateralDireto({estudoMapa});
  const reaberto = await segunda.lateral.metodos.sidechatRead({id: SC_ANTIGO});
  assert.deepEqual(reaberto.messages.map((m) => m.content[0].text), ['fala antiga do lateral', 'resposta antiga']);
  assert.equal(reaberto.model, 'opencode/modelo-antigo');
  assert.equal(estudoMapa.get(`sidechats/${SC_ANTIGO}.json`), textoDescritor, 'segunda leitura não reescreve o descritor migrado');
  assert.equal(estudoMapa.get('sidechats/index.json'), textoIndice, 'segunda leitura não reescreve o índice migrado');
  assert.equal(fs.readFileSync(arquivo, 'utf8'), textoNativo, 'segunda leitura não reescreve o descritor nativo');
  assert.equal(fs.readdirSync(CONVERSAS).filter((nome) => nome.startsWith(`opencode-${U_ANTIGO}`)).length, 1, 'uma migração só');

  /* Retomada do migrado: GET (estabelecido) 404 → POST mesmo ses_ e pasta do UUID nativo. */
  assert.deepEqual(await segunda.lateral.metodos.sidechatWarm({id: SC_ANTIGO}), {warmed: true});
  const get = segunda.http.find((c) => c.metodo === 'GET' && c.rota === '/api/session/ses_side_antigo');
  const post = segunda.http.find((c) => c.metodo === 'POST' && c.rota === '/api/session' && c.corpo?.id === 'ses_side_antigo');
  assert.ok(get && post, 'retomada readmite o ses_ antigo como admitSession fiel');
  assert.equal(post?.corpo?.location?.directory, path.join(RAIZ_WORKSPACES, U_ANTIGO));
  const envio = await segunda.lateral.metodos.sidechatPrompt({id: SC_ANTIGO, text: 'continua'});
  assert.equal(envio.sent, true, JSON.stringify(envio));
  const lidaDepois = await segunda.lateral.metodos.sidechatRead({id: SC_ANTIGO});
  assert.deepEqual(lidaDepois.messages.map((m) => m.content[0].text), ['fala antiga do lateral', 'resposta antiga', 'continua']);
});

test('lateral legado da fiel continua abrindo e adota descritor nativo próprio sem tocar o legado', async () => {
  const U_MAIN = '22222222-2222-4222-8222-222222222222';
  const U_SL = '55555555-5555-4555-8555-555555555555';
  const SES_LATERAL = 'ses_lateral_legado1';
  const BASE = '/pasta-antiga-da-1.5.3';
  const SC = `sc-${U_SL}`;
  const arqMain = `conversations/opencode-${U_MAIN}.json`;
  const arqNat = `conversations/opencode-${U_SL}.json`;
  const nativoLegado = {
    schemaVersion: 1, engine: 'opencode', id: U_SL, nativeSessionId: SES_LATERAL,
    nativeEstablished: true, courseId: 'curso-b1', started: T(2), preview: '', model: 'opencode/modelo-lateral',
    messages: [
      {role: 'user', content: [{type: 'text', text: '[Contexto do chat lateral]\ndigest\n[Fim do contexto do chat lateral]\n\nMe ajude com fração'}]},
      {role: 'assistant', content: [{type: 'text', text: 'Claro, vamos por partes.'}]},
    ],
  };
  const lateralLegado = {
    schemaVersion: 1, id: SC, engine: 'opencode', mainSession: `${BASE}/${arqMain}`, courseId: 'curso-b1',
    createdAt: T(2), updatedAt: T(3), draft: '', delivery: null,
    messages: nativoLegado.messages,
    context: {mainSession: `${BASE}/${arqMain}`, refs: [], study: {title: '', xopp: ''}, at: T(2), digest: '[Contexto do chat lateral]\ndigest', key: 'chave-1'},
    contextDeliveredKey: '', claude: `${BASE}/${arqNat}`,
  };
  const legadoMapa = new Map([
    [arqMain, JSON.stringify({schemaVersion: 1, engine: 'opencode', id: U_MAIN, nativeSessionId: 'ses_principal', nativeEstablished: true, courseId: 'curso-b1', started: T(1), preview: 'Principal', messages: []})],
    [arqNat, JSON.stringify(nativoLegado)],
    [`sidechats/${SC}.json`, JSON.stringify(lateralLegado)],
    ['sidechats/index.json', JSON.stringify({version: 1, mapping: {[`${BASE}/${arqMain}`]: SC}})],
  ]);
  const hashesAntes = new Map([...legadoMapa.entries()].map(([rel, texto]) => [rel, createHash('sha256').update(texto).digest('hex')]));
  const estudoMapa = new Map();
  const servidorLegado = new Map();
  const contadorLegado = {n: 0};
  const legadoDireto = {
    ...lateralLegado, legado: true, mainSession: `legado:${arqMain}`,
    context: {...lateralLegado.context, mainSession: `legado:${arqMain}`},
    retomadaLegada: {nativeSessionId: SES_LATERAL, model: 'opencode/modelo-lateral', token: `legado:${arqNat}`,
      nativeId: U_SL, nativeEstablished: true, started: T(2), preview: ''},
  };
  /* Fiação mínima do leitor legado: só o lateral retomável desta prova. */
  const lerLegado = criarLateral({
    invoke: async (comando, args = {}) => {
      if (comando === 'casca_estudo_ler') return estudoMapa.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudoMapa.set(String(args.nome), String(args.texto)); return null; }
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
      if (comando === 'casca_tutor_pasta_conversa') return path.join(RAIZ_WORKSPACES, String(args.id));
      if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
      if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa: estudoMapa});
      return null;
    },
    tutorHttp: async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) =>
      tutorHttpFake(metodo, rota, corpo === undefined ? null : JSON.stringify(corpo), chamadas, servidorLegado, contadorLegado),
    garantirTutor: async () => {}, tutorLigado: () => true,
    registrarReal: () => {}, registrarChamada: () => {}, stubNomeado: () => async () => ({}),
    sessaoPrincipal: () => ({id: `legado:${arqMain}`, path: `legado:${arqMain}`, courseId: 'curso-b1'}),
    historicoPrincipal: async () => [], estudoAtual: () => ({title: '', xopp: ''}), estudoDesligado: () => true,
    nomeCurso: () => '', caminhosAutorizados: () => [], xoppPermitido: () => false, idioma: () => 'pt-BR',
    modeloPrincipal: () => null, tradutorPrincipalOcupado: () => false,
    cartao: () => ({metodos: {cardList: async () => []}}), definirSessaoCartaoForcada: () => {},
    lerLateralLegado: async () => ({mapping: {[`legado:${arqMain}`]: SC}, descriptors: {[SC]: legadoDireto}}),
  });
  const aberta = await lerLegado.metodos.sidechatOpen({});
  assert.equal(aberta.id, SC);
  assert.equal(aberta.model, 'opencode/modelo-lateral');
  assert.deepEqual(aberta.messages.map((m) => m.content[0].text), ['Me ajude com fração', 'Claro, vamos por partes.']);
  const entrada = lerLateralDoMapa(estudoMapa, SC);
  assert.ok(entrada, 'lateral legado adotado na loja própria');
  assert.deepEqual(Object.keys(entrada), CAMPOS_LATERAL);
  assert.equal(entrada.legado, undefined);
  assert.equal(entrada.legadoRaiz, undefined, 'sem marcador que a fiel não guarda');
  const arquivo = path.join(CONVERSAS, `opencode-${U_SL}.json`);
  assert.equal(entrada.claude, arquivo, 'adotado ganha descritor nativo próprio no lugar da fiel');
  const nativo = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  assert.equal(nativo.id, U_SL);
  assert.equal(nativo.nativeSessionId, SES_LATERAL);
  assert.equal(nativo.nativeEstablished, true);
  assert.equal(nativo.model, 'opencode/modelo-lateral');
  const hashesDepois = new Map([...legadoMapa.entries()].map(([rel, texto]) => [rel, createHash('sha256').update(texto).digest('hex')]));
  assert.deepEqual(hashesDepois, hashesAntes, 'arquivos legados byte a byte intactos');
  const envio = await lerLegado.metodos.sidechatPrompt({id: SC, text: 'continua'});
  assert.equal(envio.sent, true, JSON.stringify(envio));
});
