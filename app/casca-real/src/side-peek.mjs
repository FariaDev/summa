// @ts-check
/* Espiar a lateral escondida (Minimal): o mouse no botão ou na borda esquerda a
   abre por cima do conteúdo, e ela fecha sozinha. Aqui está só a regra dos
   tempos; quem mexe na tela é o `side-nav.mjs`. */

/** O mouse que só passa não abre. */
export const PEEK_OPEN_MS = 120;
/** Sair e voltar nesse tempo não fecha. */
export const PEEK_CLOSE_MS = 250;

/** @typedef {'trigger'|'bar'|''} PeekZone gatilho (botão e borda), a barra aberta, ou fora */

/**
 * @param {{show: (open: boolean) => void, held: () => boolean}} host `held`: um menu
 *   dela, um arraste ou o foco do teclado a seguram aberta
 * @returns {{enter: (zone: PeekZone) => void, dismiss: () => void, isOpen: () => boolean}}
 * @example const peek = createPeek({show: paint, held: () => false}); peek.enter('trigger');
 */
export function createPeek({show, held}) {
  let open = false;
  /** Fechada de propósito: só reabre depois que o mouse sair e voltar. */
  let muted = false;
  /** @type {PeekZone} */
  let zone = '';
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let timer;
  const set = (/** @type {boolean} */ next) => {
    open = next;
    show(next);
  };
  const closeLater = () => {
    timer = setTimeout(() => (held() ? closeLater() : set(false)), PEEK_CLOSE_MS);
  };
  return {
    /** O mouse está em `next`. Sem mouse (só o foco), chame com ''. */
    enter(next) {
      zone = next;
      clearTimeout(timer);
      if (!zone) muted = false;
      if (open && !zone) closeLater();
      if (!open && zone === 'trigger' && !muted) timer = setTimeout(() => set(true), PEEK_OPEN_MS);
    },
    /** Esc, fixar ou esconder com um clique. */
    dismiss() {
      clearTimeout(timer);
      muted = true;
      if (open) set(false);
    },
    isOpen: () => open,
  };
}
