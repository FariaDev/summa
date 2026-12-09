import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import quizHost from '../src/livros/secao-quiz.cjs';
import review from '../review.cjs';
import {reviewPrompt} from '../src/review-prompts.mjs';
import core from '../src/generated/livros.core.js';
import servicesHost from '../src/study-data/services.cjs';

const quiz={question:'Como começa uma busca binária?',options:[{label:'No meio'},{label:'No fim'}],correctAnswer:'No meio'};
class FakeQuizWorker extends EventEmitter{
 constructor(card=quiz){super();this.card=card;}
 async request(_type,{message}){
  assert.match(JSON.parse(message).text,/Texto/);
  assert.doesNotMatch(message,/Gabarito/);
  this.emit('event',{type:'message_end',message:{role:'assistant',content:[{type:'text',text:JSON.stringify(this.card)}]}});
  this.emit('event',{type:'agent_settled'});
 }
 stop(){}
}

class FakeFailedQuizWorker extends FakeQuizWorker{
 async request(){this.emit('event',{type:'desk_error',message:'fixture: engine offline'});}
}

test('portão limita a revelação ao último passo somente enquanto a pergunta está pendente',()=>{
 const fim={$:'Ponto',pagina:2,passo:3},alvo={$:'Ponto',pagina:3,passo:1};
 assert.deepEqual(core.revelarNaSecao(true,fim,alvo),fim);
 assert.deepEqual(core.revelarNaSecao(false,fim,alvo),alvo);
});

test('a pergunta pendente cobre gerando, pronta e falha',()=>{
 assert.equal(core.quizPendente(true,false,false),true,'gerando segura a fronteira');
 assert.equal(core.quizPendente(false,true,false),true,'pergunta pronta segura a fronteira');
 assert.equal(core.quizPendente(false,false,true),true,'falha segura a fronteira');
 assert.equal(core.quizPendente(false,false,false),false,'sem quiz, o leitor segue');
});

test('quiz em segundo plano: só erro e pulo guardam a resposta no Caderno do livro',async t=>{
 const runtime=await fs.mkdtemp(path.join(os.tmpdir(),'livros-quiz-')),id='b'.repeat(64),dir=path.join(runtime,'livros',id);
 t.after(()=>fs.rm(runtime,{recursive:true,force:true}));
 await fs.mkdir(dir,{recursive:true});
 const indice={paginas:6,titulo:'Busca binária',secoes:[1,3,5].map(pagina=>({pagina,titulo:'Seção '+pagina})),
  paginasRespostas:[2],blocos:[1,2,3,5].map(pagina=>({pagina,texto:pagina===2?'Gabarito':'Texto '+pagina}))};
 await fs.writeFile(path.join(dir,'indice.json'),JSON.stringify(indice));
 await fs.writeFile(path.join(dir,'livro.pdf'),'fixture');
 const handlers=new Map(),registrar={handle:(name,fn)=>handlers.set(name,fn)};
 const call=(op,pagina,choice)=>handlers.get('livros-quiz-'+op)({},id,pagina,choice);
 let generations=0;
 function fakeWorker({systemPrompt}){
  assert.match(systemPrompt,/in English/);generations++;return new FakeQuizWorker();
 }
 const read=()=>review.readItems(runtime,'livro:'+id);
 const host=quizHost.registrarQuizSecao({registrar,runtime,allowSender:()=>true,language:()=>'en',worker:fakeWorker,reviewPayload:read,
  log:(_scope,error)=>assert.fail(error)});
 t.after(()=>host.close());
 assert.equal(await call('abrir',2),null);
 const [card,again]=await Promise.all([call('abrir',1),call('abrir',1)]);
 assert.deepEqual(card,{question:quiz.question,options:['No meio','No fim']});
 assert.deepEqual(card,again);
 assert.equal(generations,1);
 assert.equal((await call('concluir',1,2)).answer,'No meio');
 assert.equal(await call('abrir',1),null);
 assert.equal(read()[0].ref.page,2);
 assert.equal(read()[0].ref.name,'Busca binária');
 assert.equal(read()[0].attempt,'No fim');
 assert.equal(read()[0].solution,'No meio');
 await call('abrir',3);
 assert.equal((await call('concluir',3,null)).answer,'');
 assert.equal(read()[0].attempt,'');
 assert.equal(read()[0].solution,'No meio');
 await call('abrir',5);
 assert.equal((await call('concluir',5,1)).correct,true);
 assert.deepEqual(read().map(item=>item.ref.page),[4,2]);
 const services=servicesHost.createStudyServices({runtime:()=>runtime,courses:()=>[],scope:()=>({courseId:'calc'}),
  allowed:()=>new Set(),persist:()=>{},log:()=>{}});
 const board=services.reviewToday();
 assert.equal(board.summary.due,2);
 assert.equal(board.all[0].ref.name,'Busca binária');
 assert.equal(board.all[0].ref.path,'livro:'+id);
 const wrong=board.all.find(item=>item.ref.page===2),skipped=board.all.find(item=>item.ref.page===4);
 const translate=(key,args)=>key==='review.prompt.attempt'? `What I tried: ${args.attempt}`:key;
 assert.equal(wrong.solution,'No meio');
 assert.match(reviewPrompt(wrong,'redo',translate),/What I tried: No fim/);
 assert.doesNotMatch(reviewPrompt(wrong,'redo',translate),/No meio/);
 assert.doesNotMatch(reviewPrompt(skipped,'redo',translate),/What I tried:/);
 services.reviewGrade({id:board.items[0].id,result:'bom'});
 assert.equal(services.reviewToday().summary.due,1);
});

async function singleSection(t,worker,indiceFixo){
 const runtime=await fs.mkdtemp(path.join(os.tmpdir(),'livros-quiz-')),id='a'.repeat(64),dir=path.join(runtime,'livros',id);
 t.after(()=>fs.rm(runtime,{recursive:true,force:true}));
 await fs.mkdir(dir,{recursive:true});
 await fs.writeFile(path.join(dir,'indice.json'),JSON.stringify(indiceFixo||{paginas:1,titulo:'Livro',secoes:[],
  paginasRespostas:[],blocos:[{pagina:1,texto:'Texto'}]}));
 const handlers=new Map(),log=[];
 const host=quizHost.registrarQuizSecao({runtime,registrar:{handle:(name,fn)=>handlers.set(name,fn)},
  allowSender:()=>true,language:()=>'pt-BR',worker,
  reviewPayload:()=>[],log:(_scope,error)=>log.push(error)});
 t.after(()=>host.close());
 return {open:()=>handlers.get('livros-quiz-abrir')({},id,1),
  finish:choice=>handlers.get('livros-quiz-concluir')({},id,1,choice),
  dismiss:()=>handlers.get('livros-quiz-dispensar')({},id,1),
  read:()=>review.readItems(runtime,'livro:'+id),log,runtime,courseId:'livro:'+id};
}

test('editar uma revisão de livro atualiza a resposta certa sem trocar a tentativa',async t=>{
 const {open,finish,read,runtime,courseId}=await singleSection(t,()=>new FakeQuizWorker());
 await open();
 await finish(2);
 const [key]=read();
 review.reviewSave(runtime,{courseId,mode:'edit',key,item:{...key,question:'Onde termina a busca?',solution:'Em qualquer posição'}});
 const [edited]=read();
 assert.equal(edited.question,'Onde termina a busca?');
 assert.equal(edited.solution,'Em qualquer posição');
 assert.equal(edited.attempt,'No fim');
});

test('editar a resposta certa com espaços não altera o item',async t=>{
 const {open,finish,read,runtime,courseId}=await singleSection(t,()=>new FakeQuizWorker());
 await open();
 await finish(2);
 const [key]=read();
 assert.throws(()=>review.reviewSave(runtime,{courseId,mode:'edit',key,
  item:{...key,question:'Outra pergunta',solution:' \t\n '}}),/review.error.solutionRequired/);
 assert.deepEqual(read(),[key]);
});

test('Caderno cheio não bloqueia a saída após pular ou errar',async t=>{
 for(const choice of [null,2]){
  await t.test(choice===null?'pular':'errar',async t=>{
   const {open,finish,runtime}=await singleSection(t,()=>new FakeQuizWorker());
   const file=path.join(runtime,review.FILENAME);
   const existing=JSON.stringify({padding:'x'.repeat(1024*1024-14)});
   assert.equal(Buffer.byteLength(existing),1024*1024);
   await fs.writeFile(file,existing);
   assert.equal((await open())?.question,quiz.question,'a pergunta abriu de verdade, não uma falha qualquer (#660)');
   const result=await finish(choice);
   assert.equal(result.notebookFull,true);
   assert.equal(result.answer,choice===null?'':'No meio');
   assert.equal(await open(),null);
   assert.equal(await fs.readFile(file,'utf8'),existing);
  });
 }
});

test('erro de geração entrega o motivo do motor, sem pergunta nem Caderno',async t=>{
 let attempts=0;
 const {open,read,log}=await singleSection(t,()=>++attempts===1?new FakeFailedQuizWorker():new FakeQuizWorker());
 assert.deepEqual(await open(),{falha:{tipo:'motor',detalhe:'fixture: engine offline'}});
 assert.deepEqual(log,['fixture: engine offline']);
 assert.deepEqual(read(),[]);
 assert.equal((await open())?.question,quiz.question);
 assert.equal(attempts,2);
});

test('seção sem texto diz que é curta, sem chamar o motor',async t=>{
 let attempts=0;
 const {open,read,log}=await singleSection(t,()=>{attempts++;return new FakeQuizWorker();},
  {paginas:1,titulo:'Livro',secoes:[{pagina:1,titulo:'Vazia'}],paginasRespostas:[],blocos:[]});
 assert.deepEqual(await open(),{falha:{tipo:'curto'}});
 assert.equal(attempts,0,'seção curta não chega ao motor');
 assert.deepEqual(log,[]);
 assert.deepEqual(read(),[]);
});

test('quiz rejeita questão ou opção que não caberia no Caderno e tenta de novo',async t=>{
 const question='Q'.repeat(400),label='A'.repeat(400);
 const cards=[
  {...quiz,question:question+'?'},
  {...quiz,options:[quiz.options[0],{label:label+'!'}]},
  {...quiz,question,options:[{label,value:'a'},quiz.options[1]],correctAnswer:'a'},
 ];
 const {open,read}=await singleSection(t,()=>new FakeQuizWorker(cards.shift()));
 assert.deepEqual(await open(),{falha:{tipo:'grande'}});
 assert.deepEqual(await open(),{falha:{tipo:'grande'}});
 assert.deepEqual(await open(),{question,options:[label,quiz.options[1].label]});
 assert.deepEqual(read(),[]);
});

test('quiz com mais de uma resposta certa ganha o motivo multiSelect',async t=>{
 const {open}=await singleSection(t,()=>new FakeQuizWorker({...quiz,multiSelect:true,correctAnswer:['No meio']}));
 assert.deepEqual(await open(),{falha:{tipo:'multiSelect'}});
});

test('o motivo do motor não leva caminho pessoal nem segredo para a tela',async t=>{
 class Leak extends FakeQuizWorker{
  async request(){throw Error("EACCES: permission denied, mkdtemp '/Users/x/.livros-quiz-abc' api_key=abc123");}
 }
 const {open}=await singleSection(t,()=>new Leak());
 const {falha}=await open();
 assert.equal(falha.tipo,'motor');
 assert.match(falha.detalhe,/EACCES/);
 assert.doesNotMatch(falha.detalhe,/\/Users|abc123/);
 assert.match(falha.detalhe,/\[caminho\]/);
 assert.match(falha.detalhe,/api_key=\*\*\*/);
 assert.equal(quizHost.motivoCurto("EACCES: mkdtemp '/Users/x/q'"),'EACCES: mkdtemp [caminho]');
 assert.equal(quizHost.motivoCurto("EACCES: mkdtemp '~alice/x'"),'EACCES: mkdtemp [caminho]','caminho de casa sem usuário');
 assert.equal(quizHost.motivoCurto('EACCES: \\\\NAS\\share\\x'),'EACCES: [caminho]','caminho UNC');
 assert.equal(quizHost.motivoCurto('Bearer abc.def'),'Bearer ***','token Bearer');
});

test('arquivo de quizzes corrompido vira .bak, avisa e o quiz volta ao reabrir',async t=>{
 const {open,runtime}=await singleSection(t,()=>new FakeQuizWorker());
 const file=path.join(runtime,'livros','a'.repeat(64),'quiz-secoes.json');
 await fs.writeFile(file,'{');
 const card=await open();
 assert.equal(card.question,quiz.question,'a geração recomeça do zero');
 assert.equal(card.recuperado,true,'a tela recebe o aviso de recuperação');
 assert.equal(await fs.readFile(file+'.bak','utf8'),'{','o arquivo antigo fica guardado');
 /* Reabrir o host, como fechar e abrir o livro: o estado vazio deixa o quiz
    funcionar de novo. */
 const handlers=new Map(),log=[];
 const host=quizHost.registrarQuizSecao({runtime,registrar:{handle:(n,f)=>handlers.set(n,f)},allowSender:()=>true,
  language:()=>'pt-BR',worker:()=>new FakeQuizWorker(),reviewPayload:()=>[],log:(_s,e)=>log.push(e)});
 t.after(()=>host.close());
 const reopened=await handlers.get('livros-quiz-abrir')({},'a'.repeat(64),1);
 assert.equal(reopened?.question,quiz.question);
 assert.equal(reopened?.recuperado,undefined,'o segundo host não encontra corrupção');
 assert.deepEqual(log,[]);
});

/* #660: seção dispensada sai do mapa do host; trecho corrigido no índice faz
   a reabertura gerar de novo em vez de servir o cartão do trecho velho. */
test('dispensar limpa o cartão e trecho corrigido gera de novo (#660)',async t=>{
 let attempts=0;
 const {open,dismiss,runtime}=await singleSection(t,()=>{attempts++;return new FakeQuizWorker();});
 await open();
 assert.equal(attempts,1);
 await open();
 assert.equal(attempts,1,'reabrir sem mudança reaproveita a geração');
 await dismiss();
 await open();
 assert.equal(attempts,2,'dispensada, a reabertura gera de novo');
 const file=path.join(runtime,'livros','a'.repeat(64),'indice.json');
 const indice=JSON.parse(await fs.readFile(file,'utf8'));
 indice.blocos[0].texto='Texto corrigido da seção';
 await fs.writeFile(file,JSON.stringify(indice));
 await open();
 assert.equal(attempts,3,'trecho corrigido não serve o cartão velho');
});

/* #662: tetos de pergunta/opção em code points, como no núcleo — emoji não
   conta duas vezes, e o teto da opção é o próprio (MAX_OPTION_CHARS). */
test('parseQuiz mede code points nos tetos de pergunta e opção (#662)',()=>{
 const base={question:'Q',options:[{label:'x'},{label:'y'}],correctAnswer:'x'};
 const pergunta400='a'.repeat(399)+'😀';
 assert.equal(quizHost.parseQuiz(JSON.stringify({...base,question:pergunta400})).question,pergunta400);
 assert.throws(()=>quizHost.parseQuiz(JSON.stringify({...base,question:pergunta400+'a'})),
  /question has 401 characters; expected at most 400/);
 const opcao400='b'.repeat(399)+'😀';
 const card=quizHost.parseQuiz(JSON.stringify({...base,options:[{label:opcao400},{label:'y'}],correctAnswer:'y'}));
 assert.equal(card.options[0].label,opcao400);
 assert.throws(()=>quizHost.parseQuiz(JSON.stringify({...base,options:[{label:opcao400+'b'},{label:'y'}],correctAnswer:'y'})),
  /option has 401 characters; expected at most 400/);
});
