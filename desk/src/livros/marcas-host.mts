import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {readJson,atomicWrite} from '../../json-file.cjs';
import core from '../generated/livros.core.js';

/* Marcas do leitor de Livros (#346): páginas marcadas e trechos guardados com
   nota, em `livros/<sha>/marcas.json`. O PDF nunca muda. O texto do trecho sai
   do índice do livro, aqui no host, e só de um ponto já lido: a lista nunca
   mostra o que ainda está sob a cortina. */

const TETO_TRECHOS=1000,TETO_TEXTO=4000,TETO_NOTA=2000;
const ID=/^[a-f0-9-]{36}$/;

export type PaginaMarcada={pagina:number};
export type Trecho={id:string,pagina:number,passo:number,texto:string,nota:string};
export type Marcas={paginas:PaginaMarcada[],trechos:Trecho[]};
type Ponto={pagina:number,passo:number};
type Livro={dir:string,indice:{paginas:number,blocos:Array<{pagina:number,passo:number,texto?:string}>},leuAte:Ponto};
type Operacao={tipo?:string,pagina?:number,passo?:number,marcar?:boolean,nota?:string,id?:string};

const inteiro=(n:unknown,min:number,max:number):n is number=>Number.isSafeInteger(n)&&(n as number)>=min&&(n as number)<=max;
const corte=(valor:unknown,teto:number):string=>typeof valor==='string'?valor.trim().slice(0,teto):'';
const ordem=(a:{pagina:number,passo?:number},b:{pagina:number,passo?:number}):number=>a.pagina-b.pagina||(a.passo||0)-(b.passo||0);

/**
 * Saneia o arquivo lido: entradas fora do livro ou mal formadas saem.
 * @example sanearMarcas({paginas:[{pagina:3}]},10); // {paginas:[{pagina:3}],trechos:[]}
 */
export function sanearMarcas(dados:any,total:number):Marcas{
 const vistas=new Set<number>();
 const paginas=(Array.isArray(dados?.paginas)?dados.paginas:[])
  .filter(p=>inteiro(p?.pagina,1,total)&&!vistas.has(p.pagina)&&vistas.add(p.pagina))
  .map(({pagina})=>({pagina})).sort(ordem);
 const trechos=(Array.isArray(dados?.trechos)?dados.trechos:[])
  .filter(x=>typeof x?.id==='string'&&ID.test(x.id)&&inteiro(x.pagina,1,total)&&inteiro(x.passo,1,1e6)&&corte(x.texto,TETO_TEXTO))
  .slice(0,TETO_TRECHOS)
  .map(x=>({id:x.id,pagina:x.pagina,passo:x.passo,texto:corte(x.texto,TETO_TEXTO),nota:corte(x.nota,TETO_NOTA)})).sort(ordem);
 return {paginas,trechos};
}

function textoDoPasso(indice:Livro['indice'],pagina:number,passo:number):string{
 return corte(indice.blocos.filter(b=>b.pagina===pagina&&b.passo===passo).map(b=>b.texto).filter(Boolean).join('\n'),TETO_TEXTO);
}

function marcarPagina(marcas:Marcas,op:Operacao,total:number):Marcas{
 if(!inteiro(op.pagina,1,total)||typeof op.marcar!=='boolean')throw Error(`livros: marca de página inválida (pagina=${op.pagina}, esperado 1..${total})`);
 const resto=marcas.paginas.filter(p=>p.pagina!==op.pagina);
 return {...marcas,paginas:op.marcar?[...resto,{pagina:op.pagina as number}].sort(ordem):resto};
}

function guardarTrecho(marcas:Marcas,op:Operacao,{indice,leuAte}:Livro):Marcas{
 if(!inteiro(op.pagina,1,indice.paginas)||!inteiro(op.passo,1,1e6))throw Error(`livros: trecho inválido (pagina=${op.pagina}, passo=${op.passo})`);
 if(core.depois({$:'Ponto',pagina:op.pagina,passo:op.passo},leuAte))throw Error('livros: trecho além do que já foi lido');
 const texto=textoDoPasso(indice,op.pagina,op.passo);
 if(!texto)throw Error(`livros: o passo ${op.passo} da página ${op.pagina} não tem texto`);
 const igual=marcas.trechos.find(x=>x.pagina===op.pagina&&x.passo===op.passo);
 const nota=corte(op.nota,TETO_NOTA);
 if(igual)return {...marcas,trechos:marcas.trechos.map(x=>x===igual?{...x,texto,nota}:x)};
 if(marcas.trechos.length>=TETO_TRECHOS)throw Error(`livros: limite de ${TETO_TRECHOS} trechos por livro`);
 return {...marcas,trechos:[...marcas.trechos,{id:randomUUID(),pagina:op.pagina,passo:op.passo,texto,nota}].sort(ordem)};
}

/**
 * Lê e grava as marcas de um livro já aberto pelo leitor.
 * @example const marcas=criarMarcasHost(leitor); marcas.marcar(id,{tipo:'pagina',pagina:3,marcar:true});
 */
export function criarMarcasHost(leitor:{estado:(id:string)=>Livro}){
 function ler(id:string){
  const livro=leitor.estado(id);
  return {livro,file:path.join(livro.dir,'marcas.json'),
   marcas:sanearMarcas(readJson(path.join(livro.dir,'marcas.json')),livro.indice.paginas)};
 }
 function marcar(id:string,op:Operacao){
  const {livro,file,marcas}=ler(id);
  const novas=op?.tipo==='pagina'?marcarPagina(marcas,op,livro.indice.paginas):
   op?.tipo==='trecho'?guardarTrecho(marcas,op,livro):
   op?.tipo==='remover'&&typeof op.id==='string'?{...marcas,trechos:marcas.trechos.filter(x=>x.id!==op.id)}:null;
  if(!novas)throw Error(`livros: marca inválida (tipo=${String(op?.tipo)}, esperado pagina, trecho ou remover)`);
  atomicWrite(file,JSON.stringify(novas)+'\n');
  return novas;
 }
 return {listar:id=>ler(id).marcas,marcar};
}
