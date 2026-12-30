// @ts-check
/* Nota Markdown do Caderno (TASK-253): o renderer herdado da 1.5.3 chama
   `courseNotesRead({courseId, rel})`, `courseNotesWrite({...pedido, content,
   mtime, revision})`, `courseNotesReveal(pedido)` e
   `openExternal({kind: 'course-note', ...pedido})` — o preload fiel repassa o
   pedido inteiro. O Rust (`estudo.rs`) recebe `rel: String`; mandar o objeto
   dava "invalid args `rel` for command `casca_curso_notas_ler`: invalid type:
   map, expected a string" e o editor ficava vazio. O fake abaixo confere os
   argumentos pela assinatura lida do próprio `estudo.rs`, com o texto de erro
   do Tauri. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';
import {installMessageLinks} from '../casca-real/src/chat/message-links.mjs';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const COURSE_ID = 'curso-sintetico';

/** Parâmetros `String` de cada `#[tauri::command] fn casca_curso_*` do `estudo.rs`.
    @returns {Map<string, string[]>} */
function paramsTextoDoRust() {
  const fonte = readFileSync(path.join(RAIZ, 'src-tauri/src/estudo.rs'), 'utf8');
  /** @type {Map<string, string[]>} */
  const assinaturas = new Map();
  for (const m of fonte.matchAll(/#\[tauri::command(?:\(async\))?\]\s*pub fn (casca_curso_\w+)\s*\(([^)]*)\)/g)) {
    const textos = [...m[2].matchAll(/(\w+)\s*:\s*String\b/g)].map((p) => p[1]);
    assinaturas.set(m[1], textos);
  }
  return assinaturas;
}

const ASSINATURAS = paramsTextoDoRust();
/** @type {Array<[string, any]>} */
const comandos = [];
/** @type {Map<string, {conteudo: string, rev: number}>} */
const notas = new Map();
let configNoDisco = {
  vaultPath: '/tmp/casca-notas-args',
  courses: [{id: COURSE_ID, name: 'Matéria existente', path: '/tmp/casca-notas-args/existente'}],
};

/** Fake nomeado do lado Rust das notas do curso (`ler_nota`/`gravar_nota`/`criar_nota`).
    @param {string} comando @param {any} args */
function notaRust(comando, args) {
  for (const nome of ASSINATURAS.get(comando) || []) {
    const chave = nome.replace(/_([a-z])/g, (_, letra) => letra.toUpperCase());
    if (typeof args[chave] !== 'string') {
      const tipo = args[chave] && typeof args[chave] === 'object' ? 'map' : typeof args[chave];
      throw new Error(`invalid args \`${nome}\` for command \`${comando}\`: invalid type: ${tipo}, expected a string`);
    }
  }
  const nota = notas.get(args.rel);
  const saida = (/** @type {string} */ rel) => ({
    rel, title: rel.split('/').pop()?.replace(/\.md$/, ''), path: `/isolado/${rel}`, displayPath: rel,
    content: notas.get(rel)?.conteudo, mtime: 1, revision: String(notas.get(rel)?.rev),
  });
  switch (comando) {
    case 'casca_curso_notas_listar': return [...notas.keys()].map((rel) => ({rel, title: rel, mtime: 1}));
    case 'casca_curso_notas_criar': notas.set(args.rel, {conteudo: args.conteudo, rev: 1}); return saida(args.rel);
    case 'casca_curso_notas_ler': if (!nota) throw new Error(`NOTA_CAMINHO ${args.rel}`); return saida(args.rel);
    case 'casca_curso_notas_gravar':
      if (!nota) throw new Error(`NOTA_CAMINHO ${args.rel}`);
      if (args.revisao !== String(nota.rev)) throw new Error('NOTA_MUDOU');
      notas.set(args.rel, {conteudo: args.conteudo, rev: nota.rev + 1});
      return saida(args.rel);
    default: return undefined;
  }
}

globalThis.__summaB7 = {nucleos, ajudantes};
globalThis.window = globalThis;
globalThis.location = /** @type {any} */ ({search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'});
globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    comandos.push([comando, args]);
    if (comando === 'casca_config') {
      return {
        dir: '/tmp/casca-notas-args', medir: false, tutorFake: true, tutorBinario: '',
        capturarDisponivel: true, pdf: '/iso/prova.pdf',
        estadoJson: JSON.stringify({pdfs: [], courseId: COURSE_ID, activeCourseId: COURSE_ID, session: 'sessao-notas-args'}),
      };
    }
    if (comando === 'casca_config_ler') return {existe: true, config: configNoDisco, vault_existe: true};
    if (comando === 'casca_config_gravar') {
      configNoDisco = JSON.parse(args.configJson);
      return {ok: true};
    }
    if (comando === 'casca_escolher') return {caminho: '/tmp/casca-notas-args'};
    if (comando === 'casca_livre_promover_preparar') {
      assert.deepEqual(Object.keys(args).sort(), ['materiais', 'nomePastaBase', 'parentDir', 'sessaoId']);
      const token = '0123456789abcdef01234567';
      return {
        status: 'prepared', token, at: '', materiais: [],
        folderName: 'nova', folderPath: '/tmp/casca-notas-args/nova',
        parentDir: args.parentDir, stagingPath: '/tmp/casca-notas-args/palco',
      };
    }
    if (comando === 'casca_livre_promover_plano' || comando === 'casca_livre_promover_conferir'
      || comando === 'casca_livre_promover_commit' || comando === 'casca_livre_promover_desfazer'
      || comando === 'casca_livre_promover_esquecer') {
      assert.deepEqual(Object.keys(args), ['token']);
      return null;
    }
    if (comando === 'casca_livre_promover_alvo') {
      const palco = args.caminho === '/tmp/casca-notas-args/palco';
      return {existe: palco, pasta: palco};
    }
    if (comando.startsWith('casca_curso_') && ASSINATURAS.has(comando)) return notaRust(comando, args);
    if (comando === 'casca_livros_listar') return ['a'.repeat(64)];
    if (comando === 'casca_livro_ler' && args.nome === 'indice.json') return btoa(JSON.stringify({blocos: []}));
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_retomada_ler') return null;
    if (comando === 'casca_estudo_ler') return null;
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-notas-args/runtime/opencode-workspaces/${args.id}`;
    if (comando === 'casca_tutor_http') {
      if (args?.metodo === 'POST' && args?.rota === '/api/session') {
        let pedido = {};
        try { pedido = args.corpo ? JSON.parse(args.corpo) : {}; } catch { pedido = {}; }
        return {status: 200, payload: {data: {id: pedido.id || 'ses_notas_1'}}};
      }
      return {status: 200, payload: {data: {}}};
    }
    if (comando === 'casca_chat_pdf_concedidos') return [];
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = /** @type {any} */ (globalThis.window).desk;

/** Os argumentos do último `comando` invocado. @param {string} comando */
const ultimo = (comando) => comandos.filter(([c]) => c === comando).at(-1)?.[1];

test('a assinatura lida do estudo.rs tem `rel: String` nos comandos das notas', () => {
  for (const comando of ['casca_curso_notas_ler', 'casca_curso_notas_gravar', 'casca_curso_revelar', 'casca_curso_abrir_obsidian']) {
    assert.ok(ASSINATURAS.get(comando)?.includes('rel'), `${comando} sem rel: String no estudo.rs`);
  }
});

test('lista vazia com tutor fake não cria notas no disco e passa o id da matéria', async () => {
  await desk.init();
  assert.deepEqual(await desk.courseNotesList(COURSE_ID), []);
  assert.deepEqual(ultimo('casca_curso_notas_listar'), {courseId: COURSE_ID});
  assert.equal(ultimo('casca_curso_notas_criar'), undefined);
});

test('nota existente abre pelo pedido fiel {courseId, rel} com o texto', async () => {
  notas.set('Notas/Aula 1 — funções.md', {conteudo: 'Funções contínuas, limites e o teorema do valor intermediário.', rev: 1});
  notas.set('Notas/Aula 2 — derivadas.md', {conteudo: 'Regra da cadeia e derivada de x^2.', rev: 1});
  const lista = await desk.courseNotesList(COURSE_ID);
  assert.deepEqual(lista.map((/** @type {any} */ n) => n.rel), ['Notas/Aula 1 — funções.md', 'Notas/Aula 2 — derivadas.md']);
  const nota = await desk.courseNotesRead({courseId: COURSE_ID, rel: lista[0].rel});
  assert.match(nota.content, /Funções contínuas, limites e o teorema do valor intermediário/);
  assert.equal(nota.displayPath, lista[0].rel);
  assert.deepEqual(ultimo('casca_curso_notas_ler'), {courseId: COURSE_ID, rel: lista[0].rel});
});

test('Salvar grava pelo pedido fiel e o conflito continua nomeado', async () => {
  const pedido = {courseId: COURSE_ID, rel: 'Notas/Aula 2 — derivadas.md'};
  const lida = await desk.courseNotesRead(pedido);
  const salva = await desk.courseNotesWrite({...pedido, content: `${lida.content}\nRevisar a regra da cadeia.\n`, mtime: lida.mtime, revision: lida.revision});
  assert.equal(ultimo('casca_curso_notas_gravar').courseId, COURSE_ID);
  assert.equal(salva.rel, pedido.rel);
  assert.match((await desk.courseNotesRead(pedido)).content, /Revisar a regra da cadeia\./);
  await assert.rejects(desk.courseNotesWrite({...pedido, content: 'velha', mtime: lida.mtime, revision: lida.revision}), /note\.error\.changed/);
});

test('revelar e "Abrir" no Obsidian mandam o rel em texto e o id ao Rust', async () => {
  const pedido = {courseId: COURSE_ID, rel: 'Notas/Aula 1 — funções.md'};
  await desk.courseNotesReveal(pedido);
  assert.deepEqual(ultimo('casca_curso_revelar'), pedido);
  await desk.openExternal({kind: 'course-note', ...pedido});
  assert.deepEqual(ultimo('casca_curso_abrir_obsidian'), pedido);
});

test('clique no Markdown da nota envia URL e rótulo à confirmação do host', async () => {
  const url = 'https://summa-validation.test/confirm';
  const anchor = {getAttribute: () => url, textContent: 'Revisar o guia'};
  let click;
  installMessageLinks(/** @type {any} */ ({
    dataset: {},
    contains: (element) => element === anchor,
    addEventListener: (_event, handler) => { click = handler; },
  }));
  let contido = false;
  click({target: {closest: (selector) => selector === 'a[href]' ? anchor : null}, preventDefault: () => { contido = true; }});
  await Promise.resolve();
  assert.equal(contido, true);
  assert.deepEqual(ultimo('casca_abrir_externo'), {url, label: 'Revisar o guia'});
});

test('pedido sem rel falha com o valor recebido e o formato esperado', async () => {
  await assert.rejects(desk.courseNotesRead({courseId: COURSE_ID}), /esperado \{courseId, rel: string\}/);
});

test('pedidos de outra matéria ou da Livre não chegam ao disco', async () => {
  const antes = comandos.length;
  await assert.rejects(desk.courseNotesList('mesa-free'), /note\.error\.badPath/);
  await assert.rejects(desk.courseNotesRead({courseId: 'outra', rel: 'Notas/Aula 1 — funções.md'}), /note\.error\.badPath/);
  assert.ok(comandos.slice(antes).every(([c]) => !c.startsWith('casca_curso_notas_')));
});

test('só gravar aceita a matéria de onde a pessoa acabou de sair; a Livre, não', async () => {
  const antes = comandos.length;
  await desk.courseNotesWrite({courseId: 'outra', rel: 'Notas/Aula 1 — funções.md', content: 'x', mtime: 1, revision: 'r'}).catch(() => {});
  assert.deepEqual(comandos.slice(antes).filter(([c]) => c === 'casca_curso_notas_gravar').map(([, args]) => args.courseId), ['outra']);
  await assert.rejects(desk.courseNotesWrite({courseId: 'mesa-free', rel: 'Notas/a.md', content: 'x'}), /note\.error\.badPath/);
});

/* Mesma família de incompatibilidade (auditoria TASK-253): o renderer fiel
   manda o booleano cru e o host da 1.5.3 grava `enabled !== false` /
   `enabled === true`; o shim lia `payload.notice`/`payload.enabled` e
   gravava sempre `false`. */
test('preferências de passividade e busca na web recebem o booleano do renderer fiel', async () => {
  const estadoGravado = () => JSON.parse(ultimo('casca_gravar_estado').estadoJson);
  await desk.passivityPreference(true);
  assert.equal(estadoGravado().passivityNotice, true);
  await desk.passivityPreference(false);
  assert.equal(estadoGravado().passivityNotice, false);
  await desk.webSearchPreference(true);
  assert.equal(estadoGravado().webSearch, true);
  await desk.webSearchPreference(false);
  assert.equal(estadoGravado().webSearch, false);
});

test('busca não retorna nota Markdown do curso (nc: ausente como na 1.5.3)', async () => {
  const rel = 'Notas/Topologia.md';
  notas.set(rel, {conteudo: 'Uma esfera topológica sintética.', rev: 1});
  try {
    /* 1.5.3: `search-sources.cjs:384-469` (`gather`) e `search-text.cjs:37`
       (`KNOWN_SOURCES`) não incluem notas Markdown do curso. */
    const {hits} = await desk.studySearch({query: 'esfera topológica'});
    assert.equal(hits.filter((/** @type {any} */ item) => item.id.startsWith('nc:') || item.id.startsWith('md:')).length, 0, 'nota Markdown fora da busca');
    assert.equal(hits.length, 0, 'consulta só da nota não devolve resultados');
  } finally {
    notas.delete(rel);
  }
});

test('depois de promover Livre, escopo das notas é a matéria nova, não a matéria em cache', async () => {
  await desk.switchCourse('mesa-free');
  const resultado = await desk.freePromote({name: 'Matéria nova'});
  assert.equal(resultado.created, true);
  const id = resultado.course.id;
  assert.notEqual(id, COURSE_ID);
  assert.ok(configNoDisco.courses.some((curso) => curso.id === id));
  assert.equal(resultado.data.courseId, id);
  await desk.courseNotesList(id);
  assert.deepEqual(ultimo('casca_curso_notas_listar'), {courseId: id});
});

test('busca não devolve nota Markdown do curso mesmo com a aba Caderno oculta', async () => {
  const salvo = configNoDisco;
  const rel = 'Notas/Topologia.md';
  notas.set(rel, {conteudo: 'Uma esfera topológica sintética.', rev: 1});
  try {
    await desk.saveConfig({...salvo, desk: {...salvo.desk, notebookTab: false}});
    /* 1.5.3: `search-sources.cjs:384-469` não indexa nota Markdown do curso
       (`nc:`); a busca não a devolve nem com a aba Caderno oculta. */
    const {hits} = await desk.studySearch({query: 'esfera topológica'});
    assert.equal(hits.filter((/** @type {any} */ item) => item.id.startsWith('nc:') || item.id.startsWith('md:')).length, 0, 'nota Markdown fora da busca');
    assert.equal(hits.length, 0, 'consulta só da nota não devolve resultados');
  } finally {
    notas.delete(rel);
    await desk.saveConfig(salvo);
  }
});
