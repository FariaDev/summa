// @ts-check
/* Conversa antiga do opencode retomada pelo shim-boot (`adotarConversaLegadaOpencode`):
   o descritor é copiado para `conversations/opencode-<uuid>.json` da loja viva,
   mas a atividade continua na MESMA pasta original `activities/<sha256(rel:…)[0:24]>/`
   — antes pelo token `legado:<rel>`, depois pelo caminho adotado; nenhuma pasta
   nova em `activities/` e o estado é gravado na pasta original. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {normalizarSpecAtividade, sha256HexTexto} from '../casca-real/cartao-atividades-shim.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';

const T = (/** @type {number} */ s) => 1700000000000 + s * 1000;
const DIR = '/tmp/casca-atividades-legado-lugar-adocao-boot';
const CURSO = 'curso-b1';
const U_BASE = 'b0000000-0000-4000-8000-000000000001';
const U_LEGADO = '22222222-2222-4222-8222-222222222222';
const NOME_LEGADO = `opencode-${U_LEGADO}.json`;
const REL_LEGADO = `conversations/${NOME_LEGADO}`;
const TOKEN = `legado:${REL_LEGADO}`;
const ABS = `${DIR}/${REL_LEGADO}`;
const CAMINHO_BASE = `${DIR}/conversations/opencode-${U_BASE}.json`;
const SPEC = {
  title: 'Contador legado', objective: 'Revisar o contador', alternativeMarkdown: 'some',
  html: '<p>legado A</p>', css: '', js: '',
};
const HASH = 'sha256:' + sha256HexTexto(JSON.stringify(normalizarSpecAtividade(SPEC)));

const descritorLegado = {
  schemaVersion: 1, engine: 'opencode', id: U_LEGADO, nativeSessionId: 'ses_legado_opencode1',
  nativeEstablished: true, courseId: CURSO, started: T(2), preview: 'Conversa antiga opencode',
  messages: [{role: 'user', content: [{type: 'text', text: 'Fala antiga'}]}],
};

let estadoVirtualTexto = JSON.stringify({
  courseId: CURSO, activeCourseId: CURSO, session: CAMINHO_BASE,
  courseStates: {[CURSO]: {session: CAMINHO_BASE, sessions: [{path: CAMINHO_BASE, started: T(1), preview: 'Base'}]}},
});
/** @type {Map<string, string>} */
const estudoVirtual = new Map();
/** @type {Map<string, string>} */
const legadoVirtual = new Map([[REL_LEGADO, JSON.stringify(descritorLegado)]]);
/** @type {Map<string, string>} */
const conversasVirtual = new Map([
  [`opencode-${U_BASE}.json`, JSON.stringify({
    schemaVersion: 1, engine: 'opencode', id: U_BASE, nativeSessionId: 'ses_local_1',
    nativeEstablished: true, courseId: CURSO, started: T(1), preview: 'Base', messages: [],
  })],
]);
const loja = criarLojaAtividadesFake({runtime: DIR});
const PASTA_CANONICA = sha256HexTexto(`rel:${REL_LEGADO}`).slice(0, 24);
const itemLegado = {
  id: 'act-adocao1', version: 1, hash: HASH, conversationId: ABS,
  generation: 1, toolCallId: 'call-adocao1', callRef: 'ref-adocao1', kind: 'activity',
  title: SPEC.title, objective: SPEC.objective, createdAt: T(3), bytes: 10, katex: false,
};
loja.arquivos.set(`activities/${PASTA_CANONICA}/index.json`, JSON.stringify({
  schema: 1, conversationId: ABS, portableId: `rel:${REL_LEGADO}`, items: [itemLegado],
}));
loja.arquivos.set(`activities/${PASTA_CANONICA}/docs/act-adocao1-v1.json`,
  JSON.stringify({schema: 1, hash: HASH, spec: normalizarSpecAtividade(SPEC)}));
loja.arquivos.set(`activities/${PASTA_CANONICA}/state.json`, JSON.stringify({
  schema: 1, items: {[`act-adocao1@1@${HASH}`]: {state: {values: {passo: 1}, attempt: null}, updatedAt: T(4)}},
}));
/** @type {Map<string, string>} */
const documentos = new Map();

/** @param {string} comando @param {Record<string, any>} args */
function executar(comando, args) {
  if (comando === 'casca_config') {
    return {
      dir: DIR, estadoJson: estadoVirtualTexto, pdf: null, medir: false,
      tutorFake: false, tutorReal: false, tutorBinario: '', tutorVersaoAntiga: '',
      capturarDisponivel: false, platform: 'macos',
    };
  }
  if (comando === 'casca_gravar_estado') { estadoVirtualTexto = String(args.estadoJson || '{}'); return undefined; }
  if (comando === 'casca_conversa_ler') return conversasVirtual.get(String(args.nome || '')) ?? null;
  if (comando === 'casca_conversa_gravar') {
    const nome = String(args.nome || '');
    conversasVirtual.set(nome, String(args.texto || ''));
    return `${DIR}/conversations/${nome}`;
  }
  if (comando === 'casca_conversa_remover') {
    const nome = String(args.nome || '');
    const descriptor = conversasVirtual.delete(nome);
    conversasVirtual.delete(`${nome}.turn`);
    return {descriptor, attachments: false};
  }
  if (comando === 'casca_conversa_turno_ler') return null;
  if (comando === 'casca_conversa_turno_remover') {
    return conversasVirtual.delete(`${String(args.nome || '')}.turn`);
  }
  if (comando === 'casca_legado_listar') {
    const pasta = String(args.pasta || '');
    return [...legadoVirtual.keys()].filter((rel) => rel.startsWith(`${pasta}/`)).sort();
  }
  if (comando === 'casca_legado_ler') return legadoVirtual.get(String(args.relativo || '')) ?? null;
  if (comando === 'casca_legado_ler_base64') {
    const texto = legadoVirtual.get(String(args.relativo || ''));
    return texto === undefined ? null : Buffer.from(texto, 'utf8').toString('base64');
  }
  if (comando === 'casca_config_ler') {
    return {
      existe: true, vault_existe: false,
      config: {
        vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
        courses: [{id: CURSO, name: 'Curso B1', path: '/tmp/curso-b1'}],
        hiddenCourses: [], desk: {panels: {}},
      },
    };
  }
  if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
  if (comando === 'casca_estudo_ler') return estudoVirtual.get(String(args.nome || '')) ?? null;
  if (comando === 'casca_estudo_gravar') { estudoVirtual.set(String(args.nome || ''), String(args.texto || '')); return undefined; }
  if (comando === 'casca_tutor_pasta_conversa') return `${DIR}/runtime/opencode-workspaces/${String(args.id || '')}`;
  if (comando === 'casca_atividade_doc_gravar') {
    documentos.set(`${args.id}-v${args.versao}`, String(args.html || ''));
    return null;
  }
  if (typeof comando === 'string' && comando.startsWith('casca_atividade_loja_')) {
    return loja.invoke(comando, args);
  }
  return undefined;
}

globalThis.window = globalThis;
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {Record<string, any>} */ args = {}) => executar(comando, args || {}),
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;
await desk.init();

test('adoção legada opencode: atividade continua na mesma pasta original e o estado grava ali', async () => {
  const carga = await desk.openSession(TOKEN);
  assert.equal(carga.session, ABS, 'a carga retomada devolve o caminho adotado como a 1.5.3');
  assert.ok(conversasVirtual.has(NOME_LEGADO), 'adotarConversaLegadaOpencode copiou o descritor para conversations/ da loja viva');
  const adotado = JSON.parse(String(conversasVirtual.get(NOME_LEGADO)));
  assert.equal(adotado.id, U_LEGADO);
  assert.equal(adotado.nativeSessionId, 'ses_legado_opencode1');

  const escopo = await desk.activityScope();
  assert.equal(escopo.conversationId, TOKEN, 'o escopo/UI continua com o token legado; a loja traduz para o caminho absoluto');
  const lista = await desk.activityList();
  assert.deepEqual(lista.items.map((/** @type {any} */ item) => item.id), ['act-adocao1'],
    'lista lê a pasta original activities/<sha256(rel:…)>/');
  assert.equal(lista.items[0].conversationId, ABS);
  const lida = await desk.activityRead({id: 'act-adocao1', version: 1, scopeRef: escopo.scopeRef});
  assert.equal(lida.spec.title, SPEC.title);
  const antes = await desk.activityStateGet({
    id: 'act-adocao1', version: 1, hash: HASH, scopeRef: escopo.scopeRef,
  });
  assert.deepEqual(antes.state, {values: {passo: 1}, attempt: null});

  const salvo = await desk.activityStateSave({
    id: 'act-adocao1', version: 1, hash: HASH, scopeRef: escopo.scopeRef,
    state: {values: {passo: 9}, attempt: null},
  });
  assert.equal(salvo.saved, true);
  assert.equal(typeof salvo.updatedAt, 'number');
  const pastas = [...new Set([...loja.arquivos.keys()]
    .filter((chave) => chave.startsWith('activities/')) .map((chave) => chave.split('/')[1]))].sort();
  assert.deepEqual(pastas, [PASTA_CANONICA], 'nenhuma pasta nova em activities/ antes ou depois da adoção');
  const estadoArquivo = JSON.parse(String(loja.arquivos.get(`activities/${PASTA_CANONICA}/state.json`)));
  assert.deepEqual(estadoArquivo.items[`act-adocao1@1@${HASH}`], {
    state: {values: {passo: 9}, attempt: null}, updatedAt: salvo.updatedAt,
  });
});
