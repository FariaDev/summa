// @ts-check
import {openPdfNotes,readerSelectionSnapshot} from '../pdf/pdf-notes-loader.mjs';
import {$,S,save,toast} from '../state.mjs';
import {t} from '../ui-text.mjs';
import {addAttachments} from './chat-attachments.mjs';
import {cropRect,formulaLike} from '../pdf/pdf-quote.mjs';
import {composerField,replaceComposerRange} from '../composer/composer-field.mjs';
import {unfoldedRect} from '../pdf/page-fold.mjs';
import {canAskHere,openInlineAnswer} from '../tutor/inline-answer.mjs';

/* Citar seleção (mensagens ou PDF) e inserir texto no rascunho principal
   (extraído de chat.mjs, #29). O botão #quote-btn e o rascunho são do host; o
   chat só precisa saber se há seleção dentro de #messages. */
function texSource(el){return el?.getAttribute?.('data-tex')||el?.querySelector?.('[data-tex]')?.getAttribute('data-tex')||'';}
const QUOTE_BLOCKS=new Set(['P','DIV','LI','UL','OL','H1','H2','H3','H4','H5','H6','PRE','BLOCKQUOTE','FIGURE','TABLE','TR','SECTION','ARTICLE','DETAILS','SUMMARY']);
function selectionText(node){
 if(node.nodeType===3)return node.nodeValue;
 if(node.nodeType!==1&&node.nodeType!==11)return '';
 let text='';
 for(const child of node.childNodes)text+=selectionText(child);
 if(node.nodeType===11)return text;
 const tag=node.tagName;
 if(tag==='BR')return '\n';
 if(tag==='SCRIPT'||tag==='STYLE'||tag==='BUTTON')return '';
 if(QUOTE_BLOCKS.has(tag))text='\n'+text+'\n';
 return text;
}
export function selectionInsideMessages(){
 const selection=window.getSelection();
 if(!selection||selection.isCollapsed||!selection.rangeCount)return false;
 const node=selection.anchorNode;
 const el=node?.nodeType===1?node:node?.parentElement;
 return !!/** @type {HTMLElement} */ (el)?.closest?.('#messages');
}
function selectionInPdf(selection){
 if(!selection||selection.isCollapsed||!selection.rangeCount)return null;
 const node=selection.getRangeAt(0).commonAncestorContainer;
 const el=node?.nodeType===1?node:node?.parentElement;
 const layer=el?.closest?.('.textLayer');
 if(!layer)return null;
 const panels=S.panels;
 const panel=panels.find(p=>p.el===layer.closest('.pdf-panel'));
 if(!panel||!panel.path)return null;
 const pageEl=layer.closest('.pdf-page');
 const page=Number(pageEl?.dataset.page)||panel.page;
 return {panel,page,pageEl};
}
function enclosingTex(range){
 const wrapper=node=>{
  const el=node?.nodeType===1?node:node?.parentElement;
  /* `.math-loading` é a fórmula que o KaTeX ainda não desenhou; ela já leva o
     `data-tex` da fonte (#desempenho). */
  return el?.closest?.('.katex-display')||el?.closest?.('.katex')||el?.closest?.('.math-loading')||null;
 };
 const start=wrapper(range.startContainer),end=wrapper(range.endContainer);
 return start&&start===end?texSource(start):'';
}
/* Seleção de fórmula no PDF (#70): o texto sai em retalhos, então a citação
   leva o recorte da página como imagem e só a origem no rascunho. */
function formulaQuote(selection,pdf,file){
 const canvas=pdf.pageEl?.querySelector(':scope > canvas');
 if(!canvas)return null;
 const crop=cropRect(unfoldedRect(pdf.panel,pdf.page,selection.getRangeAt(0).getBoundingClientRect()),canvas.getBoundingClientRect(),1);
 if(!crop)return null;
 return {text:t('quote.formula',{file,page:pdf.page}),crop:{panel:pdf.panel,page:pdf.page,rect:crop,name:`${file.replace(/\.pdf$/i,'')} p${pdf.page}.png`}};
}
function pdfQuote(selection,pdf){
 const file=pdf.panel.path.split(/[/\\]/).at(-1);
 let text=selection.toString().replace(/\r/g,'').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
 if(!text)return null;
 if(formulaLike(text)){const formula=formulaQuote(selection,pdf,file);if(formula)return formula;}
 if(text.length>8000)text=text.slice(0,8000).trimEnd()+'…';
 return {text:text+`\n\n(${file}, p. ${pdf.page})`};
}
/* O recorte sai de um render da página em 2× (#252): a tela desenha na escala
   da tela e, em DPR 1, a fórmula chegaria borrada ao tutor. O retângulo vem em
   pixels da tela e cresce na escala do render. */
/** @param {{panel: import('../pdf/pdf.mjs').PdfPanel, page: number, rect: {x: number, y: number, width: number, height: number}, name: string}} options @returns {Promise<Blob>} */
async function cropBlob({panel,page,rect}){
 const source=await panel.exportCanvas(page);
 if(!source)throw Error(t('image.convertFailed'));
 const out=document.createElement('canvas');
 let blob;
 try{
  const scale=source.width/parseFloat(source.style.width);
  out.width=Math.round(rect.width*scale);out.height=Math.round(rect.height*scale);
  const ctx=out.getContext('2d');
  if(!ctx)throw Error(t('image.convertFailed'));
  ctx.drawImage(source,rect.x*scale,rect.y*scale,out.width,out.height,0,0,out.width,out.height);
  blob=await new Promise(resolve=>out.toBlob(resolve,'image/png'));
 }finally{
  source.width=0;source.height=0;
  out.width=0;out.height=0;
 }
 if(!blob)throw Error(t('image.convertFailed'));
 return blob;
}
/** @param {Parameters<typeof cropBlob>[0]} crop @param {number} gen */
async function attachCrop(crop,gen){
 const blob=await cropBlob(crop),{name}=crop;
 return gen===S.attachGen&&await addAttachments([new File([blob],name,{type:'image/png'})])>0;
}
/** A citação da seleção: `{text}` no chat; no PDF, `crop` quando é fórmula. */
function selectionQuoteOf(selection){
 if(!selection||selection.isCollapsed||!selection.rangeCount)return null;
 const pdf=selectionInPdf(selection);
 if(pdf)return pdfQuote(selection,pdf);
 const text=messageQuote(selection);
 return text?{text}:null;
}
/**
 * O texto de uma seleção dentro de `#messages`, com fórmula pendente citada
 * pela fonte `$…$` (o marcador do KaTeX já traz o `data-tex`) (#desempenho).
 * @param {Selection} selection
 * @returns {string}
 * @example messageQuote(window.getSelection());
 */
export function messageQuote(selection){
 const range=selection.getRangeAt(0);
 const host=range.commonAncestorContainer.nodeType===1?range.commonAncestorContainer:range.commonAncestorContainer.parentElement;
 if(!/** @type {HTMLElement} */ (host)?.closest?.('#messages'))return '';
 const onlyTex=enclosingTex(range);
 if(onlyTex)return onlyTex;
 const fragment=range.cloneContents();
 for(const noise of [...(fragment.querySelectorAll?.('.role,.quiz-actions,.quiz-verdict,.quiz-note,.quiz-mark,.quiz-details')||[])])noise.remove();
 for(const display of [...(fragment.querySelectorAll?.('.katex-display')||[])]){const tex=texSource(display);if(tex)display.replaceWith(document.createTextNode(`\n${tex}\n`));}
 for(const katex of [...(fragment.querySelectorAll?.('.katex')||[])]){if(katex.closest('.katex-display'))continue;const tex=texSource(katex);if(tex)katex.replaceWith(document.createTextNode(tex));}
 for(const pending of [...(fragment.querySelectorAll?.('.math-loading[data-tex]')||[])]){const tex=texSource(pending);if(tex)pending.replaceWith(document.createTextNode(tex));}
 let text=selectionText(fragment).replace(/\r/g,'').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
 if(!text)return '';
 if(text.length>8000)text=text.slice(0,8000).trimEnd()+'…';
 return text;
}
/* Cada passo da rolagem do PDF passa por aqui: escondido, não escreve de novo (no WebKit isso refaz o estilo). */
export function hideQuoteButton(){const button=$('#quote-btn'),pop=$('#quote-pop');if(!button.hidden)button.hidden=true;if(pop&&!pop.hidden)pop.hidden=true;}
/* Rect zerado com a seleção intacta: o conteúdo com `content-visibility`
   ainda não materializou (Mac rodada 4b). */
const QUOTE_RETRIES=4,QUOTE_RETRY_MS=80;
/** @type {ReturnType<typeof selectionQuoteOf>} */
let quotePending=null;
let quoteTimer,quoteTries=0;
/**
 * Decide o botão de citar a partir da medida: com texto mas rect zerado tenta
 * de novo (até `QUOTE_RETRIES`); sem texto, fora da vista ou com as tentativas
 * esgotadas, esconde. Pura para teste unitário; quem agenda e mexe no DOM é
 * o `updateQuoteButton`.
 * @param {{hasText: boolean, rect: {width: number, height: number, top: number, bottom: number}|null, tries: number, viewportHeight: number}} facts
 * @returns {{action: 'show'|'retry'|'hide'}}
 * @example quoteButtonDecision({hasText: true, rect: null, tries: 0, viewportHeight: 800}) // {action: 'retry'}
 */
export function quoteButtonDecision({hasText,rect,tries,viewportHeight}){
 if(!hasText)return {action:'hide'};
 if(!rect||(!rect.width&&!rect.height))return {action:tries<QUOTE_RETRIES?'retry':'hide'};
 if(rect.bottom<0||rect.top>viewportHeight)return {action:'hide'};
 return {action:'show'};
}
function updateQuoteButton(){
 clearTimeout(quoteTimer);
 quoteTimer=setTimeout(()=>{
  const selection=window.getSelection();
  const text=selectionQuoteOf(selection)?.text;
  const rect=text&&selection?.rangeCount?selection.getRangeAt(0).getBoundingClientRect():null;
  const decision=quoteButtonDecision({hasText:!!text,rect,tries:quoteTries,viewportHeight:innerHeight});
  if(decision.action==='retry'){quoteTries+=1;quoteTimer=setTimeout(updateQuoteButton,QUOTE_RETRY_MS);return;}
  quoteTries=0;
  if(decision.action!=='show'||!rect){hideQuoteButton();return;}
  /* Acima do trecho, centrado nele; sem espaço em cima, embaixo. */
  const pop=$('#quote-pop');
  $('#ask-here-btn').hidden=!selectionInPdf(selection)||!canAskHere();
  $('#quote-btn').hidden=false;$('#annotate-btn').hidden=!readerSelectionSnapshot(document);pop.hidden=false;
  const width=pop.offsetWidth,height=pop.offsetHeight;
  pop.style.left=`${Math.round(Math.max(8,Math.min(rect.left+rect.width/2-width/2,innerWidth-width-8)))}px`;
  pop.style.top=`${Math.round(rect.top-height-8>=8?rect.top-height-8:Math.min(rect.bottom+8,innerHeight-height-8))}px`;
 },120);
}
async function insertQuote(){
 const quote=quotePending||selectionQuoteOf(window.getSelection());
 quotePending=null;
 if(!quote)return;
 const {text,crop}=quote;
 const prompt=composerField();
 if(!prompt)return;
 /* A seleção da conversa/PDF sai ANTES de focar o campo (#110): com o composer
    focado, o `window.getSelection()` do Chromium é a seleção interna do
    textarea, e `removeAllRanges()` zerava o cursor recém-postado no fim. */
 window.getSelection()?.removeAllRanges();
 hideQuoteButton();
 if(crop){
  const gen=S.attachGen;
  try{if(!await attachCrop(crop,gen)||gen!==S.attachGen)return;}
  catch{if(gen===S.attachGen)toast(t('image.convertFailed'));return;}
 }
 const sep=!prompt.value?'':(prompt.value.endsWith('\n\n')?'':(prompt.value.endsWith('\n')?'\n':'\n\n'));
 const at=prompt.value.length;
 replaceComposerRange(prompt,at,at,sep+text.split('\n').map(line=>line?`> ${line}`:'>').join('\n')+'\n\n');
 prompt.focus();
 prompt.setSelectionRange(prompt.value.length,prompt.value.length);
 save();
}
/* Chat lateral → principal: insere o texto no rascunho SEM enviar e SEM tocar no
   que já estava digitado (append previsível — separador só quando já há texto).
   O envio continua sendo decisão do usuário; nenhum prompt sai daqui. Com
   `source`, a resposta entra como citação com a origem numa linha acima
   (pedido do Lucas, 2026-12-04): o tutor lê que aquilo veio do chat lateral,
   não que é o aluno quem afirma. */
export function insertMainDraft(text,source=''){
 const prompt=composerField();
 const body=String(text||'').trim();
 if(!prompt||!body)return false;
 const base=prompt.value;
 const sep=!base?'':(base.endsWith('\n\n')?'':(base.endsWith('\n')?'\n':'\n\n'));
 const quoted=source?`${source}\n${body.split('\n').map(line=>line?`> ${line}`:'>').join('\n')}`:body;
 replaceComposerRange(prompt,base.length,base.length,`${sep}${quoted}\n\n`);
 prompt.focus();
 prompt.setSelectionRange(prompt.value.length,prompt.value.length);
 save();
 return true;
}
/** @param {Blob} blob @returns {Promise<string>} */
const dataUrlOf=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});
function askHere(send){
 const selection=window.getSelection(),pdf=selectionInPdf(selection),quote=pdf&&pdfQuote(selection,pdf);
 hideQuoteButton();
 if(!selection||!pdf||!quote)return;
 const range=selection.getRangeAt(0).cloneRange();
 const passage=async()=>({text:quote.text,images:quote.crop?[{dataUrl:await dataUrlOf(await cropBlob(quote.crop))}]:[]});
 /* A seleção sai antes do foco: no WebKit, desfazê-la depois tira o cursor do campo e nada digitado entra. */
 selection.removeAllRanges();
 if(!openInlineAnswer({panel:pdf.panel,page:pdf.page,range,passage},send))selection.addRange(range);
}
/* Os listeners entram na mesma posição em que o chat sempre os registrou. */
/** @param {import('../tutor/inline-answer.mjs').Send} send */
export function installQuoteListeners(send){
 document.addEventListener('selectionchange',updateQuoteButton);
 $('#messages').addEventListener('scroll',hideQuoteButton,{passive:true});
 /* No modo rolagem quem rola é o #chat (o #messages cresce com o conteúdo):
    o botão de citar some do mesmo jeito quando a conversa anda. */
 $('#chat')?.addEventListener('scroll',hideQuoteButton,{passive:true});
 $('#quote-btn').addEventListener('mousedown',e=>{e.preventDefault();quotePending=selectionQuoteOf(window.getSelection());});
 $('#quote-btn').addEventListener('mouseleave',()=>{quotePending=null;});
 $('#quote-btn').addEventListener('click',()=>insertQuote());
 /* A resposta entre as linhas: o trecho é o mesmo do Citar. */
 $('#ask-here-btn').addEventListener('mousedown',e=>e.preventDefault());
 $('#ask-here-btn').addEventListener('click',()=>askHere(send));
 /** O trecho sai da seleção no apertar: o diálogo que abre a desfaz. */
 let note=null;
 $('#annotate-btn')?.addEventListener('mousedown',e=>{e.preventDefault();note=readerSelectionSnapshot(document);});
 $('#annotate-btn')?.addEventListener('click',()=>{
  const preset=note||readerSelectionSnapshot(document);
  note=null;hideQuoteButton();
  if(preset)openPdfNotes(preset).catch(error=>toast(error.message));
 });
}
