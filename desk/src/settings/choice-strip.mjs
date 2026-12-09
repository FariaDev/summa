// @ts-check
/* Escolha curta das Configurações (#625): um grupo `radiogroup` de botões
   sobre a faixa de esforço (`effort-strip.mjs`), o padrão que o chat e o
   tutor do livro já usam — foco itinerante, setas que escolhem com volta e
   Home/End. Antes estas escolhas eram `<select>` nativo (tema, idiomas,
   leitura, tamanho da interface), família que o resto do app aposentou
   (#548); lista longa continua `<select>`, liga/desliga continua interruptor.
   O visual vem das classes existentes: `.effort-strip` (comportamento e
   foco) e `.setup-segmented` (a pílula da primeira abertura).

   Registro por caixa: `paintChoiceStrip` repinta quem pintou por fora
   (tema pela busca de comandos, leitura pelo estado), e a troca de idioma
   repinta os textos guardando o valor. Caixa não registrada (teste de
   unidade com DOM falso) é ignorada: pintar não é obrigação de quem aplica. */

import {createEffortStrip} from '../effort-strip.mjs';

/** @typedef {{values: string[], value: string, labelOf: (value: string) => string, pick: (value: string) => void}} ChoiceSpec */
/** @typedef {{strip: ReturnType<typeof createEffortStrip>, spec: ChoiceSpec}} ChoiceEntry */

/** @type {Map<Element, ChoiceEntry>} */
const entries = new Map();

/**
 * Liga uma caixa `radiogroup` das Configurações às suas opções. Idempotente
 * por caixa: remontar (idioma, reabrir) repinta sem duplicar listener.
 * `initChoiceStrip(box, {values:['auto','light'], value:'auto', labelOf:v=>v, pick:v=>apply(v)})`
 * @param {HTMLElement | null} box a caixa com `role="radiogroup"`
 * @param {ChoiceSpec} spec
 * @example initChoiceStrip(document.querySelector('#theme-mode'), {values: THEMES, value: S.currentTheme, labelOf: (v) => t(THEME_LABEL_KEYS[v] ?? v), pick: (v) => applyTheme(v)})
 */
export function initChoiceStrip(box, spec) {
  if (!box) return;
  const known = entries.get(box);
  if (known) {
    known.spec = spec;
    paintEntry(known);
    return;
  }
  /** @type {ChoiceEntry} */
  const entry = {strip: createEffortStrip(box, {pick: (value) => { entry.spec.value = value; entry.spec.pick(value); }}), spec};
  entries.set(box, entry);
  entry.strip.setDisabled(false);
  paintEntry(entry);
}

/**
 * Marca `value` como a escolha corrente da caixa (sem chamar o `pick`).
 * Caixa fora do registro não faz nada.
 * @param {Element | null} box
 * @param {string} value
 * @example paintChoiceStrip(document.querySelector('#theme-mode'), 'dark')
 */
export function paintChoiceStrip(box, value) {
  const entry = box ? entries.get(box) : undefined;
  if (!entry) return;
  entry.spec.value = value;
  paintEntry(entry);
}

/** Repinta todas as caixas no idioma novo, guardando cada valor corrente. */
export function repaintChoiceStrips() {
  for (const entry of entries.values()) paintEntry(entry);
}

/** @param {ChoiceEntry} entry */
function paintEntry({strip, spec}) {
  strip.render({levels: spec.values, value: spec.value, label: spec.labelOf});
}
