// @ts-check
import {$} from './state.mjs';
import {parseMessage} from './i18n.mjs';
import {formatNumber,t,text} from './ui-text.mjs';
import {loadingChart,paintChart} from './loading-chart.mjs';
import {noteItems} from './update-notes.mjs';

const updateSteps=['update.stepDownload','update.stepVerify','update.stepRestart'];
function panelNode(tag,id='',key=''){
 const node=document.createElement(tag);
 if(id)node.id='update-panel-'+id;
 if(key){node.dataset.i18n=key;node.textContent=t(key);}
 return node;
}
function panelButton(id,key,{dismiss=false,primary=false,hidden=false}={}){
 const button=/** @type {HTMLButtonElement} */ (panelNode('button',id,key));
 button.type=dismiss?'submit':'button';
 if(primary)button.className='primary';
 button.hidden=hidden;
 return button;
}
function panelSteps(){
 const steps=panelNode('ol','steps');
 const download=panelNode('li');
 const bar=panelNode('div','bar');
 bar.setAttribute('aria-hidden','true');
 bar.append(loadingChart());
 download.append(panelNode('span','',updateSteps[0]),panelNode('span','bytes'),bar);
 steps.append(download,...updateSteps.slice(1).map(key=>panelNode('li','',key)));
 return steps;
}

/** @param {string} notes */
function paintNotes(notes){
 $('#update-panel-notes').replaceChildren(...noteItems(notes).map(({title,body})=>{
  const row=document.createElement('li');
  if(title){const name=document.createElement('strong');name.textContent=title;row.append(name);}
  row.append(body);
  return row;
 }));
}

/**
 * O diálogo da atualização, aberto pela linha da lateral (redesenho nº 28).
 * @returns {HTMLDialogElement}
 * @example mountUpdatePanel().showModal()
 */
export function mountUpdatePanel(){
 const panel=document.createElement('dialog');
 panel.id='update-panel';
 panel.setAttribute('aria-labelledby','update-panel-title');
 const form=document.createElement('form');
 form.method='dialog';
 const actions=panelNode('div','actions');
 actions.className='dialog-actions';
 actions.append(panelButton('start','update.dialogApply',{primary:true}),panelButton('restart','update.restart',{primary:true,hidden:true}),
  panelButton('retry','update.retry',{primary:true,hidden:true}),panelButton('later','update.dialogLater',{dismiss:true}),
  panelButton('hide','update.hide',{dismiss:true,hidden:true}),panelButton('about','update.openAbout',{hidden:true}));
 form.append(panelNode('h2','title'),panelNode('ul','notes'),panelNode('p','status'),panelSteps(),actions);
 panel.append(form);
 document.body.append(panel);
 return panel;
}

/** @param {number} bytes @returns {string} @example megabytes(216_000_000) // '216' */
export const megabytes=bytes=>formatNumber(bytes/1_000_000,{maximumFractionDigits:0});

/**
 * Shared download labels for both surfaces.
 * @param {{status:string,version:string,received?:number,declared?:number,reason?:string}} progress
 * @param {number} elapsedSeconds
 * @example updateProgressLabels({status:'downloading',version:'1.4.4',received:91e6,declared:216e6},30)
 */
export function updateProgressLabels({status,version,received=0,declared=0,reason=''},elapsedSeconds){
 const percent=declared?Math.min(100,Math.floor(received/declared*100)):0;
 const bytes=declared?t('update.downloadBytes',{received:megabytes(received),declared:megabytes(declared)}):'';
 const download=t('update.downloading',{version});
 const detail=bytes?t('update.downloadDetail',{download,bytes,percent}):download;
 const seconds=received&&received<declared?Math.ceil(elapsedSeconds*(declared-received)/received):0;
 const translatedReason=text(reason);
 return {
  percent,bytes,
  download:bytes?t('update.downloadPercent',{download,percent}):download,
  detail:seconds>0?t('update.downloadEta',{download:detail,seconds}):detail,
  failure:status==='failed'&&bytes&&received>0&&received<declared&&parseMessage(reason)?.key==='update.failureConnection'
   ?t('update.failureAt',{bytes}):translatedReason,
 };
}

/** @param {string} status @param {string} version @param {string} download @example pillProgressLabel('ready','1.4.4','') */
export function pillProgressLabel(status,version,download){
 if(status==='downloading')return download;
 if(status==='verifying')return t('update.verifying',{version});
 if(status==='ready')return t('update.stagedPill',{version});
 if(status==='failed')return t('update.transferFailed');
 if(status==='applying')return t('update.applying');
 return t('chrome.update.available',{version});
}

/**
 * Paint the bar without replacing its element or animation.
 * @param {HTMLElement|null} element @param {string} status @param {number} percent
 * @example paintUpdateBar(document.querySelector('header'),'downloading',42)
 */
export function paintUpdateBar(element,status,percent){
 if(!element)return;
 element.dataset.updatePhase=status;
 element.style.setProperty('--update-progress',String(percent/100));
}

/**
 * Pinta o diálogo com o mesmo retrato da linha do Sobre.
 * @param {{status:string,version:string,notes:string,size:string,label:string,bytes:string,percent:number}} view
 * @example paintUpdatePanel({status:'downloading',version:'1.6.0',notes:'',size:'62 MB',label:'Baixando',bytes:'91 de 216 MB',percent:42})
 */
export function paintUpdatePanel({status,version,notes,size,label,bytes,percent}){
 const offered=status==='available',moving=status==='downloading'||status==='verifying';
 $('#update-panel-title').textContent=t('update.dialogTitle',{version});
 paintNotes(notes);
 $('#update-panel-notes').hidden=!offered||!$('#update-panel-notes').childElementCount;
 $('#update-panel-status').textContent=!offered?label:size?t('update.dialogSize',{size}):t('update.dialogKeep');
 $('#update-panel-bytes').textContent=bytes;
 paintChart($('#update-panel-bar').firstElementChild,status==='downloading'?percent:status==='failed'?0:100);
 $('#update-panel-steps').dataset.updatePhase=status;
 $('#update-panel-steps').hidden=offered||status==='legacy-origin';
 $('#update-panel-start').hidden=!offered;
 $('#update-panel-hide').hidden=!moving;
 $('#update-panel-later').hidden=moving;
 $('#update-panel-restart').hidden=status!=='ready';
 $('#update-panel-retry').hidden=status!=='failed';
 $('#update-panel-about').hidden=offered||status==='ready';
}

/**
 * Install the stage line once per phase, not once per download chunk.
 * @param {HTMLElement} band
 * @example appendAboutUpdateSteps(document.querySelector('#about-update'))
 */
export function appendAboutUpdateSteps(band){
 const steps=document.createElement('span');
 steps.className='update-about-steps';
 for(const key of updateSteps){
  const step=document.createElement('span');
  step.dataset.i18n=key;
  step.textContent=t(key);
  steps.append(step);
 }
 band.querySelector('.update-text')?.append(steps);
}
