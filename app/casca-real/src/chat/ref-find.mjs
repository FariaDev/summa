// @ts-check
/* As citações de PDF num texto: `Limites.pdf, p. 7`. Sem DOM, porque dois lados
   usam a mesma leitura: a conversa, que faz o link, e a casca, que confere se a
   página existe. Nome e página são decididos no núcleo (`pdfref.bend`).

   O candidato pode ter ESPAÇO ("Lista 2.pdf") e vem com a frase à esquerda
   ("veja o arquivo Lista 2.pdf"): por isso a classe aceita espaço (quebras de
   linha não) e o corte da esquerda é palavra a palavra, sem teto de tentativas
   — o teto é o tamanho do candidato (`maxCandidate` do núcleo). */
import refCore from '../generated/pdfref.core.js';

const REF_HINT=/[^\s()\[\]{}<>",;:][^()\[\]{}<>",;:\n\r\t]{0,199}?\.pdf/gi;
function bendNameList(names){let out={$:'Nil'};for(let i=names.length-1;i>=0;i--)out={$:'Con',head:names[i],tail:out};return out;}
/* O candidato do regex pode trazer palavras coladas à esquerda ("veja o
   Limites.pdf", "e o resumo está no arquivo Lista 2.pdf"): o núcleo só conhece o
   nome inteiro, então o host encurta da esquerda até casar (ou desiste quando
   não há mais espaço). O primeiro casamento é o nome MAIS LONGO — "Lista
   2.pdf" antes de "2.pdf". */
function matchName(candidate,names){
 let probe=candidate;
 for(;;){
  const known=refCore.knownName(probe,names);
  if(known.$==='Some')return {name:known.value,offset:candidate.length-probe.length};
  const cut=probe.indexOf(' ');
  if(cut<0)return null;
  probe=probe.slice(cut+1);
 }
}

/**
 * As citações de `text` aos arquivos de `names`, na ordem em que aparecem.
 * @param {string} text @param {string[]} names nomes da biblioteca
 * @returns {Array<{start: number, end: number, name: string, page: number}>}
 * @example findRefs('veja Limites.pdf, p. 7', ['Limites.pdf']) // [{start: 5, end: 22, name: 'Limites.pdf', page: 7}]
 */
export function findRefs(text,names){
 const found=[];
 if(!names.length||!/\.pdf/i.test(text))return found;
 const list=bendNameList(names);
 let cursor=0;
 for(const hit of text.matchAll(REF_HINT)){
  const candidate=hit[0];
  const named=matchName(candidate,list);
  if(!named)continue;
  const start=hit.index+named.offset;
  if(start<cursor)continue;
  const cue=refCore.cueFrom(text.slice(hit.index+candidate.length));
  if(cue.$!=='Some')continue;
  const page=Number(cue.value.page);
  if(!Number.isFinite(page)||page<1)continue;
  const end=hit.index+candidate.length+Number(cue.value.length);
  found.push({start,end,name:named.name,page});
  cursor=end;
 }
 return found;
}
