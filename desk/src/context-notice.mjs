// @ts-check

/** @typedef {{id: string, text: string, actions: {text: string, run: () => void}[]}} Notice */
const PRIORITY = ['exam', 'passivity', 'desk-save'];

/**
 * Select the single highest-priority notice.
 * @param {Notice[]} candidates
 * @example pickContextNotice([{id:'passivity', text:'…', actions:[]}])
 */
export function pickContextNotice(candidates){
 return PRIORITY.map(id=>candidates.find(notice=>notice.id===id)).find(Boolean);
}

/**
 * Create the status line; updating it does not open the panel or move focus.
 * @example const notice = createContextNotice();
 */
export function createContextNotice(){
 const node=document.createElement('div');
 node.id='context-notice';node.hidden=true;
 const status=document.createElement('span');status.setAttribute('role','status');
 const actions=document.createElement('div');
 node.append(status,actions);
 /** @type {Notice | undefined} */
 let active;
 let signature='';
 return {node,paint(/** @type {Notice[]} */ candidates){
  active=pickContextNotice(candidates);
  node.hidden=!active;
  node.dataset.notice=active?.id||'';
  const next=active?JSON.stringify([active.id,active.text,active.actions.map(action=>action.text)]):'';
  if(next===signature)return;
  signature=next;
  status.textContent=active?.text||'';
  actions.replaceChildren(...(active?.actions||[]).map(({text},index)=>{
   const button=document.createElement('button');
   button.type='button';button.className='btn-layer';button.textContent=text;
   button.onclick=()=>active?.actions[index]?.run();
   return button;
  }));
 }};
}
