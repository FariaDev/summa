// @ts-check
/* Divisão pura do texto do stream em prefixo estável + último trecho.
 *
 * O tutor repinta a resposta a cada ~80 ms (`chat-message-view.mjs`). Repintar
 * o Markdown inteiro custa caro porque o `marked`, o DOMPurify e o DOM refazem
 * todos os blocos já fechados. Aqui só se decide, sem DOM, onde termina o
 * último bloco que pode ser reaproveitado. O aplicador (`chat-stream-view.mjs`)
 * guarda o HTML dos blocos estáveis e redesenha apenas o resto.
 *
 * A regra é conservadora: um corte só vale entre blocos de topo, depois de
 * linha em branco, sem cerca/fórmula/HTML/referência atravessando. Na dúvida,
 * o chamador cai no desenho completo (é melhor gastar CPU do que mostrar
 * errado). */

/* Mesmo par de fórmulas que o `markdown.mjs` substitui antes do `marked`:
 * `$$…$$`, `\[…\]` e `\(…\)` atravessam parágrafos; um `$…$` solto não passa
 * de uma linha. O `markdown.mjs` importa esta fonte para não haver duas regex.
 * O `$` solto segue a regra usual: abertura não é seguida de espaço, o
 * fechamento não é precedido de espaço nem seguido de dígito — preço
 * ("custa $5 e $6") continua texto (o `$5 e $` fecharia com espaço antes).
 * Um cifrão só delimita fórmula se a sequência de barras que o precede for par. */
const DOLLAR=String.raw`(?<!(?<!\\)\\(?:\\\\)*)\$`;
const DISPLAY_DOLLAR=String.raw`${DOLLAR}\$`;
const SINGLE_DOLLAR=String.raw`(?<!\$)${DOLLAR}(?!\$)`;
const MATH_SOURCE=String.raw`${DISPLAY_DOLLAR}([\s\S]*?)${DISPLAY_DOLLAR}|\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)|${SINGLE_DOLLAR}(?!\s)((?:\\[^\n]|[^\\\n$])*?)(?<!\s)${DOLLAR}(?!\$|\d)`;
const BLOCK_MATH_OPENER=String.raw`${DISPLAY_DOLLAR}|\\\[|\\\(`;
const BLOCK_MATH_OPENER_RE=new RegExp(BLOCK_MATH_OPENER,'g');
const SINGLE_MATH_OPENER_RE=new RegExp(String.raw`${SINGLE_DOLLAR}(?=[A-Za-z\\({])`,'g');
const DOLLAR_RE=new RegExp(DOLLAR);
const MATH_SYNC_RE=new RegExp(MATH_SOURCE,'g');

/* Código nunca é lido como fórmula, no vivo nem no final (auditoria rodada
 * 5, D3): cerca (fechada ou ainda aberta no stream) e crase inline fechada.
 * Uma única noção de "fora de código" compartilhada por `mathSpans`,
 * `openMathRange` e o que mais detectar matemática. */
const INLINE_CODE=/(?:(?<!`)(?<!(?<!\\)\\(?:\\\\)*)|(?<=(?<!\\)\\(?:\\\\)*`))(`+)(?!`)(?:(?!\r?\n[ \t]*\r?\n).)+?(?<!`)\1(?!`)/gs;

function hasMathTrigger(value){
 return value.includes('$')||value.includes('\\(')||value.includes('\\[');
}

function fenceRangesFromLines(value,lines){
  const ranges=[];
  /** @type {ReturnType<typeof opensFence>} */
  let fence=null;
  let openStart=0;
  let indentedEnd=0;
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    if(line.start<indentedEnd)continue;
    const body=line.body;
    if(fence){
      if(closesFence(body,fence)){ranges.push({start:openStart,end:line.end});fence=null;}
      else if(line.end>=value.length){ranges.push({start:openStart,end:value.length});}
    }else{
      const opened=opensFence(body);
      if(opened){
        fence=opened;openStart=line.start;
        if(line.end>=value.length){ranges.push({start:openStart,end:value.length});}
      }else if(body.startsWith('    ')){
        INDENTED_BACKTICK_FENCE.lastIndex=line.start;
        if(INDENTED_BACKTICK_FENCE.test(value)){
          indentedEnd=INDENTED_BACKTICK_FENCE.lastIndex;
          ranges.push({start:line.start,end:indentedEnd});
        }
      }
    }
  }
  return ranges;
}

function inRanges(ranges,index,length){
  const end=index+(length||1);
  let low=0,high=ranges.length-1;
  while(low<=high){
    const mid=(low+high)>>1;
    const range=ranges[mid];
    if(range.end<=index)low=mid+1;
    else if(range.start>=end)high=mid-1;
    else return true;
  }
  return false;
}

function codeRangesWithLines(value,lines){
  if(!value)return [];
  const hasBacktick=value.includes('`');
  const hasTilde=value.includes('~');
  if(!hasBacktick&&!hasTilde)return [];
  const fences=fenceRangesFromLines(value,lines);
  if(!hasBacktick)return fences;
  const ranges=fences.length?[...fences]:[];
  let cursor=0;
  const scanGap=(start,end)=>{
    if(start>=end)return;
    const firstTick=value.indexOf('`',start);
    if(firstTick===-1||firstTick>=end)return;
    const slice=value.slice(start,end);
    INLINE_CODE.lastIndex=0;
    for(let match=INLINE_CODE.exec(slice);match;match=INLINE_CODE.exec(slice)){
      ranges.push({start:start+match.index,end:start+match.index+match[0].length});
      if(!match[0].length)INLINE_CODE.lastIndex+=1;
    }
  };
  for(const fence of fences){
    if(cursor<fence.start)scanGap(cursor,fence.start);
    cursor=Math.max(cursor,fence.end);
  }
  if(cursor<value.length)scanGap(cursor,value.length);
  if(fences.length&&ranges.length>fences.length)ranges.sort((a,b)=>a.start-b.start);
  return ranges;
}

/**
 * Trechos de código (cercas e crases) onde `$`, `$$`, `\[` e `\(` são texto.
 * @param {string} text
 * @returns {Array<{start:number,end:number}>} faixas ordenadas, sem sobrepor
 * @example codeRanges('use `echo $HOME`') // [{start:4,end:16}]
 */
export function codeRanges(text){
  const value=String(text??'');
  if(!value||(!value.includes('`')&&!value.includes('~')))return [];
  return codeRangesWithLines(value,linesOf(value));
}

function collectMathSpans(value,codes,includeCrossing){
 if(!hasMathTrigger(value))return [];
 const out=[];
 MATH_SYNC_RE.lastIndex=0;
 let codeIndex=0;
 for(let match=MATH_SYNC_RE.exec(value);match;match=MATH_SYNC_RE.exec(value)){
  const start=match.index;
  while(codeIndex<codes.length&&codes[codeIndex].end<=start)codeIndex++;
  const code=codes[codeIndex];
  if(code&&code.start<=start){
   MATH_SYNC_RE.lastIndex=code.end;
   continue;
  }
  const end=start+match[0].length;
  if(includeCrossing||!(code&&code.start<end))out.push({start,end});
 }
 return out;
}

function* mathPairs(text,codes){
 if(!hasMathTrigger(text))return;
 const pattern=new RegExp(MATH_SOURCE,'g');
 let codeIndex=0;
 for(let match=pattern.exec(text);match;match=pattern.exec(text)){
  const start=match.index;
  while(codeIndex<codes.length&&codes[codeIndex].end<=start)codeIndex++;
  const code=codes[codeIndex];
  if(code&&code.start<=start){
   pattern.lastIndex=code.end;
   continue;
  }
  yield {match,crossesCode:!!code&&code.start<start+match[0].length};
 }
}

/**
 * Fórmulas fora de código, com as capturas dos delimitadores na ordem do texto.
 * @param {string} text
 * @returns {IterableIterator<RegExpExecArray>}
 * @example [...mathMatches('a $x$')][0][0] // '$x$'
 */
export function* mathMatches(text){
 const value=String(text??'');
 if(!hasMathTrigger(value))return;
 for(const {match,crossesCode} of mathPairs(value,codeRanges(value))){
  if(!crossesCode)yield match;
 }
}

/**
 * Trechos que o `markdown.mjs` transforma em KaTeX, na ordem do texto.
 * @param {string} text
 * @returns {Array<{start:number,end:number}>}
 * @example mathSpans('a $$x$$ b') // [{start:2,end:7}]
 */
export function mathSpans(text){
 const value=String(text??'');
 if(!hasMathTrigger(value))return [];
 return collectMathSpans(value,codeRanges(value),false);
}

/* HTML cru pode engolir parágrafos (um `<details>` aberto atravessa linha em
   branco) e o `marked`/DOMPurify não fecham o bloco no mesmo lugar quando o
   texto é cortado. Qualquer tag de bloco em início de linha desliga o corte. */
const RAW_HTML=/<(?:\/?[A-Za-z][\w:-]*(?:\s[^<>]*)?\/?>|!--|\?|![A-Za-z])/;
const RAW_HTML_LINE=/^[ \t]*<[A-Za-z!/?]/m;
/* Definição de link/imagem (ou nota) vale para o documento inteiro: um uso no
   trecho novo poderia resolver só porque a definição ficou no prefixo. */
const REFERENCE_DEFINITION=/^ {0,3}\[[^\]\n]+\]:[ \t]?/m;
const LIST_MARKER=/^ {0,3}(?:[-+*]|\d{1,9}[.)])(?:[ \t]+|$)/;
const PARTIAL_ORDERED_MARKER=/^ {0,3}\d{1,9}$/;
const FENCE_OPEN=/^ {0,3}(`{3,}|~{3,})(.*)$/;
const INDENTED_BACKTICK_FENCE=/( {4,})(`{3,})[^`\r\n]*\r?\n(?:(?:\1[^\r\n]*|(?!\1)[ \t]*)\r?\n)*?\1\2`*[ \t]*(?:\r?\n|$)/y;
const FENCE_ANY=/^(?:[ \t]*>[ \t]*)*[ \t]*(?:`{3,}|~{3,})/;

function no(reason){return {reusable:false,stableEnd:0,safeEnds:[],reason};}

function linesOf(text){
 const lines=[];
 let start=0;
 const len=text.length;
 for(let index=0;index<len;index++){
  if(text.charCodeAt(index)!==10)continue;
  const bodyEnd=index>start&&text.charCodeAt(index-1)===13?index-1:index;
  lines.push({start,end:index+1,body:text.slice(start,bodyEnd)});
  start=index+1;
 }
 if(start<len){
  const bodyEnd=text.charCodeAt(len-1)===13?len-1:len;
  lines.push({start,end:len,body:text.slice(start,bodyEnd)});
 }
 return lines;
}

function opensFence(body){
 const first=body.charCodeAt(0);
 if(first!==96&&first!==126&&first!==32)return null;
 const match=FENCE_OPEN.exec(body);
 if(!match)return null;
 /* Cerca de crase com crase na info string não é cerca (CommonMark). */
 if(match[1][0]==='`'&&match[2].includes('`'))return null;
 return {char:match[1][0],length:match[1].length};
}

function closesFence(body,fence){
 if(!fence)return false;
 const len=body.length;
 let i=0;
 while(i<len&&i<3&&body.charCodeAt(i)===32)i++;
 const ch=fence.char.charCodeAt(0);
 let count=0;
 while(i<len&&body.charCodeAt(i)===ch){count++;i++;}
 if(count<fence.length)return false;
 while(i<len){
  const c=body.charCodeAt(i);
  if(c!==32&&c!==9)return false;
  i++;
 }
 return true;
}

function blockOpenStart(text,spans,codes){
 if(!hasMathTrigger(text))return -1;
 BLOCK_MATH_OPENER_RE.lastIndex=0;
 for(let match=BLOCK_MATH_OPENER_RE.exec(text);match;match=BLOCK_MATH_OPENER_RE.exec(text)){
  if(!spanAt(spans,match.index,match[0].length)&&!inRanges(codes,match.index,match[0].length))return match.index;
 }
 return -1;
}

/* Fórmula aberta no fim do stream (auditoria rodada 5, D3): o índice onde
   começa o delimitador sem fechamento, ou -1. `$$`, `\[` e `\(` valem até o
   fim do texto (atravessam parágrafos, como o `markup`); o `$` solto só vale
   até a quebra de linha e só quando parece fórmula (letra, `{`, `(` ou `\`
   depois do `$`) — preço ("custa $5 e $6") continua texto. Só o que está fora
   das fórmulas já fechadas (`spans`) conta; o mais antigo vale, porque tudo
   dali até o fim é a fórmula em chegada. Sem DOM, puro como o resto. */
function spanAt(spans,index,length){
 const end=index+(length||1);
 let low=0,high=spans.length-1;
 while(low<=high){
  const mid=(low+high)>>1;
  const span=spans[mid];
  if(span.end<=index)low=mid+1;
  else if(span.start>=end)high=mid-1;
  else return index>=span.start&&index<span.end?span:null;
 }
 return null;
}

/* `$` solto que abre fórmula: fora de par fechado, de `$$` e de código, com
   cara de fórmula depois e sem outro `$` não escapado na mesma linha. */
function singleOpenStart(text,spans,codes){
 if(!text.includes('$'))return -1;
 SINGLE_MATH_OPENER_RE.lastIndex=0;
 for(let match=SINGLE_MATH_OPENER_RE.exec(text);match;match=SINGLE_MATH_OPENER_RE.exec(text)){
  const i=match.index;
  if(spanAt(spans,i,1))continue;
  if(inRanges(codes,i,1))continue;
  const lineEnd=text.indexOf('\n',i+1);
  const line=text.slice(i+1,lineEnd<0?text.length:lineEnd);
  if(DOLLAR_RE.test(line))continue;
  return i;
 }
 return -1;
}

/**
 * O trecho aberto da fórmula no fim do texto, para o stream vivo esconder a
 * fonte crua até fechar. `null` sem delimitador aberto.
 * @param {string} text
 * @returns {{start:number,end:number}|null}
 * @example openMathRange('a $$\\int_0^1') // {start:2,end:11}
 * @example openMathRange('custa $5 e $6') // null
 */
export function openMathRange(text){
 const value=String(text??'');
 if(!value||!hasMathTrigger(value))return null;
 const codes=codeRanges(value);
 // Um par que cruza código fica em texto, mas seus delimitadores já fecharam.
 const spans=collectMathSpans(value,codes,true);
 const block=blockOpenStart(value,spans,codes);
 if(block>=0)return {start:block,end:value.length};
 const single=singleOpenStart(value,spans,codes);
 if(single>=0){
  const lineEnd=value.indexOf('\n',single+1);
  return {start:single,end:lineEnd<0?value.length:lineEnd};
 }
 return null;
}

/* Mascara código (com espaços) e fórmulas fechadas (com 'M') em passagem única
   O(N) antes de testar HTML cru: `#include <iostream>` em código e `$0<x + 1$
   e $y>0$` em fórmula nunca parecem tag HTML; `<div $x$>` continua `<div M>`
   e segue bloqueando o corte. */
function textOutsideCodeAndMath(value,codes,spans){
 if(!codes.length&&!spans.length)return value;
 const parts=[];
 let cursor=0,ci=0,si=0;
 while(ci<codes.length||si<spans.length){
  let next,isMath;
  if(ci<codes.length&&(si>=spans.length||codes[ci].start<=spans[si].start)){
   next=codes[ci++];isMath=false;
  }else{
   next=spans[si++];isMath=true;
  }
  if(next.end<=cursor)continue;
  const from=Math.max(cursor,next.start);
  if(from>cursor)parts.push(value.slice(cursor,from));
  parts.push(isMath?'M':' ');
  cursor=next.end;
 }
 if(cursor<value.length)parts.push(value.slice(cursor));
 return parts.join('');
}

function hasRawHtml(value,codes,spans){
 if(!value.includes('<'))return false;
 const outside=textOutsideCodeAndMath(value,codes,spans);
 return RAW_HTML.test(outside)||RAW_HTML_LINE.test(outside);
}

function isBlank(body){
 for(let i=0;i<body.length;i++){
  const c=body.charCodeAt(i);
  if(c!==32&&c!==9)return false;
 }
 return true;
}

function boundarySafe(body,previousWasList){
 /* Indentado depois de linha em branco pode ser continuação de item/código. */
 const first=body.charCodeAt(0);
 if(first===32||first===9)return false;
 /* `- a` + linha em branco + `- b` ainda é a MESMA lista (frouxa): o corte
    antes do segundo item mudaria o HTML. Uma lista depois de parágrafo/título
    é bloco novo e pode ser o último trecho. Um dígito solto (`1`) pode virar
    `1. item` no próximo pedaço. */
 if(previousWasList&&(LIST_MARKER.test(body)||PARTIAL_ORDERED_MARKER.test(body)))return false;
 if(first===60)return false;
 return true;
}

/**
 * Diz se `tail` tem definição de referência ou começo de lista que invalida o
 * corte incremental em `stableEnd` (usado pelo `chat-stream-view.mjs` para
 * evitar reescanear o prefixo inteiro a cada pedaço).
 * @param {string} tail trecho a partir de `stableEnd`
 * @param {boolean} afterList o bloco logo antes de `stableEnd` era lista
 * @returns {boolean}
 */
export function tailBreaksPrefix(tail,afterList){
 if(!tail)return false;
 if(REFERENCE_DEFINITION.test(tail))return true;
 let start=0;
 const len=tail.length;
 while(start<len){
  let end=tail.indexOf('\n',start);
  if(end<0)end=len;
  const bodyEnd=end>start&&tail.charCodeAt(end-1)===13?end-1:end;
  const line=tail.slice(start,bodyEnd);
  if(!isBlank(line))return !boundarySafe(line,afterList);
  start=end+1;
 }
 return false;
}

/**
 * Divide o texto no último ponto em que os blocos já fechados podem ser
 * reaproveitados. `stableEnd` é o começo do último bloco (o prefixo inclui as
 * linhas em branco); `safeEnds` permite ao aplicador estender o prefixo sem
 * refazer os blocos anteriores.
 * @param {string} text
 * @returns {{reusable:boolean, stableEnd:number, safeEnds:number[], reason:string, endsWithList?:boolean}}
 * @example splitStreamBlocks('a\n\nb\n') // {reusable:true, stableEnd:3, safeEnds:[3], reason:''}
 */
export function splitStreamBlocks(text){
 const value=String(text??'');
 if(!value)return no('empty');
 if(REFERENCE_DEFINITION.test(value))return no('reference-definition');
 const lines=linesOf(value);
 const codes=codeRangesWithLines(value,lines);
 const spans=collectMathSpans(value,codes,false);
 if(hasRawHtml(value,codes,spans))return no('raw-html');
 if(blockOpenStart(value,spans,codes)>=0)return no('open-math');
 const safeEnds=[];
 const safeAfterList=[];
 /** @type {ReturnType<typeof opensFence>} */
 let fence=null;
 let suspicious=false,blankRun=false,previousWasList=false;
 let spanIdx=0;
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  const body=line.body;
  const start=line.start;
  while(spanIdx<spans.length&&spans[spanIdx].end<=start)spanIdx++;
  /* Linha que começa dentro de fórmula: o `markup` já a substituiu inteira;
     não conta cerca nem oferece corte. */
  if(spanIdx<spans.length&&spans[spanIdx].start<start&&start<spans[spanIdx].end){blankRun=false;continue;}
  if(fence){
   if(closesFence(body,fence))fence=null;
   blankRun=false;
   continue;
  }
  if(isBlank(body)){blankRun=true;continue;}
  /* O corte é decidido ANTES de abrir a cerca: o bloco novo pode ser uma
     cerca (fechada ou ainda aberta), e ela inteira fica no último trecho. */
  if(blankRun&&boundarySafe(body,previousWasList)){
   safeEnds.push(start);
   safeAfterList.push(previousWasList);
  }
  const opened=opensFence(body);
  if(opened){fence=opened;blankRun=false;previousWasList=false;continue;}
  if(FENCE_ANY.test(body))suspicious=true;
  /* Continuação indentada de item também é lista; linha de topo que não é
     marcador abre outro bloco. */
  const first=body.charCodeAt(0);
  if(LIST_MARKER.test(body)||first===32||first===9)previousWasList=true;
  else if(blankRun)previousWasList=false;
  blankRun=false;
 }
 /* Cerca ainda aberta não impede usar um corte ANTERIOR a ela: o último
    trecho (a cerca aberta) é redesenhado inteiro a cada repintura. */
 if(suspicious)return no('fence-in-container');
 if(!safeEnds.length)return no('no-boundary');
 const lastIdx=safeEnds.length-1;
 return {reusable:true,stableEnd:safeEnds[lastIdx],safeEnds,reason:'',endsWithList:safeAfterList[lastIdx]};
}
