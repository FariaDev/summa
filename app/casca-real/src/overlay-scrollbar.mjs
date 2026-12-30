// @ts-check
/* Barra de rolagem por cima do conteúdo, igual nos três sistemas (redesenho,
   fatia 6): não reserva largura, então a página do PDF mede o mesmo com mouse ou
   trackpad. Aparece ao rolar e quando o mouse chega na borda; dá para arrastar.
   É enfeite do que já rola pelo teclado e pela roda, por isso fica fora da
   árvore de acessibilidade. */

const MIN_THUMB = 32;
const HIDE_MS = 900;

/**
 * Tamanho e lugar da alça.
 * @param {number} view o que se vê @param {number} full o conteúdo inteiro @param {number} at rolagem
 * @returns {{size: number, offset: number}|null} `null` quando não há o que rolar
 * @example thumbOf(500, 2000, 750) // {size: 125, offset: 187.5}
 */
export function thumbOf(view, full, at) {
  if (!(view > 0) || full <= view + 1) return null;
  const size = Math.max(MIN_THUMB, (view * view) / full);
  return {size, offset: (view - size) * Math.min(1, Math.max(0, at / (full - view)))};
}

/**
 * Põe as barras de `box` dentro de `host`, que precisa ser posicionado e ter o
 * mesmo tamanho dele. O CSS esconde as nativas em `.over-scroll`.
 * @param {HTMLElement} box @param {HTMLElement} host @returns {() => void}
 * @example const stop = overlayScrollbars(viewport, stage);
 */
export function overlayScrollbars(box, host) {
  box.classList.add('over-scroll');
  const axes = [
    {side: 'y', view: () => box.clientHeight, full: () => box.scrollHeight, at: () => box.scrollTop, go: (/** @type {number} */ v) => { box.scrollTop = v; }},
    {side: 'x', view: () => box.clientWidth, full: () => box.scrollWidth, at: () => box.scrollLeft, go: (/** @type {number} */ v) => { box.scrollLeft = v; }},
  ].map((axis) => {
    const bar = document.createElement('div');
    bar.className = `over-bar over-bar-${axis.side}`;
    bar.setAttribute('aria-hidden', 'true');
    host.append(bar);
    return {...axis, bar};
  });
  const paint = () => {
    for (const {side, view, full, at, bar} of axes) {
      const thumb = thumbOf(view(), full(), at());
      /* Só escreve o que mudou: isto roda a cada quadro da rolagem, e no WebKit
         repetir o mesmo valor refaz o estilo de quem está em volta. */
      if (bar.hidden !== !thumb) bar.hidden = !thumb;
      if (!thumb) continue;
      const length = side === 'y' ? 'height' : 'width', size = `${thumb.size}px`;
      if (bar.style[length] !== size) bar.style[length] = size;
      bar.style.transform = `translate${side.toUpperCase()}(${thumb.offset}px)`;
    }
  };
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let timer;
  let frame = 0;
  box.addEventListener('scroll', () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(paint);
    if (!host.classList.contains('scrolling')) host.classList.add('scrolling');
    clearTimeout(timer);
    timer = setTimeout(() => host.classList.remove('scrolling'), HIDE_MS);
  }, {passive: true});
  /* O conteúdo muda de altura sem rolar (zoom, giro, PDF novo): a alça se acerta
     quando o mouse entra, antes de aparecer. */
  host.addEventListener('pointerenter', paint);
  const resize = new ResizeObserver(paint);
  resize.observe(box);
  for (const {side, view, full, at, go, bar} of axes) {
    bar.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const from = side === 'y' ? event.clientY : event.clientX;
      const start = at();
      const track = view() - (thumbOf(view(), full(), start)?.size ?? 0);
      const move = (/** @type {PointerEvent} */ ev) => go(start + (((side === 'y' ? ev.clientY : ev.clientX) - from) / track) * (full() - view()));
      bar.setPointerCapture(event.pointerId);
      bar.classList.add('dragging');
      bar.addEventListener('pointermove', move);
      bar.addEventListener('lostpointercapture', () => {
        bar.removeEventListener('pointermove', move);
        bar.classList.remove('dragging');
      }, {once: true});
    });
  }
  return () => {
    resize.disconnect();
    cancelAnimationFrame(frame);
    clearTimeout(timer);
  };
}
