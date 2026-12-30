// @ts-check
/* A faixa da primeira abertura não tem fundo: a cor dos botões da janela sai de
   quem está atrás dela, nos dois temas, e a altura também chega. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {overlayOf} from '../casca-real/src/title-bar.mjs';

const VAZIO = 'rgba(0, 0, 0, 0)';
/** @param {string[]} fundos do elemento para fora @param {string} letra */
function faixa(fundos, letra) {
  const cor = new Map();
  /** @type {any} */ let pai = null;
  for (const fundo of [...fundos].reverse()) {
    /** @type {any} */ const el = {parentElement: pai, clientHeight: 64, getBoundingClientRect: () => ({top: 0})};
    cor.set(el, {backgroundColor: fundo, color: letra, paddingTop: '0px'});
    pai = el;
  }
  return overlayOf(pai, (el) => cor.get(el));
}

for (const [tema, fundo, letra, esperado] of [['claro', 'rgb(255, 255, 255)', 'rgb(22, 22, 22)', ['#ffffff', '#161616']], ['escuro', 'rgb(22, 22, 22)', 'rgb(244, 244, 244)', ['#161616', '#f4f4f4']]]) {
  test(`faixa transparente no tema ${tema}`, () => {
    const overlay = faixa([VAZIO, VAZIO, String(fundo), 'rgb(1, 2, 3)'], String(letra));
    assert.deepEqual([overlay?.color, overlay?.symbolColor], esperado, 'o primeiro fundo opaco, não o de mais longe');
    assert.equal(overlay?.height, 64);
  });
}

test('faixa com fundo próprio não olha para trás', () => {
  assert.equal(faixa(['rgb(10, 20, 30)', 'rgb(255, 255, 255)'], 'rgb(0, 0, 0)')?.color, '#0a141e');
});
