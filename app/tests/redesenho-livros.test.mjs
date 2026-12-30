// Fatia 11: o livro em destaque, os botões que andam com o trecho e o que ainda
// está escondido fora do alcance do leitor de tela.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {criarMetodosLivros} from '../casca-real/livros-shim.mjs';
import {livroAtual} from '../casca-real/src/livros/atual.mjs';
import {VERSAO_INDICE} from '../casca-real/src/livros/indice-versao.mjs';
import {derivarSecoes, abreCapitulo} from '../casca-real/src/livros/secao-capitulo.mjs';
import {indiceCorrigido, remapearPonto} from '../casca-real/src/livros/blocos-ajustes.mjs';
import livros from '../casca-real/src/generated/livros.core.js';

test('o destaque é o último lido, mesmo com outro mais adiantado', () => {
  const velho = {id: 'v', progresso: 0.1, lidoEm: 10}, novo = {id: 'n', progresso: 0.9, lidoEm: 20};
  assert.equal(livroAtual([velho, novo]), novo);
  assert.equal(livroAtual([novo, velho]), novo);
  assert.equal(livroAtual([{...velho, lidoEm: 30}, novo])?.id, 'v');
});

test('sem data guardada, o destaque é o mais adiantado; estante vazia não tem', () => {
  assert.equal(livroAtual([{id: 'a', progresso: 0}, {id: 'b', progresso: 0.4}])?.id, 'b');
  assert.equal(livroAtual([]), undefined);
});

test('salvar a leitura guarda quando foi, e a estante recebe a página', async () => {
  const id = 'b'.repeat(64);
  const bloco = (pagina, passo) => ({pagina, passo, tipo: 'texto', texto: 'x'.repeat(200), caixa: [0, passo * 50, 400, 40]});
  const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64');
  const arquivos = new Map([
    ['livro.pdf', Buffer.from('PDF').toString('base64')],
    ['indice.json', b64({versao: VERSAO_INDICE, titulo: 'Livro', paginas: 2, capitulos: 1, semTexto: [], paginasRespostas: [], secoes: [{titulo: 'Um', pagina: 1, nivel: 1}], blocos: [bloco(1, 1), bloco(2, 1), bloco(2, 2)]})],
    ['leitura.json', b64({pagina: 1, leuAte: {pagina: 1, passo: 1}, ativa: true})],
  ]);
  const {metodos} = criarMetodosLivros({
    nucleos: {livros}, ajudantes: {derivarSecoes, abreCapitulo, indiceCorrigido, remapearPonto, VERSAO_INDICE},
    invoke: async (comando, {nome, base64} = {}) => {
      if (comando === 'casca_livros_listar') return [id];
      if (comando === 'casca_livro_gravar') return void arquivos.set(nome, base64);
      return arquivos.get(nome) ?? null;
    },
  });
  const antes = (await metodos.livrosListar()).livros[0];
  assert.equal(antes.lidoEm, 0, 'leitura guardada antes desta versão continua valendo');
  assert.equal(antes.pagina, 1);
  await metodos.livrosAbrir(id);
  await metodos.livrosSalvarLeitura(id, {pagina: 2, passo: 1, ativa: true});
  const depois = (await metodos.livrosListar()).livros[0];
  assert.equal(depois.pagina, 2);
  assert.ok(depois.lidoEm > 0);
});

/* Só o que a folha de texto usa do DOM. */
class No {
  constructor(tag) { this.tag = tag; this.filhos = []; this.pai = null; this.dataset = {}; this.style = {}; this.attrs = {}; this.classes = new Set(); this.hidden = false; }
  set className(v) { this.classes = new Set(v.split(' ').filter(Boolean)); }
  get className() { return [...this.classes].join(' '); }
  get classList() { return {contains: (c) => this.classes.has(c), toggle: (c, on) => (on ? this.classes.add(c) : this.classes.delete(c))}; }
  setAttribute(k, v) { this.attrs[k] = v; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener() {}
  remove() { if (this.pai) this.pai.filhos = this.pai.filhos.filter((n) => n !== this); this.pai = null; }
  append(...nos) { for (const n of nos) { n.remove?.(); n.pai = this; this.filhos.push(n); } }
  after(n) { n.remove(); n.pai = this.pai; this.pai.filhos.splice(this.pai.filhos.indexOf(this) + 1, 0, n); }
  before(n) { n.remove(); n.pai = this.pai; this.pai.filhos.splice(this.pai.filhos.indexOf(this), 0, n); }
  get nextElementSibling() { return this.pai?.filhos[this.pai.filhos.indexOf(this) + 1] ?? null; }
  get parentElement() { return this.pai; }
  get isConnected() { return !!this.pai; }
  get lastElementChild() { return this.filhos.at(-1) ?? null; }
  querySelectorAll(s) { return this.filhos.flatMap((n) => [...(n.classes.has(s.slice(1)) ? [n] : []), ...n.querySelectorAll(s)]); }
}

test('no texto, os botões cercam o trecho e o escondido sai do leitor de tela', async () => {
  const antes = {document: globalThis.document, dpr: globalThis.devicePixelRatio};
  globalThis.document = {createElement: (tag) => new No(tag), documentElement: {lang: 'pt-BR'}};
  globalThis.devicePixelRatio = 1;
  try {
    const {montarTexto} = await import('../casca-real/src/livros/leitura-texto.mjs');
    const prosa = 'Uma frase inteira para ler com calma.';
    const pdf = {getViewport: () => ({width: 10, height: 10}), render: () => ({promise: Promise.resolve(), cancel() {}})};
    const blocos = [1, 2, 3].map((passo) => ({pagina: 1, passo, tipo: passo === 3 ? 'exercicio' : 'texto', texto: prosa, caixa: [0, passo, 1, 1], ...(passo === 3 ? {exercicio: '1.1', exercicioId: '1:3'} : {})}));
    const folha = montarTexto(pdf, blocos, 1, () => {}, () => {});
    const aqui = new No('div'), revelar = new No('button');
    const ordem = () => folha.folha.filhos.map((n) => (n === aqui ? 'aqui' : n === revelar ? 'revelar' : n.dataset.passo)).join(' ');
    folha.ancorar(aqui, revelar, 1);
    assert.equal(ordem(), '1 aqui revelar 2 3');
    const passo = (n) => folha.folha.filhos.find((el) => el.dataset.passo === n);
    assert.equal(passo('1').attrs['aria-hidden'], undefined);
    assert.equal(passo('3').attrs['aria-hidden'], 'true');
    assert.equal(passo('3').querySelectorAll('.livros-resolver')[0].hidden, true, 'Resolver escondido não recebe Tab');
    folha.pintar(3, false);
    revelar.remove();
    folha.ancorar(aqui, null, 3);
    assert.equal(ordem(), '1 2 3 aqui');
    const nota = new No('div');
    folha.depoisDe(2, nota);
    assert.equal(ordem(), '1 2  3 aqui');
    let movida = 0;
    passo('2').after = () => { movida++; };
    folha.depoisDe(2, nota);
    assert.equal(movida, 0, 'a nota já no lugar não sai do DOM: perderia o foco e a rolagem');
    nota.remove();
    assert.equal(passo('3').attrs['aria-hidden'], undefined);
    assert.equal(passo('3').querySelectorAll('.livros-resolver')[0].hidden, false);
  } finally {
    globalThis.document = antes.document;
    globalThis.devicePixelRatio = antes.dpr;
  }
});

test('em tela cheia, a nota aberta não leva o anexo nem o exercício de outra, e a folha de texto não vai para a margem', async () => {
  const antes = {document: globalThis.document, ResizeObserver: globalThis.ResizeObserver};
  globalThis.document = {createElement: (tag) => new No(tag), activeElement: null};
  globalThis.ResizeObserver = /** @type {any} */ (class { observe() {} disconnect() {} });
  try {
    const {montarCheia} = await import('../casca-real/src/livros/cheia-view.mjs');
    const feito = [], el = new No('section'), vista = new No('div'), folha = {folha: new No('article'), depoisDe() {}};
    el.scrollIntoView = () => {};
    for (const n of [vista, folha.folha]) n.getBoundingClientRect = () => ({top: 0});
    const tutor = {el, perguntas: () => [], ultimoTrecho: () => '2:1', abrirCheia: (c) => feito.push('abrir ' + c), fecharExercicio: () => feito.push('fecha exercício'),
      limparAnexo: (p) => feito.push('limpa ' + p), focar() {}};
    let modo = 'trecho';
    const cheia = montarCheia(/** @type {any} */ ({leitor: new No('section'), vista, aqui: new No('div'), tutor, signal: new AbortController().signal,
      estado: () => ({modo, pagina: 2, passo: 1, total: 4, ativa: true, folha}), anexar: (p) => feito.push('anexa ' + p), mudou() {}}));
    cheia.abrir({pagina: 2, passo: 1});
    assert.deepEqual(feito, ['fecha exercício', 'abrir 2:1', 'limpa undefined']);
    modo = 'margem';
    cheia.atualizar();
    assert.equal(folha.folha.filhos.some((n) => n.classes.has('livros-margem')), false);
  } finally {
    globalThis.document = antes.document;
    globalThis.ResizeObserver = antes.ResizeObserver;
  }
});
