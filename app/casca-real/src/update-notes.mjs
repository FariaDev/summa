// @ts-check
/* As novidades vêm do texto da versão: cada item é uma linha com marcador, com o
   nome em negrito quando há (`**Nome** resto`). */
/** @param {string} notes @returns {{title:string, body:string}[]} @example noteItems('- **Busca** com ⌘K') // [{title:'Busca', body:'com ⌘K'}] */
export function noteItems(notes){
 return notes.split('\n').map(line=>/^\s*[-*]\s+(.+)$/.exec(line)?.[1]).filter(line=>line!==undefined).slice(0,6).map(line=>{
  const [,title='',body=line]=/^\*\*(.+?)\*\*[\s:.–-]*(.*)$/.exec(line)||[];
  return {title,body:body.replaceAll('**','')};
 });
}
