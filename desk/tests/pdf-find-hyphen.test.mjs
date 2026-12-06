import assert from 'node:assert/strict';
import test from 'node:test';
import {findPattern,findTermFor,highlightLayer,indexedPageText} from '../src/pdf/pdf-find.mjs';
import {installFakeTreeDocument} from './fake-tree-dom.mjs';

const document=installFakeTreeDocument();
const count=(textContent,query)=>[...indexedPageText(textContent).matchAll(findPattern(findTermFor(query)))].length;

test('PDF Find conta e destaca as duas partes de uma palavra hifenizada na quebra de linha',()=>{
 for(const lineEnd of [[{str:'more robust-',hasEOL:true}],[{str:'more robust-'},{str:'',hasEOL:true}]]){
  const textContent={items:[...lineEnd,{str:'ness and robustness.'}]};
  assert.equal(count(textContent,'robustness'),2);
  assert.equal(count(textContent,'more robustness and robustness'),1);
  const spans=textContent.items.map(({str})=>{
   const span=document.createElement('span');
   span.append(document.createTextNode(str));
   span.querySelectorAll=()=>span.childNodes.filter(node=>node.getAttribute?.('class')==='pdf-hl');
   return span;
  });
  highlightLayer({textLayer:{textDivs:spans},textContent},'robustness');
  assert.deepEqual(spans.map(span=>span.textContent),textContent.items.map(item=>item.str));
  assert.deepEqual(spans.flatMap(span=>span.querySelectorAll('.pdf-hl').map(mark=>[mark.textContent,mark.dataset.findNth])),
   [['robust-','0'],['ness','0'],['robustness','1']]);
 }
});

test('PDF Find preserva consultas com hífen e não junta itens na mesma linha',()=>{
 const textContent={items:[{str:'well-known and well-',hasEOL:true},{str:'known, but robust-'},{str:'ness'}]};
 assert.equal(count(textContent,'well-known'),2);
 assert.equal(count(textContent,'well- known'),1);
 assert.equal(count(textContent,'robustness'),0);
});
