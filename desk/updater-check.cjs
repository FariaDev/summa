// @ts-check
'use strict';

const {CLAUDE_REGISTRY_URL,LATEST_RELEASE_URL,RELEASES_URL,TAGS_URL,XOURNAL_RELEASES_URL,XOURNAL_SITE_URL,cacheWrite,fresh,isNewer,readCache,semverCompare,semverParse}=require('./updater-core.cjs');
const {causeText,invalidValue}=require('./src/error-detail.mjs');

/* Atualização — consulta: GETs públicos com prazo (injetáveis nos testes),
   notas da versão e as versões mais novas da Mesa e do Claude Code e
   do Xournal++.
   Saiu de updater.cjs na #43 fase 2; o worker copia este arquivo junto
   (`WORKER_FILES`). */

/* Prazo nos fetches: rede presa não segura o Sobre (o sinal aborta o request). */
/** @param {any} url @param {{timeout?: number, headers?: any, redirect?: any, signal?:AbortSignal}} [options] */
function timedFetch(url,{timeout=15000,headers,redirect,signal}={}){
 const deadline=AbortSignal.timeout(timeout);
 return fetch(url,{headers,redirect,signal:signal?AbortSignal.any([signal,deadline]):deadline});
}
/* #598: o 403 de limite da API traz `x-ratelimit-remaining: 0` e
   `x-ratelimit-reset` (epoch em segundos). O Sobre usa o horário para dizer
   quando tentar de novo, em vez de mostrar o código HTTP. */
function rateLimitInfo(response){
 const remaining=response.headers.get('x-ratelimit-remaining');
 const reset=Number(response.headers.get('x-ratelimit-reset'));
 if((response.status===403||response.status===429)&&remaining==='0'&&Number.isFinite(reset)&&reset>0)return {rateLimited:true,retryAt:reset*1000};
 return {};
}
/* Metadata GETs may repeat once after a transient failure. Prompts and ZIP
   downloads are not part of this policy; uncertain delivery never retries here. */
async function defaultFetchJson(url){
 for(let attempt=0;attempt<2;attempt++){
  let res;
  try{
   res=await timedFetch(url,{timeout:10000,headers:{'user-agent':'summa',accept:'application/json'}});
   if(!res.ok){const error=/** @type {Error & {status?: number}} */ (Error('HTTP '+res.status));Object.assign(error,{status:res.status},rateLimitInfo(res));throw error;}
   return await res.json();
  }catch(error){
   const transient=error instanceof TypeError||['TimeoutError','AbortError'].includes(error.name)||[408,429,502,503,504].includes(error.status);
   if(attempt||!transient)throw error;
   const after=res?.headers.get('retry-after');
   const seconds=after===null||after===undefined?NaN:Number(after);
   const delay=after?(Number.isFinite(seconds)?seconds*1000:Date.parse(after)-Date.now()):1000;
   // A long server cooldown belongs to a later manual check, not a sleeping UI.
   if(!Number.isFinite(delay)||delay>3000)throw error;
   await res?.body?.cancel().catch(()=>{});
   await new Promise(resolve=>setTimeout(resolve,Math.max(0,delay)));
  }
 }
}
/* #80: todo download do updater tem teto. `content-length` maior que o teto
   aborta antes de ler; sem ele, o stream é lido em pedaços e cancelado assim
   que passa do limite (um corpo mentiroso não enche a memória). */
/** @param {any} url @param {{timeout?: number, maxBytes?: number, signal?:AbortSignal}} [options] */
async function defaultFetchBuffer(url,{timeout=120000,maxBytes=0,signal}={}){
 const res=await timedFetch(url,{timeout,headers:{'user-agent':'summa'},signal});
 if(!res.ok)throw Error('HTTP '+res.status);
 const declared=Number(res.headers.get('content-length'));
 if(maxBytes&&Number.isFinite(declared)&&declared>maxBytes){
  await res.body?.cancel().catch(()=>{});
  throw Error(`download de ${declared} bytes passou do teto de ${maxBytes}`);
 }
 if(!res.body||typeof res.body.getReader!=='function'){
  const buffer=Buffer.from(await res.arrayBuffer());
  if(maxBytes&&buffer.length>maxBytes)throw Error(`download de ${buffer.length} bytes passou do teto de ${maxBytes}`);
  return buffer;
 }
 const reader=res.body.getReader();
 const chunks=[];
 let total=0;
 for(;;){
  const {done,value}=await reader.read();
  if(done)break;
  total+=value.length;
  if(maxBytes&&total>maxBytes){
   await reader.cancel().catch(()=>{});
   throw Error(`download passou do teto de ${maxBytes} bytes (já tinham ${total})`);
  }
  chunks.push(Buffer.from(value));
 }
 return Buffer.concat(chunks,total);
}
/* #598: `releases/latest` responde 301/302 antes do HTML; só o `Location`
   interessa. `redirect: 'manual'` impede o fetch de baixar a página inteira. */
/** @param {any} url @param {{timeout?: number, redirect?: any}} [options] */
function defaultFetchPage(url,{timeout=10000,redirect='manual'}={}){
 return timedFetch(url,{timeout,redirect,headers:{'user-agent':'summa',accept:'text/html'}});
}
function tagFromReleasePath(pathname,repoPath){
 const prefix=`${repoPath}/releases/tag/`;
 const text=String(pathname||'');
 if(!text.startsWith(prefix))return '';
 const rest=text.slice(prefix.length).replace(/\/$/,'');
 if(!rest||rest.includes('/'))return '';
 try{return decodeURIComponent(rest);}catch{return rest;}
}
/* #598: a origem e o `<dono>/<repo>` saem da própria `pageUrl` pedida; o
   Location só vale se resolver para o MESMO protocolo/host/porta e o MESMO
   repositório. Um redirect para outro host ou fork nunca vira versão nem URL
   do botão de notas. */
function pageCoordinates(pageUrl){
 let page;
 try{page=new URL(String(pageUrl||''));}catch{page=null;}
 if(!page||!/^https?:$/.test(page.protocol))throw Error(invalidValue('página de releases',pageUrl,'https://<host>/<dono>/<repo>/releases/latest'));
 const repo=/^\/([^/]+)\/([^/]+)\/releases\/latest\/?$/.exec(page.pathname);
 if(!repo)throw Error(invalidValue('caminho da página de releases',page.pathname,'/<dono>/<repo>/releases/latest'));
 return {origin:page.origin,repoPath:`/${repo[1]}/${repo[2]}`};
}
/* O valor recebido inteiro (origem + caminho, sem query), com teto de tamanho:
   o erro precisa dizer o que veio, não `string(49)`. */
function locationText(value){
 const text=String(value===undefined||value===null||value===''?'undefined':value);
 return text.length>200?`${text.slice(0,197)}…`:text;
}
function redirectTarget(location,{origin,repoPath}){
 const expected=`${origin}${repoPath}/releases/tag/vX.Y.Z`;
 const receive=(value)=>Error(`Location do redirecionamento de releases/latest inválido: recebido ${locationText(value)}; esperado ${expected}`);
 if(!location)throw receive(undefined);
 let target;
 try{target=new URL(String(location),origin);}catch{throw receive(location);}
 const received=`${target.origin}${target.pathname}`;
 if(target.origin!==origin||!target.pathname.startsWith(`${repoPath}/releases/tag/`))throw receive(received);
 const tag=tagFromReleasePath(target.pathname,repoPath);
 if(!tag)throw receive(received);
 return {origin,tag};
}
/* A recusa cita o valor recebido e o formato esperado (`invalidValue`), como
   os demais erros do updater. Tag fora de `vX.Y.Z` nunca vira "versão nova"
   (prerelease/build também não passam). */
function releaseFromRedirect(response,{pageUrl=''}={}){
 const status=Number(response&&response.status);
 if(!(status>=300&&status<400))throw Error(`redirecionamento de ${pageUrl} respondeu HTTP ${Number.isFinite(status)?status:'?'}; esperado 301/302 com Location em /releases/tag/vX.Y.Z`);
 const location=String(response?.headers?.get?.('location')||'');
 const coords=pageCoordinates(pageUrl);
 const {origin,tag}=redirectTarget(location,coords);
 if(!/^v\d+\.\d+\.\d+$/.test(tag))throw Error(invalidValue('tag do redirecionamento de releases/latest',tag,'vX.Y.Z'));
 const version=tag.slice(1);
 return {version,notes:'',url:`${origin}${coords.repoPath}/releases/tag/v${version}`};
}
/** @param {any} pageUrl @param {{fetchPage?: any}} [options] */
async function latestReleaseFromPage(pageUrl,{fetchPage=defaultFetchPage}={}){
 let response;
 try{response=await fetchPage(pageUrl,{redirect:'manual'});}
 catch(error){throw Error(`não foi possível descobrir a versão em ${pageUrl} (${causeText(error)})`);}
 await Promise.resolve(response?.body?.cancel?.()).catch(()=>{});
 return releaseFromRedirect(response,{pageUrl});
}
/* Dedup dos GETs em voo: checagem automática e botão manual (ou painel e
   updater) que pedem a mesma URL dividem uma única resposta. */
const inflight=new Map();
function sharedFetchJson(url,fetchJson=defaultFetchJson){
 if(inflight.has(url))return inflight.get(url);
 const pending=fetchJson(url).finally(()=>{inflight.delete(url);});
 inflight.set(url,pending);
 return pending;
}
/* Notas da release chegam em Markdown do GitHub; o Sobre despeja em texto puro
   (o botão "Notas da versão" leva ao Markdown bonito no navegador). O essencial
   é aplainado aqui, na fonte: títulos, negrito, código e link perdem a marca,
   bullets viram `•` — qualquer renderizador cru fica legível. */
function plainifyNotes(text){
 return String(text||'')
  .replace(/^#{1,6}\s+/gm,'')
  .replace(/\*\*([^*]+)\*\*/g,'$1')
  .replace(/__([^_]+)__/g,'$1')
  .replace(/`{1,3}([^`]+)`{1,3}/g,'$1')
  .replace(/\[([^\]]+)\]\(([^)]+)\)/g,'$1')
  .replace(/^\s*[-*+]\s+/gm,'• ')
  .replace(/\n{3,}/g,'\n\n')
  .trim();
}
/* O corte do Sobre é na fronteira de palavra (nada de "dicas" no meio de
   "dicas de uso") e avisa com reticências que tem mais na página. */
function clipNotes(text,limit=2000){
 const s=String(text||'');
 if(s.length<=limit)return s;
 return s.slice(0,limit).replace(/\s+\S*$/,'')+'…';
}
function releaseFromGithub(json){
 if(!json||typeof json!=='object')return null;
 const version=String(json.tag_name||'').replace(/^v/,'').trim();
 if(!semverParse(version))return null;
 const assetSizes=Object.fromEntries((Array.isArray(json.assets)?json.assets:[])
  .filter(asset=>typeof asset?.name==='string'&&Number.isSafeInteger(asset.size)&&asset.size>0)
  .map(asset=>[asset.name,asset.size]));
 return {version,notes:clipNotes(plainifyNotes(json.body)),url:String(json.html_url||''),...(Object.keys(assetSizes).length?{assetSizes}:{})};
}
/* Fallback `tags`: pega a maior semver listada (a lista não vem garantida em
   ordem). Sem URL — não há botão de notas a mostrar (o núcleo omite). */
function releaseFromTags(json){
 const list=Array.isArray(json)?json:[];
 let best=null;
 for(const item of list.slice(0,40)){
  const version=String(item&&item.name||'').replace(/^v/,'').trim();
  if(!semverParse(version))continue;
  if(!best||semverCompare(version,best.version)>0)best={version,notes:'',url:''};
 }
 return best;
}
async function fetchPageRelease(pageUrl,fetchPage){
 try{return {release:await latestReleaseFromPage(pageUrl,{fetchPage})};}
 catch(error){return {error};}
}
async function fetchGithubRelease(apiUrl,fetchJson){
 try{return {release:releaseFromGithub(await sharedFetchJson(apiUrl,fetchJson))};}
 catch(error){return {error};}
}
async function fetchTagsRelease(tagsUrl,fetchJson){
 try{return {release:releaseFromTags(await sharedFetchJson(tagsUrl,fetchJson))};}
 catch(error){return {error};}
}
/* A página manda na versão; a API só acrescenta notas/tamanhos quando fala da
   MESMA versão (ou quando é mais nova, caso o redirect esteja atrasado). */
function mergeReleaseSources(page,api){
 if(!page)return api||null;
 if(!api)return page;
 if(isNewer(api.version,page.version))return api;
 if(api.version!==page.version)return page;
 return {...page,notes:api.notes||page.notes,url:api.url||page.url,...(api.assetSizes?{assetSizes:api.assetSizes}:{})};
}
function noReleaseResult(errors,{now,current}){
 const limited=errors.find(error=>error&&error.rateLimited&&Number.isFinite(error.retryAt)&&error.retryAt>now);
 if(limited)return {status:'error',error:'rate-limited',rateLimited:true,retryAt:limited.retryAt,version:'',notes:'',url:'',current,cached:false};
 const first=errors.find(Boolean);
 return {status:'error',error:String(first&&first.message||'sem release publicada'),version:'',notes:'',url:'',current,cached:false};
}
/* Checagem da Mesa. Cache 24 h vale para a checagem automática; o botão manual
   força a rede. Erro de rede nunca é exceção para o chamador.
   #598: a versão vem do redirecionamento de `releases/latest` (sem o limite de
   60 pedidos/hora da API); a API é consultada em paralelo só para as notas e
   os tamanhos dos assets, e falhar nela não impede ver/aplicar a versão. */
/** @param {{current?: string, manual?: boolean, cacheFile?: string, fetchJson?: any, fetchPage?: any, latestUrl?: string, apiUrl?: string, tagsUrl?: string, now?: any}} [options] */
async function checkForUpdates({current='',manual=false,cacheFile='',fetchJson=defaultFetchJson,fetchPage=defaultFetchPage,latestUrl=LATEST_RELEASE_URL,apiUrl=RELEASES_URL,tagsUrl=TAGS_URL,now=Date.now()}={}){
 const cache=cacheFile?readCache(cacheFile):{};
 const cached=cache.release;
 if(!manual&&fresh(cached,now)){
  return {status:isNewer(cached.version,current)?'update':'current',version:cached.version||'',notes:cached.notes||'',url:cached.url||'',current,cached:true,checkedAt:Number(cached.at)||0,...(cached.assetSizes?{assetSizes:cached.assetSizes}:{})};
 }
 const [page,api]=await Promise.all([
  fetchPageRelease(latestUrl,fetchPage),
  fetchGithubRelease(apiUrl,fetchJson),
 ]);
 let release=mergeReleaseSources(page.release||null,api.release||null);
 let tagsError=null;
 if(!release){
  const tags=await fetchTagsRelease(tagsUrl,fetchJson);
  release=tags.release||null;
  tagsError=tags.error||null;
 }
 if(!release)return noReleaseResult([page.error,api.error,tagsError],{now,current});
 if(cacheFile)await cacheWrite(cacheFile,prev=>({...prev,release:{...release,at:now}}));
 return {status:isNewer(release.version,current)?'update':'current',...release,current,cached:false,checkedAt:now};
}
/** @param {any} key @param {any} url @param {{cacheFile?: string, fetchJson?: any, now?: any, manual?: boolean, cacheOnly?: boolean}} [options] */
async function registryLatest(key,url,{cacheFile='',fetchJson=defaultFetchJson,now=Date.now(),manual=false,cacheOnly=false}={}){
 const cache=cacheFile?readCache(cacheFile):{};
 if(!manual&&fresh(cache[key],now))return {version:String(cache[key].version||''),known:!!cache[key].version};
 /* `cacheOnly`: quem só quer saber o que já se sabe (o ponto do ⚙ ao abrir a
    Mesa) não dispara rede; o cache velho vale, a checagem diária refaz. */
 if(cacheOnly)return {version:String(cache[key]?.version||''),known:!!cache[key]?.version};
 try{
  const json=await sharedFetchJson(url,fetchJson);
  const version=String(json&&json.version||'').trim();
  if(!semverParse(version))throw Error(invalidValue('version da resposta',json&&json.version,'semver x.y.z'));
  if(cacheFile)await cacheWrite(cacheFile,prev=>({...prev,[key]:{at:now,version}}));
  return {version,known:true};
 }catch{return {version:'',known:false};}
}
/* Claude Code (#45): o pacote npm `@anthropic-ai/claude-code`, na checagem
   diária. Só lê a versão; sem resposta = desconhecido. */
function claudeLatest(options={}){return registryLatest('claude',CLAUDE_REGISTRY_URL,options);}
/* Xournal++ é só informativo (o app não o atualiza): o painel pede sob demanda.
   #598: o mesmo redirecionamento simples de `releases/latest` evita a API;
   a API fica como reserva. */
/** @param {{cacheFile?: string, fetchJson?: any, fetchPage?: any, latestUrl?: string, now?: any, manual?: boolean}} [options] */
async function xournalLatest({cacheFile='',fetchJson=defaultFetchJson,fetchPage=defaultFetchPage,latestUrl=XOURNAL_SITE_URL,now=Date.now(),manual=false}={}){
 const cache=cacheFile?readCache(cacheFile):{};
 if(!manual&&fresh(cache.xournal,now))return {version:String(cache.xournal.version||''),known:!!cache.xournal.version};
 try{
  let version='';
  try{version=(await latestReleaseFromPage(latestUrl,{fetchPage})).version;}
  catch{
   const json=await sharedFetchJson(XOURNAL_RELEASES_URL,fetchJson);
   version=String(json&&json.tag_name||'').replace(/^v/,'').trim();
  }
  if(!semverParse(version))throw Error(invalidValue('tag do Xournal++',version,'v?x.y.z'));
  if(cacheFile)await cacheWrite(cacheFile,prev=>({...prev,xournal:{at:now,version}}));
  return {version,known:true};
 }catch{return {version:'',known:false};}
}

module.exports={timedFetch,defaultFetchJson,defaultFetchBuffer,defaultFetchPage,sharedFetchJson,releaseFromGithub,releaseFromTags,releaseFromRedirect,latestReleaseFromPage,checkForUpdates,claudeLatest,xournalLatest};
