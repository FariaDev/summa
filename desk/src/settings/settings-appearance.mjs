// @ts-check
import {$, S, save, applyTheme, applyAccent} from '../state.mjs';
import {wireAccentPicker} from '../accent-picker.mjs';
import {t} from '../ui-text.mjs';
import {applyDisplayState, READING_SIZES, READING_WIDTHS, CODE_SIZES, PDF_DARK_STYLES} from './display-preferences.mjs';
import {initAccessibilitySettings} from './accessibility-settings.mjs';
import {initChoiceStrip} from './choice-strip.mjs';

/* Aparência das Configurações (#9): cor de acento e tema. As escolhas valem
   na hora e ficam no `desk.json`, sem esperar o Salvar; Cancelar/Esc não as
   desfazem, porque são estado de interface. O tamanho e a largura da leitura e
   o tom da página escura do PDF (#106/#107) seguem a mesma regra. Este módulo
   existe para o `main.mjs` continuar no teto de linhas.

   Tema e leitura são faixas `radiogroup` sobre o `effort-strip` (#625), o
   mesmo padrão do seletor de esforço do chat; quem pinta por fora (busca de
   comandos, estado) é o `paintChoiceStrip` de cada aplicador. */

const THEMES = /** @type {const} */ (['auto', 'light', 'dark']);

/** Liga tema, leitura, página do PDF e acessibilidade. Idempotente: o main chama uma vez. */
export function initAppearanceSettings() {
  wireAccentPicker($('#accent-mode'), {current: () => S.currentAccent, choose: (id) => { applyAccent(id); save(true); }});
  /* Tema: vale na hora e fica lembrado, como o acento — Cancelar/Esc não o
     desfazem (é estado de interface, fora do `config.json`). */
  initChoiceStrip($('#theme-mode'), {
    values: [...THEMES],
    value: S.currentTheme || 'auto',
    labelOf: (theme) => t(`settings.theme.${theme}`),
    pick: (theme) => { applyTheme(theme); save(true); },
  });
  /* Leitura e página escura (#106/#107/#206): cada faixa aplica e grava na
     hora, como o tema; o aplicador repinta as quatro a partir do estado. */
  for (const [selector, key, values, labelKey] of /** @type {const} */ ([
    ['#reading-size', 'readingSize', READING_SIZES, 'settings.readingSize'],
    ['#reading-width', 'readingWidth', READING_WIDTHS, 'settings.readingWidth'],
    ['#code-size', 'codeSize', CODE_SIZES, 'settings.codeSize'],
    ['#pdf-dark', 'pdfDark', PDF_DARK_STYLES, 'settings.pdfDark'],
  ])) {
    initChoiceStrip($(selector), {
      values: [...values],
      value: String(S[key] ?? ''),
      labelOf: (choice) => t(`${labelKey}.${choice}`),
      pick: (choice) => { applyDisplayState(S, {[key]: choice}); save(true); },
    });
  }
  initAccessibilitySettings();
}
