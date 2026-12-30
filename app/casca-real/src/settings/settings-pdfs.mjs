// @ts-check
/* PDFs das Configurações: que arquivo a matéria abre na primeira aba e ao lado
   (`desk.panels`). Um campo por termo: "Lista, parte 1" continua um termo só.
   Campo vazio herda o padrão, e a nota diz qual é. */
import {icon} from '../../icons.mjs';
import {$, S} from '../state.mjs';
import {t} from '../ui-text.mjs';
import {defaultPanelLabel, defaultPanelToggle, defaultTerm, savedPanelLabel, savedPanelToggle, savedTerm, translatedTerm, translatedPanelLabel, translatedPanelToggle} from './layout-settings.mjs';
import {saveDesk} from './settings-save.mjs';
import {paintSwitch, rowError, wireSwitch} from './settings-row.mjs';

/** @typedef {{label?: string, prefer?: string[], toggle?: string}} Panel */
const TITLES = ['settings.pdfs.first', 'settings.pdfs.beside'];
/** Leitor com a edição aberta. */
let editing = -1;
/** @type {Panel|null} o segundo leitor, para voltar igual ao religar na mesma sessão */
let parked = null;
/** @type {{open: (options?: {naming?: boolean}) => void, all: () => {name: string}[]}} */
let presets;

/** @returns {Panel[]} */
const panels = () => (S.appConfig.desk?.panels?.length ? S.appConfig.desk.panels : [{}, {}]);

/** @param {string} tag @param {Record<string, string>} attrs @param {(Node|string)[]} [kids] @returns {HTMLElement} */
function el(tag, attrs, kids = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...kids);
  return node;
}

/** Guarda o leitor `index` com o que está nos campos dele. @param {number} index */
async function savePanel(index) {
  const box = $(`#cfg-layout-panel-${index + 1}`);
  const saved = panels()[index] || {};
  const value = (/** @type {string} */ selector) => /** @type {HTMLInputElement} */ (box.querySelector(selector)).value.trim();
  const next = {
    ...saved,
    label: savedPanelLabel(value('.cfg-layout-label'), String(saved.label ?? ''), index),
    prefer: [...box.querySelectorAll('.cfg-layout-prefer-input')].map((input) => /** @type {HTMLInputElement} */ (input).value.trim()).filter(Boolean)
      .map((term) => savedTerm(term, saved.prefer || [], index)),
    ...(index === 1 ? {toggle: savedPanelToggle(value('.cfg-layout-toggle'), String(saved.toggle ?? ''))} : {}),
  };
  rowError(box);
  try {
    await saveDesk({panels: panels().map((panel, at) => (at === index ? next : panel))});
    paintSummaries();
  } catch (error) { rowError(box, error); }
}

/** @param {number} index @param {string} term @param {number} at */
function termRow(index, term, at) {
  const input = /** @type {HTMLInputElement} */ (el('input', {
    type: 'text', class: 'cfg-layout-prefer-input', id: `cfg-layout-prefer-${index + 1}-${at}`, value: translatedTerm(term, index),
    placeholder: t('settings.layout.example', {term: defaultTerm(index)}), 'aria-label': t('settings.layout.termAria', {term: at + 1, reader: index + 1}),
  }));
  const remove = el('button', {type: 'button', class: 'icon-btn cfg-layout-prefer-remove', title: t('settings.layout.removeTitle'), 'aria-label': t('settings.layout.removeAria', {term: at + 1, reader: index + 1})});
  remove.innerHTML = icon('close');
  const row = el('div', {class: 'set-term'}, [input, remove]);
  remove.addEventListener('click', () => {
    row.remove();
    void savePanel(index);
  });
  return row;
}

/** @param {number} index @param {Panel} panel */
function editor(index, panel) {
  const n = index + 1;
  const terms = el('div', {class: 'set-terms', role: 'group', 'aria-label': t('settings.layout.termsTitle')}, (panel.prefer?.length ? panel.prefer : ['']).map((term, at) => termRow(index, term, at)));
  const add = el('button', {type: 'button', class: 'set-link'}, [t('settings.layout.addTerm')]);
  add.addEventListener('click', () => {
    const row = termRow(index, '', terms.childElementCount);
    terms.append(row);
    row.querySelector('input')?.focus();
  });
  const field = (/** @type {string} */ name, /** @type {string} */ id, /** @type {string} */ value, /** @type {string} */ placeholder) => el('label', {class: 'set-label'}, [el('span', {}, [name]), el('input', {type: 'text', id: `cfg-layout-${id}-${n}`, class: `cfg-layout-${id}`, value, placeholder})]);
  const box = el('div', {class: 'set-editor', id: `cfg-layout-panel-${n}`}, [
    el('span', {class: 'set-label-text'}, [t('settings.layout.termsTitle')]), terms, add,
    el('p', {class: 'fine'}, [t('settings.layout.termsHint')]),
    field(t('settings.layout.nameLabel'), 'label', translatedPanelLabel(String(panel.label ?? '')), defaultPanelLabel(index)),
    ...(index === 1 ? [field(t('settings.layout.toggleLabel'), 'toggle', translatedPanelToggle(String(panel.toggle ?? '')), defaultPanelToggle())] : []),
  ]);
  box.addEventListener('change', () => { void savePanel(index); });
  return box;
}

const summary = (/** @type {number} */ index) => t('settings.pdfs.names', {terms: (panels()[index]?.prefer?.length ? panels()[index].prefer || [] : [defaultTerm(index)]).map((term) => translatedTerm(term, index)).join(', ')});

function paintSummaries() {
  for (const index of [0, 1]) {
    const note = document.getElementById(`cfg-layout-names-${index + 1}`);
    if (note) note.textContent = summary(index);
  }
}

/** Refaz as linhas dos leitores. @returns {void} @example paintPdfSettings(); */
export function paintPdfSettings() {
  const list = panels();
  const two = list.length > 1;
  if (two) parked = list[1];
  const kids = [el('h4', {}, [t('settings.pdfs.opening')])];
  for (const index of two ? [0, 1] : [0]) {
    const open = editing === index;
    const button = el('button', {type: 'button', class: 'set-btn', id: `cfg-layout-edit-${index + 1}`, 'aria-expanded': String(open), 'aria-label': `${t(open ? 'settings.pdfs.done' : 'settings.pdfs.edit')}: ${t(TITLES[index])}`}, [t(open ? 'settings.pdfs.done' : 'settings.pdfs.edit')]);
    button.addEventListener('click', () => {
      editing = open ? -1 : index;
      paintPdfSettings();
      document.getElementById(`cfg-layout-edit-${index + 1}`)?.focus();
    });
    kids.push(el('div', {class: 'set-row'}, [
      el('span', {class: 'set-text'}, [el('span', {}, [t(TITLES[index])]), el('small', {class: 'set-desc', id: `cfg-layout-names-${index + 1}`}, [summary(index)])]),
      el('span', {class: 'set-btns'}, [button]),
    ]));
    if (open) kids.push(editor(index, list[index] || {}));
  }
  const both = /** @type {HTMLInputElement} */ (el('input', {type: 'checkbox', class: 'set-switch', id: 'cfg-layout-two'}));
  paintSwitch(both, two);
  wireSwitch(both, async (on) => {
    await saveDesk({panels: on ? [panels()[0], parked || {}] : [panels()[0]]});
    paintPdfSettings();
    document.getElementById('cfg-layout-two')?.focus();
  });
  kids.push(el('label', {class: 'set-row set-check'}, [el('span', {class: 'set-text'}, [t('settings.pdfs.two')]), both]));
  $('#cfg-layout').replaceChildren(...kids);
  paintPresetNames();
}

function paintPresetNames() {
  $('#cfg-presets-names').textContent = presets.all().map((preset) => preset.name).join(', ');
}

/** @param {typeof presets} ui @returns {void} */
export function initPdfSettings(ui) {
  presets = ui;
  window.addEventListener('desk-layout-presets', paintPresetNames);
  $('#layout-presets-open').addEventListener('click', () => presets.open());
  $('#cfg-presets-save').addEventListener('click', () => presets.open({naming: true}));
}
