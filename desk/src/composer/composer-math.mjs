// @ts-check
/* Fórmulas do Composer (#56): onde estão no texto digitado e quais mostram o
   código. A gramática é a mesma do chat (`mathSpans` em stream-blocks.mjs), para
   o Composer nunca desenhar uma fórmula que a resposta não desenharia. Módulo
   puro: o editor (composer-field-element.mjs) só aplica o resultado. */
import {mathSpans} from '../chat/stream-blocks.mjs';

/** @typedef {{from:number, to:number, tex:string, display:boolean, source:string}} ComposerFormula */

/** @type {Array<[string,string,boolean]>} */
const DELIMITERS=[['$$','$$',true],['\\[','\\]',true],['\\(','\\)',false],['$','$',false]];
const QUOTE_CONTINUATION=/\n[ \t]*>[ \t]?/g;

function lineStartsQuote(text,from){
 const lineStart=text.lastIndexOf('\n',from-1)+1;
 return /^[ \t]*>/.test(text.slice(lineStart,from));
}

/**
 * Converte um trecho de fórmula na fonte que o KaTeX recebe.
 * @param {string} text documento inteiro
 * @param {{start:number,end:number}} span
 * @returns {ComposerFormula}
 * @example formulaAt('a $x$', {start:2,end:5}) // {from:2,to:5,tex:'x',display:false,source:'$x$'}
 */
export function formulaAt(text,span){
 const source=text.slice(span.start,span.end);
 const [open,close,display]=DELIMITERS.find(([o,c])=>source.startsWith(o)&&source.endsWith(c)&&source.length>=o.length+c.length)||DELIMITERS[3];
 let tex=source.slice(open.length,source.length-close.length);
 if(lineStartsQuote(text,span.start))tex=tex.replace(QUOTE_CONTINUATION,'\n');
 return {from:span.start,to:span.end,tex,display:Boolean(display),source};
}

/**
 * Fórmulas completas do texto, na ordem; código (crase/cerca) fica de fora e uma
 * fórmula ainda aberta não aparece, então ela continua como texto.
 * @param {string} text
 * @returns {ComposerFormula[]}
 * @example composerFormulas('$a$ e $$b$$') // [{from:0,to:3,...},{from:6,to:11,...}]
 */
export function composerFormulas(text){
 const value=String(text??'');
 if(!value.includes('$')&&!value.includes('\\'))return [];
 return mathSpans(value).map(span=>formulaAt(value,span)).filter(formula=>formula.tex.trim());
}

/**
 * A seleção toca a fórmula? Encostar no limite conta, para o cursor que chega
 * pela seta ou pelo clique já mostrar o código.
 * @param {{from:number,to:number}} formula
 * @param {ReadonlyArray<{from:number,to:number}>} ranges seleções do editor
 * @returns {boolean}
 * @example selectionTouches({from:2,to:5}, [{from:5,to:5}]) // true
 */
export function selectionTouches(formula,ranges){
 return ranges.some(range=>range.from<=formula.to&&range.to>=formula.from);
}
