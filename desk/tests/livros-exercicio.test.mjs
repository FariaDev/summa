import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import exercise from '../src/livros/exercicio-host.cjs';
import {pedirAoTutorExercicio} from '../src/livros/exercicio-tutor.cjs';
import leitura from '../src/livros/tutor-leitura.cjs';
import review from '../review.cjs';
import schedule from '../src/study-data/review-schedule.cjs';

class FakeExerciseTutor extends EventEmitter{
 constructor(next){super();this.next=next;}
 async request(_type,{message}){
  const response=this.next(JSON.parse(message));
  if(!response){this.emit('event',{type:'desk_error',message:'offline'});return;}
  this.emit('event',{type:'message_end',message:{role:'assistant',content:[{type:'text',text:JSON.stringify(response)}]}});
  this.emit('event',{type:'agent_settled'});
 }
 stop(){}
}

async function fixture(t){
 const runtime=await fs.mkdtemp(path.join(os.tmpdir(),'livros-exercicio-')),id='e'.repeat(64);
 t.after(()=>fs.rm(runtime,{recursive:true,force:true}));
 const dir=path.join(runtime,'livros',id),key='livro:'+id;
 await fs.mkdir(dir,{recursive:true});
 const respostas={'1.1':{pagina:3,passo:1,texto:'1.1 Série linear.'},'1.2':{pagina:3,passo:2,texto:'1.2 Use cristal.'}};
 const blocos=['1.1','1.2','1.3','1.4'].map((exercicio,i)=>({pagina:2,passo:i+1,tipo:'exercicio',exercicio,texto:exercicio+' Qual é o método '+i+'?'}));
 respostas['1.3']={pagina:3,passo:3,texto:'1.3 Via direta.'};
 respostas['1.4']={pagina:3,passo:4,texto:'1.4 Caminho inverso.'};
 const ids=new Map();
 const ligacoes={};
 for(const bloco of blocos){
  bloco.exercicioId=bloco.pagina+':'+bloco.passo;
  ids.set(bloco.exercicio,bloco.exercicioId);
  ligacoes[bloco.exercicioId]=respostas[bloco.exercicio];
 }
 blocos.push({pagina:2,passo:5,tipo:'exercicio',exercicio:'1.1',exercicioId:'2:5',texto:'1.1 Outra pergunta?'});
 ligacoes['2:5']={pagina:3,passo:5,texto:'1.1 Outra resposta.'};
 const apendice=Object.entries(ligacoes).map(([respostaPara,b])=>({...b,respostaPara}));
 await fs.writeFile(path.join(dir,'indice.json'),JSON.stringify({paginas:4,paginasRespostas:[3],titulo:'Métodos',secoes:[],respostas:ligacoes,blocos:[...blocos,...apendice]}));
 await fs.writeFile(path.join(dir,'leitura.json'),JSON.stringify({leuAte:{pagina:3,passo:5}}));
 const respostasFake=[],pedidos=[];
 function fakeWorker({systemPrompt}){
  assert.match(systemPrompt,/in English/);
  return new FakeExerciseTutor(context=>{pedidos.push(context);return respostasFake.shift();});
 }
 function registrar(){
  let handler;
  const ipcMain={handle:(name,fn)=>{assert.equal(name,'livros-exercicio');handler=fn;}};
  const host=exercise.registrarExercicios({registrar: ipcMain,runtime,allowSender:()=>true,language:()=>'en',worker:fakeWorker,
   reviewPayload:()=>review.readItems(runtime,key)});
  t.after(()=>host.close());
  return (numero,acao,attempt)=>handler({},id,ids.get(numero)||numero,acao,attempt);
 }
 const ler=leitura.criarLeituraTutor({runtime,tentativas:(id,numero)=>exercise.tentativasExercicio(runtime,id,numero)});
 return {runtime,key,dir,call:registrar(),registrar,respostasFake,pedidos,ler:()=>ler(id,{pagina:3})};
}

test('a primeira tentativa abre somente sua resposta e guarda o que o aluno tentou',async t=>{
 const {call,registrar,respostasFake,ler,key,runtime}=await fixture(t);
 const {card}=await call('1.1','abrir');
 assert.equal(card.unlocked,false);
 assert.equal(card.answer,undefined);
 assert.equal((await call('1.1','ver')).status,'locked');
 assert.equal((await ler()).motivo,'resposta');
 respostasFake.push(null,{correct:false,text:'A resposta é SERIE, linear!'});
 assert.equal((await call('1.1','conferir','Minha conjectura')).status,'retry');
 assert.equal((await ler()).motivo,'resposta');
 const wrong=await call('1.1','conferir','Minha conjectura');
 assert.deepEqual(wrong.card.attempts,[{text:'Minha conjectura',correct:false,feedback:''}]);
 assert.equal(wrong.card.answer,undefined);
 assert.equal(wrong.review[0].attempt,'Minha conjectura');
 assert.equal(wrong.review[0].solution,'Série linear.');
 assert.equal((await ler()).texto,'1.1 Série linear.');
 review.reviewSave(runtime,{courseId:key,mode:'edit',key:wrong.review[0],item:{...wrong.review[0],solution:'Minha edição'}});
 assert.equal((await call('1.1','ver')).card.answer,'Série linear.');
 assert.equal(review.readItems(runtime,key)[0].solution,'Minha edição');
 assert.deepEqual((await registrar()('1.1','abrir')).card.attempts,wrong.card.attempts);
 assert.equal((await registrar()('1.1','abrir')).card.answer,'Série linear.');
});

test('exercícios de mesmo número mantêm respostas, tentativas e dicas independentes',async t=>{
 const {call,ler,respostasFake,registrar}=await fixture(t);
 assert.equal((await call('2:5','abrir')).card.question,'Outra pergunta?');
 respostasFake.push({text:'Compare os termos.'},{correct:true,text:'Certo.'});
 await call('2:5','dica');
 await call('2:5','conferir','Minha hipótese');
 assert.equal((await call('2:5','ver')).card.answer,'Outra resposta.');
 assert.equal((await ler()).texto,'1.1 Outra resposta.');
 assert.equal((await registrar()('2:5','abrir')).card.hints.length,1);
 const {card}=await registrar()('1.1','abrir');
 assert.deepEqual(card.hints,[]);
 assert.deepEqual(card.attempts,[]);
 assert.equal(card.unlocked,false);
});

test('recusa e pede outra dica, cobra só três pistas e registra os gatilhos no Caderno',async t=>{
 const {call,respostasFake,pedidos}=await fixture(t);
 respostasFake.push({text:'SÉRIE, linear!'}, {text:'Considere a sequência.'},{text:'Compare os termos.'},{text:'Procure um padrão.'});
 assert.deepEqual((await call('1.1','dica')).card.hints,['Considere a sequência.']);
 assert.equal(pedidos.length,2);
 assert.equal(pedidos[1].action,'hint');
 await call('1.1','dica');
 const terceira=await call('1.1','dica');
 assert.equal(terceira.card.canHint,false);
 assert.equal(terceira.review[0].attempt,'');
 assert.equal(terceira.review[0].solution,undefined);
 assert.equal((await call('1.1','dica')).status,'limit');
 assert.equal(pedidos.length,4);
 respostasFake.push({correct:false,text:'Tente comparar os termos.'},{correct:true,text:'Isso está correto.'});
 assert.equal((await call('1.1','conferir','Minha resposta')).review[0].attempt,'Minha resposta');
 assert.equal((await call('1.2','conferir','Uma hipótese')).review,undefined);
 const vista=await call('1.2','ver');
 assert.equal(vista.card.answer,'Use cristal.');
 assert.equal(vista.review[0].attempt,'Uma hipótese');
});

test('Caderno cheio não impede guardar o cartão nem altera o arquivo',async t=>{
 const {call,runtime,respostasFake,registrar}=await fixture(t);
 const file=path.join(runtime,review.FILENAME),full=JSON.stringify({unrelated:'x'.repeat(1024*1024-17)});
 await fs.writeFile(file,full);
 respostasFake.push({correct:false,text:'Tente outra abordagem.'});
 const result=await call('1.3','conferir','Uma hipótese');
 assert.equal(result.status,'notebookFull');
 assert.equal((await registrar()('1.3','abrir')).card.unlocked,true);
 assert.equal(await fs.readFile(file,'utf8'),full);
});

test('Caderno e agenda distinguem exercícios da mesma página com enunciados iguais',async t=>{
 const {call,runtime,key,dir,respostasFake}=await fixture(t);
 const file=path.join(dir,'indice.json'),indice=JSON.parse(await fs.readFile(file,'utf8'));
 indice.blocos.find(bloco=>bloco.exercicioId==='2:5').texto=indice.blocos[0].texto;
 await fs.writeFile(file,JSON.stringify(indice));
 respostasFake.push({correct:false,text:'Tente de novo.'},{correct:false,text:'Tente de novo.'});
 await call('1.1','conferir','Primeira tentativa');
 await call('2:5','conferir','Segunda tentativa');
 const items=review.readItems(runtime,key);
 assert.deepEqual(items.map(item=>item.attempt),['Segunda tentativa','Primeira tentativa']);
 assert.notEqual(schedule.stableId(items[0]),schedule.stableId(items[1]));
 const [segundo,primeiro]=items;
 review.reviewSave(runtime,{courseId:key,mode:'edit',key:primeiro,item:{...primeiro,solution:'Editada'}});
 assert.deepEqual(review.readItems(runtime,key).map(item=>item.solution),[segundo.solution,'Editada']);
});

test('aceita dicas e retorno para um gabarito simbólico sem deixar escapar o símbolo',async t=>{
 const {call,dir,respostasFake,pedidos}=await fixture(t);
 const file=path.join(dir,'indice.json'),indice=JSON.parse(await fs.readFile(file,'utf8'));
 indice.respostas['2:1'].texto='1.1 ∅';
 await fs.writeFile(file,JSON.stringify(indice));
 respostasFake.push({text:'Escreva ∅.'},{text:'Conte os elementos.'},{correct:true,text:'Certo.'});
 assert.deepEqual((await call('1.1','dica')).card.hints,['Conte os elementos.']);
 assert.equal(pedidos.length,2);
 assert.equal((await call('1.1','conferir','{}')).card.attempts[0].feedback,'Certo.');
});

test('espaços dentro de um gabarito simbólico não permitem vazá-lo',async t=>{
 const {call,dir,respostasFake,pedidos}=await fixture(t);
 const file=path.join(dir,'indice.json'),indice=JSON.parse(await fs.readFile(file,'utf8'));
 indice.respostas['2:1'].texto='1.1 {}';
 await fs.writeFile(file,JSON.stringify(indice));
 respostasFake.push({text:'Use { }.'},{text:'Conte os elementos.'},{correct:true,text:'Está certo: {   }.'});
 assert.deepEqual((await call('1.1','dica')).card.hints,['Conte os elementos.']);
 assert.equal(pedidos.length,2);
 assert.equal((await call('1.1','conferir','∅')).card.attempts[0].feedback,'');
});

/* #660: gabarito de um dígito não queima as dicas nem apaga o feedback só
   porque o texto comum contém o dígito; símbolo de 1 caractere segue guardado
   pelos testes acima. */
test('gabarito de um dígito aceita dica e feedback com o número no texto (#660)',async t=>{
 const runtime=await fs.mkdtemp(path.join(os.tmpdir(),'livros-exercicio-um-'));
 t.after(()=>fs.rm(runtime,{recursive:true,force:true}));
 let pedidos=0;
 const worker=()=>{pedidos++;return new FakeExerciseTutor(()=>({text:'conte nos dedos: faltam 4 para fechar'}));};
 const dica=await pedirAoTutorExercicio({runtime,worker,signal:new AbortController().signal,idioma:'pt-BR',dicas:0,
  contexto:{question:'Quantos lados?',answer:'4',hints:[]}});
 assert.equal(dica?.text,'conte nos dedos: faltam 4 para fechar');
 assert.equal(pedidos,1,'aceita de primeira, sem queimar as três tentativas');
 const conferirWorker=()=>new FakeExerciseTutor(()=>({correct:false,text:'quase: faltam 4 passos'}));
 const conferido=await pedirAoTutorExercicio({runtime,worker:conferirWorker,signal:new AbortController().signal,idioma:'pt-BR',dicas:0,
  contexto:{question:'Quantos lados?',answer:'4',hints:[],attempt:'3'}});
 assert.equal(conferido.text,'quase: faltam 4 passos','feedback preservado com correct:false');
 assert.equal(conferido.correct,false);
});
