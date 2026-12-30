// @ts-check
/* Painel de chat da fatia (novo): uma resposta fixa em markdown com
   fórmulas, chegando em streaming de ~20 caracteres a cada 30 ms pelo
   mesmo caminho da Summa — `markupLive`/`ensureMath` de `markdown.mjs`
   copiado (marked + DOMPurify + KaTeX, cache de fórmula, fórmula aberta
   vira marcador quieto enquanto o stream não fecha). */

import {ensureMath, markupLive} from './markdown.mjs';

/** Texto fixo do stream: parágrafos, negrito, código inline, lista e as
    fórmulas do protótipo GPUI (inline e em bloco). */
export const TEXTO_CHAT_FATIA = `Considere a função $f(x) = e^{x}$ definida em todo o intervalo real. A identidade $e^{i\\pi} + 1 = 0$ liga as constantes, e a fração $\\frac{a}{b}$ aparece em toda conta de razão:

$$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$

Três fatos para fixar:

- A integral de $x^2$ de $0$ a $1$ vale **um terço**.
- A matriz $\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}$ resume a transformação linear.
- A soma $\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}$ dispensa indução caso a caso.

Quem quiser conferir no código, a forma é \`soma(k => k, 1, n)\`: o mesmo resultado, sem arrastar a página inteira. Para fechar:

$$\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}$$

Repare que **cada bloco fecha sozinho**: durante o streaming, a fórmula que ainda não fechou fica quieta até o fim dela chegar, como na Summa.`;

/**
 * Repinta a bolha a cada pedaço do texto fixo.
 * @param {HTMLElement} bolhaEl elemento da bolha da resposta
 * @param {HTMLElement | null} [rolagemEl] contêiner rolável (acompanha o fim)
 * @returns {Promise<void>} resolve quando o texto inteiro chegou
 */
export async function iniciarStreamingChat(bolhaEl, rolagemEl = null) {
  await ensureMath();
  const texto = TEXTO_CHAT_FATIA;
  let posicao = 0;
  return new Promise((resolve) => {
    const avancar = () => {
      posicao = Math.min(texto.length, posicao + 20);
      bolhaEl.innerHTML = markupLive(texto.slice(0, posicao));
      if (rolagemEl) rolagemEl.scrollTop = rolagemEl.scrollHeight;
      if (posicao >= texto.length) {
        bolhaEl.innerHTML = markupLive(texto);
        resolve();
        return;
      }
      setTimeout(avancar, 30);
    };
    avancar();
  });
}
