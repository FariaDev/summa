import assert from 'node:assert/strict';
import test from 'node:test';
import {findPattern,findTermFor,highlightLayer,indexedPageText} from '../src/pdf/pdf-find.mjs';
import {installFakeTreeDocument} from './fake-tree-dom.mjs';

const document=installFakeTreeDocument();
const nfc='Funções',nfd=nfc.normalize('NFD');

function assertFind(query,prefix,word){
 const text=prefix+word+'»';
 const textContent={items:[{str:text}]};
 const term=findTermFor(query);
 assert.equal([...indexedPageText(textContent).matchAll(findPattern(term))].length,1);

 const span=document.createElement('span');
 span.querySelectorAll=selector=>span.childNodes.filter(node=>node.getAttribute?.('class')===selector.slice(1));
 highlightLayer({textLayer:{textDivs:[span]},textContent},term);
 assert.deepEqual(span.childNodes.map(node=>node.textContent),[prefix,word,'»']);
 assert.deepEqual(span.querySelectorAll('.pdf-hl').map(mark=>mark.textContent),[word]);
}

test('PDF Find aceita consulta NFD sobre texto NFC',()=>assertFind(nfd,'Frase «',nfc));
test('PDF Find destaca o trecho original NFD, mesmo depois de outro acento',()=>assertFind(nfc,'Introdução «'.normalize('NFD'),nfd));
test('PDF Find inclui o acento final NFD mesmo quando os comprimentos coincidem',()=>assertFind('cafe','İ «','cafe\u0301'));
