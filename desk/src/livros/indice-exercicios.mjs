// @ts-check
import {eExercicios,eRespostas} from './indice-sumario.mjs';

const numeroDe=texto=>texto.match(/^\s*(\d+\.\d+)(?=\s|[.):]|$)/)?.[1]||null;
const CAPITULO_AMBIGUO=Symbol('capítulo ambíguo');

function capituloDe(texto,isolado=false){
 if(!isolado&&eRespostas(texto))return '';
 const titulo=texto.trim(),rotulo=titulo.match(/^(?:chapter|cap(?:[íi]tulo|\.))\s*(\d+)\b/i);
 return rotulo&&(!isolado||rotulo[0]===titulo)?rotulo[1]:undefined;
}

function agrupar(grupos,numero,bloco,capitulo){
 if(!grupos.has(numero))grupos.set(numero,[]);
 grupos.get(numero).push({bloco,capitulo});
}

function parear(questoes,respostas,ligacoes){
 if(questoes.length===1&&respostas.length===1&&respostas[0].capitulo===''&&questoes[0].capitulo!==CAPITULO_AMBIGUO){
  ligacoes.set(questoes[0].bloco,respostas[0].bloco);
  return;
 }
 for(const capitulo of new Set(questoes.map(q=>q.capitulo).filter(c=>c&&c!==CAPITULO_AMBIGUO))){
  const qs=questoes.filter(q=>q.capitulo===capitulo),rs=respostas.filter(r=>r.capitulo===capitulo);
  if(qs.length===rs.length)qs.forEach((q,i)=>ligacoes.set(q.bloco,rs[i].bloco));
 }
}

function capitulosPorAltura(marcadores){
 const porAltura=new Map();
 for(const {capitulo,y} of marcadores){
  if(!Number.isFinite(y))continue;
  const anterior=porAltura.get(y);
  porAltura.set(y,anterior===undefined||anterior===capitulo?capitulo:CAPITULO_AMBIGUO);
 }
 return [...porAltura].sort(([a],[b])=>a-b).map(([y,capitulo])=>({y,capitulo}));
}

/**
 * Identifica exercícios N.M em seções de exercícios e liga respostas do apêndice.
 * @param {Array<Array<{tipo:string,caixa:number[],texto:string,exercicio:string|null}>>} paginas
 * @param {{exercicios:Set<number>,respostas:Set<number>,secoes?:{titulo:string,pagina:number,y?:number}[]}} marcadas
 * @example const ligacoes=identificarExercicios(paginas,{exercicios,respostas});
 */
export function identificarExercicios(paginas,marcadas) {
 const questoes=new Map(),respostas=new Map(),capitulos=new Map(),aberturas=new Set();
 for(const {titulo,pagina,y} of marcadas.secoes||[]){
  const capitulo=capituloDe(titulo);
  if(capitulo==='')aberturas.add(pagina);
  else if(capitulo){
   if(!capitulos.has(pagina))capitulos.set(pagina,[]);
   capitulos.get(pagina).push({capitulo,y});
  }
 }
 let exercitando=false,capituloQuestao='',capituloResposta='';
 paginas.forEach((blocos,i)=>{
  const pagina=i+1,apendice=marcadas.respostas.has(pagina);
  if(apendice)exercitando=false;
  const marcadores=capitulos.get(pagina)||[];
  const abreApendice=aberturas.has(pagina);
  const limites=abreApendice?capitulosPorAltura(marcadores):[];
  let proximo=0;
  let capitulo=abreApendice?'':marcadores[0]?.capitulo??(apendice?capituloResposta:capituloQuestao);
  for(const bloco of blocos){
   const topo=bloco.caixa[1];
   while(proximo<limites.length&&limites[proximo].y<=topo)capitulo=limites[proximo++].capitulo;
   if(bloco.tipo==='titulo'||(apendice&&bloco.tipo==='texto')){
    const rotulo=capituloDe(bloco.texto,bloco.tipo==='texto');
    const marcadoAqui=limites[proximo-1]?.y===topo;
    if(rotulo||(rotulo===''&&!marcadoAqui))capitulo=rotulo;
   }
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
  if(apendice)capituloResposta=(limites.length>proximo?limites[limites.length-1].capitulo:capitulo)
   ||(abreApendice&&marcadores.length===1?marcadores[0].capitulo:'');
  else capituloQuestao=capitulo;
 });
 const ligacoes=new Map();
 for(const [numero,grupo] of questoes)parear(grupo,respostas.get(numero)||[],ligacoes);
 return ligacoes;
}
