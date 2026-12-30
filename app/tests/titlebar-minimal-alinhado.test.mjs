// @ts-check
/* Os três botões da janela (Linux e Windows) têm de ficar na linha do texto do
   cabeçalho, que tem um recuo em cima e, no Minimal, começa 10 px mais abaixo. Roda a
   medida real da faixa e a pintura real dos botões. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {pintarEstadoDaJanela} from '../casca-real/luzes-shim.mjs';
import {overlayOf} from '../casca-real/src/title-bar.mjs';

const shim = readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const pintar = /function aplicarOverlayCaption\([\s\S]*?\n\}/.exec(shim)?.[0] ?? '';

/** @param {{top: number, altura: number, recuo: number}} faixa @returns {{caixa: any, botao: any}} */
function botoesPara({top, altura, recuo}) {
  const barra = /** @type {any} */ ({clientHeight: altura, getBoundingClientRect: () => ({top})});
  const overlay = overlayOf(barra, () => /** @type {any} */ ({backgroundColor: 'rgb(22, 22, 22)', color: 'rgb(244, 244, 244)', paddingTop: `${recuo}px`}));
  const botao = {style: /** @type {any} */ ({})};
  const caixa = {style: /** @type {any} */ ({}), querySelectorAll: () => [botao], querySelector: () => null};
  const document = {querySelector: (/** @type {string} */ s) => (s === '#summa-caption-controls' ? caixa : null)};
  new Function('document', 'overlay', 'pintarEstadoDaJanela', 'estadoDaJanela', 'rotulosBarraPropria', `let overlayCaptionAtual = {color: '', symbolColor: '', height: 44, top: 0};\n${pintar}\naplicarOverlayCaption(overlay);`)(document, overlay, pintarEstadoDaJanela, {focada: true}, () => ({}));
  return {caixa, botao};
}

for (const [nome, top, recuo, centro] of /** @type {[string, number, number, number][]} */ ([['Lateral', 0, 8, 27], ['Minimal', 10, 6, 36], ['sem recuo', 0, 0, 23]])) {
  test(`${nome}: o desenho dos botões fica no meio do cabeçalho e o clique vai até o alto`, () => {
    const {caixa, botao} = botoesPara({top, altura: 46, recuo});
    const alto = parseFloat(caixa.style.height), vao = parseFloat(botao.style.paddingTop);
    assert.equal(vao + (alto - vao) / 2, centro);
    assert.equal(alto, top + 46, 'não passa do cabeçalho para a conversa');
    assert.equal(botao.style.boxSizing, 'border-box');
  });
}
