// @ts-check
/* Turno da conversa principal: reabrir fiel 1.5.3.
   1. `get_messages` só substitui o histórico local quando o servidor é
      completo (`adapter.historyComplete !== false`, service.cjs:295); local
      vazio substitui mesmo com histórico incompleto.
   2. O dedupe de imagens marcadas é do serviço (`service.cjs:77`): reabrir a
      conversa recria o serviço no `stopBridge` fiel (`tutor-bridge-host.cjs:104-116`).
   3. A exibição resolve anexos por referência (`resolveMessages`,
      `conversation-attachments.cjs:223-242`, chamado em `tutor-session-ipc.cjs:76-78`);
      anexo ausente vira `[imagem indisponível]`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosTutor} from '../casca-real/apoio-shim.mjs';
import {criarEstadoLojaFiel, lojaTutorDaFila} from './ajuda-estado-loja.mjs';

const RAIZ_TESTE = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-turno-reabrir-fiel-'));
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
  if (comando === 'casca_conversa_anexo_gravar') {
    const nome = String(args.nome || '');
    if (!NOME_LADO_RE.test(nome) || nome.endsWith('.turn')) throw Error(`casca_conversa_anexo_gravar: nome inválido ${nome}`);
    const anexo = String(args.anexo || '');
    const bytes = Buffer.from(String(args.base64 || ''), 'base64');
    const pasta = path.join(CONVERSAS, 'attachments', nome.slice(0, -'.json'.length));
    const alvo = path.join(pasta, anexo);
    if (fs.existsSync(alvo)) return alvo;
    fs.mkdirSync(pasta, {recursive: true});
    fs.writeFileSync(alvo, bytes);
    return alvo;
  }
  if (comando === 'casca_conversa_turno_remover') {
    const arquivo = path.join(CONVERSAS, `${String(args.nome || '')}.turn`);
    if (!fs.existsSync(arquivo)) return false;
    fs.unlinkSync(arquivo);
    return true;
  }
  if (comando === 'casca_legado_ler_base64') {
    const rel = String(args.relativo || '');
    if (anexosLegado.has(rel)) return anexosLegado.get(rel) ?? null;
    const arquivo = path.join(dirPrincipal, ...rel.split('/'));
    return fs.existsSync(arquivo) ? fs.readFileSync(arquivo).toString('base64') : null;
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
const textos = (/** @type {any[] | undefined} */ lista) => (Array.isArray(lista) ? lista : [])
  .map((m) => (Array.isArray(m?.content) ? m.content : []).filter((/** @type {any} */ p) => p?.type === 'text').map((/** @type {any} */ p) => String(p.text || '')).join(''));
const ehMarcada = (/** @type {any} */ m) => m?.role === 'assistant' && Array.isArray(m.content)
  && m.content.some((/** @type {any} */ p) => p?.type === 'image' && /^mesa-pdf-mark:/.test(String(p.source || '')));
const contarMarcadas = (/** @type {any[]} */ mensagens) => (Array.isArray(mensagens) ? mensagens : []).filter(ehMarcada).length;

async function esperarAte(/** @type {() => boolean} */ condicao, /** @type {string} */ mensagem) {
  for (let tentativa = 0; tentativa < 200; tentativa += 1) {
    if (condicao()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail(mensagem);
}

/** O tutor real (`criarMetodosTutor`) com o invoke fake e a flag de história completa injetada. @param {() => boolean} historicoCompleto */
function tutorDireto(historicoCompleto) {
  return criarMetodosTutor({
    tutorLigado: () => true,
    registrarReal: () => {}, registrarChamada: () => {},
    stubNomeado: () => async () => undefined,
    garantirTutor: async () => {},
    tutorHttp: async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) =>
      tutorHttpFake(metodo, rota, corpo === undefined ? null : JSON.stringify(corpo)),
    lerCatalogoTutor: async () => [],
    selecaoCorrenteTutor: async () => null,
    definirSelecaoTutor: async () => {},
    niveisTutor: () => [],
    estadoTutor: () => ({}),
    usoTutor: async () => null,
    metaTutor: () => ({}),
    tradutorTutor: {aguardarAceite: () => {}, recusar: () => {}, abrirTurno: () => {}, ocupado: () => false, compactando: () => false},
    emitirParaRenderer: () => {},
    invoke: invokePrincipal,
    tutorBinario: () => '',
    dirCasca: () => dirPrincipal,
    lerEstado: () => __estadoLoja.estado() || {},
    aplicarEstado: (patch) => { __estadoLoja.aplicar(patch); },
    gravarEstado: async () => {},
    sessaoAtualTutor: async () => null,
    trocarSessaoAtual: () => {},
    capasDeSessao: () => [],
    historicoCompleto,
  });
}

test('historyComplete=false não deixa o histórico do servidor substituir o local (service.cjs:294-295)', async () => {
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  const sessao = servidorSessoes.get(String(atual.nativeSessionId || ''));
  assert.ok(sessao);
  sessao.messages = [
    {id: 'msg_s1', type: 'user', text: 'S1 do servidor', time: {created: 1000}},
    {id: 'msg_s2', type: 'assistant', content: [{type: 'text', text: 'S2 do servidor'}], time: {created: 2000}},
    {id: 'msg_s3', type: 'assistant', content: [{type: 'text', text: 'S3 do servidor'}], time: {created: 3000}},
  ];
  const locais = [
    {role: 'user', uuid: 'u-local-1', content: [{type: 'text', text: 'L1 local'}]},
    {role: 'assistant', uuid: 'a-local-2', content: [{type: 'text', text: 'L2 local'}]},
  ];
  fs.writeFileSync(arquivoDescritor(atual.id), JSON.stringify({...lerDescritor(atual.id), messages: locais}));

  let completo = false;
  const metodos = tutorDireto(() => completo);
  const incompleta = await metodos.connect();
  assert.deepEqual(textos(incompleta.messages), ['L1 local', 'L2 local'],
    'servidor maior/igual com historyComplete=false preserva o local');
  assert.deepEqual(textos(lerDescritor(atual.id).messages), ['L1 local', 'L2 local'],
    'get_messages não grava o histórico incompleto no descritor');

  fs.writeFileSync(arquivoDescritor(atual.id), JSON.stringify({...lerDescritor(atual.id), messages: []}));
  const vazia = await metodos.connect();
  assert.deepEqual(textos(vazia.messages), ['S1 do servidor', 'S2 do servidor', 'S3 do servidor'],
    'local vazio aceita o servidor mesmo com historyComplete=false (service.cjs:295)');

  fs.writeFileSync(arquivoDescritor(atual.id), JSON.stringify({...lerDescritor(atual.id), messages: locais}));
  completo = true;
  const completa = await metodos.connect();
  assert.deepEqual(textos(completa.messages), ['S1 do servidor', 'S2 do servidor', 'S3 do servidor'],
    'com historyComplete diferente de false o servidor maior/igual substitui');
});

test('reabrir a mesma conversa zera o dedupe de imagens marcadas (serviço novo no stopBridge)', async () => {
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  const sessao = servidorSessoes.get(String(atual.nativeSessionId || ''));
  assert.ok(sessao);
  const ferramenta = {marcas: [{pagina: 2, arquivo: 'Aula.pdf'}], pagina: 2, caminho: '/curso/Aula.pdf'};

  await desk.prompt({text: 'pergunta com passos'});
  emitirEvento('casca-tutor-sse', {type: 'session.text.delta', data: {assistantMessageID: 'msg_passo', delta: 'primeiro passo'}});
  emitirEvento('casca-tutor-sse', {type: 'session.step.ended', data: {}});
  emitirEvento('casca-tutor-sse', {type: 'session.tool.called', data: {assistantMessageID: 'msg_passo', id: 'call_1', name: 'mesa_ler_pdf', input: ferramenta}});
  emitirEvento('casca-tutor-sse', {type: 'session.tool.success', data: {
    assistantMessageID: 'msg_passo', id: 'call_1', name: 'mesa_ler_pdf', input: ferramenta,
    content: [{type: 'text', text: 'página lida'}, {type: 'image', data: PNG_1PX_B64, mimeType: 'image/png'}],
  }});
  emitirEvento('casca-tutor-sse', {type: 'session.step.ended', data: {}});
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});
  await esperarAte(() => !fs.existsSync(arquivoLado(atual.id)) && lerDescritor(atual.id).delivery?.status === 'settled',
    'conclusão do primeiro turno');
  assert.equal(contarMarcadas(lerDescritor(atual.id).messages), 1, 'primeiro turno grava uma imagem marcada');

  const aberta = await desk.openSession(atual.path);
  assert.equal(contarMarcadas(aberta.messages), 1, 'reabrir devolve a imagem marcada já gravada sem duplicar');
  assert.equal(contarMarcadas(lerDescritor(atual.id).messages), 1);

  await desk.prompt({text: 'segunda pergunta'});
  emitirEvento('casca-tutor-sse', {type: 'session.tool.success', data: {
    assistantMessageID: 'msg_outro', id: 'call_1', name: 'mesa_ler_pdf', input: ferramenta,
    content: [{type: 'image', data: PNG_1PX_B64, mimeType: 'image/png'}],
  }});
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});
  await esperarAte(() => !fs.existsSync(arquivoLado(atual.id))
    && lerDescritor(atual.id).messages.some((/** @type {any} */ m) => m.role === 'user' && m.content?.[0]?.text === 'segunda pergunta'),
  'conclusão do segundo turno');
  assert.equal(contarMarcadas(lerDescritor(atual.id).messages), 2,
    'serviço recriado ao reabrir não herda a chave call_1|source do serviço anterior');
});

test('openSession resolve anexos por referência na exibição e marca anexo ausente (resolveMessages)', async () => {
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  const sessao = servidorSessoes.get(String(atual.nativeSessionId || ''));
  assert.ok(sessao);
  sessao.messages = [];
  const anexoNome = `${'c'.repeat(64)}.png`;
  const anexoBase64 = Buffer.from('ANEXO-EXIBICAO').toString('base64');
  anexosLegado.set(`conversations/attachments/opencode-${atual.id}/${anexoNome}`, anexoBase64);
  const descritor = {
    ...lerDescritor(atual.id),
    messages: [{
      role: 'user', uuid: 'u-anexo',
      content: [
        {type: 'text', text: 'foto'},
        {type: 'image', attachment: anexoNome, mimeType: 'image/png', bytes: 14, source: 'foto.png'},
        {type: 'image', attachment: `${'d'.repeat(64)}.png`, mimeType: 'image/png', bytes: 5},
      ],
    }],
  };
  fs.writeFileSync(arquivoDescritor(atual.id), JSON.stringify(descritor));

  const aberta = await desk.openSession(atual.path);
  const partes = aberta.messages[0]?.content || [];
  const dataUrl = `data:image/png;base64,${anexoBase64}`;
  const hex = createHash('sha256').update(`${aberta.session}\0image\0${dataUrl}`).digest('hex');
  const idEsperado = `hm-${hex.slice(0, 32)}`;
  assert.deepEqual(partes[0], {type: 'text', text: 'foto'});
  assert.equal(partes[1]?.type, 'image');
  assert.equal(partes[1]?.attachment, undefined, 'a referência de anexo não vai crua para a tela');
  assert.equal(partes[1]?.source, 'foto.png', 'o rótulo da imagem é preservado');
  assert.equal(partes[1]?.historyMedia?.id, idEsperado,
    'os bytes do anexo resolvido são o conteúdo registrado na exibição');
  assert.equal(partes[1]?.historyMedia?.bytes, Buffer.byteLength('ANEXO-EXIBICAO'));
  assert.deepEqual(partes[2], {type: 'text', text: '[imagem indisponível]'},
    'anexo ausente vira o marcador de texto fiel (resolveMessages)');
});
