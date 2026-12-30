// @ts-check
/* `<summa-composer>` (#56): o campo do tutor sobre o CodeMirror 6, com o LaTeX
   desenhado pelo KaTeX enquanto se digita e o código de volta quando a seleção
   encosta na fórmula (como o Obsidian). Um contenteditable feito à mão foi
   descartado na issue: cursor, desfazer, IME e colar viram fonte de bug.
   A casca imita a parte do <textarea> que a Mesa usa (`value`, seleção, foco,
   `input`), então fila, rascunho, menu `/`, menções e citação seguem iguais. */
import {Compartment, EditorSelection, EditorState, Transaction} from '@codemirror/state';
import {EditorView, keymap, placeholder as placeholderText} from '@codemirror/view';
import {history, historyKeymap, standardKeymap} from '@codemirror/commands';
import {composerMathExtension} from './composer-math-view.mjs';
import {hidesPaste} from '../paste-image.mjs';

/* Atributos que a Mesa põe no campo (i18n, menu `/`, menções) e que valem no
   nó editável, onde o leitor de tela e o foco estão. `aria-expanded` fica só no
   campo: `textbox` não o aceita, e `aria-activedescendant` já diz a opção. */
const MIRRORED=['aria-label','aria-describedby','aria-controls','aria-activedescendant','aria-autocomplete','aria-haspopup','aria-owns'];
/* O ⏎ fica com a Mesa (enviar, fila, menus); sem atalho aqui, o ⇧⏎ quebra a
   linha pelo caminho nativo, que o CodeMirror lê do DOM. */
const KEYS=[...standardKeymap.filter(binding=>binding.key!=='Enter'),...historyKeymap];

/* Colar só imagem é da bandeja de anexos (chat-attachments.mjs): o CodeMirror
   não troca a seleção por um texto vazio, como o <textarea> também não trocava. No Linux o evento
   pode vir vazio: a bandeja lê o que era e devolve o texto por `insertText`. */
function imageOnlyPaste(event){
 const clipboard=event.clipboardData;
 if(!clipboard||clipboard.getData('text/plain'))return false;
 return [...clipboard.items].some(item=>item.kind==='file')||hidesPaste(clipboard);
}

/* Arquivo solto no campo vai para os anexos (chat-attachments.mjs); o
   CodeMirror leria o texto dele (um PDF sem compressão passa) para o rascunho. */
/** @param {DragEvent} event */
function fileDrop(event){return Boolean(event.dataTransfer?.files?.length);}

/* Sem seleção, recortar e copiar não fazem nada, como no <textarea>; o
   CodeMirror levaria a linha inteira. */
/** @param {ClipboardEvent} _event @param {EditorView} view */
function emptyClipboard(_event,view){return view.state.selection.ranges.every(range=>range.empty);}

function contentAttributes(host){
 const attrs={id:'prompt',spellcheck:'true'};
 for(const name of MIRRORED){const value=host.getAttribute(name);if(value!==null)attrs[name]=value;}
 return attrs;
}

class SummaComposer extends HTMLElement{
 static observedAttributes=[...MIRRORED,'placeholder','disabled'];
 constructor(){
  super();
  this.attrs=new Compartment();
  this.hint=new Compartment();
  this.lock=new Compartment();
  this.view=null;
 }
 connectedCallback(){
  if(this.view)return;
  this.view=new EditorView({parent:this,state:EditorState.create({doc:'',extensions:this.extensions()})});
  this.view.contentDOM.addEventListener('input',event=>event.stopPropagation());
  this.view.contentDOM.addEventListener('focus',()=>this.dispatchEvent(new FocusEvent('focus')));
  this.view.contentDOM.addEventListener('blur',()=>this.dispatchEvent(new FocusEvent('blur')));
 }
 extensions(){
  return [
   history(),keymap.of(KEYS),EditorView.lineWrapping,composerMathExtension(),
   this.attrs.of(EditorView.contentAttributes.of(contentAttributes(this))),
   this.hint.of(placeholderText(this.placeholder)),
   this.lock.of(EditorView.editable.of(!this.disabled)),
   EditorView.domEventHandlers({paste:imageOnlyPaste,drop:fileDrop,cut:emptyClipboard,copy:emptyClipboard}),
   EditorView.updateListener.of(update=>this.announce(update)),
  ];
 }
 /* Só edição de quem usa (digitar, colar, apagar, desfazer) avisa a Mesa. */
 /** @param {import('@codemirror/view').ViewUpdate} update */
 announce(update){
  const typed=update.transactions.some(tr=>tr.docChanged&&tr.annotation(Transaction.userEvent)!==undefined);
  if(typed)this.dispatchEvent(new Event('input',{bubbles:true}));
 }
 attributeChangedCallback(name){
  if(!this.view)return;
  this.view.dispatch({effects:this.reconfigured(name)});
 }
 /** @param {string} name */
 reconfigured(name){
  if(name==='placeholder')return this.hint.reconfigure(placeholderText(this.placeholder));
  if(name==='disabled')return this.lock.reconfigure(EditorView.editable.of(!this.disabled));
  return this.attrs.reconfigure(EditorView.contentAttributes.of(contentAttributes(this)));
 }
 get disabled(){return this.hasAttribute('disabled');}
 set disabled(locked){this.toggleAttribute('disabled',Boolean(locked));}
 get placeholder(){return this.getAttribute('placeholder')||'';}
 set placeholder(text){this.setAttribute('placeholder',String(text));}
 /* Como no <textarea>: trocar o valor por código não dispara `input`, troca
    CRLF por LF, põe o cursor no fim e zera o desfazer, para o ⌘Z não trazer o
    rascunho de outra conversa. */
 get value(){return this.view?.state.doc.toString()??'';}
 set value(text){
  const view=this.view;if(!view)return;
  const next=String(text??'').replace(/\r\n?/g,'\n');
  if(next===this.value)return;
  view.setState(EditorState.create({doc:next,selection:{anchor:next.length},extensions:this.extensions()}));
 }
 get selectionStart(){return this.view?.state.selection.main.from??0;}
 set selectionStart(start){this.setSelectionRange(start,Math.max(start,this.selectionEnd));}
 get selectionEnd(){return this.view?.state.selection.main.to??0;}
 set selectionEnd(end){this.setSelectionRange(Math.min(this.selectionStart,end),end);}
 /** @param {number} start @param {number} end */
 setSelectionRange(start,end){
  const view=this.view;if(!view)return;
  const length=view.state.doc.length,clamp=n=>Math.max(0,Math.min(length,Number(n)||0));
  view.dispatch({selection:EditorSelection.single(clamp(start),clamp(end)),scrollIntoView:true});
 }
 /* Inserir onde está o cursor como quem digita: entra no desfazer e dispara
    `input` (citação, menção e menu `/` usam). */
 /** @param {string} text */
 insertText(text){
  const view=this.view;if(!view)return;
  view.dispatch(view.state.replaceSelection(String(text)),{userEvent:'input.paste',scrollIntoView:true});
 }
 focus(){this.view?.focus();}
 blur(){this.view?.contentDOM.blur();}
}

if(!customElements.get('summa-composer'))customElements.define('summa-composer',SummaComposer);
