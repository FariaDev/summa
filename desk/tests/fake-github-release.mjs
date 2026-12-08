import http from 'node:http';

/* Servidor falso do GitHub para a checagem do updater (#598). Nenhum teste
   toca a rede real: `releases/latest` responde o redirecionamento e a API
   responde 403 com `x-ratelimit-remaining: 0` e `x-ratelimit-reset`, como o
   GitHub numa rede compartilhada. As rotas são as mesmas dos testes; o
   `hits` registra o que foi pedido (o HTML da tag não pode ser baixado). */

/** Resposta mínima de redirecionamento para injetar como `fetchPage`. */
export function fakeRedirectResponse(location,{status=302}={}){
 return {status,headers:new Headers(location===null?{}:{location}),body:null};
}

function json(res,status,body,headers={}){
 res.writeHead(status,{'content-type':'application/json',...headers});
 res.end(JSON.stringify(body));
}

function rateHeaders(state){
 return {'x-ratelimit-limit':'60','x-ratelimit-remaining':'0','x-ratelimit-reset':String(state.apiReset),'retry-after':'3600'};
}

function redirect(res,location){
 if(location===null){res.writeHead(302);res.end();return;}
 res.writeHead(302,{location});res.end();
}

function defaultApiRelease(state){
 return {tag_name:state.tag,body:'## O que mudou\n**Forte**',html_url:`https://github.com/FariaDev/summa/releases/tag/${state.tag}`,assets:[{name:'mesa-estudos-1.5.1.zip',size:1234}]};
}

export async function startFakeGithubRelease(options={}){
 const state={
  tag:options.tag||'v1.5.1',
  latestStatus:options.latestStatus||302,
  latestLocation:options.latestLocation,
  apiStatus:options.apiStatus??403,
  apiRelease:options.apiRelease||null,
  apiReset:options.apiReset??Math.floor(Date.now()/1000)+3600,
  tagsStatus:options.tagsStatus??403,
  tags:options.tags||[],
  xournalTag:options.xournalTag||'v1.2.7',
  xournalLatestStatus:options.xournalLatestStatus??302,
  xournalApiStatus:options.xournalApiStatus??403,
  hits:[],
 };
 const server=http.createServer((req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  state.hits.push(path);
  if(path==='/FariaDev/summa/releases/latest'){
   if(state.latestStatus!==302){res.writeHead(state.latestStatus,{'content-type':'text/html'});res.end('<html>sem redirecionamento</html>');return;}
   redirect(res,state.latestLocation!==undefined?state.latestLocation:`/FariaDev/summa/releases/tag/${state.tag}`);
   return;
  }
  if(path.startsWith('/FariaDev/summa/releases/tag/')){res.writeHead(200,{'content-type':'text/html'});res.end('<html>página da release</html>');return;}
  if(path==='/repos/FariaDev/summa/releases/latest'){
   if(state.apiStatus===200){json(res,200,state.apiRelease||defaultApiRelease(state));return;}
   json(res,state.apiStatus,{message:'API rate limit exceeded'},[403,429].includes(state.apiStatus)?rateHeaders(state):{});
   return;
  }
  if(path==='/repos/FariaDev/summa/tags'){
   if(state.tagsStatus===200){json(res,200,state.tags);return;}
   json(res,state.tagsStatus,{message:'API rate limit exceeded'},[403,429].includes(state.tagsStatus)?rateHeaders(state):{});
   return;
  }
  if(path==='/xournalpp/xournalpp/releases/latest'){
   if(state.xournalLatestStatus!==302){res.writeHead(state.xournalLatestStatus,{'content-type':'text/html'});res.end('<html>sem redirecionamento</html>');return;}
   redirect(res,`/xournalpp/xournalpp/releases/tag/${state.xournalTag}`);
   return;
  }
  if(path==='/repos/xournalpp/xournalpp/releases/latest'){
   if(state.xournalApiStatus===200){json(res,200,{tag_name:state.xournalTag});return;}
   json(res,state.xournalApiStatus,{message:'API rate limit exceeded'},[403,429].includes(state.xournalApiStatus)?rateHeaders(state):{});
   return;
  }
  res.writeHead(404,{'content-type':'application/json'});res.end('{}');
 });
 await new Promise((resolve,reject)=>{
  server.once('error',reject);
  server.listen(0,'127.0.0.1',resolve);
 });
 const origin=`http://127.0.0.1:${server.address().port}`;
 return {
  origin,
  urls:{
   latest:`${origin}/FariaDev/summa/releases/latest`,
   api:`${origin}/repos/FariaDev/summa/releases/latest`,
   tags:`${origin}/repos/FariaDev/summa/tags`,
   xournalLatest:`${origin}/xournalpp/xournalpp/releases/latest`,
   xournalApi:`${origin}/repos/xournalpp/xournalpp/releases/latest`,
  },
  state,
  hits:state.hits,
  close:()=>new Promise(resolve=>server.close(resolve)),
 };
}
