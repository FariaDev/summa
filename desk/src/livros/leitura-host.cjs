// @ts-check
'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {readJson,atomicWrite}=require('../../json-file.cjs');
const core=require('../generated/livros.core.js').default;

const ponto=(pagina,passo)=>({$:'Ponto',pagina,passo});
const numero=(n,min,max)=>Number.isSafeInteger(n)?Math.max(min,Math.min(max,n)):min;

function normalizar(dados,total,passos) {
 const pagina=numero(dados?.pagina,1,total);
 const pgLida=numero(dados?.leuAte?.pagina,1,total);
 return {pagina,leuAte:ponto(pgLida,numero(dados?.leuAte?.passo,0,passos.get(pgLida)||0)),
  inverter:dados?.inverter===true,ativa:dados?.ativa!==false};
}

function passosPorPagina(indice) {
 const passos=new Map();
 for(const b of indice.blocos)passos.set(b.pagina,Math.max(passos.get(b.pagina)||0,b.passo));
 return passos;
}

/**
 * Resume o cursor aberto e a fração dos passos já lidos.
 * @param {string} dir @param {{paginas:number,blocos:Array<{pagina:number,passo:number}>,secoes:Array<{pagina:number,nivel:number,titulo:string}>}} indice
 * @example resumoLeitura(pastaDoLivro,indice);
 */
function resumoLeitura(dir,indice) {
 const passos=passosPorPagina(indice);
 const {pagina,leuAte}=normalizar(readJson(path.join(dir,'leitura.json')),indice.paginas,passos);
 let total=0,lidos=leuAte.passo,capitulo=0,secao='';
 for(const [p,n] of passos){
  total+=n;
  if(p<leuAte.pagina)lidos+=n;
 }
 for(const s of [...indice.secoes].sort((a,b)=>a.pagina-b.pagina)){
  if(s.pagina>pagina)break;
  if(s.nivel===1)capitulo++;
  if(capitulo)secao=s.titulo;
 }
 return {progresso:total?lidos/total:0,capitulo,secao};
}

/**
 * Abre somente livros importados; salva o cursor e o ponto máximo por livro.
 * @param {string} pasta pasta de livros do runtime
 * @example const leitor=criarLeituraHost(path.join(runtime,'livros'));
 */
function criarLeituraHost(pasta) {
 const abertos=new Map();
 async function abrir(id) {
  if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id))throw Error('livros: id inválido');
  const dir=path.join(pasta,id),arquivo=path.join(dir,'livro.pdf'),indiceFile=path.join(dir,'indice.json');
  if(!(await fs.lstat(dir)).isDirectory()||!(await fs.lstat(arquivo)).isFile()||!(await fs.lstat(indiceFile)).isFile())throw Error('livros: livro inválido');
  const [pdf,json]=await Promise.all([fs.readFile(arquivo),fs.readFile(indiceFile,'utf8')]);
  const indice=JSON.parse(json),passos=passosPorPagina(indice),total=indice.paginas;
  const file=path.join(dir,'leitura.json');
  abertos.set(id,{file,total,passos});
  return {pdf,indice,leitura:normalizar(readJson(file),total,passos)};
 }
 function salvar(id,dados) {
  const livro=abertos.get(id);
  if(!livro)throw Error('livros: livro não aberto');
  const {file,total,passos}=livro,anterior=normalizar(readJson(file),total,passos);
  const novo=normalizar(dados,total,passos);
  const exibido=core.pontoDoChip(ponto(novo.pagina,numero(dados?.passo,0,passos.get(novo.pagina)||0)));
  const leuAte=exibido.passo?core.avancar(anterior.leuAte,exibido):anterior.leuAte;
  const leitura={pagina:novo.pagina,leuAte:{pagina:leuAte.pagina,passo:leuAte.passo},inverter:novo.inverter,ativa:novo.ativa};
  atomicWrite(file,JSON.stringify(leitura)+'\n');
  return leitura;
 }
 return {abrir,salvar};
}
module.exports={criarLeituraHost,resumoLeitura};
