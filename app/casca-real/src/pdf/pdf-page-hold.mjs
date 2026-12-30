// @ts-check
/* A folha antiga fica na tela até a nova ficar pronta: mudar a largura do
   leitor (abrir o Caderno ao lado, mexer no divisor, dar zoom) apagava as
   páginas à vista e mostrava folha em branco até o próximo desenho. */

/**
 * Tira do lugar os desenhos das páginas à vista, sem apagá-los.
 * @param {{scrollTop: number, clientHeight: number}} box
 * @param {any[]} pageEls
 * @returns {Map<number, any>} índice da página → canvas
 * @example const held = holdVisiblePages(box, pageEls) // antes de soltar as páginas
 */
export function holdVisiblePages(box, pageEls) {
  const held = new Map();
  const top = box.scrollTop, bottom = top + box.clientHeight;
  pageEls.forEach((el, index) => {
    if (el.offsetTop + el.offsetHeight < top || el.offsetTop > bottom) return;
    const canvas = el.querySelector(':scope > canvas');
    if (!canvas) return;
    canvas.remove();
    held.set(index, canvas);
  });
  return held;
}

/**
 * Devolve os desenhos guardados às páginas novas, esticados na medida nova.
 * Quem desenha a página (`renderPage`) troca e apaga; o que não couber é
 * apagado aqui, para a memória sair na hora.
 * @param {any[]} pageEls @param {Map<number, any>} held
 * @returns {void}
 * @example showHeldPages(pageEls, held) // depois do layout novo
 */
export function showHeldPages(pageEls, held) {
  for (const [index, canvas] of held) {
    const el = pageEls[index];
    if (!el || el.querySelector(':scope > canvas')) { canvas.width = 0; canvas.height = 0; continue; }
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    el.prepend(canvas);
  }
}
