// @ts-check
import {icon} from '../icons.mjs';
import core from './generated/tutorheader.core.js';
import {build} from './view-host.mjs';
import {choiceIcon, loadProviderIcons, providerIconsReady} from './provider-icons-loader.mjs';
import {paintOfflineIndicator} from './offline-state.mjs';

/* O chip de modelo e esforço do composer (#14) e do tutor do livro (#548): um
   ponto só de pintura. O texto, o nome acessível e a dica saem do núcleo
   (`core/tutorheader.bend#indicator`), e a aplicação no botão — texto em duas
   partes, logo, `data-state` e o aviso sem rede — é a mesma nas duas telas. O
   host só dá os fatos (modelo curto, nível, provedor, estado do ponto); a
   identidade (`id`, `aria-controls`) fica com ele. */

/**
 * Cria o botão do chip, com o logo, o texto em duas partes e a seta. `id` e
 * `controls` são do host. O composer já nasce com o botão no `index.html`; o
 * Livros usa esta fábrica.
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
  /* O ponto de estado do composer (`#status-dot` no `index.html`): o chip de
     uma superfície nova nasce com ele, e o logo do modelo o substitui quando
     há provedor (`[data-logo]` no CSS), como no chat (#616). */
  const dot = document.createElement('span');
  dot.className = 'mi-dot';
  dot.setAttribute('aria-hidden', 'true');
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
  button.append(dot, logo, text, caret);
  return button;
}

/* O logo do modelo fica no lugar do ponto verde enquanto o tutor está
   ligado; sem logo, o ponto volta. */
/** @param {HTMLButtonElement} button @returns {Element} */
function logoOf(button) {
  let logo = button.querySelector('.mi-logo');
  if (logo) return logo;
  logo = document.createElement('span');
  logo.className = 'mi-logo';
  logo.setAttribute('aria-hidden', 'true');
  const dot = button.querySelector('#status-dot');
  const text = button.querySelector('.mi-text');
  if (dot) dot.after(logo);
  else if (text) text.before(logo);
  else button.prepend(logo);
  return logo;
}

/**
 * Pinta o chip a partir do mesmo núcleo do indicador do composer. O host passa
 * o estado do ponto, o modelo curto já traduzido e o nível; os atributos de
 * identidade (`id`, `aria-controls`) não são tocados. Sem rede, o texto e a
 * dica viram "Sem internet", como no composer (#142).
 * `paintModelIndicator(chip, {online: true, status: '', model: 'GPT 5.5', level: 'high', provider: 'opencode', id: 'gpt-5.5'})`
 * @param {HTMLButtonElement} button
 * @param {{online: boolean, status?: string, model: string, level: string, provider?: string, id?: string}} choice
 */
export function paintModelIndicator(button, {online, status = '', model, level, provider = '', id = ''}) {
  const built = build(core.indicator(online, status, model, level));
  const offline = paintOfflineIndicator(built);
  for (const name of ['aria-label', 'data-tip', 'data-state']) {
    const value = built.getAttribute(name);
    if (value === null) button.removeAttribute(name);
    else button.setAttribute(name, value);
  }
  button.toggleAttribute('data-offline', offline);
  const text = button.querySelector('.mi-text');
  const fresh = built.querySelector('.mi-text');
  /* O texto é modelo + esforço em partes (#27): troca os filhos, não só o texto. */
  if (text && fresh && text.innerHTML !== fresh.innerHTML) text.replaceChildren(...fresh.childNodes);
  const logo = logoOf(button);
  const html = online && !offline && provider ? choiceIcon(provider, id) : '';
  if (logo.innerHTML !== html) logo.innerHTML = html;
  button.toggleAttribute('data-logo', !!html);
  rememberChipChoice(button, {online, status, model, level, provider, id});
}

/* Os logos moram fora da partida (#640): o chip pinta o monograma na hora e,
   quando o catálogo chega, repinta cada chip lembrado com o logo cheio. */
const chipChoices = /** @type {Map<HTMLButtonElement, {online: boolean, status?: string, model: string, level: string, provider?: string, id?: string}>} */ (new Map());
/** @type {Promise<unknown> | null} */
let iconsKick = null;

/** @param {HTMLButtonElement} button @param {{online: boolean, status?: string, model: string, level: string, provider?: string, id?: string}} choice */
function rememberChipChoice(button, choice) {
  chipChoices.set(button, choice);
  if (!choice.provider || providerIconsReady() || iconsKick) return;
  iconsKick = loadProviderIcons().then(() => {
    for (const [chip, saved] of chipChoices) paintModelIndicator(chip, saved);
  }).catch(() => { iconsKick = null; });
}
