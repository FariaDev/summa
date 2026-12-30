// @ts-check
import {icon} from '../../icons.mjs';
import {joinMenu} from '../menu-join.mjs';

/* O menu de um botão ⋯ do Plano e das Estatísticas: abre embaixo do botão, some
   com Esc ou clique fora (`popover`), e anda com as setas. No WebKitGTK sem
   `popover` o mesmo menu fecha à mão. */

/** @typedef {{label: string, run: () => void, checked?: boolean, danger?: boolean, disabled?: boolean} | {heading: string} | null} RowMenuItem `null` é a linha que separa */

/** Digitar uma letra vai ao próximo item que começa com ela. @param {KeyboardEvent} event @param {HTMLElement[]} buttons @param {number} at */
function typed(event, buttons, at) {
  if (event.key.length !== 1 || event.key === ' ' || event.ctrlKey || event.metaKey || event.altKey) return null;
  const letter = event.key.toLocaleLowerCase();
  for (let step = 1; step <= buttons.length; step += 1) {
    const next = (at + step) % buttons.length;
    if ((buttons[next].textContent || '').trim().toLocaleLowerCase().startsWith(letter)) return next;
  }
  return null;
}

/**
 * @param {HTMLElement} anchor o botão que abriu; recebe o foco de volta
 * @param {RowMenuItem[]} items
 * @param {{align?: 'start'|'end', className?: string}} [options] `start`: na borda esquerda do botão e pelo menos na largura dele
 * @returns {HTMLElement}
 * @example openRowMenu(button, [{label: 'Apagar', run: remove, danger: true}])
 */
export function openRowMenu(anchor, items, {align = 'end', className = ''} = {}) {
  const menu = document.createElement('div');
  menu.className = `row-menu ${className}`.trim();
  menu.setAttribute('role', 'menu');
  const native = typeof menu.showPopover === 'function';
  if (native) menu.setAttribute('popover', 'auto');
  const closed = () => {
    anchor.setAttribute('aria-expanded', 'false');
    if (menu.contains(document.activeElement) || document.activeElement === document.body) anchor.focus();
    /* A saída anima antes de o menu deixar a página. */
    if (native) setTimeout(() => menu.remove(), 150);
    else menu.remove();
  };
  /** @param {Event} event */
  const outside = (event) => { if (!menu.contains(/** @type {Node} */ (event.target))) close(); };
  const close = () => {
    if (native) { menu.hidePopover(); return; }
    document.removeEventListener('pointerdown', outside, true);
    closed();
  };
  for (const item of items) {
    if (!item) { menu.append(document.createElement('hr')); continue; }
    if ('heading' in item) { menu.append(Object.assign(document.createElement('p'), {className: 'menu-group', textContent: item.heading})); continue; }
    const button = document.createElement('button');
    button.type = 'button';
    button.append(Object.assign(document.createElement('span'), {textContent: item.label}));
    button.disabled = !!item.disabled;
    if (item.danger) button.className = 'danger';
    button.setAttribute('role', item.checked === undefined ? 'menuitem' : 'menuitemradio');
    if (item.checked !== undefined) {
      button.setAttribute('aria-checked', String(item.checked));
      if (item.checked) button.insertAdjacentHTML('beforeend', icon('check'));
    }
    button.addEventListener('click', () => { close(); item.run(); });
    menu.append(button);
  }
  menu.addEventListener('keydown', (event) => {
    if (!native && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    const buttons = /** @type {HTMLElement[]} */ ([...menu.querySelectorAll('button:not(:disabled)')]);
    const at = buttons.indexOf(/** @type {HTMLElement} */ (document.activeElement));
    const to = event.key === 'ArrowDown' ? at + 1 : event.key === 'ArrowUp' ? at - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? -1 : typed(event, buttons, at);
    if (to === null) return;
    event.preventDefault();
    buttons.at(to % buttons.length)?.focus();
  });
  menu.addEventListener('toggle', (event) => {
    if (/** @type {ToggleEvent} */ (event).newState === 'closed') closed();
  });
  /* Um diálogo aberto deixa o resto da página inerte: o menu nasce dentro dele. */
  (anchor.closest?.('dialog[open]') ?? document.body).append(menu);
  anchor.setAttribute('aria-expanded', 'true');
  if (native) menu.showPopover();
  else document.addEventListener('pointerdown', outside, true);
  const at = anchor.getBoundingClientRect();
  if (align === 'start') menu.style.minWidth = `${Math.ceil(at.width) + 2}px`;
  const box = menu.getBoundingClientRect(), gap = 4, edge = 8;
  const below = at.bottom + gap + box.height <= innerHeight - edge;
  if (!native) menu.style.zIndex = '1000';
  menu.style.left = `${Math.max(edge, Math.min(align === 'start' ? at.left : at.right - box.width, innerWidth - box.width - edge))}px`;
  menu.style.top = `${Math.max(edge, below ? at.bottom + gap : at.top - gap - box.height)}px`;
  joinMenu(anchor, menu);
  const first = /** @type {HTMLElement|null} */ (menu.querySelector('[aria-checked=true]') ?? menu.querySelector('button:not(:disabled)'));
  first?.focus();
  return menu;
}
