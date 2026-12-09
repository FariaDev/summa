// @ts-check
/* Superfície de layout dos presets pessoais (#623, saiu do `main.mjs`):
   registra, ANTES do boot, os acessores que o `layout-presets.mjs` lê e
   escreve — o `layoutSnapshot()` do `state.mjs` (root) pode capturar o
   `viewLayout` já na primeira gravação. O `desk-layout-ready` reaplica o
   layout (chat recolhido, calculadora, minimizados) depois que leitores e
   apoio recompõem. O estado de chat recolhido mora no `main.mjs` e entra
   por parâmetro; o resto é importado das suas casas. */

import {S, save, calcHeightPx} from './state.mjs';
import {supportState, selectTab as selectSupportTab, mostrarFormulario, setOpen as setSupportOpen} from './support.mjs';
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
  const panels = () => /** @type {{minimized: boolean, toggleMinimized: (value: boolean) => void}[]} */ (S.panels);
  const layoutSurface = {
    save: () => save(true),
    panelCount: () => S.panels.length,
    calculatorEnabled: () => S.appConfig.desk?.calculator !== false,
    referenceFacts: () => ({two: !!supportState.two, tabIsForm: supportState.tab === 'form', open: !!supportState.open}),
    readChatWidth: () => parseInt(getComputedStyle(document.documentElement).getPropertyValue('--chat')) || 390,
    readCalcHeight: () => calcHeightPx(),
    readPdfSplit: () => pdfSplitValue(),
    readChatCollapsed,
    readCalculatorCollapsed: () => getCalculatorCollapsed(),
    readReferenceVisible: () => supportState.tab === 'form' && supportState.open,
    readMinimized: () => panels().map(p => !!p.minimized),
    setChatWidth: px => document.documentElement.style.setProperty('--chat', Math.round(px) + 'px'),
    setCalcHeight: px => document.documentElement.style.setProperty('--calc', Math.round(px) + 'px'),
    setPdfSplit: value => setPdfSplitPct(value),
    setChatCollapsed: value => setChatCollapsed(value === true),
    setCalculatorCollapsed: value => setCalculatorCollapsed(value === true),
    showReference: () => selectSupportTab('form'), insistReference: () => mostrarFormulario(),
    hideReference: () => setSupportOpen(false),
    setMinimized: (index, value) => panels()[index]?.toggleMinimized(value === true),
  };
  registerLayoutSurface(layoutSurface);
  const layoutPresetsUi = initLayoutPresetsUI({});
  /* O root dispara depois de leitores/apoio carregados; sem `layout` é no-op. */
  window.addEventListener('desk-layout-ready', event => {
    const layout = /** @type {{detail?: {layout?: unknown}}} */ (event)?.detail?.layout;
    if (layout) applyViewLayout(layout);
    fitCalculator();
  });
  return layoutPresetsUi;
}
