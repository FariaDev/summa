// Leitura em tela cheia: as páginas do livro aberto, as perguntas por trecho,
// a pilha da margem e o livro que não serve para o Trecho a trecho.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {empilhar, guardarModo, lerModo, parDe, perguntasPorTrecho, textoDoLivro, trechosDasFalas} from '../casca-real/src/livros/cheia.mjs';

test('no livro aberto a capa fica só, e toda outra página aparece num par, uma vez', () => {
  for (const total of [1, 2, 5, 6]) {
    const vistas = [];
    for (let n = 1; n <= total;) {
      const par = parDe(n, total);
      for (const p of par) assert.deepEqual(parDe(p, total), par, 'as duas páginas do par abrem o mesmo par');
      vistas.push(...par);
      n = par.at(-1) + 1;
    }
    assert.deepEqual(vistas, Array.from({length: total}, (_, i) => i + 1));
  }
  assert.deepEqual(parDe(3, 6), [2, 3]);
  assert.deepEqual(parDe(6, 6), [6]);
});

const fala = (role, text, pagina, passo) => ({role, text, ...(pagina ? {anexo: {pagina, passo}} : {})});
const conversa = [
  fala('user', 'Do que trata?'), fala('assistant', 'De limites.'),
  fala('user', 'Por quê?', 2, 3), fala('assistant', 'Porque sim.'), fala('user', 'E depois?'), fala('assistant', 'Depois para.'),
  fala('user', 'E aqui?', 2, 5), fala('assistant', 'Aqui não.'),
  fala('user', 'Volto ao primeiro', 2, 3),
];

test('a pergunta sem trecho continua a anterior; a de antes de qualquer trecho não é de nenhum', () => {
  assert.deepEqual(trechosDasFalas(conversa), ['', '', '2:3', '2:3', '2:3', '2:3', '2:5', '2:5', '2:3']);
});

test('cada trecho perguntado tem uma nota só, com a primeira pergunta', () => {
  assert.deepEqual(perguntasPorTrecho(conversa), [
    {chave: '2:3', pagina: 2, passo: 3, pergunta: 'Por quê?'},
    {chave: '2:5', pagina: 2, passo: 5, pergunta: 'E aqui?'},
  ]);
});

test('as notas da margem ficam na altura do trecho e nunca se cobrem', () => {
  assert.deepEqual(empilhar([{topo: 10, altura: 50}, {topo: 20, altura: 30}, {topo: 400, altura: 30}]), [10, 72, 400]);
});

test('livro só de imagens não serve para o Trecho a trecho; uma figura no meio não atrapalha', () => {
  const bloco = (pagina, texto = 'Texto.') => ({pagina, texto});
  assert.equal(textoDoLivro({blocos: [], semTexto: [1, 2, 3]}).serve, false);
  assert.equal(textoDoLivro({blocos: [bloco(1)], semTexto: [2, 3, 4]}).serve, false);
  const misto = textoDoLivro({blocos: [bloco(1), bloco(2), bloco(4)], semTexto: [3]});
  assert.equal(misto.serve, true);
  assert.deepEqual([misto.tem(2), misto.tem(3)], [true, false]);
});

test('o modo escolhido é lembrado; valor estranho ou sem armazenamento volta à margem', () => {
  const antes = globalThis.localStorage, dados = new Map();
  const instalar = (valor) => Object.defineProperty(globalThis, 'localStorage', {configurable: true, writable: true, value: valor});
  try {
    instalar({getItem: (k) => dados.get(k) ?? null, setItem: (k, v) => dados.set(k, v)});
    assert.equal(lerModo(), 'margem');
    guardarModo('aberto');
    assert.equal(lerModo(), 'aberto');
    dados.set([...dados.keys()][0], 'outro');
    assert.equal(lerModo(), 'margem');
    instalar({getItem() { throw Error('bloqueado'); }, setItem() { throw Error('bloqueado'); }});
    guardarModo('trecho');
    assert.equal(lerModo(), 'margem');
  } finally { instalar(antes); }
});
