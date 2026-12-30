// @ts-check
/* Unidade 1 de loja-principal-fiel: a conversa principal passa a ter o
   descritor nativo da fiel 1.5.3 em `conversations/opencode-<uuid>.json`
   (espelho de `createNativeConversation`/`readNativeConversation`/
   `updateNativeConversation`), sem mudar o índice `sessions`/`current` de
   `tutor-sessoes.json` (unidades 2–5 ficam de fora). `novaDescricao` cria o
   descritor com campos/ordem fiéis e sem newline; `sessaoCorrenteCompleta`/
   `newSession`/`openSession`/`exportChat` leem e gravam o descritor. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarEstadoLojaFiel, lojaTutorDaFila} from './ajuda-estado-loja.mjs';

const dirBase = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-loja-principal-fiel-'));
const CONVERSAS = path.join(dirBase, 'conversations');
const RAIZ_WORKSPACES = path.join(dirBase, 'runtime', 'opencode-workspaces');
const EXPORTADOS = path.join(dirBase, 'exportados');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CAMPOS_CONVERSA = ['schemaVersion', 'engine', 'id', 'nativeSessionId', 'nativeEstablished', 'courseId', 'started', 'preview'];
const T = (s) => 1700000000000 + s * 1000;

const estudo = new Map();
const chamadasTutor = [];
const servidorSessoes = new Map();
const contador = {n: 0};

const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
]};

function tutorHttpFake(/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpoTexto) {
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
    if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
    if (metodo === 'POST' && cauda.startsWith('/interrupt')) return {status: 200, payload: {data: {interrupted: false}}};
    return {status: 404, payload: null};
  }
  return {status: 404, payload: null};
}

async function invokeFake(/** @type {string} */ comando, /** @type {any} */ args = {}) {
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
    const id = String(args?.id ?? '');
    if (!/^[0-9a-f-]{36}$/.test(id)) throw Error(`casca_tutor_pasta_conversa: recebido id ${JSON.stringify(id)}; esperado UUID.`);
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
    const nome = String(args.nome || '');
    if (!/^(opencode|claude)-[0-9a-f-]{36}\.json$/.test(nome)) throw Error(`casca_conversa_gravar: nome inválido ${nome}`);
    fs.mkdirSync(CONVERSAS, {recursive: true});
    const arquivo = path.join(CONVERSAS, nome);
    fs.writeFileSync(arquivo, String(args.texto));
    return arquivo;
  }
  if (comando === 'casca_lateral_listar') return [];
  if (comando === 'casca_lateral_ler') return null;
  if (comando === 'casca_lateral_antiga_ler') return null;
  if (comando === 'casca_legado_listar') return [];
  if (comando === 'casca_legado_ler' || comando === 'casca_legado_ler_base64') return null;
  if (comando === 'casca_exportar_chat') {
    fs.mkdirSync(EXPORTADOS, {recursive: true});
    const alvo = path.join(EXPORTADOS, String(args.nome || 'exportado.md'));
    fs.writeFileSync(alvo, String(args.texto || ''));
    return {saved: true, file: alvo};
  }
  return undefined;
}

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
const __estadoLoja = criarEstadoLojaFiel();
globalThis.__TAURI_INTERNALS__ = {invoke: __estadoLoja.embrulhar(invokeFake)};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;
await desk.init();

test.after(() => fs.rmSync(dirBase, {recursive: true, force: true}));

const lerDescritor = (/** @type {string} */ id) => JSON.parse(fs.readFileSync(path.join(CONVERSAS, `opencode-${id}.json`), 'utf8'));
const lojaTutor = () => lojaTutorDaFila(__estadoLoja, lerDescritor);
const arquivoDescritor = (/** @type {string} */ id) => path.join(CONVERSAS, `opencode-${id}.json`);
const nomesDescritores = () => (fs.existsSync(CONVERSAS) ? fs.readdirSync(CONVERSAS).filter((nome) => /^opencode-[0-9a-f-]{36}\.json$/.test(nome)).sort() : []);

test('connect cria conversations/opencode-<uuid>.json com campos e ordem da fiel, sem newline', async () => {
  const carga = await desk.connect();
  const loja = lojaTutor();
  assert.equal(loja.sessions.length, 1, 'o estado guarda a lista do curso (courseStates[curso].sessions)');
  const registro = loja.sessions[0];
  assert.match(String(registro.id), UUID_RE);
  assert.equal(loja.current, registro.id);
  assert.equal(carga.session, arquivoDescritor(registro.id), 'a sessão é o caminho absoluto do descritor, como na fiel');
  const arquivo = arquivoDescritor(registro.id);
  assert.ok(fs.existsSync(arquivo), `descritor nativo criado em ${arquivo}`);
  const texto = fs.readFileSync(arquivo, 'utf8');
  assert.equal(texto.endsWith('\n'), false, 'JSON.stringify da fiel, sem newline final');
  const descritor = JSON.parse(texto);
  assert.deepEqual(Object.keys(descritor), CAMPOS_CONVERSA, 'campos e ordem de createNativeConversation');
  assert.equal(descritor.schemaVersion, 1);
  assert.equal(descritor.engine, 'opencode');
  assert.equal(descritor.id, registro.id);
  assert.equal(descritor.nativeSessionId, registro.nativeSessionId, 'o ses_ do servidor mora no descritor');
  assert.match(String(descritor.nativeSessionId), /^ses_servidor_/);
  assert.equal(descritor.nativeEstablished, false);
  assert.equal(descritor.courseId, 'curso-b1');
  assert.equal(descritor.started, registro.started);
  assert.equal(descritor.preview, '');
});

test('newSession cria um descritor novo sem tocar o anterior e mantém o índice na loja', async () => {
  const lojaAntes = lojaTutor();
  const primeira = lojaAntes.sessions[0];
  const arquivoPrimeiro = arquivoDescritor(primeira.id);
  const textoPrimeiro = fs.readFileSync(arquivoPrimeiro, 'utf8');
  const nova = await desk.newSession();
  const loja = lojaTutor();
  assert.equal(loja.sessions.length, 2);
  const segunda = loja.sessions[1];
  assert.equal(loja.current, segunda.id);
  assert.equal(nova.session, arquivoDescritor(segunda.id));
  assert.match(String(segunda.id), UUID_RE);
  assert.notEqual(segunda.id, primeira.id);
  assert.equal(fs.readFileSync(arquivoPrimeiro, 'utf8'), textoPrimeiro, 'descritor da primeira conversa intacto');
  const texto = fs.readFileSync(arquivoDescritor(segunda.id), 'utf8');
  assert.equal(texto.endsWith('\n'), false);
  const descritor = JSON.parse(texto);
  assert.deepEqual(Object.keys(descritor), CAMPOS_CONVERSA);
  assert.equal(descritor.id, segunda.id);
  assert.equal(descritor.nativeSessionId, segunda.nativeSessionId);
  assert.equal(descritor.courseId, 'curso-b1');
  assert.equal(descritor.started, segunda.started);
  assert.equal(descritor.preview, '');
  assert.deepEqual(nomesDescritores().length, 2, 'um descritor por conversa');
});

test('openSession lê o descritor e grava nele o ses_ que ainda faltava', async () => {
  const loja = lojaTutor();
  const primeira = loja.sessions[0];
  const arquivo = arquivoDescritor(primeira.id);
  const descritor = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  descritor.nativeSessionId = null;
  descritor.preview = 'Prévia do descritor';
  descritor.model = 'opencode/modelo-lido';
  fs.writeFileSync(arquivo, JSON.stringify(descritor));
  const aberta = await desk.openSession(primeira.path);
  assert.equal(aberta.session, primeira.path);
  const linha = aberta.sessions.find((s) => s.id === primeira.id);
  assert.equal(linha?.preview, 'Prévia do descritor', 'a leitura veio do descritor');
  assert.equal(linha?.model, 'opencode/modelo-lido', 'o modelo do descritor chega ao payload');
  const salvo = lojaTutor().sessions.find((s) => s.id === primeira.id);
  assert.equal(salvo?.preview, 'Prévia do descritor', 'a loja acompanha o descritor');
  assert.equal(salvo?.model, 'opencode/modelo-lido');
  const texto = fs.readFileSync(arquivo, 'utf8');
  assert.equal(texto.endsWith('\n'), false);
  const depois = JSON.parse(texto);
  assert.match(String(depois.nativeSessionId), /^ses_servidor_\d+$/,
    'openSession admite a sessão que faltava no servidor e grava o ses_ no descritor (descriptor.id + prepareNative)');
  assert.equal(depois.preview, 'Prévia do descritor');
  assert.equal(depois.model, 'opencode/modelo-lido');
  assert.ok(chamadasTutor.some((c) => c.metodo === 'POST' && c.rota === '/api/session'
    && !c.corpo?.id && c.corpo?.location?.directory === path.join(RAIZ_WORKSPACES, primeira.id)),
    'a retomada admite a sessão no servidor sem id (o servidor cunha o ses_; opencode-adapter.cjs:191-213)');
});

test('exportChat lê as mensagens do descritor quando o descritor as tem', async () => {
  const loja = lojaTutor();
  const atual = loja.sessions.find((s) => s.id === loja.current);
  assert.ok(atual);
  const arquivo = arquivoDescritor(atual.id);
  const descritor = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  descritor.messages = [
    {role: 'user', content: [{type: 'text', text: 'Pergunta vinda do descritor'}]},
    {role: 'assistant', content: [{type: 'text', text: 'Resposta vinda do descritor'}]},
  ];
  fs.writeFileSync(arquivo, JSON.stringify(descritor));
  const sessaoServidor = servidorSessoes.get(atual.nativeSessionId);
  assert.ok(sessaoServidor);
  sessaoServidor.messages.push({id: 'msg_servidor', type: 'user', text: 'Texto que só está no servidor', time: {created: T(1)}});
  const resultado = await desk.exportChat();
  assert.equal(resultado.saved, true);
  const corpo = fs.readFileSync(resultado.file, 'utf8');
  assert.match(corpo, /## Você\n\nPergunta vinda do descritor/);
  assert.match(corpo, /## OpenCode\n\nResposta vinda do descritor/);
  assert.doesNotMatch(corpo, /Texto que só está no servidor/, 'o descritor manda no export, como na fiel');
});

test('loja-conversa espelha criar/ler/atualizar o descritor nativo da fiel', async () => {
  const {criarConversaNativa, gravarConversaNativa, lerConversaNativa, atualizarConversaNativa} = await import('../casca-real/loja-conversa.mjs');
  /** @type {Map<string, string>} */
  const mapa = new Map();
  const invokeMapa = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_conversa_ler') return mapa.get(String(args.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') { mapa.set(String(args.nome || ''), String(args.texto)); return path.join(CONVERSAS, String(args.nome || '')); }
    return undefined;
  };
  const id = '11111111-1111-4111-8111-111111111111';
  const descritor = criarConversaNativa({id, courseId: 'curso-b1', started: T(1), model: 'opencode/modelo'});
  assert.deepEqual(Object.keys(descritor), [...CAMPOS_CONVERSA, 'model']);
  assert.equal(descritor.nativeSessionId, null);
  assert.equal(descritor.nativeEstablished, false);
  await gravarConversaNativa(invokeMapa, descritor);
  const nome = `opencode-${id}.json`;
  assert.equal(mapa.get(nome), JSON.stringify(descritor), 'grava JSON.stringify sem newline');
  assert.deepEqual(await lerConversaNativa(invokeMapa, id), descritor);
  const atualizado = await atualizarConversaNativa(invokeMapa, id, {nativeSessionId: 'ses_srv1', nativeEstablished: true});
  assert.equal(atualizado.nativeSessionId, 'ses_srv1');
  assert.equal(atualizado.nativeEstablished, true);
  const semModelo = await atualizarConversaNativa(invokeMapa, id, {model: null});
  assert.equal(Object.hasOwn(semModelo, 'model'), false, 'null remove o opcional');
  const antes = mapa.get(nome);
  await assert.rejects(atualizarConversaNativa(invokeMapa, id, {nativeSessionId: 'ses_outro'}), /imutável/i);
  assert.equal(mapa.get(nome), antes, 'patch recusado não regrava o arquivo');
  await assert.rejects(atualizarConversaNativa(invokeMapa, id, {preview: 'x'.repeat(4001)}), /preview/i);
  assert.equal(mapa.get(nome), antes, 'patch inválido mantém o descritor anterior');
  mapa.set(nome, '{corrompido');
  assert.equal(await lerConversaNativa(invokeMapa, id), null, 'corrompido não vira conversa');
  await assert.rejects(atualizarConversaNativa(invokeMapa, id, {preview: 'ok'}), /inválido/i);
});
