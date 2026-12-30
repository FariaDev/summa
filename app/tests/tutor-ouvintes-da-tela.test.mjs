// @ts-check
/* A tela se inscreve em `onCard` e `onActivity` ao carregar, antes de os núcleos
   serem publicados. O módulo dos cartões nasce de novo depois disso, e a inscrição
   ficava no antigo: o quiz era guardado e nunca aparecia (ensaio com o tutor real,
   24/12). */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from './apoio-tutor-ferramentas.mjs';

globalThis.setTimeout = /** @type {any} */ (((original) => (/** @type {any} */ fn, /** @type {number} */ ms, /** @type {any[]} */ ...resto) => original(fn, ms === 3000 ? 30 : ms, ...resto))(globalThis.setTimeout));
Object.assign(globalThis, {
  __summaMedidorPrevia: {
    async medirAlturas() { return {heights: [[360, 200]], consoleMessages: []}; },
    montarDocumento: () => '<html></html>', montarDocumentoEstatico: () => '<html></html>', specDaPrevia: () => null,
  },
});
/** @type {any[]} */ const cartoes = [];
/** @type {any[]} */ const atividades = [];
/** @type {() => void} */ let largar = () => {};
await P.abrirApp('ouvintes', {antesDosNucleos: (desk) => {
  desk.onCard((/** @type {any} */ e) => { cartoes.push(e); });
  desk.onActivity((/** @type {any} */ e) => { atividades.push(e); });
  largar = desk.onCard(() => { throw new Error('ouvinte com defeito'); });
}});
test.after(P.encerrar);
const QUIZ = {question: 'Quanto é 2 + 2?', options: [{label: '3'}, {label: '4'}], correctAnswer: '4'};

test('o quiz do tutor chega à tela que se inscreveu antes dos núcleos', async () => {
  await P.chamar(P.ultimaPasta(), 'quiz', QUIZ);
  assert.deepEqual(cartoes.map((e) => [e.type, e.card.question]), [['shown', QUIZ.question]]);
});

test('a atividade do tutor chega à tela que se inscreveu antes dos núcleos', async () => {
  await P.chamar(P.ultimaPasta(), 'criar_atividade', {title: 'Reta', objective: 'ver', alternativeMarkdown: 'texto', html: '<p>oi</p>'});
  assert.ok(atividades.some((e) => e?.status === 'published'), JSON.stringify(atividades).slice(0, 300));
});

test('quem sai deixa de ouvir, e um ouvinte com defeito não cala os outros', async () => {
  largar();
  const antes = cartoes.length;
  await P.chamar(P.ultimaPasta(), 'quiz', {...QUIZ, question: 'Quanto é 1 + 3?'});
  assert.equal(cartoes.length, antes + 1);
});
