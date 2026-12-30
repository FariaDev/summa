// @ts-check
/* Pasta de trabalho por conversa no tutor opencode (fiel 1.5.3): cada
   conversa tem a própria pasta `runtime/opencode-workspaces/<id do registro>`
   (`tutor-engine-host.cjs:230` `prepareNative` e `:251` `prepareSide`), criada
   no connect e mandada em `location.directory` do `POST /api/session`
   (`opencode-adapter.cjs:204`). O teste sobe o shim-boot real (window.desk)
   com invoke fake que emula o comando Rust `casca_tutor_pasta_conversa`
   criando a pasta de verdade num diretório temporário, e um `opencode serve`
   fake com estado que grava todo `POST /api/session`. Prova: nova conversa
   cria a pasta com o id do registro e manda esse location.directory; duas
   conversas, duas pastas; retomada usa a pasta da conversa retomada (e a
   recria se sumiu); conversa legada retomada usa o `record.id` da fiel (UUID
   do descritor) e o legado pi não cria pasta; o chat lateral novo usa a
   pasta do próprio registro e o lateral legado adotado a do registro nativo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {lerLateralDoMapa, tratarComandoLateral} from './ajuda-loja-lateral.mjs';
import {criarLateral} from '../casca-real/sidechat-shim.mjs';
import {criarEstadoLojaFiel, lojaTutorDaFila} from './ajuda-estado-loja.mjs';

const dirBase = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-pasta-conversa-'));
const RAIZ_WORKSPACES = path.join(dirBase, 'runtime', 'opencode-workspaces');
const CONVERSAS = path.join(dirBase, 'conversations');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const U_LEGADO = '33333333-3333-4333-8333-333333333333';
const SES_LEGADO = 'ses_legado_opencode1';
const U_SIDE_NAT = '44444444-4444-4444-8444-444444444444';
const SC_SIDE = 'sc-55555555-5555-4555-8555-555555555555';
const SES_SIDE_LEGADO = 'ses_lateral_legado1';
const BASE_ANTIGA = '/pasta-antiga-da-1.5.3';
const ARQ_LEGADO = `conversations/opencode-${U_LEGADO}.json`;
const T = (s) => 1700000000000 + s * 1000;

const descritorLegado = {
  schemaVersion: 1, engine: 'opencode', id: U_LEGADO, nativeSessionId: SES_LEGADO,
  nativeEstablished: true, courseId: 'curso-b1', started: T(2), preview: 'Equações do 1º grau',
  messages: [
    {role: 'user', content: [{type: 'text', text: 'Monte a equação'}]},
    {role: 'assistant', content: [{type: 'text', text: 'x + 3 = 10, então x = 7.'}]},
  ],
};
const nativoLateralLegado = {
  schemaVersion: 1, engine: 'opencode', id: U_SIDE_NAT, nativeSessionId: SES_SIDE_LEGADO,
  nativeEstablished: true, courseId: 'curso-b1', started: T(3), preview: '',
  messages: [{role: 'user', content: [{type: 'text', text: 'Me ajude com fração'}]}],
};
const lateralLegado = {
  schemaVersion: 1, id: SC_SIDE, engine: 'opencode',
  mainSession: `${BASE_ANTIGA}/${ARQ_LEGADO}`, courseId: 'curso-b1',
  createdAt: T(3), updatedAt: T(3), draft: '', delivery: null,
  messages: [{role: 'user', content: [{type: 'text', text: 'Me ajude com fração'}]}],
  context: {
    mainSession: `${BASE_ANTIGA}/${ARQ_LEGADO}`, refs: [], study: {title: '', xopp: ''}, at: T(3),
    digest: '[Contexto do chat lateral]\nresumo', key: 'chave-1',
  },
  contextDeliveredKey: '', claude: `${BASE_ANTIGA}/conversations/opencode-${U_SIDE_NAT}.json`,
};
const piLegado = [
  '{"type":"session","timestamp":"2023-11-14T22:13:20.000Z"}',
  '{"message":{"role":"user","content":"Oi pi"}}',
].join('\n');

/** @type {Map<string, string>} FS virtual legado (relativo → texto) */
const legadoVirtual = new Map([
  [ARQ_LEGADO, JSON.stringify(descritorLegado)],
  [`conversations/opencode-${U_SIDE_NAT}.json`, JSON.stringify(nativoLateralLegado)],
  [`sidechats/${SC_SIDE}.json`, JSON.stringify(lateralLegado)],
  ['sidechats/index.json', JSON.stringify({version: 1, mapping: {[`${BASE_ANTIGA}/${ARQ_LEGADO}`]: SC_SIDE}})],
  ['conversations/pi-123456.jsonl', piLegado],
]);
/** @type {Map<string, string>} lojas próprias do porte (`estudo/*.json`) */
const estudo = new Map();
/** @type {Array<{id: string, pasta: string}>} chamadas ao comando da pasta */
const pastasCriadas = [];
/** @type {Array<{metodo: string, rota: string, corpo: any}>} chamadas HTTP ao serve fake */
const chamadasTutor = [];
/** @type {Map<string, {id: string, messages: Array<Record<string, any>>}>} sessões do serve fake */
const servidorSessoes = new Map();
let contadorServe = 0;

const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
]};

/** @param {string} metodo @param {string} rota @param {string | null} corpoTexto */
function tutorHttpFake(metodo, rota, corpoTexto) {
  /** @type {any} */
  let corpo = null;
  try { corpo = corpoTexto ? JSON.parse(corpoTexto) : null; } catch { corpo = null; }
  chamadasTutor.push({metodo, rota, corpo});
  if (metodo === 'POST' && rota === '/api/session') {
    const id = typeof corpo?.id === 'string' && corpo.id ? corpo.id : `ses_servidor_${++contadorServe}`;
    if (!servidorSessoes.has(id)) servidorSessoes.set(id, {id, messages: []});
    return {status: 200, payload: {data: {id}}};
  }
  if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: MODELOS_HTTP};
  if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}}};
  if (metodo === 'GET' && rota.startsWith('/api/integration')) return {status: 200, payload: {data: []}};
  if (metodo === 'GET' && rota.startsWith('/api/command')) return {status: 200, payload: {data: []}};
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
    if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
    if (metodo === 'POST' && cauda.startsWith('/interrupt')) return {status: 200, payload: {data: {interrupted: false}}};
    return {status: 404, payload: null};
  }
  return {status: 404, payload: null};
}

/** @param {string} comando @param {any} args */
async function invokeFake(comando, args = {}) {
  if (comando === 'casca_config') {
    return {dir: dirBase, estadoJson: null, pdf: null, medir: false,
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
  if (comando === 'casca_tutor_pasta_conversa') {
    const id = String(args?.id ?? '');
    const valido = id.length > 0 && id.length <= 100 && !id.includes('..') && id !== 'notebook-ink'
      && /^[A-Za-z0-9._-]+$/.test(id);
    if (!valido) throw Error(`casca_tutor_pasta_conversa: recebido id ${JSON.stringify(id)}; esperado segmento seguro.`);
    const pasta = path.join(RAIZ_WORKSPACES, id);
    fs.mkdirSync(pasta, {recursive: true});
    pastasCriadas.push({id, pasta});
    return pasta;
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
  if (comando === 'casca_legado_listar') {
    return [...legadoVirtual.keys()].filter((rel) => rel.startsWith(`${args.pasta}/`)).sort();
  }
  if (comando === 'casca_legado_ler') return legadoVirtual.get(args.relativo) ?? null;
  if (comando === 'casca_legado_ler_base64') {
    const texto = legadoVirtual.get(args.relativo);
    return texto === undefined ? null : Buffer.from(texto, 'utf8').toString('base64');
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

test.after(() => fs.rmSync(dirBase, {recursive: true, force: true}));

/** @returns {Array<{metodo: string, rota: string, corpo: any}>} */
const postsDeSessao = () => chamadasTutor.filter((c) => c.metodo === 'POST' && c.rota === '/api/session');
/** @returns {{counter: number, current: string, sessions: Array<Record<string, any>>}} */
const lerDescritor = (/** @type {string} */ id) => JSON.parse(fs.readFileSync(path.join(CONVERSAS, `opencode-${id}.json`), 'utf8'));
const lojaTutor = () => lojaTutorDaFila(__estadoLoja, lerDescritor);
/** @param {string} id @returns {string} */
const pastaEsperada = (id) => path.join(RAIZ_WORKSPACES, id);
/** @param {string} pasta */
const ehPastaDaConversa = (pasta) => fs.existsSync(pasta) && fs.statSync(pasta).isDirectory()
  && path.dirname(pasta) === RAIZ_WORKSPACES;

test('nova conversa cria a pasta com o id do registro e manda esse location.directory no POST', async () => {
  const carga = await desk.connect('identidade-x');
  const loja = lojaTutor();
  assert.equal(loja.sessions.length, 1);
  const registro = loja.sessions[0];
  assert.equal(carga.session, registro.path);
  assert.match(registro.id, UUID_RE, 'o descritor tem id próprio (UUID), como o record.id da fiel');
  assert.match(registro.nativeSessionId, /^ses_/, 'o ses_ do servidor fica à parte em nativeSessionId');
  assert.equal(Object.hasOwn(registro, 'registroId'), false, 'registroId foi apagado');
  const pasta = pastaEsperada(registro.id);
  assert.ok(ehPastaDaConversa(pasta), `pasta da conversa criada em ${pasta}`);
  assert.deepEqual(fs.readdirSync(pasta), [], 'a pasta nasce vazia, como na fiel');
  assert.deepEqual(pastasCriadas.at(-1), {id: registro.id, pasta});
  const criacao = postsDeSessao()[0];
  assert.deepEqual(criacao.corpo, {title: 'Summa', location: {directory: pasta}},
    'corpo do POST igual ao da fiel: title "Summa" + location.directory da pasta da conversa, sem id');
  assert.notEqual(criacao.corpo.location.directory, dirBase, 'não manda a pasta da casca');
});

test('duas conversas, duas pastas: cada registro manda a própria pasta', async () => {
  const nova = await desk.newSession();
  const loja = lojaTutor();
  assert.equal(loja.sessions.length, 2);
  const primeira = loja.sessions[0];
  const segunda = loja.sessions[1];
  assert.equal(nova.session, segunda.path);
  assert.match(segunda.id, UUID_RE);
  assert.notEqual(segunda.id, primeira.id);
  const pasta1 = pastaEsperada(primeira.id);
  const pasta2 = pastaEsperada(segunda.id);
  assert.ok(ehPastaDaConversa(pasta1) && ehPastaDaConversa(pasta2), 'as duas pastas existem');
  assert.notEqual(pasta1, pasta2);
  const criacoes = postsDeSessao();
  assert.deepEqual(criacoes.at(-1).corpo, {title: 'Summa', location: {directory: pasta2}});
});

test('retomada usa a pasta da conversa retomada e a recria se tiver sumido', async () => {
  const loja = lojaTutor();
  const primeira = loja.sessions[0];
  const pasta1 = pastaEsperada(primeira.id);
  const pasta2 = pastaEsperada(loja.sessions[1].id);
  fs.rmSync(pasta1, {recursive: true, force: true});
  assert.equal(fs.existsSync(pasta1), false);
  const antes = chamadasTutor.length;
  const carga = await desk.openSession(primeira.path);
  assert.equal(carga.session, primeira.path);
  assert.ok(ehPastaDaConversa(pasta1), 'retomada recria a pasta do registro retomado (mkdirSync recursive da fiel)');
  const retomada = chamadasTutor.slice(antes).find((c) => c.metodo === 'POST' && c.rota === '/api/session' && c.corpo?.id === primeira.nativeSessionId);
  assert.deepEqual(retomada?.corpo, {id: primeira.nativeSessionId, title: 'Summa', location: {directory: pasta1}},
    'POST de retomada leva a pasta da conversa retomada, não a da outra conversa');
  assert.notEqual(retomada?.corpo.location.directory, pasta2);
  /* O connect seguinte mantém a mesma pasta da conversa corrente. */
  const antesConnect = chamadasTutor.length;
  await desk.connect('identidade-retomada');
  const doConnect = chamadasTutor.slice(antesConnect).filter((c) => c.metodo === 'POST' && c.rota === '/api/session');
  assert.ok(doConnect.length >= 1);
  assert.ok(doConnect.every((c) => c.corpo?.location?.directory === pasta1), 'connect não troca a pasta da conversa');
});

test('retomada legada opencode usa o record.id da fiel (UUID do descritor); pi antigo não abre nem cria pasta', async () => {
  const antes = chamadasTutor.length;
  const carga = await desk.openSession(`legado:${ARQ_LEGADO}`);
  assert.equal(carga.session, path.join(CONVERSAS, `opencode-${U_LEGADO}.json`));
  const pastaFiel = pastaEsperada(U_LEGADO);
  assert.ok(ehPastaDaConversa(pastaFiel), `pasta da legada = opencode-workspaces/<UUID do descritor>: ${pastaFiel}`);
  assert.equal(fs.existsSync(pastaEsperada(SES_LEGADO)), false, 'a pasta não é nomeada pelo ses_ do servidor');
  const loja = lojaTutor();
  const adotada = loja.sessions.find((s) => s.nativeSessionId === SES_LEGADO);
  assert.equal(adotada?.id, U_LEGADO, 'o registro adotado usa o record.id do descritor legado como id');
  assert.equal(adotada?.nativeSessionId, SES_LEGADO, 'o ses_ legado fica à parte em nativeSessionId');
  const posts = chamadasTutor.slice(antes).filter((c) => c.metodo === 'POST' && c.rota === '/api/session' && c.corpo?.id === SES_LEGADO);
  assert.ok(posts.length >= 1, 'POST /api/session da retomada legada');
  assert.ok(posts.every((c) => c.corpo?.location?.directory === pastaFiel && c.corpo?.title === 'Summa'),
    `todos os POST da legada levam a pasta do record.id: ${JSON.stringify(posts.map((c) => c.corpo))}`);

  const pastasAntes = fs.readdirSync(RAIZ_WORKSPACES).sort();
  const postsAntes = chamadasTutor.length;
  await assert.rejects(() => desk.openSession('legado:conversations/pi-123456.jsonl'), /Conversa legada inválida/,
    'Pi antigo (.jsonl) cortado: token não abre');
  assert.deepEqual(fs.readdirSync(RAIZ_WORKSPACES).sort(), pastasAntes, 'leitura pi não cria pasta de conversa');
  assert.equal(chamadasTutor.slice(postsAntes).filter((c) => c.metodo === 'POST' && c.rota === '/api/session').length, 0,
    'leitura pi não manda POST /api/session');
});

test('chat lateral novo tem pasta própria por descritor nativo (nativeId UUID) e o POST manda esse location.directory', async () => {
  const caminhoPrincipal = lojaTutor().sessions[0].path;
  await desk.openSession(caminhoPrincipal);
  const antes = chamadasTutor.length;
  const lateral1 = await desk.sidechatOpen({fresh: true});
  const id1 = String(lateral1.id);
  assert.match(id1, /^sc-[0-9a-f-]{36}$/);
  assert.deepEqual(await desk.sidechatWarm({id: id1}), {warmed: true});
  const descritor1 = lerLateralDoMapa(estudo, id1);
  const nativo1 = JSON.parse(fs.readFileSync(String(descritor1?.claude), 'utf8'));
  assert.match(String(nativo1?.id), UUID_RE, 'o descritor nativo do lateral tem UUID próprio');
  assert.match(String(nativo1?.nativeSessionId), /^ses_servidor_\d+$/, 'o ses_ do lateral é o cunhado pelo servidor');
  assert.equal(String(nativo1?.nativeSessionId).startsWith('ses_side_'), false, 'não cunha mais ses_side_N localmente');
  assert.ok(servidorSessoes.has(nativo1.nativeSessionId), 'sessão do lateral existe no servidor fake');
  assert.equal(Object.hasOwn(descritor1 || {}, 'nativeId'), false, 'nativeId não fica embutido na entrada');
  const pasta1 = pastaEsperada(nativo1.id);
  assert.ok(ehPastaDaConversa(pasta1), `pasta do lateral em ${pasta1}`);
  assert.equal(fs.existsSync(pastaEsperada(id1)), false, 'não usa o id sc- como pasta');
  const post1 = chamadasTutor.slice(antes).find((c) => c.metodo === 'POST' && c.rota === '/api/session' && c.corpo?.location?.directory === pasta1);
  assert.deepEqual(post1?.corpo, {title: 'Summa', location: {directory: pasta1}},
    'POST do lateral novo sem id: o servidor cunha o ses_, como admitSession fiel');

  const lateral2 = await desk.sidechatOpen({fresh: true});
  const id2 = String(lateral2.id);
  assert.notEqual(id2, id1);
  assert.deepEqual(await desk.sidechatWarm({id: id2}), {warmed: true});
  const descritor2 = lerLateralDoMapa(estudo, id2);
  const nativo2 = JSON.parse(fs.readFileSync(String(descritor2?.claude), 'utf8'));
  assert.match(String(nativo2?.nativeSessionId), /^ses_servidor_\d+$/, 'segundo lateral também adota o ses_ do servidor');
  assert.notEqual(nativo2?.nativeSessionId, nativo1?.nativeSessionId);
  const pasta2 = pastaEsperada(nativo2.id);
  assert.ok(ehPastaDaConversa(pasta2) && pasta2 !== pasta1, 'segundo lateral, segunda pasta');
  const post2 = chamadasTutor.find((c) => c.metodo === 'POST' && c.rota === '/api/session' && c.corpo?.location?.directory === pasta2);
  assert.deepEqual(post2?.corpo, {title: 'Summa', location: {directory: pasta2}});

  /* Retomada do lateral (outra instância, canal ainda não pronto): usa a
     pasta do registro do próprio lateral, não a de outra conversa. */
  const retomada = criarLateral({
    invoke: invokeFake, tutorHttp: async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) =>
      tutorHttpFake(metodo, rota, corpo === undefined ? null : JSON.stringify(corpo)),
    garantirTutor: async () => {}, tutorLigado: () => true,
    registrarReal: () => {}, registrarChamada: () => {}, stubNomeado: () => async () => ({}),
    sessaoPrincipal: () => ({id: 'ses_servidor_1', path: caminhoPrincipal, courseId: 'curso-b1'}),
    historicoPrincipal: async () => [], estudoAtual: () => ({title: '', xopp: ''}), estudoDesligado: () => false,
    nomeCurso: () => 'Cálculo', caminhosAutorizados: () => [], xoppPermitido: () => false, idioma: () => 'pt-BR',
    modeloPrincipal: () => null, tradutorPrincipalOcupado: () => false, cartao: () => ({metodos: {cardList: async () => []}}),
    definirSessaoCartaoForcada: () => {},
  });
  const antesRetomada = chamadasTutor.length;
  assert.deepEqual(await retomada.metodos.sidechatWarm({id: id1}), {warmed: true});
  const postRetomada = chamadasTutor.slice(antesRetomada).find((c) => c.metodo === 'POST' && c.rota === '/api/session');
  assert.deepEqual(postRetomada?.corpo, {id: nativo1.nativeSessionId, title: 'Summa', location: {directory: pasta1}},
    'retomada manda o ses_ já gravado no descritor nativo, como admitSession fiel');
});

test('lateral legado adotado usa o record.id nativo da fiel (UUID do descritor nativo), não o sc-', async () => {
  await desk.openSession(`legado:${ARQ_LEGADO}`);
  const aberto = await desk.sidechatOpen({});
  assert.equal(aberto.id, SC_SIDE);
  const antes = chamadasTutor.length;
  assert.deepEqual(await desk.sidechatWarm({id: SC_SIDE}), {warmed: true});
  const pastaNativa = pastaEsperada(U_SIDE_NAT);
  assert.ok(ehPastaDaConversa(pastaNativa), `pasta do lateral legado = opencode-workspaces/<UUID nativo>: ${pastaNativa}`);
  assert.equal(fs.existsSync(pastaEsperada(SC_SIDE)), false, 'não usa o id sc- do descritor lateral');
  const post = chamadasTutor.slice(antes).find((c) => c.metodo === 'POST' && c.rota === '/api/session' && c.corpo?.id === SES_SIDE_LEGADO);
  assert.deepEqual(post?.corpo, {id: SES_SIDE_LEGADO, title: 'Summa', location: {directory: pastaNativa}});
  const adotado = lerLateralDoMapa(estudo, SC_SIDE);
  assert.equal(Object.hasOwn(adotado || {}, 'registroId'), false);
  assert.equal(Object.hasOwn(adotado || {}, 'nativeId'), false);
  assert.equal(path.dirname(String(adotado?.claude)), CONVERSAS, 'descritor nativo adotado em conversations/');
  assert.equal(path.basename(String(adotado?.claude)), `opencode-${U_SIDE_NAT}.json`);
  const nativoAdotado = JSON.parse(fs.readFileSync(String(adotado?.claude), 'utf8'));
  assert.equal(nativoAdotado.id, U_SIDE_NAT, 'a cópia adotada usa o record.id do nativo da fiel');
  assert.equal(nativoAdotado.nativeSessionId, SES_SIDE_LEGADO, 'o ses_ legado fica no descritor nativo');
});
