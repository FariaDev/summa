// @ts-check
/* B.11 fatia 3: importação fiel da 1.5.3 (B7#2) e paridade da fila do dia
   (B7a) — diálogo real → montarIndice de verdade (pdf.js em Node, raster em
   branco como no fixture da 1.5.3) → confirmar/publicar → texto buscável;
   arXiv com fixture que representa a resposta local (sem rede externa);
   agenda: item novo vence hoje, id legado migra, dueLabel do núcleo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosLivros, idDoArxiv} from '../casca-real/livros-shim.mjs';
import {criarMetodosEstudo, sha1Hex} from '../casca-real/estudo-shim.mjs';
import {montarIndice} from '../casca-real/src/livros/indice-livro.mjs';
import {gerarPdfSintetico} from '../scripts/gerar-pdf-sintetico.mjs';

const require = createRequire(import.meta.url);
const AGORA = Date.parse('2026-12-11T12:00:00-03:00');
const b64 = (bytes) => Buffer.from(bytes).toString('base64');
const PDF = gerarPdfSintetico();

/** O indexador fiel em Node: pdf.js real, raster em branco (só o texto importa). */
async function indexarNoNode(bytes, progresso, opcoes) {
  const pdfjs = await import(pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);
  const loading = pdfjs.getDocument({
    data: new Uint8Array(bytes), isEvalSupported: false, verbosity: 0, useSystemFonts: false,
    standardFontDataUrl: pathToFileURL(require.resolve('pdfjs-dist/package.json').replace('package.json', 'standard_fonts/')).href,
  });
  try {
    const doc = await loading.promise;
    const rasterizar = async (page, _escala, primeira) => {
      const {width, height} = page.getViewport({scale: 54 / 72});
      const w = Math.ceil(width); const h = Math.ceil(height);
      return {
        imagem: {width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(255)},
        capa: primeira ? 'ZmFrZS1jYXBh' : null,
      };
    };
    return await montarIndice(doc, {rasterizar, progresso, ...opcoes});
  } finally {
    await loading.destroy();
  }
}

function criarMundo() {
  const estudo = new Map();
  const livros = new Map();
  const chamadas = {arxiv: 0, lerPdf: 0};
  const invoke = async (comando, args = {}) => {
    switch (comando) {
      case 'casca_estudo_ler': return estudo.get(args.nome) ?? null;
      case 'casca_estudo_gravar': estudo.set(args.nome, args.texto); return null;
      case 'casca_livros_listar': return [...new Set([...livros.keys()].map((k) => k.split('/')[0]))];
      case 'casca_livro_ler': return livros.get(`${args.id}/${args.nome}`) ?? null;
      case 'casca_livro_gravar': livros.set(`${args.id}/${args.nome}`, args.base64); return null;
      case 'casca_livro_bak': {
        const chave = `${args.id}/${args.nome}`;
        if (!livros.has(chave)) return false;
        livros.set(`${chave}.bak`, livros.get(chave));
        livros.delete(chave);
        return true;
      }
      case 'ler_pdf':
        chamadas.lerPdf++;
        assert.equal(args.caminho, '/iso/importado-teste.pdf');
        return b64(PDF);
      case 'casca_arxiv_baixar':
        chamadas.arxiv++;
        assert.equal(args.id, '2401.00001v1');
        return {pdfBase64: b64(PDF), titulo: 'Paper Fixture B11'};
      default:
        throw new Error(`invoke fake sem dono: ${comando} ${JSON.stringify(args)}`);
    }
  };
  return {estudo, livros, chamadas, invoke};
}

const CURSO = {id: 'curso-b1', name: 'Estudo (B.1)', pastaCurso: ''};

function depsEstudo(mundo) {
  return {
    invoke: mundo.invoke, nucleos, ajudantes,
    agora: () => AGORA,
    cursoAtual: () => CURSO,
    sessaoAtual: () => ({sessionId: 'sessao-f3', conversationId: 'sessao-f3'}),
    planoAtual: () => null,
    pdfPartida: () => '/iso/livro.pdf',
    coletarTutor: async () => '{}',
    caminhosAutorizados: () => ['/iso/livro.pdf'],
    livrosIds: async () => [],
    dadosIniciais: () => null,
    abrirPdf: async () => null,
    capturarTela: async () => { throw new Error('sem captura'); },
    fusoHorario: () => 180,
  };
}

function depsLivros(mundo, extras = {}) {
  const progressos = [];
  let indexacoes = 0;
  return {
    deps: {
      invoke: mundo.invoke, nucleos, ajudantes,
      coletarTutor: async () => '{}',
      enviarTextoTutor: async () => 'ok',
      pararTutor: async () => null,
      emitirTutorLivro: () => null,
      escolherPdf: async () => ({name: 'importado-teste.pdf', path: '/iso/importado-teste.pdf'}),
      indexar: async (bytes, progresso, opcoes) => { indexacoes++; return indexarNoNode(bytes, progresso, opcoes); },
      emitirProgressoLivros: (progresso) => progressos.push(progresso),
      lerItensLivro: async () => [],
      ...extras,
    },
    progressos,
    indexacoes: () => indexacoes,
  };
}

/* ---- B7#2: importação pelo diálogo até o texto buscável ---- */

test('importar: diálogo → indexa → confirmar publica → texto no índice buscável', async () => {
  const mundo = criarMundo();
  const {deps, progressos, indexacoes} = depsLivros(mundo);
  const livros = criarMetodosLivros(deps).metodos;

  const montagem = await livros.livrosImportar();
  assert.equal(montagem.estado, 'confirmar');
  assert.match(montagem.id, /^[a-f0-9]{64}$/);
  assert.equal(montagem.titulo, 'importado-teste');
  assert.deepEqual(montagem.secoes.map((s) => s.titulo), [
    'Capitulo Um Fundamentos', 'Secao Dois Aplicacoes', 'Capitulo Tres Exercicios',
  ]);
  assert.equal(montagem.marcadoresRecusados, false);
  assert.equal(indexacoes(), 1);
  assert.deepEqual(progressos[0], {titulo: 'importado-teste', pagina: 0, total: 0});
  assert.deepEqual(progressos.at(-1), {titulo: 'importado-teste', pagina: 3, total: 3});

  const listagem = await livros.livrosListar();
  assert.deepEqual(listagem.pendente, {
    id: montagem.id, titulo: montagem.titulo,
    secoes: montagem.secoes, marcadoresRecusados: false,
  }, 'pendente volta na listagem como na 1.5.3 (sem o campo estado)');
  assert.ok(!listagem.livros.some((l) => l.titulo === 'importado-teste'), 'nada publicado antes do confirmar');

  assert.deepEqual(await livros.livrosConfirmar('id-errado', true), {estado: 'cancelado'});
  const publicado = await livros.livrosConfirmar(montagem.id, true);
  assert.equal(publicado.estado, 'concluido');
  assert.equal(publicado.livro.titulo, 'importado-teste');
  assert.equal(publicado.livro.paginas, 3);

  const aberto = await livros.livrosAbrir(montagem.id);
  const textos = aberto.indice.blocos.map((b) => b.texto || '').join('\n');
  assert.equal(aberto.indice.formulas, 2, 'livro novo entra com cada fórmula num trecho só');
  assert.match(textos, /termoBuscavelZebra/, 'o texto do PDF arbitrário está no corpus do porte');
  assert.equal(mundo.livros.get(`${montagem.id}/livro.pdf`) != null, true, 'pdf publicado na loja');
});

test('importar: Cancelar descarta a montagem e nada entra na estante', async () => {
  const mundo = criarMundo();
  const {deps} = depsLivros(mundo);
  const livros = criarMetodosLivros(deps).metodos;
  const montagem = await livros.livrosImportar();
  assert.equal(montagem.estado, 'confirmar');
  assert.deepEqual(await livros.livrosConfirmar(montagem.id, false), {estado: 'cancelado'});
  const {livros: lista, pendente} = await livros.livrosListar();
  assert.equal(pendente, null);
  assert.ok(!lista.some((l) => l.titulo === 'importado-teste'));
});

test('importar: mesmo PDF de novo conclui sem reindexar (dedupe por sha256)', async () => {
  const mundo = criarMundo();
  const {deps, indexacoes} = depsLivros(mundo);
  const livros = criarMetodosLivros(deps).metodos;
  const montagem = await livros.livrosImportar();
  await livros.livrosConfirmar(montagem.id, true);
  const deNovo = await livros.livrosImportar();
  assert.equal(deNovo.estado, 'concluido');
  assert.equal(deNovo.livro.id, montagem.id);
  assert.equal(indexacoes(), 1, 'a segunda importação não reindexou');
});

test('importar: diálogo cancelado não indexa nem publica', async () => {
  const mundo = criarMundo();
  const {deps, indexacoes} = depsLivros(mundo, {escolherPdf: async () => null});
  const livros = criarMetodosLivros(deps).metodos;
  assert.deepEqual(await livros.livrosImportar(), {estado: 'cancelado'});
  assert.equal(indexacoes(), 0);
  assert.equal(mundo.chamadas.lerPdf, 0);
});

test('importar: segunda importação durante a primeira responde ocupado', async () => {
  const mundo = criarMundo();
  let liberar;
  const trava = new Promise((resolve) => { liberar = resolve; });
  const {deps} = depsLivros(mundo, {
    indexar: async (bytes, progresso) => { await trava; return indexarNoNode(bytes, progresso); },
  });
  const livros = criarMetodosLivros(deps).metodos;
  const primeira = livros.livrosImportar();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(await livros.livrosImportar(), {estado: 'ocupado'});
  assert.deepEqual(await livros.livrosImportarArxiv('2401.00001v1'), {estado: 'ocupado'});
  liberar();
  assert.equal((await primeira).estado, 'confirmar');
});

test('importar: sem índice restaurado, origem não-títulos publica direto', async () => {
  const mundo = criarMundo();
  const indiceDireto = {
    versao: 2, titulo: '', paginas: 3, secoes: [], capitulos: 0, blocos: [],
    semTexto: [], paginasRespostas: [], origemSumario: null, marcadoresRecusados: false,
    operacoes: [], respostas: {},
  };
  const {deps} = depsLivros(mundo, {indexar: async () => ({indice: indiceDireto, capa: null})});
  const livros = criarMetodosLivros(deps).metodos;
  const resultado = await livros.livrosImportar();
  assert.equal(resultado.estado, 'concluido');
  assert.equal(resultado.livro.titulo, 'importado-teste');
});

/* ---- B7#2: arXiv (fixture local; rede real fora da prova) ---- */

test('arxiv: idDoArxiv aceita as formas fiéis e recusa o resto', () => {
  assert.equal(idDoArxiv('https://arxiv.org/abs/1706.03762v7'), '1706.03762v7');
  assert.equal(idDoArxiv('arxiv.org/pdf/1706.03762.pdf'), '1706.03762');
  assert.equal(idDoArxiv('arXiv: 2401.00001'), '2401.00001');
  assert.equal(idDoArxiv('2401.00001'), '2401.00001');
  assert.equal(idDoArxiv('https://arxiv.org/abs/cs/0501001'), 'cs/0501001');
  assert.equal(idDoArxiv('https://example.com/abs/1706.03762'), null);
  assert.equal(idDoArxiv('baixa isso pra mim'), null);
  assert.equal(idDoArxiv(''), null);
  assert.equal(idDoArxiv(undefined), null);
});

test('arxiv: importar baixa pela fixture, indexa e publica com o título da API', async () => {
  const mundo = criarMundo();
  const {deps, progressos} = depsLivros(mundo);
  const livros = criarMetodosLivros(deps).metodos;
  const montagem = await livros.livrosImportarArxiv('https://arxiv.org/abs/2401.00001v1');
  assert.equal(mundo.chamadas.arxiv, 1);
  assert.equal(montagem.estado, 'confirmar');
  assert.equal(montagem.titulo, 'Paper Fixture B11');
  assert.deepEqual(progressos[0], {titulo: 'arXiv:2401.00001v1', pagina: 0, total: 0});
  const publicado = await livros.livrosConfirmar(montagem.id, true);
  assert.equal(publicado.estado, 'concluido');
  assert.equal(publicado.livro.titulo, 'Paper Fixture B11');
});

test('arxiv: texto inválido responde invalido sem tocar a rede', async () => {
  const mundo = criarMundo();
  const {deps} = depsLivros(mundo);
  const livros = criarMetodosLivros(deps).metodos;
  assert.deepEqual(await livros.livrosImportarArxiv('não é um link'), {estado: 'invalido'});
  assert.equal(mundo.chamadas.arxiv, 0);
});

/* ---- B7a: fila do dia lida como a 1.5.3 lê ---- */

function diaLocalEsperado(segundos) {
  return Number(nucleos.studystats.dayNumber(segundos, 180, true));
}

test('agenda: item novo nasce vencendo hoje (due = dia local, não 0)', async () => {
  const mundo = criarMundo();
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const item = {
    question: 'O que é uma função contínua?', attempt: 'a', difficulty: '',
    ref: {name: 'sintetico.pdf', page: 2, path: ''},
  };
  await estudo.metodos.reviewSave({courseId: 'curso-b1', mode: 'add', item});
  const hoje = await estudo.metodos.studyReviewToday();
  const achado = hoje.all.find((n) => n.question === item.question);
  assert.ok(achado);
  assert.equal(achado.due, diaLocalEsperado(Math.floor(AGORA / 1000)));
  assert.equal(achado.dueNow, true);
  assert.equal(hoje.summary.due, 1);
  assert.equal(
    hoje.summary.dueLabel,
    ajudantes.textoBend(nucleos.reviewschedule.dueCount(1)),
    'dueLabel é o texto do núcleo fiel, não o número cru',
  );
});

test('agenda: id legado (sha1 do legacyKeySource) migra para o estável sem duplicar', async () => {
  const mundo = criarMundo();
  const itemBase = {
    question: 'Vale a|b sempre?', attempt: 'sim', difficulty: '',
    ref: {name: 'sintetico.pdf', page: 2, path: ''},
  };
  const fonteLegada = nucleos.reviewschedule.legacyKeySource(
    itemBase.question, itemBase.ref.name, itemBase.ref.page, itemBase.ref.path, '',
  );
  const fonteEstavel = nucleos.reviewschedule.keySource(
    itemBase.question, itemBase.ref.name, itemBase.ref.page, itemBase.ref.path, '',
  );
  assert.notEqual(fonteLegada, fonteEstavel, 'o pipe escapado separa legado de estável');
  const hojeNum = diaLocalEsperado(Math.floor(AGORA / 1000));
  mundo.estudo.set('review.json', JSON.stringify({'curso-b1': [itemBase]}));
  mundo.estudo.set('review-schedule.json', JSON.stringify({
    version: 1,
    courses: {'curso-b1': {items: [{
      ...itemBase, id: sha1Hex(String(fonteLegada)).slice(0, 16),
      active: true, createdAt: 0, due: hojeNum + 5, interval: 6, reps: 2, lapses: 0,
      lastResult: null, history: [],
    }]}},
  }));
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const hoje = await estudo.metodos.studyReviewToday();
  assert.equal(hoje.all.length, 1, 'sem item duplicado nascendo vencendo hoje');
  assert.equal(hoje.all[0].id, sha1Hex(String(fonteEstavel)).slice(0, 16));
  assert.equal(hoje.all[0].due, hojeNum + 5, 'o vencimento migrado é preservado');
  assert.equal(hoje.summary.due, 0);
});

test('agenda: runtime semeado consistente mantém due e contagem nos dois motores', async () => {
  // Mesmo desenho da semente visual B7a: 2 vencendo (um atrasado), 2 futuros.
  const mundo = criarMundo();
  const hojeNum = diaLocalEsperado(Math.floor(AGORA / 1000));
  const itens = [
    {question: 'Atrasada vence hoje?', due: hojeNum - 1},
    {question: 'De hoje vence hoje?', due: hojeNum},
    {question: 'De amanhã vence hoje?', due: hojeNum + 1},
    {question: 'Longe vence hoje?', due: hojeNum + 3},
  ].map(({question, due}) => {
    const base = {question, attempt: '', difficulty: '', ref: {name: 'sintetico.pdf', page: 2, path: ''}};
    const fonte = nucleos.reviewschedule.keySource(question, 'sintetico.pdf', 2, '', '');
    return {...base, id: sha1Hex(String(fonte)).slice(0, 16), agenda: {due}};
  });
  mundo.estudo.set('review.json', JSON.stringify({'curso-b1': itens.map(({question, attempt, difficulty, ref}) => ({question, attempt, difficulty, ref}))}));
  mundo.estudo.set('review-schedule.json', JSON.stringify({
    version: 1,
    courses: {'curso-b1': {items: itens.map(({agenda, ...item}) => ({
      ...item, active: true, createdAt: 0, interval: 1, reps: 1, lapses: 0,
      lastResult: null, history: [], due: agenda.due,
    }))}},
  }));
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const hoje = await estudo.metodos.studyReviewToday();
  assert.equal(hoje.summary.due, 2);
  assert.equal(hoje.items.length, 2);
  assert.equal(hoje.all.length, 4);
});
