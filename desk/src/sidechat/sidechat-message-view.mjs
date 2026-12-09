// @ts-check
import {toast} from '../state.mjs';
import {icon} from '../../icons.mjs';
import {copiedMark,flashMark} from '../icon-motion.mjs';
import {insertMainDraft} from '../chat/chat.mjs';
import {bendList} from '../chat/chat-assets.mjs';
import {markup,decorateCode,hydrateMathIn} from '../markdown.mjs';
import {build,htmlNode,applyIcons,renderChildren} from '../view-host.mjs';
import talkCore from '../generated/talkview.core.js';
import {t as uiT,text as uiText} from '../ui-text.mjs';
import {message as uiMessage} from '../i18n.mjs';
import {notebookChipNode,paintNotebookPageLabels} from '../notebook-card.mjs';

/* Cartões de mensagem do chat lateral (#43 fase 2: saíram de sidechat.mjs).
   A bolha, as ações e o corpo vêm do MESMO componente do chat principal
   (`core/talkview.bend`): o lateral só acrescenta as ações que são dele
   (levar ao tutor, tentar de novo) e o índice da busca. */

/**
 * Cria um elemento com atributos e filhos; `class` e `text` são atalhos.
 * @param {string} tag
 * @param {Record<string, unknown>} [attrs]
 * @param {...(Node|string|null|Array<Node|string|null>)} kids
 * @returns {HTMLElement}
 * @example h('p',{class:'fine',text:'oi'})
 */
export function h(tag,attrs={},...kids){
 const node=document.createElement(tag);
 for(const [key,value] of Object.entries(attrs)){
  if(value==null)continue;
  if(key==='class')node.className=String(value);
  else if(key==='text')node.textContent=String(value);
  else node.setAttribute(key,String(value));
 }
 for(const kid of kids.flat())if(kid!=null)node.append(kid);
 return node;
}

/* Nome do cartão e do Copiar com o falante (achados 7 e 12): o leitor de
   tela recebe "Você"/"OpenCode" como nome do grupo e o Copiar não repete o
   mesmo nome nos dois cartões. O id do rótulo é único por cartão montado. */
let messageCardSeq=0;
function copyNameFor(role){
 return uiT(role==='user'?'sidechat.copyUser':role==='system'?'sidechat.copyNotice':'sidechat.copyAnswer');
}

/* Andaime do componente do tutor: o `.role` continua no DOM para o leitor de
   tela, mas o CSS o esconde no lateral como no principal; o `.body` do lateral
   leva o gancho `sidechat-body` que o stream pinta. */
function buildCard(role,voiceText,failed){
 const card=build(talkCore.message(role==='user',htmlNode(''),bendList([]),true,false,false));
 applyIcons(card,icon);
 const voiceId=`sidechat-msg-voice-${++messageCardSeq}`;
 const voice=/** @type {HTMLElement} */ (card.querySelector('.role'));
 voice.id=voiceId;
 voice.textContent=voiceText;
 card.classList.add('sidechat-msg');
 if(failed)card.classList.add('sidechat-error');
 card.setAttribute('role',failed?'alert':'group');
 card.setAttribute('aria-labelledby',voiceId);
 const body=/** @type {HTMLElement} */ (card.querySelector('.body'));
 body.classList.add('sidechat-body');
 const copy=/** @type {HTMLElement} */ (card.querySelector('.msg-copy'));
 const copyName=copyNameFor(failed?'system':role);
 copy.setAttribute('aria-label',copyName);
 copy.setAttribute('title',copyName);
 return {card,body,actions:/** @type {HTMLElement} */ (card.querySelector('.message-actions'))};
}
function actionButton(className,label,title,glyph){
 const button=h('button',{type:'button',class:className,'aria-label':label,title});
 button.innerHTML=icon(glyph);
 return button;
}

/* Só papéis de conversa entram no transcript; `toolResult`/`tool`/`toolCall`
   são atividade de ferramenta, não resposta do tutor (finding R2 4). */
const CONVERSATION_ROLES=new Set(['user','assistant','system']);

/**
 * Mensagem crua do histórico/evento → fala do lateral, ou `null` quando não é
 * conversa. A marca de turno recusado do histórico (`turnMark`, #653) vira o
 * mesmo cartão de erro que o `desk_error` mostra ao vivo.
 * @param {unknown} raw
 * @returns {Record<string, any>|null}
 * @example normalizeSidechatMessage({role:'assistant',content:[],turnMark:{text:'Modelo indisponível.'}})
 */
export function normalizeSidechatMessage(raw){
 if(!raw)return null;
 if(typeof raw==='string')return {role:'assistant',text:raw,id:''};
 if(typeof raw!=='object')return null;
 const role=String(/** @type {Record<string, any>} */ (raw).role||'');
 if(!CONVERSATION_ROLES.has(role))return null;
 const src=/** @type {Record<string, any>} */ (raw);
 let text='';
 if(typeof src.text==='string')text=src.text;
 else if(typeof src.content==='string')text=src.content;
 else if(Array.isArray(src.content))text=src.content.filter(part=>part?.type==='text'&&typeof part.text==='string').map(part=>part.text).join('\n');
 if(src.turnMark&&typeof src.turnMark.text==='string'&&src.turnMark.text.trim())return {role:'assistant',text:String(src.turnMark.text),id:'',error:true,turnMark:true};
 return {role,text,id:String(src.id||''),...(Array.isArray(src.notebooks)&&src.notebooks.length?{notebooks:src.notebooks.slice(0,4).map(item=>({nome:String(item?.nome||''),pagina:Math.max(1,Math.trunc(Number(item?.pagina))||1)})).filter(item=>item.nome)}:{})};
}

/* #183: o índice de cada fala é o MESMO da busca global (`docsFromMessages`):
   só user/assistant com texto conta, na ordem do descritor. Sem ele o
   resultado do lateral abria no fim do histórico. A marca (#653) não é fala:
   não conta no índice. */
/**
 * @param {unknown} raw lista crua do histórico
 * @returns {Array<Record<string, any>>} falas com `messageIndex` onde a busca conta
 * @example indexedSidechatMessages([{role:'user',content:[{type:'text',text:'oi'}]}])
 */
export function indexedSidechatMessages(raw){
 let messageIndex=-1;
 const falas=(Array.isArray(raw)?raw:[]).map(item=>{
  const message=normalizeSidechatMessage(item),spoken=String(message?.text||'').trim();
  if(!message||(!spoken&&message.role!=='user'))return null;
  if(spoken&&(message.role==='user'||message.role==='assistant')&&!message.turnMark)message.messageIndex=++messageIndex;
  return message;
 }).filter(Boolean);
 return /** @type {Array<Record<string, any>>} */ (falas);
}

/**
 * Cartão de uma mensagem do lateral, com copiar e (resposta do tutor) levar à sessão principal.
 * @param {{role:string,text?:string,error?:boolean}} message
 * @param {string} engineLabel rótulo do motor para a resposta do tutor
 * @returns {HTMLElement}
 * @example sidechatMessageCard({role:'assistant',text:'oi'},'Tutor')
 */
export function sidechatMessageCard(message,engineLabel){
 const failed=message.error===true;
 /* Falha do motor (rodada 3, achado 6): a notícia é aviso do sistema, não
    resposta do motor; o Copiar acompanha ("Copiar aviso"). */
 const voiceText=failed||message.role==='system'?uiT('sidechat.role.system'):message.role==='user'?uiT('sidechat.role.you'):engineLabel;
 const {card,body,actions}=buildCard(message.role,voiceText,failed);
 paintSidechatBody(body,uiText(String(message.text??'')),false);
 if(message.role==='user')paintUserAttachments(body,message);
 if(failed){
  const mark=h('span',{class:'sidechat-error-icon','aria-hidden':'true'});
  mark.innerHTML=icon('alert');
  const row=h('div',{class:'sidechat-error-row'},mark);
  body.replaceWith(row);
  row.append(body);
 }
 /** @type {HTMLElement & Record<string, any>} */ (card)._text=String(message.text||'');
 /* "Tentar de novo" devolve a última pergunta ao campo e foca (sidechat.mjs),
    sem reenviar sozinho; a ação fica em ícone, como no principal. */
 if(failed)actions.append(actionButton('msg-retry sidechat-retry',uiT('sidechat.retry'),uiT('sidechat.retry'),'rotateCcw'));
 if(!failed&&message.role==='assistant'&&String(message.text||'').trim()){
  /* Ação só do lateral, no mesmo grupo de ícones do componente do tutor. */
  actions.append(actionButton('sidechat-to-main',uiT('sidechat.toMain'),uiT('sidechat.toMainTitle'),'textQuote'));
 }
 return card;
}
/* Cartão ao vivo: mesmo componente, com os três pontos no lugar do corpo e
   sem ações — a resposta ainda está mudando (como no stream do principal). */
export function sidechatLiveCard(engineLabel){
 const {card,body}=buildCard('assistant',engineLabel,false);
 body.append(h('span',{class:'sidechat-thinking','aria-hidden':'true'},h('span'),h('span'),h('span')));
 card.classList.add('live');
 card.setAttribute('aria-busy','true');
 card.querySelector('.message-actions')?.remove();
 return card;
}
function paintUserAttachments(body,message){
 const images=Array.isArray(message.images)?message.images:[];
 const notebooks=Array.isArray(message.notebooks)?message.notebooks:[];
 /* Só imagem (#109) e sem a imagem (o histórico não guarda imagens): a bolha fica com a palavra "imagem", não some. */
 if(!images.length){
  paintNotebookChips(body,notebooks);
  if(!notebooks.length&&!String(message.text||'').trim())body.append(h('span',{class:'message-file',text:uiT('attach.imageWord')}));
  return;
 }
 for(const src of images)body.append(h('img',{class:'shot',src,alt:uiT('talk.imageSent'),loading:'lazy',decoding:'async'}));
 /* A página vai na bolha como as imagens do tutor; sem elas (histórico que só
    guardou o bloco), o chip antigo continua sendo a reserva. */
 if(!paintNotebookPageLabels(body,notebooks))paintNotebookChips(body,notebooks);
}
function paintNotebookChips(body,notebooks){
 const list=Array.isArray(notebooks)?notebooks:[];
 if(!list.length)return;
 const row=h('div',{class:'message-files'});
 for(const item of list)row.append(notebookChipNode(item));
 body.append(row);
}
export function paintSidechatBody(body,text,live){
 if(!body)return;
 body.innerHTML=markup(String(text||''));
 decorateCode(body);
 /* Mensagem montada antes do import do KaTeX chega: hidrata no subtree (#desempenho). */
 hydrateMathIn(body);
 if(!live)hydrateSidechatAssets(body);
}
/* Figuras geradas (mesmo caminho do chat principal): `readImage` → `assetKids`
   do núcleo; sem a imagem, o fallback de texto do núcleo. */
export function hydrateSidechatAssets(node){
 for(const figure of node.querySelectorAll('figure.asset[data-asset]')){
  const source=figure.dataset.asset||'',caption=figure.dataset.caption||'';
  if(!source)continue;
  window.desk.readImage(source).then(hit=>{
   if(!figure.isConnected)return;
   if(!hit){figure.replaceWith(build(talkCore.assetFallback(source)));return;}
   renderChildren(figure,talkCore.assetKids({$:'AssetRow',src:hit.dataUrl,path:source,alt:caption||hit.name||uiT('dialogs.image.generated'),caption:caption||hit.name||''}));
  }).catch(()=>{if(figure.isConnected)figure.replaceWith(build(talkCore.assetFallback(source)));});
 }
}
export function copySidechatMessage(button){
 const card=button.closest('.sidechat-msg');
 const text=card?._text||card?.querySelector('.sidechat-body')?.innerText||'';
 if(!text)return;
 navigator.clipboard.writeText(text).then(()=>{
  /* Retorno no próprio botão (achado 8): o "Copiado" nasce sob o cursor, não
     num toast longe. O rótulo acessível acompanha e volta junto da marca. */
  const label=uiT('sidechat.copiedShort');
  if(button._copyLabel===undefined)button._copyLabel=button.getAttribute('aria-label')||'';
  clearTimeout(button._copyLabelTimer);
  button.setAttribute('aria-label',label);
  flashMark(button,copiedMark(),label,{ms:1500});
  button._copyLabelTimer=setTimeout(()=>{
   button.setAttribute('aria-label',button._copyLabel);
   button._copyLabel=undefined;
  },1500);
 }).catch(error=>toast(error.message));
}
export function sendSidechatMessageToMain(button){
 const card=button.closest('.sidechat-msg');
 const text=card?._text||'';
 if(!String(text).trim())return;
 if(insertMainDraft(text,uiT('sidechat.toMainSource')))toast(uiMessage('sidechat.toMainDone'));
}
