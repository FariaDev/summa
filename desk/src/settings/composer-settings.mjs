// @ts-check
import {$,S,save} from '../state.mjs';
import {t,LANGUAGE_EVENT} from '../ui-text.mjs';
import {PIN_IDS,PIN_LIMIT,normalizeComposerPins} from '../composer/composer-pins.mjs';
import {composerPinLabel} from '../chat/chat-attachments.mjs';

/* A caixa de mensagem em Recursos da mesa (pedido do Lucas, 2026-12-04): a
   pessoa escolhe se a linha "Vai junto" aparece embaixo da caixa e quais ações
   do clipe ficam à vista na fileira (as mesmas do clique direito no clipe, até
   duas). As duas escolhas são estado de interface (`desk.json`), fora do
   `config.json`, e valem ao Salvar, como o aviso de respostas sem tentativa.
   O `index.html` está no teto de linhas, então o grupo é montado daqui. */

const GROUP_ID='composer-group';
const along=()=>/** @type {HTMLInputElement|null} */ ($('#cfg-composer-along'));
/** @returns {HTMLInputElement[]} */
const pinBoxes=()=>[...document.querySelectorAll('#cfg-composer-pins input[data-pin]')].map((node)=>/** @type {HTMLInputElement} */ (node));

/** @param {string} tag @param {Record<string,string>} attrs @param {(Node|string)[]} [kids] */
function el(tag,attrs,kids=[]){
 const node=document.createElement(tag);
 for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
 node.append(...kids);
 return node;
}

function paintTexts(){
 for(const node of document.querySelectorAll(`#${GROUP_ID} [data-text-key], #cfg-composer-pins [data-text-key]`))node.textContent=t(/** @type {HTMLElement} */ (node).dataset.textKey||'',{max:PIN_LIMIT});
 for(const box of pinBoxes()){
  const name=box.parentElement?.querySelector('span');
  if(name)name.textContent=t('settings.composer.pinRow',{name:composerPinLabel(box.dataset.pin||'')});
 }
 document.getElementById('cfg-composer-pins')?.setAttribute('aria-label',t('settings.composer.pins'));
}

/* Chegou ao teto: as que não estão marcadas ficam desabilitadas, e a nota diz
   por quê (melhor que recusar o clique com um aviso). */
function paintLimit(){
 const boxes=pinBoxes();
 const full=boxes.filter((box)=>box.checked).length>=PIN_LIMIT;
 for(const box of boxes)box.disabled=full&&!box.checked;
}

/**
 * Monta o grupo uma vez, no fim de Recursos da mesa.
 * @returns {void}
 * @example mountComposerSettings();
 */
export function mountComposerSettings(){
 const section=document.getElementById('settings-sec-mesa');
 if(!section||document.getElementById(GROUP_ID))return;
 /* Sem rótulo de grupo visível: Recursos da mesa não tem nenhum (o
    settings-fullscreen cobra). Cada linha diz o que faz sozinha. */
 const pins=el('div',{id:'cfg-composer-pins',class:'set-group',role:'group','aria-describedby':'cfg-composer-pins-note'},[
  ...PIN_IDS.map((id)=>el('label',{class:'set-check'},[el('input',{type:'checkbox',id:`cfg-composer-pin-${id}`,'data-pin':id}),el('span',{})])),
  el('p',{id:'cfg-composer-pins-note',class:'fine','data-text-key':'settings.composer.pinsNote'}),
 ]);
 const group=el('div',{id:GROUP_ID,class:'set-group'},[
  el('label',{class:'set-check'},[el('input',{type:'checkbox',id:'cfg-composer-along','aria-describedby':'cfg-composer-along-note'}),el('span',{'data-text-key':'settings.composer.along'})]),
  el('p',{id:'cfg-composer-along-note',class:'fine','data-text-key':'settings.composer.alongNote'}),
 ]);
 /* Grupo irmão, não aninhado: o re-vestir das Configurações só põe no formato
    de linha com interruptor os grupos diretos da seção (como os avisos). */
 section.append(group,pins);
 pins.addEventListener('change',paintLimit);
 paintTexts();
 window.addEventListener(LANGUAGE_EVENT,paintTexts);
}

/**
 * Põe nos campos o que está valendo. Ação desligada (recurso fora ou sem
 * celular) some da lista, como no menu do clipe.
 * @returns {void}
 * @example fillComposerSettings();
 */
export function fillComposerSettings(){
 mountComposerSettings();
 const box=along();
 if(box)box.checked=S.composerAlong!==false;
 const pins=normalizeComposerPins(S.composerPins);
 for(const pin of pinBoxes()){
  const id=pin.dataset.pin||'';
  pin.checked=pins.some((item)=>item===id);
  const label=/** @type {HTMLElement|null} */ (pin.closest('label'));
  if(label)label.hidden=!!document.getElementById(id)?.hidden&&!pin.checked;
 }
 paintTexts();
 paintLimit();
}

/* A ordem gravada é a da escolha: as que já estavam ficam onde estavam e as
   novas entram no fim, como no clique direito. */
function chosenPins(){
 const marked=pinBoxes().filter((box)=>box.checked).map((box)=>box.dataset.pin);
 const current=normalizeComposerPins(S.composerPins);
 return normalizeComposerPins([...current.filter((id)=>marked.includes(id)),...marked.filter((id)=>!current.some((pin)=>pin===id))]);
}

/** @example if (composerSettingsDirty()) save(); */
export function composerSettingsDirty(){
 const box=along();
 if(!box)return false;
 return box.checked!==(S.composerAlong!==false)||chosenPins().join()!==normalizeComposerPins(S.composerPins).join();
}

/** Esconde ou mostra a linha "Vai junto" pelo que está no estado. @returns {void} */
function paintAlong(){document.body.classList.toggle('no-goes-line',S.composerAlong===false);}

/**
 * Aplica e grava as escolhas, se mudaram.
 * @returns {void}
 * @example applyComposerSettings();
 */
export function applyComposerSettings(){
 if(!composerSettingsDirty())return;
 S.composerAlong=!!along()?.checked;
 S.composerPins=chosenPins();
 window.dispatchEvent(new Event('desk-composer-pins'));
 save(true);
}

/* A carga do estado avisa com o mesmo evento dos fixos; a linha segue junto. */
window.addEventListener('desk-composer-pins',paintAlong);
