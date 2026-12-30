// @ts-check
/* Prompt de sistema/base do chat lateral OpenCode como a fiel 1.5.3: a fiel
   usa o MESMO `openCodePrompt` da principal com `sidechat:true`
   (`desk/src/agents/desk-prompts.cjs:182-186`, chamado por
   `tutor-engine-host.cjs:257-260`), publica no canal de instruções da sessão
   depois do MCP e do admit (`opencode-adapter.cjs:171-189,233-239`) e aplica
   `mcpUnavailableNote` no `tutorPrompt` (`:222-229`), com republicação quando
   o MCP muda de disponibilidade (`opencode-mcp-recovery.cjs:25-38`). Aqui o
   shim-boot real roda contra o serve fake em memória por rota. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {lerLateralDoMapa, tratarComandoLateral} from './ajuda-loja-lateral.mjs';
import {instrucoesCompletasTutor, montarInstrucoesTutor} from '../casca-real/instrucoes-tutor.mjs';
import {lerHistoricoVisivelTutor} from '../casca-real/tutor-fake.mjs';

const PROMPT_LATERAL_FIEL = 'Esta conversa à parte lê e busca nos PDFs, relê páginas do caderno com mesa_ler_caderno, lista materiais, calcula e mostra quiz/perguntas com mesa_quiz/mesa_perguntar: não abre quadro nem GeoGebra.';
const ABERTURA_PROMPT = 'Você é o tutor da Summa:';
const MARCA_PROMPT_ABRE = '[[mesa-tutor-prompt]]';
const MARCA_PROMPT_FECHA = '[[/mesa-tutor-prompt]]';
const MOTOR_OPENCODE = 'Quando a resposta depender de uma página de PDF, use mesa_ler_pdf. Para achar um exercício, uma definição, um tema ou uma página, use mesa_buscar_material antes de varrer a aula com mesa_ler_pdf.';
const PERFIL_FIEL = [{name: 'TUTOR.md', text: 'Você é um tutor atento às fontes.'}];
const NOTA_PT = JSON.parse(fs.readFileSync(new URL('../casca-real/src/locales/pt-BR.json', import.meta.url), 'utf8'))['opencode.mcp.unavailableTutor'];
const NOTA_EN = JSON.parse(fs.readFileSync(new URL('../casca-real/src/locales/en.json', import.meta.url), 'utf8'))['opencode.mcp.unavailableTutor'];

test('instruções do lateral: mesmo montador openCodePrompt com sidechat:true (só base + motor + sessão lateral + perfil)', async () => {
  const texto = instrucoesCompletasTutor({
    profile: PERFIL_FIEL, sidechat: true, tutorLanguage: 'en', writingApp: 'Xournal++', web: true, review: false,
  });
  assert.ok(texto.startsWith(`${ABERTURA_PROMPT} o aluno estuda com os PDFs do curso e resolve à mão no Xournal++, ao lado.`),
    'base do desk com o programa do Conferir');
  assert.ok(texto.includes('Responda em inglês, a língua que o aluno escolheu para o tutor, mesmo que ele escreva ou estude em outra.'));
  assert.ok(texto.includes('Gráfico de função, pontos ou retas vai na cerca `plot`'), 'regra da figura da base');
  assert.ok(texto.includes(`${MOTOR_OPENCODE}\n\n${PROMPT_LATERAL_FIEL}`), 'motor + texto lateral exato da fiel');
  assert.ok(texto.endsWith(`\n\nTUTOR.md\n${PERFIL_FIEL[0].text}`), 'perfil depois da sessão, como withProfile');
  assert.equal(texto.includes('Cite um PDF como'), false, 'sem citação/ofertas da sessão principal');
  assert.equal(texto.includes('Além do texto, você pode oferecer:'), false);
  assert.equal(texto.includes('A busca na web está ligada'), false, 'regra da web só na principal (desk-prompts.cjs:184)');

  /** @type {Array<[string, any]>} */
  const chamadas = [];
  const montado = await montarInstrucoesTutor({
    sidechat: true, tutorLanguage: 'follow', writingApp: '', courseId: 'curso-b1',
    invoke: async (comando, args) => { chamadas.push([comando, args]); return PERFIL_FIEL; },
  });
  assert.deepEqual(chamadas[0], ['casca_tutor_perfil', {courseId: 'curso-b1'}]);
  assert.ok(montado.includes(`\n\n${PROMPT_LATERAL_FIEL}\n\nTUTOR.md\n${PERFIL_FIEL[0].text}`));
  assert.equal(montado.includes('Além do texto, você pode oferecer:'), false);
});

const dirBase = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-lateral-prompt-'));
const RAIZ_WORKSPACES = path.join(dirBase, 'runtime', 'opencode-workspaces');
const MODELOS_HTTP = {data: [
  {id: 'visao', providerID: 'pago', name: 'Visão Paga', capabilities: {input: ['text']}, cost: [{input: 1, output: 2}], variants: [{id: 'high'}]},
]};

/** @type {Array<{metodo: string, rota: string, corpo: any}>} */
const chamadasTutor = [];
/** @type {Array<{sessao: string, chave: string, valor: string}>} */
const instrucoesPublicadas = [];
/** @type {Map<string, Map<string, string>>} entradas `instructions/entries` por sessão do serve fake */
const instrucoesPorSessao = new Map();
/** @type {Map<string, string>} */
const estudo = new Map();
/** @type {Map<string, string>} */
const conversas = new Map();
let estadoTexto = null;
/** @type {Map<string, {config: any, status: string}>} */
const mcpPorPasta = new Map();
/** @type {Set<string>} pastas cujo MCP nunca conecta */
const mcpSempreFalhoPorPasta = new Set();
let falharInstrucoes = false;
let limiteInstrucoesBytes = 0;
let ocultarMaxBytesNo413 = false;
/** @type {Map<string, Array<Record<string, any>>>} histórico que o serve fake devolve em GET /message */
const mensagensPorSessao = new Map();
/** @type {Map<string, number>} tamanho da página de GET /message por sessão (sem entrada = página única) */
const tamanhoPaginaPorSessao = new Map();
/** @type {Set<string>} sessões cujo GET /message responde 500 (falha de leitura) */
const falharMensagensPorSessao = new Set();
/** @type {Array<[string, string]>} entradas antigas semeadas na próxima sessão criada */
let sementesProximaSessao = [];
let contadorServe = 0;

/** @param {string} sessao @returns {Map<string, string>} */
const entradasDaSessao = (sessao) => {
  if (!instrucoesPorSessao.has(sessao)) instrucoesPorSessao.set(sessao, new Map());
  return /** @type {Map<string, string>} */ (instrucoesPorSessao.get(sessao));
};

/** @param {string} rota @returns {{caminho: string, pasta: string, consulta: URLSearchParams}} */
function partesDaRota(rota) {
  const [caminho, consulta = ''] = String(rota || '').split('?');
  const parametros = new URLSearchParams(consulta);
  return {caminho, pasta: parametros.get('location[directory]') || '', consulta: parametros};
}

/** @param {string} metodo @param {string} rota @param {string | null} corpoTexto */
function tutorHttpFake(metodo, rota, corpoTexto) {
  /** @type {any} */
  let corpo = null;
  try { corpo = corpoTexto ? JSON.parse(corpoTexto) : null; } catch { corpo = null; }
  const {caminho, pasta} = partesDaRota(rota);
  chamadasTutor.push({metodo, rota, corpo});
  if (metodo === 'GET' && caminho === '/api/mcp') {
    const status = mcpSempreFalhoPorPasta.has(pasta) ? 'failed' : (mcpPorPasta.get(pasta)?.status || '');
    return {status: 200, payload: {data: status ? [{name: 'mesa', status: {status}}] : []}};
  }
  const listaInstrucoes = /^\/api\/experimental\/session\/([^/]+)\/instructions\/entries$/.exec(caminho);
  if (metodo === 'GET' && listaInstrucoes) {
    if (falharInstrucoes) return {status: 404, payload: null};
    return {status: 200, payload: {data: [...entradasDaSessao(decodeURIComponent(listaInstrucoes[1])).entries()].map(([key, value]) => ({key, value}))}};
  }
  const instrucao = /^\/api\/experimental\/session\/([^/]+)\/instructions\/entries\/([^/]+)$/.exec(caminho);
  if (metodo === 'PUT' && instrucao) {
    if (falharInstrucoes) return {status: 404, payload: null};
    const valor = String(corpo?.value?.text ?? corpo?.value ?? '');
    const bytes = Buffer.byteLength(valor, 'utf8');
    if (limiteInstrucoesBytes > 0 && bytes > limiteInstrucoesBytes) {
      const payload = {_tag: 'InstructionEntryValueTooLargeError', actualBytes: bytes,
        ...(ocultarMaxBytesNo413 ? {} : {maxBytes: limiteInstrucoesBytes})};
      return {status: 413, payload};
    }
    const sessao = decodeURIComponent(instrucao[1]);
    const chave = decodeURIComponent(instrucao[2]);
    entradasDaSessao(sessao).set(chave, valor);
    instrucoesPublicadas.push({sessao, chave, valor});
    return {status: 204, payload: null};
  }
  if (metodo === 'DELETE' && instrucao) {
    if (falharInstrucoes) return {status: 404, payload: null};
    entradasDaSessao(decodeURIComponent(instrucao[1])).delete(decodeURIComponent(instrucao[2]));
    return {status: 204, payload: null};
  }
  if (metodo === 'POST' && caminho === '/api/session') {
    const id = typeof corpo?.id === 'string' && corpo.id ? corpo.id : `ses_servidor_${++contadorServe}`;
    if (!instrucoesPorSessao.has(id) && sementesProximaSessao.length) {
      instrucoesPorSessao.set(id, new Map(sementesProximaSessao));
      sementesProximaSessao = [];
    }
    return {status: 200, payload: {data: {id}}};
  }
  const casa = /^\/api\/session\/([^/]+)(\/.*)?$/.exec(caminho);
  if (casa) {
    const id = decodeURIComponent(casa[1]);
    const cauda = casa[2] || '';
    if (metodo === 'GET' && cauda === '') return {status: 200, payload: {data: {id}}};
    if (metodo === 'GET' && cauda === '/message') {
      if (falharMensagensPorSessao.has(id)) return {status: 500, payload: null};
      const todas = mensagensPorSessao.get(id) || [];
      const tamanho = tamanhoPaginaPorSessao.get(id) || 0;
      if (!tamanho) return {status: 200, payload: {data: todas}};
      const cursor = partesDaRota(rota).consulta.get('cursor') || '';
      const inicio = cursor ? Number(cursor.replace(/^p/, '')) || 0 : 0;
      const pagina = todas.slice(inicio, inicio + tamanho);
      const proximo = inicio + tamanho < todas.length ? `p${inicio + tamanho}` : '';
      return {status: 200, payload: {data: pagina, ...(proximo ? {cursor: {next: proximo}} : {})}};
    }
    if (metodo === 'POST' && cauda === '/prompt') {
      return {status: 200, payload: {data: {type: 'user', id: String(corpo?.id || 'msg_u1'), sessionID: id}}};
    }
    if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
    if (metodo === 'POST' && cauda === '/interrupt') return {status: 200, payload: {}};
    return {status: 404, payload: null};
  }
  if (metodo === 'GET' && caminho === '/api/model') return {status: 200, payload: MODELOS_HTTP};
  if (metodo === 'GET' && caminho === '/api/model/default') return {status: 200, payload: {data: {id: 'visao', providerID: 'pago'}}};
  if (metodo === 'GET' && caminho === '/api/integration') return {status: 200, payload: {data: []}};
  if (metodo === 'GET' && caminho === '/api/command') return {status: 200, payload: {data: []}};
  return {status: 404, payload: null};
}

/** @param {string} comando @param {any} args */
async function invokeFake(comando, args = {}) {
  if (comando === 'casca_config') {
    return {dir: dirBase, estadoJson: JSON.stringify({
      theme: 'light', courseId: 'curso-b1', activeCourseId: 'curso-b1',
      uiLanguage: 'pt-BR', tutorLanguage: 'follow',
      modelDefault: {provider: 'pago', id: 'visao', effort: 'high'},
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
  if (comando === 'casca_tutor_perfil') return PERFIL_FIEL;
  if (comando === 'casca_mesa_mcp_registrar') {
    const pasta = String(args?.pasta || '');
    /* Marco sintético host-only na mesma linha do tempo: ele não é uma
       chamada tutorHttp; serve só para ordenar registro × admit no teste. */
    chamadasTutor.push({metodo: 'HOST_MCP_REGISTRO', rota: `/host/mcp?location[directory]=${encodeURIComponent(pasta)}`,
      corpo: {campos: Object.keys(args || {}).sort(), replace: args?.replace === true}});
    mcpPorPasta.set(pasta, {config: {hostOwned: true}, status: 'connected'});
    return {status: 200, connected: true};
  }
  if (comando === 'casca_cadernos_limpar') return {ran: true, removed: [], kept: []};
  if (comando === 'casca_tutor_http') return tutorHttpFake(String(args.metodo || ''), String(args.rota || ''), args.corpo ?? null);
  if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
  if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return undefined; }
  if (comando === 'casca_gravar_estado') { estadoTexto = String(args?.estadoJson ?? '{}'); return undefined; }
  if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa: estudo});
  if (comando === 'casca_conversa_ler') return conversas.get(String(args.nome)) ?? null;
  if (comando === 'casca_conversa_turno_remover') { conversas.delete(`${String(args.nome || '')}.turn`); return true; }
  if (comando === 'casca_conversa_gravar') {
    conversas.set(String(args.nome), String(args.texto));
    return path.join(dirBase, 'runtime', 'conversations', String(args.nome));
  }
  if (comando === 'casca_legado_listar') return [];
  if (comando === 'casca_ambitus_identidade') return {token: 'tok-teste', port: 43210};
  if (comando === 'casca_ambitus_pronto') return undefined;

  if (comando === 'registrar_log') return undefined;
  return undefined;
}

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
/** @type {Map<string, (evento: any) => void>} */
const ouvintesTauri = new Map();
globalThis.__TAURI__ = {event: {listen: async (canal, tratar) => {
  ouvintesTauri.set(canal, tratar);
  return () => ouvintesTauri.delete(canal);
}}};
globalThis.__TAURI_INTERNALS__ = {invoke: invokeFake};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;
await desk.init();
function descritorAtual() {
  const estado = JSON.parse(estadoTexto || '{}');
  const caminho = String(estado.session || '');
  const registro = JSON.parse(conversas.get(path.basename(caminho)) || '{}');
  return {path: caminho, ...registro};
}

test('leitura do lateral aplica visibleHistory fiel: tira marcador/prefixo antigo e some com a bolha que era só prompt', async () => {
  await desk.connect('leitura-lateral-marcada');
  const sessao = descritorAtual();
  assert.ok(sessao.path, 'sessão principal corrente criada pelo connect');
  const id = 'sc-99999999-9999-4999-8999-999999999999';
  const envelope = '[Contexto do chat lateral]\n- conversa principal: x\n[Fim do contexto do chat lateral]\n\n';
  const marca = (/** @type {string} */ prompt) => `${MARCA_PROMPT_ABRE}\n${prompt}\n${MARCA_PROMPT_FECHA}\n\n`;
  estudo.set('sidechats.json', JSON.stringify({mapping: {[sessao.path]: id}, descriptors: {[id]: {
    schemaVersion: 1, id, nativeId: '99999999-9999-4999-8999-999999999999', nativeSessionId: 'ses_semente_1',
    engine: 'opencode', courseId: 'curso-b1', mainSession: sessao.path, createdAt: 1, updatedAt: 1, draft: '', delivery: null,
    context: {mainSession: sessao.path, refs: [], study: {title: '', xopp: ''}, at: 0, digest: '[Contexto do chat lateral]', key: 'k'},
    messages: [
      {role: 'user', content: [{type: 'text', text: `${marca(`${ABERTURA_PROMPT} base marcada\n\nTUTOR.md\nperfil`)}${envelope}fala marcada`}]},
      {role: 'user', content: [{type: 'text', text: `${marca(`${ABERTURA_PROMPT} base antiga\n\nTUTOR.md\nperfil`)}`}]},
      {role: 'user', content: [{type: 'text', text: `${ABERTURA_PROMPT} base sem marca\n\nfala antiga`}]},
      {role: 'assistant', content: [{type: 'text', text: 'resposta'}]},
    ],
  }}}));
  const lida = await desk.sidechatRead({id});
  assert.deepEqual(lida.messages.map((/** @type {any} */ m) => m.content[0]?.text), ['fala marcada', 'fala antiga', 'resposta'],
    'visibleHistory fiel (opencode-adapter.cjs:429-431; service.cjs:295; tutor-prompt-text.mjs:102-129) e displayUserText depois');
});

test.after(() => fs.rmSync(dirBase, {recursive: true, force: true}));

/** Assenta o turno lateral pelo mesmo SSE roteado do boot (`sessionID` do fake). */
async function liquidarLateral(/** @type {string} */ sessao) {
  const sse = (/** @type {string} */ type, /** @type {any} */ data) => ouvintesTauri.get('casca-tutor-sse')?.({payload: {type, data}});
  sse('session.step.started', {sessionID: sessao, assistantMessageID: 'msg_a_lateral'});
  sse('session.text.ended', {sessionID: sessao, assistantMessageID: 'msg_a_lateral', text: 'resposta sintética'});
  sse('session.execution.succeeded', {sessionID: sessao});
  await new Promise((resolve) => setTimeout(resolve, 0));
}

/** @param {string} id @returns {any} */
const descritorLateral = (id) => {
  const descritor = lerLateralDoMapa(estudo, id);
  if (!descritor) return descritor;
  const nativo = JSON.parse(conversas.get(path.basename(String(descritor.claude || ''))) || '{}');
  return {...descritor, ...nativo, nativeId: nativo.id, messages: descritor.messages};
};
/** @param {string} sessao @returns {string} texto atual das entradas `mesa`, `mesa.1`… em ordem */
function promptPublicado(sessao) {
  const porChave = new Map();
  for (const item of instrucoesPublicadas) if (item.sessao === sessao) porChave.set(item.chave, item.valor);
  return [...porChave.entries()]
    .sort(([a], [b]) => (a === 'mesa' ? 0 : Number(a.slice(5))) - (b === 'mesa' ? 0 : Number(b.slice(5))))
    .map(([, valor]) => valor).join('');
}
/** @param {number} desde @param {string} metodo @param {string} caminho */
const indiceChamada = (desde, metodo, caminho) => chamadasTutor.findIndex((c, i) => i >= desde
  && c.metodo === metodo && partesDaRota(c.rota).caminho === caminho);

test('canal do lateral publica base + sessão lateral no instructions/entries depois do POST /api/session e antes do prompt', async () => {
  await desk.connect('canal-lateral-prompt');
  const lateral = await desk.sidechatOpen({fresh: true});
  const id = String(lateral.id);
  const descAntes = descritorLateral(id);
  const pasta = path.join(RAIZ_WORKSPACES, descAntes.nativeId);
  const marco = chamadasTutor.length;
  assert.deepEqual(await desk.sidechatWarm({id}), {warmed: true});
  const desc = descritorLateral(id);
  const ses = String(desc.nativeSessionId);
  assert.match(ses, /^ses_servidor_\d+$/);
  const publicado = promptPublicado(ses);
  assert.ok(publicado.startsWith(`${ABERTURA_PROMPT}`), 'abertura da base do desk no canal de instruções');
  assert.ok(publicado.includes(MOTOR_OPENCODE), 'prompt do motor OpenCode');
  assert.ok(publicado.includes(PROMPT_LATERAL_FIEL), 'texto exato do chat lateral (desk-prompts.cjs:141)');
  assert.ok(publicado.endsWith(`\n\nTUTOR.md\n${PERFIL_FIEL[0].text}`), 'perfil do estudo depois da sessão');
  assert.equal(publicado.includes('Cite um PDF como'), false, 'sem a parte da sessão principal');
  assert.equal(publicado.includes('Além do texto, você pode oferecer:'), false);
  assert.equal(publicado.includes(NOTA_PT), false, 'MCP conectado não leva a nota');
  const indicePostSessao = indiceChamada(marco, 'POST', '/api/session');
  const indicePutInstrucoes = indiceChamada(marco, 'PUT', `/api/experimental/session/${ses}/instructions/entries/mesa`);
  assert.ok(indicePostSessao >= 0 && indicePutInstrucoes > indicePostSessao,
    'publica depois do POST /api/session (openSession fiel:181-186)');
  const indicePutMcp = indiceChamada(marco, 'HOST_MCP_REGISTRO', '/host/mcp');
  assert.ok(indicePutMcp >= 0 && indicePostSessao > indicePutMcp, 'MCP registrado antes do admit');

  const envio = await desk.sidechatPrompt({id, text: 'oi lateral'});
  assert.equal(envio.sent, true);
  const indicePrompt = chamadasTutor.findIndex((c, i) => i > indicePutInstrucoes && c.metodo === 'POST'
    && partesDaRota(c.rota).caminho === `/api/session/${ses}/prompt`);
  assert.ok(indicePrompt > indicePutInstrucoes, 'prompt da sessão depois das instruções');
  const corpo = chamadasTutor[indicePrompt].corpo;
  assert.ok(String(corpo?.text || '').endsWith('oi lateral'));
  assert.equal(String(corpo?.text || '').includes(ABERTURA_PROMPT), false,
    'com o canal disponível, o prompt não vai colado na fala');
  await liquidarLateral(ses);
});

test('MCP indisponível no lateral: nota fiel no prompt publicado; ao voltar, republica sem nota antes do envio', async () => {
  const lateral = await desk.sidechatOpen({fresh: true});
  const id = String(lateral.id);
  const desc0 = descritorLateral(id);
  const pasta = path.join(RAIZ_WORKSPACES, desc0.nativeId);
  mcpSempreFalhoPorPasta.add(pasta);
  try {
    const envioFalha = await desk.sidechatPrompt({id, text: 'oi com mcp falho'});
    assert.equal(envioFalha.sent, true);
    const ses = String(descritorLateral(id).nativeSessionId);
    const comNota = promptPublicado(ses);
    assert.ok(comNota.includes(PROMPT_LATERAL_FIEL));
    assert.ok(comNota.endsWith(`\n\n${NOTA_PT}`), 'nota exata de pt-BR no fim do prompt lateral');
    const chamadasComNota = chamadasTutor.slice();
    assert.equal(chamadasComNota.some((c) => c.metodo === 'POST' && partesDaRota(c.rota).caminho === `/api/session/${ses}/prompt`
      && String(c.corpo?.text || '').includes(NOTA_PT)), false, 'com canal disponível a nota não vai no corpo da fala');
    await liquidarLateral(ses);

    mcpSempreFalhoPorPasta.delete(pasta);
    const marcoRecuperado = chamadasTutor.length;
    const envioOk = await desk.sidechatPrompt({id, text: 'oi com mcp de volta'});
    assert.equal(envioOk.sent, true);
    const republicado = promptPublicado(ses);
    assert.equal(republicado.includes(NOTA_PT), false, 'ensureMesaMcp limpa e republica sem a nota ao reconectar');
    assert.ok(republicado.endsWith(`\n\nTUTOR.md\n${PERFIL_FIEL[0].text}`), 'prompt republicado segue completo');
    const putInstrucoes = indiceChamada(marcoRecuperado, 'PUT', `/api/experimental/session/${ses}/instructions/entries/mesa`);
    const postPrompt = indiceChamada(marcoRecuperado, 'POST', `/api/session/${ses}/prompt`);
    assert.ok(putInstrucoes >= 0 && postPrompt > putInstrucoes, 'republica antes do envio (opencode-mcp-recovery.cjs:28-37)');
    await liquidarLateral(ses);

    mcpSempreFalhoPorPasta.add(pasta);
    const marcoCaiu = chamadasTutor.length;
    const envioCaiu = await desk.sidechatPrompt({id, text: 'mcp caiu de novo'});
    assert.equal(envioCaiu.sent, true);
    const comNotaDeNovo = promptPublicado(ses);
    assert.ok(comNotaDeNovo.endsWith(`\n\n${NOTA_PT}`), 'MCP que cai depois de conectado volta com a nota');
    const putCaiu = indiceChamada(marcoCaiu, 'PUT', `/api/experimental/session/${ses}/instructions/entries/mesa`);
    const promptCaiu = indiceChamada(marcoCaiu, 'POST', `/api/session/${ses}/prompt`);
    assert.ok(putCaiu >= 0 && promptCaiu > putCaiu, 'republica com a nota antes do envio');
    await liquidarLateral(ses);
  } finally {
    mcpSempreFalhoPorPasta.delete(pasta);
  }
});

test('canal de instruções ausente no lateral: prefixo marcado fiel (markTutorPrompt) leva prompt + nota; a bolha fica limpa', async () => {
  const lateral = await desk.sidechatOpen({fresh: true});
  const id = String(lateral.id);
  const desc0 = descritorLateral(id);
  const pasta = path.join(RAIZ_WORKSPACES, desc0.nativeId);
  mcpSempreFalhoPorPasta.add(pasta);
  falharInstrucoes = true;
  let turnoAberto = '';
  try {
    const envio = await desk.sidechatPrompt({id, text: 'oi sem canal'});
    assert.equal(envio.sent, true);
    const ses = String(descritorLateral(id).nativeSessionId);
    turnoAberto = ses;
    const corpo = chamadasTutor.find((c) => c.metodo === 'POST' && partesDaRota(c.rota).caminho === `/api/session/${ses}/prompt`)?.corpo;
    const texto = String(corpo?.text || '');
    /* Fiel: `markTutorPrompt(prefix, text)` (`tutor-prompt-text.mjs:7-8,40-42`)
       no primeiro envio do modo prefixo (`opencode-adapter.cjs:393-394`). */
    const aberturaMarcada = `${MARCA_PROMPT_ABRE}\n${ABERTURA_PROMPT}`;
    assert.ok(texto.startsWith(aberturaMarcada),
      'sem canal, o prefixo abre com [[mesa-tutor-prompt]] e a base (markTutorPrompt fiel)');
    const fimMarcador = `\n${MARCA_PROMPT_FECHA}\n\n`;
    const posFecho = texto.indexOf(fimMarcador);
    assert.ok(posFecho > aberturaMarcada.length, 'o marcador fecha o prompt antes do envelope/fala');
    const promptMarcado = texto.slice(MARCA_PROMPT_ABRE.length + 1, posFecho);
    assert.ok(promptMarcado.includes(PROMPT_LATERAL_FIEL), 'prefixo leva o texto lateral exato da fiel');
    assert.ok(promptMarcado.endsWith(`\n\n${NOTA_PT}`), 'prefixo leva a nota fiel de MCP indisponível');
    assert.equal(promptMarcado.includes('[Contexto do chat lateral]'), false, 'o envelope fica fora do marcador');
    const depoisDoFecho = texto.slice(posFecho + fimMarcador.length);
    assert.ok(depoisDoFecho.startsWith('[Contexto do chat lateral]'), 'envelope do lateral depois do prefixo marcado');
    assert.ok(depoisDoFecho.endsWith('oi sem canal'), 'fala do aluno fecha a mensagem');
    assert.equal(instrucoesPublicadas.some((i) => i.sessao === ses), false, 'canal recusou: nada publicado');

    const lida = await desk.sidechatRead({id});
    const ultima = lida.messages.filter((m) => m.role === 'user').at(-1);
    assert.equal(ultima?.content?.[0]?.text, 'oi sem canal', 'a bolha não mostra o prompt/nota do prefixo');
    await liquidarLateral(ses); turnoAberto = '';
    const marco = chamadasTutor.length;
    const envio2 = await desk.sidechatPrompt({id, text: 'outro sem canal'});
    assert.equal(envio2.sent, true);
    turnoAberto = ses;
    const texto2 = String(chamadasTutor.slice(marco).find((c) => c.metodo === 'POST' && partesDaRota(c.rota).caminho === `/api/session/${ses}/prompt`)?.corpo?.text || '');
    assert.equal(texto2.includes(ABERTURA_PROMPT) || texto2.includes(MARCA_PROMPT_ABRE), false,
      'prefixArmed fiel (opencode-adapter.cjs:393-394): o prefixo vai uma vez por bind');
    assert.equal(texto2, 'outro sem canal');
    await liquidarLateral(ses); turnoAberto = '';
  } finally {
    falharInstrucoes = false;
    mcpSempreFalhoPorPasta.delete(pasta);
    if (turnoAberto) await liquidarLateral(turnoAberto);
  }
});

test('idioma do tutor en: sessão lateral em inglês na base e nota exata do catálogo en', async () => {
  await desk.languageSet({tutor: 'en'});
  const lateral = await desk.sidechatOpen({fresh: true});
  const id = String(lateral.id);
  const desc0 = descritorLateral(id);
  const pasta = path.join(RAIZ_WORKSPACES, desc0.nativeId);
  mcpSempreFalhoPorPasta.add(pasta);
  try {
    const envio = await desk.sidechatPrompt({id, text: 'hi sidechat'});
    assert.equal(envio.sent, true);
    const ses = String(descritorLateral(id).nativeSessionId);
    const texto = promptPublicado(ses);
    assert.ok(texto.includes('Responda em inglês, a língua que o aluno escolheu para o tutor, mesmo que ele escreva ou estude em outra.'));
    assert.ok(texto.endsWith(`\n\n${NOTA_EN}`), 'nota no idioma do tutor (language-host.cjs:45-46, desenho 156/199)');
    assert.equal(texto.includes(NOTA_PT), false);
    await liquidarLateral(ses);
  } finally {
    mcpSempreFalhoPorPasta.delete(pasta);
    await desk.languageSet({tutor: 'follow'});
  }
});

test('canal com 413 no PUT: publicarInstrucoesTutor refaz em fatias com o maxBytes do erro (opencode-instructions.cjs:93-97)', async () => {
  limiteInstrucoesBytes = 1024;
  try {
    const lateral = await desk.sidechatOpen({fresh: true}); const id = String(lateral.id);
    assert.deepEqual(await desk.sidechatWarm({id}), {warmed: true});
    const ses = String(descritorLateral(id).nativeSessionId); const entradas = entradasDaSessao(ses);
    assert.ok(entradas.size >= 2, `prompt refeito em fatias (${entradas.size} entradas)`);
    for (const [chave, valor] of entradas) {
      assert.match(chave, /^mesa(?:\.\d+)?$/, 'chave mesa/mesa.N fiel (opencode-instructions.cjs:37-39)');
      assert.ok(Buffer.byteLength(valor, 'utf8') <= 1024, `fatia ${chave} cabe no maxBytes informado no 413`);
    }
    const publicado = promptPublicado(ses);
    assert.ok(publicado.startsWith(ABERTURA_PROMPT) && publicado.includes(PROMPT_LATERAL_FIEL), 'prompt integral republicado depois do 413');
    assert.ok(publicado.endsWith(`\n\nTUTOR.md\n${PERFIL_FIEL[0].text}`));
    const caminhoMesa = `/api/experimental/session/${ses}/instructions/entries/mesa`;
    const tentativasGigantes = chamadasTutor.filter((c) => c.metodo === 'PUT' && partesDaRota(c.rota).caminho === caminhoMesa
      && Buffer.byteLength(String(c.corpo?.value ?? ''), 'utf8') > 1024);
    assert.ok(tentativasGigantes.length >= 1, 'a primeira tentativa levou fatia acima do teto e o fake respondeu 413');
    const envio = await desk.sidechatPrompt({id, text: 'oi apos 413'});
    assert.equal(envio.sent, true);
    const corpo = chamadasTutor.find((c) => c.metodo === 'POST' && partesDaRota(c.rota).caminho === `/api/session/${ses}/prompt`)?.corpo;
    assert.ok(String(corpo?.text || '').endsWith('oi apos 413'));
    assert.equal(String(corpo?.text || '').includes(ABERTURA_PROMPT), false, 'canal aceito depois do 413: não cai no prefixo de reserva');
    await liquidarLateral(ses);
  } finally {
    limiteInstrucoesBytes = 0;
    ocultarMaxBytesNo413 = false;
    sementesProximaSessao = [];
  }
});

test('canal com 413 sem maxBytes no payload: teto cai pela metade até caber (opencode-instructions.cjs:94-96)', async () => {
  limiteInstrucoesBytes = 2500; ocultarMaxBytesNo413 = true;
  try {
    const lateral = await desk.sidechatOpen({fresh: true}); const id = String(lateral.id);
    assert.deepEqual(await desk.sidechatWarm({id}), {warmed: true});
    const ses = String(descritorLateral(id).nativeSessionId); const entradas = entradasDaSessao(ses);
    assert.ok(entradas.size >= 2, 'publicou em mais de uma fatia depois de reduzir o teto');
    for (const [chave, valor] of entradas) {
      assert.ok(Buffer.byteLength(valor, 'utf8') <= 1750,
        `${chave}: 7000 → 3500 → 1750 (metade até caber, sem maxBytes no payload)`);
    }
    const publicado = promptPublicado(ses);
    assert.ok(publicado.startsWith(ABERTURA_PROMPT) && publicado.includes(PROMPT_LATERAL_FIEL));
    const caminhoMesa = `/api/experimental/session/${ses}/instructions/entries/mesa`;
    const tentativas = chamadasTutor.filter((c) => c.metodo === 'PUT' && partesDaRota(c.rota).caminho === caminhoMesa
      && Buffer.byteLength(String(c.corpo?.value ?? ''), 'utf8') > 2500);
    assert.equal(tentativas.length, 2, '7000 e 3500 receberam 413 antes de 1750 caber');
  } finally {
    limiteInstrucoesBytes = 0;
    ocultarMaxBytesNo413 = false;
  }
});

test('conversa principal sem canal: prefixo marcado fiel (markTutorPrompt) e prefixArmed (opencode-adapter.cjs:393-394; tutor-prompt-text.mjs:7-8,40-42)', async () => {
  await desk.connect('principal-prefixo-marcado');
  falharInstrucoes = true;
  try {
    await desk.newSession();
    const registro = descritorAtual();
    const ses = String(registro.nativeSessionId);
    const marco = chamadasTutor.length;
    const envio = await desk.prompt({text: 'oi principal sem canal'});
    assert.equal(envio?.streaming, true);
    const post = chamadasTutor.slice(marco).find((c) => c.metodo === 'POST' && partesDaRota(c.rota).caminho === `/api/session/${ses}/prompt`);
    const texto = String(post?.corpo?.text || '');
    assert.ok(texto.startsWith(`${MARCA_PROMPT_ABRE}\n${ABERTURA_PROMPT}`),
      'sem canal, a principal usa markTutorPrompt como a fiel (opencode-adapter.cjs:393-394)');
    const fimMarcador = `\n${MARCA_PROMPT_FECHA}\n\n`;
    const posFecho = texto.indexOf(fimMarcador);
    assert.ok(posFecho > `${MARCA_PROMPT_ABRE}\n${ABERTURA_PROMPT}`.length, 'o marcador fecha o prompt antes da fala');
    const promptMarcado = texto.slice(MARCA_PROMPT_ABRE.length + 1, posFecho);
    assert.ok(promptMarcado.includes('Você é o tutor da Summa:') && promptMarcado.includes('Além do texto, você pode oferecer:'),
      'o prefixo leva o prompt completo da sessão principal');
    assert.match(texto.slice(posFecho + fimMarcador.length), /^oi principal sem canal\n\n\[Contexto da Mesa\]\n- matéria: /, 'depois do prefixo vêm a fala do aluno e o contexto dela');
    await liquidarLateral(ses);

    const marco2 = chamadasTutor.length;
    const envio2 = await desk.prompt({text: 'segunda sem canal'});
    assert.equal(envio2?.streaming, true);
    const post2 = chamadasTutor.slice(marco2).find((c) => c.metodo === 'POST' && partesDaRota(c.rota).caminho === `/api/session/${ses}/prompt`);
    assert.equal(String(post2?.corpo?.text || ''), 'segunda sem canal',
      'prefixArmed fiel (opencode-adapter.cjs:393-394): o prefixo vai uma vez por bind');
    await liquidarLateral(ses);
  } finally {
    falharInstrucoes = false;
  }
});

test('leitura da conversa principal aplica visibleHistory fiel e lê prefixo antigo plano (opencode-adapter.cjs:429-431; service.cjs:294-295; tutor-prompt-text.mjs:102-129)', async () => {
  await desk.connect('principal-leitura-visivel');
  const sessao = descritorAtual();
  const ses = String(sessao.nativeSessionId);
  const marca = (/** @type {string} */ prompt) => `${MARCA_PROMPT_ABRE}\n${prompt}\n${MARCA_PROMPT_FECHA}\n\n`;
  mensagensPorSessao.set(ses, [
    {id: 'msg_p1', type: 'user', text: `${marca(`${ABERTURA_PROMPT} base marcada\n\nTUTOR.md\nperfil`)}fala marcada`},
    {id: 'msg_p2', type: 'assistant', content: [{type: 'text', text: 'resposta principal'}]},
    {id: 'msg_p3', type: 'user', text: `${ABERTURA_PROMPT} base antiga\n\nfala antiga`},
    {id: 'msg_p4', type: 'user', text: `${marca(`${ABERTURA_PROMPT} base antiga\n\nTUTOR.md\nperfil`)}`},
  ]);
  try {
    const antes = chamadasTutor.length;
    const carga = await desk.openSession(`tutor/${sessao.id}`);
    assert.ok(chamadasTutor.slice(antes).some((c) => c.metodo === 'GET' && partesDaRota(c.rota).caminho === `/api/session/${ses}/message`),
      'a leitura da principal vem do servidor (opencode-adapter.cjs:429-431)');
    assert.deepEqual(carga.messages.map((/** @type {any} */ m) => m.content?.[0]?.text),
      ['fala marcada', 'resposta principal', 'fala antiga'],
      'visibleHistory fiel tira marcador, prefixo antigo plano e bolha que era só prompt');
  } finally {
    mensagensPorSessao.delete(ses);
  }
});

test('lerHistoricoVisivelTutor lê todas as páginas pelo cursor como allMessages (opencode-history.cjs:17-34,143,154-167; opencode-adapter.cjs:429-431)', async () => {
  await desk.connect('paginacao-principal');
  const sessao = descritorAtual();
  const ses = String(sessao.nativeSessionId);
  mensagensPorSessao.set(ses, [
    {id: 'msg_pg1', type: 'user', text: 'fala 1'},
    {id: 'msg_pg2', type: 'assistant', content: [{type: 'text', text: 'fala 2'}]},
    {id: 'msg_pg3', type: 'user', text: 'fala 3'},
  ]);
  tamanhoPaginaPorSessao.set(ses, 2);
  try {
    const antes = chamadasTutor.length;
    const carga = await desk.connect('paginacao-principal');
    const pedidos = chamadasTutor.slice(antes).filter((c) => c.metodo === 'GET' && !c.rota.includes('limit=50') && partesDaRota(c.rota).caminho === `/api/session/${ses}/message`);
    assert.equal(pedidos.length, 2, 'duas páginas: segue cursor.next até acabar (opencode-history.cjs:158-165)');
    const primeira = partesDaRota(pedidos[0].rota).consulta;
    const segunda = partesDaRota(pedidos[1].rota).consulta;
    assert.equal(primeira.get('order'), 'asc', 'primeira página com order=asc (opencode-history.cjs:157)');
    assert.equal(primeira.get('cursor'), null, 'primeira página sem cursor (opencode-history.cjs:157)');
    assert.equal(segunda.get('cursor'), 'p2', 'página seguinte com cursor=next (opencode-history.cjs:162-164)');
    assert.deepEqual(carga.messages.map((/** @type {any} */ m) => m.content?.[0]?.text),
      ['fala 1', 'fala 2', 'fala 3'], 'todas as páginas entram no histórico (opencode-adapter.cjs:429-431)');
  } finally {
    mensagensPorSessao.delete(ses);
    tamanhoPaginaPorSessao.delete(ses);
  }
});

test('lerHistoricoVisivelTutor para no teto HISTORY_MAX_PAGES=200 com cursor repetido e em resposta não-ok (opencode-history.cjs:143,158-160)', async () => {
  let pedidos = 0;
  const lidas = await lerHistoricoVisivelTutor(async () => {
    pedidos += 1;
    return {status: 200, payload: {data: [], cursor: {next: 'mesmo-cursor'}}};
  }, 'ses_cursor_repetido');
  assert.equal(pedidos, 200, 'teto de 200 páginas evita laço se o servidor repetir o cursor (opencode-history.cjs:143,158)');
  assert.deepEqual(lidas, []);

  let tentativas = 0;
  const erro = await lerHistoricoVisivelTutor(async () => {
    tentativas += 1;
    return {status: 500, payload: null};
  }, 'ses_erro_http');
  assert.equal(tentativas, 1, 'resposta não-ok para a leitura, como if (!response.ok) break (opencode-history.cjs:160)');
  assert.deepEqual(erro, []);
});

test('connect do tutor aciona o get_messages do lateral como o pi-connect; a leitura não toca o servidor (tutor-session-ipc.cjs:62-65; service.cjs:294-295; opencode-adapter.cjs:429-431; sidechat-manager.cjs:499-503)', async () => {
  await desk.connect('leitura-lateral-servidor');
  const envelope = '[Contexto do chat lateral]\n- conversa principal: x\n[Fim do contexto do chat lateral]\n\n';
  const marca = (/** @type {string} */ prompt) => `${MARCA_PROMPT_ABRE}\n${prompt}\n${MARCA_PROMPT_FECHA}\n\n`;
  const lateral = await desk.sidechatOpen({fresh: true});
  const id = String(lateral.id);
  assert.deepEqual(await desk.sidechatWarm({id}), {warmed: true});
  const ses = String(descritorLateral(id).nativeSessionId);
  const envioLocal = await desk.sidechatPrompt({id, text: 'mensagem local antiga'});
  assert.equal(envioLocal.sent, true);
  await liquidarLateral(ses);
  mensagensPorSessao.set(ses, [
    {id: 'msg_l1', type: 'user', text: `${marca(`${ABERTURA_PROMPT} base marcada\n\nTUTOR.md\nperfil`)}${envelope}fala marcada do servidor`},
    {id: 'msg_l2', type: 'user', text: `${ABERTURA_PROMPT} base antiga\n\nfala antiga do servidor`},
    {id: 'msg_l3', type: 'assistant', content: [{type: 'text', text: 'resposta do servidor'}]},
  ]);
  try {
    const antesConnect = chamadasTutor.length;
    await desk.connect('leitura-lateral-servidor');
    assert.ok(chamadasTutor.slice(antesConnect).some((c) => c.metodo === 'GET' && partesDaRota(c.rota).caminho === `/api/session/${ses}/message`),
      'o get_messages do lateral é acionado no connect, equivalente ao pi-connect (tutor-session-ipc.cjs:62-65; service.cjs:294-295)');
    const antesLeitura = chamadasTutor.length;
    const lida = await desk.sidechatRead({id});
    assert.equal(chamadasTutor.slice(antesLeitura).some((c) => c.metodo === 'GET' && partesDaRota(c.rota).caminho === `/api/session/${ses}/message`), false,
      'a leitura do lateral não toca o motor/servidor (sidechat-manager.cjs:499-503)');
    assert.deepEqual(lida.messages.map((/** @type {any} */ m) => m.content?.[0]?.text),
      ['fala marcada do servidor', 'fala antiga do servidor', 'resposta do servidor'],
      'visibleHistory fiel (tutor-prompt-text.mjs:102-129) e displayUserText depois; a mensagem local antiga sai');
    assert.equal(JSON.stringify(descritorLateral(id).messages).includes('mensagem local antiga'), false,
      'o descritor foi ressincronizado com o histórico do servidor (service.cjs:295)');

    /* Mesma condição de service.cjs:295: lista menor que o descritor não troca. */
    mensagensPorSessao.set(ses, [{id: 'msg_l4', type: 'user', text: 'só uma do servidor'}]);
    const antesMenor = chamadasTutor.length;
    await desk.connect('leitura-lateral-servidor');
    assert.ok(chamadasTutor.slice(antesMenor).some((c) => c.metodo === 'GET' && partesDaRota(c.rota).caminho === `/api/session/${ses}/message`),
      'o connect tenta a leitura mesmo quando o servidor tem menos');
    assert.equal(JSON.stringify(descritorLateral(id).messages).includes('fala marcada do servidor'), true,
      'lista menor que a guardada mantém o descritor, como list.length >= this.messages.length (service.cjs:295)');
  } finally {
    mensagensPorSessao.delete(ses);
  }

  const lateralFalha = await desk.sidechatOpen({fresh: true});
  const idFalha = String(lateralFalha.id);
  assert.deepEqual(await desk.sidechatWarm({id: idFalha}), {warmed: true});
  const sesFalha = String(descritorLateral(idFalha).nativeSessionId);
  const envioFalha = await desk.sidechatPrompt({id: idFalha, text: 'fala local preservada'});
  assert.equal(envioFalha.sent, true);
  await liquidarLateral(sesFalha);
  falharMensagensPorSessao.add(sesFalha);
  try {
    const antesFalha = chamadasTutor.length;
    await desk.connect('leitura-lateral-servidor');
    assert.ok(chamadasTutor.slice(antesFalha).some((c) => c.metodo === 'GET' && partesDaRota(c.rota).caminho === `/api/session/${sesFalha}/message`),
      'tenta a leitura do servidor no connect antes de manter o descritor');
    const lida = await desk.sidechatRead({id: idFalha});
    assert.deepEqual(lida.messages.map((/** @type {any} */ m) => m.content?.[0]?.text), ['fala local preservada', 'resposta sintética'],
      'falha HTTP/lista vazia mantém o descritor, como adapter.history().catch(() => []) (service.cjs:294-295)');
  } finally {
    falharMensagensPorSessao.delete(sesFalha);
  }
});

test('publicarInstrucoesTutor faz deleteStale das entradas mesa antigas e preserva chave alheia (opencode-instructions.cjs:60-73,101)', async () => {
  sementesProximaSessao = [['mesa.2', 'antiga'], ['mesa', 'antiga'], ['outro', 'manter']];
  try {
    const lateral = await desk.sidechatOpen({fresh: true}); const id = String(lateral.id);
    assert.deepEqual(await desk.sidechatWarm({id}), {warmed: true});
    const ses = String(descritorLateral(id).nativeSessionId); const entradas = entradasDaSessao(ses);
    assert.equal(entradas.has('mesa.2'), false, 'entrada mesa.2 da publicação antiga foi apagada');
    assert.equal(entradas.get('outro'), 'manter', 'chave fora de mesa/mesa.N não é apagada (MESA_KEY fiel :12)');
    assert.equal(entradas.get('mesa'), promptPublicado(ses), 'entrada mesa nova substitui a antiga');
    const caminhoBase = `/api/experimental/session/${ses}/instructions/entries`;
    assert.ok(chamadasTutor.some((c) => c.metodo === 'GET' && partesDaRota(c.rota).caminho === caminhoBase), 'GET da lista antes de apagar (:66)');
    assert.ok(chamadasTutor.some((c) => c.metodo === 'DELETE' && partesDaRota(c.rota).caminho === `${caminhoBase}/mesa.2`), 'DELETE da entrada antiga (:70-71)');
    assert.equal(chamadasTutor.some((c) => c.metodo === 'DELETE' && partesDaRota(c.rota).caminho === `${caminhoBase}/outro`), false);
  } finally {
    sementesProximaSessao = [];
  }
});
