/* Canvas das páginas do leitor (#252): a tela na escala da tela, o que vai ao
   tutor em pelo menos 2×, e o teto de pixels do Chromium nos dois. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';
import {pageCanvas,exportPageCanvas,EXPORT_MIN_SCALE} from '../src/pdf/page-canvas.mjs';

installDom();
const a4={width:595.5,height:842};

/** Página falsa do pdf.js: guarda o que o render recebeu e pode falhar. */
function fakePdfPage({fail=false}={}){
  const calls=[];
  return {calls,render(options){calls.push(options);return {promise:fail?Promise.reject(new Error('render quebrou')):Promise.resolve()};}};
}

test('em DPR 1 a tela desenha 1:1, sem transform', () => {
  const {canvas,transform}=pageCanvas(a4,1);
  assert.deepEqual([canvas.width,canvas.height,transform],[596,842,null]);
  assert.deepEqual([canvas.style.width,canvas.style.height],['595.5px','842px']);
});

test('em DPR 2 o canvas dobra e o transform leva a escala', () => {
  const {canvas,transform}=pageCanvas(a4,2);
  assert.deepEqual([canvas.width,canvas.height,transform],[1191,1684,[2,0,0,2,0,0]]);
});

test('zoom alto fica no teto de 16 Mpx do Chromium', () => {
  const {canvas}=pageCanvas({width:4000,height:5000},2);
  assert.ok(canvas.width*canvas.height<=16777216+canvas.width+canvas.height,`${canvas.width}×${canvas.height}`);
});

test('a imagem do tutor sai em 2× mesmo com a tela em DPR 1', async () => {
  const page=fakePdfPage();
  const canvas=await exportPageCanvas(page,a4,1);
  assert.equal(EXPORT_MIN_SCALE,2);
  assert.equal(canvas.width,1191);
  assert.deepEqual(page.calls[0].transform,[2,0,0,2,0,0]);
  assert.equal(page.calls[0].viewport,a4);
});

test('numa tela de DPR 3 a imagem do tutor acompanha a tela', async () => {
  const canvas=await exportPageCanvas(fakePdfPage(),a4,3);
  assert.equal(canvas.width,Math.ceil(a4.width*3));
});

test('render que falha repassa o erro', async () => {
  await assert.rejects(exportPageCanvas(fakePdfPage({fail:true}),a4,1),/render quebrou/);
});
