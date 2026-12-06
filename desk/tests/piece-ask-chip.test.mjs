/* O chip do "Perguntar aqui" (#227) no composer: o envio que termina só tira o
   chip que ele levou. Um chip posto durante o envio fica (#317). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';

installDom();
const {setPieceAsk, clearPieceAsk, pieceAskPayload} = await import('../src/composer/piece-ask.mjs');

const ask = passo => ({pecaId: 'act-1', rotulo: `Roteiro · linha 2 · passo ${passo} de 9`, linhas: [['Linha', '2: x']], passo, ramo: false});

test('o envio que termina tira o chip que levou', () => {
  const sent = ask(3);
  setPieceAsk(sent);
  clearPieceAsk(sent);
  assert.equal(pieceAskPayload(), null);
});

test('um Perguntar aqui feito durante o envio não some quando o envio termina', () => {
  const sent = ask(3), later = ask(7);
  setPieceAsk(sent);
  setPieceAsk(later);
  clearPieceAsk(sent);
  assert.equal(pieceAskPayload(), later);
});

test('o × e a fila tiram o chip que estiver lá', () => {
  setPieceAsk(ask(5));
  clearPieceAsk();
  assert.equal(pieceAskPayload(), null);
});

test('propriedade: concluir um envio só consome o mesmo chip (#317)', t => {
  t.after(() => clearPieceAsk());
  for (let sentStep = 1; sentStep <= 9; sentStep++) {
    for (let nextStep = 1; nextStep <= 9; nextStep++) {
      const sent = ask(sentStep);
      const next = ask(nextStep);
      for (const current of [sent, next]) {
        setPieceAsk(sent);
        setPieceAsk(current);
        clearPieceAsk(sent);
        assert.equal(pieceAskPayload(), current === sent ? null : next, `enviado=${sentStep}, atual=${nextStep}, substituído=${current !== sent}`);
      }
    }
  }
});
