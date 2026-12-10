/* O motivo da coluna do tutor (src/tutor/tutor-reason-text.mjs): a frase de
   sempre (#23), sem o nome da classe do erro. Sem DOM. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {reasonText} from '../src/tutor/tutor-reason-text.mjs';

test('regressão #51: o nome da classe do erro não chega à coluna', () => {
  assert.equal(reasonText('OpenCodeError: sem login ativo. Faça login e tente de novo.'), 'sem login ativo.');
  assert.equal(reasonText('Error: Pi não encontrado. Rode npm run setup. Outra coisa.'), 'Pi não encontrado. Rode npm run setup.');
  assert.equal(reasonText('error: algo'), 'algo');
});

test('motivo comum: a primeira frase, aparada', () => {
  assert.equal(reasonText('O tutor parou (7). A sessão foi preservada.'), 'O tutor parou (7).');
  assert.equal(reasonText(undefined), '');
});
