// @ts-check
/* As animações de polimento: tocam uma vez, na hora do fato, e nunca de novo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {instalarDeskFake, instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

registrarGanchoNodeModules();
const doc = instalarDomRenderer();
instalarDeskFake({});
const {cardElement} = await import('../casca-real/src/cards-view.mjs');
const {penCheck, cardPile, CHECK_MS} = await import('../casca-real/src/hand-drawn.mjs');
const {photoInView} = await import('../casca-real/src/chat/photo-in-view.mjs');

const assentar = async () => { for (let i = 0; i < 10; i++) await new Promise((ok) => setImmediate(ok)); };
const correndo = (/** @type {any} */ no) => no.querySelectorAll('.pen-check').map((/** @type {any} */ v) => v.classList.contains('drawing'));
const QUIZ = {id: 'q', kind: 'quiz', question: 'Quanto dá?', options: [{label: '2'}, {label: '3'}]};
const respondido = (/** @type {number} */ marcada) => ({...QUIZ, answered: true, correct: marcada === 1, correctIndices: [1], answer: {selected: [marcada]}});
const api = {answer: async (/** @type {string} */ _id, /** @type {any} */ {selected}) => respondido(selected[0]), draft() {}, dismiss() {}, conclude: async () => ({...respondido(1), sendState: 'sent'})};
const clicar = async (/** @type {any} */ no) => { no.dispatchEvent({type: 'click'}); await assentar(); };

test('o visto se desenha para quem acabou de acertar, e o acerto que volta na conversa já vem pronto', async () => {
  const cartao = /** @type {any} */ (cardElement(QUIZ, api));
  await clicar(cartao.querySelectorAll('.quiz-option')[0]);
  assert.deepEqual(correndo(cartao), [true]);
  assert.equal(cartao.querySelector('.quiz-mark').textContent, '✓', 'o leitor de tela ainda ouve o visto');
  await new Promise((ok) => setTimeout(ok, CHECK_MS));
  await clicar(cartao.querySelector('.quiz-conclude'));
  assert.deepEqual(correndo(cartao), [false], 'concluir não repete');
  assert.deepEqual(correndo(cardElement(respondido(1), api)), [false]);
});

test('quem errou vê a certa marcada, sem festa', async () => {
  const cartao = /** @type {any} */ (cardElement(QUIZ, api));
  await clicar(cartao.querySelectorAll('.quiz-option')[1]);
  assert.deepEqual(correndo(cartao), [false]);
  assert.deepEqual(cartao.querySelectorAll('.quiz-mark').map((/** @type {any} */ m) => m.textContent), ['✓', '✗']);
});

test('redesenhada no meio, a tela segue o traço de onde estava; com movimento reduzido ele vem pronto', () => {
  const de = (/** @type {any} */ v) => parseInt(v.style.getPropertyValue?.('--from') ?? v.style['--from'], 10);
  const meio = de(penCheck({since: Date.now() - 100}));
  assert.ok(meio <= -100 && meio > -CHECK_MS, String(meio));
  doc.documentElement.dataset.motion = 'reduce';
  try { assert.equal(penCheck({since: Date.now()}).classList.contains('drawing'), false); } finally { delete doc.documentElement.dataset.motion; }
});

test('a pilha do fim da revisão já vem pronta', () => {
  assert.equal(/** @type {any} */ (cardPile()).querySelectorAll('rect').length, 3);
  assert.equal(cardPile().classList.contains('drawing'), false);
});

test('a foto do celular só aparece no lugar, sem voo; fora da vista, pede o aviso escrito', () => {
  let voos = 0;
  const vista = (/** @type {number} */ topo, src = 'foto') => {
    const slot = {getBoundingClientRect: () => ({left: 40, right: 94, top: topo, bottom: topo + 54, width: 54}), animate() { voos++; }};
    const pagina = {defaultView: {innerWidth: 1000, innerHeight: 800}, querySelector: () => ({querySelectorAll: () => [{src: 'foto', closest: () => slot}]})};
    return photoInView({tray: '#attachments', src, doc: /** @type {any} */ (pagina)});
  };
  assert.deepEqual([vista(700), vista(900), vista(700, 'outra'), voos], [true, false, false, 0]);
});
