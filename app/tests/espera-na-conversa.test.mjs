// @ts-check
/* "Pensando…" aparece uma vez só, no fim da conversa; a faixa colada na caixa
   de mensagem continua valendo para os outros avisos. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {instalarDeskFake, instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

registrarGanchoNodeModules();
const doc = instalarDomRenderer();
instalarDeskFake({});
const {t} = await import('../casca-real/src/ui-text.mjs');
const {activity} = await import('../casca-real/src/toast-queue.mjs');
const {turnWait} = await import('../casca-real/src/chat/turn-wait.mjs');

function tela() {
  const conversa = doc.querySelector('#messages') || doc.body.appendChild(Object.assign(doc.createElement('div'), {id: 'messages'}));
  const faixa = doc.querySelector('#activity') || doc.body.appendChild(Object.assign(doc.createElement('div'), {id: 'activity'}));
  conversa.replaceChildren();
  return {conversa, faixa, esperas: () => conversa.querySelectorAll('.turn-wait').length, calada: () => faixa.hasAttribute('data-quiet')};
}

test('a espera nasce no fim da conversa e cala a faixa de baixo', () => {
  const {conversa, esperas, calada} = tela();
  conversa.append(doc.createElement('article'));
  assert.equal(turnWait(true), true);
  turnWait(true);
  activity(t('tutor.thinking'));
  assert.equal(esperas(), 1);
  assert.ok([...conversa.children].at(-1).classList.contains('turn-wait'));
  assert.equal(calada(), true);
  activity('Tentando de novo');
  assert.equal(calada(), false, 'outro aviso aparece na faixa');
  turnWait(false);
  assert.equal(esperas(), 0);
});

test('com o trabalho à vista na conversa, a espera não se repete', () => {
  const {conversa, esperas} = tela();
  const vivo = doc.createElement('section');
  vivo.className = 'work'; vivo.setAttribute('data-live', 'true');
  conversa.append(vivo);
  assert.equal(turnWait(true), false);
  assert.equal(esperas(), 0);
});
