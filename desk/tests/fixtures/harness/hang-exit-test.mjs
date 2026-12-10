/* Teste de mentira para o corredor (#612): processo que trava ou sai deixando
   um neto segurando o stdout herdado, os dois jeitos de pendurar a fatia.
     pendura           — imprime e fica preso em silêncio, sem julgar nada
     pendura-apos-pass — imprime o PASS do teste e fica preso (as duas vezes)
     sai-com-neto      — imprime `NETO <pid>`, sobe um neto que herda o stdout
                         e dorme 30 s, e sai com 0 (o `close` do corredor nunca
                         viria: o pipe só fecha quando o neto morrer)
     pendura-uma-vez   — sem o marcador (env HANG_MARKER) imprime o PASS e
                         pendura; com o marcador já escrito, sai com 0
     falha-rapida      — conta a vez no arquivo do env CONTADOR e sai com 1
                         na hora, como uma asserção que reprova
     pendura-com-diag  — grava uma linha no arquivo do `SUMMA_HARNESS_DIAG`
                         (a cauda do Electron do corredor, #821) e trava
     watchdog-86       — imprime o PASS e sai com 86 (o watchdog do arnês);
                         com o marcador (HANG_MARKER) já escrito, sai com 0
     sai-86            — imprime sem PASS e sai com 86, sem repetir */
import {spawn} from 'node:child_process';
import fs from 'node:fs';

const mode=process.argv[2];
if(mode==='pendura'){
 const counter=process.env.CONTADOR||'';
 if(counter){
  let n=0;try{n=Number(fs.readFileSync(counter,'utf8'))||0;}catch{/* primeira vez */}
  fs.writeFileSync(counter,String(n+1));
 }
 console.log('PENDURA antes da trava');
 setInterval(()=>{},1e6);
}
if(mode==='sai-com-neto'){
 const neto=spawn(process.execPath,['-e','setTimeout(()=>{},30000)'],{stdio:['ignore','inherit','ignore']});
 neto.unref();
 console.log(`NETO ${neto.pid}`);
 /* 1,5 s como o sai-sujo do spawn-test: tempo de um Electron subir e de a
    revista de 1 s do corredor ver o neto antes de o pai sair. */
 setTimeout(()=>process.exit(0),1500);
}
if(mode==='pendura-apos-pass'){
 console.log('fake-ui: ok');
 setInterval(()=>{},1e6);
}
if(mode==='pendura-uma-vez'){
 const marker=process.env.HANG_MARKER||'';
 if(marker&&fs.existsSync(marker)){console.log('segunda vez: ok');process.exit(0);}
 if(marker)fs.writeFileSync(marker,'x');
 console.log('fake-ui: ok');
 setInterval(()=>{},1e6);
}
if(mode==='pendura-com-diag'){
 const diag=process.env.SUMMA_HARNESS_DIAG||'';
 if(diag)fs.appendFileSync(diag,'electron fake: linha do stderr do main\n');
 console.log('PENDURA com diag antes da trava');
 setInterval(()=>{},1e6);
}
if(mode==='watchdog-86'){
 const marker=process.env.HANG_MARKER||'';
 if(marker&&fs.existsSync(marker)){console.log('segunda vez: ok');process.exit(0);}
 if(marker)fs.writeFileSync(marker,'x');
 console.log('fake-ui: ok');
 console.log('[arnês] processo vivo sem saída há 61s; recursos ativos:');
 console.log('[arnês]   Socket 127.0.0.1:57268');
 process.exit(86);
}
if(mode==='sai-86'){
 console.log('PENDURA antes da trava');
 process.exit(86);
}
if(mode==='falha-rapida'){
 const counter=process.env.CONTADOR||'';
 if(counter){
  let n=0;try{n=Number(fs.readFileSync(counter,'utf8'))||0;}catch{/* primeira vez */}
  fs.writeFileSync(counter,String(n+1));
 }
 console.log('asserção fake que reprova');
 process.exit(1);
}
