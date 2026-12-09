import test from 'node:test';
import assert from 'node:assert/strict';
import {extrairLinhas} from '../src/livros/indice-linhas.mjs';
import {agruparParagrafos} from '../src/livros/indice-paragrafos.mjs';
import {tipoLinha} from '../src/livros/indice-tipos.mjs';
import {ordemDeLeitura} from '../src/livros/indice-colunas.mjs';
import {detectarFiguras} from '../src/livros/indice-figuras.mjs';
import {atribuirPassos} from '../src/livros/indice-passos.mjs';
import {lerMarcadores,lerSumario,paginasMarcadas,proporSecoes,eRespostas,eExercicios,normalizar} from '../src/livros/indice-sumario.mjs';
import {identificarExercicios} from '../src/livros/indice-exercicios.mjs';
import {derivarSecoes,eSecaoSemProva} from '../src/livros/secao-capitulo.mjs';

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

test('paper: índice e expoente ficam na linha deles, e a linha seguinte continua o parágrafo',()=>{
 /* x_t e λ_max em letra 7 sob a linha de corpo 10; x² com o 2 acima. Antes
    cada índice virava uma linha e o parágrafo se partia em passos. */
 const items=[item('the error',30,400,40,10),item('t',71,397,3,7),item('shrinks while',76,400,60,10),
  item('λ',30,386,5,10),item('max',35,383,12,7),item('grows as x',50,386,43,10),item('2',93,390,4,7),
  item('and the next line follows.',30,371,110,10)];
 const {linhas}=extrairLinhas({items,styles:{}},{height:500,scale:1,convertToViewportPoint:(x,y)=>[x,500-y]});
 assert.deepEqual(linhas.map(l=>l.texto),['the error t shrinks while','λmax grows as x2','and the next line follows.']);
 assert.deepEqual(linhas.map(l=>l.corpo),[10,10,10],'a linha leva o corpo do texto, não o do índice');
 assert.equal(agruparParagrafos(linhas).length,1,'um parágrafo só, um passo só');
});

test('paper: em duas colunas as linhas intercaladas voltam ao parágrafo da sua coluna',()=>{
 const em=(texto,x,base)=>({...linha(texto,base),caixa:[x,base-10,140,10]});
 const linhas=[em('left one',0,100),em('right one',200,101),em('left two',0,112),em('right two',200,113),em('left three',0,124)];
 assert.deepEqual(agruparParagrafos(linhas).map(b=>b.texto),['left one left two left three','right one right two']);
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
  {title:'Answers to exercises',dest:'appendix',items:[{title:'Chapter 2',dest:[ref,{name:'XYZ'},null,640,null],items:[]}]},
  {title:'Credits',dest:[6,{name:'FitH'},710],items:[]}],
 getDestination:async()=>[ref,{name:'Fit'}],getPageIndex:async r=>{assert.equal(r,ref);return 4;},
 getPage:async pagina=>{
  assert.ok(pagina>=1&&pagina<=7);
  return {getTextContent:async()=>({items:pagina===1?[{str:'Chapter'}]:pagina===2?[{str:'Section'}]:pagina===5?[{str:'Answers to exercises Chapter 2'}]:pagina===7?[{str:'Credits'}]:[]}),cleanup(){},
   getViewport:()=>({viewBox:[0,0,540,792],rotation:0,convertToViewportPoint:(x,y)=>[x,792-y]})};
 }};
 const linhas=[['Chapter'],['Section'],[],[],['Answers to exercises','Chapter 2'],[],['Credits']];
 const secoes=await lerMarcadores(doc,linhas);
 assert.deepEqual(secoes.map(s=>[s.pagina,s.nivel,s.y]),[[1,1,undefined],[2,2,undefined],[5,1,undefined],[5,2,152],[7,1,82]]);
 assert.deepEqual([...paginasMarcadas(secoes,7,eRespostas)],[5,6,7],'gabarito e créditos são fim de livro');
 assert.deepEqual(proporSecoes([{titulo:'A',pagina:1,corpo:18},{titulo:'B',pagina:2,corpo:13}]).map(s=>s.nivel),[1,2]);
});

test('marcador confere com o título na página de destino, com acento, caixa e espaços tolerados',async()=>{
 const doc={numPages:3,getOutline:async()=>[
  {title:'Capitulo  1',dest:[0],items:[]},
  {title:'Chapter 2',dest:[1],items:[]},
  {title:'Chapter 3',dest:[2],items:[]}],
  getPage:async()=>({getTextContent:async()=>({items:[]}),cleanup(){}})};
 assert.deepEqual((await lerMarcadores(doc,[['CAPÍTULO 1'],['chapter 2'],['Chapter   3']]))
  .map(s=>[s.titulo,s.pagina]),[['Capitulo  1',1],['Chapter 2',2],['Chapter 3',3]]);
});

test('3 casamentos e 1 desconhecido ainda aceita',async()=>{
 const doc={numPages:4,getOutline:async()=>[1,2,3,4].map((n)=>({title:`Chapter ${n}`,dest:[n-1],items:[]}))};
 assert.deepEqual((await lerMarcadores(doc,[['Chapter 1'],['Chapter 2'],['Chapter 3'],['nada']]))
  .map(s=>s.pagina),[1,2,3,4]);
});

test('2 casamentos em 4 verificáveis recusa por falta de evidência',async()=>{
 const doc={numPages:4,getOutline:async()=>[1,2,3,4].map((n)=>({title:`Chapter ${n}`,dest:[n-1],items:[]}))};
 assert.deepEqual(await lerMarcadores(doc,[['Chapter 1'],['Chapter 2'],['nada'],['nada']]),[]);
});

test('um casamento vizinho não derruba os demais',async()=>{
 const doc={numPages:5,getOutline:async()=>[1,2,3,4].map((n)=>({title:`Chapter ${n}`,dest:[n-1],items:[]}))};
 assert.deepEqual((await lerMarcadores(doc,[['Chapter 1'],['Chapter 2'],['Chapter 3'],['nada'],['Chapter 4']]))
  .map(s=>s.pagina),[1,2,3,4]);
});

test('marcador confere quando o título está na página vizinha',async()=>{
 const doc={numPages:4,getOutline:async()=>[
  {title:'Chapter 2',dest:[0],items:[]},
  {title:'Chapter 3',dest:[1],items:[]},
  {title:'Chapter 4',dest:[2],items:[]}],
  getPage:async()=>({getTextContent:async()=>({items:[]}),cleanup(){}})};
 assert.deepEqual((await lerMarcadores(doc,[['abertura do capitulo'],['Chapter 2'],['Chapter 3'],['Chapter 4']]))
  .map(s=>[s.titulo,s.pagina]),[['Chapter 2',1],['Chapter 3',2],['Chapter 4',3]]);
});

test('prefixo numérico pode ficar na linha anterior e o resto começa a linha',async()=>{
 const doc={numPages:3,getOutline:async()=>[
  {title:'1 Introduction and Motivation',dest:[0],items:[]},
  {title:'2 Method',dest:[1],items:[]},
  {title:'3 Results',dest:[2],items:[]}]};
 assert.deepEqual(
  (await lerMarcadores(doc,[['1','introduction and motivation'],['2','method'],['3','results']]))
   .map(s=>[s.titulo,s.pagina]),
  [['1 Introduction and Motivation',1],['2 Method',2],['3 Results',3]],
 );
});

test('título no meio de uma frase não confirma o marcador',async()=>{
 const doc={numPages:1,getOutline:async()=>[{title:'D.1',dest:[0],items:[]}]};
 assert.deepEqual(await lerMarcadores(doc,[['See section D. 1 for the proof.']]),[]);
});

test('marcador não casa por prefixo de número: Chapter 1 não é Chapter 10',async()=>{
 const lido=async(texto,titulo='Chapter 1')=>lerMarcadores(
  {numPages:1,getOutline:async()=>[{title:titulo,dest:[0],items:[]}]},
  [[texto]],
 );
 assert.deepEqual(await lido('Chapter 10'),[]);
 assert.deepEqual(await lido('Chapter 1','Chapter 10'),[]);
 assert.deepEqual(await lido('Chapter 1-A'),[]);
 assert.deepEqual(await lido('Chapter 1','Chapter 1-A'),[]);
 const tres={numPages:3,getOutline:async()=>[
  {title:'Chapter 1.',dest:[0],items:[]},
  {title:'Chapter 2.',dest:[1],items:[]},
  {title:'Chapter 3.',dest:[2],items:[]}]};
 assert.deepEqual((await lerMarcadores(tres,[['Chapter 1.'],['Chapter 2.'],['Chapter 3.']])).map(s=>s.pagina),[1,2,3]);
});

test('título que normaliza vazio não conta como verificável',async()=>{
 const doc={numPages:1,getOutline:async()=>[{title:'∆',dest:[0],items:[]}]};
 assert.deepEqual((await lerMarcadores(doc,[['qualquer coisa']])).map(s=>s.titulo),['∆']);
});

test('página em branco com fólio antes do capítulo recusa o outline',async()=>{
 const textos={1:'1',2:'Chapter 1 Chapter 2'};
 const doc={numPages:2,getOutline:async()=>[{title:'Chapter 1',dest:[0],items:[]},{title:'Chapter 2',dest:[1],items:[]}],
  getPage:async pagina=>({getTextContent:async()=>({items:[{str:textos[pagina]||''}]}),cleanup(){}})};
 assert.deepEqual(await lerMarcadores(doc,[['1'],['Chapter 1','Chapter 2']]),[],'o capítulo casa em +1 e a seção em 0: deslocamentos diferentes');
});

test('marcador cujo título não aparece no destino nem nas vizinhas sai',async()=>{
 const doc={numPages:5,getOutline:async()=>[{title:'Chapter 2',dest:[1],items:[]}],
  getPage:async pagina=>({getTextContent:async()=>({items:[{str:pagina===1?'Chapter 1':pagina===2?'Chapter 3':pagina===3?'Chapter 4':''}]}),cleanup(){}})};
 assert.deepEqual(await lerMarcadores(doc,[['Chapter 1'],['Chapter 3'],['Chapter 4'],[''],['']]),[]);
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

test('pareia gabaritos por capítulo ou por número único sem capítulo no gabarito',async t=>{
 const titulo='Chapter 3: Answers to Exercises';
 const capitulo='Chapter 2';
 const cenario=[
  ['número único no mesmo capítulo', ['Cap. 2'], [[capitulo,'A']], [[0,'A']]],
  ['número único de outro capítulo', ['Capítulo 1'], [[capitulo,'A']], []],
  ['número único com capítulo conhecido só no gabarito', [''], [[capitulo,'A']], []],
  ['número único sem capítulo no gabarito', ['Capítulo 1'], [['A']], [[0,'A']]],
  ['número único com dois gabaritos sem capítulo', ['Capítulo 1'], [['A','B']], []],
  ['cabeçalho do apêndice não atribui capítulo', ['Capítulo 1'], [[titulo,'A']], [[0,'A']]],
  ['marcador do apêndice não atribui capítulo', ['Capítulo 1'], [['A']], [[0,'A']],titulo],
  ['cabeçalho limpa o capítulo até o próximo subtítulo', ['Capítulo 1'], [[capitulo],[titulo,'A','Chapter 3']], [[0,'A']]],
  ['marcador limpa o capítulo até o próximo subtítulo', ['Capítulo 1'], [[capitulo],['A']], [[0,'A']],titulo],
  ['subtítulo real depois do cabeçalho', ['Capítulo 1'], [[titulo,capitulo,'A']], []],
  ['resposta só do segundo exercício', ['Capítulo 1','Cap. 2'], [[capitulo,'A']], [[1,'A']]],
  ['rótulo isolado em corpo de texto', ['Capítulo 1','Cap. 2'], [[capitulo,'A']], [[1,'A']],null,true],
  ['duplicatas em capítulos distintos seguem os subtítulos, não a ordem', ['Capítulo 1','Cap. 2'],
   [[capitulo,'B','Chapter 1','A']], [[0,'A'],[1,'B']]],
  ['duplicatas completas no mesmo capítulo preservam a ordem', ['Cap. 2','Cap. 2'],
   [[capitulo,'A','B']], [[0,'A'],[1,'B']]],
  ['duplicatas incompletas no mesmo capítulo não têm ordem segura', ['Cap. 2','Cap. 2'], [[capitulo,'A']], []],
  ['duplicatas sem capítulo no gabarito não têm ordem segura', ['',''], [['A','B']], []],
  ['cabeçalho não entrega gabarito sem capítulo à primeira duplicata', ['Chapter 3','Cap. 2'], [[titulo,'A']], []],
  ['cabeçalho não herda o capítulo anterior para a duplicata', ['Cap. 2','Chapter 3'],
   [[capitulo],[titulo,'A']], []],
  ['marcador de capítulo separa respostas acima e abaixo dele', ['Capítulo 1','Cap. 2'],
   [[titulo,'A','B']], [[1,'B']], [{titulo},{titulo:capitulo,y:60}]],
  ['cabeçalho não apaga o marcador de capítulo na mesma altura', ['Capítulo 1','Cap. 2'],
   [[titulo,'A']], [[1,'A']], [{titulo},{titulo:capitulo,y:10}]],
  ['marcadores de capítulos diferentes na mesma altura não resolvem duplicatas', ['Capítulo 1','Cap. 2'],
   [[titulo,'A']], [], [{titulo},{titulo:'Chapter 1',y:10},{titulo:capitulo,y:10}]],
  ['marcadores conflitantes na mesma altura não ligam nem número único', ['Capítulo 1'],
   [[titulo,'A']], [], [{titulo},{titulo:'Chapter 1',y:10},{titulo:capitulo,y:10}]],
  ['marcadores repetidos do mesmo capítulo na mesma altura não são ambíguos', ['Capítulo 1','Cap. 2'],
   [[titulo,'A']], [[1,'A']], [{titulo},{titulo:capitulo,y:10},{titulo:'Capítulo 2',y:10}]],
  ['marcador sem y não atribui capítulo às duplicatas na página', ['Capítulo 1','Cap. 2'],
   [[titulo,'A']], [], [{titulo},{titulo:capitulo}]],
  ['marcador sem y ainda permite ligar número único', ['Capítulo 1'],
   [[titulo,'A']], [[0,'A']], [{titulo},{titulo:capitulo}]],
 ];
 for(const [nome,capitulos,apendice,esperado,marcador,corpoDeTexto] of cenario)await t.test(nome,()=>{
  const questoes=capitulos.map((_,i)=>bloco('texto',[0,30,10,10],'1.1 Pergunta '+i));
  const secoes=capitulos.flatMap((titulo,i)=>titulo?[{pagina:i+1,titulo}]:[]);
  const paginaMarcada=questoes.length+apendice.length;
  if(Array.isArray(marcador))secoes.push(...marcador.map(m=>({pagina:paginaMarcada,...m})));
  else if(marcador)secoes.push({pagina:paginaMarcada,titulo:marcador});
  const respostas=apendice.map(pagina=>pagina.map((item,i)=>{
   const texto=item.length===1?'1.1 '+item:item;
   if(corpoDeTexto)return agruparParagrafos([linha(texto,i*30+10,11)])[0];
   return bloco(item.length===1?'texto':'titulo',[0,i*30+10,10,10],texto);
  }));
  const ligacoes=identificarExercicios([...questoes.map(bloco=>[bloco]),...respostas],{
   exercicios:new Set(questoes.map((_,i)=>i+1)),respostas:new Set(apendice.map((_,i)=>questoes.length+i+1)),secoes});
  const pares=[...ligacoes].map(([q,r])=>[questoes.indexOf(q),r.texto.slice(4)]);
  assert.deepEqual(pares.sort((a,b)=>a[0]-b[0]),esperado);
 });
});

test('marcadores de apêndice e de capítulo valem na mesma página',()=>{
 const primeira=bloco('texto',[0,30,10,10],'1.1 Primeira pergunta');
 const segunda=bloco('texto',[0,60,10,10],'1.1 Segunda pergunta');
 const cabecalho=bloco('titulo',[0,10,10,10],'Chapter 3: Answers to Exercises');
 const resposta=bloco('texto',[0,60,10,10],'1.1 Segunda resposta');
 const inicio=[{pagina:1,titulo:'Capítulo 1',nivel:1},{pagina:2,titulo:'Capítulo 2',nivel:1}];
 const apendice={pagina:3,titulo:cabecalho.texto,nivel:1};
 const capitulo={pagina:3,titulo:'Chapter 2',nivel:2,y:45};
 for(const marcadores of [[apendice,capitulo],[capitulo,apendice]]){
  const secoes=[...inicio,...marcadores];
  const marcadas={exercicios:new Set([1,2]),respostas:paginasMarcadas(secoes,3,eRespostas),secoes};
  assert.deepEqual([...identificarExercicios([[primeira],[segunda],[resposta]],marcadas)],[[segunda,resposta]]);
  assert.deepEqual([...identificarExercicios([[primeira],[segunda],[cabecalho,resposta]],marcadas)],[[segunda,resposta]]);
 }
});

test('paper: duas colunas leem a esquerda inteira e depois a direita, com o título largo cortando as faixas',()=>{
 const b=(id,x,y,w=240)=>({id,caixa:[x,y,w,40]});
 const blocos=[b('titulo',40,40,520),b('e1',40,120),b('d1',320,120),b('e2',40,200),b('d2',320,200),
  b('figura',40,300,520),b('e3',40,400),b('d3',320,400)];
 assert.deepEqual(ordemDeLeitura(blocos).map(x=>x.id),['titulo','e1','e2','d1','d2','figura','e3','d3']);
 const umaColuna=[b('a',40,40,520),b('b',40,100,520),b('c',40,160,520),b('d',40,220,520)];
 assert.deepEqual(ordemDeLeitura(umaColuna).map(x=>x.id),['a','b','c','d']);
});

test('paper: seção numerada no corpo do texto é título; a última linha curta não vira nota',()=>{
 const caixa=[0,0,90,9];
 assert.equal(tipoLinha({mono:false,corpo:9.6,caixa,texto:'4.2 Overview'},9.5),'titulo');
 assert.equal(tipoLinha({mono:false,corpo:9.6,caixa,texto:'Abstract'},9.5),'titulo');
 assert.equal(tipoLinha({mono:false,corpo:9.5,caixa,texto:'the end of a paragraph.'},9.5),'texto');
 assert.equal(tipoLinha({mono:false,corpo:7,caixa,texto:'1 footnote'},9.5),'nota');
});

test('paper: as seções seguem a numeração e ignoram número fora de ordem',()=>{
 const t=(titulo,pagina,corpo=10)=>({titulo,pagina,corpo});
 const secoes=proporSecoes([t('Attention Is All You Need',1,17),t('Abstract',1),t('1 Introduction',1),
  t('2 Background',2),t('7 Dogs',2),t('2.1 Encoder',3),t('3 Model',3),t('II. Wrong',4),t('References',9)]);
 assert.deepEqual(secoes.map(s=>[s.titulo,s.nivel]),[['Attention Is All You Need',1],['Abstract',1],
  ['1 Introduction',1],['2 Background',1],['2.1 Encoder',2],['3 Model',1],['References',1]]);
});

test('gabarito e fim de livro cobrem as famílias do revisor; falsos positivos ficam (#581)',()=>{
 for(const titulo of ['Answers to exercises','Solutions to problems','Hints and solutions to selected exercises',
  'Answers to odd-numbered exercises','Solutions manual','Appendix A: Answers to exercises','Index of notation',
  'Index of symbols','Referências bibliográficas','Referências','Referencias','Índice remissivo','Manual de soluções',
  'Gabarito','Solucionário','Credits','References'])
  assert.equal(eSecaoSemProva(titulo),true,titulo);
 for(const titulo of ['Answering questions with data','Index Theory','Credit risk','References and pointers',
  'Respostas a perguntas frequentes','Answer sets','Chapter 1','Appendix A','Exercises','Credit'])
  assert.equal(eSecaoSemProva(titulo),false,titulo);
});

test('gabarito com título curto não vira capítulo nem perde as páginas de resposta (#659)',()=>{
 for(const titulo of ['Answers','Respostas','Selected Answers','Selected Solutions','Appendix: Answers',
  'Apêndice D: Respostas','Apêndice: Respostas','Apêndice A - Respostas',
  'Chave de respostas','Folha de respostas','Gabarito','Respostas dos exercícios','Answers to Selected Exercises'])
  assert.equal(eSecaoSemProva(titulo),true,titulo);
 for(const titulo of ['Respostas imunes','Answers and Questions in Physics','Solutions','Solution'])
  assert.equal(eSecaoSemProva(titulo),false,titulo);
 for(const titulo of ['Answers','Respostas','Selected Answers']){
  const derivado=derivarSecoes({paginas:8,secoes:[{titulo:'Chapter 1',pagina:2,nivel:1},
   {titulo:'Chapter 2',pagina:4,nivel:1},{titulo,pagina:7,nivel:1}]});
  assert.equal(derivado.capitulos,2,titulo);
  assert.deepEqual(derivado.paginasRespostas,[7,8],titulo);
 }
 const quimica=derivarSecoes({paginas:8,secoes:[{titulo:'Chapter 1',pagina:2,nivel:1},
  {titulo:'Solutions',pagina:4,nivel:1},{titulo:'Chapter 2',pagina:7,nivel:1}]});
 assert.equal(quimica.capitulos,3,'Solutions de química é capítulo');
 assert.deepEqual(quimica.paginasRespostas,[],'páginas do capítulo Solutions não são respostas');
});

test('título Solutions entre exercícios não quebra a ligação das respostas (revisão da #669)',()=>{
 const q1=bloco('texto',[0,30,10,10],'1.1 Pergunta');
 const tituloSolutions=bloco('titulo',[0,10,10,10],'Solutions');
 const q2=bloco('texto',[0,60,10,10],'1.2 Pergunta');
 const r1=bloco('texto',[0,30,10,10],'1.1 Resposta');
 const r2=bloco('texto',[0,60,10,10],'1.2 Resposta');
 const secoes=[{pagina:1,titulo:'Capítulo 1'},{pagina:2,titulo:'Solutions'},{pagina:3,titulo:'Capítulo 1'}];
 const ligacoes=identificarExercicios([[q1],[tituloSolutions,q2],[r1,r2]],{
  exercicios:new Set([1,2]),respostas:new Set([3]),secoes});
 assert.deepEqual([...ligacoes],[[q1,r1],[q2,r2]]);
});

/* Mutantes dos padrões de gabarito (#669): cada família fechada ganha o positivo
   no singular/plural certo e o negativo que só o padrão inteiro recusa. */
test('gabarito curto: singular vale, palavra a mais ou a menos não vale',()=>{
 for(const titulo of ['Answer','Selected Answer','Selected Solution','Appendix Answers',
  'Appendix A:Answers','Appendix A: Answer','Appendix A: Solution','Appendix:Answers','AppendixAAnswers',
  'Appendix: Answer','Appendix: Solution','Apêndice Respostas','Apêndice A:Respostas',
  'Chapter 1 Appendix A: Answers','Chapter 1 Appendix A Answers','Chapter 1 Appendix A:Answers',
  'Chapter 1 Appendix A: Answer','Chapter 1 Appendix A: Solution','Answer to problems',
  'Answers to exercise','Answers to problem','Solutions to problem','Solution to problems','References'])
  assert.equal(eSecaoSemProva(titulo),true,titulo);
 for(const titulo of ['An Answer','Resposta','Respostas extras','Minhas respostas','Selected Answers extra',
  'Appendix A1 Answers','Appendix 1 Answers','Appendix1 Answers','Appendix Answers extra','My Appendix: Answers','My Selected Answers','Minha bibliografia',
  'Apêndice A1 Respostas','Apêndice 1 Respostas','Apêndice Respostas extras','Meu apêndice: respostas',
  'Chapter 1 Appendix A1: Answers','Chapter 1 Appendix A:1Answers','Chave de respostas extras',
  'Minha chave de respostas','Chave de resposta','Folha de respostas extras','Minha folha de respostas',
  'Referencias bibliograficas gerais','Minhas referencias bibliograficas','Referencias gerais','Minhas referencias',
  'Book references','Book bibliography','Bibliografia extra','Bibliography extra','Book indice remissivo','Indice remissivo extra',
  'Book credits','Credits extra','Book glossary','Glossary extra','Book glossario','Glossario extra'])
  assert.equal(eSecaoSemProva(titulo),false,titulo);
});

test('eExercicios: plural no começo da linha, com ou sem acento',()=>{
 assert.equal(eExercicios('Exercises'),true);
 assert.equal(eExercicios('Exercícios'),true);
 assert.equal(eExercicios('Exercicios'),true);
 assert.equal(eExercicios('  Exercises  '),true,'espaços nas bordas não escondem o título');
 assert.equal(eExercicios('Exercise'),false,'singular não é a seção');
 assert.equal(eExercicios('List of Exercises'),false,'exercises no meio da frase não é a seção');
 assert.equal(eExercicios('ExercíciosX'),false,'palavra colada não é a seção');
});

test('normalizar: grego e controle viram espaço; acento, caixa e espaços dobram',()=>{
 assert.equal(normalizar('LÓGICA  Formal'),'logica formal');
 assert.equal(normalizar('aαβb'),'a b');
 assert.equal(normalizar('a\u0000b'),'a b');
 assert.equal(normalizar('‘Aspas’ “duplas”'),`'aspas' "duplas"`);
 assert.equal(normalizar('  Múltiplos   Espaços '),'multiplos espacos');
});

test('paginasMarcadas: fecha na de nível igual ou acima depois, nunca na mais funda nem na mesma página',()=>{
 const secoes=[{titulo:'Cap 1',pagina:2,nivel:1},{titulo:'Respostas',pagina:4,nivel:1},
  {titulo:'Sub',pagina:5,nivel:2},{titulo:'Cap 2',pagina:7,nivel:1}];
 assert.deepEqual([...paginasMarcadas(secoes,8,t=>t==='Respostas')],[4,5,6]);
 const mesmaPagina=[{titulo:'Respostas',pagina:4,nivel:1},{titulo:'Outra',pagina:4,nivel:1},
  {titulo:'Cap 2',pagina:7,nivel:1}];
 assert.deepEqual([...paginasMarcadas(mesmaPagina,8,t=>t==='Respostas')],[4,5,6],
  'seção seguinte na mesma página não fecha');
 assert.deepEqual([...paginasMarcadas(secoes,9,t=>t==='Cap 2')],[7,8,9],'a última vai até o fim do livro');
 assert.deepEqual([...paginasMarcadas(secoes,8,()=>false)],[]);
});

test('proporSecoes: paper romano e numerado segue a ordem, com subnível e retorno de nível',()=>{
 const romano=proporSecoes(['I Intro','II Meio','III Fim','IV Extra','V Mais']
  .map((titulo,i)=>({titulo,pagina:i+1,corpo:10})));
 assert.deepEqual(romano.map(s=>[s.titulo,s.nivel]),
  [['I Intro',1],['II Meio',1],['III Fim',1],['IV Extra',1],['V Mais',1]]);
 const dez=proporSecoes([...Array.from({length:10},(_,i)=>({titulo:`${i+1} Sec`,pagina:i+1,corpo:10})),
  {titulo:'10.1 Sub',pagina:11,corpo:10}]);
 assert.deepEqual(dez.at(-1),{titulo:'10.1 Sub',pagina:11,nivel:2},'subseção de dois dígitos entra na sequência');
 const volta=proporSecoes([{titulo:'1 A',pagina:1,corpo:10},{titulo:'1.1 B',pagina:2,corpo:10},
  {titulo:'2 C',pagina:3,corpo:10},{titulo:'2.1 D',pagina:4,corpo:10}]);
 assert.deepEqual(volta.map(s=>s.nivel),[1,2,1,2],'o subnível recomeça a cada seção pai');
 const espacado=proporSecoes([{titulo:'1 A',pagina:1,corpo:10},{titulo:' 2 B',pagina:2,corpo:10},
  {titulo:'3 C',pagina:3,corpo:10}]);
 assert.deepEqual(espacado.map(s=>s.titulo),['1 A','2 B','3 C'],'espaço antes do número não some com a seção');
});

test('proporSecoes: dois numerados bastam para o caminho de artigo; nomeado não conta como numerado',()=>{
 const artigo=proporSecoes([{titulo:'1 Um',pagina:1,corpo:10},{titulo:'Abstract',pagina:2,corpo:30},
  {titulo:'2 Dois',pagina:3,corpo:10}]);
 assert.deepEqual(artigo.map(s=>[s.titulo,s.nivel]),[['1 Um',1],['Abstract',1],['2 Dois',1]],
  'com dois numerados, o nível vem da numeração, não do corpo');
 const peloCorpo=proporSecoes([{titulo:'Abstract',pagina:1,corpo:20},{titulo:'References',pagina:2,corpo:10}]);
 assert.deepEqual(peloCorpo.map(s=>[s.titulo,s.nivel]),[['Abstract',1],['References',2]],
  'sem numerado de nível 1, o nível vem do corpo, do maior para o menor');
 const subnivel=proporSecoes([{titulo:'1 Um',pagina:1,corpo:10},{titulo:'1.1 Sub',pagina:2,corpo:20}]);
 assert.deepEqual(subnivel.map(s=>[s.titulo,s.nivel]),[['1 Um',2],['1.1 Sub',1]],
  'numerado de segundo nível não abre o caminho de artigo');
 assert.deepEqual(proporSecoes([{titulo:'3 Solto',pagina:4,corpo:12}]),
  [{titulo:'3 Solto',pagina:4,nivel:1}]);
 assert.deepEqual(proporSecoes([{titulo:'1 Um',pagina:1,corpo:10},{titulo:'X2 Meio',pagina:2,corpo:10},
  {titulo:'2 Dois',pagina:3,corpo:10}]).map(s=>s.titulo),['1 Um','2 Dois'],
  'número colado em palavra não é seção numerada');
});

test('proporSecoes: título qualquer fora da primeira página não vira seção de artigo',()=>{
 const comPaginaUmDepois=proporSecoes([{titulo:'1 Um',pagina:1,corpo:10},
  {titulo:'Zebra Qualquer',pagina:1,corpo:10},{titulo:'2 Dois',pagina:3,corpo:10}]);
 assert.deepEqual(comPaginaUmDepois.map(s=>s.titulo),['1 Um','2 Dois']);
 const primeiraForaDaPaginaUm=proporSecoes([{titulo:'Zebra Qualquer',pagina:5,corpo:10},
  {titulo:'1 Um',pagina:6,corpo:10},{titulo:'2 Dois',pagina:7,corpo:10}]);
 assert.deepEqual(primeiraForaDaPaginaUm.map(s=>s.titulo),['1 Um','2 Dois']);
});

/* Documento falso mínimo para os marcadores: destino simples por título, sem
   modo de ajuste (a altura só importa no teste de destinos logo abaixo). */
function docDeTitulos(titulos){
 return {numPages:titulos.length+1,
  getOutline:async()=>titulos.map((title,i)=>({title,dest:[i]})),
  getPage:async()=>({getViewport:()=>({viewBox:[0,0,540,792],rotation:0,convertToViewportPoint:(x,y)=>[x,792-y]})})};
}

test('marcador: título seguido de pontuação, ponto final ou número de seção confirma',async()=>{
 const secoes=await lerMarcadores(docDeTitulos(['Chapter 1','Chapter 2','Chapter 3']),
  [['Chapter 1: Introdução'],['Chapter 2.'],['Chapter 3 12 texto']]);
 assert.deepEqual(secoes.map(s=>s.pagina),[1,2,3]);
});

test('marcador: resto em texto corrido não confirma (o outline cai sem os 3 casamentos)',async()=>{
 for(const linhaRuim of ['Chapter 1 texto corrido','Chapter 1 abc: texto','Chapter 1 abc123','Chapter 1 texto 12']){
  const secoes=await lerMarcadores(docDeTitulos(['Chapter 1','Chapter 2','Chapter 3']),
   [[linhaRuim],['Chapter 2'],['Chapter 3']]);
  assert.deepEqual(secoes,[],linhaRuim);
 }
});

test('marcador: Chapter 1 não casa a linha Chapter 10 (fronteira de palavra)',async()=>{
 const secoes=await lerMarcadores(docDeTitulos(['Chapter 1','Chapter 2','Chapter 3']),
  [['Chapter 10'],['Chapter 2'],['Chapter 3']]);
 assert.deepEqual(secoes,[]);
});

test('marcador: prefixo na linha anterior e título espaçado (small caps) confirmam',async()=>{
 const secoes=await lerMarcadores(docDeTitulos(['1 Alpha','2 Beta','3 Gamma']),
  [['A l p h a'],['Beta'],['Gamma']]);
 assert.deepEqual(secoes.map(s=>s.pagina),[1,2,3]);
});

test('marcador: título repartido em duas linhas confirma na janela',async()=>{
 const secoes=await lerMarcadores(docDeTitulos(['Alpha Beta','Gamma','Delta']),
  [['Alpha','Beta'],['Gamma'],['Delta']]);
 assert.deepEqual(secoes.map(s=>s.pagina),[1,2,3]);
});

test('marcador: casamento só na página vizinha anterior confirma',async()=>{
 const doc={numPages:4,getOutline:async()=>['Alpha','Beta','Gamma'].map((title,i)=>({title,dest:[i+1],items:[]}))};
 const secoes=await lerMarcadores(doc,[['Alpha'],['Beta'],['Gamma'],['Delta']]);
 assert.deepEqual(secoes.map(s=>s.pagina),[2,3,4]);
});

test('marcador: títulos com ponto literal confirmados nas três páginas',async()=>{
 const secoes=await lerMarcadores(docDeTitulos(['Sec. 1','Sec. 2','Sec. 3']),
  [['Sec. 1'],['Sec. 2'],['Sec. 3']]);
 assert.deepEqual(secoes.map(s=>s.pagina),[1,2,3]);
});

test('marcador: ponto do título é literal, não qualquer caractere',async()=>{
 const secoes=await lerMarcadores(docDeTitulos(['Sec. 1','Sec. 2','Sec. 3']),
  [['Sec. 1'],['SecX 2'],['Sec. 3']]);
 assert.deepEqual(secoes,[]);
});

test('destinos: FitR e FitBH têm altura pela esquerda validada; girada sem esquerda fica sem altura',async()=>{
 const chamadas=[];
 const doc={numPages:4,
  getOutline:async()=>[
   {title:'Alpha',dest:[0,{name:'FitR'},10,20,700,30],items:[]},
   {title:'Antes',dest:[-1],items:[]},
   {title:'Beta',dest:[1,{name:'XYZ'},null,500,null],items:[]},
   {title:'  ',dest:[0],items:[{title:'Filho',dest:[1],items:[]}]},
   {title:'Gamma',dest:[2,{name:'FitBH'},100],items:[]},
   {title:'SemDestino',dest:null,items:[{title:'Orfao',dest:[2],items:[]}]},
   {title:'Fora',dest:[9],items:[{title:'Epsilon',dest:[3],items:[]}]},
   {title:'Zeta',dest:[3,{name:'FitH'},50],items:[]},
   {title:'Delta',dest:'quebrado',items:[]}],
  getDestination:async()=>{throw Error('destino quebrado');},
  getPage:async pagina=>{
   if(pagina===4)throw Error('página ilegível');
   return {getViewport:()=>({viewBox:[0,0,540,792],rotation:pagina===2?90:0,
    convertToViewportPoint:(x,y)=>{chamadas.push([pagina,x,y]);return[x,792-y];}})};
  }};
 const linhas=[['Alpha'],['Beta','Filho'],['Gamma','Orfao'],['Epsilon','Zeta']];
 const secoes=await lerMarcadores(doc,linhas);
 assert.deepEqual(secoes.map(s=>[s.titulo,s.pagina,s.nivel,Object.hasOwn(s,'y')?s.y:'sem-y']),
  [['Alpha',1,1,762],['Beta',2,1,'sem-y'],['Filho',2,2,'sem-y'],['Gamma',3,1,692],
   ['Orfao',3,1,'sem-y'],['Epsilon',4,1,'sem-y'],['Zeta',4,1,'sem-y']],
  'título em branco e destino inválido não entram; o filho do inválido fica no nível do pai ausente');
 assert.deepEqual(chamadas,[[1,10,30],[3,0,100]],
  'FitR converte pela esquerda do destino; FitBH pela borda do viewBox; girada sem esquerda nem converte');
});

test('lerSumario: sem outline não recusa; outline sem seção utilizável recusa',async()=>{
 const semOutline={numPages:1,getOutline:async()=>null,getPage:async()=>({getViewport:()=>({viewBox:[0,0,1,1],rotation:0,convertToViewportPoint:(x,y)=>[x,y]})})};
 assert.deepEqual(await lerSumario(semOutline,[['Alpha']]),{marcadores:[],marcadoresRecusados:false});
 const soBranco={numPages:1,getOutline:async()=>[{title:'  ',dest:[0],items:[]}],
  getPage:async()=>({getViewport:()=>({viewBox:[0,0,1,1],rotation:0,convertToViewportPoint:(x,y)=>[x,y]})})};
 assert.deepEqual(await lerSumario(soBranco,[['Alpha']]),{marcadores:[],marcadoresRecusados:true});
});
