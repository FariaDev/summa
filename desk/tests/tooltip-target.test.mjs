import test from 'node:test';
import assert from 'node:assert/strict';
import {targetGone} from '../src/tooltip-target.mjs';

/* Alvo mínimo: só o que o predicado consulta (`closest`, `matches`,
   `checkVisibility` e o retângulo). O DOM de verdade é coberto pelo teste de
   janela `tooltip-target-gone-ui.mjs`; aqui ficam os estados que a janela não
   reproduz barato (inert, display:none sem atributo, DOM sem checkVisibility). */
class FakeTarget {
 constructor({connected=true,hidden=false,inert=false,disabled=false,visible=true,rect={width:80,height:24},checkVisibility=true}={}){
  this.isConnected=connected;
  this.hiddenAttr=hidden;
  this.inert=inert;
  this.disabled=disabled;
  this.visible=visible;
  this.rect=rect;
  if(checkVisibility)this.checkVisibility=function(){return this.visible;};
 }
 closest(selector){
  assert.equal(selector,'[hidden],[inert]','o predicado procura hidden/inert no alvo e nos ancestrais');
  return this.hiddenAttr||this.inert?{}:null;
 }
 matches(selector){
  return selector===':disabled'&&this.disabled;
 }
 getBoundingClientRect(){
  return this.rect;
 }
}

test('alvo visível, conectado e habilitado sustenta o balão',()=>{
 assert.equal(targetGone(new FakeTarget()),false);
});

test('sem alvo ou fora do DOM, o balão fecha',()=>{
 assert.equal(targetGone(null),true);
 assert.equal(targetGone(new FakeTarget({connected:false})),true);
});

test('hidden no alvo ou num ancestral fecha o balão',()=>{
 assert.equal(targetGone(new FakeTarget({hidden:true})),true);
});

test('inert no alvo ou num ancestral fecha o balão',()=>{
 assert.equal(targetGone(new FakeTarget({inert:true})),true);
});

test('alvo desabilitado fecha o balão',()=>{
 assert.equal(targetGone(new FakeTarget({disabled:true})),true);
});

test('display:none/visibility:hidden fecha o balão pelo checkVisibility',()=>{
 assert.equal(targetGone(new FakeTarget({visible:false})),true);
});

test('sem checkVisibility, o retângulo zerado fecha o balão',()=>{
 assert.equal(targetGone(new FakeTarget({checkVisibility:false,rect:{width:0,height:0}})),true);
 assert.equal(targetGone(new FakeTarget({checkVisibility:false})),false);
});
