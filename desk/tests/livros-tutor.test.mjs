import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import leitura from '../src/livros/tutor-leitura.cjs';
import bridge from '../activity-bridge.cjs';
import {livroBridgeTool} from '../src/extensions/mesa-livro/tool.mjs';
import {mesaTools} from '../src/extensions/summa-mcp/tools.mjs';
import {localDoLivro,turnoDoLivro,falaDoLivro} from '../src/livros/tutor-contexto.mjs';
import openCode from '../opencode-tutor-host.cjs';
import conversas from '../src/agents/conversations.cjs';

test('concessão do livro lê só o que foi revelado e inclui o sumário mesmo ao recusar',async t=>{
 const runtime=await fs.mkdtemp(path.join(os.tmpdir(),'livros-tutor-')),id='a'.repeat(64),dir=path.join(runtime,'livros',id);
 t.after(()=>fs.rm(runtime,{recursive:true,force:true}));
 await fs.mkdir(dir,{recursive:true});
 const indice={paginas:8,secoes:[{titulo:'Capítulo',pagina:6,nivel:1}],
  paginasRespostas:[4],respostas:{'3:1':{pagina:4,passo:1,texto:'Gabarito'}},blocos:[{pagina:4,passo:1,texto:'Gabarito',respostaPara:'3:1'},{pagina:6,passo:1,texto:'Lido'},
   {pagina:6,passo:2,texto:'Coberto'},{pagina:7,passo:1,texto:'Futuro'}]};
 await fs.writeFile(path.join(dir,'indice.json'),JSON.stringify(indice));
 await fs.writeFile(path.join(dir,'leitura.json'),JSON.stringify({leuAte:{pagina:6,passo:1}}));
 const ler=leitura.criarLeituraTutor({runtime});
 const servidor=bridge.createActivityBridge({publish:fakePublicar,bookPage:ler});
 await servidor.start();
 t.after(()=>servidor.close());
 const descriptor=conversas.createNativeConversation({runtime,courseId:'livro:'+id,engine:'opencode'});
 const record=conversas.readNativeConversation(descriptor,{runtime});
 const host=openCode.createOpenCodeTutorHost({runtime,
  live:{activityBridge:servidor,languageHost:{tutorLanguage:fakeIdioma}},
  captureActivityScope:fakeEscopo,prepareOpenCodeSide:fakePreparar,createOwner:fakeDono});
 const servico=host.connectSide({id,bookId:id,descriptor,record});
 t.after(()=>servico.stop());
 const {environment}=servico.adapter.options.mcpConfig();
 const tools=mesaTools(environment);
 assert.deepEqual(tools.map(tool=>tool.name).sort(),['calcular','ler_livro','ver_figura']);
 const call=tools.find(tool=>tool.name==='ler_livro').call;
 const texto=async pagina=>(await call({pagina})).content[0].text;
 assert.equal(await texto(6),'Lido\nContents:\n6 · Capítulo');
 assert.equal(await texto(7),'Page 7 refused: you have read through page 6.\nContents:\n6 · Capítulo');
 assert.match(await texto(4),/after the first attempt/);
 assert.match(await texto(99),/choose a page/);
 const tentou=leitura.criarLeituraTutor({runtime,tentativas:fakeTentativa});
 assert.equal((await tentou(id,{pagina:4})).texto,'Gabarito');
 await assert.rejects(leitura.abrirIndiceTutor(runtime,'../livro'),/id inválido/);
 const geral=servidor.grant({conversationId:'matéria'});
 assert.equal((await livroBridgeTool(geral,'en').call({pagina:6})).isError,true);
});

test('o capítulo do ponto exibido e a pergunta original sobrevivem ao histórico',()=>{
 const secoes=[{titulo:'Cap. 2',pagina:8,nivel:1},{titulo:'Cap. 1',pagina:2,nivel:1},{titulo:'Arrays',pagina:6,nivel:2}];
 assert.deepEqual(localDoLivro(secoes,6),{capitulo:1,secao:'Arrays'});
 assert.deepEqual(localDoLivro(secoes,8),{capitulo:2,secao:''});
 const comGabarito=[...secoes,{titulo:'Answers to exercises',pagina:10,nivel:1},{titulo:'Solutions',pagina:11,nivel:2}];
 assert.deepEqual(localDoLivro(comGabarito,10),{capitulo:0,secao:'Answers to exercises'});
 assert.deepEqual(localDoLivro(comGabarito,11),{capitulo:0,secao:'Solutions'});
 const text='E a próxima linha?\nPor quê?';
 assert.deepEqual(falaDoLivro(turnoDoLivro(text,2,'Contexto que não aparece no histórico')),{capitulo:2,text});
 assert.deepEqual(falaDoLivro(text),{capitulo:0,text});
 const ponto={pagina:6,passo:1};
 assert.deepEqual(falaDoLivro(turnoDoLivro(text,2,'Recorte em anexo',ponto)),{capitulo:2,text,ponto});
});

test('ler_livro só entrega os trechos revelados do gabarito após juntar ou separar passos',async t=>{
 const runtime=await fs.mkdtemp(path.join(os.tmpdir(),'livros-apendice-')),id='b'.repeat(64),dir=path.join(runtime,'livros',id);
 t.after(()=>fs.rm(runtime,{recursive:true,force:true}));
 await fs.mkdir(dir,{recursive:true});
 const titulo={pagina:4,passo:1,tipo:'titulo',caixa:[10,30,80,10],texto:'Gabarito'};
 const resposta={pagina:4,passo:2,tipo:'texto',caixa:[10,60,160,30],texto:'Primeira linha. Ainda coberta.',respostaPara:'3:1',
  linhas:[{caixa:[10,60,100,10],texto:'Primeira linha.'},{caixa:[10,80,160,10],texto:'Ainda coberta.'}]};
 const outra={pagina:4,passo:3,tipo:'texto',caixa:[10,120,100,10],texto:'Outro exercício.',respostaPara:'3:2'};
 const indice={paginas:4,paginasRespostas:[4],secoes:[],respostas:{'3:1':resposta,'3:2':outra},blocos:[titulo,resposta,outra]};
 const guardar=(operacoes,passo)=>fs.writeFile(path.join(dir,'indice.json'),JSON.stringify({
  ...indice,operacoes,leituraBase:{revisao:'teste',leuAte:{pagina:4,passo}},
 }));
 const ler=leitura.criarLeituraTutor({runtime,tentativas:fakeTentativa});
 await t.test('juntar torna disponível a resposta que mudou de passo',async()=>{
  await guardar([{pagina:4,tipo:'juntar',alvos:[titulo,resposta,outra]}],1);
  assert.equal((await ler(id,{pagina:4})).texto,'Primeira linha. Ainda coberta.');
 });
 await t.test('separar protege a linha que ainda está atrás da cortina',async()=>{
  await guardar([{pagina:4,tipo:'separar',alvos:[resposta],linha:85}],2);
  assert.equal((await ler(id,{pagina:4})).texto,'Primeira linha.');
 });
});

async function fakePublicar(){throw Error('A leitura não deveria publicar atividade');}
function fakeTentativa(_id,exercicioId){return exercicioId==='3:1'?1:0;}
function fakeIdioma(){return 'en';}
function fakeEscopo(){return {courseId:'matéria',conversationId:'principal',generation:1};}
function fakePreparar(_record,bookId){
 assert.equal(bookId,'a'.repeat(64));
 return {cwd:os.tmpdir(),systemPrompt:'Tutor sintético'};
}
function fakeDono(){return {};}
