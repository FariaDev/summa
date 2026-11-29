import test from 'node:test';
import assert from 'node:assert/strict';
import quadro from '../src/generated/quadroview.core.js';
import {restoreQuadro,sanitizeQuadro} from '../src/study/quadro/quadro-state.mjs';

const materials=['a','b','c'].map(id=>({id,path:`/${id}.pdf`}));

test('Quadro conserva a ordem do manifesto, a aba salva e a aba do leitor legado',()=>{
 assert.deepEqual(restoreQuadro(materials,'b'),{tabs:['a','b','c'],open:'b'});
 assert.deepEqual(restoreQuadro(materials,'','/b.pdf'),{tabs:['a','b','c'],open:'b'});
 assert.deepEqual(restoreQuadro(materials,'b','/nao-e-material.pdf'),{tabs:['a','b','c'],open:'b'});
 assert.deepEqual(restoreQuadro(materials,'d'),{tabs:['a','b','c'],open:'c'});
 assert.deepEqual(restoreQuadro([],'b'),{tabs:[],open:''});
});

test('desk.json rejeita estado inválido sem eliminar a referência de uma aba ausente',()=>{
 assert.deepEqual(sanitizeQuadro(null),{});
 assert.deepEqual(sanitizeQuadro({
  'free:a':{tabs:['a',false,'','b','a'],open:'removida'},
  'free:b':{tabs:[],open:false},
  'free:':{tabs:['x'],open:'x'},
  'free:c':{tabs:'x',open:'x'},
  'course:d':{tabs:['x'],open:'x'},
 }),{'free:a':{tabs:['a','b'],open:'removida'},'free:b':{tabs:[],open:''}});
});

test('núcleo limita o passo ao intervalo da peça',()=>{
 assert.equal(quadro.clampStep(false,2,5),2);
 assert.equal(quadro.clampStep(false,9,5),4);
 assert.equal(quadro.clampStep(true,9,5),0);
 assert.equal(quadro.clampStep(false,9,0),0);
});
