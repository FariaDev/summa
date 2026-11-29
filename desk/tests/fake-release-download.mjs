/** A release stream that waits between chunks, optionally ending in a network error. */
export function fakeReleaseDownload(){
 let stream;
 let cancelled=false;
 const body=new ReadableStream({
  start(controller){stream=controller;},
  cancel(){cancelled=true;},
 });
 return {
  fetchFile:async()=>new Response(body),
  chunk:bytes=>stream.enqueue(bytes),
  fail:()=>stream.error(Error('connection reset')),
  finish:()=>stream.close(),
  get cancelled(){return cancelled;},
 };
}

/** Fixture for the window-side updater IPC event. */
export function sendReleaseProgress(win,snapshot){
 return win.evaluate((window,progress)=>window.webContents.send('update-progress',progress),snapshot);
}
