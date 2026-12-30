// @ts-check
/* R2 (revisão geral B.11, P1): a biblioteca de conversas abria sempre
   vazia e editar fingia salvar — `libraryChats`, `libraryChatOpen` e
   `libraryChatUpdate` não existiam nos shims e o Proxy resolvia
   `undefined`. Aqui a fábrica (biblioteca-shim.mjs, espelho do host fiel
   `session-library-host.cjs` + `chat-library.cjs`) prova
   lista → abrir → editar → reler sobre fakes nomeados, com as validações
   fiéis (id `chat-<32hex>`, patch fechado, tetos, erro de gravação sobe);
   a segunda metade sobe o shim-boot inteiro (padrão do teste do R1) e
   prova os três métodos no `window.desk` real sobre um invoke fake que
   guarda `tutor-sessoes.json`/`chat-library.json` como o Rust. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {criarBiblioteca, identidadeBiblioteca} from '../casca-real/biblioteca-shim.mjs';
import {parseMessage} from '../casca-real/src/i18n.mjs';

/* ---- Fábrica com fakes nomeados ---- */

/**@type {Map<string, string>} */
const lojaFalsa = new Map();
let falhaGravacao = false;
/**@type {string[]} */
const aberturas = [];

const autorizadasFalsas = async () => [
  {session: 'tutor/ses_local_1', courseId: 'curso-b1', courseName: 'Estudo (B.1)', engine: 'opencode', preview: 'Como faço fração?', title: '', at: 1000, started: 1000, current: true},
  {session: 'tutor/ses_local_2', courseId: 'curso-b1', courseName: 'Estudo (B.1)', engine: 'desconhecido', preview: '', title: '  Revisão   semanal ', at: 2000, started: 2000, current: false},
  {session: 'tutor/ses_local_2', courseId: 'curso-b1', courseName: 'Estudo (B.1)', engine: 'opencode', preview: '', title: 'duplicada', at: 2000, started: 2000, current: false},
  {session: 'tutor/ses_livre_1', courseId: 'mesa-free', courseName: 'Livre', engine: 'claude', preview: 'Pergunta livre', title: '', at: 3000, started: 3000, current: false},
];

const biblioteca = criarBiblioteca({
  autorizadas: autorizadasFalsas,
  lerTextoRotulos: async () => lojaFalsa.get('chat-library.json') ?? null,
  gravarTextoRotulos: async (/** @type {string} */ texto) => {
    if (falhaGravacao) throw new Error('disco cheio (fake)');
    lojaFalsa.set('chat-library.json', texto);
  },
  abrirEntrada: async (/** @type {any} */ alvo) => {
    aberturas.push(alvo.session);
    return {session: alvo.session, messages: []};
  },
  idioma: () => 'pt-BR',
});

test('R2: libraryChats lista autorizadas deduplicadas, com título da prévia e sem vazar caminho', async () => {
  const linhas = await biblioteca.libraryChats();
  assert.equal(linhas.length, 3, 'a duplicada [curso,sessão] sai uma vez');
  for (const linha of linhas) {
    assert.match(linha.id, /^chat-[a-f0-9]{32}$/);
    assert.equal(linha.session, undefined, 'o renderer nunca vê o caminho');
    assert.equal(linha.path, undefined);
  }
  const idEsperado = (await identidadeBiblioteca('curso-b1', 'tutor/ses_local_1')).id;
  const primeira = linhas.find((l) => l.id === idEsperado);
  assert.equal(primeira.title, 'Como faço fração?', 'sem rótulo, o título cai para a prévia');
  assert.equal(primeira.current, true);
  const segunda = linhas.find((l) => l.preview === '');
  assert.equal(segunda.title, ' Revisão semanal ', 'o título da entrada é colapsado como no fiel');
  assert.equal(segunda.engine, 'opencode', 'motor fora de claude/opencode cai para opencode (Pi antigo cortado 18/12)');
  assert.deepEqual(linhas.map((l) => l.at), [3000, 2000, 1000], 'mais recentes primeiro');
});

test('R2: libraryChatOpen resolve o id opaco e abre a entrada certa', async () => {
  const linhas = await biblioteca.libraryChats();
  const alvo = linhas.find((l) => l.courseId === 'mesa-free');
  const carga = await biblioteca.libraryChatOpen(alvo.id);
  assert.equal(carga.session, 'tutor/ses_livre_1');
  assert.deepEqual(aberturas, ['tutor/ses_livre_1']);
});

test('R2: editar persiste aparado no chat-library.json e a relista mostra', async () => {
  const linhas = await biblioteca.libraryChats();
  const alvo = linhas.find((l) => l.at === 1000);
  const editada = await biblioteca.libraryChatUpdate({id: alvo.id, patch: {title: '  Frações até aqui ', topic: ' Fração ', favorite: true}});
  assert.equal(editada.title, 'Frações até aqui');
  assert.equal(editada.topic, 'Fração');
  assert.equal(editada.favorite, true);
  const gravado = JSON.parse(lojaFalsa.get('chat-library.json'));
  assert.equal(gravado.version, 1);
  const chave = (await identidadeBiblioteca('curso-b1', 'tutor/ses_local_1')).key;
  assert.deepEqual(gravado.items[chave], {title: 'Frações até aqui', topic: 'Fração', favorite: true});
  const relida = (await biblioteca.libraryChats()).find((l) => l.id === alvo.id);
  assert.equal(relida.title, 'Frações até aqui', 'reler devolve o editado');
  assert.equal(releituraFavorita(await biblioteca.libraryChats()), alvo.id, 'favorito sobe para o topo');
});

/** @param {Record<string, any>[]} linhas @returns {string} o id do topo */
function releituraFavorita(linhas) {
  return linhas[0].id;
}

test('R2: validações fiéis sobem (id, patch fechado, tetos, favorito)', async () => {
  const linhas = await biblioteca.libraryChats();
  const id = linhas[0].id;
  await assert.rejects(biblioteca.libraryChatOpen('x'), /Sessão inválida/);
  await assert.rejects(biblioteca.libraryChatOpen(`chat-${'a'.repeat(32)}`), /não está mais disponível/);
  await assert.rejects(biblioteca.libraryChatUpdate({id, patch: {engine: 'pi'}}), /Alteração de sessão inválida/);
  await assert.rejects(biblioteca.libraryChatUpdate({id, patch: {title: 'a'.repeat(161)}}), /Título ou assunto inválido/);
  await assert.rejects(biblioteca.libraryChatUpdate({id, patch: {topic: 3}}), /Título ou assunto inválido/);
  await assert.rejects(biblioteca.libraryChatUpdate({id, patch: {favorite: 'sim'}}), /Favorito inválido/);
  await assert.rejects(biblioteca.libraryChatUpdate(null), /Alteração inválida/);
  await assert.rejects(biblioteca.libraryChatUpdate({patch: {}}), /Sessão inválida/);
});

test('R2: gravação que falha sobe e a lista mantém o valor anterior (sem sucesso fingido)', async () => {
  const linhas = await biblioteca.libraryChats();
  const alvoAlvo = linhas.find((l) => l.at === 2000);
  falhaGravacao = true;
  await assert.rejects(
    biblioteca.libraryChatUpdate({id: alvoAlvo.id, patch: {title: 'Não grava'}}),
    /disco cheio/,
  );
  falhaGravacao = false;
  const relida = (await biblioteca.libraryChats()).find((l) => l.id === alvoAlvo.id);
  assert.notEqual(relida.title, 'Não grava');
});

test('R2: loja de rótulos ilegível/inválida recusa a lista com o texto fiel', async () => {
  const guardado = lojaFalsa.get('chat-library.json');
  lojaFalsa.set('chat-library.json', 'isto não é json');
  await assert.rejects(biblioteca.libraryChats(), /ilegível/);
  lojaFalsa.set('chat-library.json', JSON.stringify({version: 2, items: {}}));
  await assert.rejects(biblioteca.libraryChats(), /inválida/);
  lojaFalsa.set('chat-library.json', guardado);
});

/* ---- Fiação no shim-boot (window.desk real, invoke fake) ---- */

/** @type {Array<[string, any]>} */
const comandosDesk = [];
/** @type {Map<string, string>} */
const arquivosDesk = new Map();
const U_BIB1 = '11111111-1111-4111-8111-111111111111';
const U_BIB2 = '22222222-2222-4222-8222-222222222222';
const CAMINHO_BIB1 = `/tmp/casca-teste-r2/conversations/opencode-${U_BIB1}.json`;
const CAMINHO_BIB2 = `/tmp/casca-teste-r2/conversations/opencode-${U_BIB2}.json`;
const descritorBib = (/** @type {string} */ id, /** @type {number} */ started, /** @type {string} */ preview) => JSON.stringify({
  schemaVersion: 1, engine: 'opencode', id, nativeSessionId: `ses_${id.slice(0, 4)}`,
  nativeEstablished: true, courseId: 'curso-b1', started, preview, messages: [],
});
/** @type {Map<string, string>} */
const conversasDesk = new Map([
  [`opencode-${U_BIB1}.json`, descritorBib(U_BIB1, 1700000001000, 'Como faço fração?')],
  [`opencode-${U_BIB2}.json`, descritorBib(U_BIB2, 1700000002000, 'Treino de equações')],
]);
const estadoDesk = {
  courseId: 'curso-b1', activeCourseId: 'curso-b1', session: CAMINHO_BIB2,
  courseStates: {'curso-b1': {session: CAMINHO_BIB2, sessions: [
    {path: CAMINHO_BIB1, started: 1700000001000, preview: 'Como faço fração?'},
    {path: CAMINHO_BIB2, started: 1700000002000, preview: 'Treino de equações'},
  ]}},
};
let estadoDeskTexto = JSON.stringify(estadoDesk);

globalThis.window = globalThis;
/* R5: sem idioma salvo, o boot virgem resolve do locale do sistema
   (`navigator.language`); este teste supõe a UI em pt-BR, então fixa o
   locale do harness antes de importar o shim-boot. */
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    comandosDesk.push([comando, args]);
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-r2', estadoJson: estadoDeskTexto, pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
    }
    if (comando === 'casca_config_ler') return {existe: true, vault_existe: false, config: {
      courses: [{id: 'curso-b1', name: 'Estudo (B.1)', path: '/tmp/casca-teste-r2/curso-b1'}], hiddenCourses: [], desk: {panels: {}},
    }};
    if (comando === 'casca_gravar_estado') { estadoDeskTexto = String(args?.estadoJson || '{}'); return undefined; }
    if (comando === 'casca_conversa_ler') return conversasDesk.get(String(args?.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      conversasDesk.set(String(args?.nome || ''), String(args?.texto || ''));
      return `/tmp/casca-teste-r2/conversations/${String(args?.nome || '')}`;
    }
    if (comando === 'casca_conversa_turno_ler') return null;
    if (comando === 'casca_conversa_turno_remover') return false;
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_estudo_ler') {
      if (args.nome !== 'chat-library.json') throw new Error(`nome fora da lista: ${args.nome}`);
      return arquivosDesk.get(args.nome) ?? null;
    }
    if (comando === 'casca_estudo_gravar') {
      if (args.nome !== 'chat-library.json') throw new Error(`nome fora da lista: ${args.nome}`);
      arquivosDesk.set(args.nome, args.texto);
      return undefined;
    }
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;
const pronto = desk.init();

test('R2: window.desk.libraryChats existe e lista a loja de sessões do tutor', async () => {
  await pronto;
  assert.equal(typeof desk.libraryChats, 'function');
  assert.equal(typeof desk.libraryChatOpen, 'function');
  assert.equal(typeof desk.libraryChatUpdate, 'function');
  const linhas = await desk.libraryChats();
  assert.ok(Array.isArray(linhas), 'a lista não é undefined (o diálogo abria vazio)');
  assert.equal(linhas.length, 2);
  assert.match(linhas[0].id, /^chat-[a-f0-9]{32}$/);
  /* A autorizada da matéria vai sem título como no host fiel: a fileira
     cai para a prévia (o rótulo 'Conversa N' fica no seletor). */
  assert.ok(linhas.some((l) => l.title === 'Treino de equações'), `prévias como título: ${JSON.stringify(linhas)}`);
  assert.equal(linhas.find((l) => l.title === 'Como faço fração?').preview, 'Como faço fração?');
});

test('R2: window.desk.libraryChatUpdate grava chat-library.json e relista editado', async () => {
  const linhas = await desk.libraryChats();
  const alvo = linhas.find((l) => l.title === 'Como faço fração?');
  const editada = await desk.libraryChatUpdate({id: alvo.id, patch: {title: 'Frações — retomar', topic: 'Fração', favorite: true}});
  assert.equal(editada.title, 'Frações — retomar');
  assert.ok(comandosDesk.some(([c, a]) => c === 'casca_estudo_gravar' && a.nome === 'chat-library.json'),
    'o shim chamou casca_estudo_gravar com chat-library.json');
  const relida = (await desk.libraryChats()).find((l) => l.id === alvo.id);
  assert.equal(relida.title, 'Frações — retomar');
  assert.equal(relida.topic, 'Fração');
  assert.equal(relida.favorite, true);
});

test('R2: window.desk.libraryChatOpen inválido/desconhecido rejeita; sem tutor, abrir troca local e o connect recusa', async () => {
  await assert.rejects(desk.libraryChatOpen('não-é-id'), /Sessão inválida/);
  await assert.rejects(desk.libraryChatOpen(`chat-${'b'.repeat(32)}`), /não está mais disponível/);
  const linhas = await desk.libraryChats();
  const alvo = linhas.find((linha) => !linha.current) || linhas[0];
  const esperado = alvo.preview === 'Como faço fração?' ? CAMINHO_BIB1 : CAMINHO_BIB2;
  /* D21: `libraryChatOpen` faz a troca local da 1.5.3 mesmo sem tutor; o
     renderer chama `connect` em seguida e só aí recebe `err.opencode.notFound`. */
  const carga = await desk.libraryChatOpen(alvo.id);
  assert.equal(carga.session, esperado);
  await assert.rejects(desk.connect(), (/** @type {Error} */ erro) => {
    assert.deepEqual(parseMessage(erro.message), {key: 'err.opencode.notFound', args: {}});
    return true;
  });
});

/* ---- O bloco clássico EMBUTIDO no casca.html (o que o WKWebView roda) ----
   Regressão do alias: o import `{ARQUIVO_ROTULOS as X}` funciona em módulo,
   mas no bloco concatenado só existe o nome exportado do módulo irmão —
   a primeira prova visual do R2 abriu o diálogo vazio por isso
   (`ReferenceError: ARQUIVO_ROTULOS_BIBLIOTECA is not defined` ao listar).
   Executar o bloco em VM, com internals fake, pega a classe inteira. */
test('R2: bloco embutido do casca.html expõe libraryChats funcional', async () => {
  const {readFileSync} = await import('node:fs');
  const {dirname, join} = await import('node:path');
  const {fileURLToPath} = await import('node:url');
  const vm = await import('node:vm');
  const raizPort = dirname(dirname(fileURLToPath(import.meta.url)));
  const html = readFileSync(join(raizPort, 'casca.html'), 'utf8').replace(/\r\n/g, '\n');
  const inicio = html.indexOf('<script>\n/* Shim');
  const corpo = html.slice(inicio, html.indexOf('\n</script>', inicio));
  const bloco = corpo.slice(corpo.indexOf('>') + 1);
  const contexto = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    TextEncoder, URL, URLSearchParams, crypto: globalThis.crypto,
    navigator: {platform: 'MacIntel', userAgent: 'teste-r2'},
    location: {href: 'tauri://localhost/casca.html?tema=claro', search: '?tema=claro'},
  };
  contexto.window = contexto;
  contexto.globalThis = contexto;
  const estadoBloco = {
    courseId: 'curso-b1', activeCourseId: 'curso-b1', session: '/tmp/casca-teste-r2-bloco/conversations/opencode-' + U_BIB2 + '.json',
    courseStates: {'curso-b1': {session: '/tmp/casca-teste-r2-bloco/conversations/opencode-' + U_BIB2 + '.json', sessions: [
      {path: '/tmp/casca-teste-r2-bloco/conversations/opencode-' + U_BIB1 + '.json', started: 1700000001000, preview: 'Como faço fração?'},
      {path: '/tmp/casca-teste-r2-bloco/conversations/opencode-' + U_BIB2 + '.json', started: 1700000002000, preview: 'Treino de equações'},
    ]}},
  };
  contexto.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
      if (comando === 'casca_config') return {dir: '/tmp/casca-teste-r2-bloco', estadoJson: JSON.stringify(estadoBloco), pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
      if (comando === 'casca_config_ler') return {existe: true, vault_existe: false, config: {
        courses: [{id: 'curso-b1', name: 'Estudo (B.1)', path: '/tmp/casca-teste-r2-bloco/curso-b1'}], hiddenCourses: [], desk: {panels: {}},
      }};
      if (comando === 'casca_gravar_estado') return undefined;
      if (comando === 'casca_conversa_ler') return conversasDesk.get(String(args?.nome || '')) ?? null;
      if (comando === 'casca_conversa_turno_ler') return null;
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_estudo_ler') return null;
      if (comando === 'casca_legado_listar') return [];
      return undefined;
    },
  };
  vm.createContext(contexto);
  vm.runInContext(bloco, contexto, {filename: 'bloco-r2.js', timeout: 20000});
  const deskEmbutido = contexto.window.desk;
  await deskEmbutido.init();
  assert.equal(typeof deskEmbutido.libraryChats, 'function');
  const linhas = await deskEmbutido.libraryChats();
  assert.equal(linhas.length, 2, 'o bloco embutido lista a loja semeada (sem ReferenceError de alias)');
});
