// @ts-check
/* Unidade 5: entrega da conversa principal no sidecar `.turn` e no descritor
   como a fiel 1.5.3 — aceite grava delivery/nativeEstablished/pendingMessages/
   nativeTurns, recusa/incerteza grava a fase, conclusão dobra messages no
   descritor e limpa o sidecar; retry com o mesmo texto não colide na
   recuperação pela identidade de entrega. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarEstadoLojaFiel, lojaTutorDaFila} from './ajuda-estado-loja.mjs';

const RAIZ_TESTE = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-turno-entrega-principal-'));
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NOME_LADO_RE = /^(opencode|claude)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json(?:\.turn)?$/;
const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
]};

test.after(() => fs.rmSync(RAIZ_TESTE, {recursive: true, force: true}));

const dirPrincipal = path.join(RAIZ_TESTE, 'principal');
const CONVERSAS = path.join(dirPrincipal, 'conversations');
const RAIZ_WORKSPACES = path.join(dirPrincipal, 'runtime', 'opencode-workspaces');
const EXPORTADOS = path.join(dirPrincipal, 'exportados');
fs.mkdirSync(dirPrincipal, {recursive: true});
/** @type {Map<string, string>} */
const estudo = new Map();
/** @type {Array<{metodo: string, rota: string, corpo: any}>} */
const chamadasTutor = [];
/** @type {Map<string, {id: string, messages: any[]}>} */
const servidorSessoes = new Map();
const contador = {n: 0};
/** @type {{status: number, payload: any} | null} */
let respostaPromptForcada = null;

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
      if (respostaPromptForcada) return respostaPromptForcada;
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
    return {dir: dirPrincipal, estadoJson: JSON.stringify({courseId: 'curso-b1', activeCourseId: 'curso-b1'}), pdf: null, medir: false,
      tutorFake: false, tutorReal: true, tutorBinario: '/fake/opencode', capturarDisponivel: false};
  }
  if (comando === 'casca_config_ler') {
    return {existe: true, vault_existe: false, config: {
      vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
      courses: [{id: 'curso-b1', name: 'Cálculo', path: path.join(dirPrincipal, 'curso-b1')}],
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
    if (!NOME_LADO_RE.test(nome)) throw Error(`casca_conversa_gravar: nome inválido ${nome}`);
    fs.mkdirSync(CONVERSAS, {recursive: true});
    const arquivo = path.join(CONVERSAS, nome);
    fs.writeFileSync(arquivo, String(args.texto ?? ''));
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
const arquivoLado = (/** @type {string} */ id) => `${arquivoDescritor(id)}.turn`;
const lerDescritor = (/** @type {string} */ id) => JSON.parse(fs.readFileSync(arquivoDescritor(id), 'utf8'));
const lerLado = (/** @type {string} */ id) => JSON.parse(fs.readFileSync(arquivoLado(id), 'utf8'));

async function esperarAte(/** @type {() => boolean} */ condicao, /** @type {string} */ mensagem) {
  for (let tentativa = 0; tentativa < 200; tentativa += 1) {
    if (condicao()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail(mensagem);
}

test('shim principal: aceite grava delivery/nativeEstablished no sidecar e conclusão grava messages no descritor', async () => {
  await desk.connect();
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  const prompts = () => chamadasTutor.filter((c) => c.metodo === 'POST' && /\/prompt$/.test(c.rota));
  await desk.prompt({text: 'pergunta da entrega'});
  const idMotor = String(prompts().at(-1)?.corpo?.id || '');
  const lado = lerLado(atual.id);
  assert.match(lado.delivery?.id || '', UUID_RE, 'delivery id é o uuid local do turno');
  assert.equal(lado.delivery?.status, 'accepted');
  assert.equal(lado.nativeEstablished, true, 'aceite liga nativeEstablished no sidecar');
  assert.equal(lado.pendingMessages.length, 1);
  assert.equal(lado.pendingMessages[0].uuid, lado.delivery.id, 'identidade local é a mesma da entrega');
  assert.equal(lado.pendingMessages[0].serverId, idMotor);
  assert.deepEqual(lado.nativeTurns, [{user: lado.delivery.id, messageId: idMotor}]);

  emitirEvento('casca-tutor-sse', {type: 'session.text.delta', data: {assistantMessageID: 'msg_resp1', delta: 'resposta da entrega'}});
  emitirEvento('casca-tutor-sse', {type: 'session.step.ended', data: {}});
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});
  await esperarAte(() => !fs.existsSync(arquivoLado(atual.id)) && lerDescritor(atual.id).delivery?.status === 'settled',
    'conclusão grava a entrega terminal e as mensagens no descritor e limpa o sidecar');
  const descritor = lerDescritor(atual.id);
  assert.deepEqual(descritor.delivery, {id: lado.delivery.id, status: 'settled'});
  assert.equal(descritor.nativeEstablished, true);
  assert.deepEqual(descritor.nativeTurns, [{user: lado.delivery.id, messageId: idMotor}]);
  assert.equal(descritor.messages.length, 2, 'mensagens do turno dobradas no descritor');
  assert.equal(descritor.messages[0].role, 'user');
  assert.equal(descritor.messages[0].uuid, lado.delivery.id);
  assert.equal(descritor.messages[0].serverId, idMotor);
  assert.match(descritor.messages[0].content[0].text, /pergunta da entrega/);
  assert.equal(descritor.messages[1].role, 'assistant');
  assert.match(descritor.messages[1].content[0].text, /resposta da entrega/);
});

test('shim principal: retry com o mesmo texto não colide na recuperação (identidade de entrega)', async () => {
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  const prompts = () => chamadasTutor.filter((c) => c.metodo === 'POST' && /\/prompt$/.test(c.rota));
  await desk.prompt({text: 'mesma pergunta'});
  const id1 = String(prompts().at(-1)?.corpo?.id || '');
  const entrega1 = lerLado(atual.id).delivery?.id;

  await desk.openSession(atual.path);
  const aberto = lerDescritor(atual.id);
  assert.equal(aberto.messages?.length, 1, 'abertura grava o histórico do servidor no descritor (get_messages, service.cjs:294-295)');
  assert.equal(aberto.messages[0].uuid, id1, 'a fala do histórico do servidor carrega o id do motor');

  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});

  const retorno = await desk.retryLastTurn();
  assert.equal(retorno.retried, true, JSON.stringify(retorno));
  const id2 = String(prompts().at(-1)?.corpo?.id || '');
  const lado2 = lerLado(atual.id);

  await desk.openSession(atual.path);
  const recuperado = lerDescritor(atual.id);
  const perguntas = recuperado.messages.filter((/** @type {any} */ m) => m.role === 'user' && /mesma pergunta/.test(m.content?.[0]?.text || ''));
  assert.equal(perguntas.length, 2, 'a fala do retry com o mesmo texto não colide com a anterior');
  assert.match(String(entrega1 || ''), UUID_RE, 'primeira entrega tem identidade');
  assert.match(lado2.delivery?.id || '', UUID_RE);
  assert.notEqual(lado2.delivery?.id, entrega1, 'retry tem identidade de entrega própria');
  assert.equal(lado2.delivery?.status, 'accepted');
  assert.equal(lado2.pendingMessages.length, 1);
  assert.equal(lado2.pendingMessages[0].uuid, lado2.delivery.id);
  assert.equal(lado2.pendingMessages[0].serverId, id2);
  assert.match(lado2.pendingMessages[0].content[0].text, /mesma pergunta/);
  assert.deepEqual(recuperado.delivery, {id: lado2.delivery.id, status: 'uncertain'}, 'retry em voo vira uncertain com a identidade nova');
  assert.equal(perguntas.at(-1).uuid, id2, 'o histórico do servidor traz a pergunta refeita pelo id do motor');
  assert.equal(perguntas.at(-1).serverId, undefined, 'a mensagem normalizada do servidor usa uuid/id, como a fiel');
  assert.equal(fs.existsSync(arquivoLado(atual.id)), false, 'recuperação limpa o sidecar');
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});
  await esperarAte(() => lerDescritor(atual.id).delivery?.status === 'settled', 'assenta o turno do retry antes do próximo caso');
});

test('shim principal: recusa HTTP grava refused e falha 5xx grava uncertain no sidecar', async () => {
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  respostaPromptForcada = {status: 409, payload: {data: {}}};
  const recusado = await desk.prompt({text: 'pergunta recusada'});
  respostaPromptForcada = null;
  assert.equal(recusado.sent, false);
  const ladoRecusa = lerLado(atual.id);
  assert.match(ladoRecusa.delivery?.id || '', UUID_RE);
  assert.equal(ladoRecusa.delivery?.status, 'refused');
  assert.equal(Object.hasOwn(ladoRecusa, 'pendingMessages'), false, 'recusa não guarda fala pendente');

  respostaPromptForcada = {status: 500, payload: null};
  const incerto = await desk.prompt({text: 'pergunta incerta'});
  respostaPromptForcada = null;
  assert.equal(incerto.sent, false);
  const ladoIncerto = lerLado(atual.id);
  assert.equal(ladoIncerto.delivery?.status, 'uncertain');
  assert.notEqual(ladoIncerto.delivery?.id, ladoRecusa.delivery?.id, 'cada envio tem sua identidade');
  assert.equal(Object.hasOwn(ladoIncerto, 'pendingMessages'), false);
});
