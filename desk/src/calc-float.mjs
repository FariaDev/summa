// @ts-check
import {icon} from '../icons.mjs';
import {t,LANGUAGE_EVENT} from './ui-text.mjs';

/* Tutor recolhido (pedido do Lucas, 2026-12-04): a coluna inteira sai, os
   leitores ganham a largura e a calculadora vira um botão no canto, ao lado
   do "‹ tutor". O botão abre a mesma calculadora num painel flutuante acima
   dele (o CSS mora em readers.css); reabrir o tutor devolve a calculadora ao
   pé da coluna. */

/** @returns {void} */
function paint(button) {
  const label = t(document.body.classList.contains('calc-float') ? 'calc.floatHide' : 'calc.floatShow');
  button.setAttribute('aria-label', label);
  button.title = label;
  button.setAttribute('aria-expanded', String(document.body.classList.contains('calc-float')));
}

/** O botão fica à esquerda do "‹ tutor", com o mesmo respiro do canto. */
function place(button) {
  const restore = document.getElementById('chat-restore');
  if (!restore || restore.hidden) return;
  const gap = 6;
  button.style.right = `${Math.round(innerWidth - restore.getBoundingClientRect().left + gap)}px`;
}

/**
 * Cria o botão da calculadora flutuante. Idempotente.
 * @returns {void}
 * @example initCalcFloat();
 */
export function initCalcFloat() {
  if (document.getElementById('calc-float')) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'calc-float';
  button.setAttribute('aria-controls', 'calculator');
  button.innerHTML = icon('calculator');
  document.getElementById('chat-restore')?.before(button);
  const toggle = (open) => {
    document.body.classList.toggle('calc-float', open);
    paint(button);
    if (open) document.getElementById('expression')?.focus();
  };
  button.addEventListener('click', () => toggle(!document.body.classList.contains('calc-float')));
  /* Esc no painel fecha e devolve o foco ao botão. */
  document.getElementById('calculator')?.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !document.body.classList.contains('chat-collapsed') || !document.body.classList.contains('calc-float')) return;
    event.preventDefault();
    event.stopPropagation();
    toggle(false);
    button.focus();
  });
  /* O tutor voltou: o painel some com a classe (a calculadora volta à coluna). */
  new MutationObserver(() => {
    if (!document.body.classList.contains('chat-collapsed') && document.body.classList.contains('calc-float')) toggle(false);
    requestAnimationFrame(() => place(button));
  }).observe(document.body, {attributes: true, attributeFilter: ['class']});
  window.addEventListener('resize', () => place(button));
  window.addEventListener(LANGUAGE_EVENT, () => {paint(button); requestAnimationFrame(() => place(button));});
  paint(button);
}
