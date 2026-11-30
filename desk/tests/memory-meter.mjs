/* Memória de um Electron de teste (#253): soma a de todos os processos que o
   próprio Electron lista (`app.getAppMetrics()`), sem o serve falso do motor.
   A medida é a da plataforma: PSS no Linux (`/proc/<pid>/smaps_rollup`, a fatia
   justa das páginas compartilhadas) e `footprint` no macOS (o número do
   Monitor de Atividade). No Windows não há medida: `memoryProbe()` diz por quê. */
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';

/** Como medir nesta máquina, ou por que não dá.
 *  @returns {{ok: true, label: string, read: (pid: number) => number} | {ok: false, reason: string}}
 *  @example const probe=memoryProbe(); if(probe.ok)probe.read(process.pid) // KiB */
export function memoryProbe(){
 if(process.platform==='linux')return {ok:true,label:'PSS',read:linuxPssKb};
 if(process.platform==='darwin')return {ok:true,label:'footprint',read:macFootprintKb};
 return {ok:false,reason:`sem medida de memória por processo em ${process.platform} (Linux: PSS; macOS: footprint)`};
}

/** PSS de um processo em KiB; 0 se ele já saiu.
 *  @param {number} pid @returns {number}
 *  @example linuxPssKb(process.pid) // 52344 */
export function linuxPssKb(pid){
 let text;
 try{text=fs.readFileSync(`/proc/${pid}/smaps_rollup`,'utf8');}catch{return 0;}
 const match=text.match(/^Pss:\s+(\d+)\s+kB$/m);
 if(!match)throw Error(`smaps_rollup do pid ${pid} sem a linha "Pss: N kB": ${JSON.stringify(text.slice(0,200))}`);
 return Number(match[1]);
}

/** Footprint de um processo em KiB, como o `footprint -p` do macOS informa.
 *  @param {number} pid @returns {number}
 *  @example macFootprintKb(process.pid) // 48128 */
export function macFootprintKb(pid){
 let text;
 try{text=execFileSync('footprint',['-p',String(pid)],{encoding:'utf8',stdio:['ignore','pipe','ignore']});}catch{return 0;}
 return parseFootprintKb(text,pid);
}

const UNIT_KB={B:1/1024,KB:1,MB:1024,GB:1024*1024};

/** Lê a linha "Footprint: N MB" (ou KB/GB) da saída do `footprint`.
 *  @param {string} text @param {number} [pid] @returns {number} KiB
 *  @example parseFootprintKb('Electron [123]: 64-bit    Footprint: 84 MB (16384 bytes per page)') // 86016 */
export function parseFootprintKb(text,pid=0){
 const match=String(text).match(/Footprint:\s+([\d.]+)\s*(B|KB|MB|GB)\b/);
 if(!match)throw Error(`footprint do pid ${pid} sem "Footprint: N MB": ${JSON.stringify(String(text).slice(0,200))}`);
 return Math.round(Number(match[1])*UNIT_KB[match[2]]);
}

/** Soma a memória dos processos que o Electron lista e quebra por tipo.
 *  @param {import('playwright').ElectronApplication} app
 *  @param {(pid: number) => number} read KiB por pid
 *  @returns {Promise<{totalMb: number, byType: Record<string, number>}>} MB
 *  @example const mem=await electronMemory(app,probe.read); mem.byType.GPU */
export async function electronMemory(app,read){
 const metrics=await app.evaluate(({app})=>app.getAppMetrics().map(row=>({pid:row.pid,type:row.type})));
 const byType={};
 let totalKb=0;
 for(const {pid,type} of metrics){
  const kb=read(pid);
  totalKb+=kb;
  byType[type]=(byType[type]||0)+kb;
 }
 for(const type of Object.keys(byType))byType[type]=Math.round(byType[type]/1024);
 return {totalMb:Math.round(totalKb/1024),byType};
}

/** Uma linha legível: total e a quebra por tipo, do maior para o menor.
 *  @param {{totalMb: number, byType: Record<string, number>}} mem @returns {string}
 *  @example formatMemory({totalMb:690,byType:{Tab:400,Browser:200,Utility:90}}) // '690 MB (Tab 400, Browser 200, Utility 90)' */
export function formatMemory({totalMb,byType}){
 const parts=Object.entries(byType).sort((a,b)=>b[1]-a[1]).map(([type,mb])=>`${type} ${mb}`);
 return `${totalMb} MB (${parts.join(', ')})`;
}
