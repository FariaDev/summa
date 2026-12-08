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

/* A comparação é tolerante a acento, caixa, espaços, aspas tipográficas e ao
   espaço que o pdf.js insere entre letras do small caps. Símbolos gregos e
   matemáticos saem dos dois lados. */
const SIMBOLOS=/[\u0370-\u03FF\u2200-\u22FF\u27C0-\u27EF\u2980-\u29FF]/g;
function normalizar(texto) {
 return String(texto).replace(SIMBOLOS,' ')
  .replace(/[\u2018\u2019]/g,"'").replace(/[\u201C\u201D]/g,'"')
  .normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
}

const escaparRegex=texto=>texto.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const FIM_PALAVRA='(?![\\p{L}\\p{N}\\-])';

/* Título de seção começa a linha e o resto é só pontuação/número de seção;
   palavra depois do título é corpo. O teste exato e o frouxo (small caps com
   espaço entre letras) valem só no começo, para "D. 1" no meio de uma frase
   não confirmar um marcador D.1. */
const SO_PONTUACAO=/^[\s\d.,;:!?…·\-–—()\[\]{}]*$/u;
const COMECA_PONTUACAO=/^\s*[.,;:!?…·\-–—()\[\]{}]/u;
const SECAO_DEPOIS=/^\s*\d+(?:\.\d+)*\.?(?:\s|$)/u;
const PREFIXO_BASE='(?:\\d+(?:\\.\\d+)*\\.?|[A-Za-z]\\.?\\d+(?:\\.\\d+)*\\.?|chapter\\s+\\d+\\.?|part\\s+[IVXLC]+\\.?|appendix\\s+[A-Za-z]\\.?)';
const PREFIXO_SECAO=new RegExp('^\\s*(?:'+PREFIXO_BASE+'|[A-Za-z])\\s+','i');
const PREFIXO_TITULO=new RegExp('^('+PREFIXO_BASE+')\\s+(.+)$','i');
function restoDeTituloOk(resto) {
 return SO_PONTUACAO.test(resto)||COMECA_PONTUACAO.test(resto)||SECAO_DEPOIS.test(resto);
}
function linhaComecaCom(linha,titulo) {
 const frouxo=[...titulo].map(caractere=>escaparRegex(caractere)).join('\\s*');
 for(const candidata of [linha,linha.replace(PREFIXO_SECAO,'')]){
  const exato=new RegExp('^'+escaparRegex(titulo)+FIM_PALAVRA,'u').exec(candidata);
  if(exato&&restoDeTituloOk(candidata.slice(exato[0].length)))return true;
  const solto=new RegExp('^'+frouxo+FIM_PALAVRA,'u').exec(candidata);
  if(solto&&restoDeTituloOk(candidata.slice(solto[0].length)))return true;
 }
 return false;
}

/* O prefixo ("1", "D.1", "Chapter 1") pode vir na linha anterior ou faltar;
   o resto do título é que precisa começar a linha. */
function comecaComTitulo(linha,titulo) {
 if(linhaComecaCom(linha,titulo))return true;
 const partes=PREFIXO_TITULO.exec(titulo);
 if(!partes?.[2])return false;
 return linhaComecaCom(linha,partes[2].trim());
}

/* Contradição: o título aparece sozinho, como começo de linha, numa única
   página fora da janela. Várias páginas com o mesmo título são genéricas
   (cabeçalho/seção repetida) e ficam como desconhecidas. */
function linhaSoTitulo(linha,titulo) {
 const frouxo=[...titulo].map(caractere=>escaparRegex(caractere)).join('\\s*');
 for(const candidata of [linha,linha.replace(PREFIXO_SECAO,'')]){
  const exato=new RegExp('^'+escaparRegex(titulo)+FIM_PALAVRA,'u').exec(candidata);
  if(exato&&SO_PONTUACAO.test(candidata.slice(exato[0].length)))return true;
  const solto=new RegExp('^'+frouxo+FIM_PALAVRA,'u').exec(candidata);
  if(solto&&SO_PONTUACAO.test(candidata.slice(solto[0].length)))return true;
 }
 return false;
}
function tituloSozinhoNaLinha(linha,alvo) {
 if(linhaSoTitulo(linha,alvo))return true;
 const partes=PREFIXO_TITULO.exec(alvo);
 if(!partes?.[2])return false;
 return linhaSoTitulo(linha,partes[2].trim());
}
function paginasComTituloSozinho(textoDe,alvo,pagina,total,sumario) {
 const paginas=[];
 for(let p=1;p<=total;p++){
  if(Math.abs(p-pagina)<=1)continue;
  const linhas=textoDe(p);
  if(!linhas.some(linha=>tituloSozinhoNaLinha(linha,alvo)))continue;
  /* Página de sumário só deixa de contar quando a ocorrência é a própria
     entrada do sumário (título seguido do número da página). Numa tabela ou
     figura o título pode aparecer sozinho sem ser entrada, e aí ele conta. */
  if(sumario.has(p)&&entradaDeSumario(linhas,alvo))continue;
  paginas.push(p);
 }
 return paginas;
}

/* Entrada de sumário: a linha começa com o título e o resto traz o número da
   página (na mesma linha ou na linha seguinte, como no mml-book). */
function entradaDeSumario(linhas,alvo) {
 const frouxo=[...alvo].map(caractere=>escaparRegex(caractere)).join('\\s*');
 for(let i=0;i<linhas.length;i++){
  const linha=linhas[i];
  let comeca=false;
  for(const candidata of [linha,linha.replace(PREFIXO_SECAO,'')]){
   const exato=new RegExp('^'+escaparRegex(alvo)+FIM_PALAVRA,'u').exec(candidata);
   if(exato){comeca=true;if(/\d/.test(candidata.slice(exato[0].length)))return true;}
   const solto=new RegExp('^'+frouxo+FIM_PALAVRA,'u').exec(candidata);
   if(solto){comeca=true;if(/\d/.test(candidata.slice(solto[0].length)))return true;}
  }
  if(comeca&&/^\s*\d+\s*$/.test(linhas[i+1]||''))return true;
 }
 return false;
}

/* Página de sumário: pelo menos 3 títulos do outline começam linha nela.
   Serve para reconhecer a página; só a entrada com número da página deixa de
   contar como contradição, porque uma tabela também começa títulos. */
function paginasDeSumario(textoDe,secoes,total) {
 const titulos=secoes.map(secao=>normalizar(secao.titulo)).filter(Boolean);
 const paginas=new Set();
 for(let p=1;p<=total;p++){
  let achados=0;
  for(const titulo of titulos){
   if(textoDe(p).some(linha=>comecaComTitulo(linha,titulo)))achados++;
   if(achados>=3){paginas.add(p);break;}
  }
 }
 return paginas;
}

function listaDePaginas(secoes) {
 return secoes.reduceRight((cauda,secao)=>({$:'Con',head:secao.pagina,tail:cauda}),{$:'Nil'});
}

function leitorDeTexto(linhasPorPagina) {
 return pagina=>(linhasPorPagina[pagina-1]||[]).map(normalizar).filter(Boolean);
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

/* Título de seção pode ocupar duas linhas (o prefixo "11" numa linha e o
   título na seguinte, ou o título quebrado). Junta até três linhas a partir
   de cada começo; o resto depois do título continua tendo de ser pontuação,
   número ou nada. */
function comecaEmAlgumaLinha(linhas,alvo) {
 for(let i=0;i<linhas.length;i++){
  let candidata=linhas[i];
  for(let n=0;n<3&&i+n<linhas.length;n++){
   if(n>0)candidata+=' '+linhas[i+n];
   if(comecaComTitulo(candidata,alvo))return true;
   if(candidata.length>alvo.length+24)break;
  }
 }
 return false;
}

/* Deslocamento em que o título casa: 0 na página de destino, -1 ou +1 numa
   vizinha. `null` quando não casa em nenhum dos três. */
function deslocamentoDe(textoDe,alvo,pagina,total) {
 for(const k of [0,-1,1]){
  const destinoK=pagina+k;
  if(destinoK<1||destinoK>total)continue;
  if(comecaEmAlgumaLinha(textoDe(destinoK),alvo))return k;
 }
 return null;
}

/**
 * Resolve os marcadores e diz se o outline foi recusado. Marcador que casa na
 * janela é evidência; sem casamento, só é contradição quando o título aparece
 * sozinho numa única página fora da janela (entrada de sumário não conta). As
 * páginas resolvidas também precisam ser não decrescentes na ordem do outline.
 * Sem aparecer em lugar nenhum, é desconhecido e ignorado. Aceita com um único
 * k, sem contradição e ao menos 3 evidências positivas (ou nenhum verificável,
 * no escaneado).
 * @param {import('pdfjs-dist').PDFDocumentProxy} doc documento do pdf.js
 * @param {string[][]} linhasPorPagina linhas de `lerPagina` (o app já as tem)
 * @returns {Promise<{marcadores:Array<{titulo:string,pagina:number,nivel:number,y?:number}>,marcadoresRecusados:boolean}>}
 * @example const {marcadores,marcadoresRecusados}=await lerSumario(doc,linhas);
 */
export async function lerSumario(doc,linhasPorPagina) {
 const outline=await doc.getOutline();
 if(!(outline||[]).length)return {marcadores:[],marcadoresRecusados:false};
 const secoes=await percorrer(doc,outline,1);
 if(!secoes.length)return {marcadores:[],marcadoresRecusados:true};
 const textoDe=leitorDeTexto(linhasPorPagina),grupos=[0,0,0],sumario=paginasDeSumario(textoDe,secoes,doc.numPages);
 let contradicoes=0,verificaveis=0;
 for(const secao of secoes){
  const alvo=normalizar(secao.titulo);
  if(!alvo)continue;
  const temTexto=textoDe(secao.pagina).length>0;
  if(temTexto)verificaveis++;
  const k=temTexto?deslocamentoDe(textoDe,alvo,secao.pagina,doc.numPages):null;
  if(k!==null){grupos[k+1]++;continue;}
  if(paginasComTituloSozinho(textoDe,alvo,secao.pagina,doc.numPages,sumario).length===1)contradicoes++;
 }
 const ordenadas=core.paginasOrdenadas(listaDePaginas(secoes));
 const confiavel=ordenadas&&core.deslocamentoUnico(grupos[0],grupos[1],grupos[2],contradicoes,verificaveis);
 const marcadores=confiavel?secoes:[];
 return {marcadores,marcadoresRecusados:(outline?.length>0)&&marcadores.length===0};
}

/**
 * Atalho de `lerSumario` para quem só quer as seções confiáveis.
 * @param {import('pdfjs-dist').PDFDocumentProxy} doc documento do pdf.js
 * @param {string[][]} linhasPorPagina linhas de `lerPagina`
 * @example const secoes=await lerMarcadores(doc,linhas);
 */
export async function lerMarcadores(doc,linhasPorPagina) {
 return (await lerSumario(doc,linhasPorPagina)).marcadores;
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
