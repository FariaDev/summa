/* Links no corpo da resposta do tutor (auditoria de UI/UX, rodada 1, F): só
   `https:` vai ao main (a confirmação é o diálogo nativo dele, #635); âncora
   e qualquer outro esquema não fazem nada. A regra de decisão é pura (sem
   Electron) e o clique na janela é coberto por `message-links-ui.mjs`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {messageLinkAction} from '../src/chat/message-links.mjs';

test('https vai ao main para a confirmação nativa', () => {
  assert.equal(messageLinkAction('https://exemplo.com/guia'), 'open');
  assert.equal(messageLinkAction('https://exemplo.com:8443/a?b=1#c'), 'open');
});

test('âncora interna não faz nada', () => {
  assert.equal(messageLinkAction('#topo'), 'none');
  assert.equal(messageLinkAction(''), 'none');
});

test('outro esquema não faz nada', () => {
  for (const href of ['http://exemplo.com/legado', 'javascript:alert(1)', 'file:///etc/passwd', 'mailto:alguem@exemplo.com', 'data:text/plain,oi', '/relativo', 'guia.pdf', 'ftp://exemplo.com/x']) {
    assert.equal(messageLinkAction(href), 'none', href);
  }
});
