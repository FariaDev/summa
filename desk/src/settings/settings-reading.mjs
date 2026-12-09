// @ts-check
/* Controles de leitura das Configurações (#106/#107/#206): tamanho e largura do
   texto do chat, tamanho de código e fórmulas e o tom da página escura do PDF.
   O markup mora aqui, e não no `index.html` legado (que só pode encolher), e
   entra antes do primeiro `setUiLanguage` para nascer traduzido. Quem aplica é
   `settings-appearance.mjs`. As escolhas curtas são faixas `radiogroup` sobre
   o `effort-strip` (#625), como tema e idiomas na seção Interface. */

import {mountAccessibilitySettings} from './accessibility-settings.mjs';

/** @param {string} id @param {string} labelId @param {string} key @param {string} text @param {string} [describedBy] */
function row(id, labelId, key, text, describedBy = '') {
  const described = describedBy ? ` aria-describedby="${describedBy}"` : '';
  return `<div class="set-row"><span class="set-text"><span id="${labelId}" data-i18n="${key}">${text}</span></span><div id="${id}" class="effort-strip setup-segmented" role="radiogroup" aria-labelledby="${labelId}"${described}></div></div>`;
}

const READING_CONTROLS = `
<div class="set-group" id="reading-group">
<div class="set-group-label" data-i18n="settings.group.reading">Leitura</div>
${row('reading-size', 'reading-size-label', 'settings.readingSize', 'Tamanho do texto do tutor')}
${row('reading-width', 'reading-width-label', 'settings.readingWidth', 'Largura da coluna de leitura')}
${row('code-size', 'code-size-label', 'settings.codeSize', 'Tamanho do código e das fórmulas')}
<div class="set-row"><span class="set-text"><span id="pdf-dark-label" data-i18n="settings.pdfDark">Página escura do PDF</span><p class="fine set-desc" id="pdf-dark-note" data-i18n="settings.pdfDark.note">Só a exibição muda; o PDF nunca é alterado.</p></span><div id="pdf-dark" class="effort-strip setup-segmented" role="radiogroup" aria-labelledby="pdf-dark-label" aria-describedby="pdf-dark-note"></div></div>
</div>`;

/**
 * Insere os quatro controles de leitura num grupo "Leitura" logo depois do
 * grupo Interface, uma vez só. Eles moravam dentro da Interface, e a seção
 * Aparência e avisos virava uma lista longa sem divisão (revisão do Lucas,
 * 2026-12-04: "muita coisa no mesmo lugar").
 * @param {Document} [doc]
 * @returns {boolean} true quando o markup entrou agora
 * @example mountReadingSettings()
 */
export function mountReadingSettings(doc = document) {
  const section = doc.querySelector('#settings-sec-avisos');
  const group = section?.querySelector('#density-mode')?.closest('.set-group');
  if (!section || !group || section.querySelector('#reading-size')) return false;
  group.insertAdjacentHTML('afterend', READING_CONTROLS);
  mountAccessibilitySettings(doc);
  return true;
}
