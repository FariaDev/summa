/* Corredor comum dos testes que sobem um Electron cada (`run-hunts`, `run-ui`).
   Cada arquivo roda como processo próprio, com runtime de mentira e porta própria;
   `jobs` por vez. A saída de cada um sai inteira quando ele termina (sem misturar
   linhas de dois Electrons) e os que falham imprimem tudo no fim.

   Saída do arquivo: 0 = ok; 77 = pulado (a primeira linha diz o motivo, com o
   prefixo `PULADO:`); qualquer outro = falha. Pulado não reprova a rodada, mas
   aparece no resumo — nunca some calado.

   Nenhum Electron sobra: no estouro do prazo o teste recebe SIGTERM (a guarda
   dele, `proc-tree.mjs`, mata o que ele subiu e sai) e, 5 s depois, SIGKILL nele
   e em toda a árvore vista. Ao sair, o que o teste deixou vivo morre com
   SIGKILL e o resumo diz quem foi. No Windows não há tabela de processos pelo
   `ps` nem guarda no teste: a árvore morre com `taskkill /T` enquanto o teste
   ainda está vivo e, no estouro ou na falha, o resto é varrido pela tabela do
   CIM (#612).

   O arquivo liquida na saída do processo, não no fechamento dos pipes: um neto
   do Chromium pode herdar o stdout e segurar o `close` para sempre (#612). O
   prazo por arquivo é de 300 s (`--timeout` troca) — cerca de 1,8× a mediana
   de 163 s do `first-run-ui` em `windows-ui-seconds.json`, o mais lento na
   ponderação das fatias. Estourou, o relatório diz há quantos segundos o
   teste calou e mostra as últimas linhas, um artefato `.txt` fica em
   `tests/artifacts/` e no resumo do passo, e o arquivo só é repetido uma vez
   se a 1ª tentativa já tinha o teste julgado (PASS/ok impresso antes de
   calar) — trava sem esse sinal é falha de verdade, e asserção que reprova
   nunca é repetida. Repetido nunca sai calado: a linha de status, a contagem
   no resumo final e o artefato da 1ª tentativa ficam mesmo quando a 2ª passa. */
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {descendants,diagnoseProcessTree,killRows,killTree,processStartTime,processTable,processTableDetailed,startBefore,treeSurvivors} from './proc-tree.mjs';
import {appendTimingRow,slowest,SUITE_TIMES_FILE,LAUNCH_TIMES_FILE} from './suite-tempos.mjs';
import {ensureElectronBinary} from '../scripts/electron-binary.mjs';

export const SKIPPED=77;
const WIN=process.platform==='win32';
/* Depois que o processo sai, os pipes têm este prazo para fechar sozinhos;
   passou dele, o arquivo liquida com o que já saiu (#612). */
const STDIO_DRAIN_MS=2000;

export function parseArgs(argv,{jobs=2}={}){
 const args=[...argv];
 const take=(name,fallback)=>{
  const i=args.indexOf(name);
  if(i<0)return fallback;
  const value=args[i+1];
  args.splice(i,2);
  return value??fallback;
 };
 return {
  jobs:Math.max(1,Number(take('--jobs',String(jobs)))||jobs),
  block:String(take('--filter','')||''),
  timeout:Math.max(10,Number(take('--timeout','300'))||300)*1000,
  verbose:args.includes('--verbose'),
  match:args.find(a=>!a.startsWith('--'))||''
 };
}

/* Um arquivo de teste como processo próprio: {code, text, orphans, timedOut}.
   Liquida UMA vez, no `close`, na saída+dreno dos pipes ou no prazo+grace —
   o que vier primeiro. Antes o `exit` desarmava o prazo e o `close` podia
   nunca vir (neto herdando o stdout no Windows), e a fatia inteira ficava
   pendurada na promessa (#612). */
export function runFile(dir,file,{block='',timeout=300000,grace=5000,env={}}={}){
 return new Promise(resolve=>{
  /* Cauda do stdout/stderr do Electron (#821): o `launchDesk` grava nela via
     `SUMMA_HARNESS_DIAG` e o relatório do estouro/falha imprime o fim. Some na
     liquidação — o texto do relatório é a cópia que fica (artefato incluído). */
  const diagDir=path.join(dir,'artifacts');
  const diagPath=path.join(diagDir,`.harness-${Date.now()}-${file.replace(/[^\w.-]/g,'_')}.log`);
  try{fs.mkdirSync(diagDir,{recursive:true});}catch{/* o tee do teste é best-effort */}
  /* FileTime do spawn em número comum (o teste do núcleo recusa BigInt fora da
     casca, #49): a perda de precisão do double nessa magnitude é de
     microssegundos, e o valor só filtra a varredura sem a prova do início. */
  const spawnFileTime=String((Date.now()+11644473600000)*10000);
  const child=spawn(process.execPath,[path.join(dir,file),...(block?[block]:[])],{cwd:path.dirname(dir),env:{...process.env,...env,SUMMA_HARNESS_DIAG:diagPath}});
  let text='',timedOut=false,orphans=[],settled=false,hangSilence=0,diag='',diagLate='',exitSignal=null;
  /* Início do processo do teste, lido logo após o spawn: a prova que impede a
     varredura do fim de matar filho do teste vizinho num pid reusado (#775). */
  let childStart='',startTries=0;
  const pollStart=setInterval(()=>{
   if(childStart||++startTries>40){clearInterval(pollStart);return;}
   childStart=processStartTime(child.pid);
  },250);
  let lastOutputAt=Date.now();
  /* A árvore do teste, revista a cada segundo: depois que ele morre os filhos
     são adotados pelo launchd e só dá para achá-los por aqui. Um Electron leva
     segundos para subir, então nenhum escapa; o que vive menos que isso a
     guarda do próprio teste (`proc-tree.mjs`) já mata na saída. No Windows a
     tabela é o CIM, caro demais para reler a cada segundo: sem revista, e a
     varredura do fim lê a tabela na hora (#612). */
  const seen=new Map();
  const look=()=>{for(const row of descendants(child.pid))seen.set(row.pid,row);};
  const watch=WIN?null:setInterval(look,1000);
  /* Pids dos mains que o tee registrou (#821): são as raízes dos órfãos que a
     caminhada pela raiz do teste não alcança depois que o main morreu. */
  const electronPids=()=>{
   try{return [...new Set([...fs.readFileSync(diagPath,'utf8').matchAll(/electron-main pid=(\d+)/g)].map(m=>+m[1]))].filter(pid=>pid&&pid!==child.pid).slice(-50);}
   catch{return [];}
  };
  const onData=d=>{text+=d;lastOutputAt=Date.now();};
  child.stdout.on('data',onData);
  child.stderr.on('data',onData);
  let force=null,drain=null,hard=null;
  const timer=setTimeout(()=>{
   timedOut=true;
   hangSilence=Math.max(0,Math.round((Date.now()-lastOutputAt)/1000));
   /* O retrato antes da morte (#821): depois do `taskkill` a árvore já era;
    só o exame do que estava vivo diz quem segurava o arquivo. */
   try{diag=diagnoseProcessTree(child.pid,{extraRoots:electronPids()});}catch{diag='';}
   /* No Windows o `taskkill /T` só acha a árvore com o pai vivo; morto, os
      filhos já não descem dele pelo pai (#612). */
   if(WIN)killTree(child.pid,{expectedStart:childStart});
   try{child.kill('SIGTERM');}catch{/* já saiu */}
   force=setTimeout(()=>{
    /* Segundo retrato, já no grace (#821): a cpu da raiz entre os dois
       retratos separa bloqueio síncrono (subindo) de espera parada. */
    try{diagLate=diagnoseProcessTree(child.pid,{extraRoots:electronPids()});}catch{diagLate='';}
    look();killTree(child.pid,{expectedStart:childStart});try{child.kill('SIGKILL');}catch{/* já saiu */}
   },grace);
   /* Rede final: pipes presos não seguram a fatia além do grace. */
   hard=setTimeout(()=>settle(1),grace+STDIO_DRAIN_MS+2000);
  },timeout);
  const sweep=()=>{
   const table=processTable();
   let rows;
   if(WIN&&childStart)rows=treeSurvivors(child.pid,table,childStart);
   else if(WIN)rows=descendants(child.pid,table).filter(row=>!/^\d+$/.test(row.start)||!startBefore(row.start,spawnFileTime));
   else{
    const byPid=new Map(seen);
    for(const row of descendants(child.pid,table))byPid.set(row.pid,row);
    rows=[...byPid.values()];
   }
   return killRows(rows,table);
  };
  function settle(code){
   if(settled)return;
   settled=true;
   clearTimeout(timer);clearTimeout(force);clearTimeout(drain);clearTimeout(hard);
   clearInterval(pollStart);
   if(watch)clearInterval(watch);
   /* Saída limpa no Windows não varre: reler o CIM por arquivo custaria minutos
      por fatia, e processo que saiu de loop vazio não deixa Electron para trás
      (o driver do Playwright levaria o loop junto). Estouro e falha varrem. */
   const abnormal=code!==0&&code!==SKIPPED;
   /* O retrato da falha sai antes da varredura (#821): morto o órfão, o exame
      perde o principal suspeito. No estouro o retrato já veio do timer. */
   if((timedOut||abnormal)&&!diag){
    /* No POSIX o órfão já foi adotado pelo launchd e sumiu da árvore nova: a
       revista de 1 s (`seen`) ainda guarda quem era filho dele, e o retrato
       mistura as duas leituras para o órfão aparecer pelo nome antigo. */
    let table=null;
    if(seen.size){
     const detailed=processTableDetailed(),have=new Set(detailed.map(row=>row.pid));
     table=[...detailed,...[...seen.values()].filter(row=>!have.has(row.pid))];
    }
    try{diag=diagnoseProcessTree(child.pid,{table,extraRoots:electronPids()});}catch{diag='';}
   }
   if(!WIN||timedOut||abnormal)orphans=sweep();
   let electronTail='';
   try{electronTail=fs.readFileSync(diagPath,'utf8').slice(-3000).trim();}catch{/* teste nunca subiu Electron */}
   try{fs.rmSync(diagPath,{force:true});}catch{/* cauda é bônus, o relatório já a copiou */}
   let outText=text;
   if(timedOut){
    const lines=text.split('\n').filter(line=>line.trim());
    const tail=lines.slice(-12).join('\n')||'(sem saída)';
    outText=`${text}\nestourou o prazo de ${Math.round(timeout/1000)}s em ${file}; última saída há ${hangSilence}s antes do prazo\núltimas linhas da saída:\n${tail}\nse a última linha for o PASS do teste, a trava foi no encerramento ou na saída do processo dele, não na asserção`;
   }
   /* Código 86 é a saída nomeada do watchdog interno (#821): o teste estava
      vivo sem saída e o próprio arnês o derrubou — trava do corredor, com a
      mesma política de repetição do estouro de prazo no `runFileWithRetry`. */
   const watchdogExit=code===86;
   if(watchdogExit)outText+=`\n[corredor] o processo do teste saiu com o código 86 do watchdog do arnês (vivo sem saída, #821); tratado como trava do corredor`;
   /* O código (e sinal) da saída rápida nomeado (#821 rodada 3): o caso do
      settings-controls (job 149019963049) foi FALHA em 8 s com o PASS
      impresso, sem timeout, sem 86 e sem stack em nenhum processo — sem
      esta linha o relatório não dizia nem o código que reprovou. Fica depois
      dos marcadores de corte do testJudged, que julgam só o que veio antes. */
   if(abnormal&&!timedOut&&!watchdogExit)outText+=`\n[corredor] o processo do teste saiu com o código ${code}${exitSignal?` e o sinal ${exitSignal}`:''} antes do prazo`;
   if(timedOut||abnormal)outText+=`\ndiagnóstico do corredor — árvore viva e portas em escuta (raiz pid ${child.pid}):\n${diag||'(sem retrato da árvore)'}${diagLate&&diagLate!==diag?`\nsegundo retrato ao fim da graça (cpu subindo entre os dois = bloqueio síncrono; igual = espera parada):\n${diagLate}`:''}\núltima atividade do Electron (stdout/stderr do main):\n${electronTail||'(o tee do arnês não capturou saída do main)'}`;
   resolve({code:timedOut?1:(code??1),text:outText,orphans,timedOut,watchdogExit});
  }
  child.on('error',err=>{text+=`\n${err.message}`;settle(1);});
  /* `exit` não desarma mais nada: só marca o dreno. O `close` continua
     liquidando na hora quando os pipes fecham, como sempre. */
  child.on('exit',(code,signal)=>{exitSignal=signal;drain=setTimeout(()=>settle(code),STDIO_DRAIN_MS);});
  child.on('close',code=>settle(code));
 });
}

/* O teste já foi julgado quando a última linha dele antes do silêncio é o
   PASS/ok que ele imprime ao terminar as asserções. O relatório de estouro do
   `runFile` vem depois dessa linha, então ele é cortado fora antes de julgar. */
function testJudged(text){
 /* O despejo do watchdog sai no stdout DEPOIS do PASS (#821 rodada 3, visto
    na CI da PR do 86): o corte tem de parar antes dele, senão a última linha
    é `Socket ...` e o teste julgado parece não julgado — sem repetição. */
 const head=String(text||'').split(/\n(?:estourou o prazo de |\[corredor\] o processo do teste saiu com o código 86|\[arnês\] processo vivo sem saída)/)[0];
 const lines=head.split('\n').filter(line=>line.trim());
 const last=(lines.at(-1)||'').trim();
 return /\bPASS(ED)?\b/i.test(last)||/:\s*ok\.?\s*$/i.test(last);
}

/* Uma repetição, só para o estouro do corredor com o teste já julgado (#612,
   revisão): os logs mostram PASS impresso e trava no encerramento/saída do
   processo — defeito do arnês em volta dele, não da asserção. Sem o PASS na
   saída, a trava é falha de verdade e não repete; falha de asserção sai
   rápido com código != 0 e NUNCA é repetida. Quem repete volta marcado
   (`retried`, `timeoutSeconds`, `firstText`) para a linha de status, o resumo
   e o artefato nunca esconderem a repetição. */
export async function runFileWithRetry(dir,file,opts={}){
 const first=await runFile(dir,file,opts);
 /* Trava do corredor = estouro de prazo OU saída 86 do watchdog (#821): nos
    dois o processo morre sem veredito depois de julgado — defeito do arnês
    em volta do teste, repetível; sem o PASS, falha de verdade nas duas. */
 if(!(first.timedOut||first.watchdogExit)||!testJudged(first.text))return first;
 const seconds=Math.round((opts.timeout??300000)/1000);
 const motive=first.watchdogExit?'saiu com o código 86 do watchdog (processo vivo sem saída)':`estourou o prazo de ${seconds}s`;
 const marks=first.watchdogExit?{watchdogExit:true}:{timeoutSeconds:seconds};
 const second=await runFile(dir,file,opts);
 if(second.code===0||second.code===SKIPPED)
  return {...second,...marks,retried:true,firstText:first.text,text:`[corredor] a 1ª tentativa ${motive} depois de o teste imprimir o PASS (trava do corredor, sem falha de asserção) e foi repetida uma vez; a repetição ${second.code===0?'passou':'foi pulada'}.\n${second.text}`};
 return {...second,...marks,code:1,retried:true,firstText:first.text,text:`[corredor] ${motive} nas duas tentativas.\n--- 1ª tentativa ---\n${first.text}\n--- 2ª tentativa ---\n${second.text}`};
}

/* A linha de um arquivo no andamento da rodada. Repetido carrega o estouro no
   nome, para o verde dele não passar calado entre os `ok` (revisão da #612). */
export function formatStatusLine({status,retried=false,timeoutSeconds=0,watchdogExit=false}={},file,seconds){
 const word={ok:'ok   ',pulado:'pulado',falha:'FALHA'}[status]||status;
 const marker=retried?(watchdogExit?' (repetido após watchdog de 86)':` (repetido após estouro de ${timeoutSeconds}s)`):'';
 return `${retried?word.trim():word}${marker} ${file} (${seconds}s)`;
}

/* O teste morto pelo prazo não roda o `withArtifacts` dele, então o estado em
   que parou fica só no log do job. Este `.txt` em `tests/artifacts/` é o
   artefato que o workflow sobe (sempre no Windows, mesmo quando a repetição
   passa — revisão da #612). Devolve o nome ou null. */
function saveTimeoutArtifact(file,seconds,out){
 try{
  const dir=path.join(path.dirname(fileURLToPath(import.meta.url)),'artifacts');
  fs.mkdirSync(dir,{recursive:true});
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');
  const name=`${stamp}-${file.replace(/\.mjs$/,'')}-timeout.txt`;
  const body=out.firstText?`1ª tentativa (trava do corredor):\n${out.firstText}\n\nresultado final:\n${out.text}`:out.text;
  const repetido=out.watchdogExit?'sim, após código 86 do watchdog com o teste já julgado':`sim, após ${out.timeoutSeconds}s com o teste já julgado`;
  fs.writeFileSync(path.join(dir,name),`arquivo: ${file}\nduração total: ${seconds}s\nrepetido após estouro: ${out.retried?repetido:'não'}\nórfãos mortos pelo corredor: ${(out.orphans||[]).join(', ')||'nenhum'}\n\n${body}`);
  console.log(`[corredor] artefato do timeout: tests/artifacts/${name}`);
  return name;
 }catch{/* o resumo já diz o essencial; artefato é bônus */return null;}
}

/* O resumo do passo no GitHub é onde o verde repetido aparece sem precisar
   abrir artefato nem log: quem estourou o prazo ganha uma linha nele. */
function noteStepSummary(file,out,artifactName){
 const summary=process.env.GITHUB_STEP_SUMMARY;
 if(!summary)return;
 const what=out.watchdogExit
  ?(out.retried?'saiu com o código 86 do watchdog com o teste já julgado e foi repetido':'saiu com o código 86 do watchdog sem PASS impresso (sem repetição)')
  :out.retried?`estourou ${out.timeoutSeconds}s com o teste já julgado e foi repetido`:'estourou o prazo do corredor sem PASS impresso (sem repetição)';
 try{fs.appendFileSync(summary,`- \`${file}\`: ${what}${artifactName?` — artefato \`tests/artifacts/${artifactName}\``:''}\n`);}catch{/* resumo é bônus */}
}

export async function runSuite({label,dir,files,jobs,block='',timeout=300000,verbose=false,serialFiles=new Set()}){
 /* Um download antes de N Electrons em paralelo (Electron 45, relatório do Mac). */
 ensureElectronBinary({electronDir:path.join(dir,'..','node_modules','electron')});
 const started=Date.now();
 const run=new Date(started).toISOString();
 const results=[];
 async function runOne(file,concurrency){
  const at=Date.now();
  const out=await runFileWithRetry(dir,file,{block,timeout,env:{MESA_LAUNCH_TIMES:LAUNCH_TIMES_FILE}});
  const ms=Date.now()-at;
  const seconds=Math.round(ms/1000);
  const status=out.code===0?'ok':out.code===SKIPPED?'pulado':'falha';
  if(out.timedOut||out.watchdogExit||out.retried)noteStepSummary(file,out,saveTimeoutArtifact(file,seconds,out));
  results.push({file,status,text:out.text,seconds,ms,orphans:out.orphans||[],retried:!!out.retried,timeoutSeconds:out.timeoutSeconds||0,watchdogExit:!!out.watchdogExit});
  appendTimingRow(SUITE_TIMES_FILE,{suite:label,file,ms,status,jobs:concurrency,run,ts:new Date().toISOString()});
  console.log(formatStatusLine({status,retried:out.retried,timeoutSeconds:out.timeoutSeconds,watchdogExit:out.watchdogExit},file,seconds));
 }
 for(const file of files)if(serialFiles.has(file))await runOne(file,1);
 const parallel=files.filter(file=>!serialFiles.has(file));
 const concurrency=Math.min(jobs,parallel.length);
 let next=0;
 async function worker(){
  while(next<parallel.length)await runOne(parallel[next++],concurrency);
 }
 await Promise.all(Array.from({length:concurrency},worker));
 results.sort((a,b)=>a.file.localeCompare(b.file));
 for(const r of results){
  if(r.status==='ok'&&!verbose)continue;
  console.log(`\n===== ${r.file} =====\n${r.text.trimEnd()}`);
 }
 const failed=results.filter(r=>r.status==='falha');
 const skipped=results.filter(r=>r.status==='pulado');
 const ok=results.length-failed.length-skipped.length;
 console.log(`\n==== ${label}: ${ok} ok, ${failed.length} com falha, ${skipped.length} pulados em ${Math.round((Date.now()-started)/1000)}s (${jobs} por vez) ====`);
 const retriedList=results.filter(r=>r.retried);
 if(retriedList.length)console.log(`repetidos após estouro do corredor (teste já julgado na 1ª tentativa): ${retriedList.length}\n- ${retriedList.map(r=>`${r.file} (${r.watchdogExit?'watchdog de 86':`estouro de ${r.timeoutSeconds}s`})`).join('\n- ')}`);
 const top=slowest(results.filter(r=>r.status!=='pulado'),10);
 if(top.length)console.log(`\n10 mais lentos:\n${top.map(r=>`  ${(r.ms/1000).toFixed(1).padStart(6)}s  ${r.file}`).join('\n')}`);
 if(failed.length)console.log(`falharam:\n- ${failed.map(r=>r.file).join('\n- ')}`);
 const leaked=results.filter(r=>r.orphans.length);
 if(leaked.length)console.log(`processos que sobraram vivos (mortos com SIGKILL):\n- ${leaked.map(r=>`${r.file}: ${r.orphans.join(', ')}`).join('\n- ')}`);
 if(skipped.length)console.log(`pulados:\n- ${skipped.map(r=>`${r.file}: ${(r.text.split('\n').find(l=>l.startsWith('PULADO:'))||'PULADO: sem motivo').slice(8)}`).join('\n- ')}`);
 return failed.length?1:0;
}
