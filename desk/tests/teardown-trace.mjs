import {createHook} from 'node:async_hooks';

const timers=new Map();
const hook=createHook({
 init(id,type,_,timer){
  if(type==='Timeout')timers.set(id,{timer:new WeakRef(timer),stack:new Error().stack?.split('\n').slice(6,12)});
 },
 destroy(id){timers.delete(id);},
});
const enabled=process.platform==='win32'||process.env.SUMMA_TRACE_TEARDOWN==='1';
const log=(event,details)=>console.error('[teardown]',event,JSON.stringify(details));
let tracing=false;

export function traceTestTeardown(){
 if(!enabled)return;
 tracing=true;
 hook.enable();
 process.once('beforeExit',()=>log('beforeExit',{pid:process.pid}));
}

export function traceAppExit(proc){
 if(!tracing)return;
 log('app exit and pipe cleanup',{pid:proc?.pid,code:proc?.exitCode,signal:proc?.signalCode,
  stdio:proc?.stdio?.map(stream=>stream&&{fd:stream.fd,destroyed:stream.destroyed,closed:stream.closed})});
}

export function traceTestEnd(){
 if(!enabled)return;
 log('test body ended',{pid:process.pid});
 setTimeout(()=>{
  const report=process.report.getReport();
  const handles=report.libuv.filter(handle=>handle.is_active&&handle.is_referenced);
  const pendingTimers=[...timers.values()].filter(({timer})=>timer.deref()?.hasRef()).map(({stack})=>stack);
  log('test still alive',{pid:process.pid,resources:process.getActiveResourcesInfo(),handles,pendingTimers});
 },20000).unref();
}
