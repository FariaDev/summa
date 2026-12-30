// @ts-check
import {icon} from '../icons.mjs';
import {t, text, currentLanguage} from './ui-text.mjs';
import {contextSize} from './model-picker.mjs';
import {format as formatCombo} from './keys.mjs';

/* Os nós da lista do seletor de modelo (#59): grupos, subgrupos por fabricante
   e linhas. A linha tem o nome e, embaixo, uma coisa só: de quem é (nos grupos
   mistos, onde o título não diz) e quanto custa; no grátis, a política de dados
   no lugar do preço. Ler imagem é um sinal à direita, e o resto fica na dica. */

/** @typedef {import('./model-picker.mjs').PickerItem} PickerItem */
/** @typedef {import('./model-picker.mjs').PickerGroup} PickerGroup */
/** @typedef {{selectedKey: string, short: boolean, kind: PickerGroup['kind'], engine?: string, defaultKey?: string, idPrefix?: string}} RowContext */

const FAVORITE_COMBO = 'Mod+D';

/** @param {PickerGroup['kind']} kind @param {string} title */
export function groupTitle(kind, title) {
  if (kind === 'favorite') return t('modelPicker.group.favorite');
  if (kind === 'recent') return t('modelPicker.group.recent');
  return title;
}

/** @param {PickerGroup} group @param {number} groupAt @param {(item: PickerItem, context: RowContext) => Node} rowOf @param {string} selectedKey */
export function groupNode(group, groupAt, rowOf, selectedKey, extra = {}) {
  const box = document.createElement('div');
  box.setAttribute('role', 'group');
  box.className = 'model-group';
  box.dataset.kind = group.kind;
  box.dataset.group = String(groupAt);
  const title = document.createElement('div');
  title.className = 'model-group-title';
  title.id = `${extra.idPrefix || ''}model-group-${groupAt}`;
  title.textContent = groupTitle(group.kind, group.title);
  box.setAttribute('aria-labelledby', title.id);
  box.append(title);
  const context = {selectedKey, kind: group.kind, ...extra};
  if (!group.sections) {
    for (const item of group.items) box.append(rowOf(item, {...context, short: false}));
    return box;
  }
  group.sections.forEach((section, at) => {
    box.append(sectionTitle(section, `${title.id}-${at}`));
    for (const item of section.items) box.append(rowOf(item, {...context, short: true}));
  });
  return box;
}

/* Subtítulo do fabricante dentro de um provedor grande. As linhas dele perdem o
   "Fabricante: " do nome; a busca segue achando pelo nome completo. */
/** @param {import('./model-picker.mjs').PickerSection} section @param {string} id */
function sectionTitle(section, id) {
  const title = document.createElement('div');
  title.className = 'model-section-title';
  title.id = id;
  title.setAttribute('role', 'presentation');
  const name = document.createElement('span');
  name.className = 'model-section-name';
  name.textContent = section.vendor || t('modelPicker.section.unnamed');
  title.append(name);
  return title;
}

/** A linha "Automático": o que vale sem escolha; não é escolhível (#57). @param {boolean} selected @param {string} [idPrefix] */
export function defaultRow(selected, idPrefix = '') {
  const row = baseRow(`${idPrefix}model-opt-default`, t('modelPicker.auto'));
  row.setAttribute('aria-disabled', 'true');
  row.setAttribute('aria-selected', String(selected));
  row.classList.add('model-row-default');
  return row;
}

/** O lugar da lista antes de haver catálogo (tutor desligado). @param {string} [idPrefix] */
export function waitingRow(idPrefix = '') {
  const row = baseRow(`${idPrefix}model-opt-waiting`, t('tutor.callOption'));
  row.setAttribute('aria-disabled', 'true');
  row.setAttribute('aria-selected', 'true');
  return row;
}

/** @param {PickerItem} item @param {RowContext} context @param {number} at */
export function itemRow(item, context, at) {
  const notes = item.notes.map(text);
  const row = baseRow(`${context.idPrefix || ''}model-opt-${at}`, context.short ? item.short : item.name);
  row.dataset.row = String(at);
  row.dataset.key = item.key;
  row.setAttribute('aria-selected', String(item.key === context.selectedKey));
  if (context.short && item.vendor) row.setAttribute('aria-label', item.name);
  if (item.free) row.dataset.free = '1';
  if (item.zenPaid) row.dataset.zenPaid = '1';
  const helps = helpTexts(item, notes);
  const meta = metaOf(lineTexts(item, notes, context.kind !== 'provider'));
  /* A dica completa a linha: o nome inteiro, se saiu encurtado, e os outros fatos. */
  const tip = [context.short ? item.name : '', [...helps, ...moreTexts(item.facts)].join(' · ')].filter(Boolean).join('\n');
  if (tip) row.title = tip;
  row.querySelector('.model-row-text')?.append(meta);
  const defaultKey = context.defaultKey || '';
  const isDefault = !!defaultKey && item.key === defaultKey;
  if (isDefault) {
    const badge = document.createElement('span');
    badge.className = 'model-row-default-badge';
    badge.textContent = t('modelPicker.default.badge');
    row.querySelector('.model-row-top')?.append(badge);
  }
  /* Uma ação só na linha, a estrela (rodada 3 de revisão, 2026-12-04): o
     marcador de "padrão" ao lado dela parecia um segundo favorito. Escolher o
     modelo das sessões novas mora no rodapé (`model-picker-view`), para o
     modelo em uso, e o selo "Padrão" continua no nome. */
  const star = starOf(item.favorite, row.id);
  meta.id = `${row.id}-meta`;
  const described = [meta.id];
  if (item.facts.vision) {
    const vision = visionOf(row.id);
    row.append(vision);
    described.push(vision.id);
  }
  row.setAttribute('aria-describedby', [...described, star.id].join(' '));
  row.append(star);
  return row;
}

/** @param {string[]} parts */
function metaOf(parts){
 const meta=document.createElement('span');
 meta.className='model-row-meta';
 const line=document.createElement('span');
 line.className='model-row-note';
 const text=parts.join(' · ');
 line.textContent=text.charAt(0).toLocaleUpperCase(currentLanguage())+text.slice(1);
 /* A nota corta no meio da palavra em coluna estreita: o texto cheio fica no
    title (auditoria de UI/UX, rodada 1, B1). */
 line.title=line.textContent;
 meta.append(line);
 return meta;
}

/* O preço do catálogo é em dólar por milhão de tokens (entrada / saída). O
   símbolo vai só na entrada e o ",00" cai (rodada 3 de revisão): "US$ 1,00/
   US$ 5,00 por mi" era cortado no meio; "US$ 1/5 por mi" cabe. */
const MONEY = new Map();
/** @param {number} value @param {boolean} symbol */
function money(value, symbol) {
  const language = currentLanguage();
  const key = `${language}:${symbol}`;
  if (!MONEY.has(key)) MONEY.set(key, new Intl.NumberFormat(language, symbol ? {style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2} : {minimumFractionDigits: 0, maximumFractionDigits: 2}));
  return MONEY.get(key).format(value);
}

/** A linha embaixo do nome. @param {PickerItem} item @param {string[]} notes @param {boolean} named diz de quem é @returns {string[]} */
function lineTexts(item, notes, named) {
  if (item.free) return [t('modelPicker.meta.free'), ...notes];
  const {price} = item.facts;
  const cost = price ? [`${money(price.input, true)}/${money(price.output, false)}`] : notes;
  return [named ? item.providerName : '', ...cost].filter(Boolean);
}

/** O sinal de que o modelo lê imagem. @param {string} rowId */
function visionOf(rowId) {
  const vision = document.createElement('span');
  const label = t('modelPicker.meta.vision');
  vision.className = 'model-row-vision';
  vision.id = `${rowId}-vision`;
  vision.setAttribute('role', 'img');
  vision.setAttribute('aria-label', label);
  vision.title = label.charAt(0).toLocaleUpperCase(currentLanguage()) + label.slice(1);
  vision.innerHTML = VISION_ICON();
  return vision;
}

/** Tudo o que ajuda a escolher, para a dica. @param {PickerItem} item @param {string[]} notes @returns {string[]} */
function helpTexts(item, notes) {
  const {vision, price} = item.facts;
  return [
    item.free ? t('modelPicker.meta.free') : '',
    vision ? t('modelPicker.meta.vision') : '',
    price ? t('modelPicker.meta.price', {input: money(price.input, true), output: money(price.output, false)}) : '',
    ...notes,
  ].filter(Boolean);
}

/** O resto do catálogo, para a dica. @param {import('./model-picker.mjs').ModelFacts} facts @returns {string[]} */
function moreTexts(facts) {
  const parts = [];
  if (facts.context) {
    const size = contextSize(facts.context);
    parts.push(t(size.unit === 'M' ? 'modelPicker.meta.contextM' : 'modelPicker.meta.contextK', {n: size.value.toLocaleString(currentLanguage())}));
  }
  if (facts.reasoning) parts.push(t('modelPicker.meta.reasoning'));
  return parts;
}

/* O mouse clica; o teclado usa ⌘D/Ctrl+D na linha ativa (o foco fica na
   busca). O estado vai ao leitor de tela pela descrição da linha
   (`aria-describedby`) e `data-favorite` o mostra (#58). */
/** @param {boolean} on @param {string} rowId */
function starOf(on, rowId) {
  const star = document.createElement('span');
  star.className = 'model-row-star';
  star.id = `${rowId}-star`;
  star.dataset.favorite = on ? '1' : '';
  const shortcut = formatCombo(FAVORITE_COMBO);
  star.title = t(on ? 'modelPicker.star.remove' : 'modelPicker.star.add', {shortcut});
  star.setAttribute('aria-label', t(on ? 'modelPicker.star.on' : 'modelPicker.star.off', {shortcut}));
  star.innerHTML = STAR_ICON();
  return star;
}

/* O SVG da estrela e do check se repetem em cada linha: monta uma vez. */
let starSvg = '', checkSvg = '', visionSvg = '';
const STAR_ICON = () => (starSvg ||= icon('star'));
const CHECK_ICON = () => (checkSvg ||= icon('check'));
const VISION_ICON = () => (visionSvg ||= icon('image'));

/** @param {string} id @param {string} name */
function baseRow(id, name) {
  const row = document.createElement('div');
  row.setAttribute('role', 'option');
  row.className = 'model-row';
  row.id = id;
  const label = document.createElement('span');
  label.className = 'model-row-text';
  const top = document.createElement('span');
  top.className = 'model-row-top';
  const title = document.createElement('span');
  title.className = 'model-row-name';
  title.textContent = name;
  /* G8: o nome corta com reticências em coluna estreita — o texto completo fica
    no title, como a nota já fazia. */
  if (name) title.title = name;
  top.append(title);
  label.append(top);
  const check = document.createElement('span');
  check.className = 'model-row-check';
  check.innerHTML = CHECK_ICON();
  row.append(label, check);
  return row;
}
