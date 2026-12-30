// Paridade do "Buscar neste PDF": lógica antiga do pdf.mjs × núcleo Bend
// (casca-real/src/generated/find.core.js). Roda da pasta tauri: `node tests/find-parity.mjs`.
import findCore from '../casca-real/src/generated/find.core.js';

// Tradutor para o formato do artefato (`PageHits{page,count}`; Nat = number desde o bend 2.0.37, #49).
const hitsList=hits=>hits.reduceRight((tail,{page,count})=>({$:'Con',head:{page,count},tail}),{$:'Nil'});

// --- antigo (o que estava inline no pdf.mjs) -------------------------------
// O alvo é a ocorrência (1-based) em ordem de leitura (TASK-179): a referência
// lista as ocorrências e anda nelas; o ciclo por página parava numa só.
function oldTarget(cycle,forward,pages,current,active){
 const occs=pages.flatMap(p=>Array.from({length:p.count},()=>p.page)),total=occs.length;
 const back=at=>at>1?at-1:total;
 if(!cycle)return forward?1:total;
 if(occs[active-1]===current)return forward?(active<total?active+1:1):back(active);
 const start=occs.findIndex(page=>page>=current)+1||1;
 return forward?start:back(start);
}
function oldCount(term,pages,total,current){
 if(!term||!total)return{hidden:true,text:''};
 const here=pages.find(p=>p.page===current),before=pages.filter(p=>p.page<current).reduce((s,p)=>s+p.count,0);
 return{hidden:false,text:here?`${before+1}/${total}`:`${total} ocorrências`};
}

// --- novo (via núcleo) ------------------------------------------------------
function newTarget(cycle,forward,pages,current,active){return findCore.findTarget(cycle,forward,hitsList(pages),current,active);}
function newCount(term,pages,total,current){
 if(!term||!total)return{hidden:true,text:''};
 const out=findCore.findCount(hitsList(pages),current);
 return{hidden:out.$==='Hidden',text:out.$==='Shown'?`${out.index}/${out.total}`:out.$==='All'?`${out.total} ocorrências`:''};
}

let seed=0x5eed;
const rnd=n=>{seed=(seed*1103515245+12345)>>>0;return seed%n;};

const CASES=20000;
let checked=0;
for(let i=0;i<CASES;i++){
 const pages=[];let total=0;
 rnd(8); // sorteio sem uso mantido: tirar mudaria a sequência e os casos já vistos
 const picks=[...Array(31)].map((_,k)=>k+1).filter(()=>rnd(3)===0);
 for(const page of picks){pages.push({page,count:1+rnd(5)});total+=pages.at(-1).count;}
 const current=1+rnd(36);
 const term=rnd(4)===0?'':'limite';
 const cycle=rnd(2)===0;
 const same=term!==''&&total>0&&pages.length>0; // ciclo só existe com termo e lista
 if(same){
  const forward=rnd(2)===0,active=rnd(total+2);
  const a=oldTarget(cycle,forward,pages,current,active),b=newTarget(cycle,forward,pages,current,active);
  if(a!==b){console.error(`ciclo divergiu: pages=${JSON.stringify(pages)} current=${current} active=${active} cycle=${cycle} forward=${forward} old=${a} new=${b}`);process.exit(1);}
  checked++;
 }
 const a=oldCount(term,pages,total,current),b=newCount(term,pages,total,current);
 if(a.hidden!==b.hidden||a.text!==b.text){console.error(`contador divergiu: pages=${JSON.stringify(pages)} total=${total} term=${JSON.stringify(term)} current=${current} old=${JSON.stringify(a)} new=${JSON.stringify(b)}`);process.exit(1);}
 checked++;
}
console.log(`FIND PASSED (${checked} comparações em ${CASES} casos)`);
