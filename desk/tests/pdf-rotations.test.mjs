import assert from 'node:assert/strict';
import test from 'node:test';
import {pdfRotationFor,pdfRotationsSnapshot,rememberPdfRotation,restorePdfRotations} from '../src/pdf/pdf-rotations.mjs';

test('o mapa de rotações troca com a matéria e só persiste voltas válidas',()=>{
 const first='/materia-a/lista.pdf',second='/materia-b/lista.pdf';
 rememberPdfRotation(first,90);
 const saved=pdfRotationsSnapshot();
 rememberPdfRotation(first,0);
 assert.equal(pdfRotationFor(first),0);
 assert.deepEqual(pdfRotationsSnapshot(),{});
 assert.deepEqual(saved,{[first]:90});
 restorePdfRotations({[second]:270,[first]:'90'});
 assert.equal(pdfRotationFor(first),0);
 assert.equal(pdfRotationFor(second),270);
 restorePdfRotations(saved);
 assert.equal(pdfRotationFor(second),0);
 assert.equal(pdfRotationFor(first),90);
});
