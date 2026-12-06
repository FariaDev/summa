import test from 'node:test';
import assert from 'node:assert/strict';
import {turnRect,nextState,enhancePixels,editFacts} from '../src/chat/image-edit.mjs';

const plain={turns:0,crop:null,enhance:false};
const near=(a,b)=>{for(const k of Object.keys(b))assert.ok(Math.abs(a[k]-b[k])<1e-9,`${k}: ${a[k]} × ${b[k]}`);};

test('um quarto de volta leva o recorte junto, e quatro voltam ao começo',()=>{
 const r={x:0.1,y:0.2,w:0.3,h:0.4};
 near(turnRect(r,1),{x:0.4,y:0.1,w:0.4,h:0.3});
 near(turnRect(turnRect(r,1),-1),r);
 near(turnRect(r,4),r);
 near(turnRect(r,2),{x:0.6,y:0.4,w:0.3,h:0.4});
});

test('recortar duas vezes compõe na imagem mostrada; girar mexe no recorte',()=>{
 let s=nextState(plain,{crop:{x:0.5,y:0,w:0.5,h:1}});
 s=nextState(s,{crop:{x:0,y:0.5,w:1,h:0.5}});
 near(s.crop,{x:0.5,y:0.5,w:0.5,h:0.5});
 s=nextState(s,{turns:1});
 assert.equal(s.turns,1);
 near(s.crop,{x:0,y:0.5,w:0.5,h:0.5});
 s=nextState(s,{turns:-2});
 assert.equal(s.turns,3);
 assert.deepEqual(nextState(nextState(s,{enhance:true}),{restore:true}),plain);
});

test('realçar deixa o papel branco, o traço escuro e a tinta colorida com cor',()=>{
 const w=96,h=96,px=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4;
  /* Papel com sombra: claro à esquerda (200), escuro à direita (120). */
  const paper=200-80*x/(w-1);
  let r=paper,g=paper,b=paper;
  if(y>=40&&y<44)r=g=b=paper*0.35;
  if(y>=60&&y<64){r=paper*0.9;g=paper*0.3;b=paper*0.3;}
  px[i]=r;px[i+1]=g;px[i+2]=b;px[i+3]=255;
 }
 enhancePixels(px,w,h);
 const at=(x,y)=>[...px.slice((y*w+x)*4,(y*w+x)*4+3)];
 for(const x of [4,48,90]){
  assert.ok(at(x,10).every(v=>v>=250),`papel em x=${x} fica branco: ${at(x,10)}`);
  assert.ok(at(x,42).every(v=>v<=60),`traço em x=${x} fica escuro: ${at(x,42)}`);
  const [r,g]=at(x,62);
  assert.ok(r-g>100,`tinta vermelha em x=${x} segue vermelha: ${at(x,62)}`);
 }
});

test('anexo que nunca foi ajustado não tem nada a desfazer',()=>{
 assert.deepEqual(editFacts({}),{edited:false,enhance:false});
});
