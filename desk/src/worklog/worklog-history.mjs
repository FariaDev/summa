// @ts-check
/* Reconstrução do diário a partir das mensagens do descritor (#551 saiu de
   `worklog.mjs` para o arquivo dele não passar do teto). Puro, sem DOM; o
   `worklog.mjs` reexporta `historyTurns` para os consumidores de sempre. */
import {contentParts,displayUserText,imageSources} from '../../text.mjs';
import {attachedPdfs} from '../chat/chat-pdf.mjs';
import {attachedNotebooks} from '../notebook-facts.mjs';
import {historyArtifactPart} from '../timeline.mjs';
import {cardToolKind} from '../cards/toolnames.mjs';
import {text as translate} from '../ui-text.mjs';
import {STEP,applyResult,makeToolStep,stampOf} from './worklog.mjs';

/* Histórico: reconstrói os turnos das mensagens do JSONL (role/content do Pi),
   pareando cada toolCall com seu toolResult. Sem tempos de parede por parte, a
   duração do turno usa as mensagens; o passo de ferramenta usa o resultado.

   `parts` guarda a linha do tempo do turno — rodadas de trabalho, falas e
   artefatos intercalados na ordem em que aconteceram — para o transcript não
   jogar todo o trabalho para cima da última fala. Um artefato entra no ponto da
   DECLARAÇÃO da ferramenta (`toolCallId` estável), antes da próxima fala; os
   passos seguintes continuam no bloco de trabalho aberto, como ao vivo. Os
   campos antigos (`steps`, `text`, `assistantImages`) continuam agregados para
   quem já os consumia; `userIndex`/`messageIndex` levam a busca global (#143).

   A marca local `turnMark` (#551) não é fala: vira o passo de erro que o chat
   já usa para "Turno interrompido", e `turn.reason` abre o diário. */
export function historyTurns(messages){
 const results=new Map();
 for(const message of messages||[]){
  if(message?.role==='toolResult'&&message.toolCallId)results.set(message.toolCallId,message);
 }
 const turns=[];
 /** @type {any} */
 let turn=null;
 /** @type {any} */
 let currentWork=null;
 let messageIndex=-1;
 const flush=()=>{
  if(turn&&(turn.steps.length||turn.text.trim()||turn.userText||turn.userImages.length||turn.userPdfs.length||turn.userNotebooks.length||turn.assistantImages.length))turns.push(turn);
  turn=null;
  currentWork=null;
 };
 const emptyTurn=at=>({startedAt:at,endedAt:0,reason:'',steps:[],parts:[],text:'',userText:'',userImages:[],userPdfs:[],userNotebooks:[],assistantImages:[],userTime:0,time:0});
 const pushStep=step=>{
  if(!currentWork){currentWork={type:'work',startedAt:0,endedAt:0,steps:[]};turn.parts.push(currentWork);}
  if(!currentWork.steps.length)currentWork.startedAt=step.startedAt;
  currentWork.steps.push(step);
  if(step.endedAt)currentWork.endedAt=Math.max(currentWork.endedAt,step.endedAt);
  turn.steps.push(step);
  return currentWork;
 };
 for(const message of messages||[]){
  if(!message||typeof message!=='object')continue;
  if(message.role==='user'){
   flush();
   const {text,images}=contentParts(message);
   turn={...emptyTurn(stampOf(message)),userText:displayUserText(text),userImages:images,userPdfs:attachedPdfs(text),userNotebooks:attachedNotebooks(text),userTime:stampOf(message),userIndex:String(text||'').trim()?++messageIndex:-1};
   continue;
  }
  if(message.role==='assistant'){
   if(!turn)turn=emptyTurn(stampOf(message));
   const {text:body,images}=contentParts(message);
   const sources=imageSources(message);
   const at=stampOf(message),index=String(body||'').trim()?++messageIndex:-1;
   const modelMeta=typeof message.model==='string'&&message.model.trim()?{model:message.model.trim(),modelName:(typeof message.modelName==='string'&&message.modelName.trim())||message.model.trim()}:{};
   /** @type {any} */
   let spoken=null;
   for(const part of Array.isArray(message.content)?message.content:[]){
    if(!part)continue;
    /* Marca local do turno recusado (#551): o descritor guarda a linha curta
       no lugar da resposta que o motor não deu; aqui ela vira o MESMO passo de
       erro das outras falhas de turno e o cabeçalho "Turno interrompido". */
    if(part.type==='turnMark'){
     const line=String(part.text||'').trim();
     if(!line)continue;
     const owner=/** @type {any} */ (turn);
     owner.reason='error';
     /* A marca viaja como mensagem marcada do catálogo (#41) para o idioma
        ser o da interface na hora de abrir, não o de quando falhou (#551). */
     pushStep({id:`erro-${owner.steps.length+1}`,kind:STEP.ERROR,status:'error',startedAt:at,endedAt:at,text:'',error:translate(line),results:[],resultText:''});
     continue;
    }
    if(part.type==='thinking'){
     const text=String(part.thinking??part.text??'').trim();
     if(text)pushStep({id:`pensar-${turn.steps.length+1}`,kind:STEP.THINKING,status:'done',startedAt:at,endedAt:0,text});
    }else if(part.type==='toolCall'){
     /* Ferramenta de cartão não é trabalho: os argumentos carregam a resposta
        certa e a explicação. O cartão em si vem do `card-store`, não do
        histórico. */
     if(cardToolKind(part.name))continue;
     const step=makeToolStep({id:part.id,name:part.name,args:part.arguments,now:at});
     /* Descritor local do OpenCode: resultado na própria chamada (#146). */
     const inline=Object.hasOwn(part,'result'),result=inline?{content:[{type:'text',text:String(part.result??'')}]}:results.get(part.id);
     if(result)applyResult(step,result,inline?part.isError===true:result.isError,inline?(Number(part.endedAt)||at):stampOf(result));
     else{step.status='stopped';step.endedAt=at;}
     pushStep(step);
     const artifact=historyArtifactPart(step,at);if(artifact)turn.parts.push(artifact);
    }else if(part.type==='text'){
     const text=String(part.text||'').trim();
     if(!text)continue;
     turn.text+=turn.text?`\n\n${text}`:text;
     /* Blocos de fala CONSECUTIVOS da mesma mensagem ficam na mesma fala (a
        Mesa sempre mostrou a mensagem inteira num balão); só trabalho ou
        artefato no meio abre uma fala nova. */
     if(spoken&&turn.parts.at(-1)===spoken)spoken.text+=`\n\n${text}`;
     else{spoken={type:'text',text,images:[],time:at,messageIndex:index,...modelMeta};turn.parts.push(spoken);}
     currentWork=null;
    }
   }
   /* Imagens do assistente sobrevivem ao histórico; o `source` vira o rótulo (#113). */
   if(images.length){
    turn.assistantImages.push(...images);
    if(spoken){spoken.images.push(...images);spoken.imageSources=(spoken.imageSources||[]).concat(sources);}
    else{turn.parts.push({type:'text',text:'',images:[...images],imageSources:[...sources],time:at,...modelMeta});currentWork=null;}
   }
   if(at){turn.time=at;turn.endedAt=Math.max(turn.endedAt,at);}if(index>=0)turn.messageIndex=index;
   if(modelMeta.model){turn.model=modelMeta.model;turn.modelName=modelMeta.modelName;}
   continue;
  }
  if(message.role==='toolResult'&&turn){
   const at=stampOf(message);
   if(at)turn.endedAt=Math.max(turn.endedAt,at);
   /* O resultado fecha a rodada visual do bloco que contém a chamada. */
   if(currentWork&&at&&message.toolCallId&&currentWork.steps.some(step=>String(step.id)===String(message.toolCallId)))currentWork.endedAt=Math.max(currentWork.endedAt,at);
  }
 }
 flush();
 return turns;
}
