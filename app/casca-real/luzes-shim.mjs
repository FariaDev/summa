// @ts-check
/* Os três botões da janela: onde ficam no macOS (redesenho, fatia 5) e o que os
   do Windows e do Linux mostram conforme o estado dela. */

/**
 * @typedef {{x: number, y: number, passo?: number}} PontoDasLuzes
 *   `x` do primeiro botão, `y` do centro, em px da janela; `passo` é a
 *   distância entre eles (ausente = a do sistema).
 */

/**
 * O centro da faixa em que os botões caem: sobre a lateral, ou antes da
 * primeira aba no Minimal. Na lateral de ícones (62px) os três só cabem mais juntos.
 * @param {{largura: number, primeiraVez?: boolean, mini?: boolean, minimal?: boolean, icones?: boolean, tutorInteiro?: boolean, livroCheio?: boolean}} janela
 * @returns {PontoDasLuzes}
 * @example pontoDasLuzes({largura: 1440}) // {x: 20, y: 27}
 */
export function pontoDasLuzes({largura, primeiraVez = false, mini = false, minimal = false, icones = false, tutorInteiro = false, livroCheio = false}) {
  if (primeiraVez) return {x: 20, y: 32};
  if (mini) return {x: 14, y: 23};
  /* A barra do livro em tela cheia tem 46px e nenhum recuo em cima. */
  if (livroCheio) return {x: 20, y: 23};
  if (minimal) return {x: tutorInteiro ? 16 : 24, y: 36};
  /* Na lateral de ícones as abas sobem 4px, menos na janela estreita (side.css). */
  if (largura <= 900) return {x: 4, y: 27, passo: 20};
  return icones ? {x: 4, y: 23, passo: 20} : {x: 20, y: 27};
}

const TRACO_MAXIMIZAR = 'M6 6h12v12H6z';
const TRACO_RESTAURAR = 'M9 9V5h10v10h-4M5 9h10v10H5z';

/**
 * Pinta o estado da janela: em tela cheia o macOS esconde os três botões dele, e
 * a classe solta o espaço que os esperava; nos botões próprios, o do meio vira
 * "Restaurar" com a janela maximizada, e os três se apagam sem o foco.
 * @param {Document} doc
 * @param {{maximizada: boolean, telaCheia: boolean, focada: boolean}} estado
 * @param {{maximizar: string, restaurar: string}} rotulos
 * @example pintarEstadoDaJanela(document, {maximizada: true, telaCheia: false, focada: true}, rotulos);
 */
export function pintarEstadoDaJanela(doc, {maximizada, telaCheia, focada}, rotulos) {
  doc.body?.classList.toggle('tela-cheia', telaCheia);
  const caixa = /** @type {HTMLElement|null} */ (doc.querySelector('#summa-caption-controls'));
  if (!caixa) return;
  caixa.style.opacity = focada ? '' : '.45';
  const botao = /** @type {HTMLElement|null} */ (caixa.querySelector('[data-acao=maximizar]'));
  if (!botao) return;
  const nome = maximizada ? rotulos.restaurar : rotulos.maximizar;
  botao.title = nome;
  botao.setAttribute('aria-label', nome);
  botao.querySelector('path')?.setAttribute('d', maximizada ? TRACO_RESTAURAR : TRACO_MAXIMIZAR);
}
