// @ts-check
/* Histórico do lateral e exportação leem o descritor nativo como a fiel 1.5.3:
   `sidechat-host.cjs:22-51` (`mainHistoryLines` lê `conversations/opencode-<uuid>.json`
   e só as partes de texto) e `chat-export-host.cjs:56-65` (lê o mesmo descritor,
   resolve anexos com `resolveMessages` e lança `err.opencode.recordMissing` se o
   registro faltar). Nenhum dos dois cai no servidor. */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {tratarComandoLateral} from './ajuda-loja-lateral.mjs';
import {criarEstadoLojaFiel, lojaTutorDaFila} from './ajuda-estado-loja.mjs';

const RAIZ = '/memoria-conversa-descritor-leitura';
const CONVERSAS = path.join(RAIZ, 'conversations');
const RAIZ_WORKSPACES = path.join(RAIZ, 'runtime', 'opencode-workspaces');
const EXPORTADOS = path.join(RAIZ, 'exportados');
const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
]};

/** @type {Map<string, string>} */
const estudo = new Map();
/** @type {Map<string, string>} descritores e sidecars `.turn` por nome */
const conversas = new Map();
/** @type {Map<string, string>} anexos externalizados por relativo */
const anexos = new Map();
/** @type {string[]} */
const anexosLidos = [];
/** @type {Map<string, string>} */
const exportados = new Map();
/** @type {Map<string, {id: string, messages: any[]}>} */
const servidorSessoes = new Map();
/** @type {Array<{metodo: string, rota: string, corpo: any}>} */
const chamadasTutor = [];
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
    if (metodo === 'GET' && cauda === '/message') {
      return {status: 200, payload: {data: sessao?.messages || []}};
    }
    if (!sessao) return {status: 404, payload: {_tag: 'SessionNotFound'}};
    if (metodo === 'POST' && cauda === '/prompt') {
      const idMensagem = String(corpo?.id || `msg_${Date.now()}`);
      sessao.messages.push({id: idMensagem, type: 'user', text: String(corpo?.text || ''), time: {created: Date.now()}});
      return {status: 200, payload: {data: {type: 'user', id: idMensagem, sessionID: id}}};
    }
    if (metodo === 'GET' && cauda === '') return {status: 200, payload: {data: {id}}};
    if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
    if (metodo === 'POST' && cauda.startsWith('/interrupt')) return {status: 200, payload: {data: {interrupted: false}}};
    return {status: 404, payload: null};
  }
  return {status: 404, payload: null};
}

async function invokeFake(/** @type {string} */ comando, /** @type {any} */ args = {}) {
  if (comando === 'casca_config') {
    return {dir: RAIZ, estadoJson: null, pdf: null, medir: false,
      tutorFake: true, tutorReal: false, tutorBinario: '/fake/opencode', capturarDisponivel: true};
  }
  if (comando === 'casca_config_ler') {
    return {existe: true, vault_existe: false, config: {
      vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
      courses: [{id: 'curso-b1', name: 'Cálculo', path: path.join(RAIZ, 'curso-b1')}],
      hiddenCourses: [], desk: {panels: {}},
    }};
  }
  if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
  if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
  if (comando === 'casca_tutor_sse_abrir') return undefined;
  if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
  if (comando === 'casca_tutor_pasta_conversa') return path.join(RAIZ_WORKSPACES, String(args?.id ?? ''));
  if (comando === 'casca_tutor_http') return tutorHttpFake(String(args.metodo || ''), String(args.rota || ''), args.corpo ?? null);
  if (comando === 'casca_estudo_ler') return estudo.get(String(args.nome || '')) ?? null;
  if (comando === 'casca_estudo_gravar') { estudo.set(String(args.nome || ''), String(args.texto || '')); return undefined; }
  if (comando === 'casca_conversa_ler') return conversas.get(String(args.nome || '')) ?? null;
  if (comando === 'casca_conversa_gravar') {
    const nome = String(args.nome || '');
    if (!/^(opencode|claude)-[0-9a-f-]{36}\.json(?:\.turn)?$/.test(nome)) {
      throw Error(`casca_conversa_gravar: recebido nome ${JSON.stringify(nome)}; esperado (opencode|claude)-<uuid>.json(.turn).`);
    }
    conversas.set(nome, String(args.texto ?? ''));
    return path.join(CONVERSAS, nome);
  }
  if (comando === 'casca_conversa_turno_remover') {
    const chave = `${String(args.nome || '')}.turn`;
    if (!conversas.has(chave)) return false;
    conversas.delete(chave);
    return true;
  }
  if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa: estudo});
  if (comando === 'casca_legado_listar') return [];
  if (comando === 'casca_legado_ler') return null;
  if (comando === 'casca_legado_ler_base64') {
    const relativo = String(args.relativo || '');
    anexosLidos.push(relativo);
    return anexos.get(relativo) ?? null;
  }
  if (comando === 'casca_exportar_chat') {
    exportados.set(String(args.nome || 'exportado.md'), String(args.texto || ''));
    return {saved: true, file: path.join(EXPORTADOS, String(args.nome || 'exportado.md'))};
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
const sessaoCorrente = () => {
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual, 'sessão corrente na loja do tutor');
  return atual;
};
const servidorAtual = () => {
  const sessao = servidorSessoes.get(String(sessaoCorrente().nativeSessionId || ''));
  assert.ok(sessao, 'sessão espelhada no servidor fake');
  return sessao;
};
const nomeDescritor = (/** @type {string} */ id) => `opencode-${id}.json`;
const lerDescritor = (/** @type {string} */ id) => JSON.parse(conversas.get(nomeDescritor(id)) || '{}');
const gravarDescritor = (/** @type {string} */ id, /** @type {Record<string, any>} */ extra) => {
  conversas.set(nomeDescritor(id), JSON.stringify({...lerDescritor(id), ...extra}));
};
const chamadasMensagem = () => chamadasTutor.filter((c) => c.metodo === 'GET' && /\/message/.test(c.rota));

test('lateral lê o histórico do descritor nativo, não do servidor (sidechat-host.cjs:30-38)', async () => {
  await desk.newSession();
  const atual = sessaoCorrente();
  servidorAtual().messages.push({id: 'msg_trap', type: 'user', text: 'Mensagem que só está no servidor', time: {created: 1}});
  const anexo = `${'a'.repeat(64)}.png`;
  gravarDescritor(atual.id, {
    messages: [
      {role: 'user', content: [{type: 'text', text: 'Pergunta do descritor nativo'}]},
      {role: 'assistant', content: [
        {type: 'text', text: 'Resposta do descritor nativo'},
        {type: 'image', attachment: anexo, mimeType: 'image/png', bytes: 3},
      ]},
    ],
  });
  chamadasTutor.length = 0;
  anexosLidos.length = 0;

  const aberto = await desk.sidechatOpen({fresh: true, refs: []});
  const lateral = JSON.parse(estudo.get(`sidechats/${aberto.id}.json`) || '{}');
  const digest = String(lateral.context?.digest || '');
  assert.match(digest, /você: Pergunta do descritor nativo/);
  assert.match(digest, /assistente: Resposta do descritor nativo/);
  assert.doesNotMatch(digest, /Mensagem que só está no servidor/);
  assert.deepEqual(chamadasMensagem(), [], 'o digest do lateral não pede histórico ao servidor');
  assert.deepEqual(anexosLidos, [], 'o digest lê só as partes de texto do descritor, sem resolver anexos');
});

test('exportChat lê o descritor nativo e resolve anexos externalizados (chat-export-host.cjs:56-65)', async () => {
  await desk.newSession();
  const atual = sessaoCorrente();
  servidorAtual().messages.push({id: 'msg_trap', type: 'user', text: 'Texto que só está no servidor', time: {created: 1}});
  const marcado = `${'b'.repeat(64)}.png`;
  const comum = `${'c'.repeat(64)}.png`;
  const ausente = `${'d'.repeat(64)}.png`;
  const pastaAnexos = `conversations/attachments/opencode-${atual.id}`;
  anexos.set(`${pastaAnexos}/${marcado}`, 'QUJD');
  anexos.set(`${pastaAnexos}/${comum}`, 'REVG');
  gravarDescritor(atual.id, {
    messages: [
      {role: 'user', content: [
        {type: 'text', text: 'Veja as imagens'},
        {type: 'image', attachment: marcado, mimeType: 'image/png', bytes: 3, source: 'mesa-pdf-mark:2:Aula 1.pdf'},
        {type: 'image', attachment: comum, mimeType: 'image/png', bytes: 3},
        {type: 'image', attachment: ausente, mimeType: 'image/png', bytes: 3},
      ]},
      {role: 'assistant', content: [{type: 'text', text: 'Resposta do descritor'}]},
    ],
  });
  chamadasTutor.length = 0;
  anexosLidos.length = 0;

  const resultado = await desk.exportChat();
  assert.equal(resultado.saved, true);
  const corpo = exportados.get(path.basename(resultado.file)) || '';
  assert.match(corpo, /## Você\n\nVeja as imagens\n!\[Página 2 de Aula 1\.pdf com marcas do tutor\]\(data:image\/png;base64,QUJD\)\n\[imagem anexada\]\n\[imagem indisponível\]/);
  assert.match(corpo, /## OpenCode\n\nResposta do descritor/);
  assert.doesNotMatch(corpo, /Texto que só está no servidor/);
  assert.deepEqual(chamadasMensagem(), [], 'a exportação não cai no fallback de servidor');
  assert.deepEqual(chamadasTutor, [], 'exportar do descritor não fala com o servidor');
  assert.deepEqual(anexosLidos, [
    `${pastaAnexos}/${marcado}`,
    `${pastaAnexos}/${comum}`,
    `${pastaAnexos}/${ausente}`,
  ], 'cada anexo externalizado é lido por referência como resolveMessages');
});

test('turno em voo: lateral e exportChat gravam o descritor antes de ler (sidechat-host.cjs:31-33, chat-export-host.cjs:57-58)', async () => {
  await desk.newSession();
  const atual = sessaoCorrente();
  await desk.prompt({text: 'Pergunta ainda sem resposta'});
  emitirEvento('casca-tutor-sse', {type: 'session.text.delta', data: {assistantMessageID: 'msg_parcial', delta: 'Resposta parcial'}});
  emitirEvento('casca-tutor-sse', {type: 'session.step.ended', data: {}});
  assert.equal(lerDescritor(atual.id).messages, undefined, 'o turno em voo ainda não está no descritor antes do flush');
  chamadasTutor.length = 0;

  const aberto = await desk.sidechatOpen({fresh: true, refs: []});
  const lateral = JSON.parse(estudo.get(`sidechats/${aberto.id}.json`) || '{}');
  const digest = String(lateral.context?.digest || '');
  assert.match(digest, /você: Pergunta ainda sem resposta/);
  assert.match(digest, /assistente: Resposta parcial/);
  const resultado = await desk.exportChat();
  const corpo = exportados.get(path.basename(resultado.file)) || '';
  assert.match(corpo, /## Você\n\nPergunta ainda sem resposta/);
  assert.match(corpo, /## OpenCode\n\nResposta parcial/);
  assert.deepEqual(chamadasMensagem(), [], 'o flush grava no descritor; nada vem do servidor');
  /* Com o turno aberto a conversa nova é recusada (`assertIdle`, session-library-host.cjs:105). */
  emitirEvento('casca-tutor-sse', {type: 'session.execution.succeeded', data: {}});
});

test('descritor ausente ou corrompido: lateral sem histórico e exportChat recusa com recordMissing (sidechat-host.cjs:34-38, chat-export-host.cjs:59-60)', async () => {
  await desk.newSession();
  const atual = sessaoCorrente();
  servidorAtual().messages.push({id: 'msg_trap', type: 'user', text: 'Servidor não deve ser lido', time: {created: 1}});

  conversas.delete(nomeDescritor(atual.id));
  chamadasTutor.length = 0;
  const semDescritor = JSON.parse(estudo.get(`sidechats/${(await desk.sidechatOpen({fresh: true, refs: []})).id}.json`) || '{}');
  const digestSem = String(semDescritor.context?.digest || '');
  assert.doesNotMatch(digestSem, /Chat principal até aqui|Servidor não deve ser lido/);
  await assert.rejects(
    () => desk.exportChat(),
    /O registro desta sessão está indisponível\. O arquivo foi preservado; comece outra sessão\./,
  );
  assert.deepEqual(chamadasMensagem(), [], 'descritor ausente não vira leitura do servidor');

  conversas.set(nomeDescritor(atual.id), '{corrompido');
  chamadasTutor.length = 0;
  const corrompido = JSON.parse(estudo.get(`sidechats/${(await desk.sidechatOpen({fresh: true, refs: []})).id}.json`) || '{}');
  const digestCorrompido = String(corrompido.context?.digest || '');
  assert.doesNotMatch(digestCorrompido, /Chat principal até aqui|Servidor não deve ser lido/);
  await assert.rejects(
    () => desk.exportChat(),
    /O registro desta sessão está indisponível\. O arquivo foi preservado; comece outra sessão\./,
  );
  assert.deepEqual(chamadasMensagem(), [], 'descritor corrompido não vira leitura do servidor');
});
