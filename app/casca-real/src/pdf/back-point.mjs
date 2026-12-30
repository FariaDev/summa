// @ts-check
/* "Voltar para a p. X": o lugar de onde a pessoa saiu ao seguir uma citação.
   Existe um só, no leitor que mudou. Sai quando é usado, dispensado, quando o
   leitor passa a mostrar outro arquivo ou quando a leitura segue adiante. O
   `nav.mjs` grava e usa; o `pdf.mjs` avisa o que o leitor está mostrando. */
import {LANGUAGE_EVENT, t} from '../ui-text.mjs';

/** Páginas lidas além da citada para o botão não fazer mais sentido. */
export const READ_ON = 3;

/** @typedef {{path: string, page: number, zoom: number, rotation: number, scrollX: number, scrollY: number, within: number|null}} Place */
/** @type {{panel: any, path: string, page: number, origin: Place}|null} */
let point = null;

/**
 * Onde o leitor está. `within` é a rolagem medida em alturas da própria página,
 * que continua valendo se a folha mudar de largura ou de zoom.
 * @param {any} panel @returns {Place|null} null sem documento aberto
 * @example placeOf(panel) // {path: '/m/Lista.pdf', page: 3, …}
 */
export function placeOf(panel) {
  if (!panel?.path || !panel.doc) return null;
  const at = panel.pageEls?.[panel.page - 1];
  const scrollY = panel.scrollY || 0;
  return {path: panel.path, page: panel.page || 1, zoom: panel.zoom || 1, rotation: panel.rotation || 0, scrollX: panel.scrollX || 0, scrollY,
    within: at?.offsetHeight ? (scrollY - at.offsetTop) / at.offsetHeight : null};
}

function paint(panel) {
  const slot = panel?.el?.querySelector?.('.back-slot');
  if (!slot) return;
  const mine = point?.panel === panel;
  slot.hidden = !mine;
  if (!mine) return;
  const page = String(point.origin.page);
  const full = t('pdf.back.to', {page});
  slot.querySelector('.back-full').textContent = full;
  slot.querySelector('.back-short').textContent = t('pdf.back.short', {page});
  slot.querySelector('.back').setAttribute('aria-label', full);
}

/** @returns {void} @example dismissBack() */
export function dismissBack() {
  const panel = point?.panel;
  point = null;
  paint(panel);
}

/**
 * Uma citação levou `panel` de `origin` até `target`. Sem mudança de lugar não há
 * o que oferecer; clicar de novo na mesma citação mantém a volta que já existia.
 * @param {any} panel @param {Place|null} origin @param {{path: string, page: number}} target
 * @returns {void}
 * @example offerBack(panel, placeOf(panel), {path: '/m/Apostila.pdf', page: 15})
 */
export function offerBack(panel, origin, target) {
  if (!origin || (origin.path === target.path && origin.page === target.page)) return;
  if (point && point.panel === panel && point.path === target.path && point.page === target.page) return;
  const before = point?.panel;
  point = {panel, path: target.path, page: target.page, origin};
  if (before !== panel) paint(before);
  paint(panel);
}

/** Tira o ponto para usar: só vale para o leitor que mostra o botão.
 * @param {any} panel @returns {Place|null} */
export function takeBack(panel) {
  if (!point || point.panel !== panel) return null;
  const {origin} = point;
  dismissBack();
  return origin;
}

/** O leitor passou a mostrar `path` (null = vazio). @param {any} panel @param {string|null} path */
export function backPanelLoads(panel, path) {
  if (point?.panel === panel && path !== point.path) dismissBack();
}

/** A página à vista mudou. @param {any} panel @returns {void} */
export function backPageSeen(panel) {
  if (point?.panel !== panel || panel.loading) return;
  /* Citação além do fim do arquivo para na última página. */
  if (panel.page - Math.min(point.page, panel.doc?.numPages || point.page) >= READ_ON) dismissBack();
}

/**
 * Repõe a rolagem de `place` num leitor que já mostra o arquivo dele.
 * @param {any} panel @param {Place} place
 * @param {(panel: any, page: number) => Promise<unknown>} measure mede a página antes de ler a posição dela
 * @returns {Promise<void>}
 * @example await restorePlace(panel, origin, measuredViewport)
 */
export async function restorePlace(panel, place, measure) {
  const {doc} = panel;
  panel.goto(place.page);
  await measure(panel, place.page);
  if (panel.doc !== doc || panel.path !== place.path) return;
  const at = panel.pageEls[place.page - 1];
  const box = panel.q('.pdf-viewport');
  if (!at || !box) return;
  box.scrollTop = place.within === null ? place.scrollY : at.offsetTop + place.within * at.offsetHeight;
  box.scrollLeft = place.scrollX;
  panel.page = place.page;
  panel.scrollY = box.scrollTop;
  panel.scrollX = box.scrollLeft;
  panel.updatePageUI(true);
  panel.renderVisible();
}

if (typeof window !== 'undefined') window.addEventListener(LANGUAGE_EVENT, () => paint(point?.panel));
