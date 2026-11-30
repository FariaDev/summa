// @ts-check
import core from '../generated/passivity.core.js';
import {wholeNat} from '../bend-nat.mjs';

const WORD = /[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu;
const MATH = /\$[^$\n]+\$|\\(?:\(|\[|frac\b|sqrt\b|sum\b|int\b|cdot\b|times\b)|[=±×÷√∫∑≤≥≠²³]|(?:\d|\b[a-z])\s*[-+*/^]\s*(?:\d|[a-z]\b)/iu;

/** @typedef {{key: string, question: string, notebook?: string, redo?: boolean, text?: string, image?: boolean, quiz?: boolean}} Send */
/** @typedef {{mtime?: number|null, limit?: number}|null|false} Facts */
/** @typedef {Send & {facts?: Facts, turn?: Turn}} Entry */
/** @typedef {{entries: Entry[]}} Turn */
/** @typedef {{question: string, redo?: boolean, limit: number}} Alert */
/** @typedef {{streak:number, context:string, sample:{notebook?: string, mtime:number|null}|null, warned:boolean, silenced:boolean, notice:Alert|null}} Frame */

/**
 * Resolve the signals from the student's original text, before tutor context is appended.
 * @param {{text?: string, image?: boolean, quiz?: boolean, notebookChanged?: boolean}} input
 * @example passivityAttempt({text:'Eu faria por substituição u = x², faz a conta pra mim'})
 */
export function passivityAttempt({text='',image=false,quiz=false,notebookChanged=false}){
 return core.hasAttempt({$:'AttemptFacts',image,notebookChanged,quiz,math:MATH.test(text),words:wholeNat(text.match(WORD)?.length||0)});
}

/**
 * Track completed replies, not sends; either IPC or the reply may settle first.
 * @param {() => void} changed
 * @example const tracker = createPassivityTracker(() => {});
 */
export function createPassivityTracker(changed){
 /** @type {Map<string,Frame>} */
 const sessions=new Map();
 /** @type {Entry[]} */
 let pending=[];
 const state=(/** @type {string} */ key)=>{
  const existing=sessions.get(key);
  if(existing)return existing;
  const frame={streak:0,context:'',sample:null,warned:false,silenced:false,notice:null};
  sessions.set(key,frame);
  return frame;
 };
 /** @param {Turn} turn */
 function finish(turn){
  const entries=turn.entries.filter(entry=>entry.facts!==false);
  const last=entries.at(-1);
  if(!last)return;
  const {key,question,redo,notebook,facts}=last;
  const frame=state(key);
  const context=question&&facts?JSON.stringify([question,redo]):'';
  if(frame.context!==context){frame.context=context;frame.streak=0;frame.sample=null;frame.notice=null;}
  if(!context){changed();return;}
  const sample=frame.sample;
  const attempted=entries.some(entry=>passivityAttempt({
   ...entry,notebookChanged:!!entry.notebook&&sample?.notebook===entry.notebook&&
    typeof sample?.mtime==='number'&&!!entry.facts&&typeof entry.facts.mtime==='number'&&sample.mtime!==entry.facts.mtime,
  }));
  if(!facts)return;
  if(facts.mtime!==undefined)frame.sample={notebook,mtime:facts.mtime};
  frame.streak=core.nextStreak(wholeNat(frame.streak),attempted);
  if(attempted)frame.notice=null;
  if(facts.limit&&core.shouldWarn(wholeNat(frame.streak),wholeNat(facts.limit),true,frame.warned,frame.silenced)){
   frame.warned=true;
   frame.notice={question,redo,limit:facts.limit};
  }
  changed();
 }
 return {
  start(/** @type {Send} */ input){
   /** @type {Entry} */
   const entry={...input};
   pending.push(entry);
   return (/** @type {Facts} */ facts)=>{if(entry.facts!==undefined)return;entry.facts=facts;if(entry.turn?.entries.every(item=>item.facts!==undefined))finish(entry.turn);};
  },
  settle(/** @type {boolean} */ answered){
   const entries=pending;pending=[];
   if(!answered||!entries.length)return;
   const turn={entries};
   if(entries.every(entry=>entry.facts!==undefined))finish(turn);
   else for(const entry of entries)entry.turn=turn;
  },
  notice(/** @type {string} */ key,/** @type {string} */ question){const notice=sessions.get(key)?.notice;return notice?.question===question?notice:null;},
  dismiss(/** @type {string} */ key){const frame=state(key);frame.silenced=true;frame.notice=null;changed();},
 };
}
