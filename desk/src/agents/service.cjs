// @ts-check
// Transitional facade: the renderer keeps its IPC names while each engine owns
// its transport. No extra process is created for a Claude conversation.
const {EventEmitter}=require('node:events');
const crypto=require('node:crypto');
const {boundMessages}=require('./conversations.cjs');
const {appendPendingMessage}=require('./conversation-turn.cjs');
const {injectTurnMarks,saveTurnMark}=require('./turn-marks.mts');
const {rendererEvent}=require('./agent-service-events.mts');const {persistRecoveredSelection}=require('./recovered-selection.mts');
const {parseSlashCommand}=require('./opencode-commands.cjs');
const {message: uiMsg}=require('../i18n.mjs');
const {invalidValue}=require('../error-detail.mjs');
const {markedImagesOf, markedImageMessage, markOf}=require('../pdf/marked-pages.mjs');
const capsCore=require('../generated/agentcaps.core.js').default;
const deliveryCore=require('../generated/agentdelivery.core.js').default;
/* Teto do que uma queda dura perde de um turno longo (#116): sem isto, o processo
   morto antes do `turn_end` levava tudo que já estava na tela. */
const PENDING_MESSAGES_FLUSH_MS=8000;
/* Marcas de Parar guardadas para prompts que ainda vão chegar: o renderer tem
   no máximo um envio em preparação, então poucas bastam (review r5-A). */
const MAX_CANCELLED_ATTEMPTS=8;
/* Caps por motor (#57): Claude e OpenCode têm os seus; qualquer outro nome
   (inclusive o histórico Pi) fica com `unknownCaps` (tudo fechado). Com os
   controles lidos do motor, Claude e OpenCode ganham modelo/esforço. */
const STRUCTURAL_CAPS={claude:()=>capsCore.claudeCaps(),opencode:()=>capsCore.opencodeCaps()};
const CONTROL_CAPS={claude:(model,effort)=>capsCore.claudeControlCaps(model,effort),opencode:(model,effort)=>capsCore.opencodeControlCaps(model,effort)};
function capabilities(engine,controls=null){
 const own=(table)=>typeof engine==='string'&&Object.hasOwn(table,engine)?table[engine]:null;
 const controlled=controls?own(CONTROL_CAPS):null;
 const structural=own(STRUCTURAL_CAPS)||(()=>capsCore.unknownCaps());
 const chosen=controlled?controlled(controls.modelSelection===true,controls.effort===true):structural();
 /* `retryLastTurn` (#164) é do transporte, não do catálogo de modelos: só o
    OpenCode tem o revert por fronteira que refaz sem duplicar a pergunta. O
    Claude fica com false e o serviço recusa com a frase do catálogo. */
 const {$,...caps}=chosen;return {...caps,retryLastTurn:engine==='opencode'};
}
function metadata(engine,controls=null){const caps=capabilities(engine,controls);return {engine,caps,capabilities:caps};}
/* Mesma parte na mensagem repetida (#66): a chamada casa pelo id, o resultado
   pelo `toolCallId` e o texto pelo conteúdo; o resto só entra se for novo. */
function samePart(left,right){
 if(left===right)return true;
 if(!left||!right||typeof left!=='object'||typeof right!=='object'||left.type!==right.type)return false;
 if(left.type==='toolCall')return String(left.id||'')===String(right.id||'');
 if(left.type==='toolResult')return String(left.toolCallId||'')===String(right.toolCallId||'');
 if(left.type==='text')return String(left.text||'')===String(right.text||'');
 if(left.type==='thinking')return String(left.thinking??left.text??'')===String(right.thinking??right.text??'');
 if(left.type==='image')return String(left.source??left.data??left.attachment??'')===String(right.source??right.data??right.attachment??'');
 return false;
}
/* Serviço de motor nativo (Claude e OpenCode; #57): o MESMO conjunto de tipos
   de request para os dois. O que um motor não tem (steer, comandos, medidor,
   compactação) sai dos caps do núcleo e dos métodos opcionais do adaptador —
   a #58 liga no Claude sem mudar o serviço. As regras de entrega (canBegin,
   canSteer, outcome, mayRetry) são as de `agentdelivery.bend`. */
class NativeService extends EventEmitter{
 /**
  * @param {{adapter: import('../../types/agent').EngineAdapter, engine: string, onEvent?: (event: Record<string, any>) => void,
  *   onMessages?: (messages: import('../../types/agent').AgentMessage[], meta: {importedPrefixLength: number}) => void,
  *   onInit?: (event: import('../../types/agent').AgentInitEvent) => void, onSelection?: (patch: object) => void,
  *   lastTurn?: () => ({user: string, messageId: string}|null),
  *   onTurn?: (turn: {user: string, messageId: string, retry?: boolean}) => void,
  *   resolveImages?: (parts: object[]) => object[],
  *   persistTurnMark?: ((mark: Record<string, any>) => void)|null,
  *   readTurnMarks?: (() => Array<Record<string, any>>)|null,
  *   uncertain?: boolean, messages?: import('../../types/agent').AgentMessage[], importedPrefixLength?: number}} options
  */
 constructor({adapter,engine,onEvent,onMessages,onInit,onSelection,lastTurn=null,onTurn=null,resolveImages=null,persistTurnMark=null,readTurnMarks=null,uncertain=false,messages=[],importedPrefixLength=0}){
  /* Sem motor declarado o serviço não nasce (#721): o padrão antigo
     `'claude'` reabria o motor invisível para quem esquecesse o campo. */
  if(typeof engine!=='string'||!engine)throw Error(invalidValue('engine',engine,'string(1..)'));
  super();this.engine=engine;this.uncertain=uncertain===true;this.adapter=adapter;this.messages=messages;this.onMessages=onMessages;this.onSelection=onSelection;
  this._readTurn=typeof lastTurn==='function'?lastTurn:null;this._onTurn=typeof onTurn==='function'?onTurn:null;this._resolveImages=typeof resolveImages==='function'?resolveImages:null;
  this._persistTurnMark=typeof persistTurnMark==='function'?persistTurnMark:null;this._readTurnMarks=typeof readTurnMarks==='function'?readTurnMarks:null;
  /* Pacote exato do último envio aceito (#164): o texto montado pelo main e as
     imagens já validadas. Vive só em memória; o descritor guarda o id do motor
     e as mensagens, sem duplicar arquivo grande. */
  this._lastPrompt=null;this._lastTurnMemory=null;
  this.importedPrefixLength=Number.isInteger(importedPrefixLength)?Math.max(0,Math.min(messages.length,importedPrefixLength)):0;
  this._messagesPending=false;this._flushTimer=null;this._flushFailed=false;this._partials=new Map();
  /* Páginas marcadas (#113): a imagem chega no `tool_end` e vira uma mensagem
     visível depois da chamada. `_pendingMarkedImages` espera o `message_end`
     que carrega o `toolCall` (OpenCode); `_markedMessages` impede duplicar. */
  this._pendingMarkedImages=new Map();this._markedMessages=new Set();
  /* O chat lateral tem UI própria e está fora do #113: a página marcada não
     entra no descritor dele. */
  this._markedPages=!/(^|[\\/])sidechats[\\/]/.test(String(adapter?.conversationId||''));
  this.adapter.cacheHistory?.(this.messages,this.importedPrefixLength);
  /* Parar pode chegar entre o Enviar e o prompt sair (conexão/controles):
     o pedido fica marcado e o `_prompt` desiste antes do aceite. A marca é do
     ENVIO (attemptId + sequência ativa), nunca global: o próximo Enviar nasce
     limpo e não apaga a marca do anterior (#r5-A). */
  this._cancelledAttempts=new Set();this._cancelledSeqs=new Set();this._activePrompts=new Map();this._sendSeq=0;this._stopped=false;
  /** @type {Map<string, import('../../types/agent').AgentMessage>} */
  this._pendingUsers=new Map();
  /** @type {Map<string, string>} */
  this._pendingServerIds=new Map();
  adapter.on('event',e=>{
   if((e.type==='delivery'&&e.status==='uncertain')||(e.type==='turn_end'&&e.uncertain===true))this.uncertain=true;
   if(e.type==='turn_start'&&e.id&&e.messageId)this._pendingServerIds.set(String(e.id),String(e.messageId));
   if(e.type==='delivery'&&e.status==='accepted')this._acceptUser(e.id);
   if(e.type==='init'){try{onInit?.(e);}catch{this.emit('event',{type:'desk_warn',conversationId:e.conversationId,message:this._t('metaFail')});}}
   if(e.type==='message_delta')this._notePartial(e);
   if(this._markedPages&&e.type==='tool_end'){
    const images=markedImagesOf(e);
    /* Sem `marcas`, a imagem da página continua só para o tutor: o renderer
       não recebe o bloco cru do resultado. */
    const {images:_raw,...rest}=e;
    e=images.length?{...rest,images}:rest;
    if(images.length)this._rememberMarkedImages(e,images);
   }
   if(e.type==='message_end'&&e.message&&['user','assistant'].includes(e.message.role)){
    const m=e.message;this._settlePartial(m);this._rememberMessage(m);
    if(this._markedPages)this._attachPendingMarkedImages(m);
   }
   /* O fim do turno (inclusive erro/incerteza) é o ponto único dos
      `message_end` adiados (#116). `stop()` e `abort()` também descarregam,
      porque o motor pode morrer sem emitir `turn_end`. */
   if(e.type==='turn_end'){this._partials.clear();if(this._markedPages)this._flushPendingMarkedImages();this.flush();}
   /* #551: a recusa grava a marca na hora, independente do padrão; o aviso
      atrasado só troca o texto e o estado. Serviço parado não escreve. */
   if(e.type==='model_refusal'||e.type==='provider_auth')saveTurnMark({event:e,state:e.type==='model_refusal'?'pending':'pick',stopped:this._stopped,persist:this._persistTurnMark,onError:()=>this.emit('event',{type:'desk_warn',conversationId:e.conversationId,message:this._t('cacheFail')})});
   if(e.type==='warning'&&e.code==='OPENCODE_MODEL_UNAVAILABLE'&&e.turnId){saveTurnMark({event:e,state:e.applied===true?'fallback':'pick',stopped:this._stopped,persist:this._persistTurnMark,onError:()=>this.emit('event',{type:'desk_warn',conversationId:e.conversationId,message:this._t('cacheFail')})});persistRecoveredSelection({event:e,stopped:this._stopped,onSelection:this.onSelection,onError:()=>this.emit('event',{type:'desk_warn',conversationId:e.conversationId,message:this._t('cacheFail')})});}
   onEvent?.(e);const event=rendererEvent(e);if(event)this.emit('event',event);
  });
 }
 /* #66: o leitor do OpenCode fecha a mensagem do passo antes da ferramenta e
    manda o `message_end` da chamada depois com o MESMO `uuid`. Descartar o
    segundo deixava o descritor sem o `toolCall` (e sem o resultado inline do
    #146) até o `connect` reaplicar o histórico do servidor; reabrir antes
    disso punha o quadro pelo `createdAt`. O dedupe por `uuid` continua: só as
    partes que faltam entram na mensagem já gravada. */
 _rememberMessage(message){
  const at=message.uuid?this.messages.findLastIndex(item=>item.uuid===message.uuid):-1;
  if(at<0){this.messages.push(message);this._deferMessages();return;}
  const current=this.messages[at];
  /* Conteúdo em texto puro vira parte de texto: a mescla não pode apagá-lo. */
  const content=Array.isArray(current.content)?current.content:typeof current.content==='string'&&current.content?[{type:'text',text:current.content}]:[];
  if(!Array.isArray(message.content))return;
  let changed=false;
  for(const part of message.content){
   const known=content.find(item=>samePart(item,part));
   if(!known){content.push(part);changed=true;continue;}
   if(known.type==='toolCall')for(const key of ['result','isError','endedAt'])if(Object.hasOwn(part,key)&&known[key]!==part[key]){known[key]=part[key];changed=true;}
  }
  if(changed){current.content=content;this._deferMessages();}
 }
 /** Texto do catálogo com o nome do motor (`claude.svc.busy`, `opencode.svc.busy`…). @param {string} key */
 _t(key){return uiMsg(this.engine==='opencode'?`opencode.svc.${key}`:`claude.svc.${key}`);}
 /* A mensagem da página marcada entra DEPOIS da chamada (#113): no Claude ela
    já está em `messages`; no OpenCode o `message_end` do passo chega depois do
    `tool_end`, então a imagem espera. */
 _rememberMarkedImages(event,images){
  const id=String(event.id??'');
  if(!id)return;
  const at=this.messages.findLastIndex(message=>Array.isArray(message?.content)&&message.content.some(part=>part?.type==='toolCall'&&String(part.id??'')===id));
  if(at>=0)this._insertMarkedImageMessage(at+1,images,id);
  else this._pendingMarkedImages.set(id,images);
 }
 _attachPendingMarkedImages(message){
  if(!this._pendingMarkedImages.size||!Array.isArray(message?.content))return;
  const ids=new Set(message.content.filter(part=>part?.type==='toolCall').map(part=>String(part.id??'')));
  for(const id of ids){
   const images=this._pendingMarkedImages.get(id);
   if(!images)continue;
   this._pendingMarkedImages.delete(id);
   const at=this.messages.findLastIndex(item=>item===message||(message.uuid&&item.uuid===message.uuid)||(message.id&&item.id===message.id));
   this._insertMarkedImageMessage(at>=0?at+1:this.messages.length,images,id);
  }
 }
 _flushPendingMarkedImages(){
  if(!this._pendingMarkedImages.size)return;
  for(const [id,images] of this._pendingMarkedImages)this._insertMarkedImageMessage(this.messages.length,images,id);
  this._pendingMarkedImages.clear();
 }
 _isMarkedImageMessage(message){
  return message?.role==='assistant'&&Array.isArray(message.content)&&message.content.some(part=>part?.type==='image'&&markOf(part.source));
 }
 _insertMarkedImageMessage(at,images,id){
  const key=`${id}|${images.map(image=>image.source).join(',')}`;
  if(this._markedMessages.has(key))return;
  this._markedMessages.add(key);
  let index=Math.max(0,Math.min(at,this.messages.length));
  while(index<this.messages.length&&this._isMarkedImageMessage(this.messages[index]))index++;
  this.messages.splice(index,0,markedImageMessage(images,Date.now(),id));
  this._saveMessages();
 }
 _saveMessages(){
  this._rememberMessages();
  this.flush();
 }
 /* Atualiza a lista em memória e o cache do adaptador na hora; a gravação em
    disco espera o fim do turno (#116) ou o teto de tempo: no máximo uma por
    intervalo, e só se chegou mensagem. */
 _deferMessages(){
  this._rememberMessages();
  this._armFlush();
 }
 _armFlush(){
  if(this._flushTimer)return;
  this._flushTimer=setTimeout(()=>{
   this.flush();
   /* Falha de gravação não desarma o teto (3ª revisão do release): o turno
      longo ainda pode cair antes do `turn_end`. */
   if(this._messagesPending)this._armFlush();
  },PENDING_MESSAGES_FLUSH_MS);
  this._flushTimer.unref?.();
 }
 /* Texto em andamento (3ª revisão do release): um passo longo fica dezenas de
    segundos sem `message_end`, e o que já estava na tela sumia numa queda dura.
    O parcial só vai para o disco: a lista em memória e o cache do adaptador
    continuam só com mensagens completas. */
 /** @param {{messageId?: any, kind?: any, delta?: any}} options */
 _notePartial({messageId,kind,delta}){
  if(typeof delta!=='string'||!delta)return;
  const key=messageId??'';
  const entry=this._partials.get(key)||{text:'',thinking:''};
  if(kind==='thinking')entry.thinking+=delta;else entry.text+=delta;
  this._partials.set(key,entry);
  this._messagesPending=true;
  this._armFlush();
 }
 /** @param {{id?: any, uuid?: any}} options */
 _settlePartial({id,uuid}){
  const known=this._partials.delete(id)||this._partials.delete(uuid);
  if(!known)this._partials.clear();
 }
 _messagesWithPartials(){
  if(!this._partials.size)return this.messages;
  const partials=[...this._partials].filter(([,entry])=>entry.text.trim()||entry.thinking.trim()).map(([key,entry])=>({
   role:'assistant',...(key?{id:key,uuid:key}:{}),
   content:[...(entry.text?[{type:'text',text:entry.text}]:[]),...(entry.thinking?[{type:'thinking',thinking:entry.thinking}]:[])]
  }));
  return [...this.messages,...partials];
 }
 /* O aceite só atualiza a memória, o cache do adaptador e o arquivo pequeno
    do turno (#119): a conversa inteira sai numa gravação no `turn_end`. A
    fala pendente no arquivo pequeno evita que a pergunta suma se o app morrer
    antes dessa gravação (ou antes do teto de 8 s). */
 _acceptUser(id){
  if(!this._pendingUsers.has(id))return;
  const user=this._pendingUsers.get(id);
  if(!user)return;
  /* #551: o id do servidor (`msg_…`) é a chave que o histórico do servidor
     devolve na reabertura; o uuid local fica como alternativa. */
  const serverId=this._pendingServerIds.get(String(id));
  if(serverId)user.serverId=serverId;
  this._pendingServerIds.delete(String(id));
  this.messages.push(user);this._pendingUsers.delete(id);this._rememberMessages();
  this._rememberPendingUser(user);
 }
 _rememberPendingUser(user){
  const file=typeof this.adapter.conversationId==='string'?this.adapter.conversationId:'';
  if(!file)return;
  try{appendPendingMessage(file,user);}
  catch{this.emit('event',{type:'desk_warn',message:this._t('cacheFail')});}
 }
 _rememberMessages(){
  const before=this.messages.length;
  this.messages=boundMessages(this.messages);
  this.importedPrefixLength=Math.max(0,this.importedPrefixLength-(before-this.messages.length));
  // O adaptador e o descritor recebem a MESMA fronteira importado/nativo.
  this.adapter.cacheHistory?.(this.messages,this.importedPrefixLength);
  this._messagesPending=true;
 }
 /**
  * Grava agora o que ficou pendente do turno. Idempotente: sem pendência não
  * toca no descritor.
  * @returns {void}
  * @example service.flush();
  */
 flush(){
  clearTimeout(this._flushTimer);this._flushTimer=null;
  if(!this._messagesPending)return;
  if(!this.onMessages){this._messagesPending=false;return;}
  try{this.onMessages(this._messagesWithPartials(),{importedPrefixLength:this.importedPrefixLength});this._messagesPending=false;this._flushFailed=false;}
  catch{
   if(this._flushFailed){this._armFlush();return;}
   this._flushFailed=true;
   this.emit('event',{type:'desk_warn',message:this._t('cacheFail')});
   /* A gravação direta falhou fora do teto (aceite, fim de turno): rearma
      para o intervalo tentar de novo, sem aviso a cada tentativa (#116). */
   this._armFlush();
  }
 }
 markedMessages(){return injectTurnMarks(this.messages,this._readTurnMarks?.()||[]);} /* #653: fonte única das marcas do get_messages e do canal lateral/Livros. */
 _busy(){return !!this._sending||!!this._retrying||!!this._configuring||!!this.adapter.snapshot().busy;}
 _cancelled(){const error=/** @type {Error & {code?: string, cancelled?: boolean, notSent?: boolean}} */ (Error(uiMsg('tutor.error.cancelled')));error.cancelled=true;error.notSent=true;return error;}
 isRunning(state){return !!(this._busy()||state?.isStreaming||state?.isCompacting||this.adapter.snapshot().compacting);}
 /* Turno em voo para navegação: conectar/configurar controles não conta. O
    MCP do OpenCode pode demorar no macOS; trocar de matéria, salvar Ajustes ou
    apagar matéria não pode esperar por isso. */
 isTurnActive(state){return !!(this._sending||this.adapter.snapshot().busy||state?.isStreaming||state?.isCompacting||this.adapter.snapshot().compacting);}
 /** @param {string} text @returns {Error & {code?: string, notSent?: boolean}} */
 _refuse(text){const e=/** @type {Error & {code?: string, notSent?: boolean}} */ (Error(text));e.notSent=true;return e;}
  async request(type,args={}){
   /* Ponte parada (troca de sessão, save-config): não responde como vivo (#r5-D). */
   if(this._stopped)throw this._cancelled();
   if(type==='get_state'){await this.adapter.connect();const s=this.adapter.snapshot();return {model:s.model,thinkingLevel:s.thinkingLevel,selection:this.adapter.controlsSnapshot?.().selection,isStreaming:!!s.busy,isCompacting:!!s.compacting,pendingMessageCount:0,canRetryLastTurn:this._canRetryLastTurn()};}
  if(type==='initialize_controls'||type==='set_controls')return this._controls(type,args);
  if(type==='get_messages'){
   const list=await this.adapter.history().catch(()=>[]);if(list.length&&(!this.messages.length||(this.adapter.historyComplete!==false&&list.length>=this.messages.length))){this.messages=list;this._saveMessages();}return {messages:this.markedMessages()};
  }
  if(type==='get_available_models'){
   const controls=this.adapter.controlsSnapshot?.();const models=controls?.models||[];
   if(this.engine!=='claude')return {models};
   return {models:controls?.modelSelection&&!models.some(m=>m.id==='')?[{provider:'anthropic',id:'',name:uiMsg('claude.model.default')},...models]:models};
  }
  if(type==='get_controls')return this.adapter.controlsSnapshot?.()||{models:[],levels:[],selection:{model:null,effort:null},modelSelection:false,effort:false};
  if(type==='get_commands')return {commands:await this._commands()};
  if(type==='get_session_stats'){const usage=capabilities(this.engine).contextUsage?await this.adapter.sessionUsage?.().catch(()=>null):null;return usage?{contextUsage:usage}:{};}
  if(type==='clear_queue')return {};
  if(type==='abort'){
   const target=typeof args.attemptId==='string'&&args.attemptId?args.attemptId:'';
   const abortSeq=this._sendSeq;
   /* A marca precisa existir ANTES do prompt: entre o pi-prompt do renderer e o
      `_prompt` há o connect e o contexto no main, e o Parar dessa janela só
      chega aqui como marca. Parar sem envio que a consuma deixaria a marca
      para sempre (review r5-A): guarda só as mais recentes. */
   if(target){this._cancelledAttempts.delete(target);this._cancelledAttempts.add(target);}
   while(this._cancelledAttempts.size>MAX_CANCELLED_ATTEMPTS)this._cancelledAttempts.delete(this._cancelledAttempts.values().next().value);
   /* Marca aquele envio e todos os anteriores ainda não entregues (#r5-A):
      foto dos ativos agora; envio novo depois daqui nasce limpo. O Parar
      acorda quem está preso antes do token (#r5-E). */
   const stopError=this._cancelled();
   for(const [seq,entry] of this._activePrompts){this._cancelledSeqs.add(seq);entry.wake?.(stopError);}
   try{return await this.adapter.cancel();}finally{
    /* Libera a vaga só do envio que o abort encerrou (#r5-B): com outro envio
       em voo (steer durante o interrupt), a sequência mudou e a vaga é dele. */
    if(this._sendSeq===abortSeq){this._sendSeq+=1;this._sending=false;}
    this.flush();
   }
  }
  if(type==='compact'){if(!this.adapter.compact||!capabilities(this.engine).compact)throw this._refuse(this._t('noControl'));return this.adapter.compact(args);}
  if(type==='prompt')return this._prompt(args);
  throw Error(this._t('noControl'));
 }
 async _controls(type,args){
  if(!deliveryCore.canChangeControls(this._busy(),false,false,!!this.uncertain))throw Error(this._t('waitTurn'));
  /* Carregar o catálogo é leitura, não troca: o connect/MCP pode demorar no
     macOS e não pode fechar o steer nem a navegação. */
  if(type==='initialize_controls'){
   await this.adapter.connect();
   return this.adapter.initializeControls?await this.adapter.initializeControls(args):{};
  }
  this._configuring=true;
  try{
   await this.adapter.connect();
   if(!this.adapter.setControls)throw Error(this._t('noControls'));
   return await this.adapter.setControls(args.selection,{persistSelection:patch=>this.onSelection?.(patch)});
  }finally{this._configuring=false;}
 }
 /** @returns {Promise<Array<{name: string, description: string}>>} */
 async _commands(){
  if(!this.adapter.commands||!capabilities(this.engine).commands)return [];
  const list=await this.adapter.commands().catch(()=>[]);return Array.isArray(list)?list:[];
 }
  /* O id do motor da última pergunta (#164): o descritor é a fonte entre
     aberturas; a memória cobre o caso em que a gravação falhou. */
  _lastTurnInfo(){
   /* A memória é sempre o turno mais novo DESTA ponte; o descritor cobre a
      conversa reaberta, em que ainda não houve envio. */
   if(this._lastTurnMemory)return this._lastTurnMemory;
   if(this._readTurn){try{const turn=this._readTurn();if(turn&&typeof turn==='object')return turn;}catch{/* descritor ilegível: sem turno para refazer */}}
   return null;
  }
  _canRetryLastTurn(){return capabilities(this.engine).retryLastTurn===true&&!!this._lastTurnInfo()?.messageId&&this._lastUserIndex()>=0;}
  _lastUserIndex(){for(let i=this.messages.length-1;i>=0;i-=1)if(this.messages[i]?.role==='user')return i;return -1;}
  /* O pacote do refazer: o texto exato montado no main (contexto, refs, PDFs,
     menções) e as imagens já validadas. A memória vence quando é o MESMO
     turno; reabrir a conversa cai nas mensagens do descritor. */
  _retryPackage(index){
   const message=/** @type {Record<string, any>} */ (this.messages[index]||{});
   const parts=Array.isArray(message.content)?message.content:[];
   const text=parts.filter(part=>part&&part.type==='text').map(part=>String(part.text||'')).join('\n');
   const images=parts.filter(part=>part&&part.type==='image');
   const memory=this._lastPrompt;
   if(memory&&typeof memory.text==='string'&&memory.text===text)return {text:memory.text,images:Array.isArray(memory.images)?memory.images:images};
   /* #4: depois de reabrir, o descritor guarda a referência do anexo; o
      reenvio precisa dos bytes, nunca do nome do arquivo. */
   return {text,images:this._resolveImages?this._resolveImages(images):images};
  }
  /**
   * Refaz a última pergunta no OpenCode (#164) sem duplicá-la: marca o revert
   * na fala do aluno, reenvia o MESMO pacote e deixa o prompt comitar o
   * revert. Falha antes do aceite desfaz o revert e restaura o histórico;
   * falha no revert não reenvia nada.
   * @returns {Promise<{streaming: boolean, retried: true, messageId?: string}>}
   * @example await service.retryLastTurn();
   */
  async retryLastTurn(){
   if(this._stopped)throw this._cancelled();
   if(capabilities(this.engine).retryLastTurn!==true){const error=this._refuse(this._t('noControl'));error.code='RETRY_UNSUPPORTED';throw error;}
   if(this._busy()){const error=this._refuse(this._t('busy'));error.code='RETRY_BUSY';throw error;}
   if(this.uncertain){const error=this._refuse(this._t('uncertain'));error.code='RETRY_UNCERTAIN';throw error;}
   const turn=this._lastTurnInfo();
   if(!turn){const error=this._refuse('Não há pergunta recente para refazer nesta sessão.');error.code='RETRY_NO_TURN';throw error;}
   if(!turn.messageId){const error=this._refuse('A última pergunta não tem o id do motor; refazer duplicaria a pergunta, então nada foi enviado.');error.code='RETRY_NO_ENGINE_ID';throw error;}
   const index=this._lastUserIndex();
   if(index<0){const error=this._refuse('Não há pergunta recente para refazer nesta sessão.');error.code='RETRY_NO_TURN';throw error;}
   const pkg=this._retryPackage(index);
   if(!pkg.text.trim()){const error=this._refuse('A última pergunta está vazia; nada foi reenviado.');error.code='RETRY_EMPTY';throw error;}
   const previous=this.messages.slice();
   /* Ocupado desde já (revisão do #169): sem a marca, uma pergunta nova ou um
      segundo clique passava durante o await do stage, comitava o revert no
      lugar do refazer e trocava a ordem. A marca cai no mesmo tick em que o
      `_deliverPrompt` liga `_sending`, então não há janela entre as duas. */
   this._retrying=true;
   try{
    /* O revert falhou: nada foi reenviado e o histórico fica como estava. */
    await this.adapter.stageRevert(turn.messageId);
   }catch(error){this._retrying=false;throw error;}
   this.messages=previous.slice(0,index);
   try{
    this._retrying=false;
    const result=await this._deliverPrompt({message:pkg.text,images:pkg.images,streamingBehavior:'followUp'},{retry:true});
    return {streaming:!!this.adapter.snapshot().busy,retried:true,...(result?.messageId?{messageId:result.messageId}:{})};
   }catch(error){
    /* Só o que não chegou ao motor desfaz o revert; incerteza depois da
       escrita segue como incerteza e nunca é reenviada sozinha. */
    if(error?.notSent===true){
     this.messages=previous;
     try{await this.adapter.undoRevert();}catch(undoError){this.emit('event',{type:'desk_warn',message:undoError?.message||String(undoError)});}
    }
    throw error;
   }
  }
  /* Entrada do `request('prompt')`; o corpo fica em `_deliverPrompt` para o
     refazer reusar o MESMO caminho sem reinterpretar `/nome` (#164). */
  async _prompt(args){return this._deliverPrompt(args);}
  /* Steer (⌘/Ctrl+⏎) só com turno do motor em voo e nada nosso pendente
    (`canSteer`); sem turno, é um envio normal. `/nome` do catálogo do motor
    vira comando nativo, com as MESMAS regras de entrega. */
  /** @param {any} args @param {{retry?: boolean}} [options] */
  async _deliverPrompt(args,{retry=false}={}){
   const attemptId=typeof args.attemptId==='string'?args.attemptId:'';
   /* Parar chegou antes deste prompt (o botão nasce no connect do renderer):
      desiste sem enviar e consome SÓ a marca deste envio (#r5-A). */
   if(attemptId&&this._cancelledAttempts.has(attemptId)){this._cancelledAttempts.delete(attemptId);throw this._cancelled();}
   const wantsSteer=args.streamingBehavior==='steer';
   if(wantsSteer&&!capabilities(this.engine).steer)throw this._refuse(this._t('noSteer'));
   const steering=wantsSteer&&deliveryCore.canSteer(!!this.adapter.snapshot().busy,!!this._sending,!!this._configuring,!!this.uncertain);
   if(!steering&&!deliveryCore.canBegin(this._busy(),!!this.uncertain))throw this._refuse(this.uncertain?this._t('uncertain'):this._t('busy'));
   this._sending=true;
   const seq=++this._sendSeq;
   this._activePrompts.set(seq,{attemptId,wake:null});
   const id=crypto.randomUUID();
   const cancelled=()=>this._cancelledSeqs.has(seq)||Boolean(attemptId&&this._cancelledAttempts.has(attemptId));
   const consume=()=>{if(attemptId)this._cancelledAttempts.delete(attemptId);this._cancelledSeqs.delete(seq);};
   try{
    await this._raceActive(seq,this.adapter.connect());
    if(cancelled()){consume();throw this._cancelled();}
    if(this.adapter.initializeControls)await this._raceActive(seq,this.adapter.initializeControls());
    if(cancelled()){consume();throw this._cancelled();}
    const user={role:'user',content:[{type:'text',text:args.message},...(args.images||[])],uuid:id};
    this._pendingUsers.set(id,user);
    /* O refazer reenvia o pacote como prompt: nunca reinterpreta `/nome` como
       comando, senão o motor receberia outra coisa (#164). */
    const slash=retry||steering?null:await this._raceActive(seq,this._slash(args.message));
    if(cancelled()){consume();throw this._cancelled();}
    /* Daqui em diante o adaptador coordena o Parar com o envio em voo. */
    consume();
    const result=slash?await this.adapter.command({id,...slash,images:args.images||[]}):await this.adapter.send({id,text:args.message,images:args.images||[],...(steering?{delivery:'steer'}:{})});
    if(deliveryCore.outcome(!!result?.accepted,false).$!=='DeliveryOutcome.Accepted')throw Error(this._t('notConfirmed'));
    /* Mesma regra do evento `accepted` (#119): nada de reescrever o descritor
       aqui; o `turn_end` grava a conversa completa uma vez. */
    this._acceptUser(id);
    /* Turno aceito (#164): guarda o id do motor e o pacote exato. Comando não
       tem `msg_…` e entra com id vazio — o refazer recusa em vez de duplicar. */
    const messageId=typeof result?.messageId==='string'?result.messageId:'';
    this._lastPrompt=messageId?{id,text:String(args.message||''),images:Array.isArray(args.images)?args.images:[]}:null;
    const turn={user:id,messageId,...(retry?{retry:true}:{})};
    this._lastTurnMemory=turn;
    try{this._onTurn?.(turn);}catch{this.emit('event',{type:'desk_warn',message:this._t('cacheFail')});}
    return result;
   }catch(error){this._pendingUsers.delete(id);error.retryable=deliveryCore.mayRetry(deliveryCore.outcome(false,error?.notSent!==true));throw error;}
   finally{this._activePrompts.delete(seq);this._cancelledSeqs.delete(seq);if(attemptId)this._cancelledAttempts.delete(attemptId);if(seq===this._sendSeq)this._sending=false;}
  }
  /* Espera abortável da fase antes do token (#r5-E): o Parar acorda o envio
     preso no connect/controles/comando sem esperar ele resolver. Depois do
     aceite o adaptador coordena pelo token, então só a pré-admissão corre aqui.
     @param {number} seq @param {Promise<unknown>} promise @returns {Promise<unknown>}
     @example await this._raceActive(seq, this.adapter.connect()); */
  _raceActive(seq,promise){
   const entry=this._activePrompts.get(seq);
   if(!entry)return promise;
   if(this._cancelledSeqs.has(seq))throw this._cancelled();
   return new Promise((resolve,reject)=>{
    entry.wake=(error)=>{entry.wake=null;reject(error);};
    promise.then((value)=>{if(entry.wake){entry.wake=null;resolve(value);}},(error)=>{if(entry.wake){entry.wake=null;reject(error);}});
   });
  }
  /** @param {unknown} text @returns {Promise<{name: string, text: string}|null>} */
  async _slash(text){
  if(!this.adapter.command||typeof text!=='string'||!text.startsWith('/'))return null;
  return parseSlashCommand(text,await this._commands());
 }
 respond(data){return this.adapter.respond(data);}
  stop(reason){this._stopped=true;try{return this.adapter.stop(reason);}finally{try{this.flush();}finally{clearTimeout(this._flushTimer);this._flushTimer=null;}}}
}
/* Nome antigo do serviço do Claude: o sidechat e os testes ainda o usam.
   O motor é declarado aqui, nunca por padrão silencioso do serviço (#721). */
class ClaudeService extends NativeService{
 /** @param {Omit<ConstructorParameters<typeof NativeService>[0],'engine'>} options */
 constructor(options){super({...options,engine:'claude'});}
}
module.exports={NativeService,ClaudeService,capabilities,metadata,rendererEvent};
