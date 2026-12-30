// "Perguntar aqui": a caixa abre com o campo em foco. No WebKit, desfazer a
// seleção da página depois desse foco tira o cursor do campo.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('a seleção do PDF é desfeita antes de a caixa focar o campo, e volta se ela não abrir', () => {
  const fonte = readFileSync(new URL('../casca-real/src/chat/chat-quote.mjs', import.meta.url), 'utf8');
  const corpo = fonte.slice(fonte.indexOf('function askHere('), fonte.indexOf('export function installQuoteListeners'));
  const desfaz = corpo.indexOf('selection.removeAllRanges()'), abre = corpo.indexOf('openInlineAnswer(');
  assert.ok(desfaz > 0 && desfaz < abre, 'desfazer vem antes de abrir');
  assert.equal(corpo.match(/removeAllRanges/g)?.length, 1);
  assert.match(corpo, /if\(!openInlineAnswer\(.*\)\)selection\.addRange\(range\)/);
});
