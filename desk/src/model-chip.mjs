// @ts-check
import {icon} from '../icons.mjs';
import core from './generated/tutorheader.core.js';
import {build} from './view-host.mjs';
import {choiceIcon} from './provider-icons.mjs';

/* O chip de modelo e esforço do composer (#14) fora do chat (#548): o tutor do
   livro usa a mesma marca visual e o mesmo texto do indicador. O texto, o nome
   acessível e a dica saem do núcleo (`core/tutorheader.bend#indicator`), para
   as duas superfícies nunca divergirem; o host só dá os fatos (modelo curto,
   nível, provedor) e a identidade dos ids. */

/**
 * Cria o botão do chip (sem conexão: o ponto é do composer), com o logo, o
 * texto em duas partes e a seta. `id` e `controls` são do host.
 * `const chip = createModelChip({id: 'livros-model-indicator', controls: 'livros-model-pop'})`
 * @param {{id: string, controls: string, className?: string}} options
 * @returns {HTMLButtonElement}
 */
export function createModelChip({id, controls, className = ''}) {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = id;
  button.className = ['model-indicator', className].filter(Boolean).join(' ');
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', controls);
  button.dataset.state = 'on';
  const logo = document.createElement('span');
  logo.className = 'mi-logo';
  logo.setAttribute('aria-hidden', 'true');
  const text = document.createElement('span');
  text.className = 'mi-text';
  const model = document.createElement('span');
  model.className = 'mi-model';
  text.append(model);
  const caret = document.createElement('span');
  caret.className = 'mi-caret';
  caret.setAttribute('aria-hidden', 'true');
  caret.innerHTML = icon('chevronDown');
  button.append(logo, text, caret);
  return button;
}

/**
 * Pinta o texto, o nome acessível e o logo do chip. `level` é o id do motor
 * (`default`, `high`…), o mesmo do indicador do composer; `model` já é o nome
 * curto traduzido.
 * `paintModelChip(chip, {model: 'GPT 5.5', level: 'high', provider: 'opencode', id: 'gpt-5.5'})`
 * @param {HTMLButtonElement} button
 * @param {{model: string, level: string, provider?: string, id?: string}} choice
 */
export function paintModelChip(button, {model, level, provider = '', id = ''}) {
  const fresh = build(core.indicator(true, '', model, level));
  const hint = fresh.getAttribute('aria-label') || '';
  button.setAttribute('aria-label', hint);
  button.dataset.tip = hint;
  const text = button.querySelector('.mi-text');
  const freshText = fresh.querySelector('.mi-text');
  if (text && freshText) text.replaceChildren(...freshText.childNodes);
  const logo = button.querySelector('.mi-logo');
  if (logo) {
    const html = provider ? choiceIcon(provider, id) : '';
    if (logo.innerHTML !== html) logo.innerHTML = html;
    button.toggleAttribute('data-logo', !!html);
  }
}
