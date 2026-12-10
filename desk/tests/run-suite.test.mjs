/* O corredor sem Electron (#612): arquivo que trava ou sai com o pipe preso
   liquida rápido com diagnóstico, e a repetição é só do estouro do corredor.
   As fixtures são processos de mentira em fixtures/harness/ — nenhum Electron
   é aberto aqui. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs,runFile,runFileWithRetry} from './run-suite.mjs';
import {descendants,parseWindowsProcessTable,runAppClose} from './proc-tree.mjs';

const here=path.dirname(fileURLToPath(import.meta.url));
const FIXTURES=path.join(here,'fixtures','harness');
const alive=pid=>{try{process.kill(pid,0);return true;}catch{return false;}};
async function gone(pid,ms=5000){
 const end=Date.now()+ms;
 while(Date.now()<end){if(!alive(pid))return true;await new Promise(r=>setTimeout(r,50));}
 return !alive(pid);
}
const netoOf=text=>{
 const m=String(text).match(/NETO (\d+)/);
 assert.ok(m,`a fixture anunciou o neto: ${text}`);
 return Number(m[1]);
};

test('o prazo padrão por arquivo é 300 s e --timeout troca',()=>{
 assert.equal(parseArgs([]).timeout,300000);
 assert.equal(parseArgs(['--timeout','60']).timeout,60000);
});

test('a tabela do Windows vira pid/pai/início com grupo próprio',()=>{
 const out='  100    4 133900000000000000\r\n200  100 133900000000000001\r\nlixo\r\n';
 assert.deepEqual(parseWindowsProcessTable(out),[
  {pid:100,ppid:4,pgid:100,start:'133900000000000000'},
  {pid:200,ppid:100,pgid:200,start:'133900000000000001'},
 ]);
});

test('descendants desce a cadeia de pais da tabela do Windows, serve destacado incluso',()=>{
 const table=[
  {pid:100,ppid:4,pgid:100,start:'a'},
  {pid:200,ppid:100,pgid:200,start:'b'},
  {pid:300,ppid:200,pgid:300,start:'c'},
  {pid:400,ppid:200,pgid:400,start:'d'},
  {pid:999,ppid:4,pgid:999,start:'e'},
 ];
 assert.deepEqual(descendants(100,table).map(row=>row.pid).sort((x,y)=>x-y),[200,300,400]);
});

test('arquivo que sai com o neto segurando o stdout liquida na saída, sem esperar o close (#612)',{timeout:20000},async()=>{
 const started=Date.now();
 const out=await runFile(FIXTURES,'hang-exit-test.mjs',{block:'sai-com-neto',timeout:60000});
 const pid=netoOf(out.text);
 try{
  assert.equal(out.code,0);
  assert.ok(Date.now()-started<10000,'liquidou pelo dreno pós-exit, não pelo prazo de 60 s');
  assert.equal(out.timedOut,false);
  /* No Windows a saída limpa não varre o CIM (caro por arquivo); o neto é
     morto pelo finally abaixo. No POSIX a varredura é a da revista de 1 s. */
  if(process.platform!=='win32')assert.ok(await gone(pid),'o neto que segurava o pipe foi morto na varredura');
 }finally{
  try{process.kill(pid,'SIGKILL');}catch{/* já saiu */}
 }
});

test('arquivo preso liquida no prazo com o silêncio e as últimas linhas (#612)',{timeout:20000},async()=>{
 const started=Date.now();
 const out=await runFile(FIXTURES,'hang-exit-test.mjs',{block:'pendura',timeout:1200,grace:500});
 assert.equal(out.code,1);
 assert.equal(out.timedOut,true);
 assert.ok(Date.now()-started<10000,'não esperou o teto antigo de 600 s');
 assert.match(out.text,/estourou o prazo de 1s em hang-exit-test\.mjs; última saída há \d+s antes do prazo/);
 assert.match(out.text,/PENDURA antes da trava/);
 assert.match(out.text,/últimas linhas da saída:/);
 /* #821: o relatório do estouro traz o retrato da árvore viva (raiz com o
    comando dela) e declara as portas, em vez de só o silêncio. */
 assert.match(out.text,/diagnóstico do corredor — árvore viva e portas em escuta \(raiz pid \d+\):/);
 assert.match(out.text,/hang-exit-test\.mjs/);
 assert.match(out.text,/portas em escuta da árvore|nenhuma porta em escuta/);
 assert.match(out.text,/última atividade do Electron \(stdout\/stderr do main\):/);
});

test('a cauda do Electron entra no relatório do estouro (#821)',{timeout:20000},async()=>{
 const out=await runFile(FIXTURES,'hang-exit-test.mjs',{block:'pendura-com-diag',timeout:1200,grace:500});
 assert.equal(out.timedOut,true);
 assert.match(out.text,/electron fake: linha do stderr do main/);
});

test('trava depois do PASS é repetida uma vez, marcada como repetida, e a segunda tentativa vale (#612)',{timeout:30000},async()=>{
 const marker=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'mesa-hang-')),'marcador');
 try{
  const out=await runFileWithRetry(FIXTURES,'hang-exit-test.mjs',{block:'pendura-uma-vez',timeout:1200,grace:500,env:{HANG_MARKER:marker}});
  assert.equal(out.code,0,'a repetição que passou limpa o arquivo');
  assert.equal(out.retried,true,'a repetição fica marcada para o resumo nunca sair verde calado');
  assert.match(out.text,/foi repetida uma vez; a repetição passou/);
  assert.match(out.text,/segunda vez: ok/);
 }finally{
  fs.rmSync(path.dirname(marker),{recursive:true,force:true});
 }
});

test('trava sem PASS impresso é falha de verdade: não repete (#612, revisão)',{timeout:30000},async()=>{
 const counter=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'mesa-pendura-')),'contador');
 try{
  const started=Date.now();
  const out=await runFileWithRetry(FIXTURES,'hang-exit-test.mjs',{block:'pendura',timeout:1200,grace:500,env:{CONTADOR:counter}});
  assert.equal(out.code,1);
  assert.equal(out.timedOut,true);
  assert.equal(out.retried,undefined,'sem evidência de teste julgado, não há repetição');
  assert.equal(fs.readFileSync(counter,'utf8'),'1','o arquivo rodou exatamente uma vez');
  assert.ok(Date.now()-started<4000,'uma tentativa só de 1,2 s, não duas');
  assert.doesNotMatch(out.text,/foi repetida/);
 }finally{
  fs.rmSync(path.dirname(counter),{recursive:true,force:true});
 }
});

test('estouro depois do PASS nas duas tentativas reprova e junta os dois relatórios (#612)',{timeout:30000},async()=>{
 const started=Date.now();
 const out=await runFileWithRetry(FIXTURES,'hang-exit-test.mjs',{block:'pendura-apos-pass',timeout:1200,grace:500});
 assert.equal(out.code,1);
 assert.equal(out.timedOut,true);
 assert.equal(out.retried,true);
 assert.ok(Date.now()-started<20000,'duas tentativas de 1,2 s, não o teto antigo em dobro');
 assert.match(out.text,/estourou o prazo de 1s nas duas tentativas/);
 assert.match(out.text,/1ª tentativa/);
 assert.match(out.text,/2ª tentativa/);
});

/* #821 rodada 3: o watchdog derruba o teste vivo sem saída com código 86 —
   para o corredor é a mesma trava do estouro de prazo: julgado, repete uma
   vez; sem PASS, falha de verdade na hora, sem esperar os 300 s. */
test('código 86 depois do PASS é repetido uma vez como trava do corredor (#821)',{timeout:30000},async()=>{
 const marker=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'mesa-hang86-')),'marcador');
 try{
  const out=await runFileWithRetry(FIXTURES,'hang-exit-test.mjs',{block:'watchdog-86',timeout:1200,grace:500,env:{HANG_MARKER:marker}});
  assert.equal(out.code,0,'a repetição que passou limpa o arquivo');
  assert.equal(out.retried,true);
  assert.equal(out.watchdogExit,true,'a repetição carrega a marca do watchdog para a linha de status');
  assert.match(out.text,/código 86 do watchdog .*foi repetida uma vez; a repetição passou/);
 }finally{
  fs.rmSync(path.dirname(marker),{recursive:true,force:true});
 }
});

test('código 86 sem PASS não repete: falha nomeada na hora (#821)',{timeout:30000},async()=>{
 const started=Date.now();
 const out=await runFileWithRetry(FIXTURES,'hang-exit-test.mjs',{block:'sai-86',timeout:1200,grace:500});
 assert.equal(out.code,86);
 assert.equal(out.watchdogExit,true);
 assert.equal(out.retried,undefined,'sem evidência de teste julgado, não há repetição');
 assert.match(out.text,/código 86 do watchdog do arnês/);
 assert.ok(Date.now()-started<4000,'sai na hora do 86, sem esperar o prazo do corredor');
});

test('falha rápida de asserção não repete: sai com o código dela, uma vez só (#612, revisão)',{timeout:30000},async()=>{
 const counter=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'mesa-falha-')),'contador');
 try{
  const out=await runFileWithRetry(FIXTURES,'hang-exit-test.mjs',{block:'falha-rapida',timeout:1200,grace:500,env:{CONTADOR:counter}});
  assert.equal(out.code,1);
  assert.equal(out.timedOut,false);
  assert.equal(out.retried,undefined);
  assert.equal(fs.readFileSync(counter,'utf8'),'1','o arquivo rodou exatamente uma vez');
 }finally{
  fs.rmSync(path.dirname(counter),{recursive:true,force:true});
 }
});

test('a linha de status de repetido carrega o estouro; a normal não carrega nada (#612, revisão)',async()=>{
 const {formatStatusLine}=await import('./run-suite.mjs');
 assert.equal(typeof formatStatusLine,'function');
 assert.match(formatStatusLine({status:'ok',retried:true,timeoutSeconds:300},'cards-ui.mjs',312),/^ok \(repetido após estouro de 300s\) cards-ui\.mjs \(312s\)$/);
 assert.equal(formatStatusLine({status:'ok'},'cards-ui.mjs',12),'ok    cards-ui.mjs (12s)');
 assert.match(formatStatusLine({status:'falha',retried:true,timeoutSeconds:300},'cards-ui.mjs',605),/^FALHA \(repetido após estouro de 300s\) /);
 assert.match(formatStatusLine({status:'ok',retried:true,watchdogExit:true},'ui-smoke.mjs',285),/^ok \(repetido após watchdog de 86\) ui-smoke\.mjs \(285s\)$/);
});

/** App fake que nunca fecha nem sai: o prazo do runAppClose tem de liquidar rápido. */
function hangingApp(){
 return {
  close:()=>new Promise(()=>{}),
  process:()=>({pid:999999,exitCode:null,signalCode:null,stdio:[],once(){}}),
  evaluate:async()=>{},
 };
}

test('app.close() preso liquidado no prazo força o fechamento e diz isso (#612)',{timeout:20000},async()=>{
 const started=Date.now();
 await assert.rejects(runAppClose(hangingApp(),{timeout:150}),/o app\.close\(\) não terminou.*fechamento forçado pelo closeApp/);
 assert.ok(Date.now()-started<10000,'não ficou preso no close cru');
});

/* #821 rodada 3 reverte a dispensa da rodada 2: dispensar o app.close() com
   o processo morto deixava a conexão do Playwright aberta segurando o loop
   do teste depois do PASS. Com o socket morto o evaluate do handler rejeita
   na hora e o close liquida (sonda no windows-latest: 0-1 ms por ciclo).
   O close é sempre chamado; quem derruba o preso é o prazo + o closeApp. */
test('app já saído fecha pelo caminho gracioso (#821)',async()=>{
 let closed=false;
 const app={close:async()=>{closed=true;},process:()=>({pid:999999,exitCode:0,signalCode:null,stdio:[],once(){}}),evaluate:async()=>{}};
 await runAppClose(app,{timeout:1000});
 assert.equal(closed,true,'o close do Playwright é chamado mesmo com o processo já morto');
});

test('app.close() que responde passa direto, sem forçar nada (#612)',async()=>{
 let closed=false;
 const app={...hangingApp(),close:async()=>{closed=true;},process:()=>{throw Error('fechado');}};
 await runAppClose(app,{timeout:1000});
 assert.equal(closed,true);
});

/* #683: filtro que não casa nada reprova mesmo com --shard; fatia vazia de
   lista não vazia segue verde. O corredor sai antes de abrir Electron. */
test('run-ui: filtro vazio sai 1 com shard; fatia vazia de lista cheia sai 0 (#683)',async()=>{
 const {spawnSync}=await import('node:child_process');
 const runUi=(args)=>spawnSync(process.execPath,[path.join(here,'run-ui.mjs'),...args],{encoding:'utf8',timeout:60000});
 const nomatchShard=runUi(['--windows-ci','--shard','1/6','nomatchxyz123']);
 assert.equal(nomatchShard.status,1,`--shard com filtro vazio: ${nomatchShard.stdout}${nomatchShard.stderr}`);
 assert.equal(runUi(['--shard','1/6','nomatchxyz123']).status,1,'sem --windows-ci idem');
 const emptySlice=runUi(['--files','composer-box-ui.mjs','--shard','2/2']);
 assert.equal(emptySlice.status,0,`fatia 2/2 de 1 arquivo: ${emptySlice.stdout}${emptySlice.stderr}`);
 assert.match(emptySlice.stdout,/não tem testes de janela/);
});
