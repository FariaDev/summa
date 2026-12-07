import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {ACERVO,gerarArtigoComListaCurta,gerarArtigoDuasColunas,gerarLivroEscaneado} from './fixtures/acervo-pdf.mjs';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {indexarNoNode} from './fixtures/indice-node.mjs';
import {extrairLinhas} from '../src/livros/indice-linhas.mjs';
import {eSecaoDeArtigo,tipoLinha} from '../src/livros/indice-tipos.mjs';
import {agruparParagrafos} from '../src/livros/indice-paragrafos.mjs';

const require=createRequire(import.meta.url);
const {passosPorPagina,pisoLido}=require('../src/livros/leitura-host.cjs');

/* O acervo é o material que o livro sintético comportado nunca foi: cada caso
   passa pelo indexador de verdade (pdf.js), sem texto de linha inventado. */

test('o acervo declara o que cada arquivo prova e gera bytes de PDF',()=>{
 assert.deepEqual(ACERVO.map(a=>a.id),['artigo-duas-colunas','artigo-lista-curta','livro-escaneado']);
 for(const caso of ACERVO){
  assert.ok(caso.prova.length>10,caso.id+': diz o que prova');
  assert.equal(caso.gerar().subarray(0,5).toString(),'%PDF-',caso.id);
 }
});

test('artigo em duas colunas: o índice traz só as seções reais (#517)',async()=>{
 const {indice}=await indexarNoNode(gerarArtigoDuasColunas());
 assert.equal(indice.origemSumario,'titulos');
 assert.deepEqual(indice.secoes.map(s=>s.titulo),['A Practical Method for Reading Papers','Abstract','1. Introduction',
  '2. The three-pass approach','2.1 The first pass','2.2 The second pass','2.3 The third pass','3. Doing a literature survey','References']);
 assert.deepEqual(indice.secoes.map(s=>s.pagina),[1,1,1,1,1,1,2,2,2]);
});

test('artigo em duas colunas: item de lista é texto, não título, e o hífen de fim de linha some (#518)',async()=>{
 const {indice}=await indexarNoNode(gerarArtigoDuasColunas());
 const titulos=indice.blocos.filter(b=>b.tipo==='titulo').map(b=>b.texto);
 assert.ok(!titulos.some(t=>/^\d\. (Look|Remember|Check|Carefully|Read|Glance|Go)/.test(t)),'item de lista não vira título: '+titulos.join(' | '));
 assert.ok(titulos.every(t=>!/[-,]$/.test(t)),'título não termina em hífen nem vírgula');
 const itens=indice.blocos.filter(b=>/^[1-5]\. (?:Carefully|Read|Glance|Look|Remember|Check|Go)/.test(b.texto));
 assert.equal(itens.length,10,'cada item da lista é um bloco de texto, com seu passo');
 assert.ok(itens.every(b=>b.tipo==='texto'));
 const corpo=indice.blocos.map(b=>b.texto).join('\n');
 assert.match(corpo,/illustrations in the paper/);
 assert.match(corpo,/for further reading/);
 assert.doesNotMatch(corpo,/illus-|fur-|sig-/);
});

test('artigo: a página 1 não é capa, então o progresso abre em zero (#520)',async()=>{
 const {indice}=await indexarNoNode(gerarArtigoDuasColunas());
 const passos=passosPorPagina(indice);
 assert.equal(passos.capa,false);
 assert.equal(pisoLido(1,indice.paginas,passos),0,'nada lido antes do primeiro passo');
});

test('livro com capa: a página 1 continua começando lida (#331)',async()=>{
 const {indice}=await indexarNoNode(gerarLivroPdf({paginas:6}));
 const passos=passosPorPagina(indice);
 assert.equal(passos.capa,true);
 assert.equal(pisoLido(1,indice.paginas,passos),passos.get(1));
});

test('livro escaneado: sem texto não há capítulo inventado',async()=>{
 const {indice}=await indexarNoNode(gerarLivroEscaneado(4));
 assert.deepEqual(indice.secoes,[]);
 assert.equal(indice.origemSumario,null);
 assert.deepEqual(indice.semTexto,[1,2,3,4]);
});

test('artigo com lista curta: item não vira capítulo nem desalinha as seções (#517)',async()=>{
 const {indice}=await indexarNoNode(gerarArtigoComListaCurta());
 assert.deepEqual(indice.secoes.map(s=>s.titulo),['1. Introduction','2. Method','2.1 A subsection','References']);
 const titulos=indice.blocos.filter(b=>b.tipo==='titulo').map(b=>b.texto);
 assert.ok(!titulos.some(t=>/^3\. Read the conclusions$/.test(t)),'item curto não é título: '+titulos.join(' | '));
 assert.ok(indice.blocos.some(b=>b.tipo==='texto'&&/^3\. Read the conclusions$/.test(b.texto)),'item curto é texto');
});

test('corpo e título de outra coluna na mesma base não viram um título só (#517)',()=>{
 const viewport={height:792,scale:1,convertToViewportPoint:(x,y)=>[x,792-y]};
 const styles={f:{fontFamily:'serif',ascent:.7}};
 const item=(str,x,corpo,width)=>({str,width,fontName:'f',transform:[corpo,0,0,corpo,x,700]});
 const {linhas}=extrairLinhas({items:[
  item('of this pass, you should be able to reconstruct the entire',54,9,239),
  item('7. ACKNOWLEDGMENTS',317,12,140)
 ],styles},viewport);
 assert.equal(linhas.length,2,'duas colunas, duas linhas: '+linhas.map(l=>l.texto).join(' | '));
 assert.equal(linhas[1].texto,'7. ACKNOWLEDGMENTS');
});

test('linha numerada que a frase continua embaixo não é seção; seção de verdade continua sendo',()=>{
 const caixa=[0,0,200,9.5];
 const linha=texto=>({mono:false,corpo:9.5,caixa,texto});
 assert.equal(tipoLinha(linha('2. Read the section headings'),9.5,true),'texto');
 assert.equal(tipoLinha(linha('2. The three-pass approach'),9.5,false),'titulo');
 for(const aberta of ['1. Look carefully at the figures and other illus-','4. Glance over the references, mentally ticking off the','3. Check the results,'])assert.equal(eSecaoDeArtigo(aberta),false,aberta);
 for(const fechada of ['1. Introduction','2.3 The third pass','IV. RESULTS','References'])assert.equal(eSecaoDeArtigo(fechada),true,fechada);
});

test('item de lista abre parágrafo quando a frase de cima fechou; número no meio da frase não',()=>{
 const em=(texto,base)=>({texto,base,corpo:10,mono:false,caixa:[0,base-10,200,10]});
 const lista=agruparParagrafos([em('1. First item ends here.',100),em('2. Second item starts.',112),em('it wraps.',124)]);
 assert.deepEqual(lista.map(b=>b.texto),['1. First item ends here.','2. Second item starts. it wraps.']);
 const meio=agruparParagrafos([em('as shown in Section',100),em('3. The result follows',112),em('from the proof.',124)]);
 assert.equal(meio.length,1,'a linha de cima não fechou a frase');
});

test('item curto depois de linha aberta é texto, não título (#517)',()=>{
 const em=(texto,base)=>({texto,base,corpo:10,mono:false,caixa:[0,base-10,200,10]});
 const blocos=agruparParagrafos([em('The reader follows these steps:',100),em('1. Read the conclusions',114),em('Then stop.',132)]);
 assert.equal(blocos[1].tipo,'texto');
});
