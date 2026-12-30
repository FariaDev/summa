// @ts-check
/* Superfície de layout dos presets pessoais (#623, saiu do `main.mjs`):
   registra, ANTES do boot, os acessores que o `layout-presets.mjs` lê e
   escreve — o `layoutSnapshot()` do `state.mjs` (root) pode capturar o
   `viewLayout` já na primeira gravação. O `desk-layout-ready` reaplica o
   layout (chat recolhido, calculadora, minimizados) depois que leitores e
   apoio recompõem. O estado de chat recolhido mora no `main.mjs` e entra
   por parâmetro; o resto é importado das suas casas. */

import {S, save, calcHeightPx} from './state.mjs';
import {supportState, setOpen as setSupportOpen} from './support.mjs';
import {showPdf} from './tabs.mjs';
import {fitCalculator, getCalculatorCollapsed, setCalculatorCollapsed} from './calc.mjs';
import {pdfSplitValue, setPdfSplitPct} from './pdf/pdf.mjs';
import {registerLayoutSurface, applyViewLayout, initLayoutPresetsUI} from './layout-presets.mjs';

/**
 * Monta a superfície, registra nos presets e liga o `desk-layout-ready`.
 * `const ui = initLayoutSurface({readChatCollapsed: () => collapsed, setChatCollapsed})`
 * @param {{readChatCollapsed: () => boolean, setChatCollapsed: (value: boolean) => void}} deps
 * @returns {ReturnType<typeof initLayoutPresetsUI>}
 * @example const layoutPresetsUi = initLayoutSurface({readChatCollapsed: () => chatCollapsed, setChatCollapsed});
 */
export function initLayoutSurface({readChatCollapsed, setChatCollapsed}) {
  const panels = () => S.panels;
  const layoutSurface = {
    save: () => save(true),
    panelCount: () => S.panels.length,
    calculatorEnabled: () => S.appConfig.desk?.calculator !== false,
    referenceFacts: () => ({two: true, tabIsForm: true, open: !!supportState.open}),
    readChatWidth: () => parseInt(getComputedStyle(document.documentElement).getPropertyValue('--chat')) || 432,
    readCalcHeight: () => calcHeightPx(),
    readPdfSplit: () => pdfSplitValue(),
    readChatCollapsed,
    readCalculatorCollapsed: () => getCalculatorCollapsed(),
    readReferenceVisible: () => supportState.open,
    /* Com abas não há leitor recolhido: um preset antigo que recolhia um deles
       passa a abrir só o outro. */
    readMinimized: () => panels().map(() => false),
    setChatWidth: px => document.documentElement.style.setProperty('--chat', Math.round(px) + 'px'),
    setCalcHeight: px => document.documentElement.style.setProperty('--calc', Math.round(px) + 'px'),
    setPdfSplit: value => setPdfSplitPct(value),
    setChatCollapsed: value => setChatCollapsed(value === true),
    setCalculatorCollapsed: value => setCalculatorCollapsed(value === true),
    showReference: () => setSupportOpen(true), insistReference: () => setSupportOpen(true),
    hideReference: () => setSupportOpen(false),
    setMinimized: (index, value) => {
      if (value !== true) return;
      const other = panels()[1 - index]?.path;
      setSupportOpen(false);
      if (index === 0 && other) showPdf(other);
    },
  };
  registerLayoutSurface(layoutSurface);
  const layoutPresetsUi = initLayoutPresetsUI({});
  /* O root dispara depois de leitores/apoio carregados; sem `layout` é no-op. */
  window.addEventListener('desk-layout-ready', event => {
    const layout = /** @type {{detail?: {layout?: unknown}}} */ (event)?.detail?.layout;
    /* Qual PDF está à vista e se há dois é das abas (`tabs-model.mjs`): o
       layout salvo pela 1.5.3 desfaria a migração aqui. */
    if (layout && typeof layout === 'object') applyViewLayout({...layout, minimized: undefined, referenceVisible: undefined});
    fitCalculator();
  });
  return layoutPresetsUi;
}
