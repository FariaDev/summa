// @ts-check
/* Palco dos testes das ferramentas do tutor: a janela inteira (`shim-boot.mjs`)
   contra o servidor falso, com o `mesa-mcp.mjs` DE VERDADE num processo à parte
   e uma ponte HTTP no lugar do `mesa.rs`. O pedido faz o caminho todo: chamada
   MCP → HTTP → evento `casca-mesa-pedido` → janela → `casca_mesa_responder`.
   Material todo inventado; nada fala com o OpenCode real. */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {createFakeOpencodeServe} from '../testes-fakes/fake-opencode.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';
import {tratarComandoLateral} from './ajuda-loja-lateral.mjs';
import {gravarCartaoFake} from './apoio-cartoes.mjs';
import {copiarMcp} from './apoio-arquivos-mcp.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tutor-ferramentas-'));
export const LIVRE = 'mesa-free';
export const LIVRO = 'a'.repeat(64);
/** Id com espaço, acento, aspas e barra: nada na ferramenta pode tratá-lo como caminho. */
export const ESTRANHA = 'álgebra "2ª" a/b';
export const CURSOS = [
  {id: 'calculo', name: 'Cálculo', path: '/iso/cursos/calculo'},
  {id: 'fisica', name: 'Física', path: '/iso/cursos/fisica'},
  {id: 'vazia', name: 'Vazia', path: '/iso/cursos/vazia'},
  {id: ESTRANHA, name: 'Álgebra', path: '/iso/cursos/algebra'},
];
/** Caminho → páginas de texto. Duas matérias têm um `Lista.pdf`. @type {Map<string, string[]>} */
export const pdfs = new Map([
  ['/iso/cursos/calculo/Lista.pdf', ['Derivada da soma no cálculo.', 'Exercício de limite.']],
  ['/iso/cursos/calculo/Aula 2.pdf', ['A derivada do produto.']],
  ['/iso/cursos/fisica/Lista.pdf', ['Derivada da posição na física.']],
  ['/iso/cursos/algebra/Matrizes.pdf', ['Derivada formal de um polinômio na álgebra.']],
  ['/iso/free/Solto.pdf', ['Derivada num material da Livre.']],
]);

const MODELOS = [{
  id: 'modelo-um', providerID: 'opencode', name: 'Modelo Um', capabilities: {input: ['text', 'image']},
  variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000},
}];
export const serve = await createFakeOpencodeServe({
  models: MODELOS, stream: {deltas: 60, delayMs: 50}, reply: () => estado.resposta,
});

/** @type {Map<string, string>} */ export const conversas = new Map();
/** @type {Map<string, string>} */ export const estudo = new Map();
/** @type {Map<string, string>} */ export const laterais = new Map();
/** @type {Map<string, string>} */ const livros = new Map();
/** @type {Map<string, Set<(carga: any) => void>>} */ const ouvintes = new Map();
/** Cada registro do MCP, na ordem: `{pasta, livro?, lateral?}`. @type {any[]} */ export const registrosMcp = [];
/** Pasta → último registro, como o OpenCode guarda. @type {Map<string, any>} */ const mcpPorPasta = new Map();
/** Uma pasta com MCP que nenhuma conversa abriu. */
export const registrarPasta = (/** @type {string} */ pasta) => { mcpPorPasta.set(pasta, {pasta}); };
/** PDFs que o "Rust" autorizou a ler. @type {Set<string>} */ export const concedidos = new Set();
/** Todos os `invoke`, na ordem. @type {Array<[string, any]>} */ export const chamadas = [];
/** Extras de um teste: o comando → função. @type {Record<string, (a: any) => any>} */ export const comandosExtras = {};
export const estado = {resposta: 'Resposta inventada.', salvo: /** @type {any} */ (null), caiuMcp: new Set(), mcpFalha: ''};
/** Os quadros e as peças guardados, por conversa. */ export const atividades = criarLojaAtividadesFake({runtime: '/iso'});

const b64 = (/** @type {any} */ valor) => Buffer.from(JSON.stringify(valor)).toString('base64');
livros.set(`${LIVRO}/indice.json`, b64({
  titulo: 'Livro inventado', paginas: 2, paginasRespostas: [], secoes: [{titulo: '1 Pilhas', pagina: 1, nivel: 1}],
  blocos: [{pagina: 1, passo: 1, tipo: 'texto', texto: 'Uma pilha.'}, {pagina: 2, passo: 1, tipo: 'texto', texto: 'Uma fila.'}],
}));
livros.set(`${LIVRO}/leitura.json`, b64({pagina: 1, leuAte: {pagina: 1, passo: 1}}));

async function tutorHttp(/** @type {any} */ {metodo, rota, corpo}) {
  if (rota.startsWith('/api/mcp')) {
    const pasta = new URLSearchParams(rota.split('?')[1] || '').get('location[directory]') || '';
    /* O processo do MCP morre ao subir, como com um Node que não abre. */
    if (estado.mcpFalha) return {status: 200, payload: {data: [{name: 'mesa', status: {status: 'failed', error: estado.mcpFalha}}]}};
    const vivo = mcpPorPasta.has(pasta) && !estado.caiuMcp.has(pasta);
    return {status: 200, payload: {data: vivo ? [{name: 'mesa', status: 'connected'}] : []}};
  }
  const r = await fetch(`${serve.url}${rota}`, {method: metodo, headers: corpo == null ? {} : {'content-type': 'application/json'}, body: corpo ?? undefined});
  return {status: r.status, payload: await r.json().catch(() => null)};
}

export const emitir = (/** @type {string} */ canal, /** @type {any} */ payload) => { for (const fn of ouvintes.get(canal) || []) fn({payload}); };
let lendoEventos = false;
async function abrirEventos() {
  if (lendoEventos) return;
  lendoEventos = true;
  const r = await fetch(`${serve.url}/api/event`);
  void (async () => {
    let resto = '';
    try {
      for await (const pedaco of /** @type {any} */ (r.body).pipeThrough(new TextDecoderStream())) {
        const linhas = (resto + pedaco).split('\n');
        resto = linhas.pop() || '';
        for (const linha of linhas) if (linha.startsWith('data:')) emitir('casca-tutor-sse', JSON.parse(linha.slice(5)));
      }
    } catch { /* fim do teste */ }
  })();
}

/* ---- a ponte no lugar do `mesa.rs` ---- */
const TOKEN = 'token-inventado';
const ROTAS = /** @type {Record<string, string>} */ ({
  '/run': 'geogebra-run', '/state': 'geogebra-state', '/screenshot': 'geogebra-shot', '/card': 'card',
  '/activity': 'activity-publish', '/preview': 'activity-preview', '/peca': 'piece-publish', '/ver-peca': 'piece-inspect',
  '/figure': 'figure-inspect', '/review-proposal': 'review-proposal', '/pdf-page': 'pdf-page', '/search': 'material-search',
  '/materials': 'materials-list', '/progress': 'progress-view', '/notebook-page': 'notebook-page', '/book-page': 'book-page',
  '/pdf': 'pdf-create', '/notes': 'note-suggest',
});
/** @type {Map<string, (resultado: any) => void>} */ const esperando = new Map();
let contador = 0;
const ponte = http.createServer((req, res) => {
  let texto = '';
  req.on('data', (parte) => { texto += parte; });
  req.on('end', async () => {
    const kind = ROTAS[req.url || ''];
    if (!kind || req.headers['x-summa-token'] !== TOKEN) { res.writeHead(kind ? 401 : 404).end('{}'); return; }
    const corpo = JSON.parse(texto || '{}');
    const id = `mesa-${++contador}-${kind}`;
    const resposta = new Promise((resolve) => { esperando.set(id, resolve); });
    emitir('casca-mesa-pedido', {...corpo, ...(corpo.kind && corpo.kind !== kind ? {cardKind: corpo.kind} : {}), id, kind});
    res.writeHead(200, {'content-type': 'application/json'}).end(JSON.stringify(await resposta));
  });
});
await new Promise((resolve) => { ponte.listen(0, '127.0.0.1', () => resolve(null)); });
const porta = /** @type {any} */ (ponte.address()).port;
const arquivoPonte = path.join(TMP, 'mesa-ponte.json');
fs.writeFileSync(arquivoPonte, JSON.stringify({port: porta, token: TOKEN}));
copiarMcp(TMP);

/** O ambiente que `montar_config_mcp_host` (`mesa_mcp.rs`) dá ao processo; o teste Rust vigia a fonte. */
export function ambienteMcp(/** @type {{pasta: string, livro?: string, lateral?: boolean}} */ registro) {
  const concessao = (/** @type {string} */ rota) => JSON.stringify({url: `http://127.0.0.1:${porta}${rota}`, token: TOKEN});
  return {
    SUMMA_MESA_BRIDGE: arquivoPonte,
    LEARNING_DESK_GGB_BRIDGE: registro.lateral ? '' : arquivoPonte,
    LEARNING_DESK_ACTIVITY_BRIDGE: concessao('/activity'),
    LEARNING_DESK_MATERIAL_BRIDGE: registro.lateral ? '' : concessao('/pdf'),
    LEARNING_DESK_CARD_BRIDGE: concessao('/activity'),
    LEARNING_DESK_TUTOR_LANGUAGE: 'pt-BR',
    SUMMA_CONVERSA: registro.pasta.split('/').pop() || '',
    ...(registro.lateral ? {LEARNING_DESK_PDF_ONLY: '1'} : {}),
    ...(registro.livro ? {SUMMA_BOOK_ONLY: '1', SUMMA_BOOK_ID: registro.livro} : {}),
  };
}

/** Fala com o `mesa-mcp.mjs` real registrado para a pasta. */
async function falarComMcp(/** @type {string} */ pasta, /** @type {string} */ method, /** @type {any} */ params) {
  const registro = mcpPorPasta.get(pasta);
  if (!registro) throw Error(`nenhum MCP registrado em ${pasta}`);
  const proc = spawn(process.execPath, [path.join(TMP, 'mesa-mcp.mjs')], {env: {PATH: process.env.PATH, ...ambienteMcp(registro)}, stdio: ['pipe', 'pipe', 'inherit']});
  let saida = '';
  proc.stdout.on('data', (parte) => { saida += parte; });
  proc.stdin.end(`${JSON.stringify({jsonrpc: '2.0', id: 1, method, params})}\n`);
  await new Promise((resolve) => proc.on('exit', resolve));
  return JSON.parse(saida.trim().split('\n').pop() || '{}').result;
}
/**
 * Chama uma ferramenta como o tutor daquela pasta. Devolve o texto que ele lê.
 * @returns {Promise<{texto: string, erro: boolean}>}
 */
export async function chamar(/** @type {string} */ pasta, /** @type {string} */ name, /** @type {any} */ args = {}) {
  const r = await falarComMcp(pasta, 'tools/call', {name, arguments: args});
  return {texto: (r?.content || []).filter((/** @type {any} */ c) => c.type === 'text').map((/** @type {any} */ c) => c.text).join('\n'), erro: r?.isError === true};
}
/** O catálogo que o tutor daquela pasta recebe. @returns {Promise<any[]>} */
export const catalogo = async (/** @type {string} */ pasta) => (await falarComMcp(pasta, 'tools/list', {})).tools;
export const ferramentas = async (/** @type {string} */ pasta) => (await catalogo(pasta)).map((t) => t.name);

/* ---- o "Rust" ---- */
const statDe = (/** @type {string} */ caminho) => (pdfs.has(caminho) ? {ehArquivo: true, tamanho: 10, mtimeMs: 1} : null);
/** @type {Record<string, (a: any) => any>} */
const comandos = {
  casca_config: () => ({dir: '/iso', platform: 'darwin', estadoJson: estado.salvo, pdf: null, medir: false, tutorFake: false, tutorReal: true, tutorBinario: '/fake/opencode', capturarDisponivel: true}),
  casca_config_ler: () => ({existe: true, vault_existe: false, config: {
    vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '', courses: CURSOS, hiddenCourses: [], desk: {panels: {}},
  }}),
  casca_gravar_estado: (a) => { estado.salvo = a.estadoJson; return null; },
  casca_pending_ler: () => ({items: [], attachments: [], pdfs: [], held: false, live: false}),
  casca_listar_pdfs: (a) => {
    const achados = [...pdfs.keys()].filter((p) => p.startsWith(`${a.dir}/`)).map((p) => ({name: path.basename(p), path: p, folder: ''}));
    for (const p of achados) concedidos.add(p.path);
    return achados;
  },
  casca_pdf_resolver: (a) => {
    if (!concedidos.has(a.caminho)) throw Error(`PDF recusado: recebi ${JSON.stringify(a.caminho)}.`);
    return {caminho: a.caminho, mtimeMs: 1, tamanho: 10};
  },
  ler_pdf: (a) => {
    if (!concedidos.has(a.caminho)) throw Error(`ler_pdf: recusado ${a.caminho}`);
    return b64(pdfs.get(a.caminho));
  },
  casca_stat_simples: (a) => statDe(a.caminho),
  casca_caminho_real: (a) => a.caminho,
  casca_xopp_canonico: (a) => (/\.xopp$/.test(a.caminho) ? a.caminho : null),
  casca_retomada_ler: () => null,
  casca_tutor_subir: () => serve.url, casca_tutor_sse_abrir: abrirEventos, casca_tutor_http: tutorHttp,
  casca_tutor_perfil: () => [],
  casca_mesa_mcp_registrar: (a) => { registrosMcp.push(a); mcpPorPasta.set(a.pasta, a); estado.caiuMcp.delete(a.pasta); return {status: 200, connected: true}; },
  casca_mesa_responder: (a) => { esperando.get(a.id)?.(a.resultado); return esperando.delete(a.id); },
  casca_zen_ao_vivo: () => [],
  casca_tutor_pasta_conversa: (a) => `/iso/opencode-workspaces/${a.id}`,
  casca_conversa_ler: (a) => conversas.get(a.nome) ?? null,
  casca_conversa_gravar: (a) => { conversas.set(a.nome, a.texto); return `/iso/conversations/${a.nome}`; },
  casca_conversa_turno_ler: (a) => conversas.get(`${a.nome}.turn`) ?? null,
  casca_conversa_turno_gravar: (a) => { conversas.set(`${a.nome}.turn`, a.texto); return null; },
  casca_conversa_turno_remover: (a) => conversas.delete(`${a.nome}.turn`),
  casca_promocao_diarios_listar: () => [],
  casca_legado_listar: (a) => (a.pasta === 'conversations' ? [...conversas.keys()].filter((n) => n.endsWith('.json')).map((n) => `conversations/${n}`) : []),
  casca_estudo_ler: (a) => estudo.get(a.nome) ?? null,
  casca_estudo_gravar: (a) => { estudo.set(a.nome, a.texto); },
  casca_cartao_gravar: (a) => gravarCartaoFake(estudo, a),
  casca_livros_listar: () => [LIVRO],
  casca_livro_ler: (a) => livros.get(`${a.id}/${a.nome}`) ?? null,
  casca_livro_gravar: (a) => { livros.set(`${a.id}/${a.nome}`, a.base64); return null; },
};

/* O shim narra cada chamada no console; aqui só o que o teste escreve interessa. */
for (const nivel of /** @type {const} */ (['log', 'info', 'warn'])) {
  const original = console[nivel];
  console[nivel] = (...partes) => { if (!String(partes[0]).startsWith('[casca-')) original(...partes); };
}
globalThis.window = /** @type {any} */ (globalThis);
/** @type {any} */ (globalThis).__summaB7 = {ajudantes, nucleos};
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
/** @type {any} */ (globalThis).location = {search: '', href: 'tauri://localhost/casca.html'};
/** @type {any} */ (globalThis).__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {any} */ fn) => {
  if (!ouvintes.has(canal)) ouvintes.set(canal, new Set());
  ouvintes.get(canal)?.add(fn);
  return () => { ouvintes.get(canal)?.delete(fn); };
}}};
/** @type {any} */ (globalThis).__TAURI_INTERNALS__ = {invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
  chamadas.push([comando, args]);
  if (comandosExtras[comando]) return comandosExtras[comando](args);
  if (comando.startsWith('casca_atividade_loja_')) return atividades.invoke(comando, args);
  if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa: laterais, base: '/iso'});
  return comandos[comando]?.(args);
}};

/** Um pdf.js de mentira que lê os textos de `pdfs`: o de verdade exige DOM. */
function instalarPdfjsFalso() {
  const pasta = path.join(TMP, 'pdfjs-dist/build');
  fs.mkdirSync(pasta, {recursive: true});
  fs.writeFileSync(path.join(pasta, 'pdf.mjs'), `
export const GlobalWorkerOptions = {}; export const OPS = {};
export function getDocument({data}) {
  const paginas = JSON.parse(new TextDecoder().decode(data));
  return {destroy: async () => {}, promise: Promise.resolve({
    numPages: paginas.length, getMetadata: async () => ({info: {}}), destroy: async () => {},
    getPage: async (n) => ({getTextContent: async () => ({items: [{str: paginas[n - 1]}]}), getOperatorList: async () => ({fnArray: [], argsArray: []}), view: [0, 0, 600, 800], cleanup() {}}),
  })};
}
`);
  /** @type {any} */ (globalThis).document = {baseURI: `${pathToFileURL(TMP).href}/`, querySelector: () => null, querySelectorAll: () => []};
}

let turnosFeitos = 0;
/** Envia pela conversa principal e espera o fim do turno; devolve o texto que foi ao servidor. */
export async function perguntar(/** @type {any} */ desk, /** @type {any} */ carga) {
  const antes = turnosFeitos;
  await desk.prompt({attemptId: `t${Date.now()}${Math.random()}`, ...carga});
  await ate(() => turnosFeitos > antes, 'o fim do turno');
  return String(envios().at(-1)?.body?.text || '');
}

/** Uma janela nova sobre o mesmo disco, como o app reaberto. O `desk` vem embrulhado: ele é um Proxy com `then`.
 * `antesDosNucleos` roda como a tela do app: com a casca pronta e os núcleos ainda não publicados.
 * @param {string} [vez] @param {{antesDosNucleos?: (desk: any) => void}} [opcoes]
 * @returns {Promise<{desk: any}>} */
export async function abrirApp(vez = 'um', {antesDosNucleos} = {}) {
  delete (/** @type {any} */ (globalThis).document);
  if (antesDosNucleos) delete (/** @type {any} */ (globalThis).__summaB7);
  await import(`../casca-real/shim-boot.mjs?${vez}`);
  const {desk} = /** @type {any} */ (globalThis).window;
  if (antesDosNucleos) {
    antesDosNucleos(desk);
    /** @type {any} */ (globalThis).__summaB7 = {ajudantes, nucleos};
  }
  await desk.init();
  desk.onEvent((/** @type {any} */ evento) => { if (evento?.type === 'agent_settled') turnosFeitos += 1; });
  await desk.connect();
  instalarPdfjsFalso();
  return {desk};
}

export async function ate(/** @type {() => any} */ condicao, /** @type {string} */ oque, ms = 8000) {
  for (const fim = Date.now() + ms; Date.now() < fim;) {
    const valor = await condicao();
    if (valor) return valor;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error(`esperava ${oque}`);
}
export const envios = () => serve.requests.filter((/** @type {any} */ r) => r.method === 'POST' && /\/(prompt|message)$/.test(r.url));
/** A pasta do último registro do MCP: a conversa que acabou de abrir. */
export const ultimaPasta = () => registrosMcp.at(-1)?.pasta || '';

export async function encerrar() {
  ponte.closeAllConnections?.();
  ponte.close();
  await serve.close();
  fs.rmSync(TMP, {recursive: true, force: true});
  setTimeout(() => process.exit(), 50).unref();
}
