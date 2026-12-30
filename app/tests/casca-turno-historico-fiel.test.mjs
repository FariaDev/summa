// @ts-check
/* Turno da conversa principal fiel 1.5.3: `get_messages` de connect/openSession
   grava o histórico do servidor no descritor com a regra de substituição
   (`service.cjs:294-295`: lista não vazia e local vazio ou servidor maior/igual);
   `_insertMarkedImageMessage` grava o descritor na hora (`service.cjs:172-180`)
   com dedupe por serviço (`service.cjs:77`); o retry pelo histórico resolve
   imagens/anexos da pergunta antiga (`service.cjs:363-373`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarEstadoLojaFiel, lojaTutorDaFila} from './ajuda-estado-loja.mjs';

const RAIZ_TESTE = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-turno-historico-fiel-'));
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
/** @type {Map<string, string>} */
const anexosLegado = new Map();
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
  const casa = /^\/api\/session\/([^/?]+)(\/.*)?$/.exec(rota.split('?')[0]);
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
  if (comando === 'casca_legado_ler_base64') {
    return anexosLegado.get(String(args.relativo || '')) ?? null;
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
const textos = (/** @type {any[] | undefined} */ lista) => (Array.isArray(lista) ? lista : []).map((m) => String(m?.content?.[0]?.text || ''));

async function esperarAte(/** @type {() => boolean} */ condicao, /** @type {string} */ mensagem) {
  for (let tentativa = 0; tentativa < 200; tentativa += 1) {
    if (condicao()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail(mensagem);
}

test('get_messages em connect/openSession grava o histórico do servidor com a regra local vazio ou servidor maior/igual', async () => {
  await desk.connect();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  const sessao = servidorSessoes.get(String(atual.nativeSessionId || ''));
  assert.ok(sessao);
  assert.equal(Object.hasOwn(lerDescritor(atual.id), 'messages'), false, 'a conversa nasce sem messages no descritor');

  sessao.messages = [
    {id: 'msg_q1', type: 'user', text: 'Q1 do servidor', time: {created: 1000}},
    {id: 'msg_a1', type: 'assistant', content: [{type: 'text', text: 'A1 do servidor'}], time: {created: 2000}},
  ];
  const carga = await desk.connect();
  assert.deepEqual(textos(lerDescritor(atual.id).messages), ['Q1 do servidor', 'A1 do servidor'],
    'connect grava o histórico do servidor no descritor (local vazio)');
  assert.deepEqual(textos(carga.messages), ['Q1 do servidor', 'A1 do servidor']);

  sessao.messages = [{id: 'msg_q1', type: 'user', text: 'Q1 do servidor', time: {created: 1000}}];
  const abertaMenor = await desk.openSession(atual.path);
  assert.deepEqual(textos(lerDescritor(atual.id).messages), ['Q1 do servidor', 'A1 do servidor'],
    'servidor menor que as messages locais não substitui');
  assert.deepEqual(textos(abertaMenor.messages), ['Q1 do servidor', 'A1 do servidor'],
    'openSession devolve as messages locais quando o servidor é menor');

  sessao.messages = [
    {id: 'msg_q6', type: 'user', text: 'Q6 igual', time: {created: 3000}},
    {id: 'msg_a6', type: 'assistant', content: [{type: 'text', text: 'A6 igual'}], time: {created: 4000}},
  ];
  const abertaIgual = await desk.openSession(atual.path);
  assert.deepEqual(textos(lerDescritor(atual.id).messages), ['Q6 igual', 'A6 igual'],
    'servidor de tamanho igual substitui as messages existentes (maior/igual)');
  assert.deepEqual(textos(abertaIgual.messages), ['Q6 igual', 'A6 igual']);

  sessao.messages = [];
  const abertaVazia = await desk.openSession(atual.path);
  assert.deepEqual(textos(lerDescritor(atual.id).messages), ['Q6 igual', 'A6 igual'],
    'servidor vazio não apaga as messages locais');
  assert.deepEqual(textos(abertaVazia.messages), ['Q6 igual', 'A6 igual']);
});

test('imagem marcada grava o descritor na hora e o dedupe é do serviço, não do turno', async () => {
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

  await esperarAte(() => {
    if (!fs.existsSync(arquivoDescritor(atual.id))) return false;
    const salvo = lerDescritor(atual.id);
    return Array.isArray(salvo.messages) && salvo.messages.length === 3
      && salvo.messages[2]?.content?.[0]?.source === 'mesa-pdf-mark:2:Aula.pdf#call=call_1';
  }, 'descritor gravado no meio do turno, antes do agent_settled');
  assert.equal(fs.existsSync(arquivoLado(atual.id)), false, 'a gravação da página marcada dobra o descritor e limpa o sidecar como _saveMessages');
  const meio = lerDescritor(atual.id);
  assert.equal(meio.messages[1].role, 'assistant');
  assert.equal(meio.messages[1].content[0].text, 'primeiro passo');

  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});
  await esperarAte(() => lerDescritor(atual.id).delivery?.status === 'settled', 'conclusão do primeiro turno');

  await desk.prompt({text: 'segunda pergunta'});
  emitirEvento('casca-tutor-sse', {type: 'session.tool.success', data: {
    assistantMessageID: 'msg_outro', id: 'call_1', name: 'mesa_ler_pdf', input: ferramenta,
    content: [{type: 'image', data: PNG_1PX_B64, mimeType: 'image/png'}],
  }});
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});
  await esperarAte(() => lerDescritor(atual.id).delivery?.status === 'settled' && lerDescritor(atual.id).messages.length === 4,
    'conclusão do segundo turno');
  const depois = lerDescritor(atual.id);
  const marcadas = depois.messages.filter((/** @type {any} */ m) => Array.isArray(m.content)
    && m.content.some((/** @type {any} */ p) => p?.type === 'image' && /^mesa-pdf-mark:/.test(String(p.source || ''))));
  assert.equal(marcadas.length, 1, 'o dedupe de imagens marcadas persiste entre turnos do mesmo serviço (service.cjs:77,172-175)');
});

test('retry pelo histórico resolve imagens inline e anexos do descritor e omite anexo perdido', async () => {
  await desk.newSession();
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {}});
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  const sessao = servidorSessoes.get(String(atual.nativeSessionId || ''));
  assert.ok(sessao);
  const anexoNome = `${'a'.repeat(64)}.png`;
  const anexoBase64 = Buffer.from('IMAGEM-ANEXO').toString('base64');
  anexosLegado.set(`conversations/attachments/opencode-${atual.id}/${anexoNome}`, anexoBase64);
  const descritor = {
    ...lerDescritor(atual.id),
    nativeTurns: [{user: 'u-q3', messageId: 'msg_q3'}],
    messages: [
      {role: 'user', uuid: 'msg_q1', content: [{type: 'text', text: 'Q1'}]},
      {role: 'assistant', uuid: 'msg_a1', content: [{type: 'text', text: 'A1'}]},
      {role: 'user', uuid: 'u-q3', serverId: 'msg_q3', content: [
        {type: 'text', text: 'Q3'},
        {type: 'image', data: PNG_1PX_B64, mimeType: 'image/png'},
        {type: 'image', attachment: anexoNome, mimeType: 'image/png', bytes: 12},
        {type: 'image', attachment: `${'b'.repeat(64)}.png`, mimeType: 'image/png', bytes: 12},
      ]},
    ],
  };
  fs.writeFileSync(arquivoDescritor(atual.id), JSON.stringify(descritor));
  sessao.messages = [
    {id: 'msg_q1', type: 'user', text: 'Q1', time: {created: 1000}},
    {id: 'msg_a1', type: 'assistant', content: [{type: 'text', text: 'A1'}], time: {created: 2000}},
    {id: 'msg_q3', type: 'user', text: 'Q3', time: {created: 5000}},
  ];

  const retorno = await desk.retryLastTurn();
  assert.equal(retorno.retried, true, JSON.stringify(retorno));
  const stage = chamadasTutor.filter((c) => c.metodo === 'POST' && /\/revert\/stage$/.test(c.rota)).at(-1);
  assert.equal(stage?.corpo?.messageID, 'msg_q3', 'stage aponta para a última pergunta do descritor');
  const prompt = chamadasTutor.filter((c) => c.metodo === 'POST' && /\/prompt$/.test(c.rota)).at(-1);
  assert.equal(prompt?.corpo?.text, 'Q3', 'reenvia a mesma pergunta');
  assert.deepEqual(prompt?.corpo?.files, [
    {type: 'file', mime: 'image/png', uri: `data:image/png;base64,${PNG_1PX_B64}`},
    {type: 'file', mime: 'image/png', uri: `data:image/png;base64,${anexoBase64}`},
  ], 'o retry resolve a imagem inline e o anexo em disco e omite o anexo ausente (resolveImageParts, conversation-attachments.cjs:252-263)');
  const lado = JSON.parse(fs.readFileSync(arquivoLado(atual.id), 'utf8'));
  assert.equal(lado.delivery?.status, 'accepted');
  const imagensPendentes = (lado.pendingMessages?.[0]?.content || [])
    .filter((/** @type {any} */ p) => p?.type === 'image');
  assert.deepEqual(imagensPendentes, [
    {type: 'image', data: PNG_1PX_B64, mimeType: 'image/png'},
    {type: 'image', data: anexoBase64, mimeType: 'image/png'},
  ], 'a fala refeita leva as imagens resolvidas, como _deliverPrompt do retry fiel');
});
