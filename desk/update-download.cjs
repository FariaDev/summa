// @ts-check
'use strict';
const crypto=require('node:crypto');
const fs=require('node:fs');

/** @typedef {{signal?:AbortSignal,onProgress?:(bytes:{received:number,declared:number})=>void,onVerify?:()=>void|Promise<void>}} ReleaseDownloadOptions */

function connectionError(cause){
 return Object.assign(Error(cause instanceof Error?cause.message:String(cause),{cause}),{code:'UPDATE_CONNECTION'});
}

/**
 * Grava um stream com teto de bytes e SHA-256 incremental.
 * @param {{response:Response,partial:string,maxBytes:number,fsImpl?:typeof fs} & ReleaseDownloadOptions} input
 * @returns {Promise<{bytes:number,sha256:string}>}
 * @example await downloadReleaseFile({response,partial:'update.part',maxBytes:1024})
 */
async function downloadReleaseFile({response,partial,maxBytes,fsImpl=fs,signal,onProgress}){
 if(!response.body)throw Error('Download sem corpo; esperado stream de bytes');
 signal?.throwIfAborted();
 const hash=crypto.createHash('sha256');
 const output=fsImpl.openSync(partial,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_TRUNC|(fs.constants.O_NOFOLLOW||0),0o600);
 let bytes=0;
 try{
  const reader=response.body.getReader();
  const abort=()=>{void reader.cancel().catch(()=>{});};
  signal?.addEventListener('abort',abort,{once:true});
  try{
   for(;;){
    const {done,value}=await reader.read().catch(cause=>{throw connectionError(cause);});
    signal?.throwIfAborted();
    if(done)break;
    bytes+=value.length;
    if(bytes>maxBytes){
     await reader.cancel().catch(()=>{});
     break;
    }
    hash.update(value);
    for(let offset=0;offset<value.length;){
     const written=fsImpl.writeSync(output,value,offset,value.length-offset);
     if(written<=0)throw Error('Escrita sem progresso; esperado gravar o download completo');
     offset+=written;
    }
    onProgress?.({received:bytes,declared:maxBytes});
   }
  }finally{signal?.removeEventListener('abort',abort);reader.releaseLock();}
 }finally{fsImpl.closeSync(output);}
 return {bytes,sha256:hash.digest('hex')};
}

/**
 * Abre o download de um pacote com prazo de trinta minutos.
 * @param {string} url
 * @param {AbortSignal} [signal]
 * @returns {Promise<Response>}
 * @example await fetchReleaseFile('https://example.org/Summa.AppImage')
 */
function fetchReleaseFile(url,signal){
 const timeout=AbortSignal.timeout(30*60*1000);
 return fetch(url,{headers:{'user-agent':'summa'},signal:signal?AbortSignal.any([signal,timeout]):timeout})
  .catch(cause=>{throw connectionError(cause);});
}
/**
 * Read a staged package again, without following symbolic links or reading beyond the signed size.
 * @param {string} file
 * @param {number} maxBytes
 * @returns {Promise<{bytes:number,sha256:string}>}
 * @example await readStagedRelease('update.part',1024)
 */
async function readStagedRelease(file,maxBytes){
 const stat=await fs.promises.lstat(file);
 if(!stat.isFile()||stat.size!==maxBytes)return {bytes:stat.size,sha256:''};
 const hash=crypto.createHash('sha256');
 let bytes=0;
 const handle=await fs.promises.open(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
 try{
  for await(const chunk of handle.createReadStream({autoClose:false,end:maxBytes})){
   bytes+=chunk.length;
   hash.update(chunk);
  }
 }finally{
  await handle.close();
 }
 return {bytes,sha256:hash.digest('hex')};
}
module.exports={downloadReleaseFile,fetchReleaseFile,readStagedRelease};
