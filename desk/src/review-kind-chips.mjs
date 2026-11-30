// @ts-check
import kindCore from './generated/errorkind.core.js';
import {t,text} from './ui-text.mjs';

/**
 * Seleciona o chip da tag ou, quando desconhecida, o chip Sem tipo.
 * @param {Element} row
 * @param {string} [tag]
 * @example selectErrorKind(row, 'method')
 */
export function selectErrorKind(row, tag = '') {
 const selected=kindCore.kindTag(kindCore.kindFromTag(tag));
 for(const chip of row.querySelectorAll('button[data-kind]')){
  chip.setAttribute('aria-pressed',String(chip.getAttribute('data-kind')===selected));
 }
}

/**
 * Monta a mesma fileira no diálogo e na correção do histórico.
 * @param {string} tag
 * @param {(tag: string) => unknown} choose
 * @example renderErrorKindChips('method', tag => saveKind(tag))
 */
export function renderErrorKindChips(tag, choose) {
 const row=document.createElement('div');
 row.className='review-kind-chips';
 row.setAttribute('role','group');
 row.setAttribute('aria-label',t('review.kind.title'));
 for(let kinds=kindCore.kindsOrder();kinds.$==='Con';kinds=kinds.tail){
  const kind=kinds.head,button=document.createElement('button');
  button.type='button';
  button.className='review-kind-chip';
  button.dataset.kind=kindCore.kindTag(kind);
  button.textContent=text(kindCore.kindLabel(kind));
  button.addEventListener('click',()=>choose(button.dataset.kind||''));
  row.append(button);
 }
 selectErrorKind(row,tag);
 return row;
}
