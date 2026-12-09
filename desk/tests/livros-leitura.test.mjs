import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {blocosPorPagina,trilha,pontoExibido,ateFimDaTela,paginaDoQuiz} from '../src/livros/leitura-dados.mjs';
import leituraHost from '../src/livros/leitura-host.cjs';
import tutorLeitura from '../src/livros/tutor-leitura.cjs';
import {pareceFormula} from '../src/livros/leitura-texto.mjs';
import {corrido,juntarLinhas} from '../src/livros/hifenizacao.mjs';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';

const blocos=[{pagina:1,passo:1},{pagina:1,passo:1},{pagina:2,passo:1},{pagina:2,passo:2}];

test('seções pesam passos distintos e enchem a tela sem ultrapassar o próximo passo',()=>{
 assert.deepEqual([...blocosPorPagina(blocos).values()].map(b=>b.length),[2,2]);
 const secoes=trilha({secoes:[{titulo:'Capítulo',pagina:1,nivel:1},{titulo:'Subseção',pagina:2,nivel:2}],paginas:2},[0,1,3]);
 assert.deepEqual(secoes.map(({capitulo,inicio,total})=>[capitulo,inicio,total]),[[1,0,1],[1,1,2]]);
 assert.equal(ateFimDaTela([20,50,160],1,100),2);
 assert.equal(ateFimDaTela([20,50,160],2,100),3);
 assert.deepEqual(pontoExibido(1,2),{pagina:1,passo:2});
});

test('gabarito e fim de livro não abrem capítulo nem quiz (#581)',()=>{
 const secoes=trilha({paginas:7,secoes:[
  {titulo:'Chapter 1',pagina:1,nivel:1},
  {titulo:'Arrays',pagina:2,nivel:2},
  {titulo:'Respostas a perguntas frequentes',pagina:3,nivel:1},
  {titulo:'Answer sets',pagina:4,nivel:1},
  {titulo:'Answers to exercises',pagina:5,nivel:1},
  {titulo:'Credits',pagina:7,nivel:1},
 ]},[0,1,2,3,4,6,7,8]);
 assert.deepEqual(secoes.map(({titulo,capitulo,eCapitulo})=>[titulo,capitulo,eCapitulo]),[
  ['Chapter 1',1,true],
  ['Arrays',1,false],
  ['Respostas a perguntas frequentes',2,true],
  ['Answer sets',3,true],
  ['Answers to exercises',0,false],
  ['Credits',0,false],
 ]);
 assert.equal(paginaDoQuiz(secoes[4],secoes),0,'gabarito não tem quiz');
 assert.equal(paginaDoQuiz(secoes[2],secoes),3,'capítulo comum de FAQ continua com quiz');
});

/* #660: seção de conteúdo de nível ≥2 antes do primeiro capítulo tem
   capitulo 0 pelo contador, mas não é gabarito — o motivo, não o zero, decide. */
test('seção antes do primeiro capítulo continua com quiz (#660)',()=>{
 const secoes=trilha({paginas:3,secoes:[
  {titulo:'Preface notes',pagina:1,nivel:2},
  {titulo:'Introduction',pagina:2,nivel:1},
 ]},[0,5,9,12]);
 assert.equal(secoes[0].capitulo,0);
 assert.equal(secoes[0].semQuiz,false,'conteúdo pré-capítulo não é gabarito');
 assert.equal(paginaDoQuiz(secoes[0],secoes),1,'quiz no fim da seção prévia');
 assert.equal(paginaDoQuiz(secoes[1],secoes),2);
});

test('o quiz só pula a capa sintética quando há uma seção real depois (#519)',()=>{
 const semSecoes=trilha({secoes:[],paginas:1},[0,1]);
 assert.equal(semSecoes.length,1);
 assert.equal(paginaDoQuiz(semSecoes[0],semSecoes),1,'livro sem seções mantém o quiz na página 1');
 const comSecao=trilha({secoes:[{titulo:'Capítulo',pagina:2,nivel:1}],paginas:2},[0,1,2]);
 assert.equal(paginaDoQuiz(comSecao[0],comSecao),0,'a capa sintética não gera quiz');
 assert.equal(paginaDoQuiz(comSecao[1],comSecao),2,'a seção real gera');
});

test('salva cursor, preferências e máximo sem recuar na mesma página nem ao voltar',async t=>{
 const pasta=await fs.mkdtemp(path.join(os.tmpdir(),'livros-leitura-'));
 t.after(()=>fs.rm(pasta,{recursive:true,force:true}));
 const id='a'.repeat(64),dir=path.join(pasta,id);
 await fs.mkdir(dir);
 const pdf=gerarLivroPdf();
 await fs.writeFile(path.join(dir,'livro.pdf'),pdf);
 await fs.writeFile(path.join(dir,'indice.json'),JSON.stringify({paginas:4,blocos}));
 const indice={paginas:4,blocos,secoes:[{pagina:1,nivel:1,titulo:'Um'},{pagina:2,nivel:1,titulo:'Dois'}]};
 /* A capa já conta como lida: 1 dos 3 passos. */
 assert.deepEqual(leituraHost.resumoLeitura(dir,indice),{progresso:1/3,capitulo:1,secao:'Um'});
 const leitor=leituraHost.criarLeituraHost(pasta);
 await assert.rejects(()=>leitor.abrir('../livro'),/id inválido/);
 assert.throws(()=>leitor.salvar(id,{}),/livro não aberto/);
 const aberto=await leitor.abrir(id);
 assert.deepEqual(aberto.pdf,pdf);
 assert.deepEqual(aberto.leitura.leuAte,{$:'Ponto',pagina:1,passo:1},'livro novo abre com a capa revelada');
 leitor.salvar(id,{pagina:2,passo:1});
 assert.deepEqual(leituraHost.resumoLeitura(dir,indice),{progresso:2/3,capitulo:2,secao:'Dois'});
 leitor.salvar(id,{pagina:2,passo:2});
 leitor.salvar(id,{pagina:2,passo:1});
 leitor.salvar(id,{pagina:3,passo:0});
 const salvo=leitor.salvar(id,{pagina:1,passo:100,inverter:true,largura:true,zoom:1.5,texto:true,ativa:false});
 assert.deepEqual(salvo,{pagina:1,leuAte:{pagina:2,passo:2},inverter:true,largura:true,zoom:1.5,texto:true,ativa:false});
 assert.deepEqual(leituraHost.resumoLeitura(dir,indice),{progresso:1,capitulo:1,secao:'Um'});
 const reiniciado=await leituraHost.criarLeituraHost(pasta).abrir(id);
 assert.equal(reiniciado.leitura.pagina,1);
 assert.equal(reiniciado.leitura.leuAte.passo,2);
 assert.equal(reiniciado.leitura.inverter,true);
 assert.equal(reiniciado.leitura.largura,true);
 assert.equal(reiniciado.leitura.zoom,1.5);
 assert.equal(reiniciado.leitura.texto,true,'o modo texto volta como ficou');
 assert.equal(leitor.salvar(id,{pagina:1,zoom:99}).zoom,1,'zoom fora de 1–3 volta a 100%');
 assert.equal(leitor.salvar(id,{pagina:1,zoom:1.5}).zoom,1.5);
});

test('o gabarito fica sem capítulo no resumo; índice antigo recalcula capítulos e respostas (#581)',async t=>{
 const runtime=await fs.mkdtemp(path.join(os.tmpdir(),'livros-gabarito-'));
 t.after(()=>fs.rm(runtime,{recursive:true,force:true}));
 const pasta=path.join(runtime,'livros'),id='e'.repeat(64),dir=path.join(pasta,id);
 await fs.mkdir(dir,{recursive:true});
 await fs.writeFile(path.join(dir,'livro.pdf'),gerarLivroPdf({paginas:6}));
 const secoes=[{pagina:2,titulo:'Chapter 1',nivel:1},{pagina:5,titulo:'Answers to exercises',nivel:1},
  {pagina:6,titulo:'Credits',nivel:1}];
 await fs.writeFile(path.join(dir,'leitura.json'),JSON.stringify({pagina:5,leuAte:{pagina:5,passo:1}}));
 await fs.writeFile(path.join(dir,'indice.json'),JSON.stringify({versao:1,paginas:6,secoes,capitulos:3,
  paginasRespostas:[5],blocos:[{pagina:2,passo:1},{pagina:5,passo:1},{pagina:6,passo:1}]}));
 const resumo=leituraHost.resumoLeitura(dir,{paginas:6,secoes,blocos:[]});
 assert.deepEqual({capitulo:resumo.capitulo,secao:resumo.secao},{capitulo:0,secao:'Answers to exercises'});
 const {indice}=await leituraHost.criarLeituraHost(pasta).abrir(id);
 assert.equal(indice.capitulos,1,'só o capítulo de verdade conta');
 assert.deepEqual(indice.paginasRespostas,[5,6],'as páginas de resposta e fim de livro também são derivadas das seções');
});

test('a capa começa lida para o leitor e o tutor; outra página salva e um PDF de uma página não mudam',async t=>{
 const runtime=await fs.mkdtemp(path.join(os.tmpdir(),'livros-capa-'));
 t.after(()=>fs.rm(runtime,{recursive:true,force:true}));
 const pasta=path.join(runtime,'livros');
 async function livro(id,paginas,blocosDoLivro,leitura){
  const dir=path.join(pasta,id);
  await fs.mkdir(dir,{recursive:true});
  await fs.writeFile(path.join(dir,'livro.pdf'),gerarLivroPdf());
  await fs.writeFile(path.join(dir,'indice.json'),JSON.stringify({paginas,blocos:blocosDoLivro}));
  await fs.writeFile(path.join(dir,'leitura.json'),JSON.stringify(leitura));
  return [(await leituraHost.criarLeituraHost(pasta).abrir(id)).leitura.leuAte,(await tutorLeitura.abrirIndiceTutor(runtime,id)).leuAte];
 }
 const capa=[{pagina:1,passo:1},{pagina:1,passo:2},{pagina:2,passo:1}];
 const [leitor,tutor]=await livro('b'.repeat(64),2,capa,{pagina:1,leuAte:{pagina:1,passo:0}});
 assert.deepEqual(leitor,{$:'Ponto',pagina:1,passo:2});
 assert.deepEqual(tutor,{pagina:1,passo:2},'o tutor concorda com o leitor sobre a capa lida');
 const [adiante]=await livro('c'.repeat(64),2,capa,{pagina:2,leuAte:{pagina:2,passo:0}});
 assert.deepEqual(adiante,{$:'Ponto',pagina:2,passo:0});
 const [folhaUnica,tutorFolha]=await livro('d'.repeat(64),1,[{pagina:1,passo:1}],{pagina:1,leuAte:{pagina:1,passo:0}});
 assert.deepEqual([folhaUnica.passo,tutorFolha.passo],[0,0],'num PDF de uma página, a página é conteúdo e continua velada');
});

test('modo texto: fórmula e texto picado vão como recorte; prosa vai como texto',()=>{
 assert.equal(pareceFormula('f ( x ) = ∑ n i =1 x 2'),true);
 assert.equal(pareceFormula('( 3.1 ) 2 + 4 = 6'),true,'poucas letras');
 assert.equal(pareceFormula('A atenção pondera cada posição pela similaridade entre consulta e chave.'),false);
 assert.equal(pareceFormula('Seja x ∈ A um ponto qualquer do conjunto, então vale a propriedade descrita no teorema anterior, para todo elemento do domínio considerado aqui.'),false,'prosa longa com um símbolo é texto');
 assert.equal(pareceFormula('   '),false);
 assert.equal(pareceFormula('with β ∈ [0, 1). When β = 0 this is plain gradient'),false,'símbolo no meio da prosa');
 assert.equal(pareceFormula('β* = ( (√κ − 1) / (√κ + 1) )²'),true);
 assert.equal(corrido('statistically sig- nificant'),'statistically significant','a palavra partida no fim da linha volta inteira, sem o hífen de quebra (#518)');
 assert.equal(corrido('a well- known result'),'a well-known result','prefixo que o idioma escreve com hífen mantém o hífen');
 /* #660: `ex-` fica na lista de hífen permanente — custo aceito nos dois lados
    e fixado aqui: composto com ex- preserva, palavra comum partida após ex-
    (ex-amples) paga o hífen junto. Desempate pela palavra seguinte exigiria
    dicionário; sem ele, os dois custos são raros e só cosméticos no texto. */
 assert.equal(corrido('a ex- husband arrived'),'a ex-husband arrived','composto com ex- mantém o hífen');
 assert.equal(corrido('for ex- amples see'),'for ex-amples see','custo aceito: partida comum após ex- fica com hífen (#660)');
 assert.equal(corrido('A - B'),'A - B');
});

test('parágrafo une a palavra partida no fim da linha e só ela (#518)',()=>{
 assert.equal(juntarLinhas(['other illus-','trations in the paper']),'other illustrations in the paper');
 assert.equal(juntarLinhas(['for fur-','ther reading; non-','linear terms']),'for further reading; non-linear terms');
 assert.equal(juntarLinhas(['the high-','lights of the paper']),'the highlights of the paper','"high" também abre palavra comum (highlights), não só composto');
 assert.equal(juntarLinhas(['see Fig.','3 and the end-','To-end result']),'see Fig. 3 and the end- To-end result','próxima linha em maiúscula não é continuação');
});

test('propriedade: a capa de um livro novo começa lida sem revelar conteúdo (#331)',async t=>{
 const runtime=await fs.mkdtemp(path.join(os.tmpdir(),'livros-capa-prop-'));
 t.after(()=>fs.rm(runtime,{recursive:true,force:true}));
 const pasta=path.join(runtime,'livros'),leitor=leituraHost.criarLeituraHost(pasta);
 const pdf=gerarLivroPdf();
 for(const paginas of [1,2,5]){
  for(let capa=1;capa<=6;capa++){
   const id=(paginas*10+capa).toString(16).padStart(64,'0'),dir=path.join(pasta,id);
   const blocosDoLivro=Array.from({length:capa},(_,i)=>({pagina:1,passo:i+1}));
   if(paginas>1)blocosDoLivro.push({pagina:2,passo:capa+1});
   await fs.mkdir(dir,{recursive:true});
   await fs.writeFile(path.join(dir,'livro.pdf'),pdf);
   await fs.writeFile(path.join(dir,'indice.json'),JSON.stringify({paginas,blocos:blocosDoLivro}));
   const {leitura}=await leitor.abrir(id);
   const tutor=await tutorLeitura.abrirIndiceTutor(runtime,id);
   const passo=paginas===1?0:capa;
   assert.deepEqual(leitura.leuAte,{$:'Ponto',pagina:1,passo},`páginas=${paginas}, passos da capa=${capa}`);
   assert.deepEqual(tutor.leuAte,{pagina:1,passo});
  }
 }
});
