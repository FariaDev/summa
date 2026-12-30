// @ts-check
import {$, S, save, applyTheme, applyAccent} from '../state.mjs';
import {wireAccentPicker} from '../accent-picker.mjs';
import {t} from '../ui-text.mjs';
import {applyDisplayState, READING_SIZES, READING_WIDTHS, CODE_SIZES, PDF_DARK_STYLES} from './display-preferences.mjs';
import {initAccessibilitySettings} from './accessibility-settings.mjs';
import {initChoiceStrip} from './choice-strip.mjs';
import {initEffects} from './effects.mjs';
import {applyAccessibility} from './accessibility-preferences.mjs';

/* Aparência das Configurações (#9): cor de acento e tema. As escolhas valem
   na hora e ficam no `desk.json`, sem esperar o Salvar; Cancelar/Esc não as
   desfazem, porque são estado de interface. O tamanho e a largura da leitura e
   o tom da página escura do PDF (#106/#107) seguem a mesma regra. Este módulo
   existe para o `main.mjs` continuar no teto de linhas.

   Tema e leitura são faixas `radiogroup` sobre o `effort-strip` (#625), o
   mesmo padrão do seletor de esforço do chat; quem pinta por fora (busca de
   comandos, estado) é o `paintChoiceStrip` de cada aplicador. */

const THEMES = /** @type {const} */ (['auto', 'light', 'dark']);

/* Chave literal por valor (#625): a varredura de locales só enxerga chave
   escrita por extenso no código; montar `settings.<grupo>.<valor>` em
   template a partir de variável escondia as chaves e o CI reprovava. */
const STRIP_LABEL_KEYS = {
  readingSize: {small: 'settings.readingSize.small', normal: 'settings.readingSize.normal', large: 'settings.readingSize.large', larger: 'settings.readingSize.larger'},
  readingWidth: {narrow: 'settings.readingWidth.narrow', normal: 'settings.readingWidth.normal', wide: 'settings.readingWidth.wide'},
  codeSize: {small: 'settings.codeSize.small', normal: 'settings.codeSize.normal', large: 'settings.codeSize.large'},
  pdfDark: {invert: 'settings.pdfDark.invert', soft: 'settings.pdfDark.soft'},
};

/** @type {Record<string, string>} */
const THEME_LABEL_KEYS = {auto: 'settings.theme.auto', light: 'settings.theme.light', dark: 'settings.theme.dark'};

/** Liga tema, leitura, página do PDF e acessibilidade. Idempotente: o main chama uma vez. */
export function initAppearanceSettings() {
  wireAccentPicker($('#accent-mode'), {current: () => S.currentAccent, choose: (id) => { applyAccent(id); save(true); }});
  /* Tema: vale na hora e fica lembrado, como o acento — Cancelar/Esc não o
     desfazem (é estado de interface, fora do `config.json`). */
  initChoiceStrip($('#theme-mode'), {
    values: [...THEMES],
    value: S.currentTheme || 'auto',
    labelOf: (theme) => t(THEME_LABEL_KEYS[theme] ?? theme),
    pick: (theme) => { applyTheme(theme); save(true); },
  });
  /* Leitura e página escura (#106/#107/#206): cada faixa aplica e grava na
     hora, como o tema; o aplicador repinta as quatro a partir do estado. */
  for (const [selector, key, values] of /** @type {const} */ ([
    ['#reading-size', 'readingSize', READING_SIZES],
    ['#reading-width', 'readingWidth', READING_WIDTHS],
    ['#code-size', 'codeSize', CODE_SIZES],
    ['#pdf-dark', 'pdfDark', PDF_DARK_STYLES],
  ])) {
    initChoiceStrip($(selector), {
      values: [...values],
      value: String(S[key] ?? ''),
      labelOf: (choice) => t(STRIP_LABEL_KEYS[key][choice] ?? choice),
      pick: (choice) => { applyDisplayState(S, {[key]: choice}); save(true); },
    });
  }
  initEffects(() => applyAccessibility(S.a11y));
  initAccessibilitySettings();
}
