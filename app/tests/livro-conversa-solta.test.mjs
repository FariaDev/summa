// @ts-check
/* A conversa do livro trocada por outra deixa de escutar o servidor, e o
   quadro atrasado dela não cai na conversa da matéria. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {criarConversasLivro} from '../casca-real/livro-conversa.mjs';
import {criarConversaNativa} from '../casca-real/loja-conversa.mjs';

const LIVRO = 'a'.repeat(64);
const vazio = () => null;
const espera = () => new Promise((r) => setTimeout(r, 20));
const quadro = (/** @type {string} */ sessionID) => ({type: 'session.text.delta', data: {sessionID, delta: 'x'}});

/** O livro já com uma conversa gravada na sessão `ses_antiga`. @param {any} [delivery] */
function comConversaGravada(delivery) {
  /** @type {any} */ const registro = {...criarConversaNativa({courseId: `livro:${LIVRO}`}), nativeSessionId: 'ses_antiga', ...(delivery ? {delivery} : {})};
  const disco = new Map([[`opencode-${registro.id}.json`, JSON.stringify(registro)]]);
  /** @type {any} */ let tutor = {id: registro.id, engine: 'opencode'};
  return criarConversasLivro({
    lateral: {idioma: () => 'pt-BR', ...Object.fromEntries(['registrarReal', 'registrarChamada', 'registrarLogFiel', 'tutorLigado', 'turnoDaPrincipal'].map((nome) => [nome, vazio]))},
    invoke: async (comando, a) => {
      if (comando === 'casca_conversa_ler') return disco.get(String(a?.nome)) ?? null;
      if (comando === 'casca_conversa_gravar') disco.set(String(a?.nome), String(a?.texto));
      return null;
    },
    lerTutor: async () => tutor, gravarTutor: async (_id, valor) => { tutor = valor; },
    emitir: vazio, falaDoLivro: (text) => ({text}), selecaoPadrao: async () => null, registrarFalha: (detalhe) => assert.fail(detalhe),
  });
}

test('conversas trocadas saem da lista, e o quadro atrasado continua sendo do livro', async () => {
  const conversas = comConversaGravada();
  await conversas.abrir(LIVRO);
  await conversas.abrir(LIVRO);
  assert.equal(conversas.abertas(), 1, 'reabrir a mesma não soma');
  for (let i = 0; i < 9; i++) await conversas.abrir(LIVRO, {fresh: true});
  await espera();
  assert.equal(conversas.abertas(), 1);
  assert.equal(conversas.rotaSse(quadro('ses_antiga')), true);
  assert.equal(conversas.rotaSse(quadro('ses_da_materia')), false);
});

test('conversa com entrega incerta continua escutando depois da troca', async () => {
  const conversas = comConversaGravada({id: 'entrega-1', status: 'uncertain', at: 1});
  assert.equal((await conversas.abrir(LIVRO)).incerto, true);
  await conversas.abrir(LIVRO, {fresh: true});
  await espera();
  assert.equal(conversas.abertas(), 2);
});
