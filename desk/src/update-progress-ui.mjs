// @ts-check
import {$} from './state.mjs';
import {parseMessage} from './i18n.mjs';
import {formatNumber,t,text} from './ui-text.mjs';

const updateSteps=['update.stepDownload','update.stepVerify','update.stepRestart'];
function panelNode(tag,id='',key=''){
 const node=document.createElement(tag);
 if(id)node.id='update-panel-'+id;
 if(key){node.dataset.i18n=key;node.textContent=t(key);}
 return node;
}
function panelButton(id,key,{dismiss=false,primary=false,hidden=false}={}){
 const button=panelNode('button',id,key);
 button.setAttribute('type','button');
 if(primary)button.className='primary';
 if(dismiss){
  button.setAttribute('popovertarget','update-panel');
  button.setAttribute('popovertargetaction','hide');
 }
 button.hidden=hidden;
 return button;
}
function panelSteps(){
 const steps=panelNode('ol','steps');
 const download=panelNode('li');
 const bar=panelNode('div','bar');
 bar.setAttribute('aria-hidden','true');
 download.append(panelNode('span','',updateSteps[0]),panelNode('span','bytes'),bar);
 steps.append(download,...updateSteps.slice(1).map(key=>panelNode('li','',key)));
 return steps;
}

/**
 * Mount the three-stage popover beside the update pill.
 * @param {HTMLElement} pill
 * @example mountUpdatePanel(document.querySelector('#update-notice'))
 */
export function mountUpdatePanel(pill){
 const panel=document.createElement('div');
 panel.id='update-panel';
 panel.popover='auto';
 panel.setAttribute('role','dialog');
 panel.dataset.i18nAttr='aria-label=update.panel';
 panel.setAttribute('aria-label',t('update.panel'));
 const actions=panelNode('div','actions');
 actions.append(panelButton('about','update.openAbout'),panelButton('hide','update.hide',{dismiss:true,hidden:true}),
  panelButton('later','update.later',{dismiss:true,hidden:true}),panelButton('start','update.apply',{primary:true}),
  panelButton('restart','update.restart',{primary:true,hidden:true}),panelButton('retry','update.retry',{primary:true,hidden:true}));
 panel.append(panelNode('p','status'),panelSteps(),actions);
 pill.after(panel);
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
 * Paint the pill's panel from the same snapshot as the About strip.
 * @param {{status:string,label:string,bytes:string,percent:number}} view
 * @example paintUpdatePanel({status:'downloading',label:'Baixando',bytes:'91 de 216 MB',percent:42})
 */
export function paintUpdatePanel({status,label,bytes,percent}){
 $('#update-panel-status').textContent=label;
 $('#update-panel-bytes').textContent=bytes;
 paintUpdateBar($('#update-panel-bar'),status,percent);
 $('#update-panel-steps').dataset.updatePhase=status;
 $('#update-panel-start').hidden=status!=='available';
 $('#update-panel-hide').hidden=status!=='downloading'&&status!=='verifying';
 $('#update-panel-later').hidden=status!=='ready';
 $('#update-panel-restart').hidden=status!=='ready';
 $('#update-panel-retry').hidden=status!=='failed';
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
