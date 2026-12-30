// @ts-check
/* Logs fiéis da 1.5.3 que faltavam no porte — cartões:
   - card-session.cjs:174: `envio do cartão ${id} recusado: ${flattenMessageText(error)}`
     (card/info), quando o envio do resultado do cartão falha. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosCartaoAtividades} from '../casca-real/cartao-atividades-shim.mjs';
import {gravarCartaoFake} from './apoio-cartoes.mjs';

const AGORA = 1700000000000;
const CURSO = {id: 'curso-b7', name: 'Curso', pastaCurso: '/tmp/curso-b7'};

/** @param {{enviarTextoTutor?: (texto: string, sessao: string) => Promise<any>}} [opcoes] */
function montarCartao(opcoes = {}) {
  /** @type {Map<string, string>} */
  const estudo = new Map();
  /** @type {Array<{area: string, level: string, msg: string}>} */
  const logs = [];
  const cartao = criarMetodosCartaoAtividades({
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_estudo_ler') return estudo.get(String(args.nome || '')) ?? null;
      if (comando === 'casca_cartao_gravar') return gravarCartaoFake(estudo, args);
      if (comando === 'casca_estudo_gravar') { estudo.set(String(args.nome || ''), String(args.texto || '')); return null; }
      return undefined;
    },
    nucleos, ajudantes,
    agora: () => AGORA,
    sessaoAtual: () => ({sessionId: 'sessao-teste', conversationId: 'sessao-teste'}),
    cursoAtual: () => CURSO,
    enviarTextoTutor: opcoes.enviarTextoTutor || (async () => ({sent: true, streaming: false})),
    temaAtual: () => 'light',
    registrarLogFiel: (/** @type {string} */ area, /** @type {string} */ level, /** @type {string} */ msg) => {
      logs.push({area, level, msg});
    },
  });
  return {cartao, logs};
}

const QUIZ = {
  question: 'Quanto é 2+2?',
  options: [{label: '3'}, {label: '4'}],
  correctAnswer: '4',
};

test('logs 1.5.3 cartão: envio do cartão recusado grava card/info com o texto achatado (card-session.cjs:174)', async () => {
  const cena = montarCartao({
    enviarTextoTutor: async () => ({sent: false, retryable: true, error: 'motor\uE001recusou\uE000 o envio'}),
  });
  const {id} = await cena.cartao.mostrarCartao({kind: 'quiz', args: QUIZ});
  await cena.cartao.metodos.cardAnswer({id, answer: {selected: [2]}});
  const resultado = await cena.cartao.metodos.cardConclude({id});
  assert.equal(resultado.ok, false);
  assert.equal(resultado.retryable, true);
  assert.deepEqual(cena.logs, [
    {area: 'card', level: 'info', msg: `envio do cartão ${id} recusado: motor recusou o envio`},
  ]);
});

test('logs 1.5.3 cartão: envio aceito não grava a linha de recusa', async () => {
  const cena = montarCartao({enviarTextoTutor: async () => ({sent: true, streaming: false})});
  const {id} = await cena.cartao.mostrarCartao({kind: 'quiz', args: QUIZ});
  await cena.cartao.metodos.cardAnswer({id, answer: {selected: [2]}});
  const resultado = await cena.cartao.metodos.cardConclude({id});
  assert.equal(resultado.ok, true);
  assert.deepEqual(cena.logs, []);
});
