/* `waits.mjs` sem Electron: `pollUntil` de verdade e as esperas de página
   contra uma página falsa que só guarda o que recebeu (#48). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pollUntil,readJsonSnapshot,layoutStable,nextFrames,pdfRenderIdle} from './waits.mjs';
import {settle} from './layout-measure.mjs';

/** Página falsa: registra `evaluate`/`waitForFunction` e devolve o que foi pedido. */
class RecordingPage{
 constructor(){this.evaluated=[];this.waited=[];}
 async evaluate(fn,arg){this.evaluated.push({fn:String(fn),arg});return undefined;}
 async waitForFunction(fn,arg,options){this.waited.push({fn:String(fn),arg,options});return true;}
}

test('pollUntil devolve o primeiro valor aprovado',async()=>{
 let reads=0;
 const value=await pollUntil(async()=>++reads,count=>count>=3,{interval:1});
 assert.equal(value,3);
 assert.equal(reads,3);
});

test('pollUntil estoura dizendo o que esperava e o último valor visto',async()=>{
 await assert.rejects(
  pollUntil(()=>'meio',value=>value==='fim',{timeout:20,interval:5,what:'o estado "fim"'}),
  /esperava o estado "fim" em 20 ms; último valor visto: "meio"/
 );
});

test('pollUntil com onTimeout return devolve o último valor em vez de lançar',async()=>{
 const value=await pollUntil(()=>7,count=>count>100,{timeout:15,interval:5,onTimeout:'return'});
 assert.equal(value,7);
});

test('readJsonSnapshot permite esperar a regravação sem esconder erros de leitura',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mesa-json-snapshot-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'desk.json');
 assert.throws(()=>readJsonSnapshot(file),{code:'ENOENT'});
 const snapshots=['','{"ready":','{"ready":true}'];
 let reads=0;
 const state=await pollUntil(()=>{
  fs.writeFileSync(file,snapshots[reads++]);
  return readJsonSnapshot(file);
 },value=>value?.ready,{interval:1});
 assert.deepEqual(state,{ready:true});
 assert.equal(reads,3);
});

test('layoutStable zera a memória do seletor e espera por quadros',async()=>{
 const page=new RecordingPage();
 await layoutStable(page,'#chat',{frames:6,timeout:1234});
 assert.equal(page.evaluated[0].arg,'#chat');
 assert.deepEqual(page.waited[0].arg,['#chat',6,true]);
 assert.deepEqual(page.waited[0].options,{polling:'raf',timeout:1234});
});

test('layoutStable sem posição mede só o tamanho (a conversa pode estar rolando)',async()=>{
 const page=new RecordingPage();
 await layoutStable(page,'#messages',{position:false});
 assert.deepEqual(page.waited[0].arg,['#messages',4,false]);
});

test('nextFrames pede a quantidade de quadros à página',async()=>{
 const page=new RecordingPage();
 await nextFrames(page,5);
 assert.equal(page.evaluated[0].arg,5);
});

test('pdfRenderIdle zera a memória e espera por quadros com o prazo dado',async()=>{
 const page=new RecordingPage();
 await pdfRenderIdle(page,{frames:9,timeout:777});
 assert.equal(page.waited[0].arg,9);
 assert.deepEqual(page.waited[0].options,{polling:'raf',timeout:777});
});

/** Página falsa que executa a função da página contra o retângulo da vez e
 *  estoura o prazo ao fim da sequência, como o Playwright faria. */
class LayoutStableTimeoutPage{
 constructor(rects){this.rects=rects;this.current=null;}
 async evaluate(fn,arg){return fn(arg);}
 async waitForFunction(fn,arg){for(const rect of this.rects){this.current=rect;if(fn(arg))return true;}throw Error('page.waitForFunction: Timeout 5000ms exceeded');}
}

/** Página falsa do `settle`: painéis com larguras e zoom dados, `polls`
 *  leituras da função da página e depois o estouro do prazo. */
class SettleTimeoutPage{
 constructor(panels,{polls=3}={}){
  this.poll=0;this.polls=polls;
  this.pages=panels.map(spec=>{
   const pageEl={
    getBoundingClientRect:()=>({left:spec.lefts?spec.lefts[Math.min(this.poll,spec.lefts.length-1)]:spec.left||0,width:spec.pageWidth}),
    querySelector:sel=>sel==='canvas'&&spec.canvasWidth!==null?{getBoundingClientRect:()=>({width:spec.canvasWidth})}:null,
   };
   const panel={querySelector:sel=>sel==='.pdf-viewport'?{clientWidth:spec.viewportWidth}:sel==='.pdf-page'?pageEl:sel==='.zoom-label'?{textContent:spec.zoom}:null};
   return {panel,pageEl};
  });
 }
 async evaluate(fn,arg){return fn(arg);}
 async waitForFunction(fn,arg){for(let i=0;i<this.polls;i++){if(fn(arg))return true;this.poll++;}throw Error('page.waitForFunction: Timeout 10000ms exceeded');}
 fakeDocument(){
  return {querySelectorAll:sel=>sel==='.pdf-page'?this.pages.map(({pageEl})=>pageEl):sel==='#pdf-grid .pdf-panel'?this.pages.map(({panel})=>panel):[]};
 }
}

/* As funções de página leem `document`/`window` globais: a falsa entra aí. */
function installFakeDom(t,doc){
 globalThis.window=globalThis;
 globalThis.document=doc;
 t.after(()=>{delete globalThis.document;delete globalThis.window;delete globalThis.__layoutStable;delete globalThis.__layoutSettle;});
}

const mainRect=width=>({x:0,y:44,width,height:856});

test('layoutStable ao estourar diz quantos quadros vieram e a última assinatura',async t=>{
 const page=new LayoutStableTimeoutPage([mainRect(1440),mainRect(1440)]);
 installFakeDom(t,{querySelector:()=>({getBoundingClientRect:()=>page.current})});
 await assert.rejects(layoutStable(page,'main'),error=>{
  assert.match(error.message,/o layout de main não parou em 5000 ms/);
  assert.match(error.message,/2 quadro\(s\) avaliados, 2 igual\(is\) seguido\(s\) de 4 preciso\(s\)/);
  assert.match(error.message,/última assinatura: "0,440,14400,8560"/);
  assert.match(error.message,/últimos retângulos: \["0,440,14400,8560"\]/);
  assert.match(error.message,/Timeout 5000ms exceeded/);
  return true;
 });
});

test('layoutStable ao estourar com oscilação diz que a contagem zera a cada quadro',async t=>{
 const rects=[1440,1441,1440,1441,1440].map(mainRect);
 const page=new LayoutStableTimeoutPage(rects);
 installFakeDom(t,{querySelector:()=>({getBoundingClientRect:()=>page.current})});
 await assert.rejects(layoutStable(page,'main'),error=>{
  assert.match(error.message,/5 quadro\(s\) avaliados, 1 igual\(is\) seguido\(s\) de 4 preciso\(s\)/);
  assert.match(error.message,/última assinatura: "0,440,14400,8560"/);
  assert.match(error.message,/14410/);
  return true;
 });
});

test('layoutStable ao estourar sem o elemento diz que ele nunca foi visto',async t=>{
 const page=new LayoutStableTimeoutPage([null,null,null]);
 installFakeDom(t,{querySelector:()=>page.current?{getBoundingClientRect:()=>page.current}:null});
 await assert.rejects(layoutStable(page,'main'),error=>{
  assert.match(error.message,/3 quadro\(s\) avaliados, 0 igual\(is\) seguido\(s\)/);
  assert.match(error.message,/última assinatura: null/);
  return true;
 });
});

test('settle ao estourar diz leituras, assinatura e o painel que não encaixou',async t=>{
 const page=new SettleTimeoutPage([
  {pageWidth:800,viewportWidth:800,canvasWidth:800,zoom:'100%',left:0},
  {pageWidth:700,viewportWidth:800,canvasWidth:700,zoom:'100%',left:800},
 ]);
 installFakeDom(t,page.fakeDocument());
 await assert.rejects(settle(page),error=>{
  assert.match(error.message,/o layout do PDF não assentou em 10000 ms/);
  assert.match(error.message,/3 leitura\(s\), 3 igual\(is\) seguida\(s\) de 12 precisa\(s\)/);
  assert.match(error.message,/última assinatura: "0,800 800,700"/);
  assert.match(error.message,/painel 2: zoom 100%, página 700px, viewport 800px, canvas 700px/);
  assert.doesNotMatch(error.message,/painel 1:/);
  return true;
 });
});

test('settle ao estourar com o canvas menor diz a largura do canvas',async t=>{
 const page=new SettleTimeoutPage([{pageWidth:800,viewportWidth:800,canvasWidth:780,zoom:'100%',left:0}],{polls:2});
 installFakeDom(t,page.fakeDocument());
 await assert.rejects(settle(page),error=>{
  assert.match(error.message,/painel 1: zoom 100%, página 800px, viewport 800px, canvas 780px/);
  return true;
 });
});

test('settle ao estourar sem painel fora do ajuste diz que a assinatura não assentou',async t=>{
 const page=new SettleTimeoutPage([{pageWidth:800,viewportWidth:800,canvasWidth:800,zoom:'100%',lefts:[0,20,0]}]);
 installFakeDom(t,page.fakeDocument());
 await assert.rejects(settle(page),error=>{
  assert.match(error.message,/3 leitura\(s\), 1 igual\(is\) seguida\(s\) de 12 precisa\(s\)/);
  assert.match(error.message,/última assinatura: "0,800"/);
  assert.match(error.message,/nenhum painel fora do ajuste/);
  return true;
 });
});

test('settle devolve quando a assinatura assenta e o painel encaixa',async t=>{
 const page=new SettleTimeoutPage([{pageWidth:800,viewportWidth:800,canvasWidth:800,zoom:'100%',left:0}],{polls:20});
 installFakeDom(t,page.fakeDocument());
 await settle(page);
});
