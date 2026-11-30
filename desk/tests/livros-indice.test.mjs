import test from 'node:test';
import assert from 'node:assert/strict';
import {extrairLinhas} from '../src/livros/indice-linhas.mjs';
import {agruparParagrafos} from '../src/livros/indice-paragrafos.mjs';
import {tipoLinha} from '../src/livros/indice-tipos.mjs';
import {detectarFiguras} from '../src/livros/indice-figuras.mjs';
import {atribuirPassos} from '../src/livros/indice-passos.mjs';
import {lerMarcadores,paginasMarcadas,proporSecoes,eRespostas} from '../src/livros/indice-sumario.mjs';
import {identificarExercicios} from '../src/livros/indice-exercicios.mjs';

const bloco=(tipo,caixa,texto='')=>({tipo,caixa,texto,exercicio:null});
const item=(str,x,y,width=80,h=11,fontName='normal')=>({str,transform:[h,0,0,h,x,y],width,fontName});
const linha=(texto,base,corpo=10)=>({texto,base,corpo,mono:false,caixa:[0,base-corpo,140,corpo]});

test('linhas juntam itens na mesma base, sem cabeçalho, fólio ou nota distante',()=>{
 const items=[item('folio',5,10),item('header',5,480),item('Same',30,400,25),item('line',60,399),
  item('Margin',400,400,20,9),item('Code',30,380,30,11,'fixed')];
 const {linhas,mascaras}=extrairLinhas({items,styles:{fixed:{fontFamily:'monospace',ascent:NaN}}},{
  height:500,scale:1,convertToViewportPoint:(x,y)=>[x,500-y],
 });
 assert.deepEqual(linhas.map(l=>l.texto),['Same line','Margin','Code']);
 assert.equal(linhas[2].mono,true);
 assert.ok(linhas[2].caixa.every(Number.isFinite));
 assert.equal(mascaras.length,items.length);
});

test('parágrafo quebra acima de 1,4 corpos e conserva quebras de código',()=>{
 const linhas=[linha('one',100),linha('two',114),linha('three',129),{...linha('a()',160),mono:true},{...linha('  b()',172),mono:true}];
 assert.deepEqual(agruparParagrafos(linhas).map(b=>b.texto),['one two','three','a()\n  b()']);
});

test('tipo é classificado pela fonte, corpo e largura',()=>{
 const tipo=(corpo,largura,mono=false)=>tipoLinha({mono,corpo,caixa:[0,0,largura,10]});
 assert.deepEqual([tipo(14,120,true),tipo(13,120),tipo(9,129),tipo(9,130),tipo(10,50)],['codigo','titulo','nota','texto','texto']);
});

test('figuras são componentes da tinta fora da máscara de texto',()=>{
 const width=32,height=24,data=new Uint8ClampedArray(width*height*4).fill(255);
 for(const [x1,x2,y1,y2] of [[0,4,0,4],[8,15,8,15],[16,23,16,23]]){
  for(let y=y1;y<=y2;y++)for(let x=x1;x<=x2;x++)data.fill(0,(y*width+x)*4,(y*width+x)*4+3);
 }
 assert.deepEqual(detectarFiguras({width,height,data},[[0,0,6,6]]).map(b=>b.caixa),[[8/.75,8/.75,16/.75,16/.75]]);
});

test('os blocos são passos; título e bloco seguinte, nota e figura ligada, revelam juntos',()=>{
 const passos=atribuirPassos([bloco('figura',[0,40,60,40]),bloco('titulo',[0,0,40,9]),
  bloco('nota',[55,50,30,10]),bloco('texto',[0,15,50,10]),bloco('nota',[70,68,30,10])],2);
 assert.deepEqual(passos.map(b=>[b.pagina,b.passo,b.tipo]),[[2,1,'titulo'],[2,1,'texto'],[2,2,'figura'],[2,2,'nota'],[2,3,'nota']]);
});

test('sumário resolve destinos, hierarquia, apêndice e alternativa pelo corpo',async()=>{
 const ref={num:20,gen:0};
 const doc={numPages:7,getOutline:async()=>[
  {title:'Chapter',dest:[0],items:[{title:'Section',dest:[1],items:[]}]},
  {title:'Answers to exercises',dest:'appendix',items:[]},{title:'Credits',dest:[6],items:[]}],
 getDestination:async()=>[ref],getPageIndex:async r=>{assert.equal(r,ref);return 4;}};
 const secoes=await lerMarcadores(doc);
 assert.deepEqual(secoes.map(s=>[s.pagina,s.nivel]),[[1,1],[2,2],[5,1],[7,1]]);
 assert.deepEqual([...paginasMarcadas(secoes,7,eRespostas)],[5,6]);
 assert.deepEqual(proporSecoes([{titulo:'A',pagina:1,corpo:18},{titulo:'B',pagina:2,corpo:13}]).map(s=>s.nivel),[1,2]);
});

test('exercícios numerados só viram exercícios na seção e ligam respostas conhecidas',()=>{
 const numeral=bloco('texto',[0,10,10,10],'1.0 Not an exercise');
 const heading=bloco('titulo',[0,20,10,10],'Exercises');
 const zero=bloco('texto',[0,30,10,10],'1.1 Question');
 const one=bloco('texto',[0,30,10,10],'1.2 Question');
 const resposta=bloco('texto',[0,30,10,10],'1.1 Answer');
 const orfa=bloco('texto',[0,60,10,10],'1.9 Not related');
 const ligacoes=identificarExercicios([[numeral,heading,zero],[one],[resposta,orfa]],{exercicios:new Set([2]),respostas:new Set([3])});
 assert.equal(numeral.tipo,'texto');
 assert.equal(zero.exercicio,'1.1');
 assert.equal(one.exercicio,'1.2');
 assert.equal(resposta.tipo,'texto');
 assert.deepEqual([...ligacoes],[[zero,resposta]]);
});

test('liga cada ocorrência do mesmo número à resposta correspondente no apêndice',()=>{
 const primeira=bloco('texto',[0,30,10,10],'1.1 Primeira pergunta');
 const segunda=bloco('texto',[0,60,10,10],'1.1 Segunda pergunta');
 const answer=bloco('texto',[0,30,10,10],'1.1 Primeira resposta');
 const other=bloco('texto',[0,60,10,10],'1.1 Segunda resposta');
 const ligacoes=identificarExercicios([[primeira],[segunda],[answer,other]],{exercicios:new Set([1,2]),respostas:new Set([3])});
 assert.deepEqual([...ligacoes],[[primeira,answer],[segunda,other]]);
});

test('um gabarito do capítulo seguinte não responde ao exercício sem solução',()=>{
 const primeira=bloco('texto',[0,30,10,10],'1.1 Primeira pergunta');
 const segunda=bloco('texto',[0,60,10,10],'1.1 Segunda pergunta');
 const resposta=bloco('texto',[0,60,10,10],'1.1 Segunda resposta');
 const capitulo=bloco('titulo',[0,30,10,10],'Chapter 2');
 const marcadas={exercicios:new Set([1,2]),respostas:new Set([3]),
  secoes:[{pagina:1,titulo:'Capítulo 1'},{pagina:2,titulo:'Cap. 2'}]};
 assert.deepEqual([...identificarExercicios([[primeira],[segunda],[capitulo,resposta]],marcadas)],[[segunda,resposta]]);
 assert.deepEqual([...identificarExercicios([[primeira],[segunda],[resposta]],marcadas)],[]);
});

test('o rótulo isolado do capítulo liga o gabarito mesmo em corpo de texto',()=>{
 const primeira=bloco('texto',[0,30,10,10],'1.1 Primeira pergunta');
 const segunda=bloco('texto',[0,60,10,10],'1.1 Segunda pergunta');
 const apendice=agruparParagrafos([linha('Chapter 2',30,11),linha('1.1 Segunda resposta',60,11)]);
 const marcadas={exercicios:new Set([1,2]),respostas:new Set([3]),
  secoes:[{pagina:1,titulo:'Capítulo 1'},{pagina:2,titulo:'Capítulo 2'}]};
 assert.equal(apendice[0].tipo,'texto');
 assert.deepEqual([...identificarExercicios([[primeira],[segunda],apendice],marcadas)],[[segunda,apendice[1]]]);
});

test('o título do apêndice não atribui um capítulo ao gabarito',()=>{
 const primeira=bloco('texto',[0,30,10,10],'1.1 Primeira pergunta');
 const segunda=bloco('texto',[0,60,10,10],'1.1 Segunda pergunta');
 const unica=bloco('texto',[0,90,10,10],'1.2 Pergunta única');
 const titulo='Chapter 3: Answers to Exercises';
 const resposta=bloco('texto',[0,60,10,10],'1.1 Resposta sem rótulo de capítulo');
 const solucao=bloco('texto',[0,90,10,10],'1.2 Resposta única');
 const marcadas={exercicios:new Set([1,2]),respostas:new Set([3]),
  secoes:[{pagina:1,titulo:'Chapter 3'},{pagina:2,titulo:'Chapter 2'}]};
 const ligar=(apendice,secoes=marcadas.secoes)=>
  [...identificarExercicios([[primeira],[segunda,unica],apendice],{...marcadas,secoes})];
 const cabecalho=bloco('titulo',[0,10,10,10],titulo);
 assert.deepEqual(ligar([cabecalho,resposta,solucao]),[[unica,solucao]]);
 assert.deepEqual(ligar([resposta,solucao],[...marcadas.secoes,{pagina:3,titulo}]),[[unica,solucao]]);
 const capitulo=bloco('titulo',[0,30,10,10],'Chapter 3');
 assert.deepEqual(ligar([cabecalho,resposta,capitulo,solucao]),[[unica,solucao]]);
});
