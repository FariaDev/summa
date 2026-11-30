import test from 'node:test';
import assert from 'node:assert/strict';
import {findAnchorPage} from '../src/pdf/pdf-find.mjs';

const rect=(top,bottom)=>({getBoundingClientRect:()=>({top,bottom})});
const page=mark=>({querySelector:sel=>sel==='.pdf-hl.current'?mark:null});
const box=rect(0,600);

test('ativa à vista no pé de página alta: o passo parte da página dela, não da que o scroll pôs no centro', () => {
  const pages=[page(rect(280,300)),page(null)];
  assert.equal(findAnchorPage(box,pages,{page:1,nth:2},2),1);
});

test('leitor rolou para longe da ativa: o passo parte da página rolada', () => {
  const pages=[page(rect(-900,-880)),page(null),page(null)];
  assert.equal(findAnchorPage(box,pages,{page:1,nth:0},3),3);
});

test('sem ativa ou sem marca pintada: página do scroll', () => {
  assert.equal(findAnchorPage(box,[page(null)],null,1),1);
  assert.equal(findAnchorPage(box,[page(null),page(null)],{page:1,nth:0},2),2);
});
