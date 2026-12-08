// @ts-check
import core from '../generated/livros.core.js';
import {eSecaoDeArtigo} from './indice-tipos.mjs';
export const eExercicios=titulo=>/^(?:exercises|exerc[ií]cios)\b/i.test(titulo.trim());
export const eRespostas=titulo=>/\b(?:answers? (?:to|for) (?:the )?exercises|(?:respostas|solu[cç][oõ]es) (?:aos|dos) exerc[ií]cios|gabarito)\b/i.test(titulo);

async function alturaDestino(doc,pagina,posicao){
 const [,modo,...args]=posicao,{name}=modo||{};
 const topo=name==='XYZ'?args[1]:name==='FitH'||name==='FitBH'?args[0]:name==='FitR'?args[3]:null;
 if(!Number.isFinite(topo))return undefined;
 try{
  const viewport=(await doc.getPage(pagina)).getViewport({scale:1});
  const esquerda=name==='XYZ'||name==='FitR'?args[0]:null;
  if(viewport.rotation%180&&!Number.isFinite(esquerda))return undefined;
  const [,y]=viewport.convertToViewportPoint(esquerda??viewport.viewBox[0],topo);
  return Number.isFinite(y)?y:undefined;
 }catch{return undefined;}
}

async function destino(doc,dest) {
 try{
  const posicao=typeof dest==='string'?await doc.getDestination(dest):dest;
  const ref=posicao?.[0];
  const pagina=Number.isInteger(ref)?ref+1:ref?1+await doc.getPageIndex(ref):0;
  if(pagina<1||pagina>doc.numPages)return null;
  const y=await alturaDestino(doc,pagina,posicao);
  return y===undefined?{pagina}:{pagina,y};
 }catch{return null;}
}

/* A comparação do título com o texto da página é tolerante a acento, caixa e
   espaços: o mesmo capítulo aparece como "Capítulo 1", "CAPITULO 1" ou com
   espaços duplicados conforme o gerador do PDF. */
function normalizar(texto) {
 return String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
}

const escaparRegex=texto=>texto.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

/* Limite de palavra letra/número: "Chapter 1" não casa dentro de "Chapter 10",
   mas casa em "Chapter 1." e "(Chapter 1)". */
function contemTitulo(texto,titulo) {
 return new RegExp('(?<![\\p{L}\\p{N}])'+escaparRegex(titulo)+'(?![\\p{L}\\p{N}])','u').test(texto);
}

/* Texto extraível da página: undefined quando o documento não oferece a API ou
   a leitura falha, '' quando a página não tem texto (escaneada). */
async function textoDaPagina(doc,pagina) {
 try{
  const page=await doc.getPage(pagina);
  try{
   if(typeof page.getTextContent!=='function')return undefined;
   const {items}=await page.getTextContent();
   return normalizar((items||[]).map(item=>item.str||'').join(' '));
  }finally{
   if(typeof page.cleanup==='function')page.cleanup();
  }
 }catch{return undefined;}
}

function leitorDeTexto(doc) {
 const textos=new Map();
 return pagina=>{
  if(!textos.has(pagina))textos.set(pagina,textoDaPagina(doc,pagina));
  return textos.get(pagina);
 };
}

/* Onde o título casou: a própria página de destino ou uma vizinha. `0` quando
   não casou em lugar nenhum (página sem texto ou título ausente). */
async function conferirMarcador(textoDe,titulo,pagina) {
 const alvo=await textoDe(pagina);
 if(alvo===undefined)return {confere:false,semTexto:false,casada:0};
 const semTexto=alvo==='',alvoNormalizado=normalizar(titulo);
 if(!semTexto&&contemTitulo(alvo,alvoNormalizado))return {confere:true,semTexto:false,casada:pagina};
 for(const vizinha of [pagina-1,pagina+1]){
  if(vizinha<1)continue;
  const texto=await textoDe(vizinha);
  if(typeof texto==='string'&&texto!==''&&contemTitulo(texto,alvoNormalizado))return {confere:true,semTexto,casada:vizinha};
 }
 return {confere:false,semTexto,casada:0};
}

/* Troca de páginas: o título de um casou no destino do outro. A página em
   branco antes do capítulo não forma par — só um lado casa no destino do outro. */
function semParesCruzados(secoes) {
 const descartar=new Set();
 for(let i=0;i<secoes.length;i++)for(let j=i+1;j<secoes.length;j++){
  if(core.parCruzado(secoes[i].pagina,secoes[i].casada,secoes[j].pagina,secoes[j].casada)){
   descartar.add(i);descartar.add(j);
  }
 }
 return secoes.filter((_,i)=>!descartar.has(i));
}

async function percorrer(doc,itens,nivel,textoDe) {
 const secoes=[];
 for(const item of itens||[]){
  const ponto=await destino(doc,item.dest);
  if(ponto&&item.title.trim()){
   const titulo=item.title.trim();
   secoes.push({titulo,...ponto,nivel,...await conferirMarcador(textoDe,titulo,ponto.pagina)});
  }
  secoes.push(...await percorrer(doc,item.items,nivel+(ponto?1:0),textoDe));
 }
 return secoes;
}

/**
 * Resolve os marcadores e diz se o outline foi recusado. Um marcador só entra
 * quando o título aparece na página de destino ou numa vizinha; página sem
 * texto não descarta o marcador. O par cruzado (cada título no destino do
 * outro) sai inteiro; a maioria errada derruba o outline e o índice cai nas
 * seções inferidas pelos títulos.
 * @param {import('pdfjs-dist').PDFDocumentProxy} doc documento do pdf.js
 * @returns {Promise<{marcadores:Array<{titulo:string,pagina:number,nivel:number,y?:number}>,marcadoresRecusados:boolean}>}
 * @example const {marcadores,marcadoresRecusados}=await lerSumario(doc);
 */
export async function lerSumario(doc) {
 const outline=await doc.getOutline(),secoes=await percorrer(doc,outline,1,leitorDeTexto(doc));
 const confiaveis=semParesCruzados(secoes);
 const falhas=confiaveis.filter(secao=>!secao.confere&&!secao.semTexto).length;
 const derrubar=core.maioriaFalhou(falhas,confiaveis.length);
 const marcadores=(derrubar?[]:confiaveis.filter(secao=>core.manterMarcador(secao.confere,secao.semTexto)))
  .map(({confere,semTexto,casada,...secao})=>secao);
 return {marcadores,marcadoresRecusados:(outline||[]).length>0&&marcadores.length===0};
}

/**
 * Atalho de `lerSumario` para quem só quer as seções confiáveis.
 * @param {import('pdfjs-dist').PDFDocumentProxy} doc documento do pdf.js
 * @example const secoes=await lerMarcadores(doc);
 */
export async function lerMarcadores(doc) {
 return (await lerSumario(doc)).marcadores;
}

const NUMERO_SECAO=/^(\d{1,2}(?:\.\d{1,2}){0,2}|[IVX]{1,5})\.?\s/;
const ROMANOS={I:1,V:5,X:10};
function inteiro(parte) {
 if(/^\d+$/.test(parte))return Number(parte);
 let total=0;
 for(let i=0;i<parte.length;i++){const v=ROMANOS[parte[i]],prox=ROMANOS[parte[i+1]]||0;total+=v<prox?-v:v;}
 return total;
}

/* Paper sem marcadores (rodada 4): as seções são as numeradas, na ordem (1,
   2, 3… com 2.1, 2.2 dentro de 2), mais as de nome fixo (Abstract,
   References…) e o título do artigo, se ele abre a primeira página. Número
   fora de ordem (uma lista "3 Dogs" no meio do texto) não entra. */
function secoesDeArtigo(titulos) {
 const atual=[0,0,0],saida=[];
 titulos.forEach((t,i)=>{
  const texto=t.titulo.trim(),numero=NUMERO_SECAO.exec(texto)?.[1];
  if(numero){
   const partes=numero.split('.').map(inteiro),nivel=partes.length,ultimo=partes[nivel-1];
   const pai=partes.slice(0,-1).every((n,j)=>n===atual[j]);
   if(!pai||ultimo!==atual[nivel-1]+1)return;
   atual[nivel-1]=ultimo;atual.fill(0,nivel);
   saida.push({titulo:texto,pagina:t.pagina,nivel});
  }else if(eSecaoDeArtigo(texto)||(i===0&&t.pagina===1))saida.push({titulo:texto,pagina:t.pagina,nivel:1});
 });
 return saida;
}

/**
 * Propõe seções pelos títulos achados no texto. Com duas ou mais seções
 * numeradas em ordem (paper), vale a numeração; senão, o corpo, do maior para
 * o menor (livro).
 * @param {Array<{titulo:string,pagina:number,corpo:number}>} titulos
 * @example const secoes=proporSecoes([{titulo:'Introduction',pagina:1,corpo:16}]);
 */
export function proporSecoes(titulos) {
 const artigo=secoesDeArtigo(titulos);
 if(artigo.filter(s=>NUMERO_SECAO.test(s.titulo)&&s.nivel===1).length>=2)return artigo;
 const corpos=[...new Set(titulos.map(t=>Math.round(t.corpo)))].sort((a,b)=>b-a);
 return titulos.map(({titulo,pagina,corpo})=>({titulo,pagina,nivel:corpos.indexOf(Math.round(corpo))+1}));
}

/**
 * Delimita as páginas de cada entrada até a próxima de nível igual ou superior.
 * @param {Array<{titulo:string,pagina:number,nivel:number}>} secoes
 * @param {number} total
 * @param {(titulo:string)=>boolean} inclui
 * @example const paginas=paginasMarcadas(secoes,doc.numPages,eRespostas);
 */
export function paginasMarcadas(secoes,total,inclui) {
 const paginas=new Set();
 secoes.forEach(({titulo,pagina,nivel},i)=>{
  if(!inclui(titulo))return;
  const proxima=secoes.slice(i+1).find(s=>s.nivel<=nivel&&s.pagina>pagina);
  const ultima=proxima?proxima.pagina-1:total;
  for(let n=pagina;n<=ultima;n++)paginas.add(n);
 });
 return paginas;
}
