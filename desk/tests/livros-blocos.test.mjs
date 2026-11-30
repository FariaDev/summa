import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {ajustarBlocos,indiceCorrigido,linhaDoCorte,remapearPonto} from '../src/livros/blocos-ajustes.mjs';
import {VERSAO_INDICE} from '../src/livros/indice-versao.mjs';
import leituraHost from '../src/livros/leitura-host.cjs';
import tutorLeitura from '../src/livros/tutor-leitura.cjs';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';

const bloco=(passo,tipo,y,linhas=[tipo])=>({
 pagina:1,passo,tipo,caixa:[20,y,140,linhas.length*12-2],texto:linhas.join('\n'),
 linhas:linhas.map((texto,i)=>({caixa:[20,y+i*12,140,10],texto})),
});
const [codigo,nota,resto]=[bloco(1,'codigo',40,['def buscar():','    meio = 50']),bloco(2,'nota',70),bloco(3,'codigo',90)];
const base=[codigo,nota,resto];
const op=(tipo,alvos,linha)=>({pagina:1,tipo,alvos,linha});
const passos=blocos=>blocos.map(b=>b.passo);
const lido=passo=>({pagina:1,passo});

test('junta as caixas sem misturar seus tipos e renumera os passos',()=>{
 const novos=ajustarBlocos(base,op('juntar',base));
 assert.deepEqual(passos(novos),[1,1,1]);
 assert.deepEqual(novos.map(b=>b.tipo),['codigo','nota','codigo']);
 assert.deepEqual(passos(base),[1,2,3]);
 assert.equal(ajustarBlocos(novos,op('juntar',novos)),novos);
});

test('juntar passos não consecutivos não cobre de novo um bloco lido entre eles',()=>{
 const novos=ajustarBlocos(base,op('juntar',[codigo,resto]));
 assert.deepEqual(passos(novos),[1,1,2]);
 assert.deepEqual(remapearPonto(lido(3),base,novos),lido(2));
});

test('a figura lida não revela a figura menor dentro dela após uma correção',()=>{
 const grande={...bloco(1,'figura',40),caixa:[20,40,140,30]};
 const pequena={...bloco(3,'figura',50),caixa:[30,50,40,10]};
 const antes=[grande,nota,pequena];
 const depois=ajustarBlocos(antes,op('tirar',[nota]));
 assert.deepEqual(passos(depois),[1,2]);
 assert.deepEqual(remapearPonto(lido(1),antes,depois),lido(1));
 assert.deepEqual(remapearPonto(lido(1),antes,ajustarBlocos(antes,op('tirar',[grande]))),lido(0));
});

test('separa antes da linha clicada, com as caixas e o recuo originais',()=>{
 assert.equal(linhaDoCorte(codigo,45),undefined);
 assert.equal(linhaDoCorte(nota,75),undefined);
 const linha=linhaDoCorte(codigo,58);
 const novos=ajustarBlocos(base,op('separar',[codigo],linha));
 assert.equal(linha,57);
 assert.deepEqual(passos(novos),[1,2,3,4]);
 assert.deepEqual(novos.slice(0,2).map(b=>b.texto),['def buscar():','    meio = 50']);
 assert.deepEqual(novos.slice(0,2).map(b=>b.caixa),codigo.linhas.map(l=>l.caixa));
 assert.deepEqual(remapearPonto(lido(1),base,novos),lido(2));
});

test('mantém todos os fragmentos lidos quando um deles conserva a caixa original',()=>{
 const linhas=[
  {texto:'primeira',caixa:[20,40,140,30]},
  {texto:'segunda',caixa:[20,60,60,10]},
 ];
 const original={...codigo,linhas,caixa:linhas[0].caixa};
 const antes=[original,resto];
 const depois=ajustarBlocos(antes,op('separar',[original],linhaDoCorte(original,65)));
 assert.deepEqual(passos(depois),[1,2,3]);
 assert.deepEqual(depois[0].caixa,original.caixa);
 assert.deepEqual(remapearPonto(lido(1),antes,depois),lido(2));
});

test('separa pela ordem das linhas quando alturas diferentes invertem seus centros',()=>{
 const linhas=[
  {texto:'primeira',caixa:[20,40,140,8]},
  {texto:'clicada',caixa:[20,48,140,24]},
  {texto:'última',caixa:[20,54,140,4]},
 ];
 const original={...codigo,linhas,caixa:[20,40,140,32]};
 const linha=linhaDoCorte(original,60);
 assert.equal(linha,60);
 const partes=ajustarBlocos([original],op('separar',[original],linha));
 assert.deepEqual(partes.map(b=>b.linhas),[linhas.slice(0,1),linhas.slice(1)]);
});

test('tira o bloco escolhido e mantém o último bloco lido que sobreviveu',()=>{
 const novos=ajustarBlocos(base,op('tirar',[nota]));
 assert.deepEqual(passos(novos),[1,2]);
 assert.deepEqual(novos.map(b=>b.tipo),['codigo','codigo']);
 assert.deepEqual(remapearPonto(lido(3),base,novos),lido(2));
 assert.deepEqual(remapearPonto(lido(2),base,novos),lido(1));
 assert.deepEqual(remapearPonto(lido(1),base,ajustarBlocos(base,op('tirar',[codigo]))),lido(0));
 assert.deepEqual(remapearPonto({pagina:2,passo:0},base,novos),{pagina:2,passo:0});
});

test('reaplica as operações após remontagem, sem afetar outra página',()=>{
 const outro={...nota,pagina:2,passo:1};
 const deslocar=([x,y,w,h])=>[x+1,y-1,w,h];
 const remontado=base.map(b=>({...b,caixa:deslocar(b.caixa),linhas:b.linhas.map(l=>({...l,caixa:deslocar(l.caixa)}))}));
 const juntar=op('juntar',base);
 const separar=op('separar',[codigo],linhaDoCorte(codigo,57));
 const indice={versao:3,blocos:[...remontado,outro],operacoes:[juntar,separar]};
 const novos=indiceCorrigido(indice).blocos;
 assert.deepEqual(passos(novos),[1,1,1,2,1]);
 assert.equal(novos[3].texto,'    meio = 50');
 assert.equal(novos[4],outro);
 assert.equal(indiceCorrigido({...indice,operacoes:[op('tirar',[{...nota,caixa:[0,400,70,10]}])]}).blocos.length,4);
 assert.deepEqual(remapearPonto(lido(3),base,indiceCorrigido({...indice,operacoes:[juntar]}).blocos),lido(1));
});

test('grava só as operações e refaz o índice antigo sem mudar o PDF ou o ponto lido',async t=>{
 const pasta=await fs.mkdtemp(path.join(os.tmpdir(),'livros-blocos-'));
 t.after(()=>fs.rm(pasta,{recursive:true,force:true}));
 const id='b'.repeat(64),dir=path.join(pasta,id),arquivo=path.join(dir,'livro.pdf'),indiceFile=path.join(dir,'indice.json');
 const pdf=gerarLivroPdf(),secoes=[{titulo:'Confirmado',pagina:1,nivel:1}];
 const indice={versao:VERSAO_INDICE-1,paginas:4,titulo:'Livro',secoes,origemSumario:'titulos',capitulos:1,blocos:base};
 await fs.mkdir(dir);
 await Promise.all([fs.writeFile(arquivo,pdf),fs.writeFile(indiceFile,JSON.stringify(indice))]);
 const leitor=leituraHost.criarLeituraHost(pasta);
 assert.throws(()=>leitor.corrigir(id,[op('juntar',base)]),/livro não aberto/);
 await leitor.abrir(id);
 leitor.salvar(id,{...lido(3),inverter:true});
 assert.throws(()=>leitor.corrigir(id,[op('invalida',base)]),/correção inválida/);
 assert.throws(()=>leitor.corrigir(id,[op('tirar',[{tipo:'nota',caixa:[0,400,50,50]}])]),/bloco não encontrado/);
 const salvo=leitor.corrigir(id,[op('juntar',base)]);
 assert.deepEqual(passos(salvo.indice.blocos),[1,1,1]);
 assert.equal(salvo.leitura.leuAte.passo,1);
 const noDisco=JSON.parse(await fs.readFile(indiceFile,'utf8'));
 assert.deepEqual(passos(noDisco.blocos),[1,2,3]);
 assert.deepEqual(noDisco.operacoes,[{pagina:1,tipo:'juntar',alvos:base.map(({tipo,caixa})=>({tipo,caixa}))}]);
 let remontagens=0;
 async function indexadorFalso(caminho){
  assert.equal(caminho,arquivo);
  remontagens++;
  return {indice:{...indice,versao:VERSAO_INDICE,secoes:[],blocos:[codigo,nota,{...resto,caixa:[21,89,140,10]}]}};
 }
 const atualizado=leituraHost.criarLeituraHost(pasta,indexadorFalso);
 const reaberto=await atualizado.abrir(id);
 assert.equal(reaberto.indice.versao,VERSAO_INDICE);
 assert.deepEqual(reaberto.indice.secoes,secoes);
 assert.deepEqual(passos(reaberto.indice.blocos),[1,1,1]);
 assert.equal(reaberto.leitura.leuAte.passo,1);
 assert.equal(reaberto.leitura.inverter,true);
 await atualizado.abrir(id);
 assert.equal(remontagens,1);
 assert.deepEqual(await fs.readFile(arquivo),pdf);
});

test('a correção publica o índice e o ponto juntos sem reescrever leitura.json',async t=>{
 const runtime=await fs.mkdtemp(path.join(os.tmpdir(),'livros-blocos-atomico-'));
 t.after(()=>fs.rm(runtime,{recursive:true,force:true}));
 const pasta=path.join(runtime,'livros'),id='c'.repeat(64),dir=path.join(pasta,id);
 const indiceFile=path.join(dir,'indice.json'),leituraFile=path.join(dir,'leitura.json');
 await fs.mkdir(dir,{recursive:true});
 await Promise.all([fs.writeFile(path.join(dir,'livro.pdf'),gerarLivroPdf()),
  fs.writeFile(indiceFile,JSON.stringify({versao:VERSAO_INDICE,paginas:1,secoes:[],blocos:base}))]);
 const leitor=leituraHost.criarLeituraHost(pasta);
 await leitor.abrir(id);
 leitor.salvar(id,lido(1));
 const leituraAntiga=await fs.readFile(leituraFile,'utf8');
 const renomear=fsSync.renameSync;
 function interromperSegundaGravacao(origem,destino){
  if(destino===leituraFile)throw Error('interrompido após publicar o índice');
  return renomear(origem,destino);
 }
 const falha=t.mock.method(fsSync,'renameSync',interromperSegundaGravacao);
 try{leitor.corrigir(id,[op('tirar',[codigo])]);}
 catch(error){assert.match(error.message,/interrompido após publicar o índice/);}
 finally{falha.mock.restore();}

 assert.equal(await fs.readFile(leituraFile,'utf8'),leituraAntiga);
 const novoLeitor=leituraHost.criarLeituraHost(pasta);
 const reaberto=await novoLeitor.abrir(id);
 assert.deepEqual(passos(reaberto.indice.blocos),[1,2]);
 assert.equal(reaberto.leitura.leuAte.passo,0,'não lê a nota usando a numeração antiga');
 assert.equal(leituraHost.resumoLeitura(dir,reaberto.indice).progresso,0);
 assert.deepEqual((await tutorLeitura.abrirIndiceTutor(runtime,id)).leuAte,lido(0));
 novoLeitor.salvar(id,lido(1));
 assert.deepEqual((await tutorLeitura.abrirIndiceTutor(runtime,id)).leuAte,lido(1));
 assert.equal(leituraHost.resumoLeitura(dir,reaberto.indice).progresso,.5);
});
