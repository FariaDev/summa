// @ts-check
import {marked} from '../node_modules/marked/lib/marked.esm.js';
import DOMPurify from '../node_modules/dompurify/dist/purify.es.mjs';
import {highlightCode} from '../highlight.mjs';
import {icon} from '../icons.mjs';
import {t} from './ui-text.mjs';
import {build,htmlNode} from './view-host.mjs';
import talkCore from './generated/talkview.core.js';
import {plotFigure} from './figures/plot-figure.mjs';
import {svgSafeConfig} from './figures/svg-guard.mjs';
import {svgFence} from './figures/svg-fence.mjs';
import {dropBlankSvg,svgFallbackHtml} from './figures/svg-blank.mjs';
import {createMathCache} from './math-cache.mjs';
import {cachedMarkup,setMarkupPipeline} from './history/history-render-cache.mjs';
import {mathMatches,openMathRange,codeRanges} from './chat/stream-blocks.mjs';
import {modelAttrsPresent,stripModelAttrs} from './model-attrs.mjs';
export {modelAttrsPresent,stripModelAttrs} from './model-attrs.mjs';

/* Renderer Markdown+LaTeX compartilhado (chat principal e chat lateral). Mesmo
   pipeline do chat.mjs de sempre: o host reescreve fórmulas/figuras como
   placeholders, o marked gera o HTML, o realce de código sai fora do DOMPurify
   (spans não são tags seguras lá) e a figura/`codeblock` viram árvore do
   `core/talkview.bend` (`decorateCode`). Nada aqui conhece o DOM da conversa —
   recebe um elemento e mexe dentro dele. */

/* Versão do pipeline que entra na chave do cache de HTML (#120): mudar as
   bibliotecas, a configuração de sanitização abaixo, as figuras, o realce ou a
   passagem de atributos do modelo exige subir o número. O marked não expõe a
   versão em runtime (e o renderer não pode importar `package.json`): o número
   acompanha a dependência fixada no `package.json`/lock. O KaTeX também entra
   por número: desde o import sob demanda (#desempenho) ele não existe quando o
   módulo carrega, e ler `katex.version` aqui quebrava o arquivo inteiro. */
const MARKED_VERSION='18.4.0';
const KATEX_VERSION='0.19.1';
const MARKUP_PIPELINE=`marked=${MARKED_VERSION};katex=${KATEX_VERSION};dompurify=${DOMPurify.version};sanitize=2;figures=2;highlight=1;model-attrs=1;piece-links=1;search-breaks=1`;
setMarkupPipeline(MARKUP_PIPELINE);

const ASSET_EXT=/\.(?:png|jpe?g|gif|webp|svg)$/i;
const ASSET_LOCAL=/^(?:file:\/\/|\.{0,2}[\\/]|[\\/]|desk[\\/]|[a-zA-Z]:[\\/])/i;
const ASSET_MARKDOWN=/!\[([^\]]*)\]\(\s*(?:<([^<>]+)>|((?:file:\/\/|\.{0,2}[\\/]|[\\/]|desk[\\/]|[a-zA-Z]:[\\/])[^)]*?\.(?:png|jpe?g|gif|webp|svg))(?:\s+"[^"]*")?)\s*\)/gi;
export function assetSource(value){const text=String(value||'').trim();return ASSET_LOCAL.test(text)&&ASSET_EXT.test(/^file:\/\//i.test(text)?text.split(/[?#]/)[0]:text);}
export function assetLocalPath(value){const text=String(value||'').trim();if(!text||text.length>4096||/[\n\r]/.test(text)||!assetSource(text))return '';return text;}
export function attrValue(value){return String(value).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');}
/* O marked entrega o código já escapado (&gt;, &amp;) e o realce escapa de novo — sem isso
   o bloco mostra "=&gt;" e "&amp;&amp;" na tela. Desescape único (o inverso exato do marked). */
function unescHtml(value){return String(value).replace(/&(amp|lt|gt|quot|apos|#39|#x27);/g,(_,e)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",'#39':"'",'#x27':"'"}[e]));}
/* KaTeX (#desempenho): 603 KiB que só importam quando um texto com fórmula
   aparece. O primeiro desenho não espera o import — a fórmula vira um marcador
   vazio e, quando o módulo chega, o marcador é trocado pelo HTML do KaTeX no
   lugar. Assim a fórmula nunca aparece crua nem pisca com o resultado errado;
   quem pode esperar (histórico e testes de janela) chama `ensureMath` antes.
   O import entra por parâmetro para o teste simular a falha sem quebrar o
   arquivo do KaTeX (#desempenho). */
let katex=null,katexPromise=null,mathObserver=null,mathObserverTimer=0;
let mathImport=()=>import('../node_modules/katex/dist/katex.mjs');
const MATH_PENDING_CLASS='math-loading';
const MATH_MARKER_SELECTOR=`.${MATH_PENDING_CLASS}[data-math-tex]`;
/* Configuração única do desenho sanitizado do chat e da hidratação do KaTeX:
   a mesma guarda de SVG e as mesmas tags proibidas. */
const MARKUP_SANITIZE={FORBID_TAGS:['style','iframe','form','input','button'],FORBID_ATTR:['srcset']};
/** @type {ReturnType<typeof svgSafeConfig>|null} */
let cachedSanitizeConfig=null;
function sanitizeConfig(){return cachedSanitizeConfig||(cachedSanitizeConfig=svgSafeConfig(DOMPurify,MARKUP_SANITIZE));}
const DEFAULT_SEARCH_BREAK='MESASEARCHBREAKEND';
const DEFAULT_MARKED_BREAK=`<br><!--${DEFAULT_SEARCH_BREAK}-->`;
const DEFAULT_RENDERER=new marked.Renderer();
DEFAULT_RENDERER.br=({raw})=>raw.startsWith('\\')?'<br>':DEFAULT_MARKED_BREAK;
const DEFAULT_MARKED_OPTIONS={breaks:true,renderer:DEFAULT_RENDERER};
function renderKatex(tex,display){
 const source=display?`$$${tex}$$`:`$${tex}$`;
 try{
  const raw=katex.renderToString(tex,{displayMode:display,throwOnError:false,trust:false}).replace('<span',()=>`<span data-tex="${attrValue(source)}"`);
  return DOMPurify.sanitize(raw,sanitizeConfig());
 }catch{return null;}
}
function pendingKatex(tex,display){
 /* Primeira fórmula da sessão: o desenho sai agora e o import começa aqui; o
    `.then` do `ensureMath` troca os marcadores no DOM. O `data-tex` acompanha a
    fonte desde já para copiar/citar a fórmula mesmo pendente. */
 ensureMath();
 const source=attrValue(display?`$$${tex}$$`:`$${tex}$`);
 const marker=`<span class="${MATH_PENDING_CLASS}" data-math-tex="${source}" data-tex="${source}"></span>`;
 return display?`<span class="katex-display">${marker}</span>`:marker;
}
/* Uma repintura do stream reencontra todas as fórmulas já fechadas: o cache
   guarda o HTML já sanitizado por TeX+modo (LRU de 1536 entradas) e evita
   renderizar e sanitizar de novo o que não mudou. O marcador provisório também
   é cacheado; o reset no import o descarta. */
const mathCache=createMathCache((tex,display)=>katex?renderKatex(tex,display):pendingKatex(tex,display),{limit:1536});
/**
 * Garante o KaTeX carregado. Chamar antes de pintar um texto com fórmula evita
 * o marcador provisório; sem isso, o import chega e troca os marcadores no DOM.
 * A falha não fica presa: o próximo uso tenta de novo. O carregador entra por
 * parâmetro para o teste simular a falha (#desempenho).
 * @param {() => Promise<any>} [importModule]
 * @returns {Promise<void>}
 * @example await ensureMath(); markup('$x^2$');
 */
export function ensureMath(importModule = mathImport){
 mathImport=importModule;
 if(katex)return Promise.resolve();
 if(!katexPromise){
  katexPromise=mathImport()
   .then((module)=>{katex=module.default||module;mathCache.reset();hydrateMath();holdLateMarkers();})
   .catch((error)=>{failMath(error);katexPromise=null;});
 }
 return katexPromise;
}
/* O import falhou: o marcador deixa de ser um espaço vazio e mostra o TeX cru
   como texto (o DOM escapa), com o `data-tex` do render normal para copiar e
   citar. O log é uma linha por tentativa, sem caminho pessoal; a próxima
   fórmula zera o cache e tenta o import de novo (#desempenho). */
function failMath(error){
 try{
  const line=`KaTeX: import falhou; fórmula em TeX cru (${error?.message||error})`;
  globalThis.window?.desk?.logError?.(line)?.catch?.(()=>{});
 }catch{}
 mathCache.reset();
 if(typeof document==='undefined')return;
 for(const marker of document.querySelectorAll(MATH_MARKER_SELECTOR))marker.textContent=marker.dataset.mathTex||'';
}
/**
 * Troca cada marcador do subtree pelo HTML final do KaTeX, quando ele já
 * chegou; o wrapper de bloco é preservado para o layout não pular de inline
 * para display. Quem insere HTML desenhado antes do import (mensagem,
 * histórico) chama isto no subtree inserido, para nenhum marcador ficar órfão
 * (#desempenho). Sem KaTeX é inofensivo.
 * @param {ParentNode|null} root
 * @returns {void}
 * @example hydrateMathIn(messageBody);
 */
export function hydrateMathIn(root){
 if(!katex||!root?.querySelectorAll)return;
 for(const marker of root.querySelectorAll(MATH_MARKER_SELECTOR)){
  const source=marker.dataset.mathTex||'';
  const display=marker.parentElement?.classList.contains('katex-display')===true;
  const tex=display?source.slice(2,-2):source.slice(1,-1);
  /* `mathCache.render` devolve o HTML do KaTeX já passado pelo DOMPurify com a
     mesma guarda, reaproveitando fórmulas repetidas na página. */
  const html=mathCache.render(tex,display);
  if(!html||html.includes(MATH_PENDING_CLASS))continue;
  const holder=document.createElement('template');
  holder.innerHTML=html;
  const replacement=holder.content.firstElementChild;
  if(!replacement)continue;
  (display?marker.parentElement:marker)?.replaceWith(replacement);
 }
}
function hydrateMath(){
 if(typeof document!=='undefined')hydrateMathIn(document);
}

/* Um desenho feito antes do import pode ser inserido no DOM depois que o
   `.then` já varreu a página (stream que repinta a cada 80 ms). O observador
   pega esses marcadores atrasados e desaparece quando eles param de chegar. */
function holdLateMarkers(){
 if(typeof document==='undefined')return;
 if(!mathObserver&&typeof MutationObserver==='function'){
  mathObserver=new MutationObserver((mutations)=>{
   for(const mutation of mutations){
    for(const node of mutation.addedNodes){
     if(node?.nodeType!==1)continue;
     if(/** @type {HTMLElement} */ (node).matches?.(MATH_MARKER_SELECTOR)||/** @type {HTMLElement} */ (node).querySelector?.(MATH_MARKER_SELECTOR)){hydrateMath();scheduleMathObserverStop();return;}
    }
   }
  });
  mathObserver.observe(document.documentElement,{childList:true,subtree:true});
 }
 scheduleMathObserverStop();
}
function scheduleMathObserverStop(){
 clearTimeout(mathObserverTimer);
 mathObserverTimer=/** @type {any} */ (setTimeout(()=>{hydrateMath();mathObserver?.disconnect();mathObserver=null;},2000));
}
/* Faixa do modelo antes dos nossos (#seg-markup): o `marked.parse` entrega o
   HTML do modelo cru (fórmula, figura, asset e código ainda são texto
   `PLACEHOLDER` nessa hora) e os nossos entram depois — então o que tem
   atributo aqui é do modelo, sem isenção por marca que ele também sabe
   escrever (`<span class="katex">` não vale). A passagem Allowlist
   (`model-attrs.mjs`) só roda quando a checagem barata acha atributo fora de
   código; SVG/MathML do modelo fora de cerca passam pela mesma regra. */
/* Contador de `marked.parse` para a sonda de desempenho: cada `markup` faz
   exatamente uma chamada. A repintura incremental só conta o trecho novo. */
let markupCalls=0;
let markupStrips=0;
export function markupStats(){return {calls:markupCalls,math:mathCache.stats(),strips:markupStrips};}
/* Link `[passo N](mesa-peca:<pecaId>?passo=N)` do tutor (#227): o DOMPurify
   descarta esquema desconhecido, então ele vira âncora interna `#mesa-peca:`,
   que `message-links.mjs` leva ao passo da peça. Dentro de código fica como está. */
const PIECE_LINK=/\]\(\s*mesa-peca:/g;
function pieceLinksAsAnchors(text){
 if(!text.includes('mesa-peca:'))return text;
 const spans=codeRanges(text);
 return text.replace(PIECE_LINK,(match,offset)=>spans.some(range=>offset<range.end&&offset+match.length>range.start)?match:'](#mesa-peca:');
}
/* Diz se, no HTML já serializado pelo DOMPurify, o token só aparece como texto.
   Dentro de uma tag (`<a title="TOKEN">`) ou com SVG, MathML ou elemento de
   texto cru por perto, a fórmula tem de passar pelo DOMPurify no lugar dela. */
const SPECIAL_CONTEXT=/<(?:svg|math|textarea|title|select|noscript|template|xmp)[\s/>]/i;
function mathOnlyInText(html,token){
 if(SPECIAL_CONTEXT.test(html))return false;
 let nextTok=html.indexOf(token);
 if(nextTok===-1)return true;
 let inTag=false,quote=0;
 for(let i=0;i<html.length;i++){
  if(i===nextTok){
   if(inTag)return false;
   nextTok=html.indexOf(token,i+token.length);
   if(nextTok===-1)return true;
   i+=token.length-1;
   continue;
  }
  const c=html.charCodeAt(i);
  if(!inTag){if(c===60)inTag=true;}
  else if(quote){if(c===quote)quote=0;}
  else if(c===34||c===39){quote=c;}
  else if(c===62){inTag=false;}
 }
 return true;
}
export function resetMarkupStats(){markupCalls=0;markupStrips=0;mathCache.reset();}
export function markup(text,allowAssets=true){
 markupCalls++;
 const math=[],mathSafe=[],assets=[];
 const value=String(text??'');
 let mathToken='MATHPLACEHOLDER';
 const hasMathDelimiters=value.includes('$')||value.includes('\\(')||value.includes('\\[');
 let withMath=value;
 if(hasMathDelimiters){
  while(value.includes(mathToken))mathToken+='X';
  let out='',end=0;
  for(const match of mathMatches(value)){
   const [source,a,b,c,d]=match;
   const tex=a??b??c??d,display=a!==undefined||b!==undefined;
   out+=value.slice(end,match.index)+`${mathToken}${math.length}END`;
   const rendered=mathCache.render(tex,display);
   /* Só fórmulas renderizadas pelo KaTeX já passaram pelo DOMPurify; fallback
      cru (`null`) ou marcador provisório seguem passando pela sanitização geral. */
   const safe=rendered!==null&&!rendered.includes(MATH_PENDING_CLASS);
   math.push(rendered??source);
   mathSafe.push(safe);
   end=match.index+source.length;
  }
  if(math.length)withMath=out+value.slice(end);
 }
 const protectedText=withMath.includes('![')
  ?withMath.replace(ASSET_MARKDOWN,(match,alt,bracketed,plain)=>{const source=(bracketed??plain??'').trim();if(!assetSource(source))return match;if(!allowAssets)return `\`${source}\``;assets.push({source,alt:(alt||'').trim()});return `ASSETPLACEHOLDER${assets.length-1}END`;})
  :withMath;
 // A marca da busca só entra depois da allowlist: um <br> do modelo não é espaço na fonte.
 let markedBreak=DEFAULT_MARKED_BREAK;
 let markedOptions=DEFAULT_MARKED_OPTIONS;
 if(value.includes(DEFAULT_SEARCH_BREAK)){
  let searchBreak=DEFAULT_SEARCH_BREAK;
  while(value.includes(searchBreak))searchBreak+='X';
  markedBreak=`<br><!--${searchBreak}-->`;
  const renderer=new marked.Renderer();
  renderer.br=({raw})=>raw.startsWith('\\')?'<br>':markedBreak;
  markedOptions={breaks:true,renderer};
 }
 let html=marked.parse(pieceLinksAsAnchors(protectedText),markedOptions);
 /* SVG solto que a guarda esvaziaria (#150): a cerca já virava código, mas o
    inline sumia calado e deixava um quadro em branco. O original é guardado
    antes da faixa e o token vira aviso + código depois do DOMPurify, como o
    bloco de código da cerca. */
 const blankSvgs=dropBlankSvg(html,DOMPurify,sanitizeConfig());
 html=blankSvgs.html;
 if(modelAttrsPresent(html)){html=stripModelAttrs(html);markupStrips++;}
 html=html.replaceAll(markedBreak,'<br data-mesa-search-space>');
 // realce dos blocos de código: fora do DOMPurify via placeholder (os spans não são tags seguras lá)
 const codes=[];
 if(html.includes('<pre><code')){
  html=html.replace(/<pre><code(?: class="language-([\w-]+)")?>([\s\S]*?)<\/code><\/pre>/g,(all,lang,code)=>{
   /* Cerca `plot` (#60): vira a figura (ou o aviso) e segue pelo DOMPurify junto com o resto. */
   if(lang==='plot')return plotFigure(unescHtml(code)).html;
   const svg=svgFence(unescHtml(code),lang);
   if(svg)return svg.html;
   codes.push(`<pre class="hl"><code data-lang="${attrValue(lang||'')}">${highlightCode(unescHtml(code),lang)}</code></pre>`);
   return `CODEPLACEHOLDER${codes.length-1}END`;
  });
 }
 const mathRe=math.length?new RegExp(`${mathToken}(\\d+)END`,'g'):null;
 /* Fórmula já sanitizada só entra depois do DOMPurify; fallback cru e marcador
    provisório passam por ele junto com o resto. */
 const unsafeMath=mathRe?html.replace(mathRe,(all,n)=>mathSafe[Number(n)]?all:math[Number(n)]):html;
 const withAssets=source=>{
  if(!assets.length)return source;
  const figure=n=>{const asset=assets[Number(n)];return `<figure class="asset" data-asset="${attrValue(asset.source)}"${asset.alt?` data-caption="${attrValue(asset.alt)}"`:''}></figure>`;};
  return source.replace(/<p>\s*ASSETPLACEHOLDER(\d+)END\s*<\/p>/g,(_,n)=>figure(n)).replace(/ASSETPLACEHOLDER(\d+)END/g,(_,n)=>figure(n));
 };
 let clean=DOMPurify.sanitize(withAssets(unsafeMath),sanitizeConfig());
 if(mathRe){
  /* A conferência é na SAÍDA do DOMPurify, que é bem formada: no HTML cru um
     atributo mal fechado enganaria a varredura e a fórmula abriria a aspa. Um
     token que sumiu com um atributo também volta para o caminho antigo. */
  if(clean.split(mathToken).length===unsafeMath.split(mathToken).length&&mathOnlyInText(clean,mathToken))clean=clean.replace(mathRe,(_,n)=>math[Number(n)]);
  else clean=DOMPurify.sanitize(withAssets(html.replace(mathRe,(_,n)=>math[Number(n)])),sanitizeConfig());
 }
 if(codes.length)clean=clean.replace(/CODEPLACEHOLDER(\d+)END/g,(_,n)=>codes[Number(n)]||'');
 if(blankSvgs.sources.length)clean=clean.replace(/SVGEMPTY(\d+)END/g,(_,n)=>svgFallbackHtml(blankSvgs.sources[Number(n)]||''));
 return clean;
}
/* Histórico (#120): o mesmo `markup`, mas reaproveitando o HTML sanitizado
   quando texto, imagens, idioma e pipeline não mudaram. O stream vivo não passa
   por aqui — a bolha só entra no cache quando fecha. */
/**
 * Markdown do histórico com cache de HTML sanitizado.
 * @param {unknown} text Markdown já passado pelo `displayUserText`
 * @param {boolean} [allowAssets]
 * @param {any[]} [images] imagens da mensagem (entram na chave, não no HTML)
 * @returns {string} a mesma saída de `markup`, cacheada por conteúdo
 * @example markupCached('**oi**', true, [])
 */
export function markupCached(text,allowAssets=true,images=[]){
 /* Antes do import do KaTeX a fórmula sai como marcador provisório; guardar
    esse HTML faria o histórico reaberto mostrar marcador em vez de pedir o
    desenho. Só entra no cache o HTML sem marcador. */
 const early=katex?null:markup(text,allowAssets);
 if(early?.includes(MATH_PENDING_CLASS))return early;
 return cachedMarkup(text,allowAssets,images,()=>early??markup(text,allowAssets));
}
/* Markdown+LaTeX de um trecho curto (opção de quiz, observação): sem o <p>
   externo quando é um parágrafo só. Sem assets — é rótulo, não figura. */
export function markupInline(text){const html=markup(text,false);const single=/^<p>([\s\S]*?)<\/p>\s*$/.exec(html);return single?single[1]:html;}
/* O stream vivo com fórmula sem fechamento (auditoria rodada 5, D3): o
   delimitador aberto (`$$`, `\[`, `\(` ou `$` com cara de fórmula) não aparece
   como fonte crua — vira uma linha quieta até fechar, e fechou renderiza. O
   desenho final (`markup`) mostra o texto como está, sem perder nada; preço
   ("custa $5 e $6") nunca é fórmula. Uma chamada só, como o `markup`. */
const MATH_PENDING_SENTINEL='MATHPENDING0END';
function escapePending(value){return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
/**
 * @param {string} text Markdown já passado pelo `displayUserText`
 * @param {boolean} [allowAssets]
 * @returns {string} HTML sanitizado, com a fórmula aberta como linha quieta
 * @example markupLive('veja $$\int_0^1') // HTML com .math-pending, sem '$$'
 */
export function markupLive(text,allowAssets=true){
 const value=String(text??'');
 const range=openMathRange(value);
 if(!range)return markup(value,allowAssets);
 /* Só o trecho aberto vira linha quieta (auditoria rodada 5, D3): o que vem
    depois de `range.end` continua aparecendo no vivo. Uma chamada só. */
 const html=markup(value.slice(0,range.start)+MATH_PENDING_SENTINEL+value.slice(range.end),allowAssets);
 return html.replace(MATH_PENDING_SENTINEL,()=>`<span class="math-pending">${escapePending(t('talk.mathPending'))}</span>`);
}
/* A moldura `.codeblock` (etiqueta da linguagem + botão cópia) é árvore do
   `core/talkview.bend`; o `<pre>` realçado já veio do `markup`. */
export function decorateCode(body){
 for(const pre of body.querySelectorAll('pre')){
  if(pre.parentElement?.classList.contains('codeblock'))continue;
  const lang=(pre.querySelector('code')?.dataset.lang||'').trim();
  const block=build(talkCore.codeBlock(htmlNode(pre.outerHTML),lang.toUpperCase()));
  /* O botão de copiar é ícone (o mesmo da mensagem), com o nome acessível do núcleo. */
  const copy=block.querySelector('.code-copy');
  if(copy){copy.innerHTML=icon('copy');copy.title=t('talk.copy');}
  pre.replaceWith(block);
 }
}
