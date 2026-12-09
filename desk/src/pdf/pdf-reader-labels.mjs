// @ts-check
import {dropOpeningText,dropHintText,restoreAria,documentAria,findAria,moreAria,rotateAria,navBackAria,navAria,printedToggleAria,printedInputAria,printedOffsetInputAria} from './pdf-page-view.mjs';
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
 panel.q('.pdf-title > strong').textContent=label;
 panel.q('.pdf-restore-label').textContent=label;
 panel.q('.pdf-restore').title=text(restoreAria(label));
 for(const [selector,name] of [
  ['.pdf-select',documentAria(label)],['.back',navBackAria(label)],
  ['.find-toggle, .pdf-find input',findAria(label)],['.more, .pdf-more-pop',moreAria(label)],
  ['.rotate',rotateAria(label,toNat(rotation??0))],['.pdf-restore',restoreAria(label)],['.nav',navAria(label)],
  ['.pdf-printed',printedToggleAria(label)],['.printed-input',printedInputAria(label)],
  ['.printed-offset',printedOffsetInputAria(label)]
 ])for(const control of el.querySelectorAll(selector))control.setAttribute('aria-label',text(name));
 panel.titleSelect();
 paintPdfDropHint(panel.dropHint,label,panel._dropping);
 panel.paintPrinted();
 panel.paintInvertState();
}
