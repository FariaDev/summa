// @ts-check
import pdfPage from '../generated/pdfpageview.core.js';
import {text} from '../ui-text.mjs';
import {toNat} from '../bend-nat.mjs';

/** Repinta a dica sem mudar o estado do arrasto (#41).
 * @param {HTMLElement | null} hint
 * @param {string} label
 * @param {boolean} [opening]
 * @example paintPdfDropHint(hint, 'Enunciado', false) */
export function paintPdfDropHint(hint,label,opening=false){
 if(hint)hint.textContent=text(opening?pdfPage.dropOpeningText():pdfPage.dropHintText(label));
}

/** Atualiza os rótulos sem remontar o leitor (#41).
 * @param {import('./pdf.mjs').PdfPanel} panel
 * @example relabelPdfReader(panel) */
export function relabelPdfReader(panel){
 const {el,label,rotation}=panel;
 el.setAttribute('aria-label',label);
 panel.q('.pdf-title > strong').textContent=label;
 panel.q('.pdf-restore-label').textContent=label;
 panel.q('.pdf-restore').title=text(pdfPage.restoreAria(label));
 for(const [selector,name] of [
  ['.pdf-select',pdfPage.documentAria(label)],['.back',pdfPage.navBackAria(label)],
  ['.find-toggle, .pdf-find input',pdfPage.findAria(label)],['.more, .pdf-more-pop',pdfPage.moreAria(label)],
  ['.rotate',pdfPage.rotateAria(label,toNat(rotation??0))],['.pdf-restore',pdfPage.restoreAria(label)],['.nav',pdfPage['pdfnav:navAria'](label)],
  ['.pdf-printed',pdfPage.printedToggleAria(label)],['.printed-input',pdfPage.printedInputAria(label)],
  ['.printed-offset',pdfPage.printedOffsetInputAria(label)]
 ])for(const control of el.querySelectorAll(selector))control.setAttribute('aria-label',text(name));
 panel.titleSelect();
 paintPdfDropHint(panel.dropHint,label,panel._dropping);
 panel.paintPrinted();
 panel.paintInvertState();
}
