// @ts-check
import quadro from '../../generated/quadroview.core.js';

/** @typedef {{tabs: string[], open: string}} QuadroState */
/** @typedef {{id: string, path?: string}} QuadroTab */

/**
 * Lê do desk.json apenas entradas de sessão e identidades de peça válidas.
 * @param {unknown} value
 * @returns {Record<string, QuadroState>}
 * @example sanitizeQuadro({ 'free:a': {tabs: ['m1'], open: 'm1'} })
 */
export function sanitizeQuadro(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return {};
 return Object.fromEntries(Object.entries(value).flatMap(([key,entry])=>{
  if(!/^free:[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(key)||!Array.isArray(entry?.tabs))return [];
  const ids=/** @type {unknown[]} */ (entry.tabs).filter(id=>typeof id==='string');
  const tabs=[...new Set(ids.filter(Boolean))];
  return [[key,{tabs,open:typeof entry.open==='string'?entry.open:''}]];
 }));
}

/**
 * Reconcilia o manifesto em ordem de entrada com a última aba aberta. Um
 * caminho explícito identifica o PDF do leitor atual (ou o layout legado).
 * @param {QuadroTab[]} materials
 * @param {string} open
 * @param {string} [readerPath]
 * @returns {QuadroState}
 * @example restoreQuadro([{id:'m1',path:'/a.pdf'}], 'material-removido')
 */
export function restoreQuadro(materials,open,readerPath){
 const tabs=materials.map(material=>material.id);
 const preferred=(readerPath&&materials.find(material=>material.path===readerPath)?.id)||open;
 const list=tabs.reduceRight((tail,head)=>({$:'Con',head,tail}),/** @type {any} */ ({$:'Nil'}));
 return {tabs,open:quadro.restoreTab(list,preferred)};
}
