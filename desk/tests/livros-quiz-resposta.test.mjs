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
import quizHost from '../src/livros/secao-quiz.cjs';
import {normalizarRespostaDoQuiz,QuizDoModeloError} from '../src/livros/quiz-resposta.mts';
import provaHost from '../src/livros/prova-capitulo.cjs';
import {textoDaFalha} from '../src/livros/falha-geracao.mjs';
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
  {prompt:'Q?',options:[{letter:'A',text:'primeira'},{letter:'B',text:'segunda'}],correctAnswer:{label:'B'}},
 ];
 for(const raw of variations){
  const card=normalizarRespostaDoQuiz(raw);
  assert.deepEqual(card.options.map(option=>option.label),['primeira','segunda']);
  assert.equal(card.correctAnswer,'segunda');
 }
 const fenced='Aqui está:\n```json\n{"question":"Q?","options":[{"label":"A","text":"primeira"},{"label":"B","text":"segunda"}],"correctAnswer":"B"}\n```\nFim.';
 assert.deepEqual(normalizarRespostaDoQuiz(fenced).options.map(option=>option.label),['primeira','segunda']);
});

test('alternativa de uma letra é legítima; text presente e vazio é recusado',()=>{
 const letras=normalizarRespostaDoQuiz({question:'Q?',options:[{label:'A'},{label:'B',text:'texto'}],correctAnswer:'A'});
 assert.deepEqual(letras.options.map(option=>option.label),['A','texto']);
 assert.equal(letras.correctAnswer,'A');
 const strings=normalizarRespostaDoQuiz({question:'Q?',options:['A','B'],correctAnswer:'B'});
 assert.deepEqual(strings.options.map(option=>option.label),['A','B']);
 assert.equal(strings.correctAnswer,'B');
 const iguais=normalizarRespostaDoQuiz({question:'Q?',options:[{label:'A',text:'A'},{label:'B',text:'B'}],correctAnswer:'A'});
 assert.deepEqual(iguais.options.map(option=>option.label),['A','B']);
 /* `A`/`a` sem value: símbolo curto, a caixa é o significado (revisão da #668). */
 const curtos=normalizarRespostaDoQuiz({question:'Q?',options:['A','a'],correctAnswer:'A'});
 assert.equal(curtos.correctAnswer,'A');
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[{label:'A',text:''},{label:'B',text:'texto'}],correctAnswer:'A'}),
  /options\[0\]\.text.*não vazio/);
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[{label:'A',text:'   '},{label:'B',text:'texto'}],correctAnswer:'B'}),
  /options\[0\]\.text.*não vazio/);
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[{label:'A',text:'um'},{label:'B',text:'dois'}],correctAnswer:'C'}),
  /alternativas não vazias/);
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[{label:'A',text:'um'}],correctAnswer:'A'}),
  /options.*array\(2\.\.10\)/);
});

test('value é chave, description metadado não é texto visível',()=>{
 const card=normalizarRespostaDoQuiz({question:'Q?',options:[
  {label:'A',value:'chave-a',text:'primeira'},{label:'B',value:'chave-b',text:'segunda'}],correctAnswer:'chave-a'});
 assert.deepEqual(card.options,[{label:'primeira',value:'chave-a'},{label:'segunda',value:'chave-b'}]);
 assert.equal(card.correctAnswer,'chave-a');
 const descricao=normalizarRespostaDoQuiz({question:'Q?',options:[
  {label:'A',description:'Option B'},{label:'B',text:'texto'}],correctAnswer:'A'});
 assert.equal(descricao.options[0].label,'A');
 const valor=normalizarRespostaDoQuiz({question:'Q?',options:[
  {label:'A',value:'segredo'},{label:'B',text:'texto'}],correctAnswer:'A'});
 assert.equal(valor.options[0].label,'A');
 assert.equal(valor.correctAnswer,'segredo');
});

test('dois JSONs de pergunta na mesma resposta são recusados (exemplo ecoado + resposta)',()=>{
 const exemplo='{"question":"Exemplo?","options":[{"label":"A","text":"exemplo"}],"correctAnswer":"A"}';
 const resposta='{"question":"Q?","options":[{"label":"A","text":"um"},{"label":"B","text":"dois"}],"correctAnswer":"B"}';
 assert.throws(()=>normalizarRespostaDoQuiz('```json\n'+exemplo+'\n```\n```json\n'+resposta+'\n```'),
  /um único JSON de pergunta/);
});

test('o prefixo do texto não sequestra a resposta quando a alternativa tem marcador',()=>{
 const raw={question:'Q?',options:[
  {label:'A',text:'B. A segunda lei'},{label:'B',text:'A primeira lei'},{label:'C',text:'A terceira lei'}],
  correctAnswer:'B'};
 const card=normalizarRespostaDoQuiz(raw);
 assert.equal(card.correctAnswer,'A primeira lei');
 assert.deepEqual(card.options.map(option=>option.label),['B. A segunda lei','A primeira lei','A terceira lei']);
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[
  {label:'A',text:'B. A segunda lei'},{label:'C',text:'A terceira lei'}],correctAnswer:'B'}),
  /alternativas não vazias/);
 const textoB=normalizarRespostaDoQuiz({question:'Q?',options:[
  {label:'A',text:'B'},{label:'B',text:'C'}],correctAnswer:'B'});
 assert.equal(textoB.correctAnswer,'C');
});

/* #660: value igual à letra de outra opção não vence o marcador — a resposta
   em forma de letra nomeia a alternativa pela letra. */
test('letra da resposta vence value de outra opção (#660)',()=>{
 const card=normalizarRespostaDoQuiz({question:'Quantos?',options:[
  {label:'A',text:'quatro',value:'B'},{label:'B',text:'três',value:'A'}],correctAnswer:'B'});
 assert.equal(card.correctAnswer,'A','a letra B é a alternativa B (value A, texto três)');
 assert.deepEqual(card.options.map(option=>option.label),['quatro','três']);
});

/* #662: o prefixo de letra sai do rótulo quando o marcador veio dele — a tela
   prefixa o índice e mostraria "1. A. três". Marcador explícito mantém o texto. */
test('prefixo de letra derivado sai do texto da alternativa (#662)',()=>{
 const strings=normalizarRespostaDoQuiz({question:'Quantos?',options:['A. três','B. quatro'],correctAnswer:'A'});
 assert.deepEqual(strings.options.map(option=>option.label),['três','quatro']);
 assert.equal(strings.correctAnswer,'três');
 const objetos=normalizarRespostaDoQuiz({question:'Quantos?',options:[{text:'A. três'},{text:'B. quatro'}],correctAnswer:'B'});
 assert.deepEqual(objetos.options.map(option=>option.label),['três','quatro']);
 assert.equal(objetos.correctAnswer,'quatro');
 const decimal=normalizarRespostaDoQuiz({question:'Qual massa?',options:['1.5 kg','2 kg'],correctAnswer:'1.5 kg'});
 assert.equal(decimal.options[0].label,'1.5 kg','número decimal não é prefixo de letra');
});

test('chave do mapa e letter explícito vencem o texto que é outra letra (#572)',()=>{
 const mapa=normalizarRespostaDoQuiz({question:'Pergunta?',alternatives:{A:'!',B:'A'},correct:'B'});
 assert.deepEqual(mapa.options.map(option=>option.label),['!','A']);
 assert.equal(mapa.correctAnswer,'A');
 const porLetra=normalizarRespostaDoQuiz({question:'Pergunta?',options:[{letter:'A',label:'!'},{letter:'B',label:'A'}],correctAnswer:'B'});
 assert.deepEqual(porLetra.options.map(option=>option.label),['!','A']);
 assert.equal(porLetra.correctAnswer,'A');
});

test('correctAnswer numérico não é adivinhado como índice',()=>{
 for(const answer of [0,1,2]){
  assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[
   {label:'A',text:'um'},{label:'B',text:'dois'}],correctAnswer:answer}),
   /alternativas não vazias/);
 }
 const card=normalizarRespostaDoQuiz({question:'Q?',options:['0','1','2'],correctAnswer:2});
 assert.equal(card.correctAnswer,'2');
});

test('duas alternativas com o mesmo texto visível são recusadas',()=>{
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[
  {label:'A',text:'mesmo'},{label:'B',text:'mesmo'}],correctAnswer:'A'}),
  /alternativas não vazias/);
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[
  {label:'A',text:'Mesmo'},{label:'B',text:'mesmo'}],correctAnswer:'mesmo'}),
  /alternativas não vazias/);
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[
  {label:'A',text:'um',value:'x'},{label:'B',text:'dois',value:'x'}],correctAnswer:'x'}),
  /uma única alternativa/);
});

test('alternativas gêmeas sob dobra Unicode ou com o mesmo texto visível são recusadas (#658/#661)',()=>{
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[
  {label:'A',text:'É energia'},{label:'B',text:'é energia'}],correctAnswer:'É energia'}),
  /alternativas não vazias/);
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[
  {label:'A',text:'Água'},{label:'B',text:'água'},{label:'C',text:'fogo'}],correctAnswer:'água'}),
  /alternativas não vazias/);
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[
  {label:'A',text:'quatro',value:'x1'},{label:'B',text:'quatro',value:'x2'}],correctAnswer:'x1'}),
  /alternativas não vazias/);
 assert.throws(()=>parseQuiz(JSON.stringify({question:'Q?',options:[
  {label:'A',text:'quatro',value:'x1'},{label:'B',text:'quatro',value:'x2'}],correctAnswer:'x2'})),
  (error)=>error instanceof QuizDoModeloError && error.code==='formato');
});

test('símbolo curto que difere só na caixa é alternativa legítima, com values distintos (revisão #658/#661)',()=>{
 const simbolos=(texta,textb)=>normalizarRespostaDoQuiz({question:'Q?',options:[
  {label:'A',text:texta,value:'x1'},{label:'B',text:textb,value:'x2'}],correctAnswer:'x2'});
 assert.equal(simbolos('ΔH','δh').correctAnswer,'x2');
 assert.equal(simbolos('mL','ML').correctAnswer,'x2');
 assert.equal(simbolos('S','s').correctAnswer,'x2');
 assert.equal(simbolos('x','X').correctAnswer,'x2');
 assert.deepEqual(parseQuiz(JSON.stringify({question:'Q?',options:[
  {label:'A',text:'ΔH',value:'x1'},{label:'B',text:'δh',value:'x2'}],correctAnswer:'x1'})).correctValues,['x1']);
});

test('símbolo curto sem value explícito também é aceito nos Livros, e `X` não casa com `x` (revisão #668)',()=>{
 assert.equal(normalizarRespostaDoQuiz({question:'Q?',options:['S','s'],correctAnswer:'s'}).correctAnswer,'s');
 assert.deepEqual(parseQuiz(JSON.stringify({question:'Q?',options:['x','X'],correctAnswer:'X'})).correctValues,['X']);
 assert.equal(normalizarRespostaDoQuiz({question:'Q?',options:[
  {label:'A',text:'ΔH'},{label:'B',text:'δh'}],correctAnswer:'ΔH'}).correctAnswer,'ΔH');
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:['x','w'],correctAnswer:'X'}),
  /alternativas não vazias/);
});

test('correctAnswer que só casa sob dobra resolve para o valor da opção (#658)',()=>{
 const card=normalizarRespostaDoQuiz({question:'Q?',options:[
  {label:'A',text:'Água',value:'v1'},{label:'B',text:'Fogo',value:'v2'}],correctAnswer:'ÁGUA'});
 assert.equal(card.correctAnswer,'v1');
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

async function secaoCom(t, raw){
 const runtime=await fs.mkdtemp(path.join(os.tmpdir(),'livros-quiz-formato-')),id='e'.repeat(64),dir=path.join(runtime,'livros',id);
 t.after(()=>fs.rm(runtime,{recursive:true,force:true}));
 await fs.mkdir(dir,{recursive:true});
 await fs.writeFile(path.join(dir,'indice.json'),JSON.stringify({paginas:1,titulo:'Livro',secoes:[{pagina:1,titulo:'Seção',nivel:1}],
  paginasRespostas:[],blocos:[{pagina:1,texto:'Texto'}]}));
 await fs.writeFile(path.join(dir,'livro.pdf'),'fixture');
 const handlers=new Map(),log=[];
 const host=quizHost.registrarQuizSecao({runtime,registrar:{handle:(name,fn)=>handlers.set(name,fn)},allowSender:()=>true,
  language:()=>'pt-BR',worker:()=>new FakeWorker(raw),reviewPayload:()=>[],log:(_scope,error)=>log.push(error)});
 t.after(()=>host.close());
 return {abrir:()=>handlers.get('livros-quiz-abrir')({},id,1),log};
}

test('formato inválido vira falha tipo formato, com frase curta e detalhe só no log',async t=>{
 const raw=JSON.stringify({question:'Q?',options:[{label:'A',text:''},{label:'B',text:'texto'}],correctAnswer:'A'});
 const {abrir,log}=await secaoCom(t,raw);
 assert.deepEqual(await abrir(),{falha:{tipo:'formato'}});
 assert.match(log[0],/options\[0\]\.text.*não vazio/);
 assert.equal(textoDaFalha({tipo:'formato'},{curto:'livros.quiz.curto',falhou:'livros.quiz.falhou'}),
  'O modelo devolveu uma pergunta incompleta.');
});

test('a frase do formato existe nos dois catálogos',async()=>{
 for(const file of ['pt-BR','en']){
  const catalog=JSON.parse(await fs.readFile(new URL('../src/locales/'+file+'.json',import.meta.url),'utf8'));
  assert.match(catalog['livros.geracao.formato'],/pergunta incompleta|incomplete question/);
 }
});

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
 const host=provaHost.registrarProvaCapitulo({runtime,registrar:{handle:(name,fn)=>handlers.set(name,fn)},allowSender:()=>true,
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

test('prova com todas as perguntas em formato inválido devolve falha tipo formato',async t=>{
 const runtime=await fs.mkdtemp(path.join(os.tmpdir(),'livros-prova-formato-')),id='f'.repeat(64),dir=path.join(runtime,'livros',id);
 t.after(()=>fs.rm(runtime,{recursive:true,force:true}));
 await fs.mkdir(dir,{recursive:true});
 await fs.writeFile(path.join(dir,'indice.json'),JSON.stringify({paginas:1,titulo:'Livro',paginasRespostas:[],
  secoes:[{pagina:1,titulo:'Capítulo',nivel:1}],blocos:[{pagina:1,texto:'Texto'}]}));
 await fs.writeFile(path.join(dir,'livro.pdf'),'fixture');
 const raw=JSON.stringify({question:'Q?',options:[{label:'A',text:''},{label:'B',text:'texto'}],correctAnswer:'A'});
 const handlers=new Map(),log=[];
 const host=provaHost.registrarProvaCapitulo({runtime,registrar:{handle:(name,fn)=>handlers.set(name,fn)},allowSender:()=>true,
  language:()=>'pt-BR',worker:()=>new FakeWorker(raw),reviewPayload:()=>[],log:(_scope,error)=>log.push(error)});
 t.after(()=>host.close());
 assert.deepEqual(await handlers.get('livros-prova-abrir')({},id,1),{falha:{tipo:'formato'}});
 assert.ok(log.every(entry=>/options\[0\]\.text.*não vazio/.test(entry)));
});

test('o núcleo do cartão recusa alternativa vazia, repetida ou resposta fora',async()=>{
 const lista=valores=>valores.reduceRight((tail,head)=>({$:'Con',head,tail}),{$:'Nil'});
 const {default:quizcardCore}=await import('../src/generated/quizcard.core.js');
 assert.equal(quizcardCore.cartaoValido(lista(['a','b']),'b'),true);
 assert.equal(quizcardCore.cartaoValido(lista(['','b']),'b'),false);
 assert.equal(quizcardCore.cartaoValido(lista(['a','a']),'a'),false);
 assert.equal(quizcardCore.cartaoValido(lista(['A','a']),'A'),false);
 assert.equal(quizcardCore.cartaoValido(lista(['a','b']),'c'),false);
 assert.equal(quizcardCore.cartaoValidoComRotulos(lista(['um','dois']),lista(['v1','v2']),'v2'),true);
 assert.equal(quizcardCore.cartaoValidoComRotulos(lista(['a','a']),lista(['v1','v2']),'v2'),false);
 assert.equal(quizcardCore.cartaoValidoComRotulos(lista(['A','a']),lista(['v1','v2']),'v2'),true);
 assert.equal(quizcardCore.cartaoValidoComRotulos(lista(['um','dois']),lista(['A','a']),'a'),true);
 assert.equal(quizcardCore.cartaoValidoComRotulos(lista(['um','dois']),lista(['v1','v1']),'v1'),false);
 assert.equal(quizcardCore.cartaoValidoComRotulos(lista(['um']),lista(['v1','v2']),'v1'),false);
 assert.equal(quizcardCore.cartaoValidoComRotulos(lista(['um','dois']),lista(['v1','v2']),'v3'),false);
});

/* Cobertura comportamental dos ramos que a suíte acima não exercitava:
   embrulho em quiz/card, mapa com valores-objeto, itens não-objeto, limites
   de options/question, multiSelect e as mensagens com recebido/esperado. */
test('objeto embrulhado em quiz/card é desembrulhado; lista ou texto embrulhado não',()=>{
 const dentro={question:'Q?',options:[{label:'A',text:'um'},{label:'B',text:'dois'}],correctAnswer:'B'};
 assert.equal(normalizarRespostaDoQuiz({quiz:dentro}).correctAnswer,'dois');
 assert.equal(normalizarRespostaDoQuiz({card:dentro}).correctAnswer,'dois');
 assert.throws(()=>normalizarRespostaDoQuiz({quiz:[dentro]}),
  /question inválido: recebido undefined; esperado string\(1\.\.4000\)/);
 assert.throws(()=>normalizarRespostaDoQuiz({quiz:'texto'}),
  /question inválido: recebido undefined; esperado string\(1\.\.4000\)/);
});

test('mapa de alternativas com valores-objeto lê o texto; valor nulo é recusado no núcleo',()=>{
 const card=normalizarRespostaDoQuiz({question:'Q?',alternatives:{A:{text:'um'},B:{text:'dois'}},correct:'B'});
 assert.deepEqual(card.options.map(option=>option.label),['um','dois']);
 assert.equal(card.correctAnswer,'dois');
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',alternatives:{A:null,B:'dois'},correct:'B'}),
  /alternativas não vazias/);
});

test('alternativa que não é texto nem objeto é recusada citando o índice e o esperado',()=>{
 for(const item of [42,null,true,['lista']]){
  assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[item,'segunda'],correctAnswer:'segunda'}),
   (error)=>error instanceof QuizDoModeloError
    && error.message.includes('options[0] inválido')
    && error.message.includes('esperado texto ou objeto {label, text} da alternativa'),
   `item ${JSON.stringify(item)}`);
 }
});

test('letter numérico isolado vale como marcador; resposta "2" sem parêntese não resolve',()=>{
 const card=normalizarRespostaDoQuiz({question:'Q?',options:[
  {letter:'1',text:'um'},{letter:'2',text:'dois'}],correctAnswer:'2)'});
 assert.equal(card.correctAnswer,'dois');
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[
  {letter:'1',text:'um'},{letter:'2',text:'dois'}],correctAnswer:'2'}),
  /alternativas não vazias/);
});

test('prefixo numérico sai do texto e a resposta com parêntese resolve pela letra',()=>{
 const card=normalizarRespostaDoQuiz({question:'Q?',options:['1) três','2) quatro'],correctAnswer:'2)'});
 assert.deepEqual(card.options.map(option=>option.label),['três','quatro']);
 assert.equal(card.correctAnswer,'quatro');
});

test('resposta em forma de marcador (Option B, opção b, B), alternativa B) resolve pela letra',()=>{
 const opcoes=[{label:'A',text:'um'},{label:'B',text:'dois'}];
 for(const answer of ['B','Option B','opção b','B)','b.','alternativa B']){
  assert.equal(normalizarRespostaDoQuiz({question:'Q?',options:opcoes,correctAnswer:answer}).correctAnswer,'dois',answer);
 }
});

test('correctAnswer nula cai para outra chave; objeto vazio ou lista é recusado citando o recebido',()=>{
 const base={question:'Q?',options:[{label:'A',text:'um'},{label:'B',text:'dois'}]};
 assert.equal(normalizarRespostaDoQuiz({...base,correctAnswer:null,answer:'B'}).correctAnswer,'dois');
 assert.equal(normalizarRespostaDoQuiz({...base,correctAnswer:{text:'dois'}}).correctAnswer,'dois');
 assert.throws(()=>normalizarRespostaDoQuiz({...base,correctAnswer:{}}),
  /correctAnswer inválido: recebido \{\}; esperado o texto, o valor ou o marcador de uma das opções/);
 assert.throws(()=>normalizarRespostaDoQuiz({...base,correctAnswer:['B']}),
  /correctAnswer inválido: recebido array\(1\); esperado o texto, o valor ou o marcador/);
 assert.throws(()=>normalizarRespostaDoQuiz({...base}),
  /correctAnswer inválido: recebido undefined; esperado o texto, o valor ou o marcador/);
});

test('duas opções com o mesmo marcador tornam a resposta ambígua (mensagem com rótulo)',()=>{
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:[
  {label:'A',text:'um'},{label:'A',text:'dois'}],correctAnswer:'A'}),
  (error)=>error instanceof QuizDoModeloError
   && error.message.includes('correctAnswer inválido')
   && error.message.includes('uma única alternativa com esse texto, valor ou marcador'));
});

test('multiSelect recusa com código próprio; limites de question e options citam recebido e esperado',()=>{
 const base={question:'Q?',options:['um','dois'],correctAnswer:'um'};
 assert.throws(()=>normalizarRespostaDoQuiz({...base,multiSelect:true}),
  (error)=>error instanceof QuizDoModeloError && error.code==='multiSelect' && /single answer required/.test(error.message));
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:Array.from({length:11},(_,i)=>`opção ${i}`),correctAnswer:'opção 0'}),
  /options inválido: recebido array\(11\); esperado array\(2\.\.10\) de alternativas/);
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',options:'não-lista',correctAnswer:'um'}),
  /options inválido: recebido "não-lista"; esperado array\(2\.\.10\) de alternativas/);
 assert.throws(()=>normalizarRespostaDoQuiz({options:['um','dois'],correctAnswer:'um'}),
  /question inválido: recebido undefined; esperado string\(1\.\.4000\)/);
});

test('entrada que não é objeto de pergunta é recusada citando o formato esperado',()=>{
 for(const bruto of [null,42,['lista'],undefined]){
  assert.throws(()=>normalizarRespostaDoQuiz(bruto),
   (error)=>error instanceof QuizDoModeloError
    && error.message.includes('quiz inválido')
    && error.message.includes('esperado objeto {question, options, correctAnswer}'),
   `entrada ${JSON.stringify(bruto)}`);
 }
});

test('texto sem JSON cita o formato esperado; BOM e cerca sem lang são aceitos',()=>{
 assert.throws(()=>normalizarRespostaDoQuiz('sem JSON nenhum'),
  /quiz inválido: recebido "sem JSON nenhum"; esperado JSON \{question, options, correctAnswer\}/);
 const bom=normalizarRespostaDoQuiz('\uFEFF{"question":"Q?","options":["um","dois"],"correctAnswer":"um"}');
 assert.equal(bom.correctAnswer,'um');
 const cercado=normalizarRespostaDoQuiz('antes ```\n{"question":"Q?","options":["um","dois"],"correctAnswer":"dois"}\n``` depois');
 assert.equal(cercado.correctAnswer,'dois');
});

test('explanation em texto é preservada na pergunta normalizada',()=>{
 const card=normalizarRespostaDoQuiz({question:'Q?',options:['um','dois'],correctAnswer:'um',explanation:'porque sim'});
 assert.equal(card.explanation,'porque sim');
});

test('description que é só metadado em português não vira texto visível',()=>{
 const card=normalizarRespostaDoQuiz({question:'Q?',options:[
  {label:'A',description:'Opção B'},{label:'B',text:'texto'}],correctAnswer:'A'});
 assert.equal(card.options[0].label,'A');
});

test('sinônimos de chave do modelo e JSON embutido sem cerca são aceitos',()=>{
 const porTitle=normalizarRespostaDoQuiz({pergunta:'Q?',opcoes:[{title:'um'},{content:'dois'}],resposta:'um'});
 assert.deepEqual(porTitle.options.map(option=>option.label),['um','dois']);
 assert.equal(porTitle.correctAnswer,'um');
 const porEnunciado=normalizarRespostaDoQuiz({enunciado:'Q?',alternativas:['um','dois'],solution:'dois'});
 assert.equal(porEnunciado.correctAnswer,'dois');
 const porQuestionText=normalizarRespostaDoQuiz({questionText:'Q?',choices:['um','dois'],correct_option:'um'});
 assert.equal(porQuestionText.correctAnswer,'um');
 const porCorrectAnswer=normalizarRespostaDoQuiz({prompt:'Q?',options:['um','dois'],correct_answer:'dois'});
 assert.equal(porCorrectAnswer.correctAnswer,'dois');
 const embutido=normalizarRespostaDoQuiz('Devolvo: {"question":"Q?","options":["um","dois"],"correctAnswer":"um"} fim.');
 assert.equal(embutido.correctAnswer,'um');
});

test('exatamente 10 opções valem; lista no mapa e options no embrulho têm o próprio destino',()=>{
 const dez=Array.from({length:10},(_,i)=>`opção ${i}`);
 assert.equal(normalizarRespostaDoQuiz({question:'Q?',options:dez,correctAnswer:'opção 9'}).options.length,10);
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',alternatives:{A:['x'],B:'dois'},correct:'B'}),
  /alternativas não vazias/);
 assert.throws(()=>normalizarRespostaDoQuiz({question:'Q?',quiz:{options:['um','dois'],correctAnswer:'um'}}),
  /options inválido: recebido null; esperado array\(2\.\.10\) de alternativas/);
 assert.throws(()=>normalizarRespostaDoQuiz('[1,2]'),
  /quiz inválido: recebido array\(2\); esperado objeto \{question, options, correctAnswer\}/);
});
