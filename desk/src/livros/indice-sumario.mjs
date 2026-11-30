// @ts-check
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

async function percorrer(doc,itens,nivel=1) {
 const secoes=[];
 for(const item of itens||[]){
  const ponto=await destino(doc,item.dest);
  if(ponto&&item.title.trim())secoes.push({titulo:item.title.trim(),...ponto,nivel});
  secoes.push(...await percorrer(doc,item.items,nivel+(ponto?1:0)));
 }
 return secoes;
}

/**
 * Resolve destinos diretos e nomeados dos marcadores, preservando a hierarquia.
 * @param {import('pdfjs-dist').PDFDocumentProxy} doc documento do pdf.js
 * @example const secoes=await lerMarcadores(doc);
 */
export async function lerMarcadores(doc) {
 return percorrer(doc,await doc.getOutline());
}

/**
 * Propõe seções pelo corpo dos títulos, do maior para o menor.
 * @param {Array<{titulo:string,pagina:number,corpo:number}>} titulos
 * @example const secoes=proporSecoes([{titulo:'Introduction',pagina:1,corpo:16}]);
 */
export function proporSecoes(titulos) {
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
