// @ts-check
/* Leitor de conversas legadas da 1.5.3: a migração copiou `conversations/`,
   `sidechats/` e `activities/` para a raiz de `Summa Nativo/`, mas o porte só
   lia as lojas próprias (`estudo/tutor-sessoes.json`, `sidechats.json`,
   `activities.json`) — histórico legado invisível (lacuna [~] da PARIDADE).
   Este teste sobe o shim-boot real sobre um invoke fake que serve comandos
   `casca_legado_*` de um FS virtual sintético no layout real da fiel
   (descritores claude/opencode, anexo por conteúdo, sidechat com envelope de
   contexto, activity com doc+estado, descritor corrompido registrado; o
   `.jsonl` do Pi antigo fica no disco e não é listado/lido: cortado o Lucas
   18/12) e prova listar → abrir → lateral → atividades, isolamento por
   matéria/Livre, e legados + lojas do porte intactos. Falha sem o leitor
   (nada legado aparece); passa com ele. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analisarDescritorLateral, analisarDescritorNativo, montarAtividadesLegadas,
} from '../casca-real/leitor-legado.mjs';
import {tratarComandoLateral} from './ajuda-loja-lateral.mjs';
import {parseMessage} from '../casca-real/src/i18n.mjs';
import {normalizarSpecAtividade, sha256HexTexto} from '../casca-real/cartao-atividades-shim.mjs';

const U_CLAUDE = '11111111-1111-4111-8111-111111111111';
const U_OPENCODE = '22222222-2222-4222-8222-222222222222';
const U_CORROMPIDO = '33333333-3333-4333-8333-333333333333';
const U_LIVRE = '44444444-4444-4444-8444-444444444444';
const SC_BOM = '55555555-5555-4555-8555-555555555555';
const SC_CORROMPIDO = '66666666-6666-4666-8666-666666666666';
const SHA_ANEXO = 'a'.repeat(64);
const BASE_ANTIGA = '/pasta-antiga-da-1.5.3';
const T = (s) => 1700000000000 + s * 1000;

const arquivoClaude = `conversations/claude-${U_CLAUDE}.json`;
const arquivoOpenCode = `conversations/opencode-${U_OPENCODE}.json`;
const arquivoCorrompido = `conversations/claude-${U_CORROMPIDO}.json`;
const arquivoLivre = `conversations/opencode-${U_LIVRE}.json`;
const arquivoPi = 'conversations/pi-7.jsonl';
const caminhoAbs = (rel) => `${BASE_ANTIGA}/${rel}`;

const descritorClaude = {
  schemaVersion: 1, engine: 'claude', id: U_CLAUDE, nativeSessionId: U_CLAUDE,
  nativeEstablished: true, courseId: 'curso-b1', started: T(1),
  preview: 'O que é fração?', model: 'claude-sonnet-4',
  messages: [
    {role: 'user', timestamp: T(1), content: [
      {type: 'text', text: 'O que é fração?'},
      {type: 'image', attachment: `${SHA_ANEXO}.png`, mimeType: 'image/png', bytes: 7},
    ]},
    {role: 'assistant', timestamp: T(2), model: 'claude-sonnet-4', content: [
      {type: 'text', text: 'Fração é parte do todo.'},
      {type: 'toolCall', id: 'call1', name: 'criar_atividade', arguments: {titulo: 'Frações'}},
    ]},
    {role: 'toolResult', toolCallId: 'call1', content: [{type: 'text', text: 'atividade criada'}]},
  ],
};
const descritorOpenCode = {
  schemaVersion: 1, engine: 'opencode', id: U_OPENCODE, nativeSessionId: 'ses_legado_opencode1',
  nativeEstablished: true, courseId: 'curso-b1', started: T(2), preview: 'Equações do 1º grau',
  messages: [
    {role: 'user', content: [{type: 'text', text: 'Monte a equação'}]},
    {role: 'assistant', content: [{type: 'text', text: 'x + 3 = 10, então x = 7.'}]},
  ],
};
const descritorLivre = {
  schemaVersion: 1, engine: 'opencode', id: U_LIVRE, nativeSessionId: 'ses_legado_livre1',
  nativeEstablished: true, courseId: 'mesa-free', started: T(5), preview: 'Pergunta livre antiga',
  messages: [{role: 'user', content: [{type: 'text', text: 'Dúvida solta'}]}],
};
const piJsonl = [
  JSON.stringify({type: 'session', version: 3, id: 'pi-sess-1', timestamp: '2023-11-14T22:13:23.000Z', cwd: '/antigo'}),
  JSON.stringify({message: {role: 'user', content: [{type: 'text', text: 'Explique derivada'}]}}),
  '{linha corrompida do jsonl',
  JSON.stringify({message: {role: 'assistant', content: [
    {type: 'thinking', text: 'pensando'}, {type: 'text', text: 'Derivada é taxa de variação.'}]}}),
  '',
].join('\n');

const descritorLateralDisco = {
  schemaVersion: 1, id: `sc-${SC_BOM}`, engine: 'opencode',
  mainSession: caminhoAbs(arquivoClaude), courseId: 'curso-b1',
  createdAt: T(3), updatedAt: T(4), draft: 'rascunho lateral',
  messages: [
    {role: 'user', content: [{type: 'text', text: '[Contexto do chat lateral]\ndigest da conversa\n[Fim do contexto do chat lateral]\n\nMe ajude com fração'}]},
    {role: 'assistant', content: [{type: 'text', text: 'Claro, vamos por partes.'}]},
  ],
  context: {mainSession: caminhoAbs(arquivoClaude), refs: [], study: {title: '', xopp: ''}, at: T(3), digest: 'd', key: 'k'},
  contextDeliveredKey: '',
  claude: `${BASE_ANTIGA}/conversations/opencode-${SC_BOM}.json`,
  delivery: null,
};
const specAtividade = {
  title: 'Contador de frações', objective: 'Representar frações', alternativeMarkdown: 'sem applet',
  html: '<p>1/2</p>', css: '', js: '', katex: false,
};
const HASH_ATIVIDADE = 'sha256:' + sha256HexTexto(JSON.stringify(normalizarSpecAtividade(specAtividade)));
const indiceAtividade = {
  schema: 1, conversationId: caminhoAbs(arquivoClaude),
  portableId: `rel:${arquivoClaude}`,
  items: [{id: 'act-fracao1', version: 1, hash: HASH_ATIVIDADE, conversationId: caminhoAbs(arquivoClaude),
    generation: 1, toolCallId: 'call1', callRef: '', kind: 'activity', title: 'Contador de frações',
    objective: 'Representar frações', createdAt: T(3), bytes: 10, katex: false}],
};
const docAtividade = {schema: 1, hash: HASH_ATIVIDADE, spec: specAtividade};
const DIR_ATIVIDADE = 'b'.repeat(24);
const U_PORTE = '99999999-9999-4999-8999-999999999999';
const CAMINHO_PORTE = `/tmp/casca-teste-legado/conversations/opencode-${U_PORTE}.json`;
const descritorPorte = {
  schemaVersion: 1, engine: 'opencode', id: U_PORTE, nativeSessionId: 'ses_local_1',
  nativeEstablished: true, courseId: 'curso-b1', started: T(10), preview: 'Porte atual',
  messages: [],
};
const estadoPorte = {
  courseId: 'curso-b1', activeCourseId: 'curso-b1', session: CAMINHO_PORTE,
  courseStates: {'curso-b1': {session: CAMINHO_PORTE, sessions: [
    {path: CAMINHO_PORTE, started: T(10), preview: 'Porte atual'},
  ]}},
};

/** @type {Map<string, string>} FS virtual legado (relativo → texto) */
const legadoVirtual = new Map([
  [arquivoClaude, JSON.stringify(descritorClaude)],
  [arquivoOpenCode, JSON.stringify(descritorOpenCode)],
  [arquivoCorrompido, '{isto não é json'],
  [arquivoLivre, JSON.stringify(descritorLivre)],
  [arquivoPi, piJsonl],
  [`conversations/attachments/claude-${U_CLAUDE}/${SHA_ANEXO}.png`, 'PNGDATA'],
  ['sidechats/index.json', JSON.stringify({version: 1, mapping: {
    [caminhoAbs(arquivoClaude)]: `sc-${SC_BOM}`,
    [caminhoAbs(arquivoOpenCode)]: `sc-${SC_CORROMPIDO}`,
  }})],
  [`sidechats/sc-${SC_BOM}.json`, JSON.stringify(descritorLateralDisco)],
  [`sidechats/sc-${SC_CORROMPIDO}.json`, '{"schemaVersion": 99}'],
  [`activities/${DIR_ATIVIDADE}/index.json`, JSON.stringify(indiceAtividade)],
  [`activities/${DIR_ATIVIDADE}/docs/act-fracao1-v1.json`, JSON.stringify(docAtividade)],
  [`activities/${DIR_ATIVIDADE}/state.json`, JSON.stringify({schema: 1, items: {
    [`act-fracao1@1@${HASH_ATIVIDADE}`]: {state: {values: {n: 3}, attempt: null}, updatedAt: T(4)},
  }})],
  ['estado.json', JSON.stringify({courseStates: {'curso-b1': {sessions: [
    {path: caminhoAbs(arquivoPi), started: T(3), preview: ''},
    {path: caminhoAbs(arquivoCorrompido), started: T(4), preview: ''},
  ]}}})],
]);
const legadoCopia = new Map(legadoVirtual);

/* ---- unidade do leitor puro ---- */

test('leitor: descritor válido passa e corrompido/estrangeiro vira null', () => {
  const bom = analisarDescritorNativo(JSON.stringify(descritorClaude), arquivoClaude);
  assert.equal(bom?.courseId, 'curso-b1');
  assert.equal(bom?.messages.length, 3);
  assert.equal(analisarDescritorNativo('{não json', arquivoCorrompido), null);
  assert.equal(analisarDescritorNativo(JSON.stringify(descritorClaude), arquivoOpenCode), null,
    'motor do nome manda: claude em nome opencode não passa');
});

test('leitor: lateral em disco troca `claude` por nativePath e corrompido vira null', () => {
  const lateral = analisarDescritorLateral(JSON.stringify(descritorLateralDisco), `sc-${SC_BOM}`);
  assert.equal(lateral?.nativePath, `${BASE_ANTIGA}/conversations/opencode-${SC_BOM}.json`);
  assert.equal(lateral?.claude, undefined);
  assert.equal(analisarDescritorLateral('{"schemaVersion": 99}', `sc-${SC_CORROMPIDO}`), null);
});

test('leitor: atividades montam item do porte com spec e estado da conversa legada', () => {
  const {items, states} = montarAtividadesLegadas(legadoVirtual);
  assert.equal(items.length, 1);
  assert.equal(items[0].id, 'act-fracao1');
  assert.equal(items[0].conversationId, `legado:${arquivoClaude}`);
  assert.equal(items[0].spec.html, '<p>1/2</p>');
  assert.equal(states[`act-fracao1@1@${HASH_ATIVIDADE}`].values.n, 3);
});

/* ---- fiação no shim-boot (window.desk real, invoke fake) ---- */

/** @type {Map<string, string>} lojas próprias do porte (`estudo/*.json`) */
const estudoVirtual = new Map([
  /* Arquivo antigo do porte: fica parado (sem escrita de leitura) e não é a
     fonte da conversa principal (que vive em estado + descritor). */
  ['tutor-sessoes.json', JSON.stringify({
    counter: 1, current: 'ses_local_1',
    sessions: [{id: 'ses_local_1', path: 'tutor/ses_local_1', label: 'Conversa 1',
      preview: 'Porte atual', started: T(10), engine: 'opencode', origin: 'mesa', model: ''}],
    selecao: null, resumos: {},
  })],
  ['activities.json', JSON.stringify({
    items: [{id: 'act-porte1', version: 1, hash: 'sha256:porte', conversationId: CAMINHO_PORTE,
      generation: 1, courseId: 'curso-b1', toolCallId: '', createdAt: T(9),
      spec: {title: 'Atividade do porte', objective: '', alternativeMarkdown: 'x',
        html: '<p>porte</p>', css: '', js: '', katex: false}}],
    states: {},
    generations: {},
  })],
]);

/** @type {Map<string, string>} loja lateral viva do porte (`sidechats/`) */
const lateralVirtual = new Map([
  ['sidechats/index.json', JSON.stringify({version: 1, mapping: {[CAMINHO_PORTE]: 'sc-77777777-7777-4777-8777-777777777777'}})],
  ['sidechats/sc-77777777-7777-4777-8777-777777777777.json', JSON.stringify({
    schemaVersion: 1, id: 'sc-77777777-7777-4777-8777-777777777777', engine: 'opencode', courseId: 'curso-b1',
    mainSession: CAMINHO_PORTE, createdAt: T(9), updatedAt: T(9), draft: '',
    messages: [{role: 'assistant', content: [{type: 'text', text: 'lateral do porte'}]}],
    context: {mainSession: CAMINHO_PORTE, refs: [], study: {title: '', xopp: ''}, at: T(9), digest: '', key: ''},
    contextDeliveredKey: '', claude: '/tmp/casca-teste-legado/conversations/opencode-cccccccc-cccc-4ccc-8ccc-cccccccccccc.json', delivery: null,
  })],
]);
const lateralCopia = new Map(lateralVirtual);

globalThis.window = globalThis;
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-legado', estadoJson: JSON.stringify(estadoPorte), pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
    }
    if (comando === 'casca_gravar_estado') return undefined;
    if (comando === 'casca_conversa_ler') {
      return String(args?.nome || '') === `opencode-${U_PORTE}.json` ? JSON.stringify(descritorPorte) : null;
    }
    if (comando === 'casca_conversa_gravar') return `/tmp/casca-teste-legado/conversations/${String(args?.nome || '')}`;
    if (comando === 'casca_conversa_turno_ler') return null;
    if (comando === 'casca_conversa_turno_remover') return false;
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_estudo_ler') return estudoVirtual.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { estudoVirtual.set(args.nome, args.texto); return undefined; }
    if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa: lateralVirtual});
    if (comando === 'casca_legado_listar') {
      return [...legadoVirtual.keys()].filter((rel) => rel.startsWith(`${args.pasta}/`)).sort();
    }
    if (comando === 'casca_legado_ler') return legadoVirtual.get(args.relativo) ?? null;
    if (comando === 'casca_legado_ler_base64') {
      const texto = legadoVirtual.get(args.relativo);
      return texto === undefined ? null : Buffer.from(texto, 'utf8').toString('base64');
    }
    if (comando === 'casca_atividade_loja_ler_index') {
      return legadoVirtual.get(`activities/${args.pasta}/index.json`) ?? null;
    }
    if (comando === 'casca_atividade_loja_ler_state') {
      return legadoVirtual.get(`activities/${args.pasta}/state.json`) ?? null;
    }
    if (comando === 'casca_atividade_loja_ler_doc') {
      return legadoVirtual.get(`activities/${args.pasta}/docs/${args.id}-v${args.versao}.json`) ?? null;
    }
    if (comando === 'casca_atividade_loja_listar_pastas') {
      return [...new Set([...legadoVirtual.keys()]
        .filter((rel) => rel.startsWith('activities/'))
        .map((rel) => rel.split('/')[1]))].sort();
    }
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;
/** @type {Map<string, string>} retrato das lojas do porte logo após o boot */
const estudoAposBoot = new Map(estudoVirtual);
const pronto = desk.init();

/** @param {Record<string, any>[]} linhas @param {string} titulo */
function linhaPorTitulo(linhas, titulo) {
  return linhas.find((l) => l.title === titulo);
}

test('biblioteca: lista legado (claude/opencode/livre/corrompido) junto do porte, na ordem fiel; Pi antigo fora', async () => {
  await pronto;
  const linhas = await desk.libraryChats();
  assert.ok(linhas.some((l) => l.title === 'Porte atual'), 'sessão do porte continua');
  const claude = linhaPorTitulo(linhas, 'O que é fração?');
  assert.equal(claude?.engine, 'claude');
  assert.equal(claude?.courseId, 'curso-b1');
  const opencode = linhaPorTitulo(linhas, 'Equações do 1º grau');
  assert.equal(opencode?.engine, 'opencode');
  assert.equal(linhas.some((l) => l.engine === 'pi' || l.title === 'Explique derivada'), false,
    'Pi antigo (.jsonl) cortado não aparece na biblioteca');
  const livre = linhaPorTitulo(linhas, 'Pergunta livre antiga');
  assert.equal(livre?.courseId, 'mesa-free');
  const corrompida = linhas.find((l) => l.preview === 'Sessão indisponível — arquivo preservado');
  assert.ok(corrompida, 'descritor corrompido registrado lista como indisponível, sem quebrar a lista');
  const ats = linhas.filter((l) => !l.favorite).map((l) => l.at);
  assert.deepEqual(ats, [...ats].sort((a, b) => b - a), 'mais recentes primeiro');
});

test('seletor de histórico: só as conversas da matéria corrente (porte + legado), Livre fora', async () => {
  await pronto;
  const lista = await desk.conversations();
  const titulos = lista.map((l) => l.title || l.label);
  assert.ok(titulos.includes('O que é fração?'), `claude legado na matéria: ${JSON.stringify(titulos)}`);
  assert.equal(lista.some((l) => l.engine === 'pi' || String(l.path || '').includes('pi-7.jsonl')), false, 'pi antigo fora da matéria');
  assert.ok(!titulos.some((t) => String(t).includes('Pergunta livre antiga')), 'livre não vaza para a matéria');
  assert.ok(lista.some((l) => l.path === CAMINHO_PORTE), 'sessão do porte (descritor) continua no seletor');
  assert.ok(!lista.some((l) => String(l.path || '').startsWith('tutor/')), 'nada de caminho tutor/ na loja viva');
});

test('abrir legado: mensagens na ordem, imagem do anexo resolvida, toolCall/toolResult fiéis', async () => {
  await pronto;
  const linhas = await desk.libraryChats();
  const alvo = linhaPorTitulo(linhas, 'O que é fração?');
  const carga = await desk.libraryChatOpen(alvo.id);
  assert.equal(carga.session, `legado:${arquivoClaude}`);
  assert.equal(carga.engine, 'claude');
  assert.equal(carga.messages.length, 3);
  assert.equal(carga.messages[0].content[0].text, 'O que é fração?');
  const imagem = carga.messages[0].content.find((p) => p.type === 'image');
  assert.equal(imagem?.data, Buffer.from('PNGDATA', 'utf8').toString('base64'));
  assert.equal(imagem?.mimeType, 'image/png');
  const chamada = carga.messages[1].content.find((p) => p.type === 'toolCall');
  assert.equal(chamada?.name, 'criar_atividade');
  assert.equal(carga.messages[2].role, 'toolResult');
  assert.equal(carga.messages[2].content[0].text, 'atividade criada');
});

test('abrir Pi legado pelo seletor: token .jsonl Pi antigo é recusado (cortado 18/12)', async () => {
  await assert.rejects(() => desk.openSession(`legado:${arquivoPi}`), /Conversa legada inválida/);
});

test('enviar numa conversa legada aberta é recusado como somente leitura (não vai ao tutor do porte)', async () => {
  await desk.openSession(`legado:${arquivoClaude}`);
  await assert.rejects(desk.prompt({text: 'continua?'}), /legacyReadOnly/);
});

test('sidechat histórico: abre o lateral da conversa legada sem o envelope; corrompido recusa', async () => {
  await desk.openSession(`legado:${arquivoClaude}`);
  const carga = await desk.sidechatRead({id: `sc-${SC_BOM}`});
  assert.equal(carga.id, `sc-${SC_BOM}`);
  assert.equal(carga.messages.length, 2);
  assert.equal(carga.messages[0].content[0].text, 'Me ajude com fração');
  assert.equal(carga.messages[1].content[0].text, 'Claro, vamos por partes.');
  await assert.rejects(desk.sidechatRead({id: `sc-${SC_CORROMPIDO}`}), (/** @type {any} */ erro) => {
    /* Fiel `sidechat-manager.cjs:146` + `pt-BR.json:1037`: uiMsg('err.sidechat.notFound'). */
    assert.deepEqual(parseMessage(erro.message), {key: 'err.sidechat.notFound', args: {}});
    return true;
  });
});

test('activities históricas: lista e lê a atividade da conversa legada com o estado salvo', async () => {
  await desk.openSession(`legado:${arquivoClaude}`);
  const {items} = await desk.activityList();
  const item = items.find((i) => i.id === 'act-fracao1');
  assert.ok(item, `atividade legada listada: ${JSON.stringify(items.map((i) => i.id))}`);
  assert.equal(item.title, 'Contador de frações');
  const escopo = await desk.activityScope();
  const lida = await desk.activityRead({id: 'act-fracao1', version: 1, scopeRef: escopo.scopeRef});
  assert.equal(lida.spec.html, '<p>1/2</p>');
  const estado = await desk.activityStateGet({id: 'act-fracao1', version: 1, hash: HASH_ATIVIDADE, scopeRef: escopo.scopeRef});
  assert.equal(estado.state.values.n, 3);
});

test('integridade: arquivos legados byte a byte e lojas do porte sem escrita de leitura', async () => {
  assert.deepEqual(legadoVirtual, legadoCopia, 'nenhum arquivo legado foi alterado');
  assert.deepEqual(lateralVirtual, lateralCopia, 'loja lateral em sidechats/ intacta');
  for (const nome of ['tutor-sessoes.json', 'activities.json']) {
    assert.equal(estudoVirtual.get(nome), estudoAposBoot.get(nome), `${nome} intacto`);
  }
});

test('bloco embutido do casca.html: leitor legado presente e lista sem ReferenceError', async () => {
  const {readFileSync} = await import('node:fs');
  const {dirname, join} = await import('node:path');
  const {fileURLToPath} = await import('node:url');
  const vm = await import('node:vm');
  const raizPort = dirname(dirname(fileURLToPath(import.meta.url)));
  const html = readFileSync(join(raizPort, 'casca.html'), 'utf8').replace(/\r\n/g, '\n');
  const inicio = html.indexOf('<script>\n/* Shim');
  const bloco = html.slice(html.indexOf('>', inicio) + 1, html.indexOf('\n</script>', inicio));
  assert.match(bloco, /casca_legado_listar/, 'host legado embutido no bloco do WKWebView');
  const contexto = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    TextEncoder, URL, URLSearchParams, crypto: globalThis.crypto,
    navigator: {platform: 'MacIntel', userAgent: 'teste-legado'},
    location: {href: 'tauri://localhost/casca.html?tema=claro', search: '?tema=claro'},
  };
  contexto.window = contexto;
  contexto.globalThis = contexto;
  contexto.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_config') return {dir: '/tmp/casca-teste-legado-bloco', estadoJson: null, pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_estudo_ler') return estudoVirtual.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudoVirtual.set(args.nome, args.texto); return undefined; }
      if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa: lateralVirtual});
      if (comando === 'casca_legado_listar') return [...legadoVirtual.keys()].filter((rel) => rel.startsWith(`${args.pasta}/`)).sort();
      if (comando === 'casca_legado_ler') return legadoVirtual.get(args.relativo) ?? null;
      if (comando === 'casca_legado_ler_base64') {
        const texto = legadoVirtual.get(args.relativo);
        return texto === undefined ? null : Buffer.from(texto, 'utf8').toString('base64');
      }
      return undefined;
    },
  };
  vm.createContext(contexto);
  vm.runInContext(bloco, contexto, {filename: 'bloco-legado.js', timeout: 20000});
  const linhas = await contexto.window.desk.libraryChats();
  assert.ok(linhas.some((l) => l.title === 'O que é fração?'), 'bloco embutido lista o legado');
});
