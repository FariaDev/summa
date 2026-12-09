import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import provaHost from '../src/livros/prova-capitulo.cjs';
import review from '../review.cjs';

const quiz={question:'Como começa uma busca binária?',options:[{label:'No meio'},{label:'No fim'}],correctAnswer:'No meio'};
let contador=0;
class FakeWorker extends EventEmitter{
 constructor(texto){super();this.texto=texto;this.numero=++contador;}
 async request(_type,{message}){
  this.texto.push(JSON.parse(message).text);
  this.emit('event',{type:'message_end',message:{role:'assistant',content:[{type:'text',text:JSON.stringify({...quiz,question:quiz.question+' ('+this.numero+')'})}]}});
  this.emit('event',{type:'agent_settled'});
 }
 stop(){}
}

const indice={paginas:5,titulo:'Algoritmos',paginasRespostas:[3],
 secoes:[{pagina:1,titulo:'Busca',nivel:1},{pagina:2,titulo:'Passo a passo',nivel:2},{pagina:4,titulo:'Ordenação',nivel:1}],
 blocos:[1,2,3,4,5].map(pagina=>({pagina,texto:pagina===3?'Gabarito':'Texto '+pagina}))};

async function preparar(t,worker){
 const runtime=await fs.mkdtemp(path.join(os.tmpdir(),'livros-prova-')),id='c'.repeat(64),dir=path.join(runtime,'livros',id);
 t.after(()=>fs.rm(runtime,{recursive:true,force:true}));
 await fs.mkdir(dir,{recursive:true});
 await fs.writeFile(path.join(dir,'indice.json'),JSON.stringify(indice));
 await fs.writeFile(path.join(dir,'livro.pdf'),'fixture');
 const handlers=new Map(),log=[];
 const host=provaHost.registrarProvaCapitulo({runtime,registrar:{handle:(name,fn)=>handlers.set(name,fn)},allowSender:()=>true,
  language:()=>'pt-BR',worker,reviewPayload:()=>review.readItems(runtime,'livro:'+id),log:(_s,erro)=>log.push(erro)});
 t.after(()=>host.close());
 return {abrir:capitulo=>handlers.get('livros-prova-abrir')({},id,capitulo),
  concluir:(capitulo,i,opcao)=>handlers.get('livros-prova-concluir')({},id,capitulo,i,opcao),
  read:()=>review.readItems(runtime,'livro:'+id),log,
  resultado:async()=>JSON.parse(await fs.readFile(path.join(runtime,'livros',id,'provas-capitulos.json'),'utf8'))};
}

test('as seções do capítulo seguem a trilha do leitor e deixam de fora as páginas de respostas',()=>{
 const secoes=provaHost.secoesDoCapitulo(indice,1);
 assert.deepEqual(secoes.map(s=>[s.titulo,s.pagina,s.fim]),[['Busca',1,1],['Passo a passo',2,3]]);
 assert.doesNotMatch(secoes[1].texto,/Gabarito/);
 assert.deepEqual(provaHost.secoesDoCapitulo(indice,2).map(s=>s.titulo),['Ordenação']);
 assert.deepEqual(provaHost.secoesDoCapitulo(indice,3),[]);
 const lista=provaHost.pedidos(secoes);
 assert.deepEqual(lista.map(p=>p.kind),['secao','secao','capitulo']);
 assert.match(lista[2].texto,/Texto 1[\s\S]*Texto 2/);
});

test('o gabarito no sumário não renumera os capítulos seguintes (#581)',()=>{
 const comGabarito={paginas:6,paginasRespostas:[3],titulo:'Algoritmos',
  secoes:[{pagina:1,titulo:'Busca',nivel:1},{pagina:3,titulo:'Answers to exercises',nivel:1},
   {pagina:5,titulo:'Ordenação',nivel:1}],
  blocos:[1,2,3,4,5,6].map(pagina=>({pagina,texto:pagina===3?'Gabarito':'Texto '+pagina}))};
 assert.deepEqual(provaHost.secoesDoCapitulo(comGabarito,2).map(s=>s.titulo),['Ordenação']);
 assert.deepEqual(provaHost.secoesDoCapitulo(comGabarito,3),[]);
});

test('a prova pergunta por seção e uma do capítulo, e só erro e pulo vão ao Caderno',async t=>{
 const textos=[];
 const {abrir,concluir,read,resultado,log}=await preparar(t,()=>new FakeWorker(textos));
 const prova=await abrir(1);
 assert.equal(prova.perguntas.length,3);
 assert.match(prova.perguntas[0].question,/^Como começa uma busca binária\? \(\d+\)$/);
 assert.deepEqual(prova.perguntas[0].options,['No meio','No fim']);
 assert.deepEqual(prova.respondidas,[]);
 assert.ok(textos.some(texto=>/Texto 1[\s\S]*Texto 2/.test(texto)));
 assert.equal((await abrir(1)).perguntas.length,3);
 assert.equal(textos.length,3);
 const certa=await concluir(1,0,1);
 assert.equal(certa.correct,true);assert.equal(certa.final,null);
 assert.deepEqual(read(),[]);
 const errada=await concluir(1,1,2);
 assert.equal(errada.correct,false);assert.equal(errada.answer,'No meio');
 assert.equal(await concluir(1,1,1),null);
 assert.deepEqual((await abrir(1)).respondidas,[0,1]);
 const fim=await concluir(1,2,null);
 assert.equal(fim.answer,'');
 assert.deepEqual(fim.final,{certas:1,total:3});
 assert.deepEqual(await resultado(),{1:{certas:1,total:3}});
 assert.deepEqual(read().map(item=>item.attempt).sort(),['','No fim']);
 assert.equal(read()[0].ref.name,'Algoritmos');
 assert.deepEqual(log,[]);
});

test('capítulo sem texto ou geração que falha não entrega prova',async t=>{
 class Falha extends FakeWorker{async request(){this.emit('event',{type:'desk_error',message:'fixture: engine offline'});}}
 const {abrir,log}=await preparar(t,()=>new Falha([]));
 /* #519: a tela diz por quê, em vez de um "tente de novo" sem causa. */
 assert.deepEqual(await abrir(1),{falha:{tipo:'motor',detalhe:'fixture: engine offline'}});
 assert.deepEqual(await abrir(3),{falha:{tipo:'curto'}});
 assert.ok(log.includes('fixture: engine offline'));
 await assert.rejects(()=>abrir(0),/capítulo inválido/);
});

class RespostaWorker extends EventEmitter{
 constructor(respostas){super();this.respostas=respostas;this.i=0;}
 async request(){
  const texto=this.respostas[Math.min(this.i++,this.respostas.length-1)];
  this.emit('event',{type:'message_end',message:{role:'assistant',content:[{type:'text',text:JSON.stringify(texto)}]}});
  this.emit('event',{type:'agent_settled'});
 }
 stop(){}
}

test('prova escolhe o motivo da maioria quando todas falham',async t=>{
 const formato={...quiz,options:[{label:'A',text:''},{label:'B',text:'texto'}],correctAnswer:'A'};
 const grande={...quiz,question:'Q'.repeat(401)};
 const worker=new RespostaWorker([formato,grande,grande]);
 const {abrir}=await preparar(t,()=>worker);
 assert.deepEqual(await abrir(1),{falha:{tipo:'grande'}});
});

test('prova com uma pergunta faltando avisa e segue com as boas',async t=>{
 const formato={...quiz,options:[{label:'A',text:''},{label:'B',text:'texto'}],correctAnswer:'A'};
 const worker=new RespostaWorker([quiz,formato,quiz]);
 const {abrir}=await preparar(t,()=>worker);
 const prova=await abrir(1);
 assert.equal(prova.falha,undefined);
 assert.equal(prova.perguntas.length,2);
 assert.deepEqual(prova.aviso,{faltando:1,total:3});
});

test('erro de sistema com code não vira tipo de falha da prova',async t=>{
 class ErroComCodigo extends FakeWorker{
  async request(){
   const error=Error('ENOENT: fixture não encontrada');
   error.code='ENOENT';
   throw error;
  }
 }
 const {abrir}=await preparar(t,()=>new ErroComCodigo([]));
 const {falha}=await abrir(1);
 assert.equal(falha.tipo,'motor');
 assert.match(falha.detalhe,/ENOENT/);
});
