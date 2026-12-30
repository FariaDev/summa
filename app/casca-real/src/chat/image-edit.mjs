// @ts-check
import {t} from '../ui-text.mjs';

/* Ajustar a imagem anexada antes de enviar (pedidos do Lucas, 2026-12-04 e
   2026-12-05): foto do celular chega deitada, com a mesa em volta e a folha
   cinza de sombra. A prévia do anexo gira, recorta e realça a escrita; a
   imagem da bandeja é redesenhada e é ela que vai com a mensagem. Desenhar
   por cima não entra: a escrita à mão mora no Xournal++ e a Summa não tem
   tela de tinta.

   Cada ajuste é guardado como estado sobre a ORIGINAL (giro, recorte,
   realce) e a imagem é refeita a partir dela: girar quatro vezes ou realçar
   e desfazer não perde qualidade, e "Voltar à original" é exato. */

const KEEPS=new Set(['image/png','image/jpeg','image/webp']);

/** @typedef {{x:number,y:number,w:number,h:number}} Rect frações da imagem mostrada */
/** @typedef {{turns:number,crop:Rect|null,enhance:boolean}} EditState */
/** @typedef {{dataUrl:string,mimeType:string}} Picture */
/** @typedef {{turns:number}|{crop:Rect}|{enhance:boolean}|{restore:true}} EditOp */
/** @typedef {{dataUrl:string,edited:boolean,enhance:boolean}} EditResult */

/** @type {EditState} */
const PLAIN={turns:0,crop:null,enhance:false};
/** @param {EditState} s */
const isEdited=s=>s.turns%4!==0||!!s.crop||s.enhance;
const clamp=(/** @type {number} */ v,/** @type {number} */ lo,/** @type {number} */ hi)=>Math.min(hi,Math.max(lo,v));

/**
 * Leva um retângulo (frações) junto com um quarto de volta da imagem.
 * @param {Rect} r
 * @param {number} turns positivo = horário
 * @returns {Rect}
 * @example turnRect({x:0,y:0,w:.5,h:1}, 1) // {x:0,y:0,w:1,h:.5}
 */
export function turnRect(r,turns){
 let q=((Math.trunc(turns)%4)+4)%4,out=r;
 for(;q>0;q--)out={x:1-out.y-out.h,y:out.x,w:out.h,h:out.w};
 return out;
}

/**
 * Aplica um ajuste ao estado. O recorte novo vem nas frações da imagem
 * MOSTRADA e é composto com o recorte que já havia.
 * @param {EditState} s
 * @param {EditOp} op
 * @returns {EditState}
 * @example nextState(PLAIN, {turns: 1})
 */
export function nextState(s,op){
 if('restore' in op)return PLAIN;
 if('turns' in op)return {...s,turns:(((s.turns+op.turns)%4)+4)%4,crop:s.crop&&turnRect(s.crop,op.turns)};
 if('enhance' in op)return {...s,enhance:op.enhance};
 const c=s.crop||{x:0,y:0,w:1,h:1},n=op.crop;
 return {...s,crop:{x:c.x+n.x*c.w,y:c.y+n.y*c.h,w:n.w*c.w,h:n.h*c.h}};
}

/**
 * Realça a escrita de uma foto de papel: estima o fundo (o mais claro de cada
 * bloco, suavizado), divide por ele para tirar sombra e luz torta, e estica os
 * níveis para o papel ficar branco e o traço escuro. A cor do traço (caneta
 * vermelha de correção) fica.
 * @param {Uint8ClampedArray} px RGBA, alterado no lugar
 * @param {number} w
 * @param {number} h
 * @returns {void}
 * @example enhancePixels(imageData.data, imageData.width, imageData.height)
 */
export function enhancePixels(px,w,h){
 const B=Math.max(8,Math.round(Math.min(w,h)/24)),gw=Math.ceil(w/B),gh=Math.ceil(h/B);
 const peak=new Float32Array(gw*gh);
 for(let y=0;y<h;y++){const row=((y/B)|0)*gw;for(let x=0;x<w;x++){
  const i=(y*w+x)*4,l=0.299*px[i]+0.587*px[i+1]+0.114*px[i+2],g=row+((x/B)|0);
  if(l>peak[g])peak[g]=l;
 }}
 const bg=new Float32Array(gw*gh);
 for(let gy=0;gy<gh;gy++)for(let gx=0;gx<gw;gx++){
  let sum=0,n=0;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const yy=gy+dy,xx=gx+dx;if(yy>=0&&yy<gh&&xx>=0&&xx<gw){sum+=peak[yy*gw+xx];n++;}}
  bg[gy*gw+gx]=Math.max(96,sum/n);
 }
 const at=(/** @type {number} */ gx,/** @type {number} */ gy)=>bg[clamp(gy,0,gh-1)*gw+clamp(gx,0,gw-1)];
 const hist=new Uint32Array(256);
 const gain=new Float32Array(w*h);
 for(let y=0;y<h;y++){
  const fy=(y+0.5)/B-0.5,y0=Math.floor(fy),ty=fy-y0;
  for(let x=0;x<w;x++){
   const fx=(x+0.5)/B-0.5,x0=Math.floor(fx),tx=fx-x0;
   const b=(at(x0,y0)*(1-tx)+at(x0+1,y0)*tx)*(1-ty)+(at(x0,y0+1)*(1-tx)+at(x0+1,y0+1)*tx)*ty;
   const k=255/b,i=(y*w+x)*4;
   gain[y*w+x]=k;
   hist[clamp(Math.round((0.299*px[i]+0.587*px[i+1]+0.114*px[i+2])*k),0,255)]++;
  }
 }
 let seen=0,black=0;const cut=w*h*0.01;
 while(black<255&&seen+hist[black]<cut)seen+=hist[black++];
 black=Math.min(black,100);
 const white=225,scale=255/(white-black);
 for(let p=0,i=0;p<w*h;p++,i+=4){const k=gain[p];
  px[i]=(px[i]*k-black)*scale;px[i+1]=(px[i+1]*k-black)*scale;px[i+2]=(px[i+2]*k-black)*scale;
 }
}

/** @param {string} dataUrl @param {Document} doc @returns {Promise<HTMLImageElement>} */
function load(dataUrl,doc){
 return new Promise((resolve,reject)=>{
  const image=new (doc.defaultView||window).Image();
  image.onload=()=>resolve(image);
  image.onerror=()=>reject(Error(t('image.editFailed')));
  image.src=dataUrl;
 });
}

/**
 * Refaz a imagem a partir da original: gira, recorta e realça, nessa ordem.
 * PNG, JPEG e WebP mantêm o formato; o resto (GIF) sai em PNG.
 * @param {Picture} original
 * @param {EditState} s
 * @param {Document} [doc]
 * @returns {Promise<Picture>}
 * @example const {dataUrl} = await renderEdit(original, {turns:1,crop:null,enhance:false});
 */
export async function renderEdit(original,s,doc=document){
 if(!isEdited(s))return {...original};
 const image=await load(original.dataUrl,doc);
 const q=((s.turns%4)+4)%4,w=image.naturalWidth,h=image.naturalHeight,side=q%2===1;
 const rw=side?h:w,rh=side?w:h,c=s.crop||{x:0,y:0,w:1,h:1};
 const sx=Math.round(c.x*rw),sy=Math.round(c.y*rh);
 const sw=Math.max(1,Math.min(rw-sx,Math.round(c.w*rw))),sh=Math.max(1,Math.min(rh-sy,Math.round(c.h*rh)));
 const canvas=doc.createElement('canvas');
 canvas.width=sw;canvas.height=sh;
 const ctx=canvas.getContext('2d',{willReadFrequently:s.enhance});
 if(!ctx)throw Error(t('image.editFailed'));
 ctx.translate(rw/2-sx,rh/2-sy);
 ctx.rotate(q*Math.PI/2);
 ctx.drawImage(image,-w/2,-h/2);
 if(s.enhance){
  const data=ctx.getImageData(0,0,sw,sh);
  enhancePixels(data.data,sw,sh);
  ctx.putImageData(data,0,0);
 }
 const mime=/^data:([^;,]+)/.exec(original.dataUrl)?.[1]||original.mimeType||'image/png';
 const out=KEEPS.has(mime)?mime:'image/png';
 return {dataUrl:canvas.toDataURL(out,0.92),mimeType:out};
}

/* A original e o estado de cada anexo editado, presos ao objeto do anexo:
   o anexo novo herda; o que sai da bandeja leva junto. Nada disso vai para
   o disco: a bandeja salva só a imagem pronta. */
/** @type {WeakMap<object,{original:Picture,state:EditState}>} */
const edits=new WeakMap();

/**
 * O que a prévia precisa saber de um anexo da bandeja.
 * @param {object} item
 * @returns {{edited:boolean,enhance:boolean}}
 * @example editFacts(S.attachments[0])
 */
export function editFacts(item){
 const s=edits.get(item)?.state||PLAIN;
 return {edited:isEdited(s),enhance:s.enhance};
}

/**
 * Aplica um ajuste a um anexo `{dataUrl, mimeType, ...}` e devolve o anexo
 * novo (mesmos campos, imagem refeita).
 * @template {{dataUrl:string,mimeType?:string}} T
 * @param {T} item
 * @param {EditOp} op
 * @param {Document} [doc]
 * @returns {Promise<{item:T,result:EditResult}>}
 * @example const {item} = await editAttachment(S.attachments[0], {enhance:true});
 */
export async function editAttachment(item,op,doc=document){
 const known=edits.get(item);
 const original=known?.original||{dataUrl:item.dataUrl,mimeType:item.mimeType||''};
 const state=nextState(known?.state||PLAIN,op);
 const picture=await renderEdit(original,state,doc);
 const next=/** @type {T} */ ({...item,...picture});
 if(isEdited(state))edits.set(next,{original,state});
 return {item:next,result:{dataUrl:picture.dataUrl,edited:isEdited(state),enhance:state.enhance}};
}
