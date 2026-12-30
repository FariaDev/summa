// @ts-check
/* B.11 editor P1 recheck R2 (achados 2–6 da revisão da área, reprovados
   por leitura direta na revisão geral R2): regressões do cotejo
   fiel × P1 — biblioteca sem duplicata por alias de caminho canônico,
   guarda da Livre no `courseLibrary` e quarentena da loja corrompida
   também no caminho da semente sob a costura. Boot real do shim com
   fakes nomeados, como em casca-b11-editor-p1.test.mjs. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {criarMetodosEstudo} from '../casca-real/estudo-shim.mjs';
import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';

/* O configurado chega por alias (`/tmp/...`); a varredura Rust devolve
   o canônico (`/private/tmp/...`) — a forma real no macOS. */
const CONFIG_PDF = '/tmp/prova.pdf';
const CANON_PDF = '/private/tmp/prova.pdf';
const CANON_OUTRA = '/private/tmp/outra.pdf';

/** @type {Array<[string, any]>} */
const comandos = [];

globalThis.__summaB7 = {nucleos, ajudantes};
globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    comandos.push([comando, args]);
    if (comando === 'casca_config') {
      return {
        dir: '/tmp/casca-editor-p1-recheck', medir: false, tutorFake: false,
        tutorBinario: '', capturarDisponivel: true, pdf: CONFIG_PDF,
        estadoJson: JSON.stringify({
          pdfs: [{path: CONFIG_PDF, page: 1, zoom: 1}], courseId: 'curso-b1', session: 'sessao-editor-p1-recheck',
        }),
      };
    }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_retomada_ler') return null;
    if (comando === 'casca_estudo_ler') return null;
    if (comando === 'casca_estudo_gravar') return null;
    /* Fake nomeado da varredura Rust: caminhos canônicos, como lá. */
    if (comando === 'casca_curso_pdfs_listar') {
      return [
        {name: 'outra.pdf', path: CANON_OUTRA, folder: ''},
        {name: 'prova.pdf', path: CANON_PDF, folder: ''},
      ];
    }
    /* Fake nomeado do `casca_caminho_real` Rust (canonicalize). */
    if (comando === 'casca_caminho_real') return args.caminho === CONFIG_PDF ? CANON_PDF : args.caminho;
    if (comando === 'casca_curso_notas_listar') return [];
    if (comando === 'ler_pdf') return Buffer.from('%PDF-fake').toString('base64');
    if (comando === 'casca_pdf_soltado_validar') return {name: 's.pdf', path: args.caminho};
    if (comando === 'casca_chat_pdf_concedidos') return [];
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

/**
 * Fábrica do estudo com loja sintética e quarentena/gravação gravadas.
 * @param {{semente: boolean, inicial: string}} entr
 */
function estudoComLoja({semente, inicial}) {
  /** @type {Map<string, string>} */
  const mundo = new Map([['pdf-notes.json', inicial]]);
  let quarentenas = 0;
  const fake = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_estudo_ler') return mundo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { mundo.set(args.nome, args.texto); return null; }
    if (comando === 'casca_estudo_quarentenar') {
      quarentenas++;
      const bruto = mundo.get(args.nome);
      if (bruto == null) return null;
      const bak = args.nome.replace(/\.json$/, `.corrupt-${args.carimbo}.json`);
      mundo.set(bak, bruto);
      mundo.delete(args.nome);
      return bak;
    }
    if (comando === 'casca_curso_notas_listar') return [];
    if (comando === 'casca_curso_notas_criar') return {rel: args.rel};
    return undefined;
  };
  const estudo = criarMetodosEstudo({
    invoke: fake, nucleos, ajudantes, agora: () => Date.now(),
    cursoAtual: () => ({id: 'curso-b1', name: 'Estudo (B.1)', pastaCurso: ''}),
    sessaoAtual: () => ({conversationId: 'sessao-teste'}),
    pdfPartida: () => CONFIG_PDF,
    caminhosAutorizados: () => [CONFIG_PDF],
    sementeDeProva: () => semente,
  });
  return {metodos: estudo.metodos, mundo, quarentenas: () => quarentenas};
}

test('P1-recheck-5: configurado por alias não duplica na biblioteca varrida (dedupe canônico)', async () => {
  const dados = await desk.init();
  assert.deepEqual(
    dados.library.map((/** @type {any} */ i) => i.path),
    [CANON_OUTRA, CANON_PDF],
    'antes: /private/tmp/prova.pdf (varredura) e /tmp/prova.pdf (configurado) entravam os dois',
  );
  assert.deepEqual(dados.preferred, [CANON_PDF, null], 'o preferred é a entrada da lista, como no pickPdfs fiel');
  const fresco = await desk.courseLibrary();
  assert.deepEqual(fresco.library.map((i) => i.path), [CANON_OUTRA, CANON_PDF]);
  const bytes = await desk.readPDF(CANON_PDF);
  assert.ok(bytes instanceof Uint8Array, 'o irmão canônico lê pelo portão do achado 2');
});

test('P1-recheck-6: costura de prova não semeia nem quarentena na leitura; salvar quarentena a loja corrompida', async () => {
  const {metodos, mundo, quarentenas} = estudoComLoja({semente: true, inicial: '{isso não é json'});
  const lido = await metodos.studyNotesRead({});
  assert.deepEqual(lido.items, [], 'perfil virgem não semeia nota mesmo com a costura ligada');
  assert.equal(quarentenas(), 0, 'a quarentena fiel sai no persistir, não na leitura');
  assert.equal(mundo.get('pdf-notes.json'), '{isso não é json', 'o arquivo fica intacto até o persistir');
  const salvo = await metodos.studyNotesSave({
    mode: 'add',
    item: {kind: 'note', quote: 'q', note: 'nota do aluno', ref: {name: 'prova.pdf', rel: '', path: CONFIG_PDF, page: 1}},
  });
  assert.ok(salvo.items.some((/** @type {any} */ item) => item.note === 'nota do aluno'));
  assert.equal(quarentenas(), 1, 'antes: a semente sobrescrevia o corrompido sem quarentena');
  const backups = [...mundo.keys()].filter((k) => /^pdf-notes\.corrupt-.+\.json$/.test(k));
  assert.equal(backups.length, 1);
  assert.equal(mundo.get(backups[0] || ''), '{isso não é json', 'o conteúdo corrompido fica recuperável');
  assert.ok(JSON.parse(mundo.get('pdf-notes.json') || '{}'), 'a loja nova é JSON válido');
});

test('P1-recheck-6: leitura corrompida sem costura não escreve nem quarentena', async () => {
  const {metodos, mundo, quarentenas} = estudoComLoja({semente: false, inicial: '{isso não é json'});
  const lido = await metodos.studyNotesRead({});
  assert.deepEqual(lido.items, [], 'ilegível volta vazio, sem lançar (readNotes fiel)');
  assert.equal(quarentenas(), 0, 'a quarentena fiel sai no persistir, não na leitura');
  assert.equal(mundo.get('pdf-notes.json'), '{isso não é json', 'o arquivo fica intacto até o persistir');
});

test('P1-recheck-5: courseLibrary na Livre devolve vazio sem varrer nem conceder', async () => {
  /* Troca de matéria é `switch-course` fiel (`boot-ipc-host.mts:87-94`); o
     `save-state` não carrega `courseId` (`desk-state-host.cjs:42`). */
  await desk.switchCourse('mesa-free');
  const varredurasAntes = comandos.filter(([c]) => c === 'casca_curso_pdfs_listar').length;
  const livre = await desk.courseLibrary();
  assert.deepEqual(livre, {courseId: 'mesa-free', library: [], preferred: []});
  assert.equal(
    comandos.filter(([c]) => c === 'casca_curso_pdfs_listar').length,
    varredurasAntes,
    'antes: a varredura da matéria rodava e concedia mesmo na Livre',
  );
});
