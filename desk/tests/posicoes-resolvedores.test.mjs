import test from 'node:test';
import assert from 'node:assert/strict';
import {posicoesDosResolvedores} from '../src/livros/posicoes-resolvedores.mjs';

test('grupo no meio da folha segue o espalhamento do #561',()=>{
 assert.deepEqual(posicoesDosResolvedores([300,320,340],900),[288,320,352]);
});

test('grupo colado no topo é deslocado para dentro da folha (#687)',()=>{
 assert.deepEqual(posicoesDosResolvedores([8,20],900),[14,46]);
 assert.deepEqual(posicoesDosResolvedores([5,10,15],900),[14,46,78]);
});

test('grupo colado no fundo é deslocado para dentro da folha (#687)',()=>{
 assert.deepEqual(posicoesDosResolvedores([870,882,894],900),[822,854,886]);
});

test('resolver sozinho nas bordas fica inteiro na folha',()=>{
 assert.deepEqual(posicoesDosResolvedores([5],900),[14]);
 assert.deepEqual(posicoesDosResolvedores([895],900),[886]);
});

test('grupo mais alto que a folha mantém o comportamento atual',()=>{
 const centros=Array.from({length:30},(_,i)=>400+i*4);
 const esperado=centros.map((_,i)=>458+(i-14.5)*32);
 assert.deepEqual(posicoesDosResolvedores(centros,900),esperado);
});

test('sem resolvedores, nada muda',()=>{
 assert.deepEqual(posicoesDosResolvedores([],900),[]);
});
