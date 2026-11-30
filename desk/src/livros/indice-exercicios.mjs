// @ts-check
import {eExercicios,eRespostas} from './indice-sumario.mjs';

const numeroDe=texto=>texto.match(/^\s*(\d+\.\d+)(?=\s|[.):]|$)/)?.[1]||null;
function capituloDe(texto,isolado=false){
 if(eRespostas(texto))return '';
 const titulo=texto.trim(),rotulo=titulo.match(/^(?:chapter|cap(?:[íi]tulo|\.))\s*(\d+)\b/i);
 return rotulo&&(!isolado||rotulo[0]===titulo)?rotulo[1]:'';
}

function agrupar(grupos,numero,bloco,capitulo){
 if(!grupos.has(numero))grupos.set(numero,[]);
 grupos.get(numero).push({bloco,capitulo});
}

function parear(questoes,respostas,ligacoes){
 if(questoes.length===1&&respostas.length===1){
  ligacoes.set(questoes[0].bloco,respostas[0].bloco);
  return;
 }
 const usadas=new Set();
 function ligar(pergunta,resposta){
  ligacoes.set(pergunta.bloco,resposta.bloco);
  usadas.add(resposta.bloco);
 }
 for(const capitulo of new Set(questoes.map(q=>q.capitulo).filter(Boolean))){
  const qs=questoes.filter(q=>q.capitulo===capitulo),rs=respostas.filter(r=>r.capitulo===capitulo);
  if(qs.length===rs.length)qs.forEach((q,i)=>ligar(q,rs[i]));
 }
 const qs=questoes.filter(q=>!ligacoes.has(q.bloco)),rs=respostas.filter(r=>!usadas.has(r.bloco));
 if(qs.length!==rs.length||qs.some((q,i)=>q.capitulo&&rs[i].capitulo&&q.capitulo!==rs[i].capitulo))return;
 qs.forEach((q,i)=>ligar(q,rs[i]));
}

/**
 * Identifica exercícios N.M em seções de exercícios e liga respostas do apêndice.
 * @param {Array<Array<{tipo:string,caixa:number[],texto:string,exercicio:string|null}>>} paginas
 * @param {{exercicios:Set<number>,respostas:Set<number>,secoes?:{titulo:string,pagina:number}[]}} marcadas
 * @example const ligacoes=identificarExercicios(paginas,{exercicios,respostas});
 */
export function identificarExercicios(paginas,marcadas) {
 const questoes=new Map(),respostas=new Map(),capitulos=new Map();
 for(const {titulo,pagina} of marcadas.secoes||[]){
  const capitulo=capituloDe(titulo);
  if(capitulo&&!capitulos.has(pagina))capitulos.set(pagina,capitulo);
 }
 let exercitando=false,capituloQuestao='',capituloResposta='';
 paginas.forEach((blocos,i)=>{
  const pagina=i+1,apendice=marcadas.respostas.has(pagina);
  if(apendice)exercitando=false;
  const capituloMarcado=capitulos.get(pagina);
  let capitulo=capituloMarcado||(apendice?capituloResposta:capituloQuestao);
  for(const bloco of blocos){
   if(bloco.tipo==='titulo'||(apendice&&bloco.tipo==='texto'))
    capitulo=capituloDe(bloco.texto,bloco.tipo==='texto')||capitulo;
   const numero=numeroDe(bloco.texto);
   if(apendice){if(numero)agrupar(respostas,numero,bloco,capitulo);continue;}
   if(eExercicios(bloco.texto))exercitando=true;
   else if(eRespostas(bloco.texto)||(bloco.tipo==='titulo'&&!numero))exercitando=false;
   if(numero&&(exercitando||marcadas.exercicios.has(pagina))){
    bloco.tipo='exercicio';
    bloco.exercicio=numero;
    agrupar(questoes,numero,bloco,capitulo);
   }
  }
  if(apendice)capituloResposta=capitulo;
  else capituloQuestao=capitulo;
 });
 const ligacoes=new Map();
 for(const [numero,grupo] of questoes)parear(grupo,respostas.get(numero)||[],ligacoes);
 return ligacoes;
}
