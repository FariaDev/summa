// @ts-check
/* Corte #1 do Lucas (18/12): Pi antigo (sessões `.jsonl` legadas) cortado do
   porte — leitura/listagem/retomada/handoff param; nenhum `.jsonl` é tocado;
   Claude/OpenCode legados seguem somente leitura. Referências 1.5.3:
   `desk/src/agents/conversations.cjs:51,396-402,435` (`ENGINE_PI`),
   `desk/src/course-conversations.mjs:106,120` (`engine.legacyPi`),
   `desk/free-session-host.cjs:31,65`, `desk/session-handoff-host.cjs:66-222`,
   `desk/src/main.mjs:280`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import * as leitor from '../casca-real/leitor-legado.mjs';
import * as backupRegras from '../casca-real/backup-regras.mjs';
import {criarLojaDeSessoes, sessaoPublica} from '../casca-real/loja-sessoes.mjs';
import {criarConversaNativa, validarConversaNativa} from '../casca-real/loja-conversa.mjs';
import {criarSessoesLivres} from '../casca-real/livre-metodos.mjs';
import {parseMessage} from '../casca-real/src/i18n.mjs';
import {tratarComandoLateral} from './ajuda-loja-lateral.mjs';
import {montarFixtureBusca, subirCascaBusca} from './ajuda-busca-corpus-fiel.mjs';

globalThis.__summaB7 = {ajudantes, nucleos};
const sha = (/** @type {string} */ texto) => createHash('sha256').update(texto).digest('hex');

/* ---- unidade: parsers/validadores Pi sumiram ---- */

test('leitor legado: analisarConversaPi e RE_PI_LEGADO saíram; lateral pi vira null', () => {
  assert.equal('analisarConversaPi' in leitor, false, 'analisarConversaPi não é mais exportado');
  assert.equal('RE_PI_LEGADO' in leitor, false, 'RE_PI_LEGADO não é mais exportado');
  const descritorPi = {
    schemaVersion: 1, id: 'sc-11111111-1111-4111-8111-111111111111', engine: 'pi',
    mainSession: '/antigo/conversations/claude-11111111-1111-4111-8111-111111111111.json',
    courseId: 'curso-b1', createdAt: 1, updatedAt: 1, draft: '', delivery: null,
    session: 'pi-sessao-legada', claude: null, messages: [],
    context: {mainSession: '/antigo/x', refs: [], study: {title: '', xopp: ''}, at: 1, digest: '', key: ''},
    contextDeliveredKey: '',
  };
  assert.equal(leitor.analisarDescritorLateral(JSON.stringify(descritorPi), descritorPi.id), null,
    'descritor lateral de motor pi não é aceito (Pi antigo cortado)');
});

test('backup/pacote: prévia não interpreta JSONL Pi antigo como transcrição', () => {
  assert.equal('mensagensPiSessao' in backupRegras, false, 'mensagensPiSessao não é mais exportado');
  assert.equal('textoMensagemPi' in backupRegras, false, 'textoMensagemPi não é mais exportado');
  const piJsonl = [
    JSON.stringify({type: 'session', version: 3, timestamp: '2023-11-14T22:13:20.000Z'}),
    JSON.stringify({message: {role: 'user', content: [{type: 'text', text: 'Explique derivada'}]}}),
    JSON.stringify({message: {role: 'assistant', content: [{type: 'text', text: 'Derivada é taxa de variação.'}]}}),
  ].join('\n');
  const previa = backupRegras.transcricaoDeConversaPacote({engine: 'pi', texto: piJsonl});
  assert.equal(previa.messages, 0, 'JSONL pi não vira transcrição na prévia do pacote');
  assert.equal(previa.preview, '');
  assert.equal(previa.text, '');
});

test('loja de sessões: caminho .jsonl Pi antigo não vira sessão nem entra na lista do curso', async () => {
  const piAbs = '/tmp/casca-corte-unidade/conversations/pi-1700000000000.jsonl';
  const estado = {
    courseId: 'curso-b1', activeCourseId: 'curso-b1', session: piAbs,
    courseStates: {'curso-b1': {session: piAbs, sessions: [{path: piAbs, started: 1, preview: 'Pi antigo'}]}},
  };
  const sessoes = criarLojaDeSessoes({
    invoke: async (/** @type {string} */ comando) => (comando === 'casca_conversa_ler' ? null : null),
    dirCasca: () => '/tmp/casca-corte-unidade',
    lerEstado: () => estado, aplicarEstado: () => {}, cursoAtual: () => 'curso-b1',
    registrarChamada: () => {}, agora: () => 1700000000000,
  });
  const info = await sessoes.infoDaSessao(piAbs);
  assert.equal(info, null, 'infoDaSessao não devolve engine pi para .jsonl legado');
  const lista = await sessoes.listaDoCurso('curso-b1', {sessaoAtual: piAbs});
  assert.deepEqual(lista, [], 'sessão corrente pi .jsonl fica fora da lista do curso');
});

test('loja de sessões: linhagem origin.engine pi não vira rótulo Pi (antigo); nenhum handoff novo pi é aceito', () => {
  const publica = sessaoPublica({
    path: '/tmp/x/conversations/opencode-11111111-1111-4111-8111-111111111111.json',
    engine: 'opencode', origin: {session: '/tmp/x/pi-1.jsonl', engine: 'pi'},
  });
  assert.notEqual(publica.origin.engine, 'pi', 'origin pi antigo não chega ao rótulo engine.legacyPi');
  assert.throws(() => criarConversaNativa({engine: 'opencode', origin: {session: '/tmp/x/pi-1.jsonl', engine: 'pi'}}),
    /engine: claude\|opencode/, 'criação nova de handoff com origem pi não é aceita');
  const id = '11111111-1111-4111-8111-111111111111';
  const existente = {
    schemaVersion: 1, engine: 'opencode', id, nativeSessionId: null, nativeEstablished: false,
    courseId: 'curso-b1', started: 1, preview: '',
    origin: {session: '/tmp/x/pi-1.jsonl', engine: 'pi'},
  };
  assert.equal(validarConversaNativa(existente, `opencode-${id}.json`), true, 'descritor nativo antigo com origin pi continua legível');
});

test('free-session: registro com nativePath .jsonl Pi antigo não lista nem vira ativo', async () => {
  const piAbs = '/tmp/casca-corte-livre/conversations/pi-1700000000000.jsonl';
  const gravados = [];
  let seq = 0;
  const sessoes = criarSessoesLivres({
    gravarEstado: async (/** @type {any} */ bruto) => { gravados.push(bruto); },
    agoraIso: () => '2026-01-01T00:00:00.000Z',
    novoId: () => `nova-${++seq}`,
    novoCaminhoNativo: async (/** @type {string} */ _engine, /** @type {string} */ id) => `free-session:${id}`,
    enginePadrao: () => 'opencode', enginesVisiveis: () => ['opencode'],
    registrarReal: () => {}, registrarChamada: () => {}, rotuloPadrao: 'Sessão livre',
  });
  const registroPi = {
    version: 2, id: 'livre-pi', title: 'Pi livre antiga', draft: 'rascunho', nativePath: piAbs,
    materials: [], promotion: null, rev: 1, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z',
  };
  sessoes.restaurar({
    activeId: 'livre-pi',
    sessions: {'livre-pi': {nativePath: piAbs, engine: 'pi', draft: 'rascunho', study: {title: '', xopp: ''}}},
    workspaces: {'livre-pi': registroPi},
  });
  assert.deepEqual(sessoes.indice(), [], 'sessão Livre pi .jsonl não aparece no índice');
  const ativo = await sessoes.garantirAtivo();
  assert.notEqual(ativo.id, 'livre-pi', 'sessão Livre pi .jsonl não vira a ativa');
  assert.equal(sessoes.ativo()?.id, ativo.id);
  const indice = sessoes.indice();
  assert.ok(indice.every((/** @type {any} */ linha) => !String(linha.path).includes('.jsonl') && linha.engine !== 'pi'),
    `índice só com sessões nativas: ${JSON.stringify(indice)}`);
  assert.equal(sessoes.brutoEstado().workspaces['livre-pi']?.nativePath, piAbs,
    'registro pi preservado intacto no estado bruto (nada apagado)');
});

/* ---- fiação real do shim-boot (invoke fake, FS virtual legado) ---- */

const DIR = '/tmp/casca-corte-pi-antigo';
const BASE_ANTIGA = '/pasta-antiga-da-1.5.3';
const PI_REL = 'conversations/pi-1700000000000.jsonl';
const PI_ABS = `${DIR}/${PI_REL}`;
const U_OC = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const U_CL = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const U_OC_LEG = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const U_SC_PI = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SC_PI = `sc-${U_SC_PI}`;
const ARQ_OC_PORTE = `conversations/opencode-${U_OC}.json`;
const OC_ABS_PORTE = `${DIR}/${ARQ_OC_PORTE}`;
const ARQ_CL = `conversations/claude-${U_CL}.json`;
const ARQ_OC_LEG = `conversations/opencode-${U_OC_LEG}.json`;
const T = (/** @type {number} */ s) => 1700000000000 + s * 10000;

const piJsonl = [
  JSON.stringify({type: 'session', version: 3, id: 'pi-sess-1', timestamp: '2023-11-14T22:13:23.000Z', cwd: '/antigo'}),
  JSON.stringify({message: {role: 'user', content: [{type: 'text', text: 'SEGREDO-PI-EXPLIQUE-DERIVADA'}]}}),
  '{linha corrompida do jsonl',
  JSON.stringify({message: {role: 'assistant', content: [{type: 'text', text: 'Derivada é taxa de variação.'}]}}),
  '',
].join('\n');

const claudeLegado = {
  schemaVersion: 1, engine: 'claude', id: U_CL, nativeSessionId: U_CL,
  nativeEstablished: true, courseId: 'curso-b1', started: T(1), preview: 'O que é fração?',
  messages: [{role: 'user', content: [{type: 'text', text: 'O que é fração?'}]}],
};
const opencodeLegado = {
  schemaVersion: 1, engine: 'opencode', id: U_OC_LEG, nativeSessionId: 'ses_legado_oc1',
  nativeEstablished: true, courseId: 'curso-b1', started: T(2), preview: 'Equações do 1º grau',
  messages: [{role: 'user', content: [{type: 'text', text: 'Monte a equação'}]}],
};
const descritorPorte = {
  schemaVersion: 1, engine: 'opencode', id: U_OC, nativeSessionId: 'ses_porte_1',
  nativeEstablished: true, courseId: 'curso-b1', started: T(3), preview: 'Conversa do porte',
  messages: [
    {role: 'user', content: [{type: 'text', text: 'Qual o limite?'}]},
    {role: 'assistant', content: [{type: 'text', text: 'O limite é 1.'}]},
  ],
};
const lateralPi = {
  schemaVersion: 1, id: SC_PI, engine: 'pi', mainSession: `${BASE_ANTIGA}/${ARQ_CL}`, courseId: 'curso-b1',
  createdAt: T(4), updatedAt: T(4), draft: '', delivery: null, session: 'pi-sess-legado', claude: null,
  messages: [{role: 'user', content: [{type: 'text', text: 'lateral pi legado'}]}],
  context: {mainSession: `${BASE_ANTIGA}/${ARQ_CL}`, refs: [], study: {title: '', xopp: ''}, at: T(4), digest: 'd', key: 'k'},
  contextDeliveredKey: '',
};

/** @type {Map<string, string>} FS virtual legado (relativo → texto) */
const legadoVirtual = new Map([
  [PI_REL, piJsonl],
  [ARQ_CL, JSON.stringify(claudeLegado)],
  [ARQ_OC_LEG, JSON.stringify(opencodeLegado)],
  [`sidechats/${SC_PI}.json`, JSON.stringify(lateralPi)],
  ['sidechats/index.json', JSON.stringify({version: 1, mapping: {}})],
]);
const legadoCopia = new Map(legadoVirtual);

/** @type {Map<string, string>} descritores nativos vivos (`conversations/<nome>`) */
const conversasProprias = new Map([
  [`opencode-${U_OC}.json`, JSON.stringify(descritorPorte)],
]);
const hashPiAntes = sha(piJsonl);

/** @type {Array<{comando: string, args: any}>} */
const chamadas = [];
const estudoVirtual = new Map();
const lateralVirtual = new Map();
let estadoTexto = JSON.stringify({
  courseId: 'curso-b1', activeCourseId: 'curso-b1', session: PI_ABS,
  courseStates: {'curso-b1': {session: PI_ABS, sessions: [
    {path: PI_ABS, started: T(1), preview: 'Pi antigo'},
    {path: OC_ABS_PORTE, started: T(3), preview: 'Conversa do porte'},
  ]}},
  free: {
    activeId: 'livre-pi',
    sessions: {'livre-pi': {nativePath: `${DIR}/${PI_REL}`, engine: 'pi', draft: '', study: {title: '', xopp: ''}}},
    workspaces: {'livre-pi': {
      version: 2, id: 'livre-pi', title: 'Livre Pi antiga', draft: '', nativePath: `${DIR}/${PI_REL}`,
      materials: [], promotion: null, rev: 1, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z',
    }},
  },
  pdfs: [], study: {title: '', xopp: ''},
});

const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}},
]};

/** @param {string} metodo @param {string} rota @param {string | null} corpoTexto */
function tutorHttpFake(metodo, rota, corpoTexto) {
  /** @type {any} */
  let corpo = null;
  try { corpo = corpoTexto ? JSON.parse(corpoTexto) : null; } catch { corpo = null; }
  if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: (typeof corpo?.id === 'string' && corpo.id) || 'ses_fake_1'}}};
  if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: MODELOS_HTTP};
  if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}}};
  if (metodo === 'GET' && (rota.startsWith('/api/integration') || rota.startsWith('/api/command'))) return {status: 200, payload: {data: []}};
  if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
  if ((metodo === 'PUT' || metodo === 'DELETE') && rota.startsWith('/api/experimental/')) return {status: 204, payload: null};
  if (metodo === 'PUT' && rota.includes('/instructions/entries/')) return {status: 204, payload: null};
  if (rota.includes('/message')) return {status: 200, payload: {data: []}};
  if (metodo === 'POST' && rota.endsWith('/prompt')) return {status: 200, payload: {data: {type: 'user', id: 'msg_corte'}}};
  if (metodo === 'POST' && (rota.endsWith('/model') || rota.includes('/interrupt'))) return {status: 204, payload: null};
  if (/^\/api\/session\/[^/]+$/.test(rota)) return {status: 404, payload: {_tag: 'SessionNotFound'}};
  return {status: 404, payload: null};
}

globalThis.window = globalThis;
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    chamadas.push({comando, args});
    if (comando === 'casca_config') {
      return {dir: DIR, platform: 'darwin', estadoJson: estadoTexto, pdf: null, medir: false,
        tutorFake: true, tutorReal: false, tutorBinario: '/fake/opencode', capturarDisponivel: true, systemLocale: 'pt-BR'};
    }
    if (comando === 'casca_gravar_estado') { estadoTexto = String(args?.estadoJson || '{}'); return undefined; }
    if (comando === 'casca_config_ler') {
      return {existe: true, vault_existe: false, config: {
        vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
        courses: [{id: 'curso-b1', name: 'Cálculo', path: '/tmp/curso-b1'}],
        hiddenCourses: [], desk: {panels: []},
      }};
    }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_pasta_conversa') return `${DIR}/runtime/opencode-workspaces/${String(args.id || '')}`;
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_tutor_http') return tutorHttpFake(String(args.metodo || ''), String(args.rota || ''), args.corpo ?? null);
    if (comando === 'casca_estudo_ler') return estudoVirtual.get(String(args.nome || '')) ?? null;
    if (comando === 'casca_estudo_gravar') { estudoVirtual.set(String(args.nome || ''), String(args.texto || '')); return undefined; }
    if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa: lateralVirtual, base: DIR});
    if (comando === 'casca_conversa_ler') return conversasProprias.get(String(args.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      conversasProprias.set(String(args.nome || ''), String(args.texto || ''));
      return `${DIR}/conversations/${String(args.nome || '')}`;
    }
    if (comando === 'casca_conversa_turno_ler') return null;
    if (comando === 'casca_conversa_turno_remover') return false;
    if (comando === 'casca_legado_listar') {
      return [...legadoVirtual.keys()].filter((rel) => rel.startsWith(`${args.pasta}/`)).sort();
    }
    if (comando === 'casca_legado_ler') return legadoVirtual.get(String(args.relativo || '')) ?? null;
    if (comando === 'casca_legado_ler_base64') {
      const texto = legadoVirtual.get(String(args.relativo || ''));
      return texto === undefined ? null : Buffer.from(texto, 'utf8').toString('base64');
    }
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs?corte-pi-antigo');
const desk = /** @type {any} */ (globalThis.window).desk;

const leuPiAntigo = () => chamadas.some(({comando, args}) => (
  (comando === 'casca_legado_ler' || comando === 'casca_legado_ler_base64' || comando === 'casca_conversa_ler')
  && String(args?.relativo || args?.nome || '').includes('pi-1700000000000.jsonl')));

test('shim: boot não retoma .jsonl Pi antigo, lista sem engine pi, abrir legado pi recusa', async () => {
  await desk.init();
  const estado = JSON.parse(estadoTexto);
  assert.notEqual(estado.session, PI_ABS, 'sessão corrente .jsonl Pi antiga não é retomada');
  assert.match(String(estado.session), /\/conversations\/opencode-[0-9a-f-]{36}\.json$/,
    `boot troca a corrente por sessão nativa nova: ${estado.session}`);
  assert.ok(!(estado.courseStates['curso-b1']?.sessions || []).some((/** @type {any} */ s) => String(s.path).includes('pi-1700000000000.jsonl')),
    'lista persistida do curso não guarda o .jsonl pi antigo');

  const biblioteca = await desk.libraryChats();
  assert.ok(biblioteca.some((/** @type {any} */ l) => l.title === 'O que é fração?' && l.engine === 'claude'), 'claude legado segue listado');
  assert.ok(biblioteca.some((/** @type {any} */ l) => l.title === 'Equações do 1º grau' && l.engine === 'opencode'), 'opencode legado segue listado');
  assert.ok(!biblioteca.some((/** @type {any} */ l) => l.engine === 'pi' || /pi-\d+\.jsonl/.test(String(l.session || l.path || '')) || l.title === 'SEGREDO-PI-EXPLIQUE-DERIVADA'),
    `biblioteca sem Pi antigo: ${JSON.stringify(biblioteca.map((/** @type {any} */ l) => [l.title, l.engine]))}`);

  const seletor = await desk.conversations();
  assert.ok(!seletor.some((/** @type {any} */ l) => l.engine === 'pi'
    || String(l.path || l.id || '').includes(PI_REL)
    || /legado:.*\.jsonl/.test(String(l.path || l.id || ''))),
  `seletor sem sessão pi/.jsonl: ${JSON.stringify(seletor.map((/** @type {any} */ l) => [l.path, l.engine]))}`);
  assert.ok(seletor.some((/** @type {any} */ l) => String(l.path || '').includes('claude-')), 'claude legado no seletor');

  assert.equal(leuPiAntigo(), false, 'nenhum .jsonl pi antigo foi lido para listar/bootar');

  const antesOpen = chamadas.length;
  await assert.rejects(() => desk.openSession(`legado:${PI_REL}`), /Conversa legada inválida/,
    'token legado de .jsonl pi antigo é recusado');
  await assert.rejects(() => desk.openSession(PI_ABS), /err\.session\.notFound/,
    'abrir caminho .jsonl pi antigo recusa');
  assert.equal(chamadas.slice(antesOpen).some(({comando, args}) => (comando === 'casca_legado_ler' || comando === 'casca_conversa_ler')
    && String(args?.relativo || args?.nome || '').includes('pi-1700000000000.jsonl')), false,
  'recusas não leem o .jsonl');
});

test('shim: handoff ("continua de") não usa .jsonl Pi antigo como origem nem transcript', async () => {
  await desk.openSession(OC_ABS_PORTE);
  const antes = chamadas.length;
  const carga = await desk.newSession({engine: 'opencode', carryFrom: PI_ABS});
  const nomeNovo = String(carga?.session || '').split('/').pop() || '';
  assert.match(nomeNovo, /^opencode-[0-9a-f-]{36}\.json$/);
  const novo = JSON.parse(conversasProprias.get(nomeNovo) || '{}');
  assert.equal(novo.origin, undefined, 'handoff não aponta origem para .jsonl pi antigo');
  assert.equal(novo.handoff, undefined, 'handoff não grava digest de .jsonl pi antigo');
  assert.equal(novo.importedTranscript, undefined);
  assert.equal(chamadas.slice(antes).some(({comando, args}) => (comando === 'casca_legado_ler' || comando === 'casca_conversa_ler')
    && String(args?.relativo || args?.nome || '').includes('pi-1700000000000.jsonl')), false,
  'handoff não lê o .jsonl pi antigo');
});

test('shim: lateral legado pi antigo não abre (claude legado segue somente leitura)', async () => {
  await desk.openSession(`legado:${ARQ_CL}`);
  await assert.rejects(() => desk.sidechatRead({id: SC_PI}), (/** @type {any} */ erro) => {
    assert.deepEqual(parseMessage(erro.message), {key: 'err.sidechat.notFound', args: {}});
    return true;
  }, 'lateral pi legado não é reconhecido');
  const claudeLateral = chamadas.some(({comando, args}) => comando === 'casca_legado_ler'
    && String(args?.relativo || '').includes('claude-'));
  assert.equal(claudeLateral, true, 'leitura de legado claude continua viva');
  assert.equal(lerLateralPi(), null, 'lateral pi legado não foi adotado na loja própria');
});

function lerLateralPi() {
  return lateralVirtual.get(`sidechats/${SC_PI}.json`) ?? null;
}

test('shim: desligar .jsonl pi antigo não tocou nenhum arquivo legado (hash idêntico)', async () => {
  assert.equal(sha(String(legadoVirtual.get(PI_REL))), hashPiAntes, '.jsonl pi antigo byte a byte idêntico');
  assert.deepEqual(legadoVirtual, legadoCopia, 'todo o legado virtual intacto');
});

test('shim: free-session com nativePath .jsonl pi antigo não vira ativa nem aparece', async () => {
  const dados = await desk.switchCourse('mesa-free');
  const linhas = Array.isArray(dados?.sessions) ? dados.sessions : [];
  assert.ok(!linhas.some((/** @type {any} */ l) => l.engine === 'pi' || String(l.path || '').includes('.jsonl')),
    `sessões Livre sem Pi antigo: ${JSON.stringify(linhas)}`);
  const seletor = await desk.conversations();
  assert.ok(!seletor.some((/** @type {any} */ l) => l.engine === 'pi' || String(l.path || '').includes('.jsonl')));
});

test('busca: .jsonl Pi antigo não é indexado nem lido (sem kind pi)', async (t) => {
  const fx = montarFixtureBusca();
  t.after(() => fx.limpar());
  const piFile = `${fx.runtime}/${PI_REL}`;
  const {mkdirSync, writeFileSync} = await import('node:fs');
  const {dirname} = await import('node:path');
  mkdirSync(dirname(piFile), {recursive: true});
  writeFileSync(piFile, piJsonl);
  fx.estadoInicial.free.workspaces['livre-pi'] = {
    version: 2, id: 'livre-pi', title: 'Livre Pi antiga busca', draft: '', nativePath: piFile,
    materials: [], promotion: null, rev: 1, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z',
  };
  fx.estadoInicial.free.sessions['livre-pi'] = {nativePath: piFile, engine: 'pi', draft: '', study: {title: '', xopp: ''}};
  const casca = await subirCascaBusca(fx, 'corte-pi-antigo-busca');
  await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'SEGREDO-PI-EXPLIQUE-DERIVADA', scope: {sources: ['conversa']}, limit: 20});
  assert.ok(!busca.hits.some((/** @type {any} */ h) => h.kind === 'pi' || h.fileName === 'pi-1700000000000.jsonl'),
    `busca sem hit pi: ${JSON.stringify(busca.hits.map((/** @type {any} */ h) => [h.kind, h.fileName]))}`);
  assert.equal(casca.chamadasComArgs.some(({comando, args}) => (comando === 'casca_legado_ler' || comando === 'casca_legado_ler_base64')
    && String(args?.relativo || '').includes('pi-1700000000000.jsonl')), false,
  'busca não lê o .jsonl pi antigo');
  const livresPi = await casca.desk.studySearch({query: 'Livre Pi antiga busca', scope: {sources: ['livre']}, limit: 20});
  assert.ok(!livresPi.hits.some((/** @type {any} */ h) => h.source === 'livre' && String(h.title || '').includes('Livre Pi antiga busca')),
    'free-session com nativePath .jsonl pi antigo não vira candidato de busca');
  const duplicata = await casca.desk.studySearch({query: 'Integração por partes', scope: {sources: ['conversa']}, limit: 20});
  assert.ok(!duplicata.hits.some((/** @type {any} */ h) => h.kind === 'pi'), 'sem candidato pi duplicando a conversa nativa');
});
