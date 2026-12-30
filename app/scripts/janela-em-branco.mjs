// @ts-check
/* Reprova foto de janela em branco no comparador de capturas. O
   `comparar-capturas.mjs` só media a diferença e saía 0 mesmo com o porte
   sem pintura (Novidades nos dois temas, recaptura de 19/12 em `ea239543`).
   A espera de `foto-apos-ativar.mjs` dá tempo de pintar; se o conteúdo
   ainda faltar, é aqui que o par reprova (Duet 19/12 15:2x). */

/** @typedef {{width: number, height: number, data: Uint8Array}} ImagemRgba */

const LADO_BLOCO = 16;
/** Variação mínima de um canal para o bloco contar como desenhado. */
const VARIACAO_MINIMA = 16;
/** Medido em 19/12: fotos em branco ficam em 1,6% e 4,3% do detalhe do outro
    lado; o pior de 101 pares bons arquivados fica em 74,1%. */
export const RAZAO_MINIMA_DETALHE = 0.25;
/** Piso absoluto, para o caso dos dois lados em branco. Medido em 19/12: o
    menor detalhe de 204 fotos boas é 10,8% dos blocos (Caderno vazio); as em
    branco, só com a barra de título, ficam em até 1,5%. */
export const FRACAO_MINIMA_DETALHE = 0.05;
/** O piso absoluto só vale para foto de janela; recorte pode ser liso. */
const BLOCOS_MINIMOS_JANELA = 2000;
/** Abaixo disso a imagem é recorte ou fixture pequena, não janela de app. */
const BLOCOS_MINIMOS_REFERENCIA = 20;

/**
 * @param {ImagemRgba} imagem @param {number} x0 @param {number} y0
 * @returns {boolean}
 */
function blocoTemDetalhe({width, height, data}, x0, y0) {
  const xFim = Math.min(x0 + LADO_BLOCO, width);
  const yFim = Math.min(y0 + LADO_BLOCO, height);
  for (let canal = 0; canal < 3; canal++) {
    let menor = 255;
    let maior = 0;
    for (let i = 0; i < (xFim - x0) * (yFim - y0); i++) {
      const x = x0 + (i % (xFim - x0));
      const y = y0 + Math.floor(i / (xFim - x0));
      const valor = data[(y * width + x) * 4 + canal];
      menor = Math.min(menor, valor);
      maior = Math.max(maior, valor);
    }
    if (maior - menor > VARIACAO_MINIMA) return true;
  }
  return false;
}

/**
 * @param {ImagemRgba} imagem @returns {number} blocos de 16 px com algo desenhado
 */
export function contarBlocosComDetalhe(imagem) {
  let blocos = 0;
  for (let y = 0; y < imagem.height; y += LADO_BLOCO) {
    for (let x = 0; x < imagem.width; x += LADO_BLOCO) {
      if (blocoTemDetalhe(imagem, x, y)) blocos++;
    }
  }
  return blocos;
}

/**
 * @param {ImagemRgba} imagem @param {number} blocosComDetalhe
 * @returns {boolean} foto de janela com menos detalhe que qualquer tela boa
 */
function janelaAbaixoDoPiso({width, height}, blocosComDetalhe) {
  const total = Math.ceil(width / LADO_BLOCO) * Math.ceil(height / LADO_BLOCO);
  return total >= BLOCOS_MINIMOS_JANELA && blocosComDetalhe < total * FRACAO_MINIMA_DETALHE;
}

/**
 * Diz qual lado está em branco: os dois abaixo do piso absoluto, ou um em
 * relação ao outro. Recorte pequeno sem detalhe não tem referência: `null`.
 * @param {ImagemRgba} fiel @param {ImagemRgba} porte
 * @returns {{lado: 'fiel'|'porte'|'ambos', blocosFiel: number, blocosPorte: number}|null}
 */
export function acharLadoEmBranco(fiel, porte) {
  const blocosFiel = contarBlocosComDetalhe(fiel);
  const blocosPorte = contarBlocosComDetalhe(porte);
  if (janelaAbaixoDoPiso(fiel, blocosFiel) && janelaAbaixoDoPiso(porte, blocosPorte)) {
    return {lado: 'ambos', blocosFiel, blocosPorte};
  }
  if (Math.max(blocosFiel, blocosPorte) < BLOCOS_MINIMOS_REFERENCIA) return null;
  if (blocosPorte < blocosFiel * RAZAO_MINIMA_DETALHE) return {lado: 'porte', blocosFiel, blocosPorte};
  if (blocosFiel < blocosPorte * RAZAO_MINIMA_DETALHE) return {lado: 'fiel', blocosFiel, blocosPorte};
  return null;
}
