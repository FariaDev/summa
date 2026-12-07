/* Fatias do corredor (`--shard I/N`): cobertura completa, sem repetição e
   `1/1` igual à rodada inteira. A divisão precisa ser a mesma em toda máquina,
   senão dois jobs da matriz rodariam o mesmo arquivo e outro ficaria de fora. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseShard,shardFiles,uiFiles} from './suite-files.mjs';
import {windowsSerialUiFiles,windowsUiShard} from './windows-ui-shards.mjs';

const files=Array.from({length:19},(_,i)=>`teste-${String(i).padStart(2,'0')}-ui.mjs`);

test('o corredor não descobre a auditoria manual de capturas',()=>{
 assert.ok(!uiFiles().includes('capture-auditoria-ui.mjs'));
 assert.deepEqual(uiFiles('capture-auditoria'),[]);
});

test('a fumaça do OpenCode real só entra quando pedida pelo nome',()=>{
 const fumaça='fumaca-opencode-real-ui.mjs';
 assert.ok(!uiFiles().includes(fumaça),'a suíte cheia não baixa o binário de ~100 MB');
 assert.deepEqual(uiFiles('fumaca'),[fumaça]);
});

test('as fatias juntas cobrem a lista exatamente uma vez',()=>{
 const fatias=[1,2,3,4].map(index=>shardFiles(files,{index,count:4}));
 assert.deepEqual(fatias.flat().sort(),files);
 assert.equal(new Set(fatias.flat()).size,files.length);
});

test('as seis fatias do Windows cobrem a descoberta uma vez, com os motores pesados na primeira',()=>{
 const picked=uiFiles();
 const shards=Array.from({length:6},(_,i)=>windowsUiShard(picked,{index:i+1,count:6}));
 assert.ok(shards.every(shard=>shard.length>0));
 assert.deepEqual(shards.flat().sort(),picked);
 const engines=['i18n-en-leaks-ui.mjs','pi-opcional-ui.mjs','stream-motion-ui.mjs','switch-engine-ui.mjs'];
 assert.ok(engines.every(file=>shards[0].includes(file)&&windowsSerialUiFiles.has(file)));
 assert.ok(windowsSerialUiFiles.has('model-picker-catalog-ui.mjs'));
});

test('o rateio ponderado reserva a fatia serial e ordena os maiores antes dos menores',()=>{
 const engine='switch-engine-ui.mjs';
 const picked=['a','b','c','d',engine];
 const weights={a:1,b:2,c:3,d:10,[engine]:4};
 assert.deepEqual(windowsUiShard(picked,{index:1,count:2},weights),[engine,'c','b','a']);
 assert.deepEqual(windowsUiShard(picked,{index:2,count:2},weights),['d']);
 const unmapped=[...picked,'new-a','new-b','new-c'];
 const shards=[1,2].flatMap(index=>windowsUiShard(unmapped,{index,count:2},weights));
 assert.deepEqual(shards.sort(),unmapped.sort());
});

test('--shard 1/1 é a lista inteira, como sem shard',()=>{
 assert.deepEqual(shardFiles(files,parseShard('1/1')),files);
 assert.deepEqual(shardFiles(files,null),files);
 assert.equal(parseShard(null),null);
});

test('a divisão é round-robin determinístico na ordem recebida',()=>{
 const shard=parseShard('2/2');
 assert.deepEqual(shardFiles(['a','b','c','d','e'],shard),['b','d']);
 assert.deepEqual(shardFiles(['a','b','c','d','e'],shard),['b','d']);
 const counts=[1,2,3,4].map(index=>shardFiles(files,{index,count:4}).length);
 assert.ok(Math.max(...counts)-Math.min(...counts)<=1);
});

test('--shard recusa formato e faixa que não cobrem a lista',()=>{
 for(const value of ['2','dois','1/2/3','0/4','5/4','2/0']){
  assert.throws(()=>parseShard(value),/--shard: esperava/,`aceitou "${value}"`);
 }
 assert.throws(()=>shardFiles(files,{index:0,count:4}),/--shard: esperava/);
});
