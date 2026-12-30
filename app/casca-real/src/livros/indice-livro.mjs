// @ts-check
import {extrairLinhas} from './indice-linhas.mjs';
import {agruparParagrafos} from './indice-paragrafos.mjs';
import {detectarFiguras,ESCALA_TINTA} from './indice-figuras.mjs';
import {semTracos} from './indice-formulas.mjs';
import {atribuirPassos} from './indice-passos.mjs';
import {ordemDeLeitura} from './indice-colunas.mjs';
import {eExercicios,eRespostas,lerSumario,paginasMarcadas,proporSecoes} from './indice-sumario.mjs';
import {identificarExercicios} from './indice-exercicios.mjs';
import {abreCapitulo} from './secao-capitulo.mjs';
import {VERSAO_INDICE} from './indice-versao.mjs';

async function lerPagina(doc,pagina,rasterizar,formulas) {
 const page=await doc.getPage(pagina);
 try{
  const viewport=page.getViewport({scale:1});
  const camada=await page.getTextContent(),{linhas,mascaras}=extrairLinhas(camada,viewport);
  const semTexto=mascaras.length===0;
  const raster=await rasterizar(page,ESCALA_TINTA,pagina===1);
  const paragrafos=agruparParagrafos(linhas,{formulas});
  const blocos=ordemDeLeitura(semTexto?[{tipo:'figura',caixa:[0,0,viewport.width,viewport.height],texto:'',exercicio:null}]
   :[...paragrafos,...semTracos(detectarFiguras(raster.imagem,mascaras),paragrafos)]);
  const titulos=blocos.filter(b=>b.tipo==='titulo').map(b=>({titulo:b.texto,pagina,corpo:linhas.find(l=>l.caixa[1]===b.caixa[1])?.corpo||13}));
  return {blocos,titulos,semTexto,capa:raster.capa,linhas:linhas.map(l=>l.texto)};
 }finally{page.cleanup();}
}

function finalizar({paginas,marcadores,marcadoresRecusados,titulos,semTexto,total,formulas}) {
 const secoes=marcadores.length?marcadores:proporSecoes(titulos);
 const paginasRespostas=paginasMarcadas(secoes,total,eRespostas);
 const exercicios=paginasMarcadas(marcadores,total,eExercicios);
 const respostas=identificarExercicios(paginas,{exercicios,respostas:paginasRespostas,secoes});
 const blocos=paginas.flatMap((pagina,i)=>atribuirPassos(pagina,i+1).map(b=>b.exercicio
  ?{...b,exercicioId:b.pagina+':'+b.passo}:b));
 const porCaixa=new Map(blocos.map(bloco=>[bloco.caixa,bloco]));
 const ligacoes=Object.fromEntries([...respostas].map(([questao,resposta])=>{
  const exercicioId=porCaixa.get(questao.caixa).exercicioId;
  return [exercicioId,Object.assign(porCaixa.get(resposta.caixa),{respostaPara:exercicioId})];
 }));
 return {versao:VERSAO_INDICE,...(formulas?{formulas}:{}),paginas:total,secoes,origemSumario:marcadores.length?'marcadores':secoes.length?'titulos':null,
  marcadoresRecusados:!!marcadoresRecusados,
  semTexto,blocos,paginasRespostas:[...paginasRespostas].sort((a,b)=>a-b),respostas:ligacoes,
  capitulos:secoes.filter(abreCapitulo).length,figuras:blocos.filter(b=>b.tipo==='figura').length};
}

/**
 * Constrói o índice local e a capa da primeira página; libera cada página após uso.
 * @param {import('pdfjs-dist').PDFDocumentProxy} doc documento pdf.js aberto
 * @param {{rasterizar:Function,progresso?:Function,formulas?:boolean|2}} deps `formulas`
 *  junta cada fórmula em destaque num trecho só; em 2, também a que fica na
 *  linha de um item ("c) ∫ x dx"). Isso muda a numeração dos
 *  trechos, e as marcas, as tentativas dos exercícios e as conversas guardam o
 *  número: só vale para livro novo. Ao refazer o índice de um livro que já
 *  estava na estante, repete o `formulas` gravado no índice dele.
 * @example const {indice,capa}=await montarIndice(doc,{rasterizar,progresso});
 */
export async function montarIndice(doc,{rasterizar,progresso=()=>{},formulas=false}) {
 const total=doc.numPages,paginas=[],titulos=[],semTexto=[],linhasPorPagina=[];
 let capa;
 progresso(0,total);
 for(let pagina=1;pagina<=total;pagina++){
  const lida=await lerPagina(doc,pagina,rasterizar,formulas);
  if(pagina===1)capa=lida.capa;
  if(lida.semTexto)semTexto.push(pagina);
  paginas.push(lida.blocos);
  titulos.push(...lida.titulos);
  linhasPorPagina.push(lida.linhas);
  progresso(pagina,total);
 }
 const {marcadores,marcadoresRecusados}=await lerSumario(doc,linhasPorPagina);
 return {indice:finalizar({paginas,marcadores,marcadoresRecusados,titulos,semTexto,total,formulas}),capa};
}
