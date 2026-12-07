import assert from 'node:assert/strict';
import test from 'node:test';
import {findPattern,findTermFor,highlightLayer,indexedPageText} from '../src/pdf/pdf-find.mjs';
import {installFakeTreeDocument} from './fake-tree-dom.mjs';

const document=installFakeTreeDocument();
const count=(textContent,query)=>[...indexedPageText(textContent).matchAll(findPattern(findTermFor(query)))].length;

function marksFor(textContent,query){
 const spans=textContent.items.map(({str})=>{
  const span=document.createElement('span');
  span.append(document.createTextNode(str));
  span.querySelectorAll=()=>span.childNodes.filter(node=>node.getAttribute?.('class')==='pdf-hl');
  return span;
 });
 highlightLayer({textLayer:{textDivs:spans},textContent},findTermFor(query));
 assert.deepEqual(spans.map(span=>span.textContent),textContent.items.map(item=>item.str));
 return spans.flatMap(span=>span.querySelectorAll('.pdf-hl').map(mark=>[mark.textContent,mark.dataset.findNth]));
}

test('PDF Find conta e destaca as duas partes de uma palavra hifenizada na quebra de linha',()=>{
 for(const lineEnd of [[{str:'more robust-',hasEOL:true}],[{str:'more robust-'},{str:'',hasEOL:true}]]){
  const textContent={items:[...lineEnd,{str:'ness and robustness.'}]};
  assert.equal(count(textContent,'robustness'),2);
  assert.equal(count(textContent,'more robustness and robustness'),1);
  assert.deepEqual(marksFor(textContent,'robustness'),[['robust-','0'],['ness','0'],['robustness','1']]);
 }
});

test('PDF Find preserva consultas com hífen e não junta itens na mesma linha',()=>{
 const textContent={items:[{str:'well-known and well-',hasEOL:true},{str:'known, but robust-'},{str:'ness'}]};
 assert.equal(count(textContent,'well-known'),2);
 assert.equal(count(textContent,'well- known'),1);
 assert.equal(count(textContent,'robustness'),0);
});

test('PDF Find reconhece hífens Unicode no fim da linha e preserva o caractere destacado',()=>{
 for(const hyphen of ['\u2010','\u00ad']){
  const textContent={items:[{str:'robust'+hyphen,hasEOL:true},{str:'ness'}]};
  for(const query of ['robustness','robust-ness','robust'+hyphen+'ness']){
   assert.equal(count(textContent,query),1);
   assert.deepEqual(marksFor(textContent,query),[['robust'+hyphen,'0'],['ness','0']]);
  }
 }
});

test('PDF Find inclui o hífen no destaque quando o PDF.js o separa em outro item',()=>{
 const textContent={items:[{str:'be robust'},{str:'-',hasEOL:true},{str:'ness here'}]};
 assert.equal(count(textContent,'robustness'),1);
 assert.deepEqual(marksFor(textContent,'robustness'),[['robust','0'],['-','0'],['ness','0']]);
 assert.equal(count(textContent,'robust-ness'),1);
 assert.equal(count({items:[{str:'be robust '},...textContent.items.slice(1)]},'robustness'),0);
});

test('PDF Find aceita o hífen repetido no início da próxima linha de um composto',()=>{
 const textContent={items:[{str:'um guarda-',hasEOL:true},{str:'-chuva azul'}]};
 assert.equal(count(textContent,'guarda-chuva'),1);
 assert.deepEqual(marksFor(textContent,'guarda-chuva'),[['guarda-','0'],['-chuva','0']]);
 assert.equal(count(textContent,'guardachuva'),0);
});
