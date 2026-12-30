// @ts-check
// Pointer capture can end without pointerup (focus loss, native gestures,
// cancelled input). A hover must never reuse a previous drag's state.
// `begin` roda quando o arrasto começa de fato (o GeoGebra congela a view
// nativa, que ficaria por cima do divisor — ajustes do GeoGebra).
// O mouse manda vários movimentos por quadro, e cada um pode refazer o layout da
// janela: `move` roda uma vez por quadro, com o último, e o que faltar sai antes
// do `finish`. `desk-drag` avisa quem deve esperar o arrasto acabar.
export function bindPointerDrag(element,move,finish=()=>{},begin=()=>{}){
 const win=element.ownerDocument.defaultView;
 let pointer=null,last=null,frame=0;
 const flush=()=>{win.cancelAnimationFrame?.(frame);frame=0;const event=last;last=null;if(event)move(event);};
 const tell=active=>{if(typeof win.CustomEvent==='function')win.dispatchEvent(new win.CustomEvent('desk-drag',{detail:{active}}));};
 const end=event=>{
  if(pointer===null||(event?.pointerId!==undefined&&event.pointerId!==pointer))return;
  const id=pointer;pointer=null;
  if(element.hasPointerCapture(id))element.releasePointerCapture(id);
  try{flush();finish();}finally{tell(false);}
 };
 element.addEventListener('pointerdown',event=>{
  if(pointer!==null||event.button!==0||event.isPrimary===false)return;
  try{element.setPointerCapture(event.pointerId);}catch{return;}
  pointer=event.pointerId;
  event.preventDefault();
  begin();
  tell(true);
 });
 element.addEventListener('pointermove',event=>{
  if(pointer===null||event.pointerId!==pointer)return;
  if(!(event.buttons&1)){end(event);return;}
  last=event;
  if(!win.requestAnimationFrame)flush();else if(!frame)frame=win.requestAnimationFrame(flush);
 });
 for(const type of ['pointerup','pointercancel','lostpointercapture'])element.addEventListener(type,end);
 win.addEventListener('blur',()=>end());
 element.ownerDocument.addEventListener('visibilitychange',()=>{if(element.ownerDocument.hidden)end();});
}
