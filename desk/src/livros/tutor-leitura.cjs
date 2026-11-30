// @ts-check
'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {lerLeitura}=require('./leitura-host.cjs');
const core=require('../generated/livros.core.js').default;
const {indiceCorrigido}=require('./blocos-ajustes.mjs');

const livroId=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);

/**
 * Lê o índice e o ponto persistido do livro da conversa, nunca um caminho do motor.
 * @param {string} runtime @param {string} id
 * @example await abrirIndiceTutor(runtime,id);
 */
async function abrirIndiceTutor(runtime,id){
 if(!livroId(id))throw Error('livros: id inválido');
 const dir=path.join(runtime,'livros',id);
 if(!(await fs.lstat(dir)).isDirectory())throw Error('livros: diretório inválido');
 const file=path.join(dir,'indice.json');
 if(!(await fs.lstat(file)).isFile())throw Error('livros: índice inválido');
 const indice=indiceCorrigido(JSON.parse(await fs.readFile(file,'utf8')));
 const leitura=lerLeitura(dir,indice)?.leuAte;
 const pagina=Number.isSafeInteger(leitura?.pagina)&&leitura.pagina>=1&&leitura.pagina<=indice.paginas?leitura.pagina:1;
 const passo=Number.isSafeInteger(leitura?.passo)&&leitura.passo>=0?leitura.passo:0;
 return {indice,leuAte:{pagina,passo}};
}

/**
 * Autoriza cada resposta ligada a um exercício, nunca o apêndice inteiro.
 * @param {{runtime:string,tentativas?: (id:string,exercicioId:string)=>number}} options
 * @example const ler=criarLeituraTutor({runtime});
 */
function criarLeituraTutor({runtime,tentativas=()=>0}){
 return async (id,args)=>{
  const {indice,leuAte}=await abrirIndiceTutor(runtime,id);
  const pagina=args?.pagina;
  const sumario=indice.secoes.map(({titulo,pagina,nivel})=>({titulo,pagina,nivel}));
  const base={pagina,leuAte,sumario};
  if(!Number.isSafeInteger(pagina)||pagina<1||pagina>indice.paginas)return {...base,motivo:'pagina'};
  const ponto={$:'Ponto',...leuAte};
  if(!core.podeLer(pagina,ponto,false,false))return {...base,motivo:'adiantada'};
  if(indice.paginasRespostas.includes(pagina)){
   const autorizadas=Object.entries(indice.respostas||{}).filter(([exercicioId,b])=>b?.pagina===pagina&&
    (pagina<leuAte.pagina||b.passo<=leuAte.passo)&&core.podeLerResposta(pagina,ponto,tentativas(id,exercicioId)));
   return autorizadas.length?{...base,texto:autorizadas.map(([,b])=>b.texto).join('\n\n')}:{...base,motivo:'resposta'};
  }
  const texto=indice.blocos.filter(b=>b.pagina===pagina&&(pagina<leuAte.pagina||b.passo<=leuAte.passo)).map(b=>b.texto).filter(Boolean).join('\n\n');
  return {...base,texto};
 };
}

module.exports={abrirIndiceTutor,criarLeituraTutor};
