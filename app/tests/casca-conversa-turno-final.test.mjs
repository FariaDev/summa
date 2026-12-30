// @ts-check
/* Resíduos finais da conversa principal e lateral como a fiel 1.5.3:
   - export lê anexos por bytes (`chat-export-host.cjs:56-65`,
     `conversation-attachments.cjs:223-242`);
   - flush do turno em voo grava os três campos do `onMessages`
     (`native-persistence.cjs:55-57`), não só `messages`;
   - lateral grava o turno no sidecar `.turn` do descritor nativo
     (`native-persistence.cjs:52-59,78-86`, `conversation-turn.cjs:207-218`),
     dobra no descritor no `agent_settled` e recupera na retomada
     (`conversations.cjs:457-477`, `sidechat-manager.cjs:342-358`);
   - reset do serviço (`service.cjs:77`) em troca de matéria/sessão
     (`boot-ipc-host.mts:93`, `session-library-host.cjs:87,116`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarLateral} from '../casca-real/sidechat-shim.mjs';
import {criarEstadoLojaFiel, lojaTutorDaFila} from './ajuda-estado-loja.mjs';

const RAIZ_TESTE = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-conversa-turno-final-'));
const NOME_LADO_RE = /^(opencode|claude)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json(?:\.turn)?$/;
const PNG_1PX_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
]};
const sha256 = (/** @type {Buffer} */ bytes) => createHash('sha256').update(bytes).digest('hex');

test.after(() => fs.rmSync(RAIZ_TESTE, {recursive: true, force: true}));

const dirPrincipal = path.join(RAIZ_TESTE, 'principal');
const CONVERSAS = path.join(dirPrincipal, 'conversations');
const LATERAIS = path.join(dirPrincipal, 'sidechats');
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

/** @param {string} nome @param {string} anexo @param {string} base64Texto */
function gravarAnexo(nome, anexo, base64Texto) {
  if (!NOME_LADO_RE.test(nome) || nome.endsWith('.turn')) throw Error(`casca_conversa_anexo_gravar: nome inválido ${nome}`);
  const bytes = Buffer.from(String(base64Texto || ''), 'base64');
  const pasta = path.join(CONVERSAS, 'attachments', nome.slice(0, -'.json'.length));
  const alvo = path.join(pasta, anexo);
  if (fs.existsSync(alvo)) return alvo;
  fs.mkdirSync(pasta, {recursive: true});
  fs.writeFileSync(alvo, bytes);
  return alvo;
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
  if (comando === 'casca_conversa_anexo_gravar') return gravarAnexo(String(args.nome || ''), String(args.anexo || ''), String(args.base64 || ''));
  if (comando === 'casca_conversa_turno_remover') {
    const arquivo = path.join(CONVERSAS, `${String(args.nome || '')}.turn`);
    if (!fs.existsSync(arquivo)) return false;
    fs.unlinkSync(arquivo);
    return true;
  }
  if (comando === 'casca_legado_ler_base64') {
    const rel = String(args.relativo || '');
    const arquivo = path.join(dirPrincipal, ...rel.split('/'));
    return fs.existsSync(arquivo) ? fs.readFileSync(arquivo).toString('base64') : null;
  }
  if (comando === 'casca_exportar_chat') {
    fs.mkdirSync(EXPORTADOS, {recursive: true});
    const alvo = path.join(EXPORTADOS, String(args.nome || 'exportado.md'));
    fs.writeFileSync(alvo, String(args.texto || ''));
    return {saved: true, file: alvo};
  }
  if (comando === 'casca_lateral_listar') {
    if (!fs.existsSync(LATERAIS)) return [];
    return fs.readdirSync(LATERAIS).filter((nome) => nome.endsWith('.json')).sort();
  }
  if (comando === 'casca_lateral_ler') {
    const arquivo = path.join(LATERAIS, String(args.nome || ''));
    return fs.existsSync(arquivo) ? fs.readFileSync(arquivo, 'utf8') : null;
  }
  if (comando === 'casca_lateral_gravar') {
    const nome = String(args.nome || '');
    if (!/^(index|sc-[0-9a-f-]{36})\.json$/.test(nome)) throw Error(`casca_lateral_gravar: nome inválido ${nome}`);
    fs.mkdirSync(LATERAIS, {recursive: true});
    const arquivo = path.join(LATERAIS, nome);
    fs.writeFileSync(arquivo, String(args.texto ?? ''));
    return arquivo;
  }
  if (comando === 'casca_lateral_antiga_ler') return estudo.get('sidechats.json') ?? null;
  if (comando === 'casca_lateral_antiga_remover') {
    if (!estudo.has('sidechats.json')) return false;
    estudo.delete('sidechats.json');
    return true;
  }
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

test('exportChat lê anexos externalizados por bytes e marca o ausente', async () => {
  await desk.connect();
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  const marcado = `${'a'.repeat(64)}.png`;
  const comum = `${'b'.repeat(64)}.png`;
  const ausente = `${'c'.repeat(64)}.png`;
  const base = lerDescritor(atual.id);
  gravarAnexo(`opencode-${atual.id}.json`, marcado, 'QUJD');
  gravarAnexo(`opencode-${atual.id}.json`, comum, 'REVG');
  fs.writeFileSync(arquivoDescritor(atual.id), JSON.stringify({
    ...base,
    messages: [{
      role: 'assistant',
      content: [
        {type: 'image', attachment: marcado, mimeType: 'image/png', bytes: 3, source: 'mesa-pdf-mark:2:Aula 1.pdf'},
        {type: 'image', attachment: comum, mimeType: 'image/png', bytes: 3},
        {type: 'image', attachment: ausente, mimeType: 'image/png', bytes: 3},
      ],
    }],
  }));
  const resultado = await desk.exportChat();
  assert.equal(resultado.saved, true);
  const markdown = fs.readFileSync(resultado.file, 'utf8');
  assert.match(markdown, /!\[Página 2 de Aula 1\.pdf com marcas do tutor\]\(data:image\/png;base64,QUJD\)/,
    'imagem marcada resolve o anexo para bytes no Markdown (chat-export-host.cjs:62)');
  assert.match(markdown, /\[imagem anexada\]/);
  assert.match(markdown, /\[imagem indisponível\]/);
});

test('flush do turno em voo grava messages, preview e importedPrefixLength no descritor', async () => {
  await desk.connect();
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  await desk.prompt({text: 'primeira fala do turno em voo'});
  emitirEvento('casca-tutor-sse', {type: 'session.text.delta', data: {assistantMessageID: 'msg_parcial', delta: 'resposta parcial'}});
  emitirEvento('casca-tutor-sse', {type: 'session.step.ended', data: {}});
  assert.equal(fs.existsSync(arquivoLado(atual.id)), true, 'turno em voo tem sidecar .turn');
  const resultado = await desk.exportChat();
  assert.equal(resultado.saved, true);
  const descritor = lerDescritor(atual.id);
  assert.deepEqual(descritor.messages.map((/** @type {any} */ m) => m.role), ['user', 'assistant'],
    'flush grava a resposta parcial no descritor (service.cjs:265-273)');
  assert.equal(descritor.preview, 'primeira fala do turno em voo\n\n[Contexto da Mesa]\n- matéria: Cálculo', 'onMessages grava preview (native-persistence.cjs:55-57)');
  assert.equal(descritor.importedPrefixLength, 0, 'onMessages grava importedPrefixLength (native-persistence.cjs:55-57)');
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});
  await esperarAte(() => !fs.existsSync(arquivoLado(atual.id)) && lerDescritor(atual.id).delivery?.status === 'settled',
    'assenta o turno em voo do flush antes do próximo caso');
});

test('lateral grava delivery/nativeTurns/pendingMessages no .turn e conclui no descritor nativo', async () => {
  await desk.connect();
  await desk.newSession();
  const aberto = await desk.sidechatOpen({fresh: true, refs: []});
  const idLateral = String(aberto.id);
  const lateral = JSON.parse(fs.readFileSync(path.join(LATERAIS, `${idLateral}.json`), 'utf8'));
  const caminhoNativo = String(lateral.claude);
  const nomeNativo = path.basename(caminhoNativo);
  const envio = await desk.sidechatPrompt({id: idLateral, text: 'pergunta no lateral'});
  assert.equal(envio.sent, true, JSON.stringify(envio));
  const lado = JSON.parse(fs.readFileSync(`${caminhoNativo}.turn`, 'utf8'));
  assert.equal(lado.delivery?.status, 'accepted', 'aceite do lateral grava accepted no .turn (native-persistence.cjs:52-54)');
  assert.equal(lado.nativeEstablished, true);
  assert.equal(lado.pendingMessages.length, 1, 'fala aceita pendente no .turn (conversation-turn.cjs:207-218)');
  assert.ok(lado.pendingMessages[0].content[0].text.includes('pergunta no lateral'));
  assert.equal(lado.nativeTurns.length, 1, 'nativeTurns no .turn (native-persistence.cjs:78-86)');
  const nativoAntes = JSON.parse(fs.readFileSync(caminhoNativo, 'utf8'));
  assert.equal(Object.hasOwn(nativoAntes, 'messages'), false, 'descritor nativo só recebe messages no onMessages/turn_end');
  assert.equal(Object.hasOwn(nativoAntes, 'delivery'), false, 'delivery do turno mora no .turn até a gravação completa');
  const sesLateral = String(nativoAntes.nativeSessionId);
  assert.ok(sesLateral);
  emitirEvento('casca-tutor-sse', {type: 'session.text.delta', data: {sessionID: sesLateral, assistantMessageID: 'msg_lat_1', delta: 'resposta do lateral'}});
  emitirEvento('casca-tutor-sse', {type: 'session.step.ended', data: {sessionID: sesLateral}});
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: sesLateral}});
  await esperarAte(() => !fs.existsSync(`${caminhoNativo}.turn`)
    && lerDescritor(path.basename(caminhoNativo).replace(/^opencode-|\.json$/g, '')).delivery?.status === 'settled',
  'conclusão do lateral dobra messages/delivery no descritor e limpa o .turn');
  const nativo = JSON.parse(fs.readFileSync(caminhoNativo, 'utf8'));
  assert.equal(nativo.delivery?.status, 'settled');
  assert.equal(nativo.nativeEstablished, true);
  assert.equal(nativo.nativeTurns.length, 1);
  assert.equal(nativo.importedPrefixLength, 0, 'onMessages grava importedPrefixLength no lateral');
  assert.equal(nativo.preview, nativo.messages.find((/** @type {any} */ m) => m.role === 'user').content[0].text.slice(0, 160));
  assert.equal(nativo.messages.length, 2, 'pergunta + resposta no descritor nativo');
  assert.match(nativo.messages[1].content[0].text, /resposta do lateral/);
});

test('retomada de turno lateral em voo: recovery do .turn vira uncertain e preserva a fala pendente', async () => {
  await desk.connect();
  await desk.newSession();
  const aberto = await desk.sidechatOpen({fresh: true, refs: []});
  const idLateral = String(aberto.id);
  const lateral = JSON.parse(fs.readFileSync(path.join(LATERAIS, `${idLateral}.json`), 'utf8'));
  const caminhoNativo = String(lateral.claude);
  const envio = await desk.sidechatPrompt({id: idLateral, text: 'pergunta que ficou em voo'});
  assert.equal(envio.sent, true, JSON.stringify(envio));
  const nativoAntes = JSON.parse(fs.readFileSync(caminhoNativo, 'utf8'));
  assert.equal(Object.hasOwn(nativoAntes, 'messages'), false);
  assert.ok(fs.existsSync(`${caminhoNativo}.turn`));
  const sessao = lojaTutor().sessions.find((/** @type {any} */ s) => s.id === lojaTutor().current);
  assert.ok(sessao);
  const nova = criarLateral({
    invoke: invokePrincipal,
    tutorHttp: async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) =>
      tutorHttpFake(metodo, rota, corpo === undefined ? null : JSON.stringify(corpo)),
    garantirTutor: async () => {}, tutorLigado: () => true,
    registrarReal: () => {}, registrarChamada: () => {}, stubNomeado: () => async () => ({}),
    sessaoPrincipal: () => ({id: sessao.id, path: sessao.path, courseId: 'curso-b1'}),
    historicoPrincipal: async () => [], estudoAtual: () => ({title: '', xopp: ''}), estudoDesligado: () => true,
    nomeCurso: () => '', caminhosAutorizados: () => [], xoppPermitido: () => false, idioma: () => 'pt-BR',
    modeloPrincipal: () => null, tradutorPrincipalOcupado: () => false,
    cartao: () => ({metodos: {cardList: async () => []}}), definirSessaoCartaoForcada: () => {},
    lerLateralLegado: async () => ({mapping: {}, descriptors: {}}),
  });
  const relido = await nova.metodos.sidechatRead({id: idLateral});
  assert.equal(relido.uncertain, true, 'entrega accepted em voo vira incerta na retomada (sidechat-manager.cjs:342-358, conversations.cjs:457-477)');
  assert.ok(relido.messages.some((/** @type {any} */ m) => m.role === 'user' && JSON.stringify(m).includes('pergunta que ficou em voo')),
    'a fala pendente do .turn é dobrada no descritor e aparece na retomada');
  const nativo = JSON.parse(fs.readFileSync(caminhoNativo, 'utf8'));
  assert.equal(nativo.delivery?.status, 'uncertain');
  assert.equal(nativo.messages.length, 1);
  assert.match(nativo.messages[0].content[0].text, /pergunta que ficou em voo/);
  assert.equal(fs.existsSync(`${caminhoNativo}.turn`), false, 'recovery limpa o sidecar');
  const lateralDepois = JSON.parse(fs.readFileSync(path.join(LATERAIS, `${idLateral}.json`), 'utf8'));
  assert.equal(lateralDepois.delivery?.status, 'uncertain');
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: nativo.nativeSessionId}});
});

test('trocar de matéria reinicia o serviço e zera o dedupe de imagens marcadas', async () => {
  await desk.connect();
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  const sessao = servidorSessoes.get(String(atual.nativeSessionId || ''));
  assert.ok(sessao);
  const ferramenta = {marcas: [{pagina: 2, arquivo: 'Aula.pdf'}], pagina: 2, caminho: '/curso/Aula.pdf'};
  const emitirTurno = async (/** @type {string} */ texto) => {
    await desk.prompt({text: texto});
    emitirEvento('casca-tutor-sse', {type: 'session.tool.success', data: {
      assistantMessageID: 'msg_marca', id: 'call_1', name: 'mesa_ler_pdf', input: ferramenta,
      content: [{type: 'image', data: PNG_1PX_B64, mimeType: 'image/png'}],
    }});
    emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});
    await esperarAte(() => !fs.existsSync(arquivoLado(atual.id)) && lerDescritor(atual.id).delivery?.status === 'settled',
      `conclusão do turno ${texto}`);
  };
  await emitirTurno('primeira marca');
  const contarMarcadas = () => (lerDescritor(atual.id).messages || []).filter((/** @type {any} */ m) =>
    m?.role === 'assistant' && m.content?.some((/** @type {any} */ p) => p?.type === 'image' && /^mesa-pdf-mark:/.test(String(p.source || '')))).length;
  assert.equal(contarMarcadas(), 1);
  await desk.switchCourse('curso-b1');
  await emitirTurno('segunda marca depois da troca de matéria');
  assert.equal(contarMarcadas(), 2, 'switchCourse para a fiel reinicia o serviço (stopBridge, boot-ipc-host.mts:93) e zera o dedupe (service.cjs:77)');
});

test('religar o tutor reinicia o serviço e zera o dedupe de imagens marcadas', async () => {
  await desk.connect();
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  const sessao = servidorSessoes.get(String(atual.nativeSessionId || ''));
  assert.ok(sessao);
  const ferramenta = {marcas: [{pagina: 3, arquivo: 'Aula.pdf'}], pagina: 3, caminho: '/curso/Aula.pdf'};
  const emitirTurno = async (/** @type {string} */ texto) => {
    await desk.prompt({text: texto});
    emitirEvento('casca-tutor-sse', {type: 'session.tool.success', data: {
      assistantMessageID: 'msg_marca_relink', id: 'call_relink', name: 'mesa_ler_pdf', input: ferramenta,
      content: [{type: 'image', data: PNG_1PX_B64, mimeType: 'image/png'}],
    }});
    emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});
    await esperarAte(() => !fs.existsSync(arquivoLado(atual.id)) && lerDescritor(atual.id).delivery?.status === 'settled',
      `conclusão do turno ${texto}`);
  };
  const contarMarcadas = () => (lerDescritor(atual.id).messages || []).filter((/** @type {any} */ m) =>
    m?.role === 'assistant' && m.content?.some((/** @type {any} */ p) => p?.type === 'image' && /^mesa-pdf-mark:/.test(String(p.source || '')))).length;
  await emitirTurno('marca antes do relink');
  assert.equal(contarMarcadas(), 1);
  const relink = await desk.languageRelink();
  assert.equal(relink.relinked, true, JSON.stringify(relink));
  await emitirTurno('marca depois do relink');
  assert.equal(contarMarcadas(), 2, 'relink da ponte reinicia o serviço como o stopBridge fiel (main.cjs:335,434; service.cjs:77)');
});

test('a conversa à parte continua valendo depois de religar o tutor', async () => {
  await desk.connect();
  await desk.newSession();
  const {id} = await desk.sidechatOpen({fresh: true, refs: []});
  await desk.sidechatWarm({id});
  assert.equal((await desk.languageRelink()).relinked, true);
  const envio = await desk.sidechatPrompt({id, text: 'depois de religar'});
  assert.equal(envio.sent, true, JSON.stringify(envio));
  const lateral = JSON.parse(fs.readFileSync(path.join(LATERAIS, `${id}.json`), 'utf8'));
  const nativo = JSON.parse(fs.readFileSync(String(lateral.claude), 'utf8'));
  assert.equal((await desk.languageRelink()).busy, true, 'com a conversa à parte respondendo, espera');
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: nativo.nativeSessionId}});
});
