// @ts-check
'use strict';
const fs=require('node:fs/promises');

/* Paper do arXiv por link (rodada 4): a estante aceita um link do arXiv
   (abs, pdf ou html), "arXiv:2401.01234" ou só o número, e baixa o PDF de
   arxiv.org. Só o arXiv: o texto colado nunca vira um endereço qualquer,
   então a janela não consegue fazer a Summa baixar outra coisa. O título
   vem da API de metadados; se ela falhar, fica o número. */

const NOVO=/^\d{4}\.\d{4,5}(?:v\d+)?$/;
const VELHO=/^[a-z]+(?:-[a-z]+)*(?:\.[A-Z]{2})?\/\d{7}(?:v\d+)?$/;
const LIMITE=100*1024*1024;

/**
 * Extrai o identificador do arXiv de um link, de "arXiv:…" ou do número puro.
 * @param {unknown} texto
 * @returns {string|null}
 * @example idDoArxiv('https://arxiv.org/abs/1706.03762v7'); // '1706.03762v7'
 */
function idDoArxiv(texto) {
 let s=String(texto??'').trim().replace(/^arxiv:\s*/i,'');
 if(/^(?:https?:\/\/)?(?:www\.|export\.)?arxiv\.org\//i.test(s)){
  let url;
  try{url=new URL(/^https?:\/\//i.test(s)?s:'https://'+s);}catch{return null;}
  const m=/^\/(?:abs|pdf|html)\/(.+?)(?:\.pdf)?\/?$/.exec(url.pathname);
  if(!m)return null;
  try{s=decodeURIComponent(m[1]);}catch{return null;}
 }
 return NOVO.test(s)||VELHO.test(s)?s:null;
}

/** @param {number} ms */
const prazo=ms=>AbortSignal.timeout(ms);

/**
 * Baixa o PDF do paper para `destino`, recusando o que não é PDF ou passa de 100 MB.
 * @param {string} id identificador já validado por idDoArxiv
 * @param {string} destino caminho do arquivo a criar
 * @param {{base?:string,fetch?:typeof fetch,limite?:number,ms?:number}} [opcoes]
 * @returns {Promise<void>}
 * @example await baixarArxiv('1706.03762', '/tmp/x/livro.pdf');
 */
async function baixarArxiv(id,destino,{base='https://arxiv.org',fetch:buscar=fetch,limite=LIMITE,ms=120000}={}) {
 const resposta=await buscar(`${base}/pdf/${id}`,{redirect:'follow',headers:{'user-agent':'Summa'},signal:prazo(ms)});
 if(!resposta.ok||!resposta.body)throw Error('arxiv: HTTP '+resposta.status);
 const partes=[];
 let total=0;
 for await(const parte of /** @type {AsyncIterable<Uint8Array>} */ (/** @type {unknown} */ (resposta.body))){
  total+=parte.byteLength;
  if(total>limite)throw Error('arxiv: PDF grande demais');
  partes.push(parte);
 }
 const pdf=Buffer.concat(partes);
 if(pdf.subarray(0,5).toString('latin1')!=='%PDF-')throw Error('arxiv: a resposta não é um PDF');
 await fs.writeFile(destino,pdf);
}

/** @param {string} s */
const desescapar=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&amp;/g,'&');

/**
 * Título do paper pela API do arXiv, ou null se ela não responder.
 * @param {string} id
 * @param {{base?:string,fetch?:typeof fetch,ms?:number}} [opcoes]
 * @returns {Promise<string|null>}
 * @example await tituloArxiv('1706.03762'); // 'Attention Is All You Need'
 */
async function tituloArxiv(id,{base='https://export.arxiv.org',fetch:buscar=fetch,ms=10000}={}) {
 try{
  const resposta=await buscar(`${base}/api/query?id_list=${encodeURIComponent(id)}`,{headers:{'user-agent':'Summa'},signal:prazo(ms)});
  if(!resposta.ok)return null;
  const xml=await resposta.text();
  const m=/<entry>[\s\S]*?<title>([\s\S]*?)<\/title>/.exec(xml);
  const titulo=m?desescapar(m[1]).replace(/\s+/g,' ').trim():'';
  return titulo&&titulo!=='Error'?titulo.slice(0,200):null;
 }catch{return null;}
}

module.exports={idDoArxiv,baixarArxiv,tituloArxiv};
