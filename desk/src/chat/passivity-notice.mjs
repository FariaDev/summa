// @ts-check
import {$,S,composerHasDraft,studySnapshot,toast} from '../state.mjs';
import {t} from '../ui-text.mjs';
import {createPassivityTracker} from './passivity.mjs';
import {conferir} from './chat-conferir.mjs';

const keyOf=()=>JSON.stringify([S.currentCourseId,S.currentSession]);
const gate=()=>enabled&&/** @type {{kind?:string}|null} */ (S.workspace)?.kind==='course'&&S.appConfig.desk?.studyContext!==false;
const tracker=createPassivityTracker(()=>window.dispatchEvent(new Event('desk-context-notice')));
let enabled=true;
/** @type {{key:string,question:string}|null} */
let redo=null;

/** @param {boolean} value @example setPassivityEnabled(false) */
export function setPassivityEnabled(value){
 enabled=value;
 window.dispatchEvent(new Event('desk-context-notice'));
}

/** @example const checkboxValue = passivityEnabled(); */
export const passivityEnabled=()=>enabled;

/** @param {boolean} active @example markPassivityRedo(true) */
export function markPassivityRedo(active){
 redo=active?{key:keyOf(),question:studySnapshot().title}:null;
}

/**
 * Start tracking a composer send (or a quiz response) for the active conversation.
 * @param {{text?:string,image?:boolean,quiz?:boolean}} input
 * @example const pending = startPassivity({text:'e agora?'});
 */
export function startPassivity(input){
 const study=studySnapshot(),key=keyOf();
 const question=gate()?study.title:'';
 if(redo?.key!==key||redo.question!==question)redo=null;
 const fromReview=!!redo;
 return {fromReview,resolve:tracker.start({...input,key,question,notebook:study.xopp,redo:fromReview})};
}

/**
 * Keep the attempt signals separate from the tutor prompt (which can contain app-generated text).
 * @param {{text:string,[key:string]:any}} payload
 * @param {{text?:string,image?:boolean}} input
 * @example await promptWithPassivity({text,refs},{text,image:true});
 */
export async function promptWithPassivity(payload,input){
 const idea=startPassivity(input);
 try{
  const result=await window.desk.prompt({...payload,passivityRedo:idea.fromReview});
  idea.resolve(result?.sent===false?false:result?.passivity??null);
  return result;
 }catch(error){idea.resolve(false);throw error;}
}

/** @param {boolean} answered @example settlePassivity(true) */
export function settlePassivity(answered){tracker.settle(answered);}

/** @example const notices = passivityNotices(); */
export function passivityNotices(){
 if(!gate())return [];
 const key=keyOf();
 const notice=tracker.notice(key,studySnapshot().title);
 if(!notice)return [];
 const courseId=S.currentCourseId,session=S.currentSession;
 return [{
  id:'passivity',text:t('context.passivity',{count:Number(notice.limit)}),
  actions:[
   {text:t('context.passivity.check'),run:()=>{if(composerHasDraft())$('#send').click();else void conferir();}},
   {text:t('context.passivity.dismiss'),run:()=>{
    tracker.dismiss(key);
    window.desk.passivityDismiss({courseId,session,redo:notice.redo}).catch(error=>toast(error.message));
   }},
  ],
 }];
}
