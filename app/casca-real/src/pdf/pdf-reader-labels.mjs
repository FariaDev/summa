// @ts-check
import {dropOpeningText,dropHintText,documentAria,findAria,moreAria,rotateAria,navBackAria,navAria,marksAria,controlsAria,printedToggleAria,printedInputAria,printedOffsetInputAria} from './pdf-page-view.mjs';
import {text} from '../ui-text.mjs';
import {toNat} from '../bend-nat.mjs';

/** Repinta a dica sem mudar o estado do arrasto (#41).
 * @param {HTMLElement | null} hint
 * @param {string} label
 * @param {boolean} [opening]
 * @example paintPdfDropHint(hint, 'Enunciado', false) */
export function paintPdfDropHint(hint,label,opening=false){
 if(hint)hint.textContent=text(opening?dropOpeningText():dropHintText(label));
}

/** Atualiza os rótulos sem remontar o leitor (#41).
 * @param {import('./pdf.mjs').PdfPanel} panel
 * @example relabelPdfReader(panel) */
export function relabelPdfReader(panel){
 const {el,label,rotation}=panel;
 el.setAttribute('aria-label',label);
 for(const [selector,name] of [
  ['.pdf-select',documentAria(label)],['.back',navBackAria(label)],
  ['.find-toggle, .pdf-find input',findAria(label)],['.more, .pdf-more-pop',moreAria(label)],
  ['.rotate',rotateAria(label,toNat(rotation??0))],['.pdf-nav-pop',navAria(label)],['.marks, .pdf-marks-pop',marksAria(label)],['.pdf-title',controlsAria(label)],
  ['.pdf-printed',printedToggleAria(label)],['.printed-input',printedInputAria(label)],
  ['.printed-offset',printedOffsetInputAria(label)]
 ])for(const control of el.querySelectorAll(selector))control.setAttribute('aria-label',text(name));
 paintPdfDropHint(panel.dropHint,label,panel._dropping);
 panel.paintPrinted();
 if(panel.doc)panel.updatePageUI();
}
