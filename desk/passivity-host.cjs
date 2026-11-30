// @ts-check
const fs=require('node:fs');
const path=require('node:path');
const {localDay}=require('./src/study-data/review-schedule.cjs');
const {passivityLimit,addPassivityDismissal}=require('./src/passivity-calibration.mjs');

/** @param {string | undefined} file @param {Set<string>} allowed */
function notebookMtime(file,allowed){
 if(!file||!allowed.has(file)||path.extname(file).toLowerCase()!=='.xopp')return null;
 try{const info=fs.statSync(file);return info.isFile()?info.mtimeMs:null;}catch{return null;}
}

/**
 * Resolve local passivity facts without changing the tutor prompt.
 * @param {{live: any, courseStates: Record<string, any>, freeId: string, allowedXopp: Set<string>}} deps
 * @example const read = createPassivityFacts({live, courseStates, freeId, allowedXopp});
 */
function createPassivityFacts({live,courseStates,freeId,allowedXopp}){
 return (/** @type {boolean} */ redo)=>{
  const id=live.courseId, study=live.state.study;
  if(!id||id===freeId||live.state.passivityNotice===false||live.config.desk?.studyContext===false||!study?.title)return null;
  const mtime=notebookMtime(study.xopp,allowedXopp);
  return {mtime,limit:passivityLimit(courseStates[id]?.passivityDismissals,localDay(Date.now()),redo===true)};
 };
}

/**
 * Save the dismissal for the conversation that displayed the notice.
 * @param {{live: any,courseStates: Record<string, any>,freeId: string,persist: Function}} deps
 * @param {{courseId?: string,session?: string,redo?: boolean}} payload
 * @example dismissPassivity(deps, {courseId:'calc',session:'current',redo:false});
 */
function dismissPassivity({live,courseStates,freeId,persist},payload){
 const id=live.courseId;
 if(!payload||!id||id===freeId||id!==payload.courseId||live.session!==payload.session)return false;
 const course=courseStates[id]||{};
 courseStates[id]={...course,passivityDismissals:addPassivityDismissal(course.passivityDismissals,localDay(Date.now()),payload.redo===true)};
 persist();
 return true;
}

module.exports={createPassivityFacts,dismissPassivity};
