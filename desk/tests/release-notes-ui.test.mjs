// Janela de novidades (#870): os logins oferecidos são Go, ChatGPT, Grok e
// "outros" — o plano do Claude saiu do catálogo junto do motor. O diálogo é
// montado de verdade sobre o DOM falso do `dom-shim`; a janela Electron é
// `release-notes-ui.mjs`.
// Rodar: node --test --test-force-exit tests/release-notes-ui.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';

installDom();
const {showPendingReleaseNotes} = await import('../src/release-notes-ui.mjs');

function walk(node, visit) {
  visit(node);
  for (const kid of node.children || []) walk(kid, visit);
}
function dialogOf() {
  let found = null;
  walk(document.body, (node) => {
    if (node.id === 'release-notes-dialog') found = node;
  });
  return found;
}
const textOf = (node) => [node.textContent || '', ...(node.children || []).map(textOf)].join(' ');

test('novidades: os logins oferecidos não incluem mais o Claude', async () => {
  /* A nota do setup do OpenCode é a 1.1.0: com a versão atual nela, ela é a
     primeira pendente e o bloco de login pinta junto das novidades. */
  await showPendingReleaseNotes({releaseVersion: '1.1.0'});
  const dialog = dialogOf();
  assert.ok(dialog, 'o diálogo de novidades foi montado e anexado ao corpo');
  const logins = [];
  walk(dialog, (node) => {
    if (node.dataset?.login) logins.push(node.dataset.login);
  });
  assert.deepEqual(logins, ['go', 'chatgpt', 'grok', 'others'], 'o passo de login oferece só os provedores atuais, na ordem da casa');
  const text = textOf(dialog);
  assert.doesNotMatch(text, /Claude (Pro|Max)|anthropic/i, 'o plano antigo saiu do passo de login (a nota histórica ainda o menciona como passado)');
  assert.match(text, /OpenCode Go/, 'o Go vem primeiro, com o selo dele');
});
