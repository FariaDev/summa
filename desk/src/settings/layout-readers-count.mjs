// @ts-check
/* Um/Dois leitores (#625, saiu do `layout-settings.mjs`): faixa `radiogroup`
   de botões, a mesma família do esforço e do tema — setas andam e escolhem
   (`effortKeyTarget`), o marcado é dono do Tab. Quem monta o editor guarda
   a alça e só lê/escreve o valor; aplicar a contagem (esconder o 2º painel,
   repintar a prévia) é o `onChoose` de quem chamou. A fiação é local, como
   a do acento, para seguir montável sobre o DOM mínimo dos testes. */

import {t} from '../ui-text.mjs';
import {effortKeyTarget} from '../effort-strip.mjs';
import {make, textNode, legend} from './layout-dom.mjs';

/** @typedef {{fieldset: HTMLElement, buttons: HTMLElement[], value: () => string, setValue: (value: string) => void}} ReadersCount */

/**
 * Monta o fieldset Um/Dois leitores, começando em '1'.
 * `const count = createReadersCount(doc, () => { applyCount(); updatePreview(); })`
 * @param {Document} doc @param {() => void} onChoose
 * @returns {ReadersCount}
 * @example const count = createReadersCount(document, () => {}); count.setValue('2');
 */
export function createReadersCount(doc, onChoose) {
  const buttons = [1, 2].map((n) => make(doc, 'button', {
    type: 'button',
    id: `cfg-layout-count-${n}`,
    role: 'radio',
    'data-level': String(n),
    class: 'effort-option',
    'aria-checked': String(n === 1),
    tabindex: n === 1 ? '0' : '-1',
  }, [textNode(doc, t(n === 1 ? 'settings.layout.single' : 'settings.layout.double'))]));
  let value = '1';
  /** @param {string} next */
  const setValue = (next) => {
    value = next === '2' ? '2' : '1';
    for (const [i, button] of buttons.entries()) {
      const on = String(i + 1) === value;
      button.setAttribute('aria-checked', String(on));
      button.setAttribute('tabindex', on ? '0' : '-1');
    }
  };
  const choose = (/** @type {string} */ next) => {
    setValue(next);
    onChoose();
  };
  for (const [i, button] of buttons.entries()) button.addEventListener('click', () => choose(String(i + 1)));
  const box = make(doc, 'div', {
    id: 'cfg-layout-count',
    class: 'effort-strip setup-segmented',
    role: 'radiogroup',
    'aria-label': t('settings.layout.legend'),
    title: t('settings.layout.countNote'),
  }, buttons);
  box.addEventListener('keydown', (event) => {
    const values = ['1', '2'];
    const target = effortKeyTarget(event.key, values.length, values.indexOf(value));
    if (target < 0) return;
    event.preventDefault?.();
    choose(values[target]);
    /** @type {HTMLElement} */ (buttons[target]).focus?.();
  });
  const fieldset = make(doc, 'fieldset', {class: 'set-sec cfg-layout-readers'}, [
    legend(doc, t('settings.layout.legend')),
    box,
  ]);
  return {fieldset, buttons, value: () => value, setValue};
}
