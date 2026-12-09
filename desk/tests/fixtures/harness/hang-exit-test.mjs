/* Teste de mentira para o corredor (#612): processo que trava ou sai deixando
   um neto segurando o stdout herdado, os dois jeitos de pendurar a fatia.
     pendura           — imprime e fica preso em silêncio
     sai-com-neto      — imprime `NETO <pid>`, sobe um neto que herda o stdout
                         e dorme 30 s, e sai com 0 (o `close` do corredor nunca
                         viria: o pipe só fecha quando o neto morrer)
     pendura-uma-vez   — sem o marcador (env HANG_MARKER) imprime e pendura;
                         com o marcador já escrito, sai com 0 */
import {spawn} from 'node:child_process';
import fs from 'node:fs';

const mode=process.argv[2];
if(mode==='pendura'){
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
if(mode==='pendura-uma-vez'){
 const marker=process.env.HANG_MARKER||'';
 if(marker&&fs.existsSync(marker)){console.log('segunda vez: ok');process.exit(0);}
 if(marker)fs.writeFileSync(marker,'x');
 console.log('primeira vez: pendura');
 setInterval(()=>{},1e6);
}
