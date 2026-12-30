// @ts-check
/* Histórico do servidor paginado como a fiel 1.5.3 (`allMessages`,
   `opencode-history.cjs:143-167`): a primeira página pede `order=asc`, as
   seguintes seguem `cursor.next`, no máximo 200 páginas. Resposta não-ok para e
   devolve o parcial já lido; exceção de transporte vira `[]` em `get_messages`
   (`service.cjs:294-295`). A fiel não marca `historyComplete = false` para o
   adaptador OpenCode: a guarda é só a regra de tamanho da fiel (local vazio ou
   servidor maior/igual). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarEstadoLojaFiel, lojaTutorDaFila} from './ajuda-estado-loja.mjs';

const RAIZ_TESTE = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-historico-paginas-fiel-'));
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
/** @type {Map<string, {id: string, messages: any[], paginacao: {paginas: any[][], falharPagina?: number, falharTransportePagina?: number, cursorLoop?: boolean} | null}>} */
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
      const {paginas, falharPagina, falharTransportePagina, cursorLoop} = sessao.paginacao;
      const cursor = url.searchParams.get('cursor');
      let indice = 0;
      if (cursor && !cursorLoop) {
        const achado = /^c(\d+)$/.exec(cursor);
        if (!achado) return {status: 404, payload: {_tag: 'InvalidCursor'}};
        indice = Number(achado[1]) - 1;
      }
      if (falharTransportePagina === indice) throw Error('falha de transporte simulada');
      if (falharPagina === indice) return {status: 500, payload: {erro: 'falha simulada'}};
      const pagina = Array.isArray(paginas[indice]) ? paginas[indice] : [];
      const proximo = cursorLoop ? 'loop' : (indice < paginas.length - 1 ? `c${indice + 2}` : '');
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
  if (comando === 'casca_lateral_listar' || comando === 'casca_legado_listar') return [];
  if (comando === 'casca_lateral_ler' || comando === 'casca_lateral_antiga_ler' || comando === 'casca_legado_ler' || comando === 'casca_legado_ler_base64') return null;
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

const lojaTutor = () => lojaTutorDaFila(__estadoLoja, lerDescritor);
const arquivoDescritor = (/** @type {string} */ id) => path.join(CONVERSAS, `opencode-${id}.json`);
const lerDescritor = (/** @type {string} */ id) => JSON.parse(fs.readFileSync(arquivoDescritor(id), 'utf8'));
const textos = (/** @type {any[] | undefined} */ lista) => (Array.isArray(lista) ? lista : [])
  .map((m) => (Array.isArray(m?.content) ? m.content : []).filter((/** @type {any} */ p) => p?.type === 'text').map((/** @type {any} */ p) => String(p.text || '')).join(''));

async function sessaoNova() {
  await desk.newSession();
  const loja = lojaTutor();
  const atual = loja.sessions.find((/** @type {any} */ s) => s.id === loja.current);
  assert.ok(atual, 'sessão corrente criada na loja');
  const sessao = servidorSessoes.get(String(atual.nativeSessionId || ''));
  assert.ok(sessao, 'sessão espelhada no servidor fake');
  return {atual, sessao};
}

const mensagensNumeradas = (/** @type {number} */ total) => Array.from({length: total}, (_, indice) => ({
  id: `msg_p${String(indice + 1).padStart(3, '0')}`,
  type: 'user',
  text: `M${String(indice + 1).padStart(3, '0')}`,
  time: {created: 1000 + indice},
}));

const rotasDaSessao = (/** @type {string} */ id) => chamadasMensagem
  /* A leitura do medidor de contexto (`limit=50`) não é histórico. */
  .filter((chamada) => chamada.sessaoId === id && !chamada.rota.includes('limit=50'))
  .map((chamada) => chamada.rota);

test('connect lê 250 mensagens em 3 páginas seguindo cursor.next com order=asc na primeira', async () => {
  const {atual, sessao} = await sessaoNova();
  const mensagens = mensagensNumeradas(250);
  sessao.paginacao = {paginas: [mensagens.slice(0, 100), mensagens.slice(100, 200), mensagens.slice(200)]};
  chamadasMensagem.length = 0;

  const carga = await desk.connect();
  assert.equal(carga.messages.length, 250, 'as 3 páginas chegam inteiras à tela');
  assert.deepEqual(textos(carga.messages), mensagens.map((m) => m.text),
    'a ordem final é a da fiel: páginas concatenadas na ordem ascendente do servidor');
  assert.equal(lerDescritor(atual.id).messages.length, 250, 'o descritor grava o histórico completo do servidor');
  assert.deepEqual(rotasDaSessao(String(atual.nativeSessionId)), [
    `/api/session/${encodeURIComponent(String(atual.nativeSessionId))}/message?order=asc`,
    `/api/session/${encodeURIComponent(String(atual.nativeSessionId))}/message?cursor=c2`,
    `/api/session/${encodeURIComponent(String(atual.nativeSessionId))}/message?cursor=c3`,
  ], 'a primeira página pede order=asc; as seguintes só cursor.next, como allMessages');
});

test('erro na 2ª página devolve o parcial e a guarda de tamanho decide como na fiel', async () => {
  const {atual, sessao} = await sessaoNova();
  const mensagens = mensagensNumeradas(250);
  const paginas = [mensagens.slice(0, 100), mensagens.slice(100, 200), mensagens.slice(200)];
  sessao.paginacao = {paginas, falharPagina: 1};
  chamadasMensagem.length = 0;

  const parcial = await desk.connect();
  assert.deepEqual(textos(parcial.messages), mensagens.slice(0, 100).map((m) => m.text),
    'sem local, a resposta não-ok na 2ª página devolve o parcial da 1ª, como a fiel');
  assert.equal(rotasDaSessao(String(atual.nativeSessionId)).length, 2, 'para no erro da 2ª página, sem pedir a 3ª');
  assert.equal(lerDescritor(atual.id).messages.length, 100, 'local vazio recebe o parcial lido');

  const locais = [
    {role: 'user', uuid: 'u-local-1', content: [{type: 'text', text: 'L1 local'}]},
    {role: 'assistant', uuid: 'a-local-2', content: [{type: 'text', text: 'L2 local'}]},
  ];
  fs.writeFileSync(arquivoDescritor(atual.id), JSON.stringify({...lerDescritor(atual.id), messages: locais}));
  chamadasMensagem.length = 0;
  const substituido = await desk.connect();
  assert.deepEqual(textos(substituido.messages), mensagens.slice(0, 100).map((m) => m.text),
    'a fiel não marca historyComplete=false: o parcial maior/igual substitui o local pequeno (service.cjs:295)');
  assert.equal(lerDescritor(atual.id).messages.length, 100,
    'com o parcial maior/igual, o descritor recebe o histórico do servidor');
  assert.equal(rotasDaSessao(String(atual.nativeSessionId)).length, 2, 'a 2ª leitura também para no erro da 2ª página');

  const locaisMaior = Array.from({length: 150}, (_, indice) => ({
    role: 'user', uuid: `u-local-${indice}`, content: [{type: 'text', text: `L${indice} local`}],
  }));
  fs.writeFileSync(arquivoDescritor(atual.id), JSON.stringify({...lerDescritor(atual.id), messages: locaisMaior}));
  const preservado = await desk.connect();
  assert.deepEqual(textos(preservado.messages), locaisMaior.map((m) => m.content[0].text),
    'parcial menor que o local preserva o local pela regra de tamanho da fiel');
  assert.deepEqual(lerDescritor(atual.id).messages, locaisMaior,
    'o descritor local maior não é sobrescrito pelo parcial menor');

  sessao.paginacao = {paginas, falharTransportePagina: 0};
  const comExcecao = await desk.connect();
  assert.deepEqual(textos(comExcecao.messages), locaisMaior.map((m) => m.content[0].text),
    'exceção de transporte vira [] em get_messages e não substitui o local (service.cjs:294-295)');
  assert.deepEqual(lerDescritor(atual.id).messages, locaisMaior, 'a exceção não toca o descritor');

  sessao.paginacao = {paginas};
  const completa = await desk.connect();
  assert.deepEqual(textos(completa.messages), mensagens.map((m) => m.text),
    'a leitura seguinte completa substitui o local');
  assert.equal(lerDescritor(atual.id).messages.length, 250);
});

test('teto de 200 páginas devolve o parcial sem marcar incompleto, como allMessages', async () => {
  const {atual, sessao} = await sessaoNova();
  const local = [{role: 'user', uuid: 'u-local-loop', content: [{type: 'text', text: 'L local'}]}];
  fs.writeFileSync(arquivoDescritor(atual.id), JSON.stringify({...lerDescritor(atual.id), messages: local}));
  sessao.paginacao = {
    paginas: [[{id: 'msg_loop', type: 'user', text: 'S paginado', time: {created: 1000}}]],
    cursorLoop: true,
  };
  chamadasMensagem.length = 0;

  const carga = await desk.connect();
  const rotas = rotasDaSessao(String(atual.nativeSessionId));
  assert.equal(rotas.length, 200, 'para no teto de HISTORY_MAX_PAGES da fiel (200 páginas)');
  assert.equal(rotas[0], `/api/session/${encodeURIComponent(String(atual.nativeSessionId))}/message?order=asc`);
  assert.equal(rotas[199], `/api/session/${encodeURIComponent(String(atual.nativeSessionId))}/message?cursor=loop`);
  const parcialDoTeto = Array.from({length: 200}, () => 'S paginado');
  assert.deepEqual(textos(carga.messages), parcialDoTeto,
    'o teto devolve o parcial lido sem marcar incompleto; 200>=1 substitui o local, como a fiel');
  assert.deepEqual(textos(lerDescritor(atual.id).messages), parcialDoTeto);

  const localMaior = Array.from({length: 250}, (_, indice) => ({
    role: 'user', uuid: `u-local-${indice}`, content: [{type: 'text', text: `L${indice} local`}],
  }));
  fs.writeFileSync(arquivoDescritor(atual.id), JSON.stringify({...lerDescritor(atual.id), messages: localMaior}));
  const preserva = await desk.connect();
  assert.deepEqual(textos(preserva.messages), localMaior.map((m) => m.content[0].text),
    'parcial do teto menor que o local preserva o local pela regra de tamanho');
  assert.deepEqual(lerDescritor(atual.id).messages, localMaior);
});
