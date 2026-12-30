// @ts-check
/* A espera no tutor dos Livros: a linha "Pensando…" da pergunta até a primeira palavra. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {instalarDeskFake, instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

registrarGanchoNodeModules();
const doc = instalarDomRenderer();
/** @type {(carga: any) => void} */ let chegar = () => {};
const vazia = {versao: 1, mensagens: [], parcial: '', ocupado: false, engine: 'opencode'};
instalarDeskFake({livrosTutorAbrir: async () => vazia, onLivrosTutor: (/** @type {any} */ f) => { chegar = f; return () => {}; }, onLivrosExercicio: () => () => {}});
const {montarTutorLivro} = await import('../casca-real/src/livros/tutor-view.mjs');
const assentar = async () => { for (let i = 0; i < 10; i++) await new Promise((ok) => setImmediate(ok)); };

test('pensa da pergunta até a primeira palavra, e some se parar ou falhar', async () => {
  const corte = new AbortController(), coluna = doc.createElement('div');
  const {el} = montarTutorLivro(/** @type {any} */ (coluna), 'a', 'Livro', corte.signal);
  await assentar();
  const pensando = () => el.querySelectorAll('.thinking-line').length;
  let versao = 1;
  const estado = async (/** @type {any} */ mudou) => { chegar({id: 'a', state: {...vazia, ...mudou, versao: ++versao}}); await new Promise((ok) => setTimeout(ok, 100)); };
  assert.equal(pensando(), 0);
  const mensagens = [{role: 'user', text: 'Por quê?', capitulo: 0}];
  await estado({mensagens, ocupado: true});
  assert.equal(pensando(), 1);
  await estado({mensagens: [...mensagens], ocupado: true});
  assert.equal(pensando(), 1);
  await estado({mensagens, ocupado: true, parcial: 'Porque'});
  assert.equal(pensando(), 0);
  await estado({mensagens: [...mensagens], ocupado: true});
  await estado({mensagens, erro: 'caiu'});
  assert.equal(pensando(), 0);
  corte.abort();
});
