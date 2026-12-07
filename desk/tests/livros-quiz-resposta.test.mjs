/* Regressão da #534: o modelo real devolve a letra em `label` e o texto em
   `text`. O quiz da seção e o Teste de capítulo precisam mostrar o texto da
   alternativa e gravar o texto (não A–D) no Caderno. As fixtures são as duas
   respostas cruas gravadas do OpenCode 2.3.2 com o modelo Auto
   (deepseek-v4.1-flash) lendo o artigo How to Read a Paper, de Keshav. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {parseQuiz} from '../src/livros/secao-quiz.cjs';
import {normalizarRespostaDoQuiz} from '../src/livros/quiz-resposta.mts';
import provaHost from '../src/livros/prova-capitulo.cjs';
import review from '../review.cjs';

const fixture=name=>fs.readFile(new URL('./fixtures/'+name,import.meta.url),'utf8');

test('quiz da seção: a resposta real com letra em label e texto em text mostra as alternativas',async()=>{
 const card=parseQuiz(await fixture('livros-quiz-534-secao.json'));
 assert.equal(card.options.length,4);
 assert.deepEqual(card.options.map(option=>option.label),[ 
  'Ler todas as referências por completo antes de continuar.',
  'Passar rapidamente por elas, marcando mentalmente as que já leu.',
  'Ignorar totalmente as referências até a terceira passagem.',
  'Anotar cada referência para incluí-la em uma revisão sistemática.',
 ]);
 assert.deepEqual(card.correctValues,['Passar rapidamente por elas, marcando mentalmente as que já leu.']);
 assert.equal(card.options.some(option=>/^[A-D]$/.test(option.label)),false);
});

test('a segunda resposta real também é aceita e a certa vira o texto da letra',async()=>{
 const card=parseQuiz(await fixture('livros-quiz-534-pagina2.json'));
 assert.equal(card.options.length,4);
 assert.equal(card.options[1].label,'Tentar reimplementar virtualmente o artigo, recriando o trabalho com as mesmas premissas dos autores.');
 assert.deepEqual(card.correctValues,[card.options[1].label]);
});

test('parser aceita as variações reais de alternativa sem perder o texto',()=>{
 const variations=[
  {question:'Q?',options:['primeira','segunda'],correctAnswer:'segunda'},
  {question:'Q?',choices:[{label:'A',text:'primeira'},{label:'B',description:'segunda'}],answer:'B'},
  {question:'Q?',alternatives:{A:'primeira',B:'segunda'},correct:'B'},
  {prompt:'Q?',options:[{letter:'A',value:'primeira'},{letter:'B',value:'segunda'}],correctAnswer:{label:'B'}},
 ];
 for(const raw of variations){
  const card=normalizarRespostaDoQuiz(raw);
  assert.deepEqual(card.options.map(option=>option.label),['primeira','segunda']);
  assert.equal(card.correctAnswer,'segunda');
 }
 const fenced='Aqui está:\n```json\n{"question":"Q?","options":[{"label":"A","text":"primeira"},{"label":"B","text":"segunda"}],"correctAnswer":"B"}\n```\nFim.';
 assert.deepEqual(normalizarRespostaDoQuiz(fenced).options.map(option=>option.label),['primeira','segunda']);
});

test('alternativa sem texto não vira cartão A–D: a geração falha com motivo',()=>{
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[{label:'A'},{label:'B',text:'texto'}],correctAnswer:'A'}),
  /options\[0\].*texto da alternativa/);
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[{label:'A',text:'   '},{label:'B',text:'texto'}],correctAnswer:'B'}),
  /options\[0\].*texto da alternativa/);
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[{label:'A',text:'um'},{label:'B',text:'dois'}],correctAnswer:'C'}),
  /correctAnswer.*uma das opções/);
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[{label:'A',text:'um'}],correctAnswer:'A'}),
  /options.*array\(2\.\.10\)/);
});

test('o value explícito do contrato do cartão continua sendo a chave da resposta certa',()=>{
 const card=parseQuiz(JSON.stringify({question:'Q?',options:[{label:'texto longo',value:'a'},{label:'No fim'}],correctAnswer:'a'}));
 assert.deepEqual(card.options.map(option=>[option.label,option.value]),[['texto longo','a'],['No fim','No fim']]);
 assert.deepEqual(card.correctValues,['a']);
});

class FakeWorker extends EventEmitter{
 constructor(text){super();this.text=text;}
 async request(){this.emit('event',{type:'message_end',message:{role:'assistant',content:[{type:'text',text:this.text}]}});this.emit('event',{type:'agent_settled'});}
 stop(){}
}

test('Teste de capítulo com a resposta real mostra as alternativas e guarda o texto no Caderno',async t=>{
 const runtime=await fs.mkdtemp(path.join(os.tmpdir(),'livros-quiz-534-')),id='d'.repeat(64),dir=path.join(runtime,'livros',id);
 t.after(()=>fs.rm(runtime,{recursive:true,force:true}));
 await fs.mkdir(dir,{recursive:true});
 const indice={paginas:2,titulo:'How to Read a Paper',paginasRespostas:[],
  secoes:[{pagina:1,titulo:'How to Read a Paper',nivel:1},{pagina:2,titulo:'RELATED WORK',nivel:1}],
  blocos:[{pagina:1,texto:'Texto da primeira seção'},{pagina:2,texto:'Texto da segunda seção'}]};
 await fs.writeFile(path.join(dir,'indice.json'),JSON.stringify(indice));
 await fs.writeFile(path.join(dir,'livro.pdf'),'fixture');
 const handlers=new Map(),log=[],raw=await fixture('livros-quiz-534-secao.json');
 const host=provaHost.registrarProvaCapitulo({runtime,ipcMain:{handle:(name,fn)=>handlers.set(name,fn)},allowSender:()=>true,
  language:()=>'pt-BR',worker:()=>new FakeWorker(raw),
  reviewPayload:()=>review.readItems(runtime,'livro:'+id),log:(_scope,error)=>log.push(error)});
 t.after(()=>host.close());
 const prova=await handlers.get('livros-prova-abrir')({},id,1);
 assert.ok(prova.perguntas.length>=1);
 assert.deepEqual(prova.perguntas[0].options,[
  'Ler todas as referências por completo antes de continuar.',
  'Passar rapidamente por elas, marcando mentalmente as que já leu.',
  'Ignorar totalmente as referências até a terceira passagem.',
  'Anotar cada referência para incluí-la em uma revisão sistemática.',
 ]);
 const resultado=await handlers.get('livros-prova-concluir')({},id,1,0,1);
 assert.equal(resultado.correct,false);
 assert.equal(resultado.answer,'Passar rapidamente por elas, marcando mentalmente as que já leu.');
 const [item]=review.readItems(runtime,'livro:'+id);
 assert.equal(item.attempt,'Ler todas as referências por completo antes de continuar.');
 assert.equal(item.solution,'Passar rapidamente por elas, marcando mentalmente as que já leu.');
 assert.deepEqual(log,[]);
});
