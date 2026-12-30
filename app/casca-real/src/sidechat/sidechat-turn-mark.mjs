// @ts-check
import {text as uiText} from '../ui-text.mjs';

/* A marca de turno recusado no chat lateral (#653): o `turn_mark` ao vivo e o
   aviso atrasado de modelo indisponível (#657) pintam a MESMA linha curta de
   erro que o `desk_error` já mostrava — o cartão de `sidechat-message-view`
   via `noteText` do `sidechat.mjs`. Saiu para um módulo próprio porque o
   `sidechat.mjs` está no teto de linhas do `file-size.test.mjs`, no mesmo
   movimento dos outros `sidechat-*.mjs`. O estado e as funções de tela entram
   por parâmetro; `failureNoted` é lido pela acessora porque mora como `let`
   no módulo dono. */

/**
 * @param {{state: {model: string, runId: string, messages: Array<Record<string, any>>},
 *   noteText: (text: string, options?: {error?: boolean, turnMark?: boolean}) => void,
 *   renderMessages: () => void, clearLive: () => void, failureNoted: () => boolean}} deps
 * @returns {{noteTurnEvent: (event: Record<string, any>) => void, noteModelRecovery: (event: Record<string, any>) => void}}
 * @example const turnMark = createSidechatTurnMark({state, noteText, renderMessages, clearLive, failureNoted: () => failureNoted});
 */
export function createSidechatTurnMark({state,noteText,renderMessages,clearLive,failureNoted}){
 const runAlheio=event=>{const run=String(event.runId||'');return !!state.runId&&!!run&&run!==state.runId;};
 /* A recusa do modelo/conta na hora: a pergunta não pode terminar muda. */
 function noteTurnEvent(event){
  if(runAlheio(event))return;
  clearLive();
  if(!failureNoted())noteText(uiText(String(event.message||'')),{error:true,turnMark:true});
 }
 /* O aviso da #657 (`selection`/`applied`/`runId` do turno dono) atualiza o
    modelo do lateral para a seleção recuperada e troca a frase da marca ao
    vivo, como o diário do chat principal. Sem `turnId` (aviso de catálogo ao
    abrir) só o modelo muda. */
 function noteModelRecovery(event){
  const selection=event.selection&&typeof event.selection==='object'?event.selection:null;
  const fromModel=event.model&&typeof event.model==='object'?[event.model.provider,event.model.id].filter(Boolean).join('/'):typeof event.model==='string'?event.model:'';
  const model=selection&&typeof selection.model==='string'&&selection.model?selection.model:fromModel;
  if(model)state.model=model;
  if(!event.turnId||!event.message)return;
  if(runAlheio(event))return;
  const text=uiText(String(event.message));
  let marked=/** @type {Record<string, any>|null} */ (null);
  for(let i=state.messages.length-1;i>=0;i--){const message=state.messages[i];if(message.role==='user')break;if(message.turnMark===true){marked=message;break;}}
  if(marked){marked.text=text;renderMessages();return;}
  if(!failureNoted())noteText(text,{error:true,turnMark:true});
 }
 return {noteTurnEvent,noteModelRecovery};
}
