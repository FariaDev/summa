// @ts-check
'use strict';
const fs=require('node:fs/promises');
const {randomUUID}=require('node:crypto');
const path=require('node:path');
const {readJson,atomicWrite}=require('../../json-file.cjs');
const core=require('../generated/livros.core.js').default;
const {ajustarBlocos,indiceCorrigido,remapearPonto}=require('./blocos-ajustes.mjs');
const {VERSAO_INDICE}=require('./indice-versao.mjs');
const {abreCapitulo,derivarSecoes}=require('./secao-capitulo.mjs');

const ponto=(pagina,passo)=>({$:'Ponto',pagina,passo});
const numero=(n,min,max)=>Number.isSafeInteger(n)?Math.max(min,Math.min(max,n)):min;

/**
 * Menor passo lido numa página: a capa (página 1, a que a estante mostra) começa
 * lida, porque velar a capa e pedir Revelar para ver o título não ensina nada.
 * Num PDF de uma página só, essa página é o conteúdo e continua velada; num
 * artigo, a página 1 já traz o resumo e a introdução, então também continua
 * velada: sem isso a barra abria em 15/15 antes de o aluno ler (#520).
 * O leitor e o tutor partem daqui, para concordarem sobre o que já foi lido.
 * @param {number} pagina @param {number} total páginas do livro @param {Map<number,number>&{capa?:boolean}} passos passos por página
 * @returns {number}
 * @example pisoLido(1,300,new Map([[1,3]])); // 3
 */
function pisoLido(pagina,total,passos) {
 return pagina===1&&total>1&&passos.capa!==false?passos.get(1)||0:0;
}

/** Zoom do leitor: de 1 a 3, em centésimos; o resto volta a 1. @param {unknown} z */
function zoomValido(z) {
 return typeof z==='number'&&Number.isFinite(z)&&z>=1&&z<=3?Math.round(z*100)/100:1;
}

function normalizar(dados,total,passos) {
 const pagina=numero(dados?.pagina,1,total);
 const pgLida=numero(dados?.leuAte?.pagina,1,total),maximo=passos.get(pgLida)||0;
 return {pagina,leuAte:ponto(pgLida,numero(dados?.leuAte?.passo,pisoLido(pgLida,total,passos),maximo)),
  inverter:dados?.inverter===true,largura:dados?.largura===true,zoom:zoomValido(dados?.zoom),texto:dados?.texto===true,ativa:dados?.ativa!==false};
}

/* Capa: a página 1 sem parágrafo de texto corrido. Título, autor e edição são
   linhas curtas; um artigo abre com o resumo, de centenas de caracteres. */
const PARAGRAFO_DE_CORPO=160;
const temCorpo=b=>b.pagina===1&&b.tipo==='texto'&&(b.texto||'').length>=PARAGRAFO_DE_CORPO;

/** @param {{blocos:Array<{pagina:number,passo:number,tipo?:string,texto?:string}>}} indice */
function passosPorPagina(indice) {
 const passos=Object.assign(new Map(),{capa:!indice.blocos.some(temCorpo)});
 for(const b of indice.blocos)passos.set(b.pagina,Math.max(passos.get(b.pagina)||0,b.passo));
 return passos;
}

function operacaoValida(op,pagina){
 return op?.pagina===pagina&&Array.isArray(op.alvos)&&op.alvos.every(alvo=>
  typeof alvo?.tipo==='string'&&Array.isArray(alvo.caixa)&&alvo.caixa.length===4&&alvo.caixa.every(Number.isFinite))&&
  (op.tipo==='juntar'?op.alvos.length>=2:op.tipo==='tirar'?op.alvos.length>=1:
   op.tipo==='separar'&&op.alvos.length===1&&Number.isFinite(op.linha));
}

function prepararLivro(dir,base){
 const derivado=derivarSecoes(base),indice=derivarSecoes(indiceCorrigido(derivado));
 return {indice,base:derivado,dir,file:path.join(dir,'leitura.json'),total:indice.paginas,passos:passosPorPagina(indice)};
}

/**
 * Escolhe o ponto gravado para esta revisão ou o ponto publicado com o índice.
 * @param {string} dir @param {{leituraBase?:{revisao:string}}} indice
 * @example const leitura=lerLeitura(dir,indice);
 */
function lerLeitura(dir,indice){
 const dados=readJson(path.join(dir,'leitura.json'));
 return dados?.revisao===indice.leituraBase?.revisao?dados:indice.leituraBase;
}

function guardarIndice(livro,base){
 const novo=prepararLivro(livro.dir,base);
 const leitura=normalizar(lerLeitura(livro.dir,livro.base),livro.total,livro.passos);
 const {pagina,passo}=remapearPonto(leitura.leuAte,livro.indice.blocos,novo.indice.blocos);
 const leituraBase={...leitura,leuAte:{pagina,passo},revisao:randomUUID()};
 novo.base={...novo.base,leituraBase};
 novo.indice={...novo.indice,leituraBase};
 atomicWrite(path.join(livro.dir,'indice.json'),JSON.stringify(novo.base)+'\n');
 return novo;
}

function indiceRemontado(anterior,gerado){
 const sumario=anterior.origemSumario==='titulos'
  ?{secoes:anterior.secoes,origemSumario:anterior.origemSumario}:null;
 return derivarSecoes({...gerado,...sumario,titulo:anterior.titulo,operacoes:anterior.operacoes});
}

/**
 * Resume o cursor aberto e a fração dos passos já lidos.
 * @param {string} dir @param {{paginas:number,blocos:Array<{pagina:number,passo:number}>,secoes:Array<{pagina:number,nivel:number,titulo:string}>,leituraBase?:{revisao:string}}} indice
 * @example resumoLeitura(pastaDoLivro,indice);
 */
function resumoLeitura(dir,indice) {
 const passos=passosPorPagina(indice);
 const {pagina,leuAte}=normalizar(lerLeitura(dir,indice),indice.paginas,passos);
 let total=0,lidos=leuAte.passo,capitulo=0,secao='';
 for(const [p,n] of passos){
  total+=n;
  if(p<leuAte.pagina)lidos+=n;
 }
 for(const s of [...indice.secoes].sort((a,b)=>a.pagina-b.pagina)){
  if(s.pagina>pagina)break;
  if(abreCapitulo(s))capitulo++;
  else if(s.nivel===1&&s.titulo)capitulo=0;
  secao=s.titulo;
 }
 return {progresso:total?lidos/total:0,capitulo,secao};
}

/**
 * Abre somente livros importados; salva o cursor e o ponto máximo por livro.
 * @param {string} pasta pasta de livros do runtime
 * @param {Function} [indexar] reconstrói o índice de uma versão anterior
 * @example const leitor=criarLeituraHost(path.join(runtime,'livros'));
 */
function criarLeituraHost(pasta,indexar) {
 const abertos=new Map();
 async function abrir(id) {
  if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id))throw Error('livros: id inválido');
  const dir=path.join(pasta,id),arquivo=path.join(dir,'livro.pdf'),indiceFile=path.join(dir,'indice.json');
  if(!(await fs.lstat(dir)).isDirectory()||!(await fs.lstat(arquivo)).isFile()||!(await fs.lstat(indiceFile)).isFile())throw Error('livros: livro inválido');
  const [pdf,json]=await Promise.all([fs.readFile(arquivo),fs.readFile(indiceFile,'utf8')]);
  let livro=prepararLivro(dir,JSON.parse(json));
  if(indexar&&livro.base.versao<VERSAO_INDICE){
   const {indice}=await indexar(arquivo,()=>{});
   livro=guardarIndice(livro,indiceRemontado(livro.base,indice));
  }
  abertos.set(id,livro);
  return {pdf,indice:livro.indice,leitura:normalizar(lerLeitura(dir,livro.base),livro.total,livro.passos)};
 }
 function salvar(id,dados) {
  const livro=abertos.get(id);
  if(!livro)throw Error('livros: livro não aberto');
  const {dir,file,total,passos,base}=livro,anterior=normalizar(lerLeitura(dir,base),total,passos);
  const novo=normalizar(dados,total,passos);
  const exibido=core.pontoDoChip(ponto(novo.pagina,numero(dados?.passo,0,passos.get(novo.pagina)||0)));
  const leuAte=exibido.passo?core.avancar(anterior.leuAte,exibido):anterior.leuAte;
  const leitura={pagina:novo.pagina,leuAte:{pagina:leuAte.pagina,passo:leuAte.passo},inverter:novo.inverter,largura:novo.largura,zoom:novo.zoom,texto:novo.texto,ativa:novo.ativa};
  atomicWrite(file,JSON.stringify({...leitura,revisao:base.leituraBase?.revisao})+'\n');
  return leitura;
 }
 function corrigir(id,ops){
  const livro=abertos.get(id);
  if(!livro)throw Error('livros: livro não aberto');
  const pagina=ops?.[0]?.pagina;
  if(!Array.isArray(ops)||!Number.isSafeInteger(pagina)||pagina<1||pagina>livro.total)
   throw Error('livros: correção inválida');
  let blocos=livro.indice.blocos.filter(b=>b.pagina===pagina);
  const operacoes=[];
  for(const op of ops){
   if(!operacaoValida(op,pagina))throw Error('livros: correção inválida');
   const limpa={pagina,tipo:op.tipo,alvos:op.alvos.map(({tipo,caixa})=>({tipo,caixa})),
    ...(op.tipo==='separar'?{linha:op.linha}:{})};
   const novos=ajustarBlocos(blocos,limpa);
   if(novos===blocos)throw Error('livros: bloco não encontrado');
   operacoes.push(limpa);blocos=novos;
  }
  const novo=guardarIndice(livro,{...livro.base,operacoes:[...(livro.base.operacoes||[]),...operacoes]});
  abertos.set(id,novo);
  return {indice:novo.indice,leitura:normalizar(novo.base.leituraBase,novo.total,novo.passos)};
 }
 /* As marcas (#346) leem o índice corrigido e o ponto lido do livro aberto. */
 function estado(id){
  const livro=abertos.get(id);
  if(!livro)throw Error('livros: livro não aberto');
  const {leuAte}=normalizar(lerLeitura(livro.dir,livro.base),livro.total,livro.passos);
  return {dir:livro.dir,indice:livro.indice,leuAte};
 }
 return {abrir,salvar,corrigir,estado};
}
module.exports={criarLeituraHost,lerLeitura,resumoLeitura,pisoLido,passosPorPagina};
