// @ts-check
/* Unidade 4 da loja da conversa: sidecar `<descritor>.turn` da fiel 1.5.3
   (`conversation-turn.cjs`) — escrito no envio, limpo na gravação completa do
   descritor, lido na recuperação (delivery/nativeTurns/pendingMessages) e com
   teto de 3 MiB; identidade local (`uuid`/`serverId`) das falas do lateral. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarLateral} from '../casca-real/sidechat-shim.mjs';
import {criarEstadoLojaFiel, lojaTutorDaFila} from './ajuda-estado-loja.mjs';

const RAIZ_TESTE = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-turno-sidecar-fiel-'));
const T = (s) => 1700000000000 + s * 1000;
const MAX_LADO_BYTES = 3 * 1024 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NOME_LADO_RE = /^(opencode|claude)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json(?:\.turn)?$/;
const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
]};

test.after(() => fs.rmSync(RAIZ_TESTE, {recursive: true, force: true}));

async function moduloLado() {
  try {
    const lado = await import('../casca-real/turno-sidecar.mjs');
    for (const nome of ['escreverMetadadosTurno', 'lerLadoTurno', 'patchDoTurno', 'mensagensPendentesDoLado', 'anexarMensagemPendenteTurno']) {
      assert.equal(typeof lado[nome], 'function', `turno-sidecar.mjs exporta ${nome}`);
    }
    return lado;
  } catch (erro) {
    assert.fail(`módulo do sidecar .turn ausente: ${/** @type {Error} */ (erro).message}`);
  }
}

function ambienteConversas(rotulo) {
  const dir = fs.mkdtempSync(path.join(RAIZ_TESTE, `conversas-${rotulo}-`));
  const conversas = path.join(dir, 'conversations');
  fs.mkdirSync(conversas, {recursive: true});
  /** @type {Array<{comando: string, args: any}>} */
  const chamadas = [];
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    chamadas.push({comando, args});
    if (comando === 'casca_conversa_ler') {
      const arquivo = path.join(conversas, String(args.nome || ''));
      return fs.existsSync(arquivo) ? fs.readFileSync(arquivo, 'utf8') : null;
    }
    if (comando === 'casca_conversa_gravar') {
      const nome = String(args.nome || '');
      if (!NOME_LADO_RE.test(nome)) throw Error(`nome inválido: ${nome}`);
      fs.writeFileSync(path.join(conversas, nome), String(args.texto ?? ''));
      return path.join(conversas, nome);
    }
    if (comando === 'casca_conversa_turno_remover') {
      const arquivo = path.join(conversas, `${String(args.nome || '')}.turn`);
      if (!fs.existsSync(arquivo)) return false;
      fs.unlinkSync(arquivo);
      return true;
    }
    return undefined;
  };
  return {dir, conversas, chamadas, invoke, arquivo: (/** @type {string} */ nome) => path.join(conversas, nome)};
}

test('sidecar .turn: writeTurnMetadata grava campos, ordem, normaliza pendingMessages e valida patch sem regravar', async () => {
  const lado = await moduloLado();
  const loja = await import('../casca-real/loja-conversa.mjs');
  const {invoke, arquivo} = ambienteConversas('campos');
  const id = '11111111-1111-4111-8111-111111111111';
  const nome = `opencode-${id}.json`;
  await loja.gravarConversaNativa(invoke, loja.criarConversaNativa({id, courseId: 'curso-b1', started: T(1)}));

  const escrito = await lado.escreverMetadadosTurno(invoke, nome, {
    pendingMessages: [
      {role: 'assistant', content: [{type: 'text', text: 'fora'}]},
      {role: 'user', content: [{type: 'text', text: '  pergunta  '}], serverId: 'msg_1', uuid: 'u1', extra: 'sai'},
    ],
    nativeTurns: [{user: 'u1', messageId: 'msg_1', extra: 'sai'}],
    nativeEstablished: true,
    delivery: {id: 'd1', status: 'accepted', extra: 'sai'},
  });
  assert.deepEqual(Object.keys(escrito), ['delivery', 'nativeEstablished', 'nativeTurns', 'pendingMessages'], 'ordem do writeTurnMetadata fiel');
  const textoLado = fs.readFileSync(arquivo(`${nome}.turn`), 'utf8');
  assert.equal(textoLado.endsWith('\n'), false, 'sidecar JSON sem newline, como writeJsonAtomic');
  const bruto = JSON.parse(textoLado);
  assert.deepEqual(Object.keys(bruto), ['delivery', 'nativeEstablished', 'nativeTurns', 'pendingMessages']);
  assert.deepEqual(bruto.delivery, {id: 'd1', status: 'accepted'});
  assert.deepEqual(bruto.nativeTurns, [{user: 'u1', messageId: 'msg_1'}]);
  assert.deepEqual(Object.keys(bruto.nativeTurns[0]), ['user', 'messageId']);
  assert.equal(bruto.pendingMessages.length, 1, 'só a fala do aluno fica em pendingMessages');
  assert.deepEqual(Object.keys(bruto.pendingMessages[0]), ['role', 'content', 'uuid', 'serverId']);
  assert.deepEqual(bruto.pendingMessages[0], {role: 'user', content: [{type: 'text', text: '  pergunta  '}], uuid: 'u1', serverId: 'msg_1'});

  const antes = textoLado;
  await assert.rejects(lado.escreverMetadadosTurno(invoke, nome, {delivery: {id: '', status: 'accepted'}}), /delivery/);
  await assert.rejects(lado.escreverMetadadosTurno(invoke, nome, {delivery: {id: 'd1', status: 'voando'}}), /delivery/);
  await assert.rejects(lado.escreverMetadadosTurno(invoke, nome, {nativeEstablished: 'sim'}), /nativeEstablished/);
  await assert.rejects(lado.escreverMetadadosTurno(invoke, nome, {nativeTurns: [{user: 'u1'}]}), /nativeTurns/);
  await assert.rejects(lado.escreverMetadadosTurno(invoke, nome, {nativeTurns: Array.from({length: 201}, (_, i) => ({user: `u${i}`, messageId: `m${i}`}))}), /nativeTurns/);
  await assert.rejects(lado.escreverMetadadosTurno(invoke, nome, {pendingMessages: 'não é lista'}), /pendingMessages/);
  await assert.rejects(lado.escreverMetadadosTurno(invoke, nome, /** @type {any} */ ([])), /patch/);
  assert.equal(fs.readFileSync(arquivo(`${nome}.turn`), 'utf8'), antes, 'patch inválido não regrava o sidecar');

  const sem = await lado.escreverMetadadosTurno(invoke, nome, {nativeTurns: null, pendingMessages: null});
  assert.deepEqual(sem, {delivery: {id: 'd1', status: 'accepted'}, nativeEstablished: true});
  assert.equal(Object.hasOwn(JSON.parse(fs.readFileSync(arquivo(`${nome}.turn`), 'utf8')), 'nativeTurns'), false);
});

test('sidecar .turn: leitura aplica só delivery/nativeEstablished/nativeTurns; update completo limpa e preserva pending sem messages', async () => {
  const lado = await moduloLado();
  const loja = await import('../casca-real/loja-conversa.mjs');
  const {invoke, arquivo} = ambienteConversas('limpeza');
  const id = '22222222-2222-4222-8222-222222222222';
  const nome = `opencode-${id}.json`;
  await loja.gravarConversaNativa(invoke, loja.criarConversaNativa({id, courseId: 'curso-b1', started: T(1)}));
  const pendente = {role: 'user', content: [{type: 'text', text: 'ainda não gravada'}], uuid: 'u-pend', serverId: 'msg_pend'};
  await lado.escreverMetadadosTurno(invoke, nome, {
    delivery: {id: 'd-pend', status: 'accepted'},
    nativeEstablished: true,
    nativeTurns: [{user: 'u-pend', messageId: 'msg_pend'}],
    pendingMessages: [pendente],
  });

  const lido = await loja.lerConversaNativa(invoke, id);
  assert.deepEqual(lido?.delivery, {id: 'd-pend', status: 'accepted'}, 'leitura comum vê delivery do sidecar');
  assert.equal(lido?.nativeEstablished, true);
  assert.deepEqual(lido?.nativeTurns, [{user: 'u-pend', messageId: 'msg_pend'}]);
  assert.equal(Object.hasOwn(lido || {}, 'pendingMessages'), false, 'pendingMessages nunca vira campo do descritor na leitura comum');
  const brutoDescritor = JSON.parse(fs.readFileSync(arquivo(nome), 'utf8'));
  assert.equal(Object.hasOwn(brutoDescritor, 'nativeTurns'), false, 'o descritor em disco só recebe os campos na gravação completa');

  const atualizado = await loja.atualizarConversaNativa(invoke, id, {preview: 'prévia nova'});
  assert.equal(atualizado?.preview, 'prévia nova');
  assert.deepEqual(atualizado?.delivery, {id: 'd-pend', status: 'accepted'}, 'update dobra os campos do sidecar no descritor');
  assert.deepEqual(atualizado?.nativeTurns, [{user: 'u-pend', messageId: 'msg_pend'}]);
  assert.deepEqual(JSON.parse(fs.readFileSync(arquivo(`${nome}.turn`), 'utf8')), {pendingMessages: [pendente]}, 'patch sem messages limpa o sidecar e reescreve só pendingMessages');

  const messages = [pendente, {role: 'assistant', content: [{type: 'text', text: 'resposta'}]}];
  const concluido = await loja.atualizarConversaNativa(invoke, id, {messages});
  assert.deepEqual(concluido?.messages, messages);
  assert.equal(fs.existsSync(arquivo(`${nome}.turn`)), false, 'gravação completa (messages) limpa o sidecar de vez');
});

test('sidecar .turn: recuperação lê delivery/nativeTurns/pendingMessages, converte entrega em voo e limpa o sidecar', async () => {
  const lado = await moduloLado();
  const loja = await import('../casca-real/loja-conversa.mjs');
  const {invoke, arquivo} = ambienteConversas('recuperacao');
  const id = '33333333-3333-4333-8333-333333333333';
  const nome = `opencode-${id}.json`;
  await loja.gravarConversaNativa(invoke, loja.criarConversaNativa({id, courseId: 'curso-b1', started: T(1)}));
  const pendente = {role: 'user', content: [{type: 'text', text: 'pergunta antes da queda'}], uuid: 'u-queda', serverId: 'msg_quedo'};
  await lado.escreverMetadadosTurno(invoke, nome, {
    delivery: {id: 'd-queda', status: 'accepted'},
    nativeEstablished: true,
    nativeTurns: [{user: 'u-queda', messageId: 'msg_quedo'}],
    pendingMessages: [pendente],
  });

  const recuperado = await loja.recuperarConversaNativa(invoke, id);
  assert.deepEqual(recuperado?.delivery, {id: 'd-queda', status: 'uncertain'}, 'accepted em voo vira uncertain');
  assert.equal(recuperado?.nativeEstablished, true);
  assert.deepEqual(recuperado?.nativeTurns, [{user: 'u-queda', messageId: 'msg_quedo'}]);
  assert.deepEqual(recuperado?.messages, [pendente], 'a fala pendente entra no descritor do começo ao fim');
  assert.equal(fs.existsSync(arquivo(`${nome}.turn`)), false, 'recuperação dobra o metadado no descritor e limpa o sidecar');
  const descritor = JSON.parse(fs.readFileSync(arquivo(nome), 'utf8'));
  assert.deepEqual(descritor.messages, [pendente]);
  assert.deepEqual(descritor.delivery, {id: 'd-queda', status: 'uncertain'});

  /* Pendente já gravada com entrega terminal no descritor não duplica e preserva settled. */
  const id2 = '44444444-4444-4444-8444-444444444444';
  const nome2 = `opencode-${id2}.json`;
  const base = {
    ...loja.criarConversaNativa({id: id2, courseId: 'curso-b1', started: T(1)}),
    delivery: {id: 'd-term', status: 'settled'},
    nativeEstablished: true,
    messages: [pendente],
  };
  fs.writeFileSync(arquivo(nome2), JSON.stringify(base));
  await lado.escreverMetadadosTurno(invoke, nome2, {
    delivery: {id: 'd-term', status: 'accepted'},
    pendingMessages: [pendente],
  });
  const jaGravada = await loja.recuperarConversaNativa(invoke, id2);
  assert.deepEqual(jaGravada?.delivery, {id: 'd-term', status: 'settled'}, 'entrega terminal do descritor prevalece sobre a pendente do sidecar');
  assert.deepEqual(jaGravada?.messages, [pendente], 'fala pendente já gravada não duplica');
  assert.equal(fs.existsSync(arquivo(`${nome2}.turn`)), false);

  /* Corrompido lança sem tocar no sidecar; ausente devolve null. */
  const id3 = '55555555-5555-4555-8555-555555555555';
  const nome3 = `opencode-${id3}.json`;
  fs.writeFileSync(arquivo(nome3), '{corrompido');
  await lado.escreverMetadadosTurno(invoke, nome3, {delivery: {id: 'd-x', status: 'accepted'}});
  await assert.rejects(loja.recuperarConversaNativa(invoke, id3), /Descritor de sessão inválido/);
  assert.equal(fs.existsSync(arquivo(`${nome3}.turn`)), true, 'descritor corrompido não apaga o sidecar');
  assert.equal(await loja.recuperarConversaNativa(invoke, '66666666-6666-4666-8666-666666666666'), null);
});

test('sidecar .turn: teto de 3 MiB tira imagens, descarta as falas mais antigas e, no limite, remove pendingMessages', async () => {
  const lado = await moduloLado();
  const loja = await import('../casca-real/loja-conversa.mjs');
  const {invoke, arquivo} = ambienteConversas('teto');
  const id = '77777777-7777-4777-8777-777777777777';
  const nome = `opencode-${id}.json`;
  await loja.gravarConversaNativa(invoke, loja.criarConversaNativa({id, courseId: 'curso-b1', started: T(1)}));
  const enormes = Array.from({length: 10}, (_, i) => ({
    role: 'user',
    content: [
      {type: 'text', text: `m${i}:${'x'.repeat(399000)}`},
      ...(i === 0 ? [{type: 'image', data: 'a'.repeat(1200000), mimeType: 'image/png'}] : []),
    ],
    uuid: `u${i}`,
  }));
  await lado.escreverMetadadosTurno(invoke, nome, {
    delivery: {id: 'd-teto', status: 'accepted'},
    pendingMessages: enormes,
  });
  const texto = fs.readFileSync(arquivo(`${nome}.turn`), 'utf8');
  assert.ok(Buffer.byteLength(texto, 'utf8') <= MAX_LADO_BYTES, `sidecar cabe em 3 MiB (${Buffer.byteLength(texto, 'utf8')} bytes)`);
  const salvo = JSON.parse(texto);
  assert.deepEqual(salvo.delivery, {id: 'd-teto', status: 'accepted'}, 'metadados pequenos continuam');
  assert.ok(Array.isArray(salvo.pendingMessages) && salvo.pendingMessages.length > 0 && salvo.pendingMessages.length < 10, 'só as falas mais novas cabem');
  assert.match(salvo.pendingMessages.at(-1).content[0].text, /^m9:/, 'a mais nova fica');
  assert.equal(salvo.pendingMessages.some((/** @type {any} */ m) => m.content.some((/** @type {any} */ p) => p.type === 'image')), false, 'imagem sai antes da pergunta');
  assert.equal(salvo.pendingMessages.some((/** @type {any} */ m) => m.uuid === 'u0'), false, 'as falas antigas saem primeiro');

  const gigante = {role: 'user', content: Array.from({length: 10}, () => ({type: 'text', text: 'y'.repeat(400000)})), uuid: 'u-gigante'};
  await lado.escreverMetadadosTurno(invoke, nome, {pendingMessages: [gigante]});
  const depois = JSON.parse(fs.readFileSync(arquivo(`${nome}.turn`), 'utf8'));
  assert.equal(Object.hasOwn(depois, 'pendingMessages'), false, 'uma única fala acima do teto é descartada');
  assert.deepEqual(depois, {delivery: {id: 'd-teto', status: 'accepted'}});

  /* Sidecar acima do teto é ignorado na leitura e reescrito do zero na próxima gravação. */
  fs.writeFileSync(arquivo(`${nome}.turn`), JSON.stringify({delivery: {id: 'd-velho', status: 'accepted'}, lixo: 'z'.repeat(MAX_LADO_BYTES)}));
  const descritor = await loja.lerConversaNativa(invoke, id);
  assert.equal(Object.hasOwn(descritor || {}, 'delivery'), false, 'sidecar acima de 3 MiB não é lido');
  await lado.escreverMetadadosTurno(invoke, nome, {nativeEstablished: true});
  assert.deepEqual(JSON.parse(fs.readFileSync(arquivo(`${nome}.turn`), 'utf8')), {nativeEstablished: true});
});

/* ---- shim principal (fake HTTP/FS em memória + arquivos temporários) ---- */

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

test('shim principal: prompt/retry gravam nativeTurns e pendingMessages no sidecar; recuperação dobra pending no descritor e limpa', async () => {
  await desk.connect();
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual);
  const prompts = () => chamadasTutor.filter((c) => c.metodo === 'POST' && /\/prompt$/.test(c.rota));

  await desk.prompt({text: 'primeira pergunta'});
  const id1 = String(prompts().at(-1)?.corpo?.id || '');
  assert.match(id1, /^msg/);
  const descritor1 = lerDescritor(atual.id);
  assert.equal(Object.hasOwn(descritor1, 'nativeTurns'), false, 'nativeTurns não vai mais para o descritor no envio');
  const lado1 = lerLado(atual.id);
  assert.deepEqual(Object.keys(lado1), ['pendingMessages', 'delivery', 'nativeEstablished', 'nativeTurns'], 'sidecar gravado no envio com ordem de escrita fiel');
  assert.equal(lado1.delivery.status, 'accepted');
  assert.equal(lado1.delivery.id, lado1.pendingMessages[0].uuid, 'entrega e fala compartilham a identidade local');
  assert.equal(lado1.nativeEstablished, true);
  assert.equal(lado1.pendingMessages.length, 1);
  const fala1 = lado1.pendingMessages[0];
  assert.match(fala1.uuid, UUID_RE, 'uuid local da fala');
  assert.equal(fala1.serverId, id1, 'serverId é o id do motor');
  assert.match(fala1.content[0].text, /primeira pergunta/);
  assert.deepEqual(lado1.nativeTurns, [{user: fala1.uuid, messageId: id1}]);
  const lojaConversa = await import('../casca-real/loja-conversa.mjs');
  const lido = await lojaConversa.lerConversaNativa(invokePrincipal, atual.id);
  assert.deepEqual(lido?.nativeTurns, [{user: fala1.uuid, messageId: id1}], 'leitura comum faz overlay do sidecar');
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});
  for (let volta = 0; volta < 200 && lerDescritor(atual.id).delivery?.status !== 'settled'; volta += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }

  await desk.prompt({text: 'segunda pergunta'});
  const id2 = String(prompts().at(-1)?.corpo?.id || '');
  const descritor2 = lerDescritor(atual.id);
  assert.deepEqual(descritor2.messages, [fala1], 'recuperação no começo do 2º envio leva o pendente anterior ao descritor');
  const lado2 = lerLado(atual.id);
  assert.equal(lado2.pendingMessages.length, 1, 'o sidecar agora guarda só a fala nova pendente');
  const fala2 = lado2.pendingMessages[0];
  assert.notEqual(fala2.uuid, fala1.uuid);
  assert.equal(fala2.serverId, id2);
  assert.deepEqual(lado2.nativeTurns, [{user: fala1.uuid, messageId: id1}, {user: fala2.uuid, messageId: id2}]);

  await desk.openSession(atual.path);
  assert.equal(fs.existsSync(arquivoLado(atual.id)), false, 'abertura/recuperação lê o pendente e limpa o sidecar');
  const dobrado = lerDescritor(atual.id);
  assert.deepEqual(dobrado.nativeTurns.map((/** @type {any} */ t) => t.messageId), [id1, id2]);
  assert.deepEqual(dobrado.messages.map((/** @type {any} */ m) => m.content[0].text), ['primeira pergunta\n\n[Contexto da Mesa]\n- matéria: Cálculo', 'segunda pergunta'],
    'get_messages grava o histórico do servidor no descritor (local vazio/maior-igual)');
  assert.deepEqual(dobrado.messages.map((/** @type {any} */ m) => m.uuid), [id1, id2],
    'cada pergunta do histórico carrega o id do motor, como o normalizeHistory fiel');

  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {sessionID: atual.nativeSessionId}});
  const retorno = await desk.retryLastTurn();
  assert.equal(retorno.retried, true);
  const id3 = String(prompts().at(-1)?.corpo?.id || '');
  const lado3 = lerLado(atual.id);
  assert.equal(lado3.pendingMessages.length, 1);
  assert.equal(lado3.pendingMessages[0].serverId, id3, 'retry pendente carrega o id do novo envio');
  assert.match(lado3.pendingMessages[0].uuid, UUID_RE);
  assert.deepEqual(lado3.nativeTurns.map((/** @type {any} */ t) => t.messageId), [id1, id3], 'retry troca a última entrada também no sidecar');
  assert.deepEqual(lerDescritor(atual.id).nativeTurns.map((/** @type {any} */ t) => t.messageId), [id1, id2], 'retry não grava o turno novo direto no descritor; só a recuperação anterior dobrou o antigo');
});

/* ---- shim lateral (criarLateral) ---- */

function baseLateral(/** @type {string} */ rotulo) {
  const dir = path.join(RAIZ_TESTE, `lateral-${rotulo}`);
  fs.mkdirSync(dir, {recursive: true});
  return {
    dirBase: dir,
    PASTA_LATERAIS: path.join(dir, 'sidechats'),
    PASTA_CONVERSAS: path.join(dir, 'conversations'),
    PASTA_ESTUDO: path.join(dir, 'estudo'),
    RAIZ_WORKSPACES: path.join(dir, 'runtime', 'opencode-workspaces'),
  };
}

function criarAmbienteLateral(/** @type {ReturnType<typeof baseLateral>} */ base) {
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
      if (!NOME_LADO_RE.test(nome)) throw Error(`casca_conversa_gravar: nome inválido ${nome}`);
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
    lerLateralLegado: async () => ({mapping: {}, descriptors: {}}),
  });
  return {lateral, chamadas};
}

test('shim lateral: .turn carrega uuid local e serverId; descritor lateral grava a fala crua sem uuid nem serverId', async () => {
  const base = baseLateral('identidade');
  const {lateral, chamadas} = criarAmbienteLateral(base);
  const aberto = await lateral.metodos.sidechatOpen({refs: []});
  const id = String(aberto.id);
  const lateralFile = path.join(base.PASTA_LATERAIS, `${id}.json`);
  const caminhoNativo = JSON.parse(fs.readFileSync(lateralFile, 'utf8')).claude;
  assert.ok(typeof caminhoNativo === 'string' && caminhoNativo, 'descritor nativo criado');
  const envio = await lateral.metodos.sidechatPrompt({id, text: 'pergunta do lateral'});
  assert.equal(envio.sent, true, JSON.stringify(envio));
  const prompt = chamadas.filter((c) => c.metodo === 'POST' && /\/prompt$/.test(c.rota)).at(-1);
  const idMotor = String(prompt?.corpo?.id || '');
  const lado = JSON.parse(fs.readFileSync(`${caminhoNativo}.turn`, 'utf8'));
  const falaPendente = lado.pendingMessages.find((/** @type {any} */ m) => m.role === 'user' && m.content?.[0]?.text?.includes('pergunta do lateral'));
  assert.ok(falaPendente, 'fala do aluno no sidecar .turn do nativo (conversation-turn.cjs:207-218)');
  assert.match(String(falaPendente.uuid || ''), UUID_RE, 'uuid local na fala pendente');
  assert.equal(falaPendente.serverId, idMotor, 'serverId é o id do motor na fala pendente');
  assert.deepEqual(lado.nativeTurns, [{user: falaPendente.uuid, messageId: idMotor}], 'nativeTurns no .turn casa com uuid/serverId da fala (native-persistence.cjs:78-86)');

  const lateralSalvo = JSON.parse(fs.readFileSync(lateralFile, 'utf8'));
  const falaLateral = lateralSalvo.messages.find((/** @type {any} */ m) => m.role === 'user' && m.content?.[0]?.text?.includes('pergunta do lateral'));
  assert.ok(falaLateral, 'fala do aluno no descritor lateral');
  assert.deepEqual(falaLateral, {role: 'user', content: [{type: 'text', text: 'pergunta do lateral'}]},
    'fala do descritor lateral grava a forma exata da 1.5.3 (role/content, sem envelope)');
  assert.deepEqual(Object.keys(falaLateral), ['role', 'content'], 'fala do descritor lateral grava os campos da 1.5.3');
  assert.equal(Object.hasOwn(falaLateral, 'uuid'), false, 'uuid local mora no .turn, não no descritor lateral (sidechat-manager.cjs:605-606)');
  assert.equal(Object.hasOwn(falaLateral, 'serverId'), false, 'serverId do motor mora no .turn, não no descritor lateral (sidechat-manager.cjs:605-606)');
});
