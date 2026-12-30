// @ts-check
/* Ordenação e leitura sem thrash de layout para a fila de desenho do leitor:
   1. Separa a banda `[from..to]` em páginas realmente visíveis (ordenadas do
      centro do viewport para fora) e páginas de pré-desenho fora da vista,
      permitindo que a página à vista termine o raster antes de dividir worker
      e banda de IPC com páginas fora da tela.
   2. Lê toda a geometria (`offsetTop`, `offsetHeight` e pixels) das páginas
      retidas numa passada pura ANTES de qualquer escrita de `data-rendering`,
      eliminando o reflow síncrono forçado que ocorria a cada quadro de rolagem. */

/**
 * Separa os índices (0-based) de `[from..to]` em visíveis e fora da vista,
 * ordenados pela distância ao centro do viewport.
 * @param {Array<{offsetTop: number, offsetHeight: number}>} pageEls
 * @param {number} from índice inicial (0-based)
 * @param {number} to índice final (0-based, inclusivo)
 * @param {number} viewTop `box.scrollTop`
 * @param {number} viewBottom `box.scrollTop + box.clientHeight`
 * @returns {{visible: number[], buffer: number[]}}
 * @example orderBandPages(els, 0, 3, 0, 800) // {visible: [0], buffer: [1, 2, 3]}
 */
export function orderBandPages(pageEls, from, to, viewTop, viewBottom) {
  if (to < from || !pageEls.length) return {visible: [], buffer: []};
  const center = (viewTop + viewBottom) / 2;
  /** @type {Array<{i: number, dist: number}>} */
  const visible = [];
  /** @type {Array<{i: number, dist: number}>} */
  const buffer = [];
  const start = Math.max(0, from);
  const end = Math.min(pageEls.length - 1, to);
  for (let i = start; i <= end; i++) {
    const el = pageEls[i];
    if (!el) continue;
    const top = el.offsetTop;
    const bottom = top + el.offsetHeight;
    const dist = Math.abs((top + bottom) / 2 - center);
    if (bottom > viewTop && top < viewBottom) visible.push({i, dist});
    else buffer.push({i, dist});
  }
  visible.sort((a, b) => a.dist - b.dist || a.i - b.i);
  buffer.sort((a, b) => a.dist - b.dist || a.i - b.i);
  return {
    visible: visible.map((item) => item.i),
    buffer: buffer.map((item) => item.i),
  };
}

/**
 * Fotografa a geometria e o custo em pixels das páginas marcadas em `inked`
 * antes de qualquer mutação de DOM (`data-rendering`), para `evictPages`
 * decidir o descarte sem forçar novo layout síncrono.
 * @param {Set<number>} inked índices (0-based)
 * @param {any[]} pageEls
 * @param {{bandTop: number, bandBottom: number, keepTop: number, keepBottom: number, center: number}} bounds
 * @returns {{stale: number[], retained: Array<{n: number, el: any, pixels: number, inBand: boolean, inKeep: boolean, distance: number}>}}
 */
export function snapshotInkedGeometry(inked, pageEls, {bandTop, bandBottom, keepTop, keepBottom, center}) {
  /** @type {number[]} */
  const stale = [];
  /** @type {Array<{n: number, el: any, pixels: number, inBand: boolean, inKeep: boolean, distance: number}>} */
  const retained = [];
  for (const i of inked) {
    const el = pageEls[i];
    const canvas = el?.querySelector?.(':scope > canvas');
    if (!el || (!canvas && !el.dataset?.rendering)) {
      stale.push(i);
      continue;
    }
    const top = el.offsetTop;
    const height = el.offsetHeight;
    const mid = top + height / 2;
    let pixels = canvas ? canvas.width * canvas.height : 0;
    if (el._pendingCanvases) {
      for (const pending of el._pendingCanvases) pixels += pending.width * pending.height;
    }
    retained.push({
      n: i + 1,
      el,
      pixels,
      inBand: top + height >= bandTop && top <= bandBottom,
      inKeep: mid >= keepTop && mid <= keepBottom,
      distance: Math.abs(mid - center),
    });
  }
  return {stale, retained};
}
