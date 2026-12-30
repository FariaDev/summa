// @ts-check
/* Leitura em tela cheia: os três modos e as contas deles, sem tocar na tela. */

/** @typedef {'margem'|'aberto'|'trecho'} Modo */
/** @typedef {{role:string,text?:string,anexo?:{pagina:number,passo:number}|null}} Fala */

/** @type {Modo[]} */
export const MODOS=['margem','aberto','trecho'];
const CHAVE='mesa.livros.telaCheia';

/**
 * O modo da última vez, em qualquer livro; sem escolha, Página com margem.
 * @returns {Modo}
 * @example lerModo(); // 'margem'
 */
export function lerModo(){
 try{return MODOS.find(m=>m===localStorage.getItem(CHAVE))||'margem';}catch{return 'margem';}
}

/** @param {Modo} modo @example guardarModo('aberto'); */
export function guardarModo(modo){
 try{localStorage.setItem(CHAVE,modo);}catch{/* sem espaço, vale só agora */}
}

/**
 * As páginas à vista no livro aberto: a 1 fica sozinha, como capa, e depois a
 * par à esquerda e a ímpar à direita.
 * @param {number} pagina @param {number} total @returns {number[]}
 * @example parDe(5,10); // [4,5]
 */
export function parDe(pagina,total){
 if(pagina<=1)return [1];
 const esquerda=pagina-pagina%2;
 return esquerda<total?[esquerda,esquerda+1]:[esquerda];
}

/**
 * Se a página tem texto para o Trecho a trecho; sem ele, a folha mostra a imagem.
 * @param {{semTexto?:number[],blocos:{pagina:number,texto?:string}[]}} indice
 * @returns {{serve:boolean,tem:(pagina:number)=>boolean}} `serve`: ao menos metade das páginas tem texto.
 * @example textoDoLivro(indice).serve
 */
export function textoDoLivro(indice){
 const sem=new Set(indice.semTexto||[]);
 const com=new Set(indice.blocos.filter(b=>(b.texto||'').trim()&&!sem.has(b.pagina)).map(b=>b.pagina));
 const paginas=new Set([...com,...sem]).size;
 return {serve:com.size>0&&com.size*2>=paginas,tem:n=>com.has(n)};
}

/** @param {{pagina:number,passo:number}} ponto */
export const chaveDoPonto=ponto=>ponto.pagina+':'+ponto.passo;

/**
 * O trecho de cada fala: o anexado à pergunta; pergunta sem anexo continua a anterior.
 * @param {Fala[]} mensagens @returns {string[]} '' para o que veio antes de qualquer trecho
 * @example trechosDasFalas([{role:'user',anexo:{pagina:2,passo:3}},{role:'assistant'}]); // ['2:3','2:3']
 */
export function trechosDasFalas(mensagens){
 let atual='';
 return mensagens.map(m=>{
  if(m.role==='user'&&m.anexo)atual=chaveDoPonto(m.anexo);
  return atual;
 });
}

/**
 * Uma entrada por trecho perguntado, com a primeira pergunta dele.
 * @param {Fala[]} mensagens
 * @example perguntasPorTrecho(mensagens); // [{chave:'2:3',pagina:2,passo:3,pergunta:'Por quê?'}]
 */
export function perguntasPorTrecho(mensagens){
 /** @type {Map<string,{chave:string,pagina:number,passo:number,pergunta:string}>} */
 const mapa=new Map();
 for(const m of mensagens){
  if(m.role!=='user'||!m.anexo)continue;
  const chave=chaveDoPonto(m.anexo);
  if(!mapa.has(chave))mapa.set(chave,{chave,pagina:m.anexo.pagina,passo:m.anexo.passo,pergunta:m.text||''});
 }
 return [...mapa.values()];
}

/**
 * Põe cada nota da margem na altura do seu trecho; a que não cabe desce para
 * depois da anterior.
 * @param {{topo:number,altura:number}[]} notas em ordem @param {number} [folga]
 * @returns {number[]}
 * @example empilhar([{topo:10,altura:50},{topo:20,altura:30}]); // [10,72]
 */
export function empilhar(notas,folga=12){
 let livre=0;
 return notas.map(({topo,altura})=>{
  const y=Math.max(livre,topo);
  livre=y+altura+folga;
  return y;
 });
}
