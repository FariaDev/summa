// @ts-check
/* O tutor (redesenho, fatia 7): o que vai com a mensagem, a largura herdada da
   1.5.3 e os controles que não podem sumir da caixa. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {visibleRefs, refGoes, flipRef, clearRefs, chosenChatWidth} from '../casca-real/src/tutor/tutor-prefs.mjs';
import {composerHeightToSave} from '../casca-real/src/composer/composer-resize.mjs';
import {normalizarEstadoAoGravar} from '../casca-real/estado-shim.mjs';
import {sessionContextLine} from '../casca-real/src/session-context.mjs';
import {composerHeightLimits, clampComposerHeight, chosenComposerHeight} from '../casca-real/src/composer/composer-height.mjs';

const ler = (/** @type {string} */ rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('desligar um PDF em Vai junto tira só ele, e ligar devolve', () => {
  flipRef('/a.pdf');
  assert.deepEqual(['/a.pdf', '/b.pdf'].filter(refGoes), ['/b.pdf']);
  flipRef('/a.pdf');
  assert.equal(refGoes('/a.pdf'), true);
  flipRef('/b.pdf');
  clearRefs();
  assert.equal(refGoes('/b.pdf'), true);
});

test('largura padrão gravada não vira escolha; a arrastada fica', () => {
  for (const padrao of [undefined, null, 0, 390, 432, 384, 360, 'x']) assert.equal(chosenChatWidth(padrao), null, String(padrao));
  assert.equal(chosenChatWidth(520), 520);
});

test('a linha Vai junto diz o PDF e a página, e só a conta quando são dois', () => {
  const linha = sessionContextLine({pdfs: [{name: 'Lista 3.pdf', page: 1}], exercise: 'Ex. 2'});
  assert.match(linha, /^Lista 3, .*1 · Ex\. 2$/);
  const dois = sessionContextLine({pdfs: [{name: 'a.pdf', page: 1}, {name: 'b.pdf', page: 1}]});
  assert.match(dois, /2/);
  assert.doesNotMatch(dois, /a,/);
});

test('a caixa começa em uma linha e respeita a altura que a pessoa salvou', () => {
  const fatos = {lineHeight: 24, columnHeight: 600};
  assert.equal(composerHeightLimits(fatos).default, 24);
  assert.equal(clampComposerHeight(96, fatos), 96);
});

test('a altura da caixa só é guardada quando a pessoa ajusta', () => {
  assert.equal(composerHeightToSave({style: {height: ''}}), null, 'cresceu com o texto');
  assert.equal(composerHeightToSave({style: {height: '96px'}}), 96);
  assert.equal(chosenComposerHeight(72, 15), null, 'três linhas da 1.5.3 com letra de 15');
  assert.equal(chosenComposerHeight(67, 14), null);
  assert.equal(chosenComposerHeight(120, 15), 120);
  const atual = {composerHeight: 96};
  assert.equal(normalizarEstadoAoGravar(atual, {composerHeight: null}).composerHeight, undefined, 'voltou ao padrão');
  assert.equal(normalizarEstadoAoGravar(atual, {}).composerHeight, 96);
});

test('caixa: Conferir na fileira, um id de cada, e todo item do + com ação', () => {
  const pagina = ler('casca.html');
  const html = pagina.slice(0, pagina.indexOf('</main>'));
  for (const id of ['messages', 'composer', 'send', 'stop', 'check', 'attach', 'attachments', 'activity', 'chat', 'calculator', 'calc-open', 'chat-restore']) {
    assert.equal(html.split(`id="${id}"`).length - 1, 1, id);
  }
  assert.equal(pagina.split('id="chat-collapse"').length - 1, 1, 'fora da coluna, para não sumir com ela');
  const fileira = html.slice(html.indexOf('class="composer-actions"'), html.indexOf('id="attach-pop"'));
  assert.match(fileira, /id="check"/);
  const menu = html.slice(html.indexOf('id="attach-pop"'), html.indexOf('id="model-pop"'));
  assert.match(menu, /id="calc-open"/, 'a calculadora mora no +');
  const codigo = ler('casca-real/src/chat/chat-attachments.mjs') + ler('casca-real/src/main.mjs');
  for (const [, id] of menu.matchAll(/<button id="([\w-]+)"/g)) assert.match(codigo, new RegExp(`\\('#${id}'\\)\\??\\.(addEventListener|onclick)`), id);
});

test('a segunda folha fechada não manda o PDF dela', () => {
  const folhas = [{path: '/a.pdf', page: 1}, {path: '/b.pdf', page: 3}];
  assert.deepEqual(visibleRefs(folhas, false), [{path: '/a.pdf', page: 1}]);
  assert.deepEqual(visibleRefs(folhas, true), folhas);
  assert.deepEqual(visibleRefs([{path: '/a.pdf', page: 1, failReason: 'x'}, folhas[1]], true), [folhas[1]]);
});
