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

/* Limite de palavra letra/número/hífen: "Chapter 1" não casa dentro de
   "Chapter 10" nem em "Chapter 1-A", mas casa em "Chapter 1." e "(Chapter 1)". */
function contemTitulo(texto,titulo) {
 return new RegExp('(?<![\\p{L}\\p{N}\\-])'+escaparRegex(titulo)+'(?![\\p{L}\\p{N}\\-])','u').test(texto);
}

/* Linhas cruas da página: agrupa por altura para que cabeçalho, rodapé e fólio
   entrem na contagem de linhas repetidas. */
function linhasDaCamada(camada) {
 const grupos=[];
 for(const item of camada.items||[]){
  const texto=String(item.str||'').trim();
  if(!texto)continue;
  const y=item.transform?.[5]??0;
  const grupo=grupos.find(g=>Math.abs(g.y-y)<=1.5);
  if(grupo)grupo.itens.push(item);
  else grupos.push({y,itens:[item]});
 }
 return grupos.sort((a,b)=>b.y-a.y).map(({itens})=>normalizar(itens
  .sort((a,b)=>(a.transform?.[4]??0)-(b.transform?.[4]??0))
  .map(item=>item.str).join(' '))).filter(Boolean);
}

async function linhasDaPagina(doc,pagina) {
 try{
  const page=await doc.getPage(pagina);
  try{
   if(typeof page.getTextContent!=='function')return [];
   return linhasDaCamada(await page.getTextContent());
  }finally{
   if(typeof page.cleanup==='function')page.cleanup();
  }
 }catch{return [];}
}

/* Texto de cada página sem as linhas que se repetem iguais em 3+ páginas
   (cabeçalho e rodapé correntes). A leitura é única e serve à comparação. */
async function leitorDeTexto(doc) {
 const porPagina=[];
 for(let pagina=1;pagina<=doc.numPages;pagina++)porPagina.push(await linhasDaPagina(doc,pagina));
 const ocorrencias=new Map();
 for(const linhas of porPagina)for(const linha of new Set(linhas))ocorrencias.set(linha,(ocorrencias.get(linha)||0)+1);
 const repetidas=new Set([...ocorrencias].filter(([,n])=>n>=3).map(([linha])=>linha));
 return pagina=>(porPagina[pagina-1]||[]).filter(linha=>!repetidas.has(linha)).join(' ');
}

async function percorrer(doc,itens,nivel) {
 const secoes=[];
 for(const item of itens||[]){
  const ponto=await destino(doc,item.dest);
  if(ponto&&item.title.trim())secoes.push({titulo:item.title.trim(),...ponto,nivel});
  secoes.push(...await percorrer(doc,item.items,nivel+(ponto?1:0)));
 }
 return secoes;
}

/* Deslocamento em que o título casa: 0 na página de destino, -1 ou +1 numa
   vizinha. `null` quando não casa em nenhum dos três. */
function deslocamentoDe(textoDe,titulo,pagina,total) {
 const alvo=normalizar(titulo);
 for(const k of [0,-1,1]){
  const destinoK=pagina+k;
  if(destinoK<1||destinoK>total)continue;
  const texto=textoDe(destinoK);
  if(texto&&contemTitulo(texto,alvo))return k;
 }
 return null;
}

/**
 * Resolve os marcadores e diz se o outline foi recusado. A regra é única: os
 * marcadores verificáveis (página com texto) têm de casar todos no mesmo
 * deslocamento (-1, 0 ou +1). Página sem texto não conta; um marcador sem
 * casamento ou deslocamentos diferentes recusam o outline inteiro.
 * @param {import('pdfjs-dist').PDFDocumentProxy} doc documento do pdf.js
 * @returns {Promise<{marcadores:Array<{titulo:string,pagina:number,nivel:number,y?:number}>,marcadoresRecusados:boolean}>}
 * @example const {marcadores,marcadoresRecusados}=await lerSumario(doc);
 */
export async function lerSumario(doc) {
 const outline=await doc.getOutline();
 if(!(outline||[]).length)return {marcadores:[],marcadoresRecusados:false};
 const secoes=await percorrer(doc,outline,1);
 if(!secoes.length)return {marcadores:[],marcadoresRecusados:true};
 const textoDe=await leitorDeTexto(doc),grupos=[0,0,0];
 let semCasamento=0;
 for(const secao of secoes){
  if(!textoDe(secao.pagina))continue;
  const k=deslocamentoDe(textoDe,secao.titulo,secao.pagina,doc.numPages);
  if(k===null)semCasamento++;
  else grupos[k+1]++;
 }
 const confiavel=core.deslocamentoUnico(grupos[0],grupos[1],grupos[2],semCasamento);
 const marcadores=confiavel?secoes:[];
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
