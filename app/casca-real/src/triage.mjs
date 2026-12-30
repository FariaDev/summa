// @ts-check
import {$,S} from './state.mjs';
import {copyText} from './copy.mjs';
import {t,applyStaticText} from './ui-text.mjs';

/* "Relatar um problema" (#62), na janela: pede o relatório limpo ao host
   (`relato-shim.mjs`), mostra para a pessoa ler e oferece as saídas (Claude/Codex, OpenCode e a issue). Copiar só usa a área de transferência; a issue só
   abre no navegador depois do clique, e quem envia é a pessoa, no GitHub. */

const DIALOG='#triage-dialog';
/* O diálogo nasce aqui, e não no `index.html` (que tem teto de linhas): as
   frases são `data-i18n`, então a troca de idioma o alcança como aos outros. */
const DIALOG_HTML=`
  <form method="dialog">
    <h2 id="triage-title" data-i18n="triage.title"></h2>
    <p class="study-muted" data-i18n="triage.lead"></p>
    <pre id="triage-report" tabindex="0" data-i18n-attr="aria-label=triage.reportAria" hidden></pre>
    <div class="triage-outputs">
      <div class="triage-output">
        <div><strong data-i18n="triage.out.agent"></strong><p class="study-muted" data-i18n="triage.out.agentHint"></p></div>
        <button type="button" id="triage-copy-agent" data-i18n="triage.copyPrompt" disabled></button>
      </div>
      <div class="triage-output" id="triage-opencode-row" hidden>
        <div><strong data-i18n="triage.out.opencode"></strong><p id="triage-opencode-note" class="study-muted"></p></div>
        <button type="button" id="triage-copy-opencode" data-i18n="triage.copyCommand" hidden></button>
      </div>
    </div>
    <p id="triage-status" class="study-muted" role="status" aria-live="polite" hidden></p>
    <div class="dialog-actions">
      <button type="button" id="triage-open-issue" class="primary" data-i18n="triage.openIssue" disabled></button>
      <button type="button" id="triage-retry" data-i18n="triage.retry" hidden></button>
      <button value="cancel" data-i18n="common.close"></button>
    </div>
  </form>`;

/**
 * @typedef {{report: string, agentPrompt: string,
 *   opencode: {command: string, model: string, policyKey: string} | {command: null, reason: string},
 *   issue: {url: string, truncated: boolean}}} TriageResult
 */

/** @type {TriageResult | null} */
let current=null;
/** Só a resposta do pedido mais novo pinta o diálogo. */
let request=0;

/** @param {string} text */
function say(text){
 const status=$('#triage-status');
 status.textContent=text;
 status.hidden=!text;
}

/** @param {HTMLElement} node @param {boolean} on */
function enable(node,on){if(node)/** @type {HTMLButtonElement} */(node).disabled=!on;}

/** O motor e o modelo em uso, sem nada da sessão. */
function currentChoice(){
 const choice=S.choice||{};
 const model=choice.provider&&choice.id?`${choice.provider}/${choice.id}`:String(choice.model||'');
 return {engine:String(S.engine||''),model};
}

/** @param {TriageResult['opencode']} opencode */
function paintOpencode(opencode){
 const note=$('#triage-opencode-note');
 $('#triage-copy-opencode').hidden=!opencode.command;
 $('#triage-opencode-row').hidden=false;
 if('reason' in opencode){note.textContent=t(opencode.reason);return;}
 note.textContent=t('triage.freeWarning',{model:opencode.model,policy:t(opencode.policyKey).toLowerCase()});
}

/** @param {TriageResult | null} result */
function paint(result){
 current=result;
 $('#triage-report').textContent=result?.report||'';
 $('#triage-report').hidden=!result;
 $('#triage-retry').hidden=true;
 enable($('#triage-copy-agent'),!!result);
 enable($('#triage-open-issue'),!!result);
 if(!result){
  $('#triage-opencode-row').hidden=true;
  return;
 }
 paintOpencode(result.opencode);
 say(result.issue.truncated?t('triage.issueTruncated'):'');
}

/**
 * Abre o diálogo e junta o relatório.
 * @example openTriage() // por Configurações, Sobre
 */
export async function openTriage(){
 const dialog=/** @type {HTMLDialogElement} */($(DIALOG));
 const mine=++request;
 paint(null);
 say(t('triage.loading'));
 if(!dialog.open)dialog.showModal();
 const answer=await window.desk.triageReport(currentChoice()).catch(()=>null);
 if(!dialog.open||mine!==request)return;
 if(!answer?.ok||!answer.result?.report){say(t('triage.failed'));$('#triage-retry').hidden=false;return;}
 paint(answer.result);
}

/** @param {string} text */
async function copy(text){
 try{await copyText(text);say(t('triage.copied'));}
 catch{say(t('triage.copyFailed'));}
}

/**
 * Cria o diálogo e liga os botões (uma vez, no início do app).
 * @example initTriage()
 */
export function initTriage(){
 const dialog=document.createElement('dialog');
 dialog.id='triage-dialog';dialog.className='study-dialog';dialog.setAttribute('aria-labelledby','triage-title');
 dialog.innerHTML=DIALOG_HTML;
 document.body.append(dialog);
 applyStaticText(dialog);
 $('#triage-retry').addEventListener('click',()=>openTriage());
 $('#triage-copy-agent').addEventListener('click',()=>{if(current)copy(current.agentPrompt);});
 $('#triage-copy-opencode').addEventListener('click',()=>{if(current?.opencode.command)copy(current.opencode.command);});
 $('#triage-open-issue').addEventListener('click',async()=>{
  if(!current)return;
  const answer=await window.desk.triageOpenIssue(current.issue.url).catch(()=>null);
  say(t(answer?.ok?'triage.opened':'triage.openFailed'));
 });
}
