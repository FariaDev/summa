// @ts-check
/* Desenho das fórmulas no Composer (#56): troca cada fórmula fora da seleção
   pelo KaTeX e devolve o código quando a seleção encosta nela. Fórmula ainda
   aberta ou que o KaTeX recusa continua texto, sem aviso: nada pisca enquanto
   se digita. O leitor de tela lê o código (`aria-label`), não o desenho. */
import {StateEffect, StateField} from '@codemirror/state';
import {Decoration, EditorView, WidgetType} from '@codemirror/view';
import {composerFormulas, selectionTouches} from './composer-math.mjs';
import {createMathCache} from '../math-cache.mjs';

/** @typedef {import('./composer-math.mjs').ComposerFormula} ComposerFormula */

const katexLoaded=StateEffect.define();
/** @type {any} */ let katex=null;
/** @type {Promise<void>|null} */ let katexPromise=null;
const formulaHtml=createMathCache((tex,display)=>{
 try{return katex.renderToString(tex,{displayMode:display,throwOnError:true,trust:false,output:'html'});}catch{return null;}
});

class FormulaWidget extends WidgetType{
 /** @param {ComposerFormula} formula @param {string} html */
 constructor(formula,html){super();this.source=formula.source;this.display=formula.display;this.html=html;}
 /** @param {FormulaWidget} other */
 eq(other){return other.source===this.source&&other.display===this.display;}
 toDOM(){
  const box=document.createElement('span');
  box.className=this.display?'composer-math composer-math-display':'composer-math';
  box.setAttribute('aria-label',this.source);
  box.dataset.tex=this.source;
  const drawing=document.createElement('span');
  drawing.setAttribute('aria-hidden','true');
  drawing.innerHTML=this.html;
  box.append(drawing);
  return box;
 }
 ignoreEvent(){return false;}
}

/* O KaTeX (603 KiB) só carrega quando a primeira fórmula aparece; até lá ela
   fica como texto e o efeito redesenha quando o módulo chega. */
/** @param {EditorView} view */
function loadKatex(view){
 if(katexPromise)return;
 katexPromise=import('../../node_modules/katex/dist/katex.mjs')
  .then(module=>{katex=module.default||module;formulaHtml.reset();view.dispatch({effects:katexLoaded.of(null)});})
  .catch(()=>{katexPromise=null;});
}

const formulasField=StateField.define({
 create:state=>composerFormulas(state.doc.toString()),
 update:(formulas,tr)=>tr.docChanged?composerFormulas(tr.state.doc.toString()):formulas,
});

/** @param {import('@codemirror/state').EditorState} state */
function formulaDecorations(state){
 if(!katex)return Decoration.none;
 const ranges=state.selection.ranges;
 const marks=[];
 for(const formula of state.field(formulasField)){
  if(selectionTouches(formula,ranges))continue;
  const html=formulaHtml.render(formula.tex,formula.display);
  if(html)marks.push(Decoration.replace({widget:new FormulaWidget(formula,html)}).range(formula.from,formula.to));
 }
 return Decoration.set(marks);
}

const decorationsField=StateField.define({
 create:formulaDecorations,
 update(decorations,tr){
  const ready=tr.effects.some(effect=>effect.is(katexLoaded));
  return tr.docChanged||tr.selection||ready?formulaDecorations(tr.state):decorations;
 },
 provide:field=>EditorView.decorations.from(field),
});

const katexLoader=EditorView.updateListener.of(update=>{
 if(!katex&&update.state.field(formulasField).length)loadKatex(update.view);
});

/**
 * Extensão do CodeMirror que desenha o LaTeX do Composer.
 * @returns {import('@codemirror/state').Extension}
 * @example new EditorView({extensions:[composerMathExtension()]})
 */
export function composerMathExtension(){
 return [formulasField,decorationsField,katexLoader];
}
