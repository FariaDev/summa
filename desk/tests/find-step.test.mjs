// O passo da busca no PDF por ocorrência (core/find.bend, TASK-179): várias
// ocorrências na mesma página têm, cada uma, o seu passo e o seu índice.
import test from 'node:test';
import assert from 'node:assert/strict';
import findCore from '../src/generated/find.core.js';

const hitsList=hits=>hits.reduceRight((tail,{page,count})=>({$:'Con',head:{page,count},tail}),{$:'Nil'});
const walk=(pages,current,active,forward)=>findCore.findTarget(true,forward,hitsList(pages),current,active);

test('propriedade: avançar ou recuar percorre todas as ocorrências exatamente uma vez (#320)', () => {
  for (let first = 1; first <= 6; first++) {
    for (let second = 0; second <= 6; second++) {
      const pages = [{page:2,count:first}];
      if (second) pages.push({page:5,count:second});
      const locations = pages.flatMap(({page,count}) => Array.from({length:count}, () => page));
      for (const forward of [true,false]) {
        let offset = 0;
        const seen = [];
        for (let i = 0; i < locations.length; i++) {
          seen.push(offset + 1);
          offset = walk(pages,locations[offset],offset + 1,forward) - 1;
        }
        const order = locations.map((_,i) => (forward ? i : (locations.length - i) % locations.length) + 1);
        assert.deepEqual(seen,order,`contagens=${first},${second}, avançar=${forward}`);
        assert.equal(offset,0);
      }
    }
  }
});

test('três ocorrências numa página: Enter anda 1→2→3→1, Shift+Enter 1→3', () => {
  const pages=[{page:1,count:3}];
  assert.deepEqual([1,2,3].map(active=>walk(pages,1,active,true)),[2,3,1]);
  assert.deepEqual([1,2,3].map(active=>walk(pages,1,active,false)),[3,1,2]);
});

test('contador mostra a ativa, não a primeira da página', () => {
  const pages=hitsList([{page:1,count:3}]);
  assert.deepEqual([1,2,3].map(active=>findCore.activeCount(pages,1,active)),[1,2,3].map(index=>({$:'Shown',index,total:3})));
});

test('occAt acha página e posição de cada ocorrência', () => {
  const pages=hitsList([{page:2,count:2},{page:5,count:1}]);
  assert.deepEqual([0,1,2,3,4].map(k=>findCore.occAt(pages,k)),[
    {$:'None'},
    {$:'Some',value:{$:'FindOcc',page:2,nth:0}},
    {$:'Some',value:{$:'FindOcc',page:2,nth:1}},
    {$:'Some',value:{$:'FindOcc',page:5,nth:0}},
    {$:'None'}
  ]);
});

test('termo novo entra pela primeira (recuando, pela última)', () => {
  const pages=hitsList([{page:2,count:2},{page:5,count:1}]);
  assert.equal(findCore.findTarget(false,true,pages,4,0),1);
  assert.equal(findCore.findTarget(false,false,pages,4,0),3);
});

test('rolando para outra página, o passo entra por ela', () => {
  const pages=[{page:1,count:2},{page:3,count:2},{page:6,count:1}];
  assert.equal(walk(pages,3,1,true),3,'primeira da página atual');
  assert.equal(walk(pages,4,1,true),5,'sem ocorrência na atual: primeira da seguinte');
  assert.equal(walk(pages,7,1,true),1,'depois da última página: volta à primeira');
  assert.equal(walk(pages,3,1,false),2,'recuando: a anterior à primeira da página');
});
