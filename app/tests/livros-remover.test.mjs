// @ts-check
/* Renomear e tirar um livro da estante: nada do que o aluno fez some, e desfazer
   ou adicionar o mesmo PDF traz o livro de volta. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {criarMetodosLivros} from '../casca-real/livros-shim.mjs';
import {VERSAO_INDICE} from '../casca-real/src/livros/indice-versao.mjs';
import {derivarSecoes, abreCapitulo} from '../casca-real/src/livros/secao-capitulo.mjs';
import {indiceCorrigido, remapearPonto} from '../casca-real/src/livros/blocos-ajustes.mjs';
import livros from '../casca-real/src/generated/livros.core.js';

const PDF = Buffer.from('PDF inventado');
const ID = createHash('sha256').update(PDF).digest('hex');
const b64 = (/** @type {any} */ v) => Buffer.from(JSON.stringify(v)).toString('base64');

function montar() {
  const arquivos = new Map([
    ['livro.pdf', PDF.toString('base64')], ['capa.png', 'Y2FwYQ=='],
    ['indice.json', b64({versao: VERSAO_INDICE, titulo: 'Livro', paginas: 1, semTexto: [], paginasRespostas: [], secoes: [{titulo: 'Um', pagina: 1, nivel: 1}], blocos: [{pagina: 1, passo: 1, tipo: 'texto', texto: 'x', caixa: [0, 0, 9, 9]}]})],
    ['leitura.json', b64({pagina: 1, leuAte: {pagina: 1, passo: 1}, ativa: true})],
    ['marcas.json', b64({marcas: ['minha']})],
  ]);
  let indexou = 0;
  const {metodos} = criarMetodosLivros(/** @type {any} */ ({
    nucleos: {livros}, ajudantes: {derivarSecoes, abreCapitulo, indiceCorrigido, remapearPonto, VERSAO_INDICE},
    escolherPdf: async () => ({path: '/x/Outro nome.pdf', name: 'Outro nome.pdf'}),
    indexar: async () => { indexou += 1; throw new Error('o livro já existe'); },
    invoke: async (/** @type {string} */ comando, /** @type {any} */ {nome, base64} = {}) => {
      if (comando === 'casca_livros_listar') return [ID];
      if (comando === 'ler_pdf') return PDF.toString('base64');
      if (comando === 'casca_livro_gravar') return void arquivos.set(nome, base64);
      return arquivos.get(nome) ?? null;
    },
  }));
  const titulos = async () => (await metodos.livrosListar()).livros.map((/** @type {any} */ l) => l.titulo);
  return {metodos, arquivos, titulos, indexou: () => indexou};
}

test('o nome novo fica, sem espaço sobrando; nome vazio não apaga o antigo', async () => {
  const {metodos, titulos} = montar();
  await metodos.livrosRenomear(ID, '  Cálculo \n 1 ');
  assert.deepEqual(await titulos(), ['Cálculo 1']);
  assert.deepEqual(await metodos.livrosRenomear(ID, '   '), {titulo: 'Cálculo 1'});
  assert.deepEqual(await titulos(), ['Cálculo 1']);
});

test('remover tira da estante, guarda o resto, e desfazer devolve', async () => {
  const {metodos, arquivos, titulos} = montar();
  const antes = new Map(arquivos);
  await metodos.livrosRemover(ID);
  assert.deepEqual(await titulos(), []);
  for (const nome of ['livro.pdf', 'leitura.json', 'marcas.json']) assert.equal(arquivos.get(nome), antes.get(nome));
  await metodos.livrosDevolver(ID);
  assert.deepEqual(await titulos(), ['Livro']);
});

test('adicionar o mesmo PDF traz o livro removido como estava', async () => {
  const {metodos, arquivos, titulos, indexou} = montar();
  await metodos.livrosRenomear(ID, 'Meu nome');
  await metodos.livrosRemover(ID);
  const resultado = await metodos.livrosImportar();
  assert.equal(resultado.estado, 'concluido');
  assert.equal(resultado.livro.progresso, 1);
  assert.deepEqual([await titulos(), indexou()], [['Meu nome'], 0]);
  assert.ok(arquivos.get('marcas.json'));
});
