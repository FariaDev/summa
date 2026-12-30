// @ts-check
/* Conversa principal como a fiel 1.5.3: `message_end` do assistente com o
   mesmo `uuid` funde as partes (`_rememberMessage`, service.cjs:126-140) e a
   página marcada do `tool_end` entra como mensagem própria do assistente
   (`_rememberMarkedImages`/`_attachPendingMarkedImages`/`_flushPendingMarkedImages`,
   service.cjs:97-107,146-180); retry sem `messages` no descritor usa o
   histórico do servidor como a fiel (`service.cjs:294-295`, `382-405`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarEstadoLojaFiel, lojaTutorDaFila} from './ajuda-estado-loja.mjs';

const RAIZ_TESTE = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-turno-mensagens-fiel-'));
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NOME_LADO_RE = /^(opencode|claude)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json(?:\.turn)?$/;
const PNG_1PX_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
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
  if (comando === 'casca_conversa_anexo_gravar') {
    const nome = String(args.nome || '');
    if (!NOME_LADO_RE.test(nome) || nome.endsWith('.turn')) throw Error(`casca_conversa_anexo_gravar: nome inválido ${nome}`);
    const anexo = String(args.anexo || '');
    if (!/^[0-9a-f]{64}\.[a-z0-9]{1,8}$/.test(anexo)) throw Error(`casca_conversa_anexo_gravar: anexo inválido ${anexo}`);
    const bytes = Buffer.from(String(args.base64 || ''), 'base64');
    const pasta = path.join(CONVERSAS, 'attachments', nome.slice(0, -'.json'.length));
    const alvo = path.join(pasta, anexo);
    if (!fs.existsSync(alvo)) { fs.mkdirSync(pasta, {recursive: true}); fs.writeFileSync(alvo, bytes); }
    return alvo;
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

async function esperarAte(/** @type {() => boolean} */ condicao, /** @type {string} */ mensagem) {
  for (let tentativa = 0; tentativa < 200; tentativa += 1) {
    if (condicao()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail(mensagem);
}

test('shim principal: message_end com o mesmo uuid funde partes e insere a imagem marcada', async () => {
  await desk.connect();
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  await desk.prompt({text: 'pergunta com passos'});

  emitirEvento('casca-tutor-sse', {type: 'session.text.delta', data: {assistantMessageID: 'msg_passo', delta: 'primeiro passo'}});
  emitirEvento('casca-tutor-sse', {type: 'session.step.ended', data: {}});
  const ferramenta = {marcas: [{pagina: 2, arquivo: 'Aula.pdf'}], pagina: 2, caminho: '/curso/Aula.pdf'};
  emitirEvento('casca-tutor-sse', {type: 'session.tool.called', data: {assistantMessageID: 'msg_passo', id: 'call_1', name: 'mesa_ler_pdf', input: ferramenta}});
  emitirEvento('casca-tutor-sse', {type: 'session.tool.success', data: {
    assistantMessageID: 'msg_passo', id: 'call_1', name: 'mesa_ler_pdf', input: ferramenta,
    content: [{type: 'text', text: 'página lida'}, {type: 'image', data: PNG_1PX_B64, mimeType: 'image/png'}],
  }});
  emitirEvento('casca-tutor-sse', {type: 'session.step.ended', data: {}});
  /* Repetição do tool_end com a mesma página não duplica a mensagem marcada. */
  emitirEvento('casca-tutor-sse', {type: 'session.tool.success', data: {
    assistantMessageID: 'msg_passo', id: 'call_1', name: 'mesa_ler_pdf', input: ferramenta,
    content: [{type: 'image', data: PNG_1PX_B64, mimeType: 'image/png'}],
  }});
  /* Mesmo uuid de novo: a toolCall conhecida atualiza result/isError/endedAt. */
  emitirEvento('casca-tutor-sse', {type: 'session.tool.called', data: {assistantMessageID: 'msg_passo', id: 'call_1', name: 'mesa_ler_pdf', input: ferramenta}});
  emitirEvento('casca-tutor-sse', {type: 'session.tool.failed', data: {
    assistantMessageID: 'msg_passo', id: 'call_1', name: 'mesa_ler_pdf', input: ferramenta,
    content: [{type: 'text', text: 'falhou depois'}, {type: 'image', data: PNG_1PX_B64, mimeType: 'image/png'}],
  }});
  emitirEvento('casca-tutor-sse', {type: 'session.step.ended', data: {}});
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});

  await esperarAte(() => !fs.existsSync(arquivoLado(atual.id)) && lerDescritor(atual.id).delivery?.status === 'settled',
    'conclusão grava a fase terminal e as mensagens no descritor');
  const descritor = lerDescritor(atual.id);
  assert.equal(descritor.messages.length, 3, 'fala do aluno, mensagem fundida do assistente e página marcada');
  const [, assistente, marcada] = descritor.messages;
  assert.equal(assistente.role, 'assistant');
  assert.equal(assistente.uuid, 'msg_passo');
  assert.equal(assistente.content.length, 2, 'texto do primeiro passo + uma única toolCall');
  assert.deepEqual(assistente.content[0], {type: 'text', text: 'primeiro passo'});
  assert.equal(assistente.content[1].type, 'toolCall');
  assert.equal(assistente.content[1].id, 'call_1');
  assert.equal(assistente.content[1].result, 'falhou depois', 'result da toolCall conhecida é atualizado');
  assert.equal(assistente.content[1].isError, true, 'isError da toolCall conhecida é atualizado');
  assert.ok(Number.isFinite(assistente.content[1].endedAt) && assistente.content[1].endedAt > 0);
  assert.equal(descritor.messages.filter((/** @type {any} */ m) => m.uuid === 'msg_passo').length, 1, 'um único uuid no descritor');
  assert.equal(marcada.role, 'assistant');
  assert.equal(marcada.toolCallId, 'call_1');
  assert.ok(Number.isFinite(marcada.timestamp) && marcada.timestamp > 0);
  assert.equal(marcada.content.length, 1);
  assert.equal(marcada.content[0].type, 'image');
  const bytesImagem = Buffer.from(PNG_1PX_B64, 'base64');
  const anexoMarcada = `${createHash('sha256').update(bytesImagem).digest('hex')}.png`;
  assert.deepEqual(marcada.content[0], {
    type: 'image', attachment: anexoMarcada, mimeType: 'image/png',
    source: 'mesa-pdf-mark:2:Aula.pdf#call=call_1', bytes: bytesImagem.length,
  }, 'imagem marcada é externalizada no descritor como a fiel');
  assert.deepEqual(fs.readFileSync(path.join(CONVERSAS, 'attachments', `opencode-${atual.id}`, anexoMarcada)), bytesImagem);
});

test('shim principal: retry sem messages no descritor usa a base do histórico do servidor', async () => {
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  const sessao = servidorSessoes.get(String(atual.nativeSessionId || ''));
  assert.ok(sessao);
  sessao.messages = [
    {id: 'msg_q1', type: 'user', text: 'Q1', time: {created: 1000}},
    {id: 'msg_a1', type: 'assistant', content: [{type: 'text', text: 'A1'}], time: {created: 2000}},
    {id: 'msg_q2', type: 'user', text: 'Q2', time: {created: 3000}},
    {id: 'msg_a2', type: 'assistant', content: [{type: 'text', text: 'A2 antiga'}], time: {created: 4000}},
  ];
  assert.equal(Object.hasOwn(lerDescritor(atual.id), 'messages'), false, 'descritor começa sem messages');
  fs.writeFileSync(arquivoDescritor(atual.id), JSON.stringify({
    ...lerDescritor(atual.id), nativeTurns: [{user: 'u_q2', messageId: 'msg_q2'}],
  }));
  const stage = () => chamadasTutor.filter((c) => c.metodo === 'POST' && /\/revert\/stage$/.test(c.rota));

  const retorno = await desk.retryLastTurn();
  assert.equal(retorno.retried, true, JSON.stringify(retorno));
  assert.equal(stage().at(-1)?.corpo?.messageID, 'msg_q2', 'stage aponta para a última pergunta do histórico do servidor');
  const prompts = chamadasTutor.filter((c) => c.metodo === 'POST' && /\/prompt$/.test(c.rota));
  assert.equal(prompts.at(-1)?.corpo?.text, 'Q2', 'reenvia a mesma pergunta do histórico');
  const lado = JSON.parse(fs.readFileSync(arquivoLado(atual.id), 'utf8'));
  assert.match(lado.delivery?.id || '', UUID_RE);
  assert.equal(lado.delivery?.status, 'accepted');
  const novoId = String(prompts.at(-1)?.corpo?.id || '');

  emitirEvento('casca-tutor-sse', {type: 'session.text.delta', data: {assistantMessageID: 'msg_resp_retry', delta: 'A2 nova'}});
  emitirEvento('casca-tutor-sse', {type: 'session.step.ended', data: {}});
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});
  await esperarAte(() => !fs.existsSync(arquivoLado(atual.id)) && lerDescritor(atual.id).delivery?.status === 'settled',
    'conclusão grava a base do histórico + turno refeito');

  const descritor = lerDescritor(atual.id);
  assert.equal(descritor.messages.length, 4, 'histórico anterior + pergunta refeita + resposta nova');
  assert.deepEqual(descritor.messages.slice(0, 2).map((/** @type {any} */ m) => [m.role, m.content[0].text]), [['user', 'Q1'], ['assistant', 'A1']]);
  assert.equal(descritor.messages[2].role, 'user');
  assert.equal(descritor.messages[2].content[0].text, 'Q2');
  assert.equal(descritor.messages[2].uuid, lado.delivery.id);
  assert.equal(descritor.messages[2].serverId, lado.pendingMessages?.[0]?.serverId || descritor.messages[2].serverId);
  assert.equal(descritor.messages[3].role, 'assistant');
  assert.equal(descritor.messages[3].content[0].text, 'A2 nova');
  assert.ok(!descritor.messages.some((/** @type {any} */ m) => m.content?.[0]?.text === 'A2 antiga'), 'resposta antiga depois da última pergunta fica fora da base');
  assert.ok(novoId, 'pergunta refeita tem id do servidor');
});
