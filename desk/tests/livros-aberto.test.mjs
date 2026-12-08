/* #582: o livro/exercício aberto no Livros. O estado é de interface e some na
   troca de matéria/sessão/cofre; o cartão nunca usa um livro de outro contexto. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  registrarLivroAberto, registrarExercicioAberto, livroAberto, limparLivroAberto, ligarLimpezaAoContexto,
} from '../src/livros/aberto.mjs';

const ID = 'a'.repeat(64);

test('#582: registra livro, página e exercício', () => {
  limparLivroAberto();
  registrarLivroAberto({id: ID, titulo: 'Apostila de Limites', pagina: 2});
  assert.deepEqual(livroAberto(), {id: ID, titulo: 'Apostila de Limites', pagina: 2, exercicio: null});
  registrarExercicioAberto({id: ID, titulo: 'Apostila de Limites', pagina: 2, exercicio: '2:5', numero: '1.1', pergunta: 'Find the next element.'});
  assert.equal(livroAberto()?.exercicio?.numero, '1.1');
  assert.equal(livroAberto()?.exercicio?.pagina, 2);
  assert.equal(livroAberto()?.exercicio?.id, '2:5');
});

test('#582: a mesma página preserva o exercício; outro livro esquece', () => {
  limparLivroAberto();
  registrarExercicioAberto({id: ID, titulo: 'Apostila', pagina: 2, exercicio: '2:5', numero: '1.1', pergunta: 'Q'});
  registrarLivroAberto({id: ID, titulo: 'Apostila', pagina: 3});
  assert.equal(livroAberto()?.exercicio?.id, '2:5');
  const other = 'b'.repeat(64);
  registrarLivroAberto({id: other, titulo: 'Outro livro', pagina: 1});
  assert.equal(livroAberto()?.id, other);
  assert.equal(livroAberto()?.exercicio, null);
});

test('#582: limpar esquece o livro e a troca de contexto limpa sozinha', () => {
  limparLivroAberto();
  registrarLivroAberto({id: ID, titulo: 'Apostila', pagina: 2});
  assert.ok(livroAberto());
  const target = new EventTarget();
  ligarLimpezaAoContexto(target);
  target.dispatchEvent(new Event('desk-conversation-changed'));
  assert.equal(livroAberto(), null);
});
