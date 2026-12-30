// @ts-check
/* B.11 editor P1 (revisão da área do editor/tinta, achados 2–7): o
   portão do `readPDF` (`validPdf` fiel), as sementes só sob a costura
   de prova, a ref vazia sem injeção, a biblioteca varrida da pasta, a
   quarentena da loja corrompida e o motivo honesto do interruptor de
   tinta. Boot real do shim com fakes nomeados dos comandos `casca_*`
   (a varredura e a quarentena moram no Rust, com testes cargo; aqui o
   fake espelha a semântica deles sobre um Map). Runtime comum: tutor
   fake e medir desligados — é o boot de produção, sem costura. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {criarMetodosEstudo} from '../casca-real/estudo-shim.mjs';
import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';

const PROVA = '/iso/prova.pdf';
const IRMAO = '/iso/outra.pdf';
const NOVO = '/iso/novo.pdf';
const SOLTO = '/fora/Solto.pdf';
const NUNCA = '/cofre/NuncaAberto.pdf';
const nomeBase = (/** @type {string} */ caminho) => caminho.split('/').pop() || 'PDF';

/** @type {Array<[string, any]>} */
const comandos = [];
/** @type {Map<string, string>} */
const lojaEstudoFake = new Map();
/** @type {Map<string, string>} */
const notasCursoFake = new Map();
/** Pasta do curso sintética do fake: cresce quando o teste joga PDF nela. */
let pastaCursoFake = [
  {name: 'prova.pdf', path: PROVA, folder: ''},
  {name: 'outra.pdf', path: IRMAO, folder: ''},
];

globalThis.__summaB7 = {nucleos, ajudantes};
globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI__ = {
  event: {listen: async () => () => {}},
};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    comandos.push([comando, args]);
    if (comando === 'casca_config') {
      return {
        dir: '/tmp/casca-editor-p1', medir: false, tutorFake: false,
        tutorBinario: '', capturarDisponivel: true, pdf: PROVA,
        estadoJson: JSON.stringify({
          pdfs: [{path: PROVA, page: 1, zoom: 1}], courseId: 'curso-b1', session: 'sessao-editor-p1',
        }),
      };
    }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_retomada_ler') return null;
    if (comando === 'casca_estudo_ler') return lojaEstudoFake.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { lojaEstudoFake.set(args.nome, args.texto); return null; }
    /* Fake nomeado da quarentena Rust (`quarentenar_corrompido`):
       renomeia no Map para `<radical>.corrupt-<carimbo>.json`. */
    if (comando === 'casca_estudo_quarentenar') {
      const bruto = lojaEstudoFake.get(args.nome);
      if (bruto == null) return null;
      const bak = args.nome.replace(/\.json$/, `.corrupt-${args.carimbo}.json`);
      lojaEstudoFake.set(bak, bruto);
      lojaEstudoFake.delete(args.nome);
      return bak;
    }
    /* Fake nomeado da varredura Rust (`listar_pdfs_curso`): devolve a
       pasta sintética corrente, já ordenada por nome como lá. */
    if (comando === 'casca_curso_pdfs_listar') {
      assert.equal(args.pasta, '/iso', 'a varredura mira a pasta pai do PDF configurado');
      return [...pastaCursoFake].sort((a, b) => a.name.localeCompare(b.name));
    }
    if (comando === 'casca_curso_notas_listar') {
      return [...notasCursoFake.keys()].map((rel) => ({rel, title: rel.split('/').pop() || rel, mtime: 1}));
    }
    if (comando === 'casca_curso_notas_criar') { notasCursoFake.set(args.rel, args.conteudo); return {rel: args.rel}; }
    if (comando === 'ler_pdf') return Buffer.from('%PDF-fake').toString('base64');
    if (comando === 'casca_pdf_soltado_validar') return {name: nomeBase(args.caminho), path: args.caminho};
    if (comando === 'casca_chat_pdf_concedidos') return [];
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

/**
 * Anota sobre `caminho` pela delegação real do boot.
 * @param {string} caminho @param {string} nota
 */
async function anotarSobre(caminho, nota) {
  return desk.studyNotesSave({
    mode: 'add',
    item: {
      kind: 'note', quote: 'trecho da pagina', note: nota,
      ref: {name: nomeBase(caminho), rel: nomeBase(caminho), path: caminho, page: 1},
    },
  });
}

test('P1-3: runtime virgem lê anotações vazias e não grava semente na loja', async () => {
  const dados = await desk.init();
  /* Achado 5 no boot: a biblioteca varrida já nasce no initialData. */
  assert.deepEqual(dados.library.map((/** @type {any} */ i) => i.path), [IRMAO, PROVA]);
  assert.deepEqual(dados.preferred, [PROVA, null]);
  const lido = await desk.studyNotesRead({});
  assert.deepEqual(lido.items, [], 'perfil virgem não tem anotação sintética');
  assert.equal(lojaEstudoFake.has('pdf-notes.json'), false, 'a leitura virgem não grava disco');
});

test('P1-3: Caderno virgem lista vazio e nenhuma nota é criada sem costura de prova', async () => {
  const lista = await desk.courseNotesList('curso-b1');
  assert.deepEqual(lista, [], 'antes: criava Aula 1/Aula 2 de verdade na pasta isolada');
  assert.equal(notasCursoFake.size, 0);
  assert.ok(!comandos.some(([c]) => c === 'casca_curso_notas_criar'));
});

test('P1-2: readPDF de caminho nunca aberto recusa err.pdf.pick sem chamar o ler_pdf', async () => {
  const bytes = await desk.readPDF(PROVA);
  assert.ok(bytes instanceof Uint8Array, 'o configurado (biblioteca) continua lendo');
  await assert.rejects(
    desk.readPDF(NUNCA),
    /Escolha um PDF pela biblioteca ou pelo seletor\.|Choose a PDF from the library or the file picker\./,
    'o texto é o err.pdf.pick fiel no idioma corrente da UI',
  );
  assert.ok(
    !comandos.some(([c, a]) => c === 'ler_pdf' && a.caminho === NUNCA),
    'o portão barra antes do comando Rust',
  );
});

test('P1-2: PDF solto no leitor lê na hora (avulso concedido no ato do P0)', async () => {
  await desk.openDroppedPDF({name: 'Solto.pdf', caminhoTauri: SOLTO}, 0);
  const bytes = await desk.readPDF(SOLTO);
  assert.ok(bytes instanceof Uint8Array);
});

test('P1-4: salvar sem painel grava a ref vazia como veio, mesmo com autorizados', async () => {
  const salvo = await desk.studyNotesSave({
    mode: 'add',
    item: {kind: 'note', quote: '', note: 'nota sem painel', ref: {name: '', rel: '', path: '', page: 1}},
  });
  const item = salvo.items.find((/** @type {any} */ i) => i.note === 'nota sem painel');
  assert.ok(item, 'a nota sem material salvou');
  assert.equal(item.ref.path, '', 'antes: o shim injetava /iso/prova.pdf na ref');
  assert.equal(item.ref.name, '');
});

test('P1-5: courseLibrary relê a pasta, concede o novo e o readPDF dele libera', async () => {
  pastaCursoFake = [...pastaCursoFake, {name: 'novo.pdf', path: NOVO, folder: ''}];
  const fresco = await desk.courseLibrary();
  assert.deepEqual(fresco.library.map((i) => i.path), [NOVO, IRMAO, PROVA]);
  assert.deepEqual(fresco.preferred, [PROVA, null]);
  const bytes = await desk.readPDF(NOVO);
  assert.ok(bytes instanceof Uint8Array, 'o irmão varrido entrou na biblioteca concedida');
  const salvo = await anotarSobre(NOVO, 'nota do novo');
  assert.ok(salvo.items.some((/** @type {any} */ i) => i.note === 'nota do novo'));
});

test('P1-6: loja corrompida é quarentenada com o conteúdo antes de regravar', async () => {
  lojaEstudoFake.set('pdf-notes.json', '{isso não é json');
  const lido = await desk.studyNotesRead({});
  assert.deepEqual(lido.items, [], 'leitura de ilegível não lança e volta vazia');
  assert.equal(lojaEstudoFake.get('pdf-notes.json'), '{isso não é json', 'a cópia sai no persistir, como na fiel');
  const salvo = await anotarSobre(PROVA, 'nota pos-corrupcao');
  assert.ok(salvo.items.some((/** @type {any} */ i) => i.note === 'nota pos-corrupcao'));
  const backups = [...lojaEstudoFake.keys()].filter((k) => /^pdf-notes\.corrupt-.+\.json$/.test(k));
  assert.equal(backups.length, 1, 'antes: a gravação sobrescrevia sem cópia');
  assert.equal(lojaEstudoFake.get(backups[0] || ''), '{isso não é json');
  assert.ok(JSON.parse(lojaEstudoFake.get('pdf-notes.json') || '{}'), 'a loja nova é JSON válido');
});

test('P1-7: interruptor de tinta recusa com ok:false e reason no-model traduzível', async () => {
  /* Repreparo 2 sobre d6a2642: a base S1 já porta o contrato fiel
     (`ambitus-bridge-wiring`: desligado → reason null; ligar sem modelo →
     no-model). Mantida a recusa nomeada do set; o status desligado
     segue o fiel em vez do 'no-model' da prep. */
  assert.deepEqual(await desk.ambitusInkStatus(), {enabled: false, reason: null});
  assert.deepEqual(await desk.ambitusInkSet({on: true}), {ok: false, reason: 'no-model'});
  const {inkReasonKey} = await import('../casca-real/src/settings/settings-ink.mjs');
  assert.equal(inkReasonKey('no-model'), 'settings.ambitusInk.noModel');
});

test('P1-3 (fábrica): com a costura de prova ligada, a leitura virgem também nasce vazia', async () => {
  const mundo = new Map();
  const fake = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_estudo_ler') return mundo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { mundo.set(args.nome, args.texto); return null; }
    if (comando === 'casca_curso_notas_listar') return [];
    if (comando === 'casca_curso_notas_criar') return {rel: args.rel};
    return undefined;
  };
  const estudo = criarMetodosEstudo({
    invoke: fake, nucleos, ajudantes,
    cursoAtual: () => ({id: 'curso-b1', name: 'Estudo (B.1)', pastaCurso: ''}),
    sessaoAtual: () => ({conversationId: 'sessao-teste'}),
    pdfPartida: () => PROVA,
    sementeDeProva: () => true,
  });
  const lido = await estudo.metodos.studyNotesRead({});
  assert.deepEqual(lido.items, []);
  assert.equal(mundo.has('pdf-notes.json'), false);
});
