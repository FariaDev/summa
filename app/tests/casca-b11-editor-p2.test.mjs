// @ts-check
/* B.11 editor P2 (REVISAO-B11-AREA-EDITOR-TINTA achados 8–17): boot real
   do shim-boot com fakes nomeados, como nas fatias anteriores.
   - 13: restauração sanitiza pdfDark/pdfRotations (desk-state-sanitize).
   - 15/9: portão do leitor exato-após-NFC (validPdf fiel) no readPDF e
     nos rótulos; comando de rótulos nem é chamado fora do conjunto.
   - 12: revealCourseFolder abre a pasta via casca_curso_pasta_abrir.
   - 14: drop com homônimos resolve por fila, na ordem da entrega.
   Fábrica do estudo (sem boot): - 10 escopo capturado, - 17 id `n-`,
   - 16 teto 4 MiB da loja, - 11 evicção por ordem de chave (paridade
   pinada: a fiel evicta igual, sem persistedAt). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {criarMetodosEstudo} from '../casca-real/estudo-shim.mjs';
import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';

/** Fake da loja do estudo no boot (mapa nome → texto), como na P1. */
const lojaEstudoFake = new Map();
/** Fake dos rótulos no boot (mapa caminho → offset). */
const rotulosFake = new Map();
/** Comandos invoke registrados do boot. @type {Array<[string, any]>} */
const comandos = [];
/** Ouvinte Tauri do drop capturado pelo fake de listen. @type {any} */
let ouvinteDropPdf = null;
/** Último evento DOM de drop despachado pelo shim. @type {any} */
let dropDomCapturado = null;

const PROVA = '/iso/prova.pdf';
const NUNCA = '/cofre/NuncaAberto.pdf';
const nomeBase = (/** @type {string} */ caminho) => caminho.split('/').pop() || 'PDF';

globalThis.__summaB7 = {nucleos, ajudantes};
globalThis.__summaContarPaginasPdf = async () => 3;
globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI__ = {
  event: {
    listen: async (/** @type {string} */ canal, /** @type {any} */ fn) => {
      if (canal.includes('pdf-soltado')) ouvinteDropPdf = fn;
      return () => {};
    },
  },
};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    comandos.push([comando, args]);
    if (comando === 'casca_config') {
      return {
        dir: '/tmp/casca-editor-p2', medir: false, tutorFake: false,
        tutorBinario: '', capturarDisponivel: true, pdf: PROVA,
        estadoJson: '{"pdfs":[{"path":"/iso/prova.pdf","page":1,"zoom":1}],"courseId":"curso-b1","session":"sessao-p2","pdfDark":"qualquer","pdfRotations":{"/iso/prova.pdf":"90","/iso/outra.pdf":45,"/iso/giro.pdf":270,"":90,"__proto__":90}}',
      };
    }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_retomada_ler') return null;
    if (comando === 'casca_estudo_ler') return lojaEstudoFake.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { lojaEstudoFake.set(args.nome, args.texto); return null; }
    if (comando === 'casca_estudo_quarentenar') {
      const bruto = lojaEstudoFake.get(args.nome);
      if (bruto == null) return null;
      const bak = args.nome.replace(/\.json$/, `.corrupt-${args.carimbo}.json`);
      lojaEstudoFake.set(bak, bruto);
      lojaEstudoFake.delete(args.nome);
      return bak;
    }
    if (comando === 'casca_curso_pdfs_listar') return [{name: 'prova.pdf', path: PROVA, folder: ''}];
    if (comando === 'casca_curso_notas_listar') return [];
    if (comando === 'ler_pdf') return Buffer.from('%PDF-fake').toString('base64');
    if (comando === 'casca_rotulos_get') return {offset: rotulosFake.get(args.caminho) ?? null};
    if (comando === 'casca_rotulos_save') {
      if (args.offset == null) rotulosFake.delete(args.caminho); else rotulosFake.set(args.caminho, args.offset);
      return {offset: args.offset ?? null};
    }
    if (comando === 'casca_curso_pasta_abrir') return null;
    if (comando === 'casca_chat_pdf_validar') return {name: nomeBase(args.caminho), path: args.caminho};
    if (comando === 'casca_chat_pdf_conceder') return {name: nomeBase(args.caminho), path: args.caminho};
    if (comando === 'casca_chat_pdf_concedidos') return [];
    if (comando === 'casca_primeira_resolver') {
      return {
        folder: args.paths[0], kind: 'pdfs', pdfCount: args.paths.length,
        pdfNames: args.paths.map((/** @type {string} */ p) => nomeBase(p)), elsewhere: 0,
      };
    }
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

test('P2-13: restauração sanitiza pdfDark e pdfRotations pelos desenhos fiéis', async () => {
  const dados = await desk.init();
  assert.equal(dados.state.pdfDark, 'invert', 'antes: "qualquer" entrava cru');
  assert.deepEqual(
    dados.state.pdfRotations,
    {'/iso/giro.pdf': 270},
    'string, 45, chave vazia e __proto__ fora; giro válido fica',
  );
});

test('P2-15: portão do leitor recusa variante lexical e caminho nunca concedido', async () => {
  const bytes = await desk.readPDF(PROVA);
  assert.ok(bytes instanceof Uint8Array, 'o concedido exato continua lendo');
  comandos.length = 0;
  await assert.rejects(desk.readPDF('/iso/../iso/prova.pdf'), /Escolha um PDF|Choose a PDF/, 'antes o normalizador léxico aceitava');
  await assert.rejects(desk.readPDF(NUNCA), /Escolha um PDF|Choose a PDF/);
  assert.ok(!comandos.some(([c]) => c === 'ler_pdf'), 'o portão barra antes do ler_pdf');
});

test('P2-9: rótulos passam pelo portão (validPdf) antes do comando Rust', async () => {
  comandos.length = 0;
  await assert.rejects(desk.pdfPageLabelsGet(NUNCA), /Escolha um PDF|Choose a PDF/, 'antes respondia sem portão');
  await assert.rejects(desk.pdfPageLabelsSave({path: NUNCA, offset: 3}), /Escolha um PDF|Choose a PDF/);
  assert.ok(!comandos.some(([c]) => c.startsWith('casca_rotulos')), 'sem invoke fora do conjunto concedido');
  assert.deepEqual(await desk.pdfPageLabelsGet(PROVA), {offset: null});
  assert.deepEqual(await desk.pdfPageLabelsSave({path: PROVA, offset: -3}), {offset: -3});
  assert.deepEqual(await desk.pdfPageLabelsGet(PROVA), {offset: -3});
});

test('P2-12: revealCourseFolder abre a pasta da matéria pelo Rust', async () => {
  comandos.length = 0;
  assert.deepEqual(await desk.revealCourseFolder(), {ok: true});
  const aberturas = comandos.filter(([c]) => c === 'casca_curso_pasta_abrir');
  assert.equal(aberturas.length, 1, 'antes: {ok:true} sem abrir nada');
  assert.equal(aberturas[0][1].pasta, '/tmp/casca-editor-p2');
});

/* Fakes mínimos de DOM só para o caminho do drop nativo (o boot real
   não toca document fora dele): painel do leitor e bandeja do chat. */
class DataTransferDeTeste {
  constructor() {
    this.files = [];
    this.items = {add: (/** @type {any} */ f) => { this.files.push(f); }};
  }
  /** O `types` que o `wireDrop` fiel lê (`hasFiles`: ['Files']). */
  get types() { return this.files.length ? ['Files'] : []; }
}
class DragEventDeTeste {
  constructor(/** @type {string} */ tipo, /** @type {any} */ opts) {
    this.type = tipo;
    this.dataTransfer = opts?.dataTransfer;
    this.bubbles = opts?.bubbles === true;
    this.cancelable = opts?.cancelable === true;
  }
}
/** @param {any} valor o elemento que elementFromPoint devolve */
function instalarDocumentosDeTeste(valor) {
  dropDomCapturado = null;
  globalThis.document = {
    querySelectorAll: (/** @type {any} */ _s) => (valor.paineis || []),
    elementFromPoint: () => valor.ponto || null,
  };
  globalThis.DataTransfer = DataTransferDeTeste;
  globalThis.DragEvent = DragEventDeTeste;
}

test('P2-14: drop no painel entrega só o primeiro arquivo (files[0] fiel)', async () => {
  const painel = {
    getBoundingClientRect: () => ({left: 0, right: 500, top: 0, bottom: 500}),
    dispatchEvent: (/** @type {any} */ ev) => { dropDomCapturado = ev; return true; },
  };
  instalarDocumentosDeTeste({paineis: [painel], ponto: painel});
  await ouvinteDropPdf({payload: {paths: ['/a/Aula.pdf', '/b/Aula.pdf'], position: {x: 10, y: 10}, scaleFactor: 1}});
  assert.equal(dropDomCapturado.dataTransfer.files.length, 1);
  assert.equal(dropDomCapturado.dataTransfer.files[0].caminhoTauri, '/a/Aula.pdf');
});

test('P2-14: homônimos no chat resolvem por fila, na ordem da entrega', async () => {
  const chat = {
    closest: (/** @type {string} */ s) => (s === '#chat' ? chat : null),
    dispatchEvent: (/** @type {any} */ ev) => { dropDomCapturado = ev; return true; },
  };
  instalarDocumentosDeTeste({paineis: [], ponto: chat});
  comandos.length = 0;
  await ouvinteDropPdf({payload: {paths: ['/a/Aula.pdf', '/b/Aula.pdf'], position: {x: 10, y: 10}, scaleFactor: 1}});
  await desk.attachChatPDF({name: 'Aula.pdf'});
  await desk.attachChatPDF({name: 'Aula.pdf'});
  const validados = comandos.filter(([c]) => c === 'casca_chat_pdf_validar').map(([, a]) => a.caminho);
  assert.deepEqual(validados, ['/a/Aula.pdf', '/b/Aula.pdf'], 'antes: o mapa por nome devolvia só o segundo homônimo');
});

test('P2-14: drop no assistente vira drop DOM no #setup (mesmo sobre painel inerte) e firstRunResolveDrop resolve', async () => {
  const painel = {
    getBoundingClientRect: () => ({left: 0, right: 500, top: 0, bottom: 500}),
    dispatchEvent: () => { throw new Error('o painel inerte atrás do assistente não recebe o drop'); },
  };
  const setup = {
    closest: (/** @type {string} */ s) => (s === '#setup' ? setup : null),
    dispatchEvent: (/** @type {any} */ ev) => { dropDomCapturado = ev; return true; },
  };
  instalarDocumentosDeTeste({paineis: [painel], ponto: setup});
  comandos.length = 0;
  await ouvinteDropPdf({payload: {paths: ['/a/Aula.pdf', '/b/Lista.pdf'], position: {x: 10, y: 10}, scaleFactor: 1}});
  assert.ok(dropDomCapturado, 'o #setup recebeu o drop DOM');
  assert.equal(dropDomCapturado.type, 'drop');
  assert.equal(dropDomCapturado.bubbles, true);
  assert.equal(dropDomCapturado.cancelable, true);
  assert.deepEqual([...dropDomCapturado.dataTransfer.types], ['Files'], 'o wireDrop enxerga Files');
  assert.deepEqual(dropDomCapturado.dataTransfer.files.map((/** @type {any} */ f) => f.name), ['Aula.pdf', 'Lista.pdf']);
  assert.equal(dropDomCapturado.dataTransfer.files[0].path, '/a/Aula.pdf');
  assert.equal(dropDomCapturado.dataTransfer.files[0].caminhoTauri, '/a/Aula.pdf');
  const resolvido = await desk.firstRunResolveDrop(Array.from(dropDomCapturado.dataTransfer.files));
  assert.equal(resolvido.folder, '/a/Aula.pdf');
  const resolver = comandos.find(([c]) => c === 'casca_primeira_resolver');
  assert.deepEqual(resolver?.[1], {paths: ['/a/Aula.pdf', '/b/Lista.pdf']});
  await assert.rejects(
    desk.attachChatPDF({name: 'Aula.pdf', type: 'application/pdf'}),
    /err\.chatpdf\.notFile/,
  );
  assert.ok(comandos.some(([c]) => c === 'casca_escolher'), 'sem pendente do #setup, um anexo posterior cai no picker nativo');
  assert.ok(!comandos.some(([c]) => c === 'casca_chat_pdf_validar'), 'o drop do #setup não vaza o caminho para o chat');
});

test('P2-14: pasta solta no assistente também segue ao firstRunResolveDrop', async () => {
  const setup = {
    closest: (/** @type {string} */ s) => (s === '#setup' ? setup : null),
    dispatchEvent: (/** @type {any} */ ev) => { dropDomCapturado = ev; return true; },
  };
  instalarDocumentosDeTeste({paineis: [], ponto: setup});
  comandos.length = 0;
  await ouvinteDropPdf({payload: {paths: ['/a/PDFs'], position: {x: 10, y: 10}, scaleFactor: 1}});
  assert.equal(dropDomCapturado.dataTransfer.files[0].path, '/a/PDFs');
  await desk.firstRunResolveDrop(Array.from(dropDomCapturado.dataTransfer.files));
  const resolver = comandos.find(([c]) => c === 'casca_primeira_resolver');
  assert.deepEqual(resolver?.[1], {paths: ['/a/PDFs']});
});

test('P2-14: drop fora dos leitores não entrega drop DOM', async () => {
  const fora = {closest: () => null};
  instalarDocumentosDeTeste({paineis: [], ponto: fora});
  comandos.length = 0;
  await ouvinteDropPdf({payload: {paths: ['/a/Aula.pdf'], position: {x: 10, y: 10}, scaleFactor: 1}});
  assert.equal(dropDomCapturado, null, 'nada de drop DOM fora dos leitores');
  assert.ok(!comandos.some(([c]) => c === 'casca_chat_pdf_validar' || c === 'casca_primeira_resolver'));
});

test('P2-14: diálogo de refs do tutor continua recebendo o drop fora do assistente', async () => {
  const dialogo = {
    closest: (/** @type {string} */ s) => (s === '#tutor-pdf-dialog' ? dialogo : null),
    dispatchEvent: (/** @type {any} */ ev) => { dropDomCapturado = ev; return true; },
  };
  instalarDocumentosDeTeste({paineis: [], ponto: dialogo});
  await ouvinteDropPdf({payload: {paths: ['/a/Ref.pdf'], position: {x: 10, y: 10}, scaleFactor: 1}});
  assert.equal(dropDomCapturado.dataTransfer.files[0].path, '/a/Ref.pdf');
  assert.equal(dropDomCapturado.dataTransfer.files[0].caminhoTauri, '/a/Ref.pdf');
});

/* ---- Fábrica do estudo: escopo, ids, teto e evicção ---- */
/** Mundo sintético da fábrica: loja em mapa + curso/sessão mutáveis. */
const mundoFabricaFake = new Map();
let cursoFabricaFake = 'curso-b1';
const invokeFabricaFake = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
  if (comando === 'casca_estudo_ler') return mundoFabricaFake.get(args.nome) ?? null;
  if (comando === 'casca_estudo_gravar') { mundoFabricaFake.set(args.nome, args.texto); return null; }
  if (comando === 'casca_estudo_quarentenar') {
    const bruto = mundoFabricaFake.get(args.nome);
    if (bruto == null) return null;
    const bak = args.nome.replace(/\.json$/, `.corrupt-${args.carimbo}.json`);
    mundoFabricaFake.set(bak, bruto);
    mundoFabricaFake.delete(args.nome);
    return bak;
  }
  return undefined;
};
const estudoFabricaFake = criarMetodosEstudo({
  invoke: invokeFabricaFake, nucleos, ajudantes,
  cursoAtual: () => ({id: cursoFabricaFake, name: 'Curso', pastaCurso: ''}),
  sessaoAtual: () => ({conversationId: 'sessao-fabrica'}),
  pdfPartida: () => PROVA,
  caminhosAutorizados: () => [PROVA],
  sementeDeProva: () => false,
});
const itemFabricaFake = {
  kind: 'note', quote: 'trecho', note: 'nota da fábrica',
  ref: {name: 'prova.pdf', rel: 'prova.pdf', path: PROVA, page: 1},
};

test('P2-10: ler, trocar de matéria e salvar recusa; voltar e salvar passa', async () => {
  mundoFabricaFake.clear();
  cursoFabricaFake = 'curso-b1';
  await estudoFabricaFake.metodos.studyNotesRead({});
  const salvo = await estudoFabricaFake.metodos.studyNotesSave({mode: 'add', item: itemFabricaFake});
  assert.equal(salvo.items.length, 1);
  cursoFabricaFake = 'curso-b2';
  await assert.rejects(
    estudoFabricaFake.metodos.studyNotesSave({mode: 'add', item: {...itemFabricaFake, note: 'trocada'}}),
    /A sessão mudou; reabra as anotações antes de salvar\./,
    'antes: salvava em silêncio na matéria nova',
  );
  const loja = JSON.parse(mundoFabricaFake.get('pdf-notes.json') || '{}');
  assert.deepEqual(Object.keys(loja), ['curso-b1'], 'nada foi gravado no escopo novo');
  cursoFabricaFake = 'curso-b1';
  const removido = await estudoFabricaFake.metodos.studyNotesSave({mode: 'remove', id: salvo.items[0].id});
  assert.equal(removido.items.length, 0);
  cursoFabricaFake = 'curso-b2';
  await assert.rejects(
    estudoFabricaFake.metodos.studyNotesUndo(removido.undoToken),
    /A sessão mudou; reabra as anotações antes de desfazer\./,
  );
  cursoFabricaFake = 'curso-b1';
  const desfeito = await estudoFabricaFake.metodos.studyNotesUndo(removido.undoToken);
  assert.equal(desfeito.items.length, 1, 'o token não é consumido pela recusa');
});

test('P2-17: id de anotação nova nasce com o prefixo n- fiel', async () => {
  cursoFabricaFake = 'curso-b1';
  const salvo = await estudoFabricaFake.metodos.studyNotesSave({
    mode: 'add', item: {...itemFabricaFake, note: 'nota do id'},
  });
  const nova = salvo.items.find((/** @type {any} */ i) => i.note === 'nota do id');
  assert.match(nova.id, /^n-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, 'antes: uuid nu');
});

test('P2-16: loja acima de 4 MiB conta corrompida e é quarentenada no salvar', async () => {
  cursoFabricaFake = 'curso-b1';
  const escopo = (await estudoFabricaFake.metodos.studyNotesRead({})).scope;
  const itemLoja = {id: 'n-antiga', kind: 'note', quote: 'q', note: 'antiga', ref: {name: 'prova.pdf', rel: '', path: PROVA, page: 1}, createdAt: 1, updatedAt: 1};
  const textoGrande = JSON.stringify({[escopo]: [itemLoja], pad: 'x'.repeat(5 * 1024 * 1024)});
  mundoFabricaFake.set('pdf-notes.json', textoGrande);
  const lido = await estudoFabricaFake.metodos.studyNotesRead({});
  assert.deepEqual(lido.items, [], 'antes: a loja de 5 MiB lia normal');
  await estudoFabricaFake.metodos.studyNotesSave({mode: 'add', item: {...itemFabricaFake, note: 'depois da quarentena'}});
  const bak = [...mundoFabricaFake.keys()].find((k) => k.startsWith('pdf-notes.corrupt-'));
  assert.ok(bak, 'a loja grande foi preservada com quarentena');
  assert.equal(mundoFabricaFake.get(bak), textoGrande);
});

test('P2-11: evicção por ordem de chave como na fiel (paridade pinada)', async () => {
  cursoFabricaFake = 'curso-b1';
  const loja501 = {};
  for (let i = 0; i <= 500; i++) loja501[`k${String(i).padStart(3, '0')}`] = [];
  mundoFabricaFake.set('pdf-notes.json', JSON.stringify(loja501));
  await estudoFabricaFake.metodos.studyNotesSave({mode: 'add', item: {...itemFabricaFake, note: 'evicção'}});
  const chaves = Object.keys(JSON.parse(mundoFabricaFake.get('pdf-notes.json') || '{}'));
  assert.equal(chaves.length, 500);
  assert.ok(!chaves.includes('k000') && !chaves.includes('k001'), 'os mais antigos na ordem das chaves saem');
  assert.ok(chaves.includes('k002') && chaves.includes('curso-b1'));
});

test('P2-10b: antes da primeira leitura a guarda não barra (desvio pinado)', async () => {
  const fresco = criarMetodosEstudo({
    invoke: invokeFabricaFake, nucleos, ajudantes,
    cursoAtual: () => ({id: 'curso-b1', name: 'Curso', pastaCurso: ''}),
    sessaoAtual: () => ({conversationId: 'sessao-fabrica'}),
    pdfPartida: () => PROVA,
    caminhosAutorizados: () => [PROVA],
    sementeDeProva: () => false,
  });
  const salvo = await fresco.metodos.studyNotesSave({mode: 'add', item: {...itemFabricaFake, note: 'sem ler antes'}});
  assert.ok(salvo.items.some((/** @type {any} */ i) => i.note === 'sem ler antes'));
});
