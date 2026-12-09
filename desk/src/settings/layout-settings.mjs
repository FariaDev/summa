// @ts-check
/* Editor visual do `desk.panels` (Configurações → Leitores de PDF).

   O casco `#cfg-layout` é do host; aqui ficam o DOM e a leitura dos campos.
    O contrato (dono UI):
     mountLayoutSettings(container) — monta UMA vez, devolve o container;
     fillLayoutSettings(desk)       — reflete o desk NORMALIZADO, com os
     defaults em português traduzidos para o idioma da interface (D1);
     readLayoutSettings(existingDesk) — cópia do desk com `panels` lidos,
     sem mutar a original; o default traduzido não editado volta como estava
     salvo, o digitado grava como digitado. Nada aqui toca disco/config:
     quem salva é o fluxo atual (Salvar → save-config → normalizeDesk no main).

   Regras que valem lembrar:
   - 1 ou 2 leitores: no vaivém 2→1→2 DENTRO da mesma abertura o 2º fieldset
     só é ESCONDIDO, nunca destruído — é assim que os ajustes não salvos do
     segundo sobrevivem (quem preserva é o handler da faixa, não o fill);
   - `fillLayoutSettings` SEMPRE reconstrói os dois leitores a partir do desk
     recebido: sem `panels[1]` salvo, o 2º volta vazio (placeholder + nota de
     herança), nunca com sobra de edição cancelada ou de outra config;
   - `prefer` é um input por termo: uma prefer salva com vírgula
     ("Lista, parte 1") continua UM termo (nada de parsing por vírgula);
   - campo vazio passa vazio no read: o `normalizeDesk` herda o default do
     slot (label/prefer/toggle) e a UI diz isso em cada nota, sem prometer
     um vazio que o backend não suporta. */

import {t, LANGUAGE_EVENT} from '../ui-text.mjs';
import {invalidValue} from '../error-detail.mjs';
import {effortKeyTarget} from '../effort-strip.mjs';

/* Os padrões abaixo são os valores que o `normalizeDesk` herda (`config.cjs`):
   aparecem como dado, no idioma do config na criação, e os termos de busca
   (`prefer`) nunca passam pelo catálogo (casam com o nome do arquivo). Rótulo
   e atalho traduzem na hora (auditoria rodada 5: o editor em inglês mostrava
   "Enunciado"). */
const DEFAULTS = [
 {prefer:['Limites'],toggle:''},
 {prefer:['Formul'],toggle:''},
];

/* Rótulo padrão do núcleo no idioma de agora; o digitado passa direto.
   O núcleo preenche em português (`configCore.defaultDesk`); a borda do
   renderer traduz os três padrões conhecidos (auditoria rodada 5).
   @param {string} label
   @returns {string}
   @example translatedPanelLabel('Enunciado') // 'Problems' em inglês */
export function translatedPanelLabel(label){
 if(label === 'Enunciado')return t('tabs.panel.statement');
 if(label === 'Formulário & apoio')return t('tabs.panel.formula');
 return label;
}

/* Atalho padrão do núcleo no idioma de agora; o digitado passa direto.
   @param {string} toggle
   @returns {string} */
export function translatedPanelToggle(toggle){
 if(toggle === 'Formulário')return t('tabs.referenceToggle');
 return toggle;
}

/* Defaults conhecidos nos dois idiomas (auditoria rodada 7, D1): o núcleo
   grava em português (`Enunciado`, `Formulário & apoio`, `Formulário`) e o
   catálogo inglês diz `Problems`, `Formula sheet & support`, `Formula sheet`
   (`tabs.panel.*`, `tabs.referenceToggle`). Serve para reconhecer o default
   na troca de idioma com o diálogo aberto: o não editado vira o default do
   idioma novo, o digitado passa direto. */
const KNOWN_LABELS = [
 ['Enunciado', 'Problems'],
 ['Formulário & apoio', 'Formula sheet & support'],
];
const KNOWN_TOGGLE = ['Formulário', 'Formula sheet'];

/* Diz se o valor é default conhecido do slot (nome próprio dá false).
   @param {string} value
   @param {number} i 0 ou 1
   @returns {boolean} */
function isKnownLabel(value, i){
 return (KNOWN_LABELS[i] || []).includes(text(value).trim());
}

/* Atalho conhecido do 2º painel, ou nome próprio.
   @param {string} value
   @returns {boolean} */
function isKnownToggle(value){
 return KNOWN_TOGGLE.includes(text(value).trim());
}

/* O que o campo mostra para o valor salvo: default traduzido, nome vazio
   continua vazio (o placeholder diz o default herdado), nome próprio passa.
   @param {unknown} saved
   @returns {string}
   @example displayPanelLabel('Enunciado') // 'Problems' em inglês */
function displayPanelLabel(saved){
 const raw = text(saved);
 if(!raw)return '';
 return translatedPanelLabel(raw);
}

/* O que o atalho mostra para o valor salvo.
   @param {unknown} saved
   @returns {string} */
function displayPanelToggle(saved){
 const raw = text(saved);
 if(!raw)return '';
 return translatedPanelToggle(raw);
}

/* Rótulo padrão do painel no idioma de agora. @param {number} i 0 ou 1 */
function defaultPanelLabel(i){
 return t(i === 0 ? 'tabs.panel.statement' : 'tabs.panel.formula');
}

/* Atalho padrão do 2º painel no idioma de agora. */
function defaultPanelToggle(){
 return t('tabs.referenceToggle');
}
const MAX_PANELS = DEFAULTS.length;
const COUNT_ID = 'cfg-layout-count';

/* Estado do mount: um editor por vez (o host monta uma vez). */
/** @typedef {{onPrinted?: (index: number) => void}} LayoutHooks */
/**
 * @typedef {{container: Element, doc: Document, hooks: LayoutHooks, root: HTMLDivElement|null,
 * countButtons: HTMLButtonElement[], countValue: string, panel: HTMLFieldSetElement[], label: HTMLInputElement[],
 * preferList: HTMLDivElement[], rows: HTMLInputElement[][], toggle: HTMLInputElement|null,
 * previewPane: HTMLDivElement[], previewLabel: HTMLElement[], previewPrefer: HTMLElement[],
 * previewToggle: HTMLSpanElement|null, serial: number[]}} LayoutMount
 */
/** @type {LayoutMount|null} */
let mounted = null;

const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value) => (value == null ? '' : String(value));

function requireMount(){
 if(!mounted)throw new Error('layout-settings: chame mountLayoutSettings(container) antes de fill/read');
 return mounted;
}

function make(doc, tag, attrs, kids){
 const el = doc.createElement(tag);
 if(attrs)for(const name of Object.keys(attrs)){
  const value = attrs[name];
  if(value == null || value === false)continue;
  if(name === 'value'){el.value = text(value);continue;}
  if(name === 'checked'){el.checked = !!value;continue;}
  if(name === 'hidden'){el.hidden = !!value;continue;}
  el.setAttribute(name, String(value));
 }
 if(kids)for(const kid of kids)el.append(kid);
 return el;
}

function textNode(doc, value){
 return doc.createTextNode(value);
}

function legend(doc, label){
 const el = make(doc, 'legend', {}, [textNode(doc, label)]);
 el.setAttribute('style', 'font-size:var(--fs-sm);font-weight:600;color:var(--muted);padding:0 4px');
 return el;
}

/** @param {Element} container @param {Document} doc @param {LayoutHooks} hooks @returns {LayoutMount} */
function emptyState(container, doc, hooks){
 return {
  container,
  doc,
  hooks,
  root:null,
  countButtons:[],
  countValue:'1',
  panel:[],
  label:[],
  preferList:[],
  rows:[[], []],
  toggle:null,
  previewPane:[],
  previewLabel:[],
  previewPrefer:[],
  previewToggle:null,
  serial:[0, 0],
 };
}

/* ---------- prefer: um input por termo (vírgula não separa) ---------- */

function preferRow(m, i, value){
 const doc = m.doc;
 const n = i + 1;
 const serial = m.serial[i]++;
 const input = make(doc, 'input', {
  type:'text',
  id:`cfg-layout-prefer-${n}-${serial}`,
  class:'cfg-layout-prefer-input',
  value:text(value),
  placeholder:t('settings.layout.example', {term:DEFAULTS[i].prefer[0]}),
  'aria-label':t('settings.layout.termAria', {term:serial + 1, reader:n}),
 });
 const remove = make(doc, 'button', {
  type:'button',
  id:`cfg-layout-prefer-remove-${n}-${serial}`,
  class:'cfg-layout-prefer-remove',
  title:t('settings.layout.removeTitle'),
  'aria-label':t('settings.layout.removeAria', {term:serial + 1, reader:n}),
 }, [textNode(doc, '×')]);
 const row = make(doc, 'div', {class:'path-row cfg-layout-prefer-row'}, [input, remove]);
 remove.addEventListener('click', () => {
  row.remove?.();
  const at = m.rows[i].indexOf(input);
  if(at >= 0)m.rows[i].splice(at, 1);
  updatePreview();
 });
 m.preferList[i].append(row);
 m.rows[i].push(input);
 return input;
}

function setPrefer(m, i, terms){
 m.preferList[i].replaceChildren();
 m.rows[i] = [];
 m.serial[i] = 0;
 const list = Array.isArray(terms) ? terms : [];
 if(!list.length){preferRow(m, i, '');return;}
 for(const term of list)preferRow(m, i, term);
}

/* ---------- fieldsets ---------- */

/* Um/Dois leitores (#625): faixa `radiogroup` de botões, a mesma família do
   esforço e do tema — setas andam e escolhem (`effortKeyTarget`), o marcado
   é dono do Tab. A fiação é local, como a do acento, para o editor seguir
   montável sobre o DOM mínimo dos testes de unidade. */
/** @param {LayoutMount} m @param {string} value '1' ou '2' */
function setCount(m, value){
 m.countValue = value === '2' ? '2' : '1';
 for(const [i, button] of m.countButtons.entries()){
  const on = String(i + 1) === m.countValue;
  button.setAttribute('aria-checked', String(on));
  button.setAttribute('tabindex', on ? '0' : '-1');
 }
}

function countFieldset(m){
 const doc = m.doc;
 const buttons = [1, 2].map((n) => make(doc, 'button', {
  type:'button',
  id:`cfg-layout-count-${n}`,
  role:'radio',
  'data-level':String(n),
  class:'effort-option',
  'aria-checked':String(n === 1),
  tabindex:n === 1 ? '0' : '-1',
 }, [textNode(doc, t(n === 1 ? 'settings.layout.single' : 'settings.layout.double'))]));
 m.countButtons = buttons;
 m.countValue = '1';
 const choose = (/** @type {string} */ value) => {
  setCount(m, value);
  applyCount();
  updatePreview();
 };
 for(const [i, button] of buttons.entries())button.addEventListener('click', () => choose(String(i + 1)));
 const box = make(doc, 'div', {
  id:COUNT_ID,
  class:'effort-strip setup-segmented',
  role:'radiogroup',
  'aria-label':t('settings.layout.legend'),
  title:t('settings.layout.countNote'),
 }, buttons);
 box.addEventListener('keydown', (event) => {
  const values = ['1', '2'];
  const target = effortKeyTarget(event.key, values.length, values.indexOf(m.countValue));
  if(target < 0)return;
  event.preventDefault?.();
  choose(values[target]);
  buttons[target].focus?.();
 });
 return make(doc, 'fieldset', {class:'set-sec cfg-layout-readers'}, [
  legend(doc, t('settings.layout.legend')),
  box,
 ]);
}

function panelFieldset(m, i){
 const doc = m.doc;
 const n = i + 1;
  const labelInput = make(doc, 'input', {
   type:'text',
   id:`cfg-layout-label-${n}`,
   class:'cfg-layout-label',
   placeholder:defaultPanelLabel(i),
  });
 const preferTitleId = `cfg-layout-prefer-title-${n}`;
 const preferList = make(doc, 'div', {class:'cfg-layout-prefer-list', id:`cfg-layout-prefer-list-${n}`});
 const add = make(doc, 'button', {
  type:'button',
  id:`cfg-layout-prefer-add-${n}`,
  class:'cfg-layout-prefer-add',
 }, [textNode(doc, t('settings.layout.addTerm'))]);
 add.addEventListener('click', () => {
  preferRow(m, i, '');
  updatePreview();
 });
 const printed = make(doc, 'button', {
  type:'button',
  id:`cfg-layout-printed-${n}`,
  class:'set-link cfg-layout-printed',
  title:t('settings.layout.printedTitle'),
  'aria-label':t('settings.layout.printedAria', {n}),
 }, [textNode(doc, t('settings.layout.printed'))]);
 printed.addEventListener('click', () => m.hooks?.onPrinted?.(i));
 const kids = [
  legend(doc, t('settings.layout.reader', {n})),
  make(doc, 'label', {for:`cfg-layout-label-${n}`}, [textNode(doc, t('settings.layout.nameLabel'))]),
  labelInput,
  make(doc, 'div', {class:'cfg-layout-prefer', role:'group', 'aria-labelledby':preferTitleId}, [
   make(doc, 'span', {class:'cfg-layout-prefer-title', id:preferTitleId}, [textNode(doc, t('settings.layout.termsTitle'))]),
   preferList,
   add,
   make(doc, 'p', {class:'fine', id:`cfg-layout-prefer-hint-${n}`}, [
    textNode(doc, t('settings.layout.termsHint')),
   ]),
  ]),
 ];
  if(i === 1){
   const toggleInput = make(doc, 'input', {
    type:'text',
    id:'cfg-layout-toggle-2',
    class:'cfg-layout-toggle',
    placeholder:defaultPanelToggle(),
   });
  m.toggle = toggleInput;
  kids.push(
   make(doc, 'label', {for:'cfg-layout-toggle-2'}, [textNode(doc, t('settings.layout.toggleLabel'))]),
   toggleInput
  );
 }
 kids.push(printed);
 const fieldset = make(doc, 'fieldset', {
  class:'set-sec cfg-layout-panel',
  id:`cfg-layout-panel-${n}`,
 }, kids);
 m.panel[i] = fieldset;
 m.label[i] = labelInput;
 m.preferList[i] = preferList;
 return fieldset;
}

/* ---------- prévia ---------- */

function previewPane(m, i){
 const doc = m.doc;
 const n = i + 1;
 const label = make(doc, 'strong', {id:`cfg-layout-preview-label-${n}`});
 const prefer = make(doc, 'small', {class:'cfg-layout-preview-prefer', id:`cfg-layout-preview-prefer-${n}`});
 const pane = make(doc, 'div', {class:'cfg-layout-preview-pane', id:`cfg-layout-preview-pane-${n}`}, [label, prefer]);
 pane.setAttribute('style', 'flex:1;min-width:0;border:1px solid var(--border);border-radius:var(--r-sm);padding:6px 8px;display:flex;flex-direction:column;gap:2px');
 m.previewPane[i] = pane;
 m.previewLabel[i] = label;
 m.previewPrefer[i] = prefer;
 if(i === 1){
  const chip = make(doc, 'span', {class:'cfg-layout-preview-toggle', id:'cfg-layout-preview-toggle'});
  chip.setAttribute('style', 'align-self:flex-start;border:1px solid var(--border);border-radius:var(--r-sm);padding:0 6px;font-size:var(--fs-2xs);color:var(--muted)');
  pane.append(chip);
  m.previewToggle = chip;
 }
 return pane;
}

function previewBox(m){
 const box = make(m.doc, 'div', {
  class:'cfg-layout-preview',
  id:'cfg-layout-preview',
  'aria-hidden':'true',
 }, [previewPane(m, 0), previewPane(m, 1)]);
 box.setAttribute('style', 'display:flex;gap:6px;margin:0 0 8px');
 return box;
}

/* ---------- estado visual ---------- */

/* O 2º painel só ESCONDE no 2→1: os valores digitados continuam no DOM e
   voltam no 1→2. Vale DENTRO da mesma abertura; reabrir as Configurações
   chama fill de novo, e aí o slot 2 é reconstruído do desk recebido. */
function applyCount(){
 const m = requireMount();
 const two = m.countValue === '2';
 m.panel[1].hidden = !two;
 m.previewPane[1].hidden = !two;
}

function updatePreview(){
 if(!mounted)return;
 const m = mounted;
 const two = m.countValue === '2';
 for(let i = 0;i < MAX_PANELS;i++){
  const on = i === 0 || two;
  m.previewPane[i].hidden = !on;
  if(!on)continue;
   m.previewLabel[i].textContent = text(m.label[i]?.value).trim() || defaultPanelLabel(i);
   const term = m.rows[i].map((input) => text(input.value).trim()).find(Boolean);
   m.previewPrefer[i].textContent = term || t('settings.layout.previewDefault', {term:DEFAULTS[i].prefer[0]});
  }
  if(m.previewToggle)m.previewToggle.textContent = text(m.toggle?.value).trim() || defaultPanelToggle();
}

/* ---------- contrato do host ---------- */

/**
 * Monta o editor de leitores e liga as ações que pertencem ao host.
 * @param {Element|null} container
 * @param {LayoutHooks} [hooks]
 * @example mountLayoutSettings(document.querySelector('#cfg-layout'), {onPrinted});
 */
export function mountLayoutSettings(container, hooks = {}){
 if(!container || typeof container.appendChild !== 'function')throw new TypeError(invalidValue('mountLayoutSettings(container)', container, 'elemento com appendChild'));
 if(mounted && mounted.container === container){mounted.hooks = hooks;return container;}
 const doc = container.ownerDocument || globalThis.document;
 if(!doc || typeof doc.createElement !== 'function')throw new Error('mountLayoutSettings: documento indisponível');
 mounted?.root?.remove?.();
 const m = emptyState(container, doc, hooks);
 mounted = m;
 const root = doc.createElement('div');
 root.setAttribute('class', 'cfg-layout');
 root.append(
  countFieldset(m),
  panelFieldset(m, 0),
  panelFieldset(m, 1),
  previewBox(m),
 );
 m.root = root;
 container.appendChild(root);
 setPrefer(m, 0, []);
 setPrefer(m, 1, []);
 container.addEventListener('input', updatePreview);
 applyCount();
 updatePreview();
 return container;
}

/* Trocar o idioma refaz o editor no idioma novo, levando junto o que já foi
   digitado (a mesma ideia do 2→1→2: o não salvo não se perde). O default não
   editado vira o default do idioma novo (D1); nome próprio passa direto. */
function relabelLayoutSettings(){
 if(!mounted)return;
 const m = mounted;
 const typed = {
  two:m.countValue === '2',
  labels:m.label.map((input) => input.value),
  prefer:m.rows.map((inputs) => inputs.map((input) => input.value)),
  toggle:m.toggle?.value ?? '',
 };
 mounted = null;
 m.root?.remove?.();
 mountLayoutSettings(m.container, m.hooks);
 const next = requireMount();
 setCount(next, typed.two ? '2' : '1');
 for(let i = 0;i < MAX_PANELS;i++){
  /* Sem reabrir do desk aqui: o que vale é o digitado; default conhecido
     vira o default novo para o read continuar preservando o original. */
  next.label[i].value = isKnownLabel(typed.labels[i], i) ? defaultPanelLabel(i) : typed.labels[i];
  setPrefer(next, i, typed.prefer[i]);
 }
 if(next.toggle)next.toggle.value = isKnownToggle(typed.toggle) ? defaultPanelToggle() : typed.toggle;
 applyCount();
 updatePreview();
}
globalThis.window?.addEventListener?.(LANGUAGE_EVENT, relabelLayoutSettings);

export function fillLayoutSettings(desk){
 const m = requireMount();
 const panels = Array.isArray(desk?.panels) ? desk.panels : [];
 setCount(m, panels.length > 1 ? '2' : '1');
 /* Reconstrói os DOIS leitores do zero. A preservação do não salvo no
    2→1→2 é do `applyCount` dentro da abertura; reabrir (ou trocar a fonte
    da config) chama fill de novo e deve limpar o que ficou para trás.
    Sem `panels[1]`, o slot 2 volta vazio: placeholder + nota dizem o default
    que o `normalizeDesk` herda, e o read passa vazio. */
  for(let i = 0;i < MAX_PANELS;i++){
   const saved = isObject(panels[i]) ? panels[i] : {};
   /* Default em português sai traduzido como na barra (D1); vazio e nome
      próprio passam como vieram. */
   m.label[i].value = displayPanelLabel(saved.label);
   setPrefer(m, i, Array.isArray(saved.prefer) ? saved.prefer : []);
  }
  if(m.toggle)m.toggle.value = displayPanelToggle((isObject(panels[1]) ? panels[1] : {}).toggle);
 applyCount();
 updatePreview();
}

export function readLayoutSettings(existingDesk){
 const m = requireMount();
 const base = isObject(existingDesk) ? existingDesk : {};
 const basePanels = Array.isArray(base.panels) ? base.panels : [];
 const panels = [readPanel(m, 0, basePanels[0])];
 if(m.countValue === '2')panels.push(readPanel(m, 1, basePanels[1]));
 return {...base, panels};
}

function readPanel(m, i, basePanel){
 const panel = isObject(basePanel) ? {...basePanel} : {};
 /* Salvar sem editar não grava o default traduzido no lugar do original
    (D1): o digitado igual ao mostrado volta como estava salvo (em português
    por padrão); o que mudou de verdade grava o digitado. */
 const baseLabel = text(panel.label ?? '');
 const typedLabel = text(m.label[i].value).trim();
 panel.label = typedLabel === displayPanelLabel(baseLabel) ? baseLabel : typedLabel;
 panel.prefer = m.rows[i].map((input) => text(input.value).trim()).filter(Boolean);
 if(i === 1){
  const baseToggle = text(panel.toggle ?? '');
  const typedToggle = text(m.toggle?.value).trim();
  panel.toggle = typedToggle === displayPanelToggle(baseToggle) ? baseToggle : typedToggle;
 }
 else if(panel.toggle === undefined)panel.toggle = '';
 return panel;
}
