import seconds from './windows-ui-seconds.json' with {type:'json'};

export const serialUiFiles=new Set(['model-picker-catalog-ui.mjs']);
const heavyEngines=new Set([
 'i18n-en-leaks-ui.mjs','pi-opcional-ui.mjs','stream-motion-ui.mjs','switch-engine-ui.mjs',
]);
export const windowsSerialUiFiles=new Set([...serialUiFiles,...heavyEngines]);
const measured=Object.values(seconds).sort((a,b)=>a-b);
const fallbackSeconds=measured[Math.floor(measured.length/2)];

/** Distribui os testes do Windows em dois workers por fatia; estima o custo
 * com a mediana dos logs do Actions (5 rodadas, 47576849397 a 47587658964).
 * @param {string[]} files
 * @param {{index:number,count:number}} shard
 * @param {Readonly<Record<string,number>>} [weights]
 * @returns {string[]}
 * @example windowsUiShard(['calc-ui.mjs'],{index:1,count:6})
 */
export function windowsUiShard(files,{index,count},weights=seconds){
 const weight=file=>weights[file]??fallbackSeconds;
 const cost=file=>weight(file)*(windowsSerialUiFiles.has(file)?2:1);
 const bins=Array.from({length:count},()=>({files:[],serial:0,lanes:[0,0]}));
 for(const file of files.filter(file=>heavyEngines.has(file))){
  bins[0].files.push(file);
  bins[0].serial+=weight(file);
 }
 const remaining=files.filter(file=>!heavyEngines.has(file)).sort((a,b)=>cost(b)-cost(a));
 const elapsed=bin=>bin.serial+Math.max(...bin.lanes);
 for(const file of remaining){
  const bin=bins.reduce((best,current)=>elapsed(current)<elapsed(best)?current:best);
  bin.files.push(file);
  if(windowsSerialUiFiles.has(file))bin.serial+=weight(file);
  else bin.lanes[bin.lanes[0]<=bin.lanes[1]?0:1]+=weight(file);
 }
 return bins[index-1].files;
}
