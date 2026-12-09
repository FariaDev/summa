/* Confirmação nativa (#634, revisão #735): se o `showMessageBox` rejeita ao
   abrir, a resposta é a recusa (`false`) — o chamador devolve `cancelled`
   como resultado, nunca um erro cru subindo pelo canal. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmDestructive} from '../src/confirm-native.mts';

const texto = {title: 'Apagar a chave?', detail: 'Não volta atrás.', confirm: 'Apagar', cancel: 'Cancelar'};

test('showMessageBox que rejeita devolve false, sem lançar (#735)', async () => {
  const dialog = {showMessageBox: async () => { throw new Error('janela destruída'); }};
  assert.equal(await confirmDestructive({dialog, win: () => null}, texto), false);
  assert.equal(await confirmDestructive({dialog, win: () => ({})}, texto), false);
});

test('resposta 1 confirma, resposta 0 recusa', async () => {
  assert.equal(await confirmDestructive({dialog: {showMessageBox: async () => ({response: 1})}, win: () => null}, texto), true);
  assert.equal(await confirmDestructive({dialog: {showMessageBox: async () => ({response: 0})}, win: () => null}, texto), false);
});

test('sem dialog é recusa; testMode pula a pergunta', async () => {
  assert.equal(await confirmDestructive({dialog: null, win: () => null}, texto), false);
  assert.equal(await confirmDestructive({dialog: null, win: () => null, testMode: true}, texto), true);
});
