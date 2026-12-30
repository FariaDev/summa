// @ts-check
/* Na folha estreita os controles da barra cabem em uma linha: a conta usa as
   medidas do CSS e as larguras de folha vistas no app com a janela em 1024, 1008
   e 960 px. A largura do texto da página é a do pior caso medido ("123 de 345"). */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('../casca-real/src/readers.css', import.meta.url), 'utf8').replaceAll('\r\n', '\n').replace(/\/\*[\s\S]*?\*\//g, '');

/** As regras de `data-upto` (`width-steps.mjs`) que valem nesta folha. @param {number} folha */
function regras(folha) {
  let saida = '';
  for (const [, antes, max, resto] of css.matchAll(/([^{}]*?):where\(\[data-upto~="(\d+)"\]\) ?([^{}]*\{[^{}]*\})/g)) {
    if (folha <= Number(max)) saida += `${antes}${resto}`;
  }
  return saida;
}

const TEXTO_DA_PAGINA = 74;
const MARGENS = 16 + 4; // 8 px de cada lado da folha e 2 px de cada lado da barra

for (const [janela, folha] of [[1024, 203], [1008, 195], [960, 171]]) {
  test(`janela de ${janela}: página, botões e "…" em uma linha só`, () => {
    const ativas = regras(folha);
    const botao = Number(/\.pdf-title \.icon-btn\{width:(\d+)px\}/.exec(ativas)?.[1]);
    const folga = Number(/\.pager\{[^}]*padding:0 (\d+)px/.exec(ativas)?.[1]);
    const guardados = /\.pdf-title :is\(\.find-toggle,\.marks\)\{display:none\}/.test(ativas);
    assert.ok(/\.prev,\.next,\.pdf-sep\)\{display:none\}/.test(ativas), 'as setas de página já saíram');
    assert.doesNotMatch(ativas, /\.pdf-title\{[^}]*flex-wrap:wrap/, 'nada pode descer de linha');
    assert.equal(/\.pdf-more-pop button\.narrow-only\{display:flex\}/.test(ativas), guardados, 'o que sai da barra está no "…"');
    const soma = TEXTO_DA_PAGINA + 2 * folga + botao * (guardados ? 1 : 3);
    assert.ok(soma <= folha - MARGENS, `${soma} px em ${folha - MARGENS}`);
  });
}
