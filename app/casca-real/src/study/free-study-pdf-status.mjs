// @ts-check
import {$} from '../state.mjs';
import {t,text as translated} from '../ui-text.mjs';
import {modelLabel,statusPhrase} from '../materials/model.mjs';
import {freeState} from './free-study-base.mjs';

/* Aba Livre — Montar PDF: o modelo atual, a frase do rodapé e as contagens da
   prévia. Saiu de `free-study-pdf.mjs` para o arquivo não passar do teto de
   linhas (#559); o desenho continua o mesmo. */

/**
 * O modelo e as opções do painel; sem painel, o Livre.
 * @returns {any}
 * @example pdfModelNow() // {model: 'livre', options: {}}
 */
export function pdfModelNow(){
 const panel=/** @type {any} */ (freeState.modelPanel);
 return panel?panel.get():{model:'livre',options:{}};
}
/* Sem pedido e sem memória o rodapé fica mudo (#559): "Pedido sem modelo" dizia
   o óbvio e ocupava a linha das ações. */
export function paintModelStatus(){
 const {model}=pdfModelNow();
 const status=$('#free-pdf-status');
 if(status){const phrase=freeState.modelSource==='default'?'':translated(statusPhrase(freeState.modelSource,model));status.textContent=phrase;status.title=phrase;}
 const label=$('#free-pdf-view-label');
 if(label)label.textContent=t('free.preview.label',{model:translated(modelLabel(model))});
}
/** @param {any[]} [segments] @param {any[]} [errors] */
export function paintCounts(segments,errors){
 const node=$('#free-pdf-counts');
 if(!node)return;
 const formulas=(Array.isArray(segments)?segments:[]).filter(segment=>segment&&segment.type==='math').length;
 const bad=Array.isArray(errors)?errors.length:0;
 let text=formulas===0?t('free.counts.none'):t('free.counts.formulas',{count:formulas});
 if(bad)text+=', '+t('free.counts.bad',{count:bad});
 node.textContent=text;
}
