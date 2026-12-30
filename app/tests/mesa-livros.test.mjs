// @ts-check
/* O leitor de livros com o disco lento e a conversa saindo da tela, na Mesa inteira
   em memória (`apoio-mesa-simulada.mjs`). Cada caso falhava antes do conserto. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {criarMesaSimulada, criarTela} from './apoio-mesa-simulada.mjs';

const A = 'a'.repeat(64), B = 'b'.repeat(64);
const b64 = (/** @type {any} */ v) => Buffer.from(JSON.stringify(v)).toString('base64');
const bloco = (/** @type {number} */ pagina, /** @type {number} */ passo) => ({pagina, passo, tipo: 'texto', caixa: [10, passo * 100, 300, 40],
  texto: `Trecho ${passo} da página ${pagina}. ${'Texto corrido do livro. '.repeat(8)}`});

async function abrir() {
  const mesa = criarMesaSimulada();
  for (const [id, titulo] of [[A, 'Livro A'], [B, 'Livro B']]) {
    mesa.disco.livros.set(`${id}/indice.json`, b64({versao: 99, titulo, paginas: 3, origemSumario: 'marcadores', operacoes: [], paginasRespostas: [],
      secoes: [{titulo: '1 Limites', pagina: 1, nivel: 1}], blocos: [1, 2, 3].flatMap((p) => [bloco(p, 1), bloco(p, 2)])}));
    mesa.disco.livros.set(`${id}/livro.pdf`, b64('pdf'));
  }
  mesa.extras.casca_livros_listar = () => [A, B];
  const janela = await mesa.abrirJanela();
  await mesa.esperar(criarTela(mesa, janela).abrir());
  return {mesa, desk: janela.g.desk};
}

test('reabrir o livro com o último salvamento a caminho abre na página certa', async () => {
  const {mesa, desk} = await abrir();
  await mesa.esperar(desk.livrosAbrir(A));
  mesa.segurar('casca_livro_gravar');
  const salvo = desk.livrosSalvarLeitura(A, {pagina: 2, passo: 1});
  await mesa.assentar();
  const reaberto = desk.livrosAbrir(A), estante = desk.livrosListar();
  await mesa.assentar();
  mesa.soltar('casca_livro_gravar');
  await mesa.esperar(salvo);
  const {leitura} = await mesa.esperar(reaberto);
  assert.deepEqual([leitura.pagina, leitura.leuAte.pagina, leitura.leuAte.passo], [2, 2, 1]);
  assert.equal((await mesa.esperar(estante)).livros.find((/** @type {any} */ l) => l.id === A).pagina, 2);
});

test('perguntar logo depois de revelar um trecho leva o trecho ao tutor', async () => {
  const {mesa, desk} = await abrir();
  await mesa.esperar(desk.livrosAbrir(A));
  mesa.segurar('casca_livro_gravar');
  const salvo = desk.livrosSalvarLeitura(A, {pagina: 1, passo: 1});
  await mesa.assentar();
  const enviado = desk.livrosTutorEnviar(A, {text: 'Por quê?', ponto: {pagina: 1, passo: 1, recorte: 'data:image/png;base64,aW52ZW50YWRv'}});
  enviado.catch(() => {});
  await mesa.assentar();
  mesa.soltar('casca_livro_gravar');
  await mesa.esperar(salvo);
  await mesa.esperar(enviado);
  assert.match(mesa.tutor.recebidas.at(-1)?.texto || '', /até a página 1, passo 1\./);
});

test('tirar um trecho já lido não adianta o tutor para o seguinte', async () => {
  const {mesa, desk} = await abrir();
  await mesa.esperar(desk.livrosAbrir(A));
  await mesa.esperar(desk.livrosSalvarLeitura(A, {pagina: 2, passo: 1}));
  const {leitura} = await mesa.esperar(desk.livrosCorrigirBlocos(A, [{pagina: 2, tipo: 'tirar', alvos: [bloco(2, 1)]}]));
  assert.notDeepEqual([leitura.leuAte.pagina, leitura.leuAte.passo], [2, 1]);
  await mesa.esperar(desk.livrosTutorEnviar(A, {text: 'E agora?'}));
  assert.ok(mesa.tutor.recebidas.at(-1)?.texto.includes(`até a página ${leitura.leuAte.pagina}, passo ${leitura.leuAte.passo}.`));
});

test('voltar ao livro com a pergunta saindo mostra a pergunta e a resposta', async () => {
  const {mesa, desk} = await abrir();
  await mesa.esperar(desk.livrosAbrir(A));
  /** @type {any} */ let tela = null;
  desk.onLivrosTutor((/** @type {any} */ {id, state}) => { if (id === A) tela = state; });
  mesa.segurar('casca_livro_gravar');
  const enviado = desk.livrosTutorEnviar(A, {text: 'Por quê?'});
  await mesa.assentar();
  /* O aluno abriu outro livro e voltou antes de o servidor aceitar a pergunta. */
  await mesa.esperar(desk.livrosAbrir(B));
  tela = null;
  mesa.segurar('prompt');
  mesa.soltar('casca_livro_gravar');
  await mesa.relogio.andar(50);
  tela = await mesa.esperar(desk.livrosTutorAbrir(A));
  mesa.soltar('prompt');
  await mesa.esperar(enviado);
  assert.deepEqual([tela.ocupado, tela.mensagens.map((/** @type {any} */ m) => m.text)], [true, ['Por quê?']]);
  mesa.tutor.terminar(mesa.tutor.ocupadas()[0]);
  await mesa.relogio.andar(500);
  assert.deepEqual([tela.ocupado, tela.mensagens.length], [false, 2]);
});

test('casca_livro_ler aceita ArrayBuffer binário, Array fallback e ArrayBuffer vazio para arquivo ausente', async () => {
  const {mesa, desk} = await abrir();
  const pdfBruto = new Uint8Array(Buffer.from('%PDF-livro-binario')).buffer;
  const capaBruta = [137, 80, 78, 71];
  const indiceJson = mesa.disco.livros.get(`${A}/indice.json`);
  mesa.extras.casca_livro_ler = ({id, nome}) => {
    if (id === A && nome === 'livro.pdf') return pdfBruto;
    if (id === A && nome === 'capa.png') return capaBruta;
    if (id === A && nome === 'indice.json') return new Uint8Array(Buffer.from(indiceJson, 'base64')).buffer;
    return new ArrayBuffer(0);
  };
  const aberto = await mesa.esperar(desk.livrosAbrir(A));
  assert.ok(ArrayBuffer.isView(aberto.pdf), 'livro.pdf devolve TypedArray');
  assert.equal(aberto.pdf.byteLength, pdfBruto.byteLength, 'livro.pdf preserva tamanho exato do ArrayBuffer');
  assert.equal(new TextDecoder().decode(aberto.pdf), '%PDF-livro-binario');
  const estante = await mesa.esperar(desk.livrosListar());
  const itemA = estante.livros.find((/** @type {any} */ l) => l.id === A);
  assert.equal(itemA.capa, `data:image/png;base64,${Buffer.from(capaBruta).toString('base64')}`);
});
