// @ts-check
/* Arrastar a aba de um PDF para a metade esquerda ou direita da folha. Por
   eventos de ponteiro: o arrastar do HTML5 falha no WebKit do Tauri. */

/** Quanto o ponteiro anda até o clique virar arrasto. */
const SLACK = 6;

/** A metade sob o ponteiro; `null` fora da folha.
 * @param {number} x @param {number} y
 * @param {{left: number, top: number, right: number, bottom: number}} area
 * @returns {'left'|'right'|null}
 * @example sideAt(10, 10, {left: 0, top: 0, right: 100, bottom: 100}) // 'left' */
export function sideAt(x, y, area) {
  if (x < area.left || x > area.right || y < area.top || y > area.bottom) return null;
  return x < (area.left + area.right) / 2 ? 'left' : 'right';
}

/**
 * @param {HTMLElement} list a tira de abas
 * @param {{
 *   canDrag: (id: string) => boolean,
 *   area: () => Element|null,
 *   face: (id: string, side: 'left'|'right') => string,
 *   drop: (id: string, toRight: boolean) => void,
 * }} deps
 * @returns {void}
 * @example bindTabDrag(list, {canDrag, area: () => $('#stage'), face, drop: dropBeside})
 */
export function bindTabDrag(list, {canDrag, area, face, drop}) {
  const win = window;
  list.addEventListener('pointerdown', (down) => {
    const tab = down.target instanceof Element && !down.target.closest('.tab-close') ? /** @type {HTMLElement|null} */ (down.target.closest('[data-tab]')) : null;
    const id = tab?.dataset.tab ?? '';
    if (down.button !== 0 || down.isPrimary === false || !id || !canDrag(id)) return;
    /** @type {HTMLElement|null} */
    let mark = null;
    /** @type {'left'|'right'|null} */
    let side = null;
    let dragging = false;

    const finish = () => {
      for (const [type, run] of listeners) win.removeEventListener(type, run, true);
      mark?.remove();
      tab?.classList.remove('dragging');
      document.body.classList.remove('dragging-tab');
    };
    /* O soltar de um arrasto não é clique na aba de onde ele saiu. */
    const swallowClick = () => {
      const stop = (/** @type {Event} */ event) => { event.stopPropagation(); event.preventDefault(); };
      win.addEventListener('click', stop, {capture: true, once: true});
      setTimeout(() => win.removeEventListener('click', stop, true));
    };
    const move = (/** @type {PointerEvent} */ event) => {
      if (event.pointerId !== down.pointerId) return;
      if (!(event.buttons & 1)) return finish();
      if (!dragging) {
        if (Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) < SLACK) return;
        dragging = true;
        tab?.classList.add('dragging');
        document.body.classList.add('dragging-tab');
        window.getSelection()?.removeAllRanges();
      }
      const box = area()?.getBoundingClientRect();
      const next = box ? sideAt(event.clientX, event.clientY, box) : null;
      if (next === side) return;
      side = next;
      if (!side || !box) { mark?.remove(); mark = null; return; }
      if (!mark) {
        mark = document.createElement('div');
        mark.className = 'tab-drop';
        mark.setAttribute('aria-hidden', 'true');
        mark.append(document.createElement('span'));
        Object.assign(mark.style, {left: `${box.left}px`, top: `${box.top}px`, width: `${box.width / 2}px`, height: `${box.height}px`});
        document.body.append(mark);
      }
      mark.dataset.side = side;
      /** @type {HTMLElement} */ (mark.firstChild).textContent = face(id, side);
    };
    const up = (/** @type {PointerEvent} */ event) => {
      if (event.pointerId !== down.pointerId) return;
      const landed = dragging ? side : null;
      if (dragging) swallowClick();
      finish();
      if (landed) drop(id, landed === 'right');
    };
    const escape = (/** @type {KeyboardEvent} */ event) => {
      if (event.key !== 'Escape' || !dragging) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      /* O botão segue apertado: o soltar que vem depois não é clique. */
      win.addEventListener('pointerup', swallowClick, {capture: true, once: true});
      finish();
    };
    /** @type {[string, any][]} */
    const listeners = [['pointermove', move], ['pointerup', up], ['pointercancel', finish], ['keydown', escape], ['blur', (/** @type {Event} */ event) => { if (event.target === win) finish(); }]];
    for (const [type, run] of listeners) win.addEventListener(type, run, true);
  });
}
