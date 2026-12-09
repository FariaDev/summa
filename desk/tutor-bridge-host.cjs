// @ts-check
'use strict';

const pendingCore=require('./src/generated/pending.core.js').default;
const {createUsageEvents}=require('./src/study-data/usage-events.cjs');
const {message}=require('./src/i18n.mjs');

/* Ponte do tutor da conversa ativa (#43 fase 2: saiu do main.cjs): liga o
   OpenCode (#57), repassa os eventos para a janela e desfaz tudo na troca.
   Sessões antigas (Pi ou Claude) são só leitura (#721 etapa 2). */

/**
 * Cria a ponte do tutor sobre o estado vivo do main.
 * Recebe o `live` (sessão, matéria, ponte, concessões, janela e os serviços
 * criados depois), o log e as funções do motor do tutor; devolve connect, assertIdle, stopBridge, parkBridge e stopParkedBridges (#641).
 * @param {{live: import('./main.cjs').DeskLive, runtime: string,
 *   pendingDialogs: Set<string>,
 *   appendLog: import('./types/host-deps').AppendLog,
 *   captureActivityScope: () => import('./activity-host.cjs').ActivityScope,
 *   engine: import('./types/main-hosts').TutorEngineHost['engine'],
 *   openCodeTutor: ReturnType<typeof import('./opencode-tutor-host.cjs').createOpenCodeTutorHost>}} options
 * @example const {connect,stopBridge}=createTutorBridgeHost({live,runtime,pendingDialogs,appendLog,...});
 */
function createTutorBridgeHost({live,runtime,pendingDialogs,appendLog,captureActivityScope,engine,openCodeTutor}){
  /* O cofre lê a chave de forma assíncrona: duas conexões pedidas juntas
     compartilham a mesma montagem em vez de subir duas pontes. A geração
     descarta a montagem que o stopBridge atravessou (#r5-D). */
  let connecting=null;let bridgeSeq=0;
  /* Pontes OpenCode estacionadas por conversa (#641): a troca de matéria não
     derruba a ponte ociosa da conversa anterior; ela volta quente (serve,
     MCP da pasta, sessão, SSE e concessões) e nunca recebe turno da conversa
     nova — quem pede a ponte é sempre o `live.session` da vez. O teto é
     pequeno porque cada estacionada segura um SSE e um MCP no serve. */
  const parkedBridges=new Map();
  const MAX_PARKED_BRIDGES=3;
  /** @typedef {{bridge: {engine: string, _stopped?: boolean, stop: (options: {reason: string, keepStarting: boolean}) => unknown, removeAllListeners?: () => void}, activityGrant: {token: string}|null, tutorMaterialGrant: {token: string}|null, activityCalls: ReturnType<typeof import('./src/agents/opencode-activity-calls.cjs').createOpenCodeActivityCalls>|null}} ParkedBridgeEntry */
  /** @param {ParkedBridgeEntry} entry @param {{reason: string, keepStarting?: boolean}} options */
  function stopParkedBridge(entry,{reason,keepStarting=true}){
   if(entry.activityGrant)live.activityBridge.revoke(entry.activityGrant.token);
   if(entry.tutorMaterialGrant)live.tutorMaterialBridge.revoke(entry.tutorMaterialGrant.token);
   try{entry.bridge.removeAllListeners?.();}catch{/* ponte já parou */}
   try{entry.bridge.stop?.({reason,keepStarting});}catch{/* ponte já parou */}
  }
  function connect(){
   if(live.bridge)return Promise.resolve(live.bridge);
   const parked=parkedBridges.get(live.session);
   if(parked){
    parkedBridges.delete(live.session);
    if(engine()==='opencode'&&!parked.bridge._stopped&&parked.bridge.engine==='opencode'){
     live.bridge=parked.bridge;live.activityGrant=parked.activityGrant;live.tutorMaterialGrant=parked.tutorMaterialGrant;
     openCodeTutor.rememberActivityCalls(parked.activityCalls);
     return Promise.resolve(live.bridge);
    }
    stopParkedBridge(parked,{reason:'ponte estacionada inutilizável',keepStarting:true});
   }
   if(!connecting){const own=openBridge(bridgeSeq);connecting=own;own.catch(()=>{}).finally(()=>{if(connecting===own)connecting=null;});}
   return connecting;
  }
  async function openBridge(seq){
  /* OpenCode (#57): servidor da Mesa, MCP `mesa` e serviço nativo. */
  if(!live.bridge&&engine()==='opencode')live.bridge=openCodeTutor.connect();
  /* Sessão antiga (Pi ou Claude) é só leitura: não há motor para ligar. */
  if(!live.bridge)throw Error(message('tutor.error.legacyReadOnly'));
  if(!live.bridge._mesaBound){
   live.bridge._mesaBound=true;const sourceSession=live.session;
   const usageEvents=createUsageEvents({session:sourceSession,engine:()=>engine(),record:payload=>live.studyServices.usage(payload)});
   live.bridge.on('event',e=>{
    if(live.bridge==null||sourceSession!==live.session)return;
    e={...e,conversationId:sourceSession};
    usageEvents(e);
    if(e.type==='agent_request_cancelled')pendingDialogs.delete(e.id);
    if(['auto_retry_start','summarization_retry_scheduled'].includes(e.type)&&Number(e.attempt)>Number(pendingCore.maxAutoRetries())){
     live.bridge.breakConnection(Error(message('err.tutor.retryLimit')));return;
    }
    /* Aviso da ponte: fica no desk.log — o usuário não precisa ver, e o turno
       segue vivo. Exceção: `OPENCODE_MCP_FAILED` (#55) também vira toast no
       renderer, porque as ferramentas da Summa faltando mudam o que o tutor
       consegue fazer. Erro de verdade continua em `desk_error`, que a UI
       trata como queda. */
    if(e.type==='desk_warn')try{appendLog('rpc',e.message,{level:'warn'});}catch{/* o log não pode falhar o tratador de eventos */}
    if(e.type==='extension_ui_request'&&['select','confirm','input','editor','question'].includes(e.method)&&typeof e.id==='string'){
     pendingDialogs.add(e.id);
     if(pendingDialogs.size>32){
      const evicted=pendingDialogs.values().next().value;pendingDialogs.delete(evicted);
      try{const b=live.bridge;b.respond({id:evicted,cancelled:true});}catch{/* ponte já parou: o pedido evictado some do mesmo jeito */}
     }
    }
    if(live.win&&!live.win.isDestroyed())live.win.webContents.send('pi-event',e);
   });
    live.bridge.on('stderr',text=>{if(live.bridge==null||sourceSession!==live.session)return;try{appendLog(engine(),text,{level:'warn',stream:'stderr'});}catch{/* o log não pode falhar o tratador de eventos */}});
   }
   /* O stopBridge atravessou a montagem: descarta sem ressuscitar (#r5-D). */
   if(seq!==bridgeSeq){const staleBridge=live.bridge;try{staleBridge?.stop?.();}catch{}if(live.bridge===staleBridge)live.bridge=null;throw Error(message('tutor.error.cancelled'));}
   return live.bridge;
  }
 async function assertIdle(message){
  if(!live.bridge)return;
  const busy=typeof live.bridge.isTurnActive==='function'?live.bridge.isTurnActive():live.bridge.isRunning();
  if(busy)throw Error(message);
 }
  /* `reason` e `keepStarting` ficam no desk.log e no dono do serve (#538): a
     troca de matéria/sessão mantém a subida em voo (o servidor é um só), e a
     desistência da pessoa aborta. Sem a linha, o motivo do cancelamento sumia
     junto com a conversa trocada. */
  function stopBridge(reason='motivo não informado',{keepStarting=true}={}){
  try{appendLog('tutor',`Ponte do tutor parada: ${reason}`);}catch{/* o log não pode impedir a parada */}
  bridgeSeq+=1;connecting=null;live.reviewProposalHost?.cancelAll('session');
  live.materialPreviewHost.cancel();
  live.activityPreview?.clearDrafts?.();
  live.activityHost.invalidate();
  live.activityGeneration++;
  if(live.activityGrant){live.activityBridge.revoke(live.activityGrant.token);
   live.activityGrant=null;}if(live.tutorMaterialGrant){live.tutorMaterialBridge.revoke(live.tutorMaterialGrant.token);
   live.tutorMaterialGrant=null;}live.sidechatManager?.suspend('troca de sessão ou matéria');
  openCodeTutor.release();
  live.bridge?.removeAllListeners();
  live.bridge?.stop({reason,keepStarting});
  live.bridge=null;
  /* Parar de verdade também derruba as estacionadas (#641): a geração avança
     e a concessão que elas capturaram deixa de valer. */
  for(const [descriptor,entry] of parkedBridges){parkedBridges.delete(descriptor);stopParkedBridge(entry,{reason,keepStarting});}
  pendingDialogs.clear();}
  /* Estaciona a ponte OpenCode ociosa da conversa corrente (#641): sem turno,
     sem subida em voo e sem parada, ela fica guardada pela conversa e volta
     no `connect()` seguinte dela. Fora dessas condições devolve `false` e
     quem chama usa o `stopBridge` de hoje. A geração NÃO avança: é a que a
     concessão estacionada capturou, e o `stopBridge` (que avança) descarta
     as estacionadas. Quem chama já barrou o turno (`assertIdle`).
   @param {string} reason o motivo, para o log
   @returns {boolean} `true` quando a ponte ficou estacionada
   @example if(!parkBridge('troca de matéria para algebra'))stopBridge('troca de matéria para algebra'); */
  function parkBridge(reason='motivo não informado'){
   const bridge=live.bridge;
   /* Operação em voo não estaciona (#641 revisão): retry/configurar passam
      pelo assertIdle, então a ponte ocupada é que decide. */
   if(!bridge||bridge.engine!=='opencode'||bridge._stopped||bridge.adapter?.binding||bridge.isTurnActive?.()||bridge._busy?.())return false;
   try{appendLog('tutor',`Ponte do tutor estacionada: ${reason}`);}catch{/* o log não pode impedir o estacionamento */}
   bridgeSeq+=1;connecting=null;
   live.reviewProposalHost?.cancelAll('session');
   live.materialPreviewHost.cancel();
   live.activityPreview?.clearDrafts?.();
   live.activityHost.invalidate();
   live.sidechatManager?.suspend('troca de sessão ou matéria');
   const descriptor=live.session;
   parkedBridges.delete(descriptor);
   parkedBridges.set(descriptor,{bridge,activityGrant:live.activityGrant,tutorMaterialGrant:live.tutorMaterialGrant,activityCalls:openCodeTutor.forgetActivityCalls(bridge)});
   live.activityGrant=null;live.tutorMaterialGrant=null;
   while(parkedBridges.size>MAX_PARKED_BRIDGES){
    const oldest=parkedBridges.keys().next().value;const evicted=parkedBridges.get(oldest);parkedBridges.delete(oldest);
    if(evicted)stopParkedBridge(evicted,{reason:`ponte estacionada descartada ao estacionar ${descriptor}`,keepStarting:true});
   }
   live.bridge=null;
   pendingDialogs.clear();
   return true;}
  /* Para todas as estacionadas de uma vez (#641 revisão): o encerramento do
     app descarrega as mensagens pendentes de cada uma em vez de deixar o
     serve morrer com ponte aberta. A ponte ativa segue o caminho dela.
   @param {string} reason o motivo, para a parada de cada ponte
   @example stopParkedBridges('encerrando o aplicativo'); */
  function stopParkedBridges(reason='encerrando o aplicativo'){
   for(const [descriptor,entry] of parkedBridges){parkedBridges.delete(descriptor);stopParkedBridge(entry,{reason,keepStarting:false});}
  }
 return {connect,assertIdle,stopBridge,parkBridge,stopParkedBridges};
}

module.exports={createTutorBridgeHost};
