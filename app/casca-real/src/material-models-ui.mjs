// @ts-check
import {
  modelList, modelId, optionSpecs, normalizeOptions, columnChoices, columnsLabel, spaceLabel, SPACE_CHOICES, MAX_OPTION_TEXT,
} from './materials/model.mjs';
import {text as translated} from './ui-text.mjs';

/* Seletor de modelo e opções do diálogo "Montar PDF" (ticket #39). Só desenha
   e devolve fatos: que modelos existem, que opções cada um tem, quais valores
   de colunas vale e os rótulos já vêm do núcleo (`materials/model.mjs`). Trocar
   de cartão ou de opção chama `onChange` — o diálogo repinta a prévia sem
   perguntar nada ao tutor. */

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/* Miniaturas da folha de cada modelo (pedido do Lucas, 2026-12-04: as antigas,
   de retângulos cheios, poluíam a faixa). Agora são poucos traços finos e
   arredondados numa folha clara, só o bastante para diferenciar a estrutura:
   numeração, parágrafo, quadro, cabeçalho de prova, duas colunas, texto livre. */
const LINE = (x1, y, x2) => `<path d="M${x1} ${y}H${x2}"/>`;
const THUMBS = {
  lista: [LINE(7, 10, 8), LINE(11, 10, 23), LINE(7, 17, 8), LINE(11, 17, 21), LINE(7, 24, 8), LINE(11, 24, 22), LINE(7, 31, 8), LINE(11, 31, 19)].join(''),
  apostila: [LINE(7, 10, 17), LINE(7, 16, 23), LINE(7, 20, 23), LINE(7, 24, 19), LINE(11, 29, 19), LINE(7, 34, 23)].join(''),
  resumo: `${LINE(7, 10, 18)}<rect x="7" y="15" width="16" height="9" rx="1.5"/>${LINE(7, 29, 23)}${LINE(7, 33, 17)}`,
  simulado: `<rect x="7" y="7" width="16" height="6" rx="1.5"/>${LINE(7, 18, 18)}${LINE(7, 25, 14)}${LINE(7, 32, 16)}`,
  formulario: [LINE(7, 10, 23), LINE(7, 16, 13), LINE(17, 16, 23), LINE(7, 21, 13), LINE(17, 21, 23), LINE(7, 26, 13), LINE(17, 26, 23), LINE(7, 31, 13), LINE(17, 31, 23)].join(''),
  livre: [LINE(7, 10, 23), LINE(7, 15, 23), LINE(7, 20, 21), LINE(7, 25, 23), LINE(7, 30, 16)].join(''),
};

function thumbnail(id) {
  const holder = el('span', 'pdf-model-thumb');
  holder.setAttribute('aria-hidden', 'true');
  holder.innerHTML = `<svg viewBox="0 0 30 42" focusable="false"><rect class="pdf-model-sheet" x="1" y="1" width="28" height="40" rx="3" /><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${THUMBS[id] || THUMBS.livre}</g></svg>`;
  return holder;
}

export function createModelPanel({strip, optionsBox, onChange}) {
  let model = 'livre';
  const kept = new Map();
  let autoCount = 0;
  const cards = new Map();

  const autoLabel = () => (autoCount > 0 ? columnsLabel('auto', autoCount) : 'Auto');

  const currentOptions = () => normalizeOptions(model, kept.get(model));

  const emit = (kind) => onChange?.({kind, model, options: currentOptions()});

  function paintCards() {
    for (const [id, card] of cards) {
      const on = id === model;
      card.setAttribute('aria-checked', String(on));
      card.tabIndex = on ? 0 : -1;
    }
  }

  function select(id, {silent = false, focus = false} = {}) {
    const next = modelId(id);
    if (next === model && !silent) return;
    model = next;
    paintCards();
    paintOptions();
    if (focus) cards.get(model)?.focus();
    if (!silent) emit('model');
  }

  function buildStrip() {
    strip.replaceChildren();
    strip.setAttribute('role', 'radiogroup');
    for (const entry of modelList()) {
      const card = el('button', 'pdf-model-card');
      card.type = 'button';
      card.dataset.model = entry.id;
      card.setAttribute('role', 'radio');
      card.setAttribute('aria-checked', 'false');
      card.title = `${translated(entry.label)} — ${translated(entry.blurb)}`;
      const text = el('span', 'pdf-model-text');
      text.append(el('span', 'pdf-model-name', translated(entry.label)), el('span', 'pdf-model-blurb', translated(entry.blurb)));
      card.append(thumbnail(entry.id), text);
      card.addEventListener('click', () => select(entry.id));
      cards.set(entry.id, card);
      strip.append(card);
    }
    strip.addEventListener('keydown', (event) => {
      const keys = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1};
      if (!(event.key in keys)) return;
      event.preventDefault();
      const ids = [...cards.keys()];
      const at = ids.indexOf(model);
      select(ids[(at + keys[event.key] + ids.length) % ids.length], {focus: true});
    });
  }

  function setOption(key, value) {
    kept.set(model, {...currentOptions(), [key]: value});
    paintOptions();
    emit('option');
  }

  function segmented(label, values, current, labelOf, key) {
    const row = el('div', 'pdf-opt');
    const caption = el('span', 'pdf-opt-label', label);
    const group = el('div', 'pdf-seg');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    for (const value of values) {
      const button = el('button', '', labelOf(value));
      button.type = 'button';
      button.dataset.value = value;
      button.setAttribute('aria-pressed', String(value === current));
      button.addEventListener('click', () => setOption(key, value));
      group.append(button);
    }
    row.append(caption, group);
    return row;
  }

  function paintOptions() {
    const {specs} = optionSpecs(model);
    const options = currentOptions();
    optionsBox.replaceChildren();
    optionsBox.dataset.model = model;
    /* O Livre não tem opções: a área inteira some, sem frase explicando o
       vazio (#559). O campo é o `fieldset` do diálogo, com o título junto. */
    const field = optionsBox.closest('fieldset');
    if (field) field.hidden = !specs.length;
    if (!specs.length) return;
    for (const spec of specs) {
      if (spec.kind === 'columns') {
        optionsBox.append(segmented(translated(spec.label), columnChoices(model), options[spec.key], (value) => (
          value === 'auto' ? autoLabel() : value
        ), spec.key));
      } else if (spec.kind === 'space') {
        optionsBox.append(segmented(translated(spec.label), SPACE_CHOICES, options[spec.key], (value) => translated(spaceLabel(value)), spec.key));
      } else if (spec.kind === 'flag') {
        const label = el('label', 'pdf-opt pdf-opt-flag');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = options[spec.key] === true;
        input.dataset.key = spec.key;
        input.addEventListener('change', () => setOption(spec.key, input.checked));
        label.append(input, el('span', '', translated(spec.label)));
        optionsBox.append(label);
      } else {
        const label = el('label', 'pdf-opt pdf-opt-text');
        const input = document.createElement('input');
        input.type = 'text';
        input.maxLength = MAX_OPTION_TEXT;
        input.value = options[spec.key] || '';
        input.dataset.key = spec.key;
        input.addEventListener('input', () => {
          kept.set(model, {...currentOptions(), [spec.key]: input.value});
          emit('option');
        });
        label.append(el('span', 'pdf-opt-label', translated(spec.label)), input);
        optionsBox.append(label);
      }
    }
  }

  buildStrip();
  paintCards();
  paintOptions();

  return {
    /* Chamado ao abrir o diálogo: define o modelo e as opções sem avisar. */
    set(id, options) {
      kept.clear();
      const next = modelId(id);
      kept.set(next, normalizeOptions(next, options));
      autoCount = 0;
      select(next, {silent: true});
    },
    get() {
      return {model, options: currentOptions()};
    },
    /* Colunas que o "Auto" achou na última medição (o rótulo vira "Auto · 3"). */
    setAuto(count) {
      const next = Math.max(0, Math.trunc(Number(count) || 0));
      if (next === autoCount) return;
      autoCount = next;
      const button = optionsBox.querySelector('.pdf-seg button[data-value="auto"]');
      if (button) button.textContent = autoLabel();
    },
  };
}
