/* Sonda temporária da #821 (rodada 3): 15 ciclos de launchDesk + fechamento
   no estilo do withArtifacts (closeApp, depois runAppClose), despejando os
   recursos vivos do processo a cada ciclo. Se vazar socket CDP por ciclo, a
   contagem cresce na saída; se o loop ficar cheio no fim, o timer interno
   (unref) sai com 124 em vez de deixar o shell esperar para sempre.
   As variantes watchdog/tee/dispensa vêm do ambiente (ver o workflow de
   ensaio): SUMMA_HARNESS_WATCHDOG=off, SUMMA_HARNESS_TEE=off,
   SUMMA_HARNESS_CLOSE_SKIP=off. Sai do repo quando o laço terminar. */
import path from 'node:path';
import {launchDesk,newRuntime,resourceSnapshot,seedCourse,writeConfigJson} from '../../helpers.mjs';
import {removeDirBounded} from '../../temp-dir.mjs';
import {closeApp,runAppClose} from '../../proc-tree.mjs';

const ciclos=15;
for(let i=1;i<=ciclos;i++){
 const started=Date.now();
 const runtime=newRuntime(`sonda${i}`);
 const course=seedCourse(runtime,'Calc');
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Calc',name:'Cálculo I',path:course}]});
 const app=await launchDesk({runtime});
 const page=await app.firstWindow();
 await page.waitForSelector('body',{timeout:30000});
 const closedAt=Date.now();
 await closeApp(app,{ledgerDir:runtime}).catch(error=>console.log(`SONDA ${i} closeApp: ${error.message}`));
 const afterClose=Date.now();
 await runAppClose(app,{ledgerDir:runtime}).catch(error=>console.log(`SONDA ${i} runAppClose: ${error.message}`));
 const afterRunClose=Date.now();
 const [resursos,handles]=resourceSnapshot();
 console.log(`SONDA ciclo ${i}: total ${afterRunClose-started}ms (closeApp ${afterClose-closedAt}ms, runAppClose ${afterRunClose-afterClose}ms)`);
 console.log(`SONDA ciclo ${i}: ${resursos}`);
 console.log(`SONDA ciclo ${i}: ${handles}`);
 try{removeDirBounded(runtime);}catch{/* sonda */}
}
console.log('SONDA fim dos ciclos — processo deve sair sozinho');
setTimeout(()=>{console.log('SONDA loop preso apos o fim dos ciclos');process.exit(124);},20000).unref?.();
