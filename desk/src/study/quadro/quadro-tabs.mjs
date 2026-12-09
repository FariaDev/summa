// @ts-check
import {labelBtn,save} from '../../state.mjs';

/** @typedef {{id: string, name: string, path?: string}} QuadroPiece */
/* O leitor de verdade é o PdfPanel (load sem boolean de volta, #690-4). */
/** @typedef {{el: HTMLElement, path: string|null, load: (path: string) => Promise<unknown>}} QuadroReader */

/** @type {WeakMap<HTMLElement, QuadroReader>} */
const tabReaders=new WeakMap();

/** @param {KeyboardEvent} event */
function navigateTabs(event){
 const tabs=Array.from(/** @type {HTMLElement} */ (event.currentTarget).querySelectorAll('button'));
 const index=tabs.indexOf(/** @type {HTMLButtonElement} */ (event.target));
 if(index<0)return;
 const next={Home:0,End:tabs.length-1,ArrowLeft:(index+tabs.length-1)%tabs.length,ArrowRight:(index+1)%tabs.length}[event.key];
 if(next===undefined)return;
 event.preventDefault();
 tabs[next].focus();
 tabs[next].click();
}

/** @param {QuadroPiece} material @param {QuadroReader} reader @param {number} index */
function createPieceTab(material,reader,index){
 const button=document.createElement('button');
 button.type='button';button.id=`quadro-tab-${index}`;button.dataset.pieceTab=material.id;
 button.setAttribute('role','tab');button.setAttribute('aria-controls',material.path?'quadro-reader':'quadro-piece');
 const label=document.createElement('span');label.textContent=material.name;
 button.title=material.name;labelBtn(button,material.path?'file':'book','');button.append(label);
 return button;
}

/**
 * Pinta as abas sem recriar o botão focado ao trocar de material.
 * @param {HTMLElement} list
 * @param {QuadroPiece[]} materials
 * @param {QuadroReader} [reader]
 * @param {string} [open]
 * @param {(piece: QuadroPiece) => void} [select]
 * @example renderQuadroTabs(tablist, materials, primaryReader, 'm1')
 */
export function renderQuadroTabs(list,materials,reader,open='',select){
 const current=[...list.querySelectorAll('button')];
 const previous=tabReaders.get(list);
 list.hidden=!reader||!materials.length;
 if(previous&&(list.hidden||previous!==reader)){
  previous.el.removeAttribute('id');
  previous.el.removeAttribute('role');
  previous.el.removeAttribute('aria-labelledby');
 }
 if(list.hidden||!reader){list.replaceChildren();tabReaders.delete(list);return;}
 reader.el.id='quadro-reader';
 reader.el.setAttribute('role','tabpanel');
 const sameTabs=previous===reader&&current.length===materials.length
  &&materials.every((m,i)=>current[i].dataset.pieceTab===m.id&&current[i].textContent===m.name);
 const tabs=sameTabs?current:materials.map((m,i)=>createPieceTab(m,reader,i));
 if(!sameTabs)list.replaceChildren(...tabs);
 tabReaders.set(list,reader);
 list.onkeydown=navigateTabs;
 const selected=tabs.find(button=>button.dataset.pieceTab===open);
 if(selected?.getAttribute('aria-controls')==='quadro-reader')reader.el.setAttribute('aria-labelledby',selected.id);
 else reader.el.removeAttribute('aria-labelledby');
 for(const [i,button] of tabs.entries()){
  const material=materials[i];
  button.onclick=()=>{
   select?.(material);
   if(!material.path||reader.path===material.path)return;
   void reader.load(material.path);
   save();
  };
  button.setAttribute('aria-selected',String(button===selected));
  button.tabIndex=button===(selected||tabs[0])?0:-1;
 }
}
