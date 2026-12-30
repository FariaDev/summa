// @ts-check
/* Regeneração do índice ao abrir (RESULTADO-FIX-EDITOR-SCROLL, item 1):
   livro com indice.json de versão antiga é refeito dos bytes via
   deps.indexar, como no `abrir` da 1.5.3 (leitura-host.cjs:129-132).
   Sem o ramo no livrosAbrir do porte, o indexador nunca é chamado na
   abertura e o livro abre com o índice velho. Fakes nomeados para o I/O
   (arquivos do livro e indexador); ajudantes são os puros reais. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {criarMetodosLivros} from '../casca-real/livros-shim.mjs';
import {indiceCorrigido, remapearPonto} from '../casca-real/src/livros/blocos-ajustes.mjs';
import {derivarSecoes} from '../casca-real/src/livros/secao-capitulo.mjs';
import {VERSAO_INDICE} from '../casca-real/src/livros/indice-versao.mjs';

const ID_LIVRO = 'a'.repeat(64);
const ajudantesReais = {derivarSecoes, indiceCorrigido, remapearPonto, VERSAO_INDICE};

/** @param {unknown} valor */
const b64DeJson = (valor) => Buffer.from(JSON.stringify(valor), 'utf8').toString('base64');
const b64DeTexto = (/** @type {string} */ texto) => Buffer.from(texto, 'utf8').toString('base64');

/**
 * invoke fake dos arquivos do livro: lê/grava o mapa `arquivos` (nome → base64)
 * e anota as gravações em `gravacoes`.
 * @param {Map<string, string>} arquivos @param {string[]} gravacoes
 */
function criarInvokeLivroFake(arquivos, gravacoes) {
  return async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_livro_ler') return arquivos.get(args.nome) ?? null;
    if (comando === 'casca_livro_gravar') {
      gravacoes.push(args.nome);
      arquivos.set(args.nome, args.base64);
      return null;
    }
    throw new Error(`comando inesperado no fake de arquivos do livro: ${comando}`);
  };
}

/** @param {any} indiceGerado */
function criarIndexadorFake(indiceGerado) {
  let chamadas = 0;
  /** @type {any} */
  let opcoes;
  return {
    chamadas: () => chamadas,
    opcoes: () => opcoes,
    indexar: async (/** @type {Uint8Array} */ bytes, /** @type {unknown} */ _progresso, /** @type {any} */ pedidas) => {
      chamadas += 1;
      opcoes = pedidas;
      assert.ok(bytes instanceof Uint8Array && bytes.length > 0, 'indexador recebe os bytes do PDF');
      return {indice: indiceGerado, capa: ''};
    },
  };
}

/** Índice antigo (versão 2): página 1 com parágrafo de corpo (221 caracteres). */
function indiceAntigo() {
  return {
    versao: 2, titulo: 'Livro antigo', paginas: 2, capitulos: 1,
    origemSumario: 'titulos', operacoes: [], semTexto: [], paginasRespostas: [],
    secoes: [{titulo: 'Capítulo 1', pagina: 1, nivel: 1}],
    blocos: [
      {pagina: 1, passo: 1, tipo: 'texto', texto: 'x'.repeat(221), caixa: [56, 652, 480, 64]},
      {pagina: 1, passo: 2, tipo: 'figura', caixa: [120, 120, 200, 90]},
      {pagina: 2, passo: 1, tipo: 'texto', texto: 'y'.repeat(200), caixa: [56, 652, 480, 64]},
    ],
  };
}

/** Índice refeito (versão atual): página 1 em linhas curtas, 6 passos. */
function indiceRegenerado() {
  const texto = (/** @type {number} */ passo) => ({
    pagina: 1, passo, tipo: 'texto', texto: 'linha curta', caixa: [56, 600 - passo * 20, 480, 16],
  });
  return {
    versao: VERSAO_INDICE, titulo: 'Título gerado', paginas: 2, capitulos: 1,
    origemSumario: 'titulos', semTexto: [], paginasRespostas: [],
    secoes: [{titulo: 'Outra seção', pagina: 1, nivel: 1}],
    blocos: [
      texto(1), texto(2), texto(3), texto(4),
      {pagina: 1, passo: 5, tipo: 'figura', caixa: [120, 200, 200, 90]},
      {pagina: 1, passo: 6, tipo: 'figura', caixa: [120, 320, 200, 90]},
      {pagina: 2, passo: 1, tipo: 'texto', texto: 'fecho', caixa: [56, 652, 480, 16]},
    ],
  };
}

/**
 * @param {any} indiceGravado @param {ReturnType<typeof criarIndexadorFake>|undefined} indexador
 */
function montarMetodos(indiceGravado, indexador) {
  const arquivos = new Map([
    ['indice.json', b64DeJson(indiceGravado)],
    ['livro.pdf', b64DeTexto('PDFSINTETICO')],
  ]);
  /** @type {string[]} */
  const gravacoes = [];
  const metodos = criarMetodosLivros({
    invoke: criarInvokeLivroFake(arquivos, gravacoes),
    nucleos: {livros: {}},
    ajudantes: ajudantesReais,
    ...(indexador ? {indexar: indexador.indexar} : {}),
  }).metodos;
  return {metodos, arquivos, gravacoes};
}

test('abrir livro com índice de versão antiga regenera dos bytes e grava o novo', async () => {
  const indexador = criarIndexadorFake(indiceRegenerado());
  const {metodos, arquivos, gravacoes} = montarMetodos(indiceAntigo(), indexador);
  const aberto = await metodos.livrosAbrir(ID_LIVRO);
  assert.equal(indexador.chamadas(), 1, 'indexador chamado uma vez na abertura');
  assert.equal(aberto.indice.versao, VERSAO_INDICE, 'índice devolvido é o regenerado');
  assert.equal(aberto.indice.titulo, 'Livro antigo', 'título do anterior é preservado (indiceRemontado)');
  assert.ok(aberto.indice.secoes.some((/** @type {any} */ s) => s.titulo === 'Capítulo 1'), 'sumário de títulos do anterior é preservado');
  assert.equal(aberto.indice.blocos.filter((/** @type {any} */ b) => b.pagina === 1).length, 6, 'página 1 refeita com 6 blocos');
  assert.deepEqual(aberto.leitura.leuAte, {pagina: 1, passo: 6}, 'página 1 refeita é capa: piso abre no passo 6');
  assert.ok(gravacoes.includes('indice.json'), 'índice regenerado é gravado');
  const gravado = JSON.parse(Buffer.from(arquivos.get('indice.json') || '', 'base64').toString('utf8'));
  assert.equal(gravado.versao, VERSAO_INDICE, 'indice.json gravado já está na versão atual');
});

test('abrir livro já na versão atual não chama o indexador', async () => {
  const atual = {...indiceAntigo(), versao: VERSAO_INDICE};
  const indexador = criarIndexadorFake(indiceRegenerado());
  const {metodos} = montarMetodos(atual, indexador);
  const aberto = await metodos.livrosAbrir(ID_LIVRO);
  assert.equal(indexador.chamadas(), 0, 'indexador não chamado');
  assert.equal(aberto.indice.titulo, 'Livro antigo', 'índice gravado é o devolvido');
  assert.deepEqual(aberto.leitura.leuAte, {pagina: 1, passo: 0}, 'com corpo na página 1, abre sem revelar');
});

test('sem indexador ligado, versão antiga abre com o índice gravado', async () => {
  const {metodos} = montarMetodos(indiceAntigo(), undefined);
  const aberto = await metodos.livrosAbrir(ID_LIVRO);
  assert.equal(aberto.indice.versao, 2, 'sem indexador, nada é refeito (guarda do abrir fiel)');
});

test('refazer o índice repete a numeração com que o livro entrou na estante', async () => {
  for (const [gravado, pedido] of [[{}, false], [{formulas: true}, true], [{formulas: 2}, 2]]) {
    const indexador = criarIndexadorFake(indiceRegenerado());
    const {metodos} = montarMetodos({...indiceAntigo(), ...(/** @type {object} */ (gravado))}, indexador);
    await metodos.livrosAbrir(ID_LIVRO);
    assert.deepEqual(indexador.opcoes(), {formulas: pedido});
  }
});

test('livro já indexado, com fórmula partida, continua igual ao ser reaberto', async () => {
  const bloco = (/** @type {number} */ passo, /** @type {string} */ tipo, /** @type {string} */ texto, /** @type {object} */ mais = {}) =>
    ({pagina: 1, passo, tipo, texto, caixa: [60, 100 + passo * 20, 200, 12], exercicio: null, ...mais});
  const gravado = {
    ...indiceAntigo(), versao: VERSAO_INDICE,
    blocos: [bloco(1, 'texto', 'x'.repeat(200)), bloco(2, 'nota', 'n'), bloco(3, 'texto', 'b − a n'),
      bloco(4, 'texto', 'S_n = ∑ f(x_i)'), bloco(5, 'nota', 'i=1'), bloco(6, 'texto', 'Um aviso solto.'),
      bloco(7, 'exercicio', '1.1 Calcule.', {exercicio: '1.1', exercicioId: '1:7'})],
    operacoes: [{pagina: 1, tipo: 'tirar', alvos: [{tipo: 'texto', caixa: [60, 220, 200, 12]}]}],
  };
  const indexador = criarIndexadorFake(indiceRegenerado());
  const {metodos, arquivos, gravacoes} = montarMetodos(gravado, indexador);
  arquivos.set('leitura.json', b64DeJson({pagina: 1, leuAte: {pagina: 1, passo: 4}}));
  arquivos.set('marcas.json', b64DeJson({paginas: [], trechos: [{id: 'a'.repeat(36), pagina: 1, passo: 4, texto: 'S_n = ∑ f(x_i)', nota: 'rever'}]}));
  arquivos.set('exercicios.json', b64DeJson({'1:7': {hints: [], attempts: [{text: '2', correct: false}], seen: false, noted: true}}));
  const antes = new Map(arquivos);
  const primeira = await metodos.livrosAbrir(ID_LIVRO);
  const segunda = await metodos.livrosAbrir(ID_LIVRO);
  assert.deepEqual(segunda, primeira);
  assert.equal(indexador.chamadas(), 0);
  assert.deepEqual(gravacoes, [], 'abrir não grava nada');
  assert.deepEqual(arquivos, antes);
  assert.deepEqual(segunda.leitura.leuAte, {pagina: 1, passo: 4});
  assert.equal(segunda.indice.blocos.find((/** @type {any} */ b) => b.passo === 4).texto, 'S_n = ∑ f(x_i)');
  assert.equal(segunda.indice.blocos.length, 6, 'a correção à mão continua valendo');
  const {trechos} = await metodos.livrosMarcas(ID_LIVRO);
  assert.deepEqual(trechos.map((/** @type {any} */ x) => [x.passo, x.nota]), [[4, 'rever']]);
});
