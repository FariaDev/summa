// @ts-check
/* Histórico do servidor em ordem cronológica como a fiel 1.5.3
   (`opencode-history.cjs`: `chronological` em `:100-114`, chamada por
   `normalizeHistory` em `:118-141`): ordena por `time.created` (ou
   `timestamp`), empate mantém a ordem do servidor, item sem carimbo fica
   colado no anterior e carimbo 0 não é instante. O connect ainda lê o
   histórico paginado do servidor e grava o descritor. O lateral e o export
   leem o descritor nativo (`sidechat-host.cjs:22-51`,
   `chat-export-host.cjs:56-65`) e não têm fallback de servidor: cobertos em
   `casca-conversa-descritor-leitura.test.mjs`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {tratarComandoLateral} from './ajuda-loja-lateral.mjs';
import {criarEstadoLojaFiel, lojaTutorDaFila} from './ajuda-estado-loja.mjs';

const RAIZ_TESTE = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-historico-ordem-fiel-'));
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
/** @type {Array<{sessaoId: string, rota: string}>} */
const chamadasMensagem = [];
/** @type {Map<string, {id: string, messages: any[], paginacao: {paginas: any[][], falharPagina?: number, falharTransportePagina?: number} | null}>} */
const servidorSessoes = new Map();
const contador = {n: 0};

function tutorHttpFake(/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {string | null} */ corpoTexto) {
  /** @type {any} */
  let corpo = null;
  try { corpo = corpoTexto ? JSON.parse(corpoTexto) : null; } catch { corpo = null; }
  if (metodo === 'POST' && rota === '/api/session') {
    const id = typeof corpo?.id === 'string' && corpo.id ? corpo.id : `ses_servidor_${++contador.n}`;
    if (!servidorSessoes.has(id)) servidorSessoes.set(id, {id, messages: [], paginacao: null});
    return {status: 200, payload: {data: {id}}};
  }
  if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: MODELOS_HTTP};
  if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}}};
  if (metodo === 'GET' && (rota.startsWith('/api/integration') || rota.startsWith('/api/command'))) return {status: 200, payload: {data: []}};
  if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
  if (metodo === 'PUT' && rota.includes('/instructions/entries/')) return {status: 204, payload: null};
  const url = new URL(`http://fake.local${rota}`);
  const casa = /^\/api\/session\/([^/]+)(\/.*)?$/.exec(url.pathname);
  if (casa) {
    const id = decodeURIComponent(casa[1]);
    const cauda = casa[2] || '';
    const sessao = servidorSessoes.get(id);
    if (!sessao) return {status: 404, payload: {_tag: 'SessionNotFound'}};
    if (metodo === 'GET' && cauda === '') return {status: 200, payload: {data: {id}}};
    if (metodo === 'GET' && cauda === '/message') {
      chamadasMensagem.push({sessaoId: id, rota});
      if (!sessao.paginacao) return {status: 200, payload: {data: sessao.messages}};
      const {paginas, falharPagina, falharTransportePagina} = sessao.paginacao;
      const cursor = url.searchParams.get('cursor');
      let indice = 0;
      if (cursor) {
        const achado = /^c(\d+)$/.exec(cursor);
        if (!achado) return {status: 404, payload: {_tag: 'InvalidCursor'}};
        indice = Number(achado[1]) - 1;
      }
      if (falharTransportePagina === indice) throw Error('falha de transporte simulada');
      if (falharPagina === indice) return {status: 500, payload: {erro: 'falha simulada'}};
      const pagina = Array.isArray(paginas[indice]) ? paginas[indice] : [];
      const proximo = indice < paginas.length - 1 ? `c${indice + 2}` : '';
      return {status: 200, payload: {data: pagina, cursor: proximo ? {next: proximo} : {}}};
    }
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
  if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa: estudo});
  if (comando === 'casca_legado_listar' || comando === 'casca_lateral_listar') return [];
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

const lojaTutor = () => lojaTutorDaFila(__estadoLoja, lerDescritor);
const arquivoDescritor = (/** @type {string} */ id) => path.join(CONVERSAS, `opencode-${id}.json`);
const lerDescritor = (/** @type {string} */ id) => JSON.parse(fs.readFileSync(arquivoDescritor(id), 'utf8'));
const textos = (/** @type {any[] | undefined} */ lista) => (Array.isArray(lista) ? lista : [])
  .map((m) => (Array.isArray(m?.content) ? m.content : []).filter((/** @type {any} */ p) => p?.type === 'text').map((/** @type {any} */ p) => String(p.text || '')).join(''));
const rotasDaSessao = (/** @type {string} */ id) => chamadasMensagem
  /* A leitura do medidor de contexto (`limit=50`) não é histórico. */
  .filter((chamada) => chamada.sessaoId === id && !chamada.rota.includes('limit=50'))
  .map((chamada) => chamada.rota);

async function sessaoNova() {
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual, 'sessão corrente criada na loja');
  const sessao = servidorSessoes.get(String(atual.nativeSessionId || ''));
  assert.ok(sessao, 'sessão espelhada no servidor fake');
  return {atual, sessao};
}

test('histórico fora de ordem sai como chronological: carimbo, empate e item sem tempo colado no anterior', async () => {
  const {atual, sessao} = await sessaoNova();
  const item = (/** @type {string} */ letra, /** @type {Record<string, unknown>} */ extra = {}) => ({
    id: `msg_${letra}`, type: 'user', text: letra, ...extra,
  });
  sessao.paginacao = {paginas: [
    [
      item('J'),
      item('A', {time: {created: 3000}}),
      item('B', {time: {created: 1000}}),
      item('C'),
      item('D', {time: {created: 2000}}),
    ],
    [
      item('E'),
      item('F', {time: {created: 1000}}),
      item('G', {timestamp: 2500}),
    ],
    [
      item('H', {time: {created: 2500}}),
      item('I', {time: {created: 0}}),
    ],
  ]};
  chamadasMensagem.length = 0;

  const carga = await desk.connect();
  assert.deepEqual(textos(carga.messages), ['J', 'B', 'C', 'F', 'D', 'E', 'G', 'H', 'I', 'A'],
    'ordena por time.created/timestamp; empate mantém a ordem do servidor; sem carimbo herda o anterior; 0 não é instante');
  assert.deepEqual(carga.messages.map((/** @type {any} */ m) => m.timestamp),
    [undefined, 1000, undefined, 1000, 2000, undefined, 2500, 2500, undefined, 3000],
    'o timestamp exibido é o carimbo próprio do item (createdStamp), não o herdado na ordenação');
  assert.deepEqual(textos(lerDescritor(atual.id).messages), ['J', 'B', 'C', 'F', 'D', 'E', 'G', 'H', 'I', 'A'],
    'o descritor grava o histórico normalizado na ordem cronológica');
  assert.deepEqual(rotasDaSessao(String(atual.nativeSessionId)), [
    `/api/session/${encodeURIComponent(String(atual.nativeSessionId))}/message?order=asc`,
    `/api/session/${encodeURIComponent(String(atual.nativeSessionId))}/message?cursor=c2`,
    `/api/session/${encodeURIComponent(String(atual.nativeSessionId))}/message?cursor=c3`,
  ]);
});
