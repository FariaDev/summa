// @ts-check
/* Ajustes da Parada A: a prioridade dos avisos da caixa e a tecla das notas. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {pickContextNotice} from '../casca-real/src/context-notice.mjs';
import {gradeForKey} from '../casca-real/src/review-keys.mjs';

const aviso = (/** @type {string} */ id) => ({id, text: id, actions: []});

test('um aviso por vez: falha ao salvar, memória, prova e só então passividade', () => {
  const fila = ['passivity', 'exam', 'context', 'desk-save'].map(aviso);
  /** @type {string[]} */
  const ordem = [];
  while (fila.length) {
    const vez = /** @type {any} */ (pickContextNotice(fila));
    ordem.push(vez.id);
    fila.splice(fila.indexOf(vez), 1);
  }
  assert.deepEqual(ordem, ['desk-save', 'context', 'exam', 'passivity']);
});

test('1 a 4 escolhem a nota à vista, fora de campo, sem modificador nem repetição', () => {
  let visivel = true, dialogo = false;
  const antes = globalThis.document;
  globalThis.document = /** @type {any} */ ({querySelector: () => (dialogo ? {} : null)});
  try {
    const vista = /** @type {any} */ ({querySelector: (/** @type {string} */ s) => ({tecla: /data-key~="(.)"/.exec(s)?.[1], getClientRects: () => (visivel ? [1] : [])})});
    const tecla = (/** @type {string} */ key, resto = {}, campo = false) => /** @type {any} */ (gradeForKey(/** @type {any} */ ({key, target: {closest: () => (campo ? {} : null)}, ...resto}), vista))?.tecla;
    assert.deepEqual(['1', '2', '3', '4', '5', 'a'].map((k) => tecla(k)), ['1', '2', '3', '4', undefined, undefined]);
    assert.equal(tecla('1', {metaKey: true}), undefined);
    assert.equal(tecla('1', {repeat: true}), undefined);
    assert.equal(tecla('1', {}, true), undefined, 'digitando num campo');
    dialogo = true;
    assert.equal(tecla('1'), undefined, 'com diálogo aberto');
    dialogo = false; visivel = false;
    assert.equal(tecla('1'), undefined, 'com as notas escondidas');
  } finally {
    globalThis.document = antes;
  }
});
