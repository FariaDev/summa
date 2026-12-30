// @ts-check
/* Turno da conversa principal com anexos como a fiel 1.5.3: gravação de
   mensagens com `messages`, `importedPrefixLength` e `preview`
   (`native-persistence.cjs:55-57`), imagem externalizada para
   `conversations/attachments/<conversa>/<sha>.<ext>` e referência
   `{type:'image', attachment, mimeType, source?, bytes}` no descritor
   (`conversations.cjs:331-342`, `conversation-attachments.cjs:155-187`);
   abertura resolve referências, mantém descritor antigo com `data` inline e
   troca anexo ausente por `[imagem indisponível]` (`resolveMessages`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarEstadoLojaFiel, lojaTutorDaFila} from './ajuda-estado-loja.mjs';

const RAIZ_TESTE = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-turno-anexos-fiel-'));
const NOME_LADO_RE = /^(opencode|claude)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json(?:\.turn)?$/;
const ANEXO_RE = /^[0-9a-f]{64}\.[a-z0-9]{1,8}$/;
const PNG_1PX_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
const PNG_BYTES = Buffer.from(PNG_1PX_B64, 'base64');
const IMAGE_A = {type: 'image', data: Buffer.from('imagem A').toString('base64'), mimeType: 'image/png', source: 'captura.png'};
const IMAGE_B = {type: 'image', data: Buffer.from('imagem B').toString('base64'), mimeType: 'image/jpeg'};
const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
]};

/** @param {Buffer} bytes @returns {string} */
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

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

/** @param {string} dir @param {string} nome */
function gravarAnexo(dir, nome, anexo, base64Texto) {
  if (!NOME_LADO_RE.test(nome) || nome.endsWith('.turn')) throw Error(`casca_conversa_anexo_gravar: nome inválido ${nome}`);
  if (!ANEXO_RE.test(anexo)) throw Error(`casca_conversa_anexo_gravar: anexo inválido ${anexo}`);
  const bytes = Buffer.from(String(base64Texto || ''), 'base64');
  if (sha256(bytes) !== anexo.slice(0, 64)) throw Error(`casca_conversa_anexo_gravar: anexo ${anexo} não confere com o sha256 ${sha256(bytes)}`);
  const pasta = path.join(dir, 'conversations', 'attachments', nome.slice(0, -'.json'.length));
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
  if (comando === 'casca_conversa_anexo_gravar') {
    return gravarAnexo(dirPrincipal, String(args.nome || ''), String(args.anexo || ''), String(args.base64 || ''));
  }
  if (comando === 'casca_conversa_turno_remover') {
    const arquivo = path.join(CONVERSAS, `${String(args.nome || '')}.turn`);
    if (!fs.existsSync(arquivo)) return false;
    fs.unlinkSync(arquivo);
    return true;
  }
  if (comando === 'casca_legado_ler_base64') {
    const rel = String(args.relativo || '');
    if (!rel.startsWith('conversations/attachments/')) throw Error(`casca_legado_ler_base64: relativo inválido ${rel}`);
    const arquivo = path.join(dirPrincipal, ...rel.split('/'));
    return fs.existsSync(arquivo) ? fs.readFileSync(arquivo).toString('base64') : null;
  }
  if (comando === 'casca_midia_historico_gravar') {
    const entradas = JSON.parse(String(args.entradasJson || '[]'));
    const registro = Object.fromEntries(entradas.map((/** @type {any} */ e) => [e.id, {
      kind: e.kind, mime: e.mime, bytes: e.bytes,
      ...(e.width ? {width: e.width} : {}), ...(e.height ? {height: e.height} : {}),
      ...(e.kind === 'image' ? {dataUrl: e.dataUrl} : {text: e.text}),
    }]));
    fs.writeFileSync(path.join(dirPrincipal, 'history-media.json'), JSON.stringify(registro));
    return entradas.length;
  }
  if (comando === 'casca_midia_historico_ler') {
    const registro = JSON.parse(fs.readFileSync(path.join(dirPrincipal, 'history-media.json'), 'utf8'));
    const entrada = registro[String(args.id || '')];
    if (!entrada) throw Error(`history-media-read: id ausente ${args.id}`);
    return {id: args.id, ...entrada};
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
  if (comando === 'casca_legado_ler') return null;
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

test('descritor grava messages/importedPrefixLength/preview, externaliza a imagem e reabrir resolve os bytes', async () => {
  await desk.connect();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  const inicial = lerDescritor(atual.id);
  assert.deepEqual(Object.keys(inicial).filter((chave) => ['messages', 'importedPrefixLength'].includes(chave)), [],
    'a conversa nasce sem messages/importedPrefixLength');

  await desk.prompt({text: 'olha a imagem', images: [{dataUrl: `data:image/png;base64,${PNG_1PX_B64}`}]});
  emitirEvento('casca-tutor-sse', {type: 'session.text.delta', data: {assistantMessageID: 'msg_resp_1', delta: 'vi a imagem'}});
  emitirEvento('casca-tutor-sse', {type: 'session.step.ended', data: {}});
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});
  await esperarAte(() => !fs.existsSync(arquivoLado(atual.id)) && lerDescritor(atual.id).delivery?.status === 'settled'
    && Array.isArray(lerDescritor(atual.id).messages) && lerDescritor(atual.id).messages.length >= 2,
  'conclusão grava as mensagens no descritor e limpa o sidecar');

  const descritor = lerDescritor(atual.id);
  assert.equal(Object.hasOwn(descritor, 'importedPrefixLength'), true, 'grava importedPrefixLength como onMessages fiel');
  assert.equal(descritor.importedPrefixLength, 0);
  assert.equal(descritor.preview, 'olha a imagem\n\n[Contexto da Mesa]\n- matéria: Cálculo', 'preview = previewOf(messages, preview) fiel');
  assert.equal(JSON.stringify(descritor).includes('"data"'), false, 'o descritor não guarda base64 inline');
  const usuario = descritor.messages.find((/** @type {any} */ m) => m.role === 'user');
  const imagem = usuario.content.find((/** @type {any} */ p) => p.type === 'image');
  const nomeAnexo = `${sha256(PNG_BYTES)}.png`;
  assert.deepEqual(imagem, {type: 'image', attachment: nomeAnexo, mimeType: 'image/png', bytes: PNG_BYTES.length},
    'no lugar do data inline fica a referência {attachment, mimeType, bytes} da fiel');
  const pastaAnexos = path.join(CONVERSAS, 'attachments', `opencode-${atual.id}`);
  const arquivoAnexo = path.join(pastaAnexos, nomeAnexo);
  assert.ok(fs.existsSync(arquivoAnexo), `anexo em conversations/attachments/<conversa>/<sha>.<ext>: ${arquivoAnexo}`);
  assert.deepEqual(fs.readFileSync(arquivoAnexo), PNG_BYTES, 'o arquivo tem os mesmos bytes da imagem enviada');
  assert.deepEqual(fs.readdirSync(pastaAnexos), [nomeAnexo], 'um arquivo por conteúdo');

  const aberta = await desk.openSession(atual.path);
  const usuarioAberto = aberta.messages.find((/** @type {any} */ m) => m.role === 'user');
  const parte = usuarioAberto?.content?.find((/** @type {any} */ p) => p.type === 'image');
  assert.ok(parte?.historyMedia, 'reabrir resolve o anexo e markeriza a imagem (não vira anexo cru)');
  assert.equal(parte.historyMedia.kind, 'image');
  assert.equal(parte.historyMedia.bytes, PNG_BYTES.length);
  const lida = await desk.historyMediaRead(parte.historyMedia.id);
  assert.equal(lida.dataUrl, `data:image/png;base64,${PNG_1PX_B64}`, 'os bytes resolvidos do anexo são os da imagem original');
});

test('aceite não grava preview cru de 120 chars: o preview fiel de 160 entra só no flush/settle', async () => {
  await desk.connect();
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  const texto = 'palavra '.repeat(30).trim();
  assert.ok(texto.length > 160);
  const envio = await desk.prompt({text: texto});
  assert.equal(envio?.streaming, true);
  const aceito = lerDescritor(atual.id);
  assert.equal(aceito.preview, '',
    'o aceite não grava preview cru de 120 chars (a fiel só grava no onMessages, native-persistence.cjs:55-57)');
  assert.equal(fs.existsSync(arquivoLado(atual.id)), true, 'o aceite abre o turno no sidecar .turn');
  const resultado = await desk.exportChat();
  assert.equal(resultado.saved, true);
  const flushed = lerDescritor(atual.id);
  assert.equal(flushed.preview, texto.slice(0, 160), 'flush grava o preview fiel de 160 chars');
  emitirEvento('casca-tutor-sse', {type: 'session.text.delta', data: {assistantMessageID: 'msg_resp_prev', delta: 'certo'}});
  emitirEvento('casca-tutor-sse', {type: 'session.step.ended', data: {}});
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});
  await esperarAte(() => !fs.existsSync(arquivoLado(atual.id)) && lerDescritor(atual.id).delivery?.status === 'settled',
    'conclusão assenta o turno do preview');
  assert.equal(lerDescritor(atual.id).preview, texto.slice(0, 160), 'settle mantém o preview fiel de 160 chars');
});

test('loja-conversa externaliza por conteúdo, deduplica, migra descritor antigo e recupera pendente com anexo', async () => {
  const loja = await import('../casca-real/loja-conversa.mjs');
  const lado = await import('../casca-real/turno-sidecar.mjs');
  const dirLoja = path.join(RAIZ_TESTE, 'loja');
  const conversasLoja = path.join(dirLoja, 'conversations');
  /** @type {Array<{comando: string, args: any}>} */
  const comandos = [];
  const invokeLoja = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    comandos.push({comando, args});
    if (comando === 'casca_conversa_ler') {
      const arquivo = path.join(conversasLoja, String(args.nome || ''));
      return fs.existsSync(arquivo) ? fs.readFileSync(arquivo, 'utf8') : null;
    }
    if (comando === 'casca_conversa_gravar') {
      fs.mkdirSync(conversasLoja, {recursive: true});
      const arquivo = path.join(conversasLoja, String(args.nome || ''));
      fs.writeFileSync(arquivo, String(args.texto ?? ''));
      return arquivo;
    }
    if (comando === 'casca_conversa_anexo_gravar') return gravarAnexo(dirLoja, String(args.nome || ''), String(args.anexo || ''), String(args.base64 || ''));
    if (comando === 'casca_conversa_turno_remover') {
      const arquivo = path.join(conversasLoja, `${String(args.nome || '')}.turn`);
      if (!fs.existsSync(arquivo)) return false;
      fs.unlinkSync(arquivo);
      return true;
    }
    return undefined;
  };
  const id = '11111111-1111-4111-8111-111111111111';
  const nome = `opencode-${id}.json`;
  await loja.gravarConversaNativa(invokeLoja, loja.criarConversaNativa({id, courseId: 'curso-b1', started: 1700000000000}));
  await loja.atualizarConversaNativa(invokeLoja, id, {
    messages: [
      {role: 'user', content: [{type: 'text', text: 'primeira'}, IMAGE_A]},
      {role: 'assistant', content: [IMAGE_A]},
      {role: 'user', content: [IMAGE_B]},
    ],
    importedPrefixLength: 0,
    preview: 'prévia da conversa',
  });
  const salvo = JSON.parse(fs.readFileSync(path.join(conversasLoja, nome), 'utf8'));
  assert.equal(salvo.importedPrefixLength, 0);
  assert.equal(salvo.preview, 'prévia da conversa');
  assert.equal(JSON.stringify(salvo.messages).includes('"data"'), false, 'externaliza todas as imagens');
  const imagens = salvo.messages.flatMap((/** @type {any} */ m) => m.content).filter((/** @type {any} */ p) => p.type === 'image');
  const nomeA = `${sha256(Buffer.from('imagem A'))}.png`;
  const nomeB = `${sha256(Buffer.from('imagem B'))}.jpg`;
  assert.deepEqual(imagens, [
    {type: 'image', attachment: nomeA, mimeType: 'image/png', source: 'captura.png', bytes: 8},
    {type: 'image', attachment: nomeA, mimeType: 'image/png', source: 'captura.png', bytes: 8},
    {type: 'image', attachment: nomeB, mimeType: 'image/jpeg', bytes: 8},
  ], 'mesma imagem deduplica por sha; extensão vem do mimeType (jpeg -> jpg); source e bytes preservados');
  const pastaAnexos = path.join(conversasLoja, 'attachments', `opencode-${id}`);
  assert.deepEqual(fs.readdirSync(pastaAnexos).sort(), [nomeA, nomeB].sort(), 'um arquivo por conteúdo');

  const idAntigo = '22222222-2222-4222-8222-222222222222';
  const nomeAntigo = `opencode-${idAntigo}.json`;
  const baseAntigo = {...loja.criarConversaNativa({id: idAntigo, courseId: 'curso-b1', started: 1700000000000}),
    preview: 'conversa antiga',
    messages: [{role: 'user', content: [{type: 'text', text: 'veja'}, IMAGE_A], timestamp: 10}]};
  fs.writeFileSync(path.join(conversasLoja, nomeAntigo), JSON.stringify(baseAntigo));
  const migrado = await loja.atualizarConversaNativa(invokeLoja, idAntigo, {preview: 'conversa migrada'});
  assert.equal(migrado.preview, 'conversa migrada');
  assert.equal(JSON.stringify(migrado.messages).includes('"data"'), false, 'gravação sem messages também migra o descritor antigo');
  const imagemMigrada = migrado.messages[0].content.find((/** @type {any} */ p) => p.type === 'image');
  assert.deepEqual(imagemMigrada, {type: 'image', attachment: nomeA, mimeType: 'image/png', source: 'captura.png', bytes: 8});
  assert.ok(fs.existsSync(path.join(conversasLoja, 'attachments', `opencode-${idAntigo}`, nomeA)));

  const idPendente = '33333333-3333-4333-8333-333333333333';
  const nomePendente = `opencode-${idPendente}.json`;
  await loja.gravarConversaNativa(invokeLoja, loja.criarConversaNativa({id: idPendente, courseId: 'curso-b1', started: 1700000000000}));
  await lado.escreverMetadadosTurno(invokeLoja, nomePendente, {
    delivery: {id: 'd-pend', status: 'accepted'},
    pendingMessages: [{role: 'user', content: [{type: 'text', text: 'com imagem'}, IMAGE_B]}],
  });
  const recuperado = await loja.recuperarConversaNativa(invokeLoja, idPendente);
  const imagemRecuperada = recuperado?.messages?.[0]?.content?.find((/** @type {any} */ p) => p.type === 'image');
  assert.deepEqual(imagemRecuperada, {type: 'image', attachment: nomeB, mimeType: 'image/jpeg', bytes: 8},
    'a fala pendente do sidecar entra no descritor como anexo na recuperação');
  const brutoRecuperado = JSON.parse(fs.readFileSync(path.join(conversasLoja, nomePendente), 'utf8'));
  assert.equal(JSON.stringify(brutoRecuperado.messages).includes('"data"'), false);
  assert.equal(fs.existsSync(path.join(conversasLoja, `${nomePendente}.turn`)), false);
  assert.ok(comandos.some((c) => c.comando === 'casca_conversa_anexo_gravar' && c.args.anexo === nomeB));
});

test('abertura resolve referência de anexo, conserva descritor antigo inline e marca anexo ausente', async () => {
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  const base = lerDescritor(atual.id);
  const bytesB = Buffer.from('IMAGEM-B');
  const anexoB = `${sha256(bytesB)}.png`;
  const pastaAnexos = path.join(CONVERSAS, 'attachments', `opencode-${atual.id}`);
  fs.mkdirSync(pastaAnexos, {recursive: true});
  fs.writeFileSync(path.join(pastaAnexos, anexoB), bytesB);
  const anexoAusente = `${'b'.repeat(64)}.png`;
  const antigo = {
    ...base,
    messages: [
      {role: 'user', content: [{type: 'text', text: 'inline antiga'}, {type: 'image', data: PNG_1PX_B64, mimeType: 'image/png'}]},
      {role: 'user', content: [{type: 'text', text: 'por referência'}, {type: 'image', attachment: anexoB, mimeType: 'image/png', bytes: bytesB.length}]},
      {role: 'user', content: [{type: 'text', text: 'anexo perdido'}, {type: 'image', attachment: anexoAusente, mimeType: 'image/png', bytes: 12}]},
    ],
  };
  const textoAntes = JSON.stringify(antigo);
  fs.writeFileSync(arquivoDescritor(atual.id), textoAntes);

  const aberta = await desk.openSession(atual.path);
  const porTexto = (/** @type {string} */ texto) => aberta.messages.find((/** @type {any} */ m) =>
    Array.isArray(m.content) && m.content.some((/** @type {any} */ p) => p.type === 'text' && p.text === texto));
  const inline = porTexto('inline antiga')?.content.find((/** @type {any} */ p) => p.type === 'image');
  assert.ok(inline?.historyMedia, 'descritor antigo com data inline continua abrindo');
  assert.equal((await desk.historyMediaRead(inline.historyMedia.id)).dataUrl, `data:image/png;base64,${PNG_1PX_B64}`);
  const referencia = porTexto('por referência')?.content.find((/** @type {any} */ p) => p.type === 'image');
  assert.ok(referencia?.historyMedia, 'referência de anexo é resolvida na abertura (resolveMessages fiel)');
  assert.equal((await desk.historyMediaRead(referencia.historyMedia.id)).dataUrl, `data:image/png;base64,${bytesB.toString('base64')}`);
  const perdido = porTexto('anexo perdido')?.content.find((/** @type {any} */ p) => p.type === 'text' && p.text === '[imagem indisponível]');
  assert.ok(perdido, 'anexo ausente vira {type:"text", text:"[imagem indisponível]"} sem derrubar a abertura');
  assert.equal(fs.readFileSync(arquivoDescritor(atual.id), 'utf8'), textoAntes, 'abrir descritor antigo não regrava nem migra sozinho');
});
