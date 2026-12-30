// @ts-check
/* MCP `mesa` na pasta da conversa e tinta/Ambitus em
   `runtime/opencode-workspaces/notebook-ink` (fiel 1.5.3: o MCP é registrado
   por `location[directory]` da sessão em `opencode-adapter.cjs:250-252` e
   consultado antes de cada envio em `opencode-mcp-recovery.cjs`; a tinta usa
   o workspace compartilhado em `ambitus-bridge-wiring.cjs:150`). O teste sobe
   o shim-boot real com invoke fake (pasta criada de verdade em tmpdir) e um
   `opencode serve` fake que guarda o MCP por pasta, como o servidor real. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {createI18n, parseMessage} from '../casca-real/src/i18n.mjs';
import {lerLateralDoMapa, tratarComandoLateral} from './ajuda-loja-lateral.mjs';
import {criarEstadoLojaFiel, lojaTutorDaFila} from './ajuda-estado-loja.mjs';

const dirBase = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-mcp-tinta-'));
const RAIZ_WORKSPACES = path.join(dirBase, 'runtime', 'opencode-workspaces');
const CONVERSAS = path.join(dirBase, 'conversations');
const PASTA_TINTA = path.join(RAIZ_WORKSPACES, 'notebook-ink');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const PNG_1X1_RGB_B64_VALIDO = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const CATALOGO_VISAO = {data: [
  {id: 'visao', providerID: 'pago', name: 'Visão Paga', capabilities: {input: ['text', 'image']}, cost: [{input: 1, output: 2}], variants: [{id: 'high'}]},
]};
const CATALOGO_LOCAL = JSON.parse(fs.readFileSync(new URL('../casca-real/src/locales/pt-BR.json', import.meta.url), 'utf8'));
const NOTA_MCP_INDISPONIVEL = CATALOGO_LOCAL['opencode.mcp.unavailableTutor'];
const ABERTURA_PROMPT_TUTOR = 'Você é o tutor da Summa:';

/** @type {Array<[string, any]>} */
const eventos = [];
/** @type {Array<{metodo: string, rota: string, corpo: any}>} */
const chamadasTutor = [];
/** @type {Array<{pasta: string}>} */
const registrosMcp = [];
/** @type {Array<{id: string, location: any}>} */
const sessoesCriadas = [];
/** @type {Map<string, {config: any, status: string}>} */
const mcpPorPasta = new Map();
/** @type {Map<string, string>} */
const statusForcadoPorPasta = new Map();
/** @type {Map<string, string>} */
const estudo = new Map();
/** @type {Map<string, (carga: any) => void>} */
const ouvintesTauri = new Map();
let contadorServe = 0;
let limpezasChamadas = 0;
let pastasTintaCriadas = 0;
/** @type {Array<{id: string, status: number, corpoJson: any}>} */
const respostasAmbitus = [];
/** @type {Set<string>} pastas cujo MCP nunca conecta (GET /api/mcp responde failed sempre). */
const mcpSempreFalhoPorPasta = new Set();
/** @type {Set<string>} ids de sessões criadas na pasta da tinta. */
const sessoesDaTinta = new Set();
/** @type {Array<{sessao: string, chave: string, valor: string}>} */
const instrucoesPublicadas = [];
/** @type {string[]} */
const logs = [];
let falharInstrucoes = false;
let falharPostSessaoDaTinta = false;
let postSessaoDaTintaIdInvalido = false;
let falharPostSessaoPrincipal = false;

/** @param {string} rota */
function partesDaRota(rota) {
  const [caminho, consulta = ''] = String(rota || '').split('?');
  const query = new URLSearchParams(consulta);
  return {caminho, query, pasta: query.get('location[directory]') || ''};
}

/** @param {string} metodo @param {string} rota @param {string | null} corpoTexto */
function tutorHttpFake(metodo, rota, corpoTexto) {
  /** @type {any} */
  let corpo = null;
  try { corpo = corpoTexto ? JSON.parse(corpoTexto) : null; } catch { corpo = null; }
  const {caminho, pasta} = partesDaRota(rota);
  chamadasTutor.push({metodo, rota, corpo});
  eventos.push([`http:${metodo} ${caminho}`, rota]);
  if (metodo === 'GET' && caminho === '/api/mcp') {
    const achado = mcpPorPasta.get(pasta);
    const status = mcpSempreFalhoPorPasta.has(pasta) ? 'failed' : (statusForcadoPorPasta.get(pasta) || achado?.status || '');
    return {status: 200, payload: {data: achado ? [{name: 'mesa', status: {status}}] : []}};
  }
  const instrucao = /^\/api\/experimental\/session\/([^/]+)\/instructions\/entries\/([^/]+)$/.exec(caminho);
  if (metodo === 'PUT' && instrucao) {
    if (falharInstrucoes) return {status: 404, payload: null};
    instrucoesPublicadas.push({
      sessao: decodeURIComponent(instrucao[1]), chave: decodeURIComponent(instrucao[2]),
      valor: String(corpo?.value?.text ?? corpo?.value ?? ''),
    });
    return {status: 204, payload: null};
  }
  if (metodo === 'POST' && caminho === '/api/session') {
    const location = corpo?.location || null;
    if (falharPostSessaoPrincipal && location?.directory !== PASTA_TINTA) {
      eventos.push(['http:POST session falhou', location?.directory || '']);
      return {status: 500, payload: {_tag: 'Refused'}};
    }
    if (location?.directory === PASTA_TINTA && falharPostSessaoDaTinta) {
      eventos.push(['http:POST session falhou', location.directory]);
      return {status: 500, payload: {_tag: 'Refused'}};
    }
    if (location?.directory === PASTA_TINTA && postSessaoDaTintaIdInvalido) {
      eventos.push(['http:POST session id inválido', location.directory]);
      return {status: 200, payload: {data: {id: 'sem-prefixo-ses'}}};
    }
    const id = typeof corpo?.id === 'string' && corpo.id ? corpo.id : `ses_servidor_${++contadorServe}`;
    if (location?.directory === PASTA_TINTA) sessoesDaTinta.add(id);
    sessoesCriadas.push({id, location});
    eventos.push(['http:POST session', location?.directory || '']);
    return {status: 200, payload: {data: {id}}};
  }
  const sessao = /^\/api\/session\/([^/]+)(\/.*)?$/.exec(caminho);
  if (sessao) {
    const id = decodeURIComponent(sessao[1]);
    const cauda = sessao[2] || '';
    if (metodo === 'GET' && cauda === '') return {status: 200, payload: {data: {id}}};
    if (metodo === 'GET' && cauda === '/message') {
      if (sessoesDaTinta.has(id)) {
        return {status: 200, payload: {data: [
          {id: 'msg_a1', type: 'assistant', role: 'assistant', content: [{type: 'text', text: 'texto manuscrito sintético'}]},
        ]}};
      }
      return {status: 200, payload: {data: []}};
    }
    if (metodo === 'POST' && cauda === '/prompt') {
      return {status: 200, payload: {data: {type: 'user', id: String(corpo?.id || 'msg_u1'), sessionID: id}}};
    }
    if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
    if (metodo === 'DELETE' && cauda === '') return {status: 204, payload: null};
    return {status: 404, payload: null};
  }
  if (metodo === 'GET' && caminho === '/api/model') return {status: 200, payload: CATALOGO_VISAO};
  if (metodo === 'GET' && caminho === '/api/model/default') return {status: 200, payload: {data: {id: 'visao', providerID: 'pago'}}};
  if (metodo === 'GET' && caminho === '/api/integration') return {status: 200, payload: {data: []}};
  if (metodo === 'GET' && caminho === '/api/command') return {status: 200, payload: {data: []}};
  if (caminho.startsWith('/api/experimental/session/')) return {status: 204, payload: null};
  return {status: 404, payload: null};
}

/** @param {string} comando @param {any} args */
async function invokeFake(comando, args = {}) {
  if (comando === 'casca_config') {
    return {dir: dirBase, estadoJson: JSON.stringify({
      theme: 'light', courseId: 'curso-b1', activeCourseId: 'curso-b1',
      inkReading: true, modelDefault: {provider: 'pago', id: 'visao', effort: 'high'},
    }), pdf: null, medir: false,
      tutorFake: false, tutorReal: true, tutorBinario: '/fake/opencode', capturarDisponivel: true};
  }
  if (comando === 'casca_config_ler') {
    return {existe: true, vault_existe: false, config: {
      vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
      courses: [{id: 'curso-b1', name: 'Cálculo', path: path.join(dirBase, 'curso-b1')}],
      hiddenCourses: [], desk: {panels: {}},
    }};
  }
  if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
  if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
  if (comando === 'casca_tutor_sse_abrir') return undefined;
  if (comando === 'casca_tutor_pasta_conversa') {
    const id = String(args?.id ?? '');
    const valido = id.length > 0 && id.length <= 100 && !id.includes('..') && id !== 'notebook-ink'
      && /^[A-Za-z0-9._-]+$/.test(id);
    if (!valido) throw Error(`casca_tutor_pasta_conversa: recebido id ${JSON.stringify(id)}; esperado segmento seguro.`);
    const pasta = path.join(RAIZ_WORKSPACES, id);
    fs.mkdirSync(pasta, {recursive: true});
    return pasta;
  }
  if (comando === 'casca_tutor_pasta_tinta') {
    pastasTintaCriadas += 1;
    fs.mkdirSync(PASTA_TINTA, {recursive: true});
    eventos.push(['invoke:casca_tutor_pasta_tinta', PASTA_TINTA]);
    return PASTA_TINTA;
  }
  if (comando === 'casca_mesa_mcp_registrar') {
    const pasta = typeof args?.pasta === 'string' && args.pasta ? args.pasta : '';
    const replace = args?.replace === true;
    registrosMcp.push({pasta, replace, campos: Object.keys(args || {}).sort()});
    eventos.push(['invoke:casca_mesa_mcp_registrar', pasta]);
    /* O invoke fake representa host+serve: o PUT host-owned conectou, sem
       expor command/environment nem passar pelo tutorHttp do renderer. */
    mcpPorPasta.set(pasta, {config: {hostOwned: true}, status: 'connected'});
    return {status: 200, connected: true};
  }
  if (comando === 'casca_cadernos_limpar') {
    limpezasChamadas += 1;
    eventos.push(['invoke:casca_cadernos_limpar', {}]);
    return {ran: true, removed: ['notebook-ink'], kept: []};
  }
  if (comando === 'casca_tutor_http') return tutorHttpFake(String(args.metodo || ''), String(args.rota || ''), args.corpo ?? null);
  if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
  if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return undefined; }
  if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa: estudo});
  if (comando === 'casca_conversa_ler') {
    const arquivo = path.join(CONVERSAS, String(args.nome || ''));
    return fs.existsSync(arquivo) ? fs.readFileSync(arquivo, 'utf8') : null;
  }
  if (comando === 'casca_conversa_gravar') {
    fs.mkdirSync(CONVERSAS, {recursive: true});
    const arquivo = path.join(CONVERSAS, String(args.nome || ''));
    fs.writeFileSync(arquivo, String(args.texto));
    return arquivo;
  }
  if (comando === 'casca_legado_listar') return [];
  if (comando === 'casca_ambitus_identidade') return {token: 'tok-tinta', port: 43210};
  if (comando === 'casca_ambitus_pronto') return undefined;
  if (comando === 'casca_ambitus_responder') {
    respostasAmbitus.push({id: String(args.id || ''), status: Number(args.status || 0), corpoJson: args.corpoJson ?? null});
    return undefined;
  }
  if (comando === 'casca_gravar_estado') return undefined;
  if (comando === 'registrar_log') { logs.push(String(args?.mensagem || '')); return undefined; }
  return undefined;
}

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI__ = {event: {
  listen: async (/** @type {string} */ canal, /** @type {(evento: any) => void} */ tratar) => {
    ouvintesTauri.set(canal, tratar);
    return () => { ouvintesTauri.delete(canal); };
  },
}};
const __estadoLoja = criarEstadoLojaFiel();
globalThis.__TAURI_INTERNALS__ = {invoke: __estadoLoja.embrulhar(invokeFake)};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;
await desk.init();
/** @type {any[]} eventos que o shim entrega ao renderer pelo `desk.onEvent` */
const eventosRenderer = [];
desk.onEvent((/** @type {any} */ evento) => eventosRenderer.push(evento));

test.after(() => fs.rmSync(dirBase, {recursive: true, force: true}));

/** @returns {Array<{metodo: string, rota: string, corpo: any}>} */
const postsDeSessao = () => chamadasTutor.filter((c) => c.metodo === 'POST' && partesDaRota(c.rota).caminho === '/api/session');
/** @returns {{counter: number, current: string, sessions: Array<Record<string, any>>}} */
const lerDescritor = (/** @type {string} */ id) => JSON.parse(fs.readFileSync(path.join(CONVERSAS, `opencode-${id}.json`), 'utf8'));
const lojaTutor = () => lojaTutorDaFila(__estadoLoja, lerDescritor);
/** @param {Record<string, any>} registro @returns {string} */
const pastaDoRegistro = (registro) => path.join(RAIZ_WORKSPACES, String(registro.id));
/** @param {string} pasta @returns {Array<{pasta: string, replace: boolean, campos: string[]}>} */
const registrosMcpDaPasta = (pasta) => registrosMcp.filter((registro) => registro.pasta === pasta);
/** @param {string} pasta @returns {Array<{metodo: string, rota: string, corpo: any}>} */
const getsMcpDaPasta = (pasta) => chamadasTutor.filter((c) => c.metodo === 'GET'
  && partesDaRota(c.rota).caminho === '/api/mcp' && partesDaRota(c.rota).pasta === pasta);
/** @param {string} evento @param {unknown} valor */
const indiceEvento = (evento, valor) => eventos.findIndex(([nome, dado]) => nome === evento && dado === valor);
const dormir = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));
const emitirSseTutorSettled = () => ouvintesTauri.get('casca-tutor-sse')?.({payload: {type: 'session.execution.succeeded', data: {}}});
/** @param {{campos: string[]}} registro @param {string[]} [campos] */
function conferirArgsMcpPin(registro, campos = ['pasta', 'replace']) {
  assert.deepEqual(registro.campos, campos,
    'o renderer entrega somente pasta/replace; command/environment ficam no host');
}

test('boot chama a limpeza única de sobras de cadernos', async () => {
  await dormir(0);
  assert.ok(limpezasChamadas >= 1, 'o boot chama casca_cadernos_limpar uma vez');
});

test('nova conversa registra o MCP mesa com a pasta da conversa antes do POST /api/session', async () => {
  const carga = await desk.connect('identidade-mcp');
  const loja = lojaTutor();
  assert.equal(loja.sessions.length, 1);
  const registro = loja.sessions[0];
  assert.match(registro.id, UUID_RE);
  assert.match(registro.nativeSessionId, /^ses_/, 'o ses_ do servidor fica à parte em nativeSessionId');
  const pasta = pastaDoRegistro(registro);
  assert.equal(carga.session, registro.path);
  assert.ok(registrosMcp.some((r) => r.pasta === pasta), `casca_mesa_mcp_registrar recebeu a pasta da conversa ${pasta}`);
  const registros = registrosMcpDaPasta(pasta);
  assert.equal(registros.length, 1, 'registro host do MCP mesa na pasta da conversa');
  conferirArgsMcpPin(registros[0]);
  assert.equal(registros[0].replace, false, 'primeiro registro não substitui');
  assert.equal(chamadasTutor.some((c) => ['PUT', 'DELETE'].includes(c.metodo)
    && partesDaRota(c.rota).caminho.startsWith('/api/experimental/mcp')), false,
    'nenhum PUT/DELETE MCP passa pelo transporte genérico do renderer');
  assert.ok(getsMcpDaPasta(pasta).length >= 1, 'consulta GET /api/mcp?location[directory] = pasta da conversa');
  const post = postsDeSessao().find((c) => c.corpo?.location?.directory === pasta);
  assert.ok(post, 'POST /api/session com a pasta da conversa');
  assert.ok(indiceEvento('invoke:casca_mesa_mcp_registrar', pasta) >= 0 && indiceEvento('http:POST session', pasta) > indiceEvento('invoke:casca_mesa_mcp_registrar', pasta),
    'o MCP é registrado antes do POST /api/session, como o openSession fiel');
  assert.equal(mcpPorPasta.has(pasta), true, 'o fake guardou o MCP na chave da pasta da conversa');
});

test('duas conversas, duas pastas: cada conversa registra e consulta o MCP na própria pasta', async () => {
  const nova = await desk.newSession();
  const loja = lojaTutor();
  assert.equal(loja.sessions.length, 2);
  const primeira = loja.sessions[0];
  const segunda = loja.sessions[1];
  assert.equal(nova.session, segunda.path);
  const pasta1 = pastaDoRegistro(primeira);
  const pasta2 = pastaDoRegistro(segunda);
  assert.notEqual(pasta1, pasta2);
  assert.ok(registrosMcpDaPasta(pasta2).length >= 1, 'segunda conversa registrou o MCP na pasta2');
  registrosMcpDaPasta(pasta2).forEach((um) => conferirArgsMcpPin(um));
  assert.ok(mcpPorPasta.has(pasta1) && mcpPorPasta.has(pasta2), 'dois MCPs, um por pasta');

  /* Retomada da primeira: registra de novo na pasta1 e não toca na pasta2. */
  const putsPasta2Antes = registrosMcpDaPasta(pasta2).length;
  const putsPasta1Antes = registrosMcpDaPasta(pasta1).length;
  await desk.openSession(primeira.path);
  assert.ok(registrosMcpDaPasta(pasta1).length > putsPasta1Antes, 'retomada registra o MCP na pasta da conversa retomada');
  assert.equal(registrosMcpDaPasta(pasta2).length, putsPasta2Antes, 'retomada não registra MCP na outra conversa');
  assert.equal(postsDeSessao().at(-1)?.corpo?.location?.directory, pasta1);

  /* Envio na conversa corrente: consulta o MCP da pasta1 antes do prompt. */
  const antesPrompt = chamadasTutor.length;
  await desk.prompt({text: 'pergunta na primeira'});
  emitirSseTutorSettled();
  const consulta = chamadasTutor.slice(antesPrompt).find((c) => c.metodo === 'GET' && partesDaRota(c.rota).caminho === '/api/mcp');
  assert.equal(partesDaRota(consulta?.rota || '').pasta, pasta1, 'o envio consulta o MCP da pasta da conversa corrente');
  assert.ok(chamadasTutor.slice(antesPrompt).some((c) => c.metodo === 'POST' && partesDaRota(c.rota).caminho.endsWith('/prompt')));

  /* Troca para a segunda: o envio consulta o MCP da pasta2. */
  await desk.openSession(segunda.path);
  const antesSegundo = chamadasTutor.length;
  await desk.prompt({text: 'pergunta na segunda'});
  emitirSseTutorSettled();
  const consulta2 = chamadasTutor.slice(antesSegundo).find((c) => c.metodo === 'GET' && partesDaRota(c.rota).caminho === '/api/mcp');
  assert.equal(partesDaRota(consulta2?.rota || '').pasta, pasta2, 'cada conversa consulta o MCP na própria pasta');

  /* MCP caído na pasta2: o envio religa com DELETE + PUT na pasta2. */
  statusForcadoPorPasta.set(pasta2, 'failed');
  const antesReliga = chamadasTutor.length;
  const registrosAntes = registrosMcp.length;
  await desk.prompt({text: 'pergunta com mcp caído'});
  emitirSseTutorSettled();
  const doReliga = chamadasTutor.slice(antesReliga);
  const religados = registrosMcp.slice(registrosAntes).filter((registro) => registro.pasta === pasta2);
  assert.ok(religados.some((registro) => registro.replace === true),
    'MCP failed: comando host religa com replace=true na pasta2');
  religados.forEach((um) => conferirArgsMcpPin(um));
  assert.equal(doReliga.some((c) => ['PUT', 'DELETE'].includes(c.metodo)
    && partesDaRota(c.rota).caminho.startsWith('/api/experimental/mcp')), false,
    'a religação não vaza PUT/DELETE MCP ao transporte genérico');
});

test('chat lateral registra e consulta o MCP na pasta própria do lateral', async () => {
  await desk.openSession(lojaTutor().sessions[0].path);
  const lateral = await desk.sidechatOpen({fresh: true});
  const id = String(lateral.id);
  assert.deepEqual(await desk.sidechatWarm({id}), {warmed: true});
  const descritorLateral = lerLateralDoMapa(estudo, id);
  const nativoLateral = JSON.parse(fs.readFileSync(String(descritorLateral?.claude), 'utf8'));
  const pasta = path.join(RAIZ_WORKSPACES, String(nativoLateral.id));
  assert.ok(registrosMcpDaPasta(pasta).length >= 1, `lateral registrou o MCP na própria pasta ${pasta}`);
  registrosMcpDaPasta(pasta).forEach((um) => conferirArgsMcpPin(um, ['lateral', 'pasta', 'replace']));
  assert.equal(mcpPorPasta.has(pasta), true);
  const post = postsDeSessao().find((c) => partesDaRota(c.rota).pasta === '' && c.corpo?.location?.directory === pasta);
  assert.ok(post, 'POST /api/session do lateral com a mesma pasta do MCP');
  const antes = chamadasTutor.length;
  const envio = await desk.sidechatPrompt({id, text: 'oi lateral'});
  assert.equal(envio?.sent, true);
  const consulta = chamadasTutor.slice(antes).find((c) => c.metodo === 'GET' && partesDaRota(c.rota).caminho === '/api/mcp');
  assert.equal(partesDaRota(consulta?.rota || '').pasta, pasta, 'o envio do lateral consulta o MCP da pasta do lateral');
});

/** @param {string} id @returns {Promise<{id: string, status: number, corpoJson: any}>} */
async function pedirTinta(id) {
  const pedido = {
    id, metodo: 'POST', caminho: '/ler-tinta',
    host: '127.0.0.1:43210', token: 'tok-tinta', contentType: 'image/png',
    corpoBase64: PNG_1X1_RGB_B64_VALIDO,
  };
  ouvintesTauri.get('casca-ambitus-request')?.({payload: pedido});
  const fim = Date.now() + 10000;
  while (!respostasAmbitus.some((r) => r.id === id) && Date.now() < fim) await dormir(20);
  return respostasAmbitus.find((r) => r.id === id) || {id, status: 0, corpoJson: null};
}

/** @param {string} sessao @param {string} [chave] @returns {string} */
const instrucaoDaSessao = (sessao, chave = 'mesa') => instrucoesPublicadas
  .filter((i) => i.sessao === sessao && i.chave === chave).at(-1)?.valor || '';

test('tinta/Ambitus usa a pasta compartilhada e o id ses_ devolvido pelo POST /api/session', async () => {
  assert.equal(ouvintesTauri.has('casca-ambitus-request'), true, 'transporte Ambitus escutou o canal do ouvinte');
  const status = await desk.ambitusInkStatus();
  assert.deepEqual(status, {enabled: true, reason: null}, 'tinta ligada com modelo pago com visão no catálogo fake');
  const antes = chamadasTutor.length;
  const resposta = await pedirTinta('ambitus-1');
  assert.equal(resposta?.status, 200, `resposta do /ler-tinta: ${JSON.stringify(resposta)}`);
  assert.equal(resposta?.corpoJson?.text, 'texto manuscrito sintético');
  assert.ok(pastasTintaCriadas >= 1, 'casca_tutor_pasta_tinta chamado para criar a pasta compartilhada');
  assert.ok(fs.existsSync(PASTA_TINTA) && fs.statSync(PASTA_TINTA).isDirectory());
  const chamadasDaTinta = chamadasTutor.slice(antes);
  const post = chamadasDaTinta.find((c) => c.metodo === 'POST' && partesDaRota(c.rota).caminho === '/api/session'
    && c.corpo?.location?.directory === PASTA_TINTA);
  assert.ok(post, 'POST /api/session da tinta');
  assert.equal('id' in (post?.corpo || {}), false, 'a tinta não cunha id no POST: o servidor devolve o ses_ como na fiel');
  assert.equal(post?.corpo?.location?.directory, PASTA_TINTA, 'a tinta manda location.directory = runtime/opencode-workspaces/notebook-ink');
  assert.notEqual(post?.corpo?.location?.directory, dirBase, 'não usa a pasta da casca');
  const criada = sessoesCriadas.findLast((s) => s.location?.directory === PASTA_TINTA);
  assert.match(String(criada?.id), /^ses_/, 'o fake devolveu o id ses_ no POST');
  const sessaoPost = `/api/session/${encodeURIComponent(criada?.id || '')}`;
  assert.ok(chamadasDaTinta.some((c) => c.metodo === 'POST' && partesDaRota(c.rota).caminho === `${sessaoPost}/prompt`),
    `o envio usa o id devolvido pelo servidor (${criada?.id})`);
  assert.ok(chamadasDaTinta.some((c) => c.metodo === 'GET' && partesDaRota(c.rota).caminho === `${sessaoPost}/message`),
    `a sondagem lê as mensagens pelo id devolvido pelo servidor (${criada?.id})`);
  const del = chamadasDaTinta.find((c) => c.metodo === 'DELETE' && partesDaRota(c.rota).caminho === sessaoPost);
  assert.ok(del, `o DELETE usa o id devolvido pelo servidor (${criada?.id})`);
  assert.equal(partesDaRota(del?.rota || '').pasta, PASTA_TINTA, 'o DELETE da sessão descartável leva a pasta da tinta');
  assert.equal(chamadasDaTinta.some((c) => c.metodo === 'DELETE' && partesDaRota(c.rota).caminho.startsWith('/api/session/notebook-ink-')), false,
    'nenhum DELETE com id inventado');
  assert.equal(registrosMcp.some((r) => r.pasta === PASTA_TINTA), false, 'a tinta não registra o MCP mesa (mcpConfig null fiel)');
});

test('tinta: se o POST /api/session falhar, não envia prompt nem DELETE, loga a linha fiel e /ler-tinta responde 500 como a fiel', async () => {
  const antes = chamadasTutor.length;
  const logsAntes = logs.length;
  falharPostSessaoDaTinta = true;
  try {
    const resposta = await pedirTinta('ambitus-falha-post');
    assert.equal(resposta.status, 500, `resposta do /ler-tinta com POST recusado: ${JSON.stringify(resposta)}`);
    assert.equal(resposta.corpoJson?.error, 'A leitura falhou.');
    assert.ok(chamadasTutor.slice(antes).some((c) => c.metodo === 'POST' && partesDaRota(c.rota).caminho === '/api/session'), 'tentou criar a sessão');
    assert.equal(chamadasTutor.slice(antes).some((c) => c.metodo === 'POST' && partesDaRota(c.rota).caminho.endsWith('/prompt')), false,
      'POST falhou: nenhum prompt é enviado (fiel: admitSession lança antes do envio)');
    assert.equal(chamadasTutor.slice(antes).some((c) => c.metodo === 'DELETE' && partesDaRota(c.rota).caminho.startsWith('/api/session/')), false,
      'POST falhou: sem sessionId não há DELETE (fiel: sessionId vazio)');
    assert.ok(logs.slice(logsAntes).some((linha) => linha.includes('desk.opencode') && linha.includes('sessão não criada: HTTP 500, id recebido')),
      `log fiel da sessão não criada: ${JSON.stringify(logs.slice(logsAntes))}`);
  } finally {
    falharPostSessaoDaTinta = false;
  }
});

test('tinta: POST /api/session 2xx sem ses_ válido (otherSession fiel) loga a linha fiel e responde 500 sem prompt nem DELETE', async () => {
  const antes = chamadasTutor.length;
  const logsAntes = logs.length;
  postSessaoDaTintaIdInvalido = true;
  try {
    const resposta = await pedirTinta('ambitus-post-id-invalido');
    assert.equal(resposta.status, 500, `resposta do /ler-tinta com id inválido: ${JSON.stringify(resposta)}`);
    assert.equal(resposta.corpoJson?.error, 'A leitura falhou.');
    const chamadas = chamadasTutor.slice(antes);
    assert.ok(chamadas.some((c) => c.metodo === 'POST' && partesDaRota(c.rota).caminho === '/api/session'), 'tentou criar a sessão');
    assert.equal(chamadas.some((c) => c.metodo === 'POST' && partesDaRota(c.rota).caminho.endsWith('/prompt')), false,
      'id inválido: nenhum prompt é enviado (fiel: admitSession lança otherSession antes do envio)');
    assert.equal(chamadas.some((c) => c.metodo === 'DELETE' && partesDaRota(c.rota).caminho.startsWith('/api/session/')), false,
      'id inválido: sem sessionId adotado não há DELETE');
    assert.ok(logs.slice(logsAntes).some((linha) => linha.includes('desk.opencode') && linha.includes('sessão não criada: HTTP 200, id recebido') && linha.includes('sem-prefixo-ses')),
      `log fiel da sessão não criada: ${JSON.stringify(logs.slice(logsAntes))}`);
  } finally {
    postSessaoDaTintaIdInvalido = false;
  }
});

test('tinta: a resposta do POST /api/session descartável vira as chaves codificadas do admitSession fiel', async () => {
  const {sessaoDescartavelDaTinta} = await import('../casca-real/tutor-mcp-shim.mjs');
  assert.equal(typeof sessaoDescartavelDaTinta, 'function', 'o shim valida a criação da sessão descartável como o admitSession fiel');
  /** @param {() => unknown} acao @returns {{chave: string, notSent: boolean}} */
  const erroDe = (acao) => {
    let capturado = null;
    try { acao(); } catch (erro) { capturado = erro; }
    assert.ok(capturado instanceof Error, 'deveria lançar o erro codificado');
    const erro = /** @type {any} */ (capturado);
    return {chave: parseMessage(String(erro.message || ''))?.key || '', notSent: erro.notSent === true};
  };
  assert.equal(sessaoDescartavelDaTinta({status: 200, payload: {data: {id: 'ses_servidor_1'}}}), 'ses_servidor_1');
  assert.equal(sessaoDescartavelDaTinta({status: 201, payload: {id: 'ses_abc'}}), 'ses_abc', 'item cru do envelope, como wireItem fiel');
  assert.deepEqual(erroDe(() => sessaoDescartavelDaTinta({status: 500, payload: {_tag: 'Refused'}})),
    {chave: 'err.opencode.sessionRefused', notSent: true});
  assert.deepEqual(erroDe(() => sessaoDescartavelDaTinta({status: 500, payload: {data: {id: 'ses_servidor_1'}}})),
    {chave: 'err.opencode.sessionRefused', notSent: true}, 'HTTP fora de 2xx é sessionRefused mesmo com id no corpo (created.ok fiel)');
  assert.deepEqual(erroDe(() => sessaoDescartavelDaTinta({status: 200, payload: {data: {}}})),
    {chave: 'err.opencode.otherSession', notSent: true}, 'HTTP 2xx sem id é otherSession');
  assert.deepEqual(erroDe(() => sessaoDescartavelDaTinta({status: 200, payload: {data: {id: 'sem-prefixo-ses'}}})),
    {chave: 'err.opencode.otherSession', notSent: true}, 'HTTP 2xx com id fora de /^ses[A-Za-z0-9_-]{1,80}$/ é otherSession');
});

test('MCP failed no envio: o prompt do tutor leva a nota fiel do catálogo; conectado fica sem nota', async () => {
  await desk.openSession(lojaTutor().sessions[0].path);
  const nova = await desk.newSession();
  const registro = lojaTutor().sessions.find((s) => s.path === nova.session);
  const pasta = pastaDoRegistro(registro);
  mcpSempreFalhoPorPasta.add(pasta);
  await desk.prompt({text: 'pergunta com MCP indisponível'});
  emitirSseTutorSettled();
  const comFalha = instrucaoDaSessao(String(registro.nativeSessionId));
  assert.ok(comFalha.startsWith(ABERTURA_PROMPT_TUTOR), 'o canal de instruções recebeu o prompt base do tutor');
  assert.ok(comFalha.endsWith(`\n\n${NOTA_MCP_INDISPONIVEL}`), 'MCP failed: o prompt enviado termina com a nota fiel');
  assert.equal(comFalha.includes(NOTA_MCP_INDISPONIVEL), true, 'a nota é a de opencode.mcp.unavailableTutor do catálogo fiel');

  /* O MCP volta a conectar antes do próximo envio: o prompt é republicado sem a nota (ensureMesaMcp fiel). */
  mcpSempreFalhoPorPasta.delete(pasta);
  const antesRecuperado = instrucoesPublicadas.length;
  await desk.prompt({text: 'pergunta com MCP de volta'});
  emitirSseTutorSettled();
  const republicadas = instrucoesPublicadas.slice(antesRecuperado).filter((i) => i.sessao === String(registro.nativeSessionId));
  assert.ok(republicadas.length >= 1, 'ao voltar a conectar, o prompt é republicado');
  const semFalha = instrucaoDaSessao(String(registro.nativeSessionId));
  assert.equal(semFalha.startsWith(ABERTURA_PROMPT_TUTOR), true);
  assert.equal(semFalha.includes(NOTA_MCP_INDISPONIVEL), false, 'MCP connected: o prompt enviado fica sem a nota');
});

test('MCP failed sem canal de instruções: o prefixo do prompt enviado leva a nota fiel; conectado sem nota', async () => {
  await desk.openSession(lojaTutor().sessions[0].path);
  falharInstrucoes = true;
  try {
    const nova = await desk.newSession();
    const registro = lojaTutor().sessions.find((s) => s.path === nova.session);
    const pasta = pastaDoRegistro(registro);
    mcpSempreFalhoPorPasta.add(pasta);
    const antesFalha = chamadasTutor.length;
    await desk.prompt({text: 'pergunta sem canal'});
    emitirSseTutorSettled();
    await dormir(250);
    const corpoFalha = chamadasTutor.slice(antesFalha)
      .find((c) => c.metodo === 'POST' && partesDaRota(c.rota).caminho === `/api/session/${encodeURIComponent(String(registro.nativeSessionId))}/prompt`)?.corpo?.text || '';
    assert.ok(String(corpoFalha).includes(ABERTURA_PROMPT_TUTOR), 'o prefixo traz o prompt base do tutor');
    assert.ok(String(corpoFalha).includes(NOTA_MCP_INDISPONIVEL), 'MCP failed sem canal: o prompt enviado contém a nota fiel');
    assert.match(String(corpoFalha), /pergunta sem canal\n\n\[Contexto da Mesa\]\n- matéria: Cálculo$/);

    const novaOk = await desk.newSession();
    const registroOk = lojaTutor().sessions.find((s) => s.path === novaOk.session);
    const antesOk = chamadasTutor.length;
    await desk.prompt({text: 'pergunta conectada sem canal'});
    emitirSseTutorSettled();
    await dormir(250);
    const corpoOk = chamadasTutor.slice(antesOk)
      .find((c) => c.metodo === 'POST' && partesDaRota(c.rota).caminho === `/api/session/${encodeURIComponent(String(registroOk.nativeSessionId))}/prompt`)?.corpo?.text || '';
    assert.ok(String(corpoOk).includes(ABERTURA_PROMPT_TUTOR), 'conectado também leva o prompt base no prefixo');
    assert.equal(String(corpoOk).includes(NOTA_MCP_INDISPONIVEL), false, 'MCP connected sem canal: o prompt enviado fica sem a nota');
  } finally {
    falharInstrucoes = false;
  }
});

test('POST /api/session recusado na conversa principal loga a linha fiel e rejeita com sessionRefused', async () => {
  await desk.openSession(`tutor/${lojaTutor().sessions[0].id}`);
  const antes = lojaTutor().sessions.length;
  const logsAntes = logs.length;
  falharPostSessaoPrincipal = true;
  try {
    await assert.rejects(desk.newSession(), (/** @type {any} */ erro) => {
      assert.equal(parseMessage(String(erro?.message || ''))?.key, 'err.opencode.sessionRefused');
      assert.equal(erro?.notSent, true);
      return true;
    });
  } finally {
    falharPostSessaoPrincipal = false;
  }
  assert.equal(lojaTutor().sessions.length, antes, 'conversa recusada não entra na loja');
  assert.ok(logs.slice(logsAntes).some((linha) => linha.includes('desk.opencode') && linha.includes('sessão não criada: HTTP 500, id recebido')),
    `log fiel da sessão não criada: ${JSON.stringify(logs.slice(logsAntes))}`);
});

test('admitirSessaoDaResposta: retomada exige o mesmo id e loga a linha fiel quando não cria', async () => {
  const {admitirSessaoDaResposta} = await import('../casca-real/tutor-mcp-shim.mjs');
  /** @type {Array<[string, unknown]>} */
  const registrados = [];
  const registrarChamada = (/** @type {string} */ nome, /** @type {unknown} */ detalhe) => registrados.push([nome, detalhe]);
  /** @param {() => unknown} acao @returns {{chave: string, notSent: boolean}} */
  const erroDe = (acao) => {
    let capturado = null;
    try { acao(); } catch (erro) { capturado = erro; }
    assert.ok(capturado instanceof Error, 'deveria lançar o erro codificado');
    const erro = /** @type {any} */ (capturado);
    return {chave: parseMessage(String(erro.message || ''))?.key || '', notSent: erro.notSent === true};
  };
  assert.equal(admitirSessaoDaResposta({status: 200, payload: {data: {id: 'ses_existente'}}}, {sessaoAtual: 'ses_existente', registrarChamada}), 'ses_existente');
  assert.equal(registrados.length, 0, 'retomada admitida não loga');
  assert.deepEqual(erroDe(() => admitirSessaoDaResposta({status: 200, payload: {data: {id: 'ses_outro'}}}, {sessaoAtual: 'ses_existente', registrarChamada})),
    {chave: 'err.opencode.otherSession', notSent: true});
  assert.deepEqual(registrados.at(-1), ['opencode', 'sessão não criada: HTTP 200, id recebido "ses_outro"']);
  assert.deepEqual(erroDe(() => admitirSessaoDaResposta({status: 500, payload: {}}, {sessaoAtual: 'ses_existente', registrarChamada})),
    {chave: 'err.opencode.sessionRefused', notSent: true});
  assert.deepEqual(registrados.at(-1), ['opencode', 'sessão não criada: HTTP 500, id recebido ""']);
});

test('mensagemFalhaMcp fiel: chaves e textos exatos pt-BR/en do catálogo', async () => {
  const {mensagemFalhaMcp} = await import('../casca-real/tutor-mcp-shim.mjs');
  const pt = JSON.parse(fs.readFileSync(new URL('../casca-real/src/locales/pt-BR.json', import.meta.url), 'utf8'));
  const en = JSON.parse(fs.readFileSync(new URL('../casca-real/src/locales/en.json', import.meta.url), 'utf8'));
  const catalogs = {'pt-BR': pt, en};
  const i18nPt = createI18n({catalogs, language: 'pt-BR'});
  const i18nEn = createI18n({catalogs, language: 'en'});
  const casos = [
    ['503', 'opencode.mcp.failed.http', null,
      'As ferramentas da Summa não entraram nesta sessão (PDF, GeoGebra, atividades): o servidor recusou o registro (HTTP 503). Abra a sessão de novo para tentar.',
      'The Summa tools did not load in this session (PDF, GeoGebra, activities): the server refused the setup (HTTP 503). Open the session again to retry.'],
    ['timeout', 'opencode.mcp.failed', 'opencode.mcp.reason.timeout',
      'As ferramentas da Summa não entraram nesta sessão (PDF, GeoGebra, atividades): o servidor não respondeu a tempo. Abra a sessão de novo para tentar.',
      'The Summa tools did not load in this session (PDF, GeoGebra, activities): the server did not answer in time. Open the session again to retry.'],
    ['failed', 'opencode.mcp.failed', 'opencode.mcp.reason.refused',
      'As ferramentas da Summa não entraram nesta sessão (PDF, GeoGebra, atividades): o servidor recusou. Abra a sessão de novo para tentar.',
      'The Summa tools did not load in this session (PDF, GeoGebra, activities): the server refused. Open the session again to retry.'],
    ['error', 'opencode.mcp.failed', 'opencode.mcp.reason.refused',
      'As ferramentas da Summa não entraram nesta sessão (PDF, GeoGebra, atividades): o servidor recusou. Abra a sessão de novo para tentar.',
      'The Summa tools did not load in this session (PDF, GeoGebra, activities): the server refused. Open the session again to retry.'],
    ['sem resposta', 'opencode.mcp.failed', 'opencode.mcp.reason.noAnswer',
      'As ferramentas da Summa não entraram nesta sessão (PDF, GeoGebra, atividades): o servidor não respondeu. Abra a sessão de novo para tentar.',
      'The Summa tools did not load in this session (PDF, GeoGebra, activities): the server did not answer. Open the session again to retry.'],
    ['', 'opencode.mcp.failed', 'opencode.mcp.reason.noAnswer',
      'As ferramentas da Summa não entraram nesta sessão (PDF, GeoGebra, atividades): o servidor não respondeu. Abra a sessão de novo para tentar.',
      'The Summa tools did not load in this session (PDF, GeoGebra, activities): the server did not answer. Open the session again to retry.'],
  ];
  for (const [status, chave, motivo, textoPt, textoEn] of casos) {
    const mensagem = mensagemFalhaMcp(status);
    const parseada = parseMessage(mensagem);
    assert.equal(parseada?.key, chave, `status=${JSON.stringify(status)} usa ${chave}`);
    if (motivo) assert.equal(parseMessage(String(parseada?.args?.reason || ''))?.key, motivo, `status=${JSON.stringify(status)} usa ${motivo}`);
    else assert.equal(parseada?.args?.status, status, 'HTTP vira {status}');
    assert.equal(i18nPt.text(mensagem), textoPt, `texto pt-BR exato para ${JSON.stringify(status)}`);
    assert.equal(i18nEn.text(mensagem), textoEn, `texto en exato para ${JSON.stringify(status)}`);
  }
});

test('OPENCODE_MCP_FAILED: openSession com MCP falho emite desk_warn fiel; envio não repete indisponível e avisa de novo após recuperar e cair', async () => {
  const nova = await desk.newSession();
  const registro = lojaTutor().sessions.find((s) => s.path === nova.session);
  const pasta = pastaDoRegistro(registro);
  const avisos = () => eventosRenderer.filter((e) => e.type === 'desk_warn' && e.code === 'OPENCODE_MCP_FAILED');
  const antes = avisos().length;
  mcpSempreFalhoPorPasta.add(pasta);
  try {
    await desk.openSession(nova.session);
    const aposAbrir = avisos();
    assert.equal(aposAbrir.length, antes + 1, 'registerMcp falho no openSession avisa uma vez');
    const aviso = aposAbrir.at(-1);
    assert.equal(aviso.conversationId, nova.session, 'aviso é da conversa aberta (conversationId do adaptador fiel)');
    const parseada = parseMessage(String(aviso.message || ''));
    assert.equal(parseada?.key, 'opencode.mcp.failed');
    assert.equal(parseMessage(String(parseada?.args?.reason || ''))?.key, 'opencode.mcp.reason.refused');
    await desk.prompt({text: 'com mcp ainda caído'});
    emitirSseTutorSettled();
    assert.equal(avisos().length, antes + 1, 'ensureMesaMcp com MCP já indisponível não repete o aviso');
    mcpSempreFalhoPorPasta.delete(pasta);
    await desk.prompt({text: 'com mcp de volta'});
    emitirSseTutorSettled();
    assert.equal(avisos().length, antes + 1, 'MCP recuperado não avisa');
    mcpSempreFalhoPorPasta.add(pasta);
    await desk.prompt({text: 'mcp caiu de novo'});
    emitirSseTutorSettled();
    assert.equal(avisos().length, antes + 2, 'MCP que cai depois de conectado avisa (wasUnavailable false → notify true)');
    await desk.prompt({text: 'ainda caído'});
    emitirSseTutorSettled();
    assert.equal(avisos().length, antes + 2, 'segunda falha seguida não repete o aviso');
  } finally {
    mcpSempreFalhoPorPasta.delete(pasta);
  }
});

test('mcpUnavailableNote: textos exatos pt-BR/en dos catálogos e composição só quando indisponível', async () => {
  const {notaMcpMesaIndisponivel, comporPromptTutor} = await import('../casca-real/tutor-mcp-shim.mjs');
  const pt = JSON.parse(fs.readFileSync(new URL('../casca-real/src/locales/pt-BR.json', import.meta.url), 'utf8'))['opencode.mcp.unavailableTutor'];
  const en = JSON.parse(fs.readFileSync(new URL('../casca-real/src/locales/en.json', import.meta.url), 'utf8'))['opencode.mcp.unavailableTutor'];
  assert.equal(notaMcpMesaIndisponivel('pt-BR'), pt);
  assert.equal(notaMcpMesaIndisponivel('en'), en);
  assert.equal(notaMcpMesaIndisponivel('fr'), pt);
  assert.equal(comporPromptTutor('  Tutor  ', {mcpIndisponivel: false, idioma: 'en'}), 'Tutor');
  assert.equal(comporPromptTutor('  Tutor  ', {mcpIndisponivel: true, idioma: 'en'}), `Tutor\n\n${en}`);
  assert.equal(comporPromptTutor('', {mcpIndisponivel: true, idioma: 'pt-BR'}), pt);
});
