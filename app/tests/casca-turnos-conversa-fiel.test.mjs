// @ts-check
/* Unidade 3 da loja da conversa: `nativeTurns`/`turnMarks` no descritor
   nativo (principal e lateral) como a fiel 1.5.3: validação/sanitização,
   patch (upsert/prune), appendTurnMark, recovery de entrega em voo e uso
   no shim (recuperação, injeção/exportação de marcas e turnos do motor). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarLateral} from '../casca-real/sidechat-shim.mjs';
import {criarEstadoLojaFiel, lojaTutorDaFila} from './ajuda-estado-loja.mjs';

const RAIZ_TESTE = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-turnos-conversa-fiel-'));
const T = (s) => 1700000000000 + s * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
]};
const CAMPOS_CONVERSA = ['schemaVersion', 'engine', 'id', 'nativeSessionId', 'nativeEstablished', 'courseId', 'started', 'preview'];
const CAMPOS_MARCA = ['turnKey', 'text', 'state', 'at'];
const CAMPOS_TURNO = ['user', 'messageId'];

/* ---- espelho puro (loja-conversa) ---- */

function lojaMemoria() {
  /** @type {Map<string, string>} */
  const mapa = new Map();
  /** @type {string[]} */
  const chamadas = [];
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    chamadas.push(comando);
    if (comando === 'casca_conversa_ler') return mapa.get(String(args.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      mapa.set(String(args.nome || ''), String(args.texto || ''));
      return `/falso/conversations/${args.nome}`;
    }
    throw Error(`comando inesperado: ${comando}`);
  };
  return {mapa, chamadas, invoke};
}

test('loja-conversa: descritor guarda nativeTurns/turnMarks nos campos, ordem e tetos da fiel', async () => {
  const loja = await import('../casca-real/loja-conversa.mjs');
  const {mapa, invoke} = lojaMemoria();
  const id = '11111111-1111-4111-8111-111111111111';
  const nome = `opencode-${id}.json`;
  await loja.gravarConversaNativa(invoke, loja.criarConversaNativa({id, courseId: 'curso-b1', started: T(1)}));
  const marcas = [
    {turnKey: '  u1  ', text: '  Modelo indisponível.  ', state: 'fallback', at: 10, extra: true},
    {turnKey: 'u2', text: 'Escolha outro.', at: 11},
    {turnKey: '', text: 'sem chave', at: 12},
    {turnKey: 'u3', text: '', at: 13},
    {turnKey: 'u4', text: 'at inválido', at: 0},
    {turnKey: 'x'.repeat(201), text: 'chave longa', at: 14},
    {turnKey: 'u5', text: 'y'.repeat(401), state: 'pending', at: 15},
    {turnKey: 'u1', text: 'Modelo indisponível (novo).', state: 'pick', at: 20},
  ];
  const turnos = [{user: 'u1', messageId: 'msg_1', extra: 'sai'}, {user: 'u2', messageId: 'msg_2'}];
  const atualizado = await loja.atualizarConversaNativa(invoke, id, {nativeTurns: turnos, turnMarks: marcas});
  assert.deepEqual(Object.keys(atualizado).slice(-2), ['nativeTurns', 'turnMarks'], 'campos novos no fim, como o update fiel');
  assert.deepEqual(atualizado.nativeTurns, [{user: 'u1', messageId: 'msg_1'}, {user: 'u2', messageId: 'msg_2'}]);
  assert.deepEqual(Object.keys(atualizado.nativeTurns[0]), CAMPOS_TURNO);
  assert.deepEqual(atualizado.turnMarks, [
    {turnKey: 'u1', text: 'Modelo indisponível (novo).', state: 'pick', at: 20},
    {turnKey: 'u2', text: 'Escolha outro.', state: 'pending', at: 11},
  ], 'última marca da mesma chave vence no mesmo lugar; inválidas saem; estado ausente vira pending');
  for (const marca of atualizado.turnMarks) assert.deepEqual(Object.keys(marca), CAMPOS_MARCA);
  assert.deepEqual(JSON.parse(String(mapa.get(nome))), atualizado);
  assert.equal(String(mapa.get(nome)).endsWith('\n'), false);

  mapa.set(nome, JSON.stringify({
    ...atualizado,
    turnMarks: Array.from({length: 205}, (_, at) => ({turnKey: `k${at}`, text: `m${at}`, state: 'pick', at: at + 1})),
    nativeTurns: Array.from({length: 205}, (_, at) => ({user: `u${at}`, messageId: `msg_${at}`})),
  }));
  assert.equal(await loja.lerConversaNativa(invoke, id), null, '205 nativeTurns invalida o descritor (teto 200)');
  mapa.set(nome, JSON.stringify({...atualizado, nativeTurns: Array.from({length: 200}, (_, at) => ({user: `u${at}`, messageId: `msg_${at}`})), turnMarks: Array.from({length: 205}, (_, at) => ({turnKey: `k${at}`, text: `m${at}`, state: 'pick', at: at + 1}))}));
  const lido = await loja.lerConversaNativa(invoke, id);
  assert.equal(lido.nativeTurns.length, 200);
  assert.equal(lido.turnMarks.length, 200, 'marcas acima do teto 200 são cortadas na leitura');
  assert.deepEqual(lido.turnMarks[0], {turnKey: 'k0', text: 'm0', state: 'pick', at: 1});
  assert.equal(lido.turnMarks[199].turnKey, 'k199');

  mapa.set(nome, JSON.stringify({...atualizado, turnMarks: 'lixo'}));
  const tolerante = await loja.lerConversaNativa(invoke, id);
  assert.ok(tolerante, 'turnMarks malformado não invalida a conversa (validador antigo ignora)');
  assert.equal(Object.hasOwn(tolerante, 'turnMarks'), false, 'marca malformada é descartada por completo');

  const antes = mapa.get(nome);
  await assert.rejects(loja.atualizarConversaNativa(invoke, id, {nativeTurns: [{user: 'u1'}]}), /nativeTurns/);
  await assert.rejects(loja.atualizarConversaNativa(invoke, id, {nativeTurns: Array.from({length: 201}, () => ({user: 'u', messageId: 'm'}))}), /nativeTurns/);
  assert.equal(mapa.get(nome), antes, 'patch inválido não regrava');
  const semTurnos = await loja.atualizarConversaNativa(invoke, id, {nativeTurns: null});
  assert.equal(Object.hasOwn(semTurnos, 'nativeTurns'), false, 'null remove nativeTurns');
});

test('loja-conversa: upsert preserva o at original, prune poda por uuid/serverId e append grava no descritor', async () => {
  const loja = await import('../casca-real/loja-conversa.mjs');
  const {mapa, invoke} = lojaMemoria();
  const id = '22222222-2222-4222-8222-222222222222';
  const nome = `opencode-${id}.json`;
  await loja.gravarConversaNativa(invoke, loja.criarConversaNativa({id, courseId: 'curso-b1', started: T(1)}));

  const primeiro = await loja.acrescentarMarcaTurno(invoke, id, {turnKey: 'u1', text: 'Modelo indisponível.', state: 'pending', at: 100});
  assert.deepEqual(primeiro.turnMarks, [{turnKey: 'u1', text: 'Modelo indisponível.', state: 'pending', at: 100}]);
  const atualizada = await loja.acrescentarMarcaTurno(invoke, id, {turnKey: 'u1', text: 'Troquei para o padrão.', state: 'fallback', at: 250});
  assert.deepEqual(atualizada.turnMarks, [{turnKey: 'u1', text: 'Troquei para o padrão.', state: 'fallback', at: 100}], 'o at da recusa original não anda');
  const segunda = await loja.acrescentarMarcaTurno(invoke, id, {turnKey: 'msg_2', text: 'Escolha outro.', state: 'pick', at: 300});
  assert.deepEqual(segunda.turnMarks.map((/** @type {any} */ m) => m.turnKey), ['u1', 'msg_2']);
  const invalida = await loja.acrescentarMarcaTurno(invoke, id, {turnKey: 'u1', text: '   ', state: 'pending', at: 400});
  assert.deepEqual(invalida.turnMarks, segunda.turnMarks, 'marca inválida não apaga a anterior');
  assert.equal(await loja.acrescentarMarcaTurno(invoke, '33333333-3333-4333-8333-333333333333', {turnKey: 'u1', text: 'x', at: 1}), null, 'ausente devolve null');
  mapa.set(nome, '{corrompido');
  assert.equal(await loja.acrescentarMarcaTurno(invoke, id, {turnKey: 'u1', text: 'x', at: 1}), null, 'corrompido devolve null como o read fiel');

  const descritor = loja.criarConversaNativa({id, courseId: 'curso-b1', started: T(1)});
  descritor.turnMarks = [
    {turnKey: 'u1', text: 'fica pela uuid', state: 'pending', at: 1},
    {turnKey: 'msg_2', text: 'fica pelo serverId', state: 'pick', at: 2},
    {turnKey: 'u3', text: 'sai', state: 'fallback', at: 3},
  ];
  const podado = loja.aplicarPatchConversa(descritor, {messages: [
    {role: 'user', uuid: 'u1', content: [{type: 'text', text: 'oi'}]},
    {role: 'assistant', content: [{type: 'text', text: 'olá'}]},
    {role: 'user', serverId: 'msg_2', content: [{type: 'text', text: 'de novo'}]},
  ]});
  assert.deepEqual(podado.turnMarks, [
    {turnKey: 'u1', text: 'fica pela uuid', state: 'pending', at: 1},
    {turnKey: 'msg_2', text: 'fica pelo serverId', state: 'pick', at: 2},
  ], 'prune descarta chave que não casa com uuid/serverId de pergunta');
  const semChaves = loja.aplicarPatchConversa(descritor, {messages: [{role: 'user', content: [{type: 'text', text: 'sem uuid'}]}]});
  assert.deepEqual(semChaves.turnMarks, descritor.turnMarks, 'sem chave nas mensagens preserva as marcas');
  const semUsuarios = loja.aplicarPatchConversa(descritor, {messages: []});
  assert.deepEqual(semUsuarios.turnMarks, descritor.turnMarks, 'sem perguntas preserva as marcas');
  assert.equal(Object.hasOwn(loja.aplicarPatchConversa(descritor, {turnMarks: null}), 'turnMarks'), false);
  const ambos = loja.aplicarPatchConversa(descritor, {
    messages: [{role: 'user', uuid: 'u9', content: [{type: 'text', text: 'nova'}]}],
    turnMarks: [{turnKey: 'u9', text: 'nova marca', state: 'pick', at: 9}, {turnKey: 'u8', text: 'órfã', state: 'pick', at: 8}],
  });
  assert.deepEqual(ambos.turnMarks, [{turnKey: 'u9', text: 'nova marca', state: 'pick', at: 9}], 'patch com messages+turnMarks poda as marcas do patch');
  const {injetarMarcasTurno} = await import('../casca-real/marcas-turno.mjs');
  const injetadas = injetarMarcasTurno(
    [{role: 'user', uuid: 'u9', content: [{type: 'text', text: 'nova'}]}, {role: 'assistant', content: [{type: 'text', text: 'ok'}]}],
    [{turnKey: 'u9', text: ' Modelo indisponível. ', state: 'pending', at: 50}, {turnKey: 'outra', text: 'não casa', at: 1}],
  );
  assert.deepEqual(injetadas, [
    {role: 'user', uuid: 'u9', content: [{type: 'text', text: 'nova'}]},
    {role: 'assistant', content: [], timestamp: 50, turnMark: {turnKey: 'u9', text: 'Modelo indisponível.', state: 'pending', at: 50}},
    {role: 'assistant', content: [{type: 'text', text: 'ok'}]},
  ]);
});

test('loja-conversa: recoverNativeConversation converte transmitting/accepted em uncertain e preserva nativeTurns/turnMarks', async () => {
  const loja = await import('../casca-real/loja-conversa.mjs');
  for (const status of ['transmitting', 'accepted']) {
    const {mapa, chamadas, invoke} = lojaMemoria();
    const id = '44444444-4444-4444-8444-444444444444';
    const nome = `opencode-${id}.json`;
    const base = {
      ...loja.criarConversaNativa({id, courseId: 'curso-b1', started: T(1)}),
      delivery: {id: 'd1', status},
      nativeTurns: [{user: 'u1', messageId: 'msg_1'}],
      turnMarks: [{turnKey: 'msg_1', text: 'Modelo indisponível.', state: 'pending', at: 7}, {turnKey: '', text: 'x', at: 1}],
    };
    mapa.set(nome, JSON.stringify(base));
    chamadas.length = 0;
    const recuperado = await loja.recuperarConversaNativa(invoke, id);
    assert.equal(recuperado.delivery.status, 'uncertain', `${status} em voo vira uncertain`);
    assert.deepEqual(recuperado.nativeTurns, [{user: 'u1', messageId: 'msg_1'}], 'nativeTurns preservado');
    assert.deepEqual(recuperado.turnMarks, [{turnKey: 'msg_1', text: 'Modelo indisponível.', state: 'pending', at: 7}], 'turnMarks sanitizado e preservado');
    assert.deepEqual(JSON.parse(String(mapa.get(nome))).delivery, {id: 'd1', status: 'uncertain'}, 'grava a entrega incerta no descritor');
    assert.ok(chamadas.every((c) => c === 'casca_conversa_ler' || c === 'casca_conversa_gravar' || c === 'casca_conversa_turno_remover'), 'comandos do descritor e do sidecar .turn');
  }
  for (const status of ['settled', 'refused', 'uncertain', null]) {
    const {mapa, chamadas, invoke} = lojaMemoria();
    const id = '55555555-5555-4555-8555-555555555555';
    const nome = `opencode-${id}.json`;
    const base = {...loja.criarConversaNativa({id, courseId: 'curso-b1', started: T(1)}), ...(status ? {delivery: {id: 'd1', status}} : {}), nativeTurns: [{user: 'u1', messageId: 'msg_1'}]};
    mapa.set(nome, JSON.stringify(base));
    chamadas.length = 0;
    const lido = await loja.recuperarConversaNativa(invoke, id);
    assert.deepEqual(lido, base);
    assert.deepEqual(chamadas, ['casca_conversa_ler', 'casca_conversa_ler'], `status ${status} não regrava (lê descritor e sidecar .turn)`);
  }
  {
    const {invoke} = lojaMemoria();
    assert.equal(await loja.recuperarConversaNativa(invoke, '66666666-6666-4666-8666-666666666666'), null, 'ausente devolve null');
    const id = '77777777-7777-4777-8777-777777777777';
    const corroido = lojaMemoria();
    corroido.mapa.set(`opencode-${id}.json`, '{corrompido');
    corroido.chamadas.length = 0;
    await assert.rejects(loja.recuperarConversaNativa(corroido.invoke, id), /Descritor de sessão inválido/);
    assert.ok(corroido.chamadas.every((c) => c === 'casca_conversa_ler'), 'corrompido lança sem regravar');
  }
});

/* ---- shim principal (connect/openSession/exportChat/prompt/retry) ---- */

const dirBase = path.join(RAIZ_TESTE, 'principal');
const CONVERSAS = path.join(dirBase, 'conversations');
const RAIZ_WORKSPACES = path.join(dirBase, 'runtime', 'opencode-workspaces');
const EXPORTADOS = path.join(dirBase, 'exportados');
fs.mkdirSync(dirBase, {recursive: true});
/** @type {Map<string, string>} */
const estudo = new Map();
/** @type {Array<{metodo: string, rota: string, corpo: any}>} */
const chamadasTutor = [];
/** @type {Map<string, {id: string, messages: any[]}>} */
const servidorSessoes = new Map();
const contador = {n: 0};

function tutorHttpFake(/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {string | null} */ corpoTexto) {
  /** @type {any} */
  let corpo = null;
  try { corpo = corpoTexto ? JSON.parse(corpoTexto) : null; } catch { corpo = null; }
  chamadasTutor.push({metodo, rota, corpo});
  if (metodo === 'POST' && rota === '/api/session') {
    const id = typeof corpo?.id === 'string' && corpo.id ? corpo.id : `ses_servidor_${++contador.n}`;
    if (!servidorSessoes.has(id)) servidorSessoes.set(id, {id, messages: []});
    return {status: 200, payload: {data: {id}}};
  }
  if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: MODELOS_HTTP};
  if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}}};
  if (metodo === 'GET' && (rota.startsWith('/api/integration') || rota.startsWith('/api/command'))) return {status: 200, payload: {data: []}};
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
    if (metodo === 'POST' && cauda === '/revert/stage') return {status: 200, payload: {data: {}}};
    if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
    if (metodo === 'POST' && cauda.startsWith('/interrupt')) return {status: 200, payload: {data: {interrupted: false}}};
    return {status: 404, payload: null};
  }
  return {status: 404, payload: null};
}

async function invokePrincipal(/** @type {string} */ comando, /** @type {any} */ args = {}) {
  if (comando === 'casca_config') {
    return {dir: dirBase, estadoJson: JSON.stringify({courseId: 'curso-b1', activeCourseId: 'curso-b1'}), pdf: null, medir: false,
      tutorFake: false, tutorReal: true, tutorBinario: '/fake/opencode', capturarDisponivel: false};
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
    const pasta = path.join(RAIZ_WORKSPACES, String(args.id ?? ''));
    fs.mkdirSync(pasta, {recursive: true});
    return pasta;
  }
  if (comando === 'casca_tutor_http') return tutorHttpFake(String(args.metodo || ''), String(args.rota || ''), args.corpo ?? null);
  if (comando === 'casca_estudo_ler') return estudo.get(String(args.nome || '')) ?? null;
  if (comando === 'casca_estudo_gravar') { estudo.set(String(args.nome || ''), String(args.texto || '')); return undefined; }
  if (comando === 'casca_conversa_ler') {
    const arquivo = path.join(CONVERSAS, String(args.nome || ''));
    return fs.existsSync(arquivo) ? fs.readFileSync(arquivo, 'utf8') : null;
  }
  if (comando === 'casca_conversa_gravar') {
    const nome = String(args.nome || '');
    if (!/^(opencode|claude)-[0-9a-f-]{36}\.json(?:\.turn)?$/.test(nome)) throw Error(`casca_conversa_gravar: nome inválido ${nome}`);
    fs.mkdirSync(CONVERSAS, {recursive: true});
    const arquivo = path.join(CONVERSAS, nome);
    fs.writeFileSync(arquivo, String(args.texto));
    return arquivo;
  }
  if (comando === 'casca_conversa_turno_remover') {
    const arquivo = path.join(CONVERSAS, `${String(args.nome || '')}.turn`);
    if (!fs.existsSync(arquivo)) return false;
    fs.unlinkSync(arquivo);
    return true;
  }
  if (comando === 'casca_exportar_chat') {
    fs.mkdirSync(EXPORTADOS, {recursive: true});
    const alvo = path.join(EXPORTADOS, String(args.nome || 'exportado.md'));
    fs.writeFileSync(alvo, String(args.texto || ''));
    return {saved: true, file: alvo};
  }
  if (comando === 'casca_lateral_listar') return [];
  if (comando === 'casca_lateral_ler') return null;
  if (comando === 'casca_lateral_antiga_ler') return null;
  if (comando === 'casca_legado_listar') return [];
  if (comando === 'casca_legado_ler' || comando === 'casca_legado_ler_base64') return null;
  return undefined;
}

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
const __estadoLoja = criarEstadoLojaFiel();
globalThis.__TAURI_INTERNALS__ = {invoke: __estadoLoja.embrulhar(invokePrincipal)};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;
await desk.init();

/** @type {Map<string, Array<(evento: any) => void>>} */
const ouvintesEvento = new Map();
globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(e: any) => void} */ ouvinte) => {
  if (!ouvintesEvento.has(canal)) ouvintesEvento.set(canal, []);
  ouvintesEvento.get(canal)?.push(ouvinte);
  return () => {};
}}};
function emitirEvento(/** @type {string} */ canal, /** @type {any} */ payload) {
  for (const ouvinte of ouvintesEvento.get(canal) || []) ouvinte({payload});
}

const lojaTutor = () => lojaTutorDaFila(__estadoLoja, lerDescritor);
const arquivoDescritor = (/** @type {string} */ id) => path.join(CONVERSAS, `opencode-${id}.json`);
const lerDescritor = (/** @type {string} */ id) => JSON.parse(fs.readFileSync(arquivoDescritor(id), 'utf8'));
const lerLado = (/** @type {string} */ id) => JSON.parse(fs.readFileSync(`${arquivoDescritor(id)}.turn`, 'utf8'));
const gravarDescritor = (/** @type {string} */ id, /** @type {any} */ d) => fs.writeFileSync(arquivoDescritor(id), JSON.stringify(d));

test('shim principal: openSession recupera entrega em voo e injeta turnMarks nas mensagens do descritor', async () => {
  const carga = await desk.connect();
  assert.ok(carga.session);
  const loja = lojaTutor();
  const atual = loja.sessions[0];
  const arquivo = lerDescritor(atual.id);
  const descritor = {
    ...arquivo,
    delivery: {id: 'd-inicial', status: 'accepted'},
    nativeTurns: [{user: 'u1', messageId: 'msg_1'}],
    turnMarks: [{turnKey: 'msg_srv_1', text: 'Modelo indisponível.', state: 'pending', at: 1000}],
  };
  gravarDescritor(atual.id, descritor);
  const sessao = servidorSessoes.get(atual.nativeSessionId);
  sessao.messages.push(
    {id: 'msg_srv_1', type: 'user', text: 'pergunta antiga', time: {created: 100}},
    {id: 'msg_srv_2', type: 'assistant', content: [{type: 'text', text: 'resposta antiga'}], time: {created: 200}},
  );
  const aberta = await desk.openSession(atual.path);
  const indice = aberta.messages.findIndex((/** @type {any} */ m) => m.role === 'user' && m.content?.[0]?.text === 'pergunta antiga');
  assert.ok(indice >= 0, 'histórico do servidor presente');
  assert.deepEqual(aberta.messages[indice + 1], {
    role: 'assistant', content: [], timestamp: 1000,
    turnMark: {turnKey: 'msg_srv_1', text: 'Modelo indisponível.', state: 'pending', at: 1000},
  }, 'marca injetada logo depois da pergunta dona');
  const salvo = lerDescritor(atual.id);
  assert.equal(salvo.delivery.status, 'uncertain', 'entrega em voo recuperada vira uncertain no disco');
  assert.deepEqual(salvo.nativeTurns, [{user: 'u1', messageId: 'msg_1'}], 'recovery preserva nativeTurns');
  assert.deepEqual(salvo.turnMarks, [{turnKey: 'msg_srv_1', text: 'Modelo indisponível.', state: 'pending', at: 1000}]);
});

test('shim principal: marca de evento de recusa grava turnMarks no descritor da sessão', async (t) => {
  const {marcaDeTurnoDoEvento, registrarMarcaDeTurno} = await import('../casca-real/apoio-shim.mjs');
  assert.equal(typeof registrarMarcaDeTurno, 'function');
  assert.deepEqual(marcaDeTurnoDoEvento({type: 'turn_mark', turnKey: 'msg_1', message: ' Modelo indisponível. ', at: 55}), {turnKey: 'msg_1', text: 'Modelo indisponível.', state: 'pending', at: 55});
  /* Evento sem `at` usa o relógio: congelado, porque duas leituras podiam cair
     em milissegundos diferentes (CI 50192627571, Linux). */
  const relogio = t.mock.method(Date, 'now', () => 777);
  assert.deepEqual(marcaDeTurnoDoEvento({type: 'desk_warn', code: 'OPENCODE_MODEL_UNAVAILABLE', turnId: 't1', message: 'Troquei.', applied: true}), {turnKey: 't1', text: 'Troquei.', state: 'fallback', at: 777});
  relogio.mock.restore();
  assert.equal(marcaDeTurnoDoEvento({type: 'desk_warn', code: 'OPENCODE_MODEL_UNAVAILABLE', turnId: 't1', message: 'Troquei.', applied: false})?.state, 'pick');
  assert.equal(marcaDeTurnoDoEvento({type: 'desk_warn', code: 'OUTRO', message: 'x', turnId: 't1'}), null);
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  const gravado = await registrarMarcaDeTurno(invokePrincipal, atual.id, {type: 'turn_mark', turnKey: 'msg_evento', message: 'Modelo indisponível.', at: 321});
  assert.equal(gravado.delivery.status, 'uncertain');
  const salvo = lerDescritor(atual.id);
  assert.deepEqual(salvo.turnMarks, [
    {turnKey: 'msg_srv_1', text: 'Modelo indisponível.', state: 'pending', at: 1000},
    {turnKey: 'msg_evento', text: 'Modelo indisponível.', state: 'pending', at: 321},
  ]);
});

test('shim principal: prompt e retry gravam nativeTurns (retry troca a última entrada) e exportChat inclui a marca', async () => {
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  const prompts = () => chamadasTutor.filter((c) => c.metodo === 'POST' && /\/prompt$/.test(c.rota));
  await desk.prompt({text: 'primeira pergunta'});
  const id1 = String(prompts().at(-1)?.corpo?.id || '');
  assert.match(id1, /^msg/);
  const d1 = lerLado(atual.id);
  assert.equal(d1.nativeTurns.length, 1);
  assert.deepEqual(Object.keys(d1.nativeTurns[0]), CAMPOS_TURNO);
  assert.equal(d1.nativeTurns[0].messageId, id1);
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});

  await desk.prompt({text: 'segunda pergunta'});
  const id2 = String(prompts().at(-1)?.corpo?.id || '');
  const d2 = lerLado(atual.id);
  assert.equal(d2.nativeTurns.length, 2);
  assert.deepEqual(d2.nativeTurns.map((/** @type {any} */ t) => t.messageId), [id1, id2]);

  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});
  const retorno = await desk.retryLastTurn();
  assert.equal(retorno.retried, true);
  const id3 = String(prompts().at(-1)?.corpo?.id || '');
  const stage = chamadasTutor.filter((c) => c.rota.endsWith('/revert/stage')).at(-1);
  assert.equal(stage?.corpo?.messageID, id2, 'retry usa o messageId do último nativeTurns');
  const d3 = lerDescritor(atual.id);
  const lado3 = lerLado(atual.id);
  assert.equal(lado3.nativeTurns.length, 2, 'retry substitui a última pergunta, não empilha');
  assert.deepEqual(lado3.nativeTurns.map((/** @type {any} */ t) => t.messageId), [id1, id3]);

  /* Assenta o turno do retry antes de trocar o retrato pelo cenário da marca:
     o export grava o turno em voo antes de ler o descritor
     (`chat-export-host.cjs:58`, `service.flush()` fiel). */
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});
  for (let tentativa = 0; tentativa < 200 && fs.existsSync(`${arquivoDescritor(atual.id)}.turn`); tentativa += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(fs.existsSync(`${arquivoDescritor(atual.id)}.turn`), false, 'sidecar do retry assentado');

  const paraExportar = {
    ...d3,
    messages: [
      {role: 'user', uuid: 'u_export', content: [{type: 'text', text: 'pergunta exportada'}]},
      {role: 'assistant', content: [{type: 'text', text: 'resposta exportada'}]},
    ],
    turnMarks: [{turnKey: 'u_export', text: 'Modelo indisponível.', state: 'pending', at: 500}],
  };
  gravarDescritor(atual.id, paraExportar);
  const resultado = await desk.exportChat();
  assert.equal(resultado.saved, true);
  const corpo = fs.readFileSync(String(resultado.file), 'utf8');
  const marca = corpo.indexOf('## OpenCode\n\n> Modelo indisponível.');
  const resposta = corpo.indexOf('## OpenCode\n\nresposta exportada');
  assert.ok(marca >= 0, 'marca de recusa entra no Markdown exportado');
  assert.ok(resposta > marca, 'marca sai depois da pergunta dona e antes da resposta');
  assert.match(corpo, /## Você\n\npergunta exportada/);
});

/* ---- shim lateral (criarLateral) ---- */

function baseLateral(/** @type {string} */ rotulo) {
  const dir = path.join(RAIZ_TESTE, `lateral-${rotulo}`);
  const base = {
    dirBase: dir,
    PASTA_LATERAIS: path.join(dir, 'sidechats'),
    PASTA_CONVERSAS: path.join(dir, 'conversations'),
    PASTA_ESTUDO: path.join(dir, 'estudo'),
    RAIZ_WORKSPACES: path.join(dir, 'runtime', 'opencode-workspaces'),
  };
  fs.mkdirSync(dir, {recursive: true});
  return base;
}

function criarAmbienteLateral(/** @type {ReturnType<typeof baseLateral>} */ base, {legado = {mapping: {}, descriptors: {}}} = {}) {
  const {PASTA_LATERAIS, PASTA_CONVERSAS, PASTA_ESTUDO, RAIZ_WORKSPACES} = base;
  /** @type {Array<{metodo: string, rota: string, corpo: any}>} */
  const chamadas = [];
  /** @type {Map<string, {id: string, messages: any[]}>} */
  const servidor = new Map();
  const contador = {n: 0};
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_estudo_ler') {
      const arquivo = path.join(PASTA_ESTUDO, String(args.nome || ''));
      return fs.existsSync(arquivo) ? fs.readFileSync(arquivo, 'utf8') : null;
    }
    if (comando === 'casca_estudo_gravar') {
      fs.mkdirSync(PASTA_ESTUDO, {recursive: true});
      fs.writeFileSync(path.join(PASTA_ESTUDO, String(args.nome || '')), String(args.texto || ''));
      return null;
    }
    if (comando === 'casca_conversa_ler') {
      const arquivo = path.join(PASTA_CONVERSAS, String(args.nome || ''));
      return fs.existsSync(arquivo) ? fs.readFileSync(arquivo, 'utf8') : null;
    }
    if (comando === 'casca_conversa_gravar') {
      const nome = String(args.nome || '');
      if (!/^(opencode|claude)-[0-9a-f-]{36}\.json(?:\.turn)?$/.test(nome)) throw Error(`nome inválido: ${nome}`);
      fs.mkdirSync(PASTA_CONVERSAS, {recursive: true});
      const arquivo = path.join(PASTA_CONVERSAS, nome);
      fs.writeFileSync(arquivo, String(args.texto || ''));
      return arquivo;
    }
    if (comando === 'casca_conversa_turno_remover') {
      const arquivo = path.join(PASTA_CONVERSAS, `${String(args.nome || '')}.turn`);
      if (!fs.existsSync(arquivo)) return false;
      fs.unlinkSync(arquivo);
      return true;
    }
    if (comando === 'casca_conversa_anexo_gravar') {
      const pasta = path.join(PASTA_CONVERSAS, 'attachments', String(args.nome || '').slice(0, -'.json'.length));
      const alvo = path.join(pasta, String(args.anexo || ''));
      if (fs.existsSync(alvo)) return alvo;
      fs.mkdirSync(pasta, {recursive: true});
      fs.writeFileSync(alvo, Buffer.from(String(args.base64 || ''), 'base64'));
      return alvo;
    }
    if (comando === 'casca_lateral_listar') {
      if (!fs.existsSync(PASTA_LATERAIS)) return [];
      return fs.readdirSync(PASTA_LATERAIS).filter((nome) => fs.statSync(path.join(PASTA_LATERAIS, nome)).isFile()).sort();
    }
    if (comando === 'casca_lateral_ler') {
      const arquivo = path.join(PASTA_LATERAIS, String(args.nome || ''));
      return fs.existsSync(arquivo) ? fs.readFileSync(arquivo, 'utf8') : null;
    }
    if (comando === 'casca_lateral_gravar') {
      const nome = String(args.nome || '');
      if (!/^(index|sc-[0-9a-f-]{36})\.json$/.test(nome)) throw Error(`nome lateral inválido: ${nome}`);
      fs.mkdirSync(PASTA_LATERAIS, {recursive: true});
      const arquivo = path.join(PASTA_LATERAIS, nome);
      fs.writeFileSync(arquivo, String(args.texto || ''));
      return arquivo;
    }
    if (comando === 'casca_lateral_antiga_ler') return null;
    if (comando === 'casca_lateral_antiga_remover') return false;
    if (comando === 'casca_tutor_pasta_conversa') return path.join(RAIZ_WORKSPACES, String(args.id || ''));
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_legado_listar') return [];
    if (comando === 'casca_legado_ler' || comando === 'casca_legado_ler_base64') return null;
    return null;
  };
  const tutorHttp = async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
    chamadas.push({metodo, rota, corpo});
    if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
    if (metodo === 'PUT' && rota.includes('/instructions/entries/')) return {status: 204, payload: null};
    if (metodo === 'POST' && rota === '/api/session') {
      const id = typeof corpo?.id === 'string' && corpo.id ? corpo.id : `ses_servidor_${++contador.n}`;
      if (!servidor.has(id)) servidor.set(id, {id, messages: []});
      return {status: 200, payload: {data: {id}}};
    }
    const casa = /^\/api\/session\/([^/]+)(\/.*)?$/.exec(rota.split('?')[0]);
    if (!casa) return {status: 404, payload: null};
    const id = decodeURIComponent(casa[1]);
    const cauda = casa[2] || '';
    const sessao = servidor.get(id);
    if (metodo === 'GET' && cauda === '' && sessao) return {status: 200, payload: {data: {id}}};
    if (metodo === 'GET' && cauda === '/message') return {status: 200, payload: {data: sessao?.messages || []}};
    if (metodo === 'POST' && cauda === '/prompt' && sessao) {
      const idMensagem = String(corpo?.id || `msg_${Date.now()}`);
      sessao.messages.push({id: idMensagem, type: 'user', text: String(corpo?.text || ''), time: {created: Date.now()}});
      return {status: 200, payload: {data: {type: 'user', id: idMensagem, sessionID: id}}};
    }
    if (metodo === 'POST' && cauda.startsWith('/interrupt')) return {status: 200, payload: {data: {interrupted: false}}};
    if (!sessao) return {status: 404, payload: {_tag: 'SessionNotFound'}};
    return {status: 404, payload: null};
  };
  let contadorIds = 0;
  const lateral = criarLateral({
    invoke, tutorHttp,
    garantirTutor: async () => {},
    tutorLigado: () => true,
    registrarReal: () => {},
    registrarChamada: () => {},
    stubNomeado: () => async () => ({}),
    sessaoPrincipal: () => ({id: 'tutor/ses_local_1', path: 'tutor/ses_local_1', courseId: 'curso-b1'}),
    historicoPrincipal: async () => [],
    estudoAtual: () => ({title: '', xopp: ''}),
    estudoDesligado: () => true,
    nomeCurso: () => '',
    caminhosAutorizados: () => [],
    xoppPermitido: () => false,
    idioma: () => 'pt-BR',
    modeloPrincipal: () => 'opencode/fake-1',
    tradutorPrincipalOcupado: () => false,
    cartao: () => ({metodos: {cardList: async () => []}}),
    definirSessaoCartaoForcada: () => {},
    uuid: () => `00000000-0000-4000-8000-${String(++contadorIds).padStart(12, '0')}`,
    lerLateralLegado: async () => legado,
  });
  return {lateral, chamadas, invoke};
}

function descritorLateralSeed(/** @type {string} */ id, /** @type {string} */ caminhoNativo, /** @type {string} */ deliveryStatus, /** @type {any[]} */ messages = []) {
  return {
    schemaVersion: 1, id, engine: 'opencode', courseId: 'curso-b1', mainSession: 'tutor/ses_local_1',
    createdAt: T(3), updatedAt: T(3), draft: '', messages, delivery: {id: 'd-lat', status: deliveryStatus, at: T(4)},
    context: {mainSession: 'tutor/ses_local_1', refs: [], study: {title: '', xopp: ''}, at: T(3), digest: 'd', key: 'k'},
    contextDeliveredKey: '', session: null, claude: caminhoNativo,
  };
}

function nativoLateralSeed(/** @type {string} */ id, /** @type {string} */ nativeSessionId, /** @type {string} */ deliveryStatus, /** @type {any[]} */ extra = []) {
  return {
    schemaVersion: 1, engine: 'opencode', id, nativeSessionId, nativeEstablished: true,
    courseId: 'curso-b1', started: T(3), preview: '', delivery: {id: 'd-lat', status: deliveryStatus}, ...extra,
  };
}

test('shim lateral: prompt grava nativeTurns no descritor nativo', async () => {
  const base = baseLateral('prompt');
  const {lateral, chamadas} = criarAmbienteLateral(base);
  const aberto = await lateral.metodos.sidechatOpen({refs: []});
  const id = String(aberto.id);
  const lateralFile = path.join(base.PASTA_LATERAIS, `${id}.json`);
  const caminhoNativo = JSON.parse(fs.readFileSync(lateralFile, 'utf8')).claude;
  assert.ok(typeof caminhoNativo === 'string' && caminhoNativo, 'descritor nativo criado');
  const envio = await lateral.metodos.sidechatPrompt({id, text: 'pergunta do lateral'});
  assert.equal(envio.sent, true, JSON.stringify(envio));
  const prompt = chamadas.filter((c) => c.metodo === 'POST' && /\/prompt$/.test(c.rota)).at(-1);
  const lado = JSON.parse(fs.readFileSync(`${caminhoNativo}.turn`, 'utf8'));
  assert.equal(Array.isArray(lado.nativeTurns), true, 'nativeTurns grava no .turn do descritor nativo (native-persistence.cjs:78-86)');
  assert.equal(lado.nativeTurns.length, 1);
  assert.deepEqual(Object.keys(lado.nativeTurns[0]), CAMPOS_TURNO);
  assert.equal(lado.nativeTurns[0].messageId, String(prompt?.corpo?.id));
  assert.equal(lado.nativeTurns[0].user, String(lado.nativeTurns[0].user));
  assert.equal(Object.hasOwn(JSON.parse(fs.readFileSync(caminhoNativo, 'utf8')), 'nativeTurns'), false,
    'o descritor só recebe nativeTurns na gravação completa/recuperação (conversations.cjs:368-373)');
});

test('shim lateral: turnMarks do descritor nativo são sanitizados e injetados; gravar messages poda pela pergunta', async () => {
  const base = baseLateral('marcas');
  const SC = 'sc-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const UN = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const caminhoNativo = path.join(base.PASTA_CONVERSAS, `opencode-${UN}.json`);
  fs.mkdirSync(base.PASTA_LATERAIS, {recursive: true});
  fs.mkdirSync(base.PASTA_CONVERSAS, {recursive: true});
  const mensagens = [
    {role: 'user', serverId: 'msg_marca', content: [{type: 'text', text: 'pergunta marcada'}]},
    {role: 'assistant', content: [{type: 'text', text: 'resposta'}]},
  ];
  fs.writeFileSync(path.join(base.PASTA_LATERAIS, 'index.json'), JSON.stringify({version: 1, mapping: {'tutor/ses_local_1': SC}}));
  fs.writeFileSync(path.join(base.PASTA_LATERAIS, `${SC}.json`), JSON.stringify(descritorLateralSeed(SC, caminhoNativo, 'settled', mensagens)));
  fs.writeFileSync(caminhoNativo, JSON.stringify(nativoLateralSeed(UN, 'ses_lat_1', 'settled', {
    messages: mensagens,
    turnMarks: [
      {turnKey: 'msg_marca', text: '  Modelo indisponível.  ', state: 'pick', at: 77, extra: 1},
      {turnKey: 'u_outra', text: 'fora', state: 'pending', at: 78},
      {turnKey: '', text: 'inválida', at: 99},
    ],
    nativeTurns: [{user: 'u1', messageId: 'msg_1'}],
  })));
  const {lateral, invoke} = criarAmbienteLateral(base);
  const lido = await lateral.metodos.sidechatRead({id: SC});
  const indice = lido.messages.findIndex((/** @type {any} */ m) => m.role === 'user' && m.serverId === 'msg_marca');
  assert.ok(indice >= 0);
  assert.deepEqual(lido.messages[indice + 1], {
    role: 'assistant', content: [], timestamp: 77,
    turnMark: {turnKey: 'msg_marca', text: 'Modelo indisponível.', state: 'pick', at: 77},
  }, 'marca sanitizada e injetada depois da pergunta dona');
  const textoNativoAntes = fs.readFileSync(caminhoNativo, 'utf8');
  await lateral.metodos.sidechatSave({id: SC, draft: 'rascunho'});
  assert.equal(fs.readFileSync(caminhoNativo, 'utf8'), textoNativoAntes,
    'salvar rascunho só grava o descritor lateral; não reescreve o nativo (sidechat-manager.cjs:694)');
  const {atualizarConversaNativa} = await import('../casca-real/loja-conversa.mjs');
  await atualizarConversaNativa(invoke, `opencode-${UN}.json`, {messages: mensagens});
  const nativo = JSON.parse(fs.readFileSync(caminhoNativo, 'utf8'));
  assert.deepEqual(nativo.turnMarks, [
    {turnKey: 'msg_marca', text: 'Modelo indisponível.', state: 'pick', at: 77},
  ], 'atualizar com messages poda marca sem pergunta correspondente (conversations.cjs:344-349)');
  assert.deepEqual(nativo.nativeTurns, [{user: 'u1', messageId: 'msg_1'}], 'atualização preserva nativeTurns');
});

test('shim lateral: abrir recupera e converte entrega em voo do nativo em uncertain e preserva nativeTurns', async () => {
  const base = baseLateral('recover');
  const SC = 'sc-cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const UN = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const caminhoNativo = path.join(base.PASTA_CONVERSAS, `opencode-${UN}.json`);
  fs.mkdirSync(base.PASTA_LATERAIS, {recursive: true});
  fs.mkdirSync(base.PASTA_CONVERSAS, {recursive: true});
  fs.writeFileSync(path.join(base.PASTA_LATERAIS, 'index.json'), JSON.stringify({version: 1, mapping: {'tutor/ses_local_1': SC}}));
  fs.writeFileSync(path.join(base.PASTA_LATERAIS, `${SC}.json`), JSON.stringify(descritorLateralSeed(SC, caminhoNativo, 'accepted')));
  fs.writeFileSync(caminhoNativo, JSON.stringify(nativoLateralSeed(UN, 'ses_lat_rec', 'accepted', {
    nativeTurns: [{user: 'u1', messageId: 'msg_1'}],
  })));
  const {lateral} = criarAmbienteLateral(base);
  const lido = await lateral.metodos.sidechatRead({id: SC});
  assert.equal(lido.delivery.status, 'uncertain');
  const nativo = JSON.parse(fs.readFileSync(caminhoNativo, 'utf8'));
  assert.equal(nativo.delivery.status, 'uncertain', 'recoverNativeConversation marca a entrega do nativo incerta');
  assert.deepEqual(nativo.nativeTurns, [{user: 'u1', messageId: 'msg_1'}], 'recovery preserva nativeTurns');
  const lateralSalvo = JSON.parse(fs.readFileSync(path.join(base.PASTA_LATERAIS, `${SC}.json`), 'utf8'));
  assert.equal(lateralSalvo.delivery.status, 'uncertain');
});

test('shim lateral: wake/garantirCanal recupera entrega em voo do descritor nativo', async () => {
  const base = baseLateral('warm');
  const SC = 'sc-eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const UN = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  const caminhoNativo = path.join(base.PASTA_CONVERSAS, `opencode-${UN}.json`);
  fs.mkdirSync(base.PASTA_LATERAIS, {recursive: true});
  fs.mkdirSync(base.PASTA_CONVERSAS, {recursive: true});
  fs.writeFileSync(path.join(base.PASTA_LATERAIS, 'index.json'), JSON.stringify({version: 1, mapping: {'tutor/ses_local_1': SC}}));
  fs.writeFileSync(path.join(base.PASTA_LATERAIS, `${SC}.json`), JSON.stringify(descritorLateralSeed(SC, caminhoNativo, 'settled')));
  fs.writeFileSync(caminhoNativo, JSON.stringify(nativoLateralSeed(UN, 'ses_lat_warm', 'transmitting', {
    nativeTurns: [{user: 'u1', messageId: 'msg_1'}],
  })));
  const {lateral} = criarAmbienteLateral(base);
  const lido = await lateral.metodos.sidechatRead({id: SC});
  assert.equal(lido.delivery.status, 'settled');
  assert.equal(JSON.parse(fs.readFileSync(caminhoNativo, 'utf8')).delivery.status, 'transmitting', 'abrir só não toca o nativo sem entrega em voo no lateral');
  const aquecido = await lateral.metodos.sidechatWarm({id: SC});
  assert.equal(aquecido.warmed, true);
  const nativo = JSON.parse(fs.readFileSync(caminhoNativo, 'utf8'));
  assert.equal(nativo.delivery.status, 'uncertain', 'canal recupera entrega em voo do nativo como a fiel');
  assert.deepEqual(nativo.nativeTurns, [{user: 'u1', messageId: 'msg_1'}]);
});

process.on('exit', () => fs.rmSync(RAIZ_TESTE, {recursive: true, force: true}));
