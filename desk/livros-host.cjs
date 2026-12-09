// @ts-check
'use strict';
const fs=require('node:fs/promises');
const {createReadStream}=require('node:fs');
const {createHash}=require('node:crypto');
const path=require('node:path');
const {criarLeituraHost,resumoLeitura}=require('./src/livros/leitura-host.cjs');
const {criarMarcasHost}=require('./src/livros/marcas-host.mts');
const {indiceCorrigido}=require('./src/livros/blocos-ajustes.mjs');
const {derivarSecoes}=require('./src/livros/secao-capitulo.mjs');
const {readItems}=require('./review.cjs');
const {idDoArxiv,baixarArxiv,tituloArxiv}=require('./src/livros/arxiv.cjs');

async function sha256(arquivo) {
 const hash=createHash('sha256');
 for await(const parte of createReadStream(arquivo))hash.update(parte);
 return hash.digest('hex');
}

function resumo(dir,id,indice,capa) {
 indice=derivarSecoes(indiceCorrigido(indice));
 return {id,titulo:indice.titulo,capa:'data:image/png;base64,'+capa.toString('base64'),paginas:indice.paginas,
  capitulos:indice.capitulos,blocos:indice.blocos.length,figuras:indice.blocos.filter(b=>b.tipo==='figura').length,semTexto:indice.semTexto.length,
  paginasRespostas:indice.paginasRespostas.length,origemSumario:indice.origemSumario,
  noCaderno:readItems(path.dirname(path.dirname(dir)),'livro:'+id).length,
  ...resumoLeitura(dir,indice)};
}

async function lerIndice(dir) {
 return JSON.parse(await fs.readFile(path.join(dir,'indice.json'),'utf8'));
}

async function lerLivro(pasta,id) {
 const dir=path.join(pasta,id);
 const [indice,capa,pdf]=await Promise.all([lerIndice(dir),fs.readFile(path.join(dir,'capa.png')),fs.stat(path.join(dir,'livro.pdf'))]);
 if(!pdf.isFile())return null;
 return resumo(dir,id,indice,capa);
}

async function listarLivros(pasta) {
 const dirs=await fs.readdir(pasta,{withFileTypes:true}).catch(error=>{if(error.code==='ENOENT')return /** @type {import('node:fs').Dirent[]} */ ([]);throw error;});
 const livros=await Promise.all(dirs.filter(dir=>dir.isDirectory()&&/^[a-f0-9]{64}$/.test(dir.name))
  .map(dir=>lerLivro(pasta,dir.name).catch(()=>null)));
 return livros.filter(livro=>livro!==null).sort((a,b)=>a.titulo.localeCompare(b.titulo));
}

async function publicar(pasta,{temporaria,id,indice,capa}) {
 await Promise.all([fs.writeFile(path.join(temporaria,'indice.json'),JSON.stringify(indice)+'\n'),
  fs.writeFile(path.join(temporaria,'capa.png'),capa)]);
 await fs.rename(temporaria,path.join(pasta,id));
 return resumo(path.join(pasta,id),id,indice,capa);
}

/**
 * Registra estante e importação. Só o seletor nativo fornece um arquivo local; da
 * janela vem no máximo um texto, que só vira download se for um paper do arXiv.
 * @param {{registrar:import('./types/host-deps').IpcRegistrar,dialog:import('electron').Dialog,win:()=>import('electron').BrowserWindow,runtime:string,allowSender:Function,indexar:Function}} deps
 * @example registerLivrosHost({registrar,dialog,win,runtime,allowSender,indexar});
 */
function registerLivrosHost({registrar,dialog,win,runtime,allowSender,indexar}) {
 const pasta=path.join(runtime,'livros');
 const leitor=criarLeituraHost(pasta,indexar),marcas=criarMarcasHost(leitor);
 let ocupado=false;
 /** @type {{temporaria:string,id:string,indice:any,capa:Buffer}|null} */
 let pendente=null;

 function confirmacaoPendente(){
  if(!pendente)return null;
  const {id,indice}=pendente;
  return {id,titulo:indice.titulo,secoes:indice.secoes,marcadoresRecusados:indice.marcadoresRecusados===true};
 }

 /**
  * Importa um PDF que `obter` põe em `arquivo` (devolve o título, ou null se a pessoa desistiu).
  * @param {import('electron').WebContents} sender
  * @param {(arquivo:string,avisa:(p:{titulo:string,pagina:number,total:number})=>void)=>Promise<string|null>} obter
  */
 async function importarDe(sender,obter) {
  if(ocupado||pendente)return {estado:'ocupado'};
  ocupado=true;
  let temporaria;
  const avisa=progresso=>{if(!sender.isDestroyed())sender.send('livros-progresso',progresso);};
  try{
   await fs.mkdir(pasta,{recursive:true});
   temporaria=await fs.mkdtemp(path.join(pasta,'.importando-'));
   const arquivo=path.join(temporaria,'livro.pdf');
   const titulo=await obter(arquivo,avisa);
   if(!titulo)return {estado:'cancelado'};
   const id=await sha256(arquivo),existente=await lerLivro(pasta,id).catch(()=>null);
   if(existente)return {estado:'concluido',livro:existente};
   const dir=path.join(pasta,id),restaurado=await lerIndice(dir).catch(()=>null);
   const {indice,capa}=await indexar(arquivo,(pagina,total)=>avisa({titulo,pagina,total}));
   const imagem=Buffer.from(capa,'base64');
   if(restaurado){
    await fs.writeFile(path.join(temporaria,'capa.png'),imagem);
    await fs.rename(arquivo,path.join(dir,'livro.pdf'));
    await fs.rename(path.join(temporaria,'capa.png'),path.join(dir,'capa.png'));
    return {estado:'concluido',livro:resumo(dir,id,restaurado,imagem)};
   }
   const candidato={temporaria,id,indice:{...indice,titulo},capa:imagem};
   if(indice.origemSumario!=='titulos')return {estado:'concluido',livro:await publicar(pasta,candidato)};
   pendente=candidato;
   return {estado:'confirmar',...confirmacaoPendente()};
  }finally{
   ocupado=false;
   if(temporaria&&temporaria!==pendente?.temporaria)await fs.rm(temporaria,{force:true,recursive:true});
  }
 }

 /** @param {import('electron').WebContents} sender */
 function importar(sender) {
  return importarDe(sender,async(arquivo,avisa)=>{
   const escolhido=await dialog.showOpenDialog(win(),{properties:['openFile'],filters:[{name:'PDF',extensions:['pdf']}]});
   if(escolhido.canceled||!escolhido.filePaths[0])return null;
   const original=escolhido.filePaths[0],titulo=path.basename(original,path.extname(original));
   avisa({titulo,pagina:0,total:0});
   await fs.copyFile(original,arquivo);
   return titulo;
  });
 }

 /* Nos testes o arXiv é um servidor local (DESK_ARXIV_BASE); fora deles, sempre arxiv.org. */
 const arxivBase=process.env.DESK_TEST==='1'&&process.env.DESK_ARXIV_BASE?{base:process.env.DESK_ARXIV_BASE}:{};
 /**
  * Baixa um paper do arXiv pelo link, "arXiv:…" ou número, e importa como um PDF escolhido.
  * @param {import('electron').WebContents} sender @param {unknown} texto
  */
 function importarArxiv(sender,texto) {
  const id=idDoArxiv(texto);
  if(!id)return {estado:'invalido'};
  return importarDe(sender,async(arquivo,avisa)=>{
   avisa({titulo:'arXiv:'+id,pagina:0,total:0});
   const [titulo]=await Promise.all([tituloArxiv(id,arxivBase),baixarArxiv(id,arquivo,arxivBase)]);
   return titulo||'arXiv:'+id;
  });
 }

 async function confirmar(id,aceito) {
  if(!pendente||id!==pendente.id||typeof aceito!=='boolean')return {estado:'cancelado'};
  const candidato=pendente;
  pendente=null;
  ocupado=true;
  try{
   return aceito?{estado:'concluido',livro:await publicar(pasta,candidato)}:{estado:'cancelado'};
  }finally{
   ocupado=false;
   await fs.rm(candidato.temporaria,{force:true,recursive:true});
  }
 }

 function handle(canal,acao) {
  registrar.handle(canal,(event,...args)=>{
   if(!allowSender(event))throw Error('livros: janela não autorizada');
   return acao(event.sender,...args);
  });
 }
 handle('livros-listar',async()=>({livros:await listarLivros(pasta),pendente:confirmacaoPendente()}));
 handle('livros-importar',importar);
 handle('livros-importar-arxiv',importarArxiv);
 handle('livros-confirmar',(_sender,id,aceito)=>confirmar(id,aceito));
 handle('livros-abrir',(_sender,id)=>leitor.abrir(id));
 handle('livros-salvar-leitura',(_sender,id,leitura)=>leitor.salvar(id,leitura));
 handle('livros-corrigir-blocos',(_sender,id,operacoes)=>leitor.corrigir(id,operacoes));
 handle('livros-marcas',(_sender,id)=>marcas.listar(id));
 handle('livros-marcar',(_sender,id,op)=>marcas.marcar(id,op));
}
module.exports={registerLivrosHost};
