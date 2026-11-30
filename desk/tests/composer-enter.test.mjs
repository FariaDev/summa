import test from 'node:test';
import assert from 'node:assert/strict';
import {composerEnterAction} from '../src/composer/composer-enter.mjs';

const idle={busy:false,steers:true,filled:true};
const answering={busy:true,steers:true,filled:true};

test('⏎ envia com o tutor parado e segura a tecla enquanto ele responde', () => {
  assert.equal(composerEnterAction({key:'Enter'},idle),'send');
  assert.equal(composerEnterAction({key:'Enter'},answering),'none');
});

test('⇧⏎, outra tecla e o ⏎ do IME ficam com o editor (#56)', () => {
  assert.equal(composerEnterAction({key:'Enter',shiftKey:true},idle),'type');
  assert.equal(composerEnterAction({key:'a'},idle),'type');
  assert.equal(composerEnterAction({key:'Enter',isComposing:true},idle),'type');
  assert.equal(composerEnterAction({key:'Enter',isComposing:true,metaKey:true},answering),'type');
});

test('⌘/Ctrl+⏎ faz steer com conteúdo e enfileira onde o motor não tem steer', () => {
  assert.equal(composerEnterAction({key:'Enter',metaKey:true},answering),'steer');
  assert.equal(composerEnterAction({key:'Enter',ctrlKey:true,shiftKey:true},answering),'steer');
  assert.equal(composerEnterAction({key:'Enter',ctrlKey:true},{...answering,filled:false}),'none');
  assert.equal(composerEnterAction({key:'Enter',metaKey:true},{...answering,steers:false}),'queue');
  assert.equal(composerEnterAction({key:'Enter',metaKey:true},{...idle,steers:false}),'steer');
});
