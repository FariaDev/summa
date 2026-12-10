// @ts-check
const fs=require('node:fs');const path=require('node:path');
const http=require('node:http');const crypto=require('node:crypto');

const {createGgbBoard,createKeptStore}=require('./ggb-board.cjs');
const {readInstalledPack,contentRoot}=require('./geogebra-pack.cjs');
const {PAGE_URL,installOfflineSession,installOnlineSession}=require('./ggb-pack-protocol.cjs');
const {guardPage,guardPermissions}=require('./web-guards.cjs');
const {message: uiMsg}=require('./src/i18n.mjs');

/* Applet GeoGebra: a view nativa por cima do leitor, a ponte HTTP local que a
   ferramenta do tutor usa e os handlers `ggb-*`. O main entrega só acessores
   (`win`, `deskState`, `courseKey`, `snapshotTarget`), `appendLog` e `WebContentsView`;
   `resetRestored` é o que `applyCourse`/`hydrateFreeRecord` chamam quando o
   documento muda.

   Sob demanda (#53): a ferramenta do tutor funciona com a aba fechada. O
   `service` (o mesmo para a ponte do Pi e para o MCP do Claude) pede ao renderer
   para abrir a aba, espera o applet e a restauração da matéria e só então
   roda; antes de um comando, o quadro do uso (`ggb-board.cjs`) decide se limpa.
   `ggbPage` e `openDeadlineMs` existem para os testes trocarem o applet da web
   por uma página com nome e o prazo por um curto.

   Offline (#55): com o pacote do GeoGebra baixado (`ggbPackDir`, `geogebra-pack.cjs`)
   a view carrega o `ggb.html` por `mesa-ggb://` e a sessão do applet não tem rede.
   O pacote é escolhido ao criar a view; sem ele, o applet é o da web. */
const OPEN_DEADLINE_MS=25000;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
/**
 * Calculadora GeoGebra numa view própria, com o quadro guardado por matéria.
 * @param {{WebContentsView: typeof import('electron').WebContentsView, win: () => import('./types/host-deps').BrowserWindow,
 *   deskState: () => import('./types/desk-state').DeskState, courseKey?: () => string,
 *   snapshotTarget: () => {key: string, save: (data: string) => boolean},
 *   runtime: string, appendLog: import('./types/host-deps').AppendLog,
 *   tutorT?: import('./types/host-deps').Translate, ggbPage?: string, openDeadlineMs?: number, ggbPackDir?: string,
 *   openExternal?: (url: string) => unknown, confirmExternal?: (url: string) => boolean | Promise<boolean>}} deps
 *   `openExternal` recebe só links `https:` clicados no applet, depois de `confirmExternal` (o diálogo da Mesa, #81).
 * @example const ggb = createGeogebraHost({WebContentsView, win: () => win, deskState: () => state, snapshotTarget, runtime, appendLog});
 */
function createGeogebraHost({WebContentsView,win,deskState,courseKey=()=>'',snapshotTarget,runtime,appendLog,tutorT=key=>key,ggbPage=path.join(__dirname,'ggb.html'),openDeadlineMs=OPEN_DEADLINE_MS,ggbPackDir='',openExternal=()=>{},confirmExternal=()=>false}){
 let offline=false;
 let ggbRestored=false,restoring=Promise.resolve(false);
 const ggbBridgeFile=path.join(runtime,'ggb-bridge.json');
 /** @type {import('electron').WebContentsView|null} */
 let ggbView=null;
 /** @type {import('electron').Rectangle|null} */
 let ggbRect=null;
 /** @type {http.Server|null} */
 let ggbServer=null;
 let ggbVisible=false,ggbToken='';
 /* `ggbRestored` vale por documento do applet: o ggb.html recarrega no resize e
    cada `did-finish-load` reabre a janela para reaplicar o snapshot da matéria. */
 let ggbDocumentLoaded=false,ggbCaptureBusy=false,snapshotsSuspended=false;
 /* Teto de persistência do snapshot (400 mil caracteres): o mesmo número guarda
    o `desk.json`, o cache em disco (`ggb-cache.cjs`) e o histórico do quadro
    (`ggb-board.cjs`), que recusam o que passa dele ao reler. Quando a construção
    viva passa do teto ou o destino recusa, ela fica só em memória (#689):
    restaurar o snapshot velho por cima dela perdia o que o aluno desenhou. */
 const SNAPSHOT_MAX_CHARS=400000;
 /** @type {{key:string,seq:number,data:string}|null} */
 let liveSnapshot=null;
 /** @type {Map<string,{started:number,settled:number,pending:number}>} */
 const captures=new Map();
 /* Época da restauração: sobe a cada documento novo do applet (`did-finish-load`)
    e a cada troca de matéria/sessão Livre (`resetRestored`). Reabrir enquanto
    uma restauração da mesma época espera o applet (até 30 s) não dispara outra
    `setBase64` por cima; o resultado de uma época antiga não marca a nova como
    restaurada; e a tentativa nova corre DEPOIS da antiga assentar, então a
    construção da matéria nova é a última a entrar (§9 da auditoria). */
 let restoreEpoch=0,restoreInFlightEpoch=-1;
 const RESTORE_SCRIPT=(b64,epoch)=>`(async()=>{const wait=t=>new Promise(r=>setTimeout(r,t));for(let i=0;i<60&&!window.__ggbReady;i++)await wait(500);if(!window.__ggbReady)return false;window.__ggbEpoch=${epoch};try{window.ggbApplet.setBase64(${JSON.stringify(b64)});return true}catch(e){return false}})()`;
 function liveContents(){
  const contents=ggbView?.webContents;
  return contents&&!contents.isDestroyed()?contents:null;
 }
 /* O que volta depois do reload: a construção viva guardada em memória quando o
    último salvamento falhou (#689) vale mais que o snapshot velho em disco. */
 function snapshotToRestore(){
  if(liveSnapshot&&liveSnapshot.key===snapshotTarget().key)return liveSnapshot.data;
  return deskState().ggbBase64;
 }
 function restoreGgbConstruction(){
  if(!liveContents()||!ggbDocumentLoaded)return;
  if(ggbRestored||restoreInFlightEpoch===restoreEpoch)return;
  /* Documento sem snapshot guardado também conta como restaurado: senão o primeiro
     snapshot gravado depois (do uso do tutor) voltaria por cima do que o aluno
     desenhou no meio (#53). A marca só acontece no SUCESSO: se o applet não
     respondeu ou devolveu `false`, a próxima abertura tenta de novo em vez de
     pular por `early return` (§9 da auditoria de máquinas de estado). */
  if(!snapshotToRestore()){ggbRestored=true;return;}
  const epoch=restoreEpoch;
  restoreInFlightEpoch=epoch;
  restoring=restoring.catch(()=>false).then(()=>{
   const contents=liveContents();
   if(epoch!==restoreEpoch||!contents)return false;
   /* O snapshot é lido na hora de aplicar: a matéria pode ter mudado na fila. */
   const b64=snapshotToRestore();
   if(!b64)return true;
   return contents.executeJavaScript(RESTORE_SCRIPT(b64,epoch),true).then(ok=>ok===true,()=>false/* applet ainda carregando ou view destruída: a próxima abertura restaura de novo */);
  }).then(ok=>{
   if(epoch!==restoreEpoch){
    /* O script esperou o applet e carimbou a época velha por cima (#689 R1):
       recarimba a corrente, senão toda captura lê a época morta e cai em stale. */
    liveContents()?.executeJavaScript(`window.__ggbEpoch=${restoreEpoch}`,true).catch(()=>{});
    return false;
   }
   restoreInFlightEpoch=-1;
   if(ok)ggbRestored=true;
   return ok;
  });
 }
 /* O documento do applet: pacote offline por `mesa-ggb://`, senão o da web.
    O mesmo caminho serve à primeira carga e ao "Tentar de novo" da aba. */
 function loadAppletDocument(){
  if(!ggbView)return Promise.resolve();
  const failed=error=>appendLog('ggb',`applet não carregou: ${error.message}`);
  if(offline)return ggbView.webContents.loadURL(PAGE_URL).catch(failed);
  return ggbView.webContents.loadFile(ggbPage).catch(failed);
 }
 function ensureGgbView(){
  if(!ggbView){
   ggbView=new WebContentsView({webPreferences:{partition:'persist:geogebra',sandbox:true,contextIsolation:true,nodeIntegration:false,spellcheck:false}});
   /* A view do applet não ganha permissão de página (câmera, microfone, notificação…)
      e não sai da própria página; link externo só vai ao navegador do sistema
      (revisão de segurança, `web-guards.cjs`). */
   guardPermissions(ggbView.webContents.session);
   guardPage(ggbView.webContents,{openExternal,confirmLink:confirmExternal});
   win().contentView.addChildView(ggbView);
   /* O applet recarrega sozinho quando a view muda de tamanho: no documento novo
      o snapshot da matéria é reaplicado assim que o applet fica pronto. */
    ggbView.webContents.on('did-finish-load',()=>{
    ggbDocumentLoaded=true;
    ggbRestored=false;
    restoreEpoch+=1;
    /* Documento novo (primeira carga, reload no resize do `ggb.html`,
       "Tentar de novo"): o applet ainda não está pronto, então o renderer
       volta ao carregando e cobre a view. Sem este aviso, o reload no meio
       do uso deixava a view descoberta sobre a página em branco do applet
       até a sonda confirmar o pronto (rodada 4, letra L). */
    if(ggbVisible)announceGgbLoading();
    if(ggbVisible)restoreGgbConstruction();
    /* A barra espelha o carregamento (auditoria de UI/UX, rodada 1, A4): um
       aviso por documento, pronto ou falho, até o prazo da abertura. */
     watchGgbReady();
    });
    /* Destruída: a sonda para na hora, sem esperar o próximo ciclo. */
    ggbView.webContents.on('destroyed',stopGgbWatch);
   offline=!!readInstalledPack(ggbPackDir);
   if(!offline){
    /* Online com filtro: o applet precisa do `geogebra.org` para carregar;
       o resto (sink externo, `file:` fora do app) nem sai da sessão. */
    let blocked=0;
    installOnlineSession(ggbView.webContents.session,{appDir:path.dirname(ggbPage),onBlocked:url=>{if(blocked++<5)appendLog('ggb',`rede recusada no GeoGebra online: ${String(url).slice(0,200)}`);}});
    loadAppletDocument();
   }
   else{
    let blocked=0;
    installOfflineSession(ggbView.webContents.session,{contentDir:contentRoot(ggbPackDir),pageFile:path.join(__dirname,'ggb.html'),onBlocked:url=>{if(blocked++<5)appendLog('ggb',`rede recusada no GeoGebra offline: ${String(url).slice(0,200)}`);}});
    loadAppletDocument();
   }
  }
  return ggbView;
 }
 function placeGgbView(){
  const owner=win();
  if(!ggbView||!ggbRect||!owner||owner.isDestroyed())return;
  ggbView.setBounds({x:ggbRect.x,y:ggbRect.y,width:Math.max(1,ggbRect.width),height:Math.max(1,ggbRect.height)});
 }
  function hideGgbView(){ggbRect=null;ggbVisible=false;stopGgbWatch();if(ggbView&&!ggbView.webContents.isDestroyed())ggbView.setVisible(false);}
 /* Arrasto do divisor do chat (ajustes do GeoGebra): a view nativa fica acima
    do DOM, não acompanha `--chat` e recarrega o applet a cada tamanho novo. No
    começo do arrasto ela vira uma captura (o renderer mostra a imagem no lugar)
    e some; o próximo `ggb-view` a devolve no retângulo final, uma vez só. A
    aba segue ativa e a construção não é tocada. */
 async function freezeGgbView(){
  const view=ggbView;
  if(!view||view.webContents.isDestroyed()||!ggbVisible)return {dataUrl:''};
  let dataUrl='';
  try{
   const image=await view.webContents.capturePage();
   if(image&&!image.isEmpty())dataUrl=`data:image/png;base64,${image.toPNG().toString('base64')}`;
  }catch(error){appendLog('ggb',`captura do arrasto falhou: ${error.message}`);}
  if(!view.webContents.isDestroyed())view.setVisible(false);
  return {dataUrl};
 }
 /* Aviso ao aluno pelo canal que já existe: a nota da barra do GeoGebra
    (`ggb-board`, a mesma dos avisos do quadro), sem controle novo (#689).
    A nota viaja codificada (`message()`), como as do núcleo do quadro: o
    renderer só traduz mensagem com a marca; chave crua apareceria na tela. */
 function noteSaveFailed(){
  try{board.emit(uiMsg('ggb.bar.saveFailed'));}catch{/* janela fechando: sem aviso */}
 }
 /* Descarte em debug (#689 R2): corrida entre chamadores é rotina, não warn. */
 function staleCapture(seq){
  appendLog('ggb',`captura ${seq} descartada: stale`,{level:'debug',reason:'stale',seq});
  return {saved:false,reason:'stale'};
 }
 /* O retorno diz o motivo da falha (`tooBig`, `saveRefused`, `unavailable`,
    `stale`): quem chamou não depende mais de adivinhar (#689). */
 async function captureGgbSnapshot(){
  const contents=liveContents();
  if(snapshotsSuspended||!contents||!ggbVisible)return {saved:false,reason:'unavailable'};
  const target=snapshotTarget();
  const epochAtIssue=restoreEpoch;
  const capture=captures.get(target.key)||{started:0,settled:0,pending:0};
  captures.set(target.key,capture);
  const seq=++capture.started;
  capture.pending+=1;
  try{
   const read=await contents.executeJavaScript(`(function(){if(!window.__ggbReady)return null;try{if(!window.ggbApplet||typeof window.ggbApplet.getBase64!=="function")return null;if(window.__ggbEpoch===undefined)window.__ggbEpoch=${epochAtIssue};return {data:window.ggbApplet.getBase64(),epoch:window.__ggbEpoch}}catch(e){return null}})()`,true);
   /* Só assenta quem é mais nova que o último assentamento (#689 F1/F2/R2):
      fechamento da aba, `service.run` e `ggb-restore` disputam o mesmo slot, e
      a velha que resolve por último não pode sobrescrever a cópia nova nem
      gravar/apagar por cima. Se a mais nova não assentou nada (época errada,
      throw), a velha válida ainda pode assentar — a guarda é sobre quem já
      assentou (`settled`), não sobre quem foi emitida por último.
      A validade é a da leitura (#689 F3): o eval devolve a época do documento
      lido; se a matéria trocou antes do eval rodar (A→B→A volta com a mesma
      chave), a época lida é outra e nada assenta. Lido na época da emissão, o
      salvamento atrasado para a matéria de origem continua valendo. */
   if(captures.get(target.key)!==capture||seq<=capture.settled)return staleCapture(seq);
   if(read&&read.epoch!==epochAtIssue)return staleCapture(seq);
   const data=read&&read.data;
   if(typeof data!=='string'||!data)return {saved:false,reason:'unavailable'};
   if(data.length>SNAPSHOT_MAX_CHARS){
    capture.settled=seq;
    liveSnapshot={key:target.key,seq,data};
    appendLog('ggb',`construção não salva: ${data.length} caracteres passam do teto de ${SNAPSHOT_MAX_CHARS}`,{level:'warn',reason:'tooBig',size:data.length,limit:SNAPSHOT_MAX_CHARS});
    noteSaveFailed();
    return {saved:false,reason:'tooBig',size:data.length};
   }
   if(!target.save(data)){
    capture.settled=seq;
    liveSnapshot={key:target.key,seq,data};
    appendLog('ggb',`construção não salva: o destino recusou ${data.length} caracteres`,{level:'warn',reason:'saveRefused',size:data.length});
    noteSaveFailed();
    return {saved:false,reason:'saveRefused',size:data.length};
   }
   capture.settled=seq;
   if(liveSnapshot&&liveSnapshot.key===target.key&&liveSnapshot.seq<seq)liveSnapshot=null;
   return {saved:true,size:data.length};
  }catch(error){
   /* Debug, não warn (#689 F4): o executeJavaScript lançando em corrida de
      reload é rotina; warn fica para a perda de salvamento de verdade. */
   appendLog('ggb',`construção não capturada: ${error&&error.message||error}`,{level:'debug',reason:'unavailable'});
   return {saved:false,reason:'unavailable'};
  }
  finally{if(--capture.pending===0&&captures.get(target.key)===capture)captures.delete(target.key);}
 }
 /**
  * O backup substitui os quadros no disco; capturas anteriores não podem gravar depois.
  * @template T
  * @param {() => Promise<T>} restore
  * @returns {Promise<T>}
  * @example await withoutSnapshots(() => restoreBackup());
  */
 async function withoutSnapshots(restore){
  snapshotsSuspended=true;
  captures.clear();
  liveSnapshot=null;
  try{return await restore();}
  finally{snapshotsSuspended=false;}
 }
 /* O resize da janela recarrega o applet (o ggb.html só mede o layout no load):
    guarda a construção viva ANTES do documento novo, para o restore não voltar
    apenas ao último snapshot salvo. Se guardar em disco falhar, a cópia em
    memória (`liveSnapshot`) é a que volta depois do reload (#689). */
 function captureGgbConstruction(){
  if(ggbCaptureBusy||!ggbView||ggbView.webContents.isDestroyed()||!ggbVisible)return;
  ggbCaptureBusy=true;
  captureGgbSnapshot().finally(()=>{ggbCaptureBusy=false;});
 }
 async function ggbExec(expression){
  if(!ggbView||ggbView.webContents.isDestroyed()||!ggbVisible)throw Error(tutorT('ggb.err.openFirst'));
  const wc=ggbView.webContents;
  const ready=await wc.executeJavaScript('Promise.resolve(window.__ggbReady===true)',true);
  if(!ready)throw Error(tutorT('ggb.err.loadingOrFailed'));
  return wc.executeJavaScript(expression,true);
 }
 function ggbSummary(){
  return ggbExec(`(async()=>{const A=window.ggbApplet;const names=String(A.getAllObjectNames()||'').split('\\n').map(s=>s.trim()).filter(Boolean);const lines=[];for(const n of names.slice(0,80)){let d='';try{d=String(A.getCommandString(n)||'')}catch{/* objeto sem este texto: tenta o próximo */}if(!d){try{d=String(A.getDefinitionString(n)||'')}catch{/* objeto sem este texto: segue sem definição */}}let v='';try{v=String(A.getValueString(n)||'')}catch{/* objeto sem valor textual */}lines.push(\`\${n}\${d?\`: \${d}\`:''}\${v?\` = \${v}\`:''}\`);}return {objects:lines.join('\\n'),count:names.length};})()`);
 }
 async function ggbRun(command){
  const ok=await ggbExec(`(function(){try{return {ok:!!window.ggbApplet.evalCommand(${JSON.stringify(command)})}}catch(e){return {ok:false,error:String(e&&e.message||e)}}})()`);
  let state=null;
  try{state=await ggbSummary();}catch{/* sem resumo: devolve só o resultado do comando */}
  return {...(ok||{}),state};
 }
 /* O applet real atrás do quadro (`ggb-board.cjs`): tudo passa por `ggbExec`,
    que exige a aba aberta e o applet pronto. Limpar apaga os objetos e deixa a
    vista como o aluno a configurou. */
 const boardApplet={
  summary:()=>ggbSummary(),
  snapshot:async()=>String(await ggbExec('Promise.resolve(window.ggbApplet.getBase64())')||''),
  load:b64=>ggbExec(`(async()=>{window.ggbApplet.setBase64(${JSON.stringify(b64)});return true})()`).then(()=>{}),
  clear:()=>ggbExec(`(async()=>{const A=window.ggbApplet;String(A.getAllObjectNames()||'').split('\\n').map(s=>s.trim()).filter(Boolean).forEach(n=>A.deleteObject(n));return true})()`).then(()=>{}),
 };
 const board=createGgbBoard({applet:boardApplet,store:createKeptStore(path.join(runtime,'ggb'),line=>appendLog('ggb',line)),key:()=>courseKey()||'default',onChange:status=>{
  const owner=win();
  if(owner&&!owner.isDestroyed())owner.webContents.send('ggb-board',status);
 }});
 const viewAlive=()=>!!liveContents();
 const appletReady=()=>liveContents()?.executeJavaScript('Promise.resolve(window.__ggbReady===true)',true).catch(()=>false)??Promise.resolve(false);
 async function waitUntil(condition,deadline){
  while(!(await condition())){
   if(Date.now()>=deadline)return false;
   await sleep(50);
  }
  return true;
 }
  /* Avisa a barra quando o applet responde (ou não): só fala com a janela
     viva; o renderer mostra "Carregando…" até o `ok` chegar e o texto de
     falha no `ok:false`. */
  function announceGgbReady(ok){
   const owner=win();
   if(!owner||owner.isDestroyed())return;
   try{owner.webContents.send('ggb-ready',{ok:ok===true});}catch{/* janela fechando: sem aviso */}
  }
  /* Carga de um documento novo (`did-finish-load`): o renderer volta ao
     estado de carregando até a sonda deste documento anunciar o pronto. */
  function announceGgbLoading(){
   const owner=win();
   if(!owner||owner.isDestroyed())return;
   try{owner.webContents.send('ggb-loading');}catch{/* janela fechando: sem aviso */}
  }
  /* Depois do prazo a sonda continua em baixa frequência até a view sumir: um
     applet lento ainda manda o `ok:true` tardio, que limpa o estado de falha
     no renderer. Nenhum intervalo fica vivo depois de a view sumir ou ser
     destruída. */
  /** @type {ReturnType<typeof setTimeout>|null} */
  let ggbWatchTimer=null;
  /* Época da sonda (#147): `stopGgbWatch` só cancela o timer pendente; a sonda
     já em voo (`executeJavaScript`) resolvia depois de a aba reabrir, via o
     `ggbVisible` true de novo e agendava outra cadeia — duas (ou mais) sondas
     por ciclo. A época invalida a sonda em voo: só a cadeia atual agenda. */
  let ggbWatchEpoch=0;
  function stopGgbWatch(){
   ggbWatchEpoch+=1;
   if(ggbWatchTimer){clearTimeout(ggbWatchTimer);ggbWatchTimer=null;}
  }
  function watchGgbReady(){
   stopGgbWatch();
   const epoch=ggbWatchEpoch;
   const deadline=Date.now()+openDeadlineMs;
   let failed=false;
   const poll=()=>{
    if(epoch!==ggbWatchEpoch)return;
    ggbWatchTimer=null;
    if(!ggbVisible||!viewAlive())return;
    appletReady().then(ready=>{
     if(epoch!==ggbWatchEpoch||!ggbVisible||!viewAlive())return;
     if(ready){announceGgbReady(true);return;}
     if(!failed&&Date.now()>=deadline){failed=true;announceGgbReady(false);}
     ggbWatchTimer=setTimeout(poll,failed?1000:50);
    }).catch(()=>{
     if(epoch!==ggbWatchEpoch||!ggbVisible||!viewAlive())return;
     ggbWatchTimer=setTimeout(poll,failed?1000:50);
    });
   };
   poll();
  }
 /* Abre a aba (se fechada) e espera: view visível, documento carregado, matéria
    restaurada e applet pronto. Sem isso o primeiro comando limparia o snapshot
    que ainda ia chegar. Erro em uma frase, sem jargão. */
 async function ensureReady(){
  const deadline=Date.now()+openDeadlineMs;
  if(!ggbVisible){
   const owner=win();
   if(!owner||owner.isDestroyed())throw Error(tutorT('ggb.err.noWindow'));
   owner.webContents.send('ggb-open');
   const shown=await waitUntil(()=>ggbVisible&&viewAlive()&&ggbDocumentLoaded,deadline);
   if(!shown)throw Error(tutorT('ggb.err.tabTimeout'));
  }
  restoreGgbConstruction();
  await Promise.race([restoring,sleep(Math.max(0,deadline-Date.now()))]);
  if(!(await waitUntil(appletReady,deadline)))throw Error(tutorT(offline?'ggb.err.appletTimeoutOffline':'ggb.err.appletTimeout'));
 }
 /* Um pedido do tutor por vez: o quadro decide limpar com base no que viu. */
 let queue=Promise.resolve();
 const serial=job=>{const next=queue.then(job);queue=next.catch(()=>{});return next;};
 const service={
  run:({command,continuar=false})=>serial(async()=>{
   await ensureReady();
   const used=await board.beforeUse({kind:'run',continues:continuar===true});
   const result=await ggbRun(command);
   board.afterRun(result.state);
   captureGgbSnapshot();
   return {...result,board:used};
  }),
  state:()=>serial(async()=>{await ensureReady();const state=await ggbSummary();return {ok:!!state,state};}),
  screenshot:()=>serial(async()=>{
   await ensureReady();
   const contents=liveContents();
   if(!contents)throw Error(tutorT('ggb.err.openFirst'));
   const image=await contents.capturePage();
   if(image.isEmpty())throw Error(tutorT('ggb.err.shotEmpty'));
   return {png:image.toPNG().toString('base64')};
  }),
 };
 function ggbReply(res,code,payload){
  res.on('error',()=>{});
  res.writeHead(code,{'content-type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(payload));
 }
 function readBody(req,res,cap=65536){
  const declared=Number(req.headers['content-length'])||0;
  if(declared>cap){ggbReply(res,413,{error:tutorT('ggb.err.bodyTooBig')});req.destroy();return Promise.reject(Error(tutorT('ggb.err.bodyTooBig')));}
  return new Promise((resolve,reject)=>{
   let size=0;const chunks=[];
   req.on('data',chunk=>{size+=chunk.length;if(size>cap){ggbReply(res,413,{error:tutorT('ggb.err.bodyTooBig')});req.destroy();reject(Error(tutorT('ggb.err.bodyTooBig')));return;}chunks.push(chunk);});
   req.on('end',()=>resolve(Buffer.concat(chunks).toString('utf8')));
   req.on('error',reject);
  });
 }
 function startGgbBridge(){
  if(ggbServer)return;
  ggbToken=crypto.randomBytes(24).toString('base64url');
  const server=ggbServer=http.createServer(async(req,res)=>{
   try{
    const token=typeof req.headers['x-desk-token']==='string'?req.headers['x-desk-token']:'';
    const given=Buffer.from(token),expected=Buffer.from(ggbToken);
    if(given.length!==expected.length||!crypto.timingSafeEqual(given,expected)){ggbReply(res,403,{error:tutorT('ggb.err.badToken')});return;}
    const action=new URL(req.url??'/','http://127.0.0.1').pathname.replace(/\/+$/,'');
    if(req.method!=='POST'||!['/run','/state','/screenshot'].includes(action)){ggbReply(res,404,{error:'Rota desconhecida.'});return;}
    const body=await readBody(req,res);
    let payload={};
    try{payload=body?JSON.parse(body):{};}catch{ggbReply(res,400,{error:tutorT('ggb.err.badJson')});return;}
    if(action==='/run'){
     const command=typeof payload.command==='string'?payload.command.trim():'';
     if(!command||command.length>2000){ggbReply(res,400,{error:tutorT('ggb.err.needCommand')});return;}
     ggbReply(res,200,await service.run({command,continuar:payload.continuar===true}));
    }else if(action==='/state'){
     ggbReply(res,200,await service.state());
    }else{
     ggbReply(res,200,await service.screenshot());
    }
   }catch(e){ggbReply(res,500,{error:String(e&&e.message||e)});}
  });
  server.on('error',()=>{ggbServer=null;try{fs.rmSync(ggbBridgeFile,{force:true});}catch{/* arquivo já não existe */}});
  server.listen(0,'127.0.0.1',()=>{
   const address=server.address();
   if(!address||typeof address==='string')return;
   try{fs.writeFileSync(ggbBridgeFile,JSON.stringify({port:address.port,token:ggbToken}),{mode:0o600});}catch(error){appendLog('ggb',`ponte do GeoGebra sem arquivo de descoberta: ${error.message}`);}
  });
 }
 function register(registrar){
  registrar.handle('ggb-view',(_e,payload)=>{
   if(payload?.visible){
    const rect=payload.rect||{};
    const width=Number(rect.width)||0,height=Number(rect.height)||0;
    /* Coberta sem área (a tela inteira do tutor esconde as referências): mantém
       o último retângulo — um 1×1 redimensionaria e recarregaria o applet (#98). */
    if((width>0&&height>0)||!ggbRect)ggbRect={x:Math.max(0,Number(rect.x)||0),y:Math.max(0,Number(rect.y)||0),width:Math.max(1,width),height:Math.max(1,height)};
    /* `covered` (#52): uma sobreposição de página inteira está aberta. A view
       se esconde mas a aba segue ativa, com o mesmo retângulo e a mesma
       construção, e a ponte do tutor continua valendo; ao fechar volta igual. */
    const view=ensureGgbView();placeGgbView();view.setVisible(payload.covered!==true);ggbVisible=true;
    restoreGgbConstruction();
    /* Reabertura com o applet quente: sem recarga não há `did-finish-load`;
       o pronto chega na hora e a barra não fica no "Carregando…". Sem applet
       pronto, a sonda recomeça (senão a reabertura no meio deixaria o
       "Carregando…" para sempre). A época é a do documento sondado: se um
       reload trocou o documento enquanto a sonda voava, o pronto do
       documento velho não descobre a view do novo (rodada 4, letra L). */
    const epochAtProbe=restoreEpoch;
    appletReady().then(ready=>{
     if(epochAtProbe!==restoreEpoch){if(ggbVisible)watchGgbReady();return;}
     if(ready)announceGgbReady(true);else watchGgbReady();
    });
   }else hideGgbView();
  });
  /* "Tentar de novo" da aba (rodada 3, achado 1): recarrega o documento do
     applet; o `did-finish-load` religa a sonda que avisa pronto ou nova
     falha. Sem view, nada a recarregar — a abertura normal cria a view. */
  registrar.handle('ggb-retry',()=>{
   if(!ggbView||ggbView.webContents.isDestroyed())return {ok:false};
   stopGgbWatch();
   loadAppletDocument();
   return {ok:true};
  });
  registrar.handle('ggb-freeze',()=>freezeGgbView());
  registrar.handle('ggb-snapshot',()=>captureGgbSnapshot());
  registrar.handle('ggb-board',()=>board.status());
  registrar.handle('ggb-restore',()=>serial(async()=>{await ensureReady();const result=await board.restore();await captureGgbSnapshot();return result;}));
  registrar.handle('ggb-shot',async()=>{
   const contents=liveContents();
   if(!contents||!ggbVisible)throw Error(uiMsg('ggb.err.openFirst'));
   const ready=await contents.executeJavaScript('Promise.resolve(window.__ggbReady===true)',true).catch(()=>false);
   if(!ready)throw Error(uiMsg('ggb.err.loading'));
   const image=await contents.capturePage();
   if(image.isEmpty())throw Error(uiMsg('ggb.err.shotEmpty'));
   return {dataUrl:'data:image/png;base64,'+image.toPNG().toString('base64')};
  });
 }
  function close(){
   stopGgbWatch();
   try{if(ggbServer){ggbServer.close();ggbServer=null;}}catch{/* encerrando: o servidor já parou */}
  try{fs.rmSync(ggbBridgeFile,{force:true});}catch{/* encerrando: o arquivo já não existe */}
 }
  return {bridgeFile:ggbBridgeFile,register,start:startGgbBridge,close,placeView:placeGgbView,hideView:hideGgbView,captureConstruction:captureGgbConstruction,withoutSnapshots,service,boardStatus:()=>board.status(),isOffline:()=>offline,newRequest:()=>board.newRequest(),watchAlive:()=>ggbWatchTimer!==null,
  /* O documento do applet mudou (matéria ou sessão livre): o quadro de uso começa de novo. */
  resetRestored(){ggbRestored=false;restoreEpoch+=1;liveSnapshot=null;board.reset();
   /* A época nova vale já para a próxima leitura (#689 F3): sem isto, uma
      captura em voo leria o documento novo com a época velha na página. */
   liveContents()?.executeJavaScript(`window.__ggbEpoch=${restoreEpoch}`,true).catch(()=>{});}};
}
module.exports={createGeogebraHost};
