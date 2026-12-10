/* Árvore de processos de um teste, para ninguém sobrar vivo.

   O Playwright sobe o Electron em grupo de processo próprio (`detached`) e só o
   mata no `exit` do Node. Se o teste morre por sinal (SIGKILL do corredor) o
   Electron fica órfão; se recebe SIGTERM, o Playwright tenta fechar o app com
   educação e espera para sempre quando o app não responde. Aqui a limpeza é
   por SIGKILL, na árvore inteira, lida do `ps` antes de qualquer morte (depois,
   os órfãos já foram adotados pelo launchd e somem da árvore).

   Cada processo é identificado por pid + hora de início, para um pid reciclado
   nunca levar o SIGKILL de outro.

   O `opencode serve` é `detached`, fora do grupo do Electron: `closeApp` lê o
   ledger do runtime e mata o pid registrado com a mesma prova do produto
   (pid + hora de início + argumentos do serve da Mesa) (#105). */
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {readEntry,readProcessInfo,isAnnotatedServe,killGroup}=require('../src/agents/opencode-orphans.cjs');

const WIN=process.platform==='win32';

/* Linhas `pid ppid início` do CIM viram linhas da tabela; o Windows não tem
   grupo, então cada processo é o seu próprio grupo (`pgid=pid`) e o `descendants`
   desce só pela cadeia de pais. O início é o FileTime UTC, como o
   `readWindowsProcessInfo` do produto, para o pid+início valer entre duas leituras. */
export function parseWindowsProcessTable(out){
 const rows=[];
 for(const line of String(out||'').split(/\r?\n/)){
  const m=line.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s*$/);
  if(m)rows.push({pid:+m[1],ppid:+m[2],pgid:+m[1],start:m[3]});
 }
 return rows;
}
function windowsProcessTable(){
 try{
  const script="Get-CimInstance Win32_Process | ForEach-Object { if($_.CreationDate){ \"$($_.ProcessId) $($_.ParentProcessId) $($_.CreationDate.ToFileTimeUtc())\" } }";
  const out=execFileSync('powershell',['-NoProfile','-Command',script],{encoding:'utf8',timeout:10000,maxBuffer:16*1024*1024,windowsHide:true});
  return parseWindowsProcessTable(out);
 }catch{return [];}
}

/* Todos os processos: pid, pai, grupo e início. No Windows o `ps` não existe:
   a tabela vem do CIM uma vez por varredura (é cara, então o corredor só a lê
   no estouro e na falha, nunca a cada segundo — #612). Sem tabela, vazio. */
export function processTable(){
 if(WIN)return windowsProcessTable();
 let out;
 try{out=execFileSync('ps',['-A','-o','pid=,ppid=,pgid=,lstart='],{encoding:'utf8',maxBuffer:16*1024*1024});}catch{return [];}
 const rows=[];
 for(const line of out.split('\n')){
  const m=line.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.+?)\s*$/);
  if(m)rows.push({pid:+m[1],ppid:+m[2],pgid:+m[3],start:m[4]});
 }
 return rows;
}

/* Linhas da tabela detalhada do Windows
   (`pid<TAB>ppid<TAB>início<TAB>nome<TAB>cpu<TAB>handles<TAB>threads<TAB>comando`):
   o comando vai sem tab/quebra (o PowerShell troca por espaço) para a linha
   continuar sendo uma linha. CPU em ticks de 100 ns (Kernel+User) e handles/
   threads entram no retrato para separar bloqueio síncrono (cpu subindo
   entre dois retratos) de espera parada (#821). */
export function parseWindowsProcessTableDetailed(out){
 const rows=[];
 for(const line of String(out||'').split(/\r?\n/)){
  const m=line.match(/^\s*(\d+)\t(\d+)\t(\d+)\t([^\t]*)\t(\d+)\t(\d+)\t(\d+)\t(.*)$/);
  if(m)rows.push({pid:+m[1],ppid:+m[2],pgid:+m[1],start:m[3],name:m[4],cpuTicks:+m[5],handles:+m[6],threads:+m[7],command:m[8]});
 }
 return rows;
}
function windowsProcessTableDetailed(){
 try{
  const script="Get-CimInstance Win32_Process | ForEach-Object { if($_.CreationDate){ $cmd=($_.CommandLine -replace \"[`t`r`n]\",' '); $cpu=([long]$_.KernelModeTime+[long]$_.UserModeTime); \"$($_.ProcessId)`t$($_.ParentProcessId)`t$($_.CreationDate.ToFileTimeUtc())`t$($_.Name)`t$cpu`t$([long]$_.HandleCount)`t$([long]$_.ThreadCount)`t$cmd\" } }";
  const out=execFileSync('powershell',['-NoProfile','-Command',script],{encoding:'utf8',timeout:15000,maxBuffer:32*1024*1024,windowsHide:true});
  return parseWindowsProcessTableDetailed(out);
 }catch{return [];}
}

/* Linhas do `ps -A -o pid=,ppid=,pgid=,lstart=,time=,comm=,command=` viram a
   mesma tabela detalhada: o `lstart` em locale C tem cinco campos (`Wed Dec
   9 20:32:00 2026`), depois vêm o tempo de CPU acumulado, o `comm` e o
   comando inteiro. */
export function parsePosixProcessTableDetailed(out){
 const rows=[];
 for(const line of String(out||'').split('\n')){
  const m=line.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+([A-Z][a-z]{2} [A-Z][a-z]{2} [ 0-9]\d \d\d:\d\d:\d\d \d{4})\s+(\S+)\s+(\S+)\s+([\s\S]*)$/);
  if(m)rows.push({pid:+m[1],ppid:+m[2],pgid:+m[3],start:m[4],cpuTime:m[5],name:m[6],command:m[7]});
 }
 return rows;
}
function posixProcessTableDetailed(){
 try{
  const out=execFileSync('ps',['-A','-o','pid=,ppid=,pgid=,lstart=,time=,comm=,command='],{encoding:'utf8',timeout:10000,maxBuffer:32*1024*1024,env:{...process.env,LC_ALL:'C'}});
  return parsePosixProcessTableDetailed(out);
 }catch{return [];}
}

/* A tabela com nome e linha de comando, para o diagnóstico do corredor dizer
   QUEM está vivo (driver do Playwright, Electron, neto do Chromium, serve),
   não só pids. */
export function processTableDetailed(){
 return WIN?windowsProcessTableDetailed():posixProcessTableDetailed();
}

/* Da raiz para baixo, raiz inclusa quando ainda está viva: o relatório do
   estouro precisa mostrar a raiz sumida com filhos presentes (órfão) tanto
   quanto a árvore inteira viva atrás do teste preso. */
export function treeRows(root,table){
 const rows=[];
 const rootRow=table.find(row=>row.pid===root);
 if(rootRow)rows.push(rootRow);
 return [...rows,...descendants(root,table)];
}

export function formatProcessRow(row){
 const command=String(row.command||row.name||'').replace(/\s+/g,' ').trim().slice(0,260);
 const extras=[];
 if(Number.isFinite(row.cpuTicks))extras.push(`cpu ${(row.cpuTicks/1e7).toFixed(1)}s`);
 else if(row.cpuTime)extras.push(`cpu ${row.cpuTime}`);
 if(Number.isFinite(row.handles))extras.push(`handles ${row.handles} threads ${row.threads}`);
 return `pid ${row.pid} (pai ${row.ppid})${row.name?` ${row.name}`:''} — início ${row.start}${extras.length?` — ${extras.join(' ')}`:''} — ${command}`;
}

/* Linhas de escuta viram `{port,pid}`: o formato muda por ferramenta
   (`netstat -ano` no Windows, `ss -tlnp` no Linux, `netstat -anv` no macOS),
   o par porta/pid é o mesmo. Só entram pids pedidos. */
export function parseListeningPorts(out,{platform,pids=[]}={}){
 const wanted=new Set(pids);
 const found=[];
 for(const line of String(out||'').split(/\r?\n/)){
  const m=platform==='win32'
   ?line.match(/:(\d+)\s+\S+\s+LISTENING\s+(\d+)\s*$/)
   :platform==='linux'
    ?line.match(/:(\d+)\s+\S+:\*?\S*\s+users:\(\("[^"]*",pid=(\d+)/)
    :line.match(/\.(\d+)\s+\*\.\*\s+LISTEN\s+(\d+)\s*$/);
  if(m&&wanted.has(+m[2]))found.push({port:+m[1],pid:+m[2]});
 }
 return found;
}
function listeningPorts(pids){
 try{
  if(WIN)return parseListeningPorts(execFileSync('netstat',['-ano','-p','TCP'],{encoding:'utf8',timeout:10000,windowsHide:true}),{platform:'win32',pids});
  if(process.platform==='linux')return parseListeningPorts(execFileSync('ss',['-tlnp'],{encoding:'utf8',timeout:10000}),{platform:'linux',pids});
  return parseListeningPorts(execFileSync('netstat',['-anv','-p','tcp'],{encoding:'utf8',timeout:10000}),{platform:process.platform,pids});
 }catch{return [];}
}

/* O retrato do teste preso (#821): a árvore viva com comando, as portas em
   escuta dos processos dela e a raiz ausente quando já morreu. O corredor
   imprime isto no estouro e na falha, antes de matar qualquer coisa — é a
   evidência da próxima trava, em vez de "sem saída" outra vez. Nunca lança:
   diagnóstico que reprova a rodada por não conseguir diagnosticar não serve. */
export function diagnoseProcessTree(root,{table=null,extraRoots=[]}={}){
 try{
  const fullTable=table||processTableDetailed();
  const rows=treeRows(root,fullTable);
  const lines=[];
  const listed=new Set(rows.map(row=>row.pid));
  if(!fullTable.length)lines.push(`(sem tabela de processos: nada para mostrar abaixo do pid ${root})`);
  else if(!rows.length)lines.push(`(nenhum processo vivo desce do pid ${root}, e a raiz já saiu)`);
  else{
   if(!rows.some(row=>row.pid===root))lines.push(`raiz pid ${root} não está mais viva; abaixo, o que a tabela ainda mostra com esse pai:`);
   for(const row of rows)lines.push(formatProcessRow(row));
  }
  const ports=listeningPorts(rows.map(row=>row.pid));
  lines.push(ports.length?`portas em escuta da árvore:\n${ports.map(p=>`  porta ${p.port} (pid ${p.pid})`).join('\n')}`:'(nenhuma porta em escuta dos processos da árvore)');
  /* Órfãos dos mains já mortos (#821): a caminhada pela raiz não os alcança
     (o pai intermediário saiu da tabela), mas eles seguem encontráveis pelo
     pid do main que o tee do teste registrou — é a seção que faltava quando o
     retrato mostrava só a raiz com cpu parada. */
  for(const extra of [...new Set(extraRoots)].filter(pid=>pid&&pid!==root)){
   const orphans=treeRows(extra,fullTable).filter(row=>row.pid!==extra&&!listed.has(row.pid));
   lines.push(orphans.length
    ?`órfãos sob o main ${extra} (invisíveis pela raiz — o pai intermediário já morreu):\n${orphans.map(formatProcessRow).join('\n')}`
    :`órfãos sob o main ${extra}: (nenhum)`);
   for(const row of orphans)listed.add(row.pid);
  }
  return lines.join('\n');
 }catch(error){return `(diagnóstico indisponível: ${error?.message||error})`;}
}

/* Hora de início de um pid vivo, na mesma grafia da tabela (`start`): é a
   prova que separa o processo nosso do pid reusado pelo vizinho (#775). */
export function processStartTime(pid){
 if(!pid)return '';
 try{return readProcessInfo(pid)?.startTime||'';}catch{return '';}
}

/* Descendentes de `root` (sem ele), mais os membros dos grupos que algum
   descendente lidera — o Electron do Playwright é líder do próprio grupo. */
export function descendants(root,table=processTable()){
 const children=new Map();
 for(const row of table){
  if(!children.has(row.ppid))children.set(row.ppid,[]);
  children.get(row.ppid).push(row);
 }
 const found=new Map(),queue=[root];
 while(queue.length){
  for(const row of children.get(queue.shift())||[]){
   if(found.has(row.pid))continue;
   found.set(row.pid,row);queue.push(row.pid);
  }
 }
 const leaders=new Set([...found.values()].filter(row=>row.pid===row.pgid).map(row=>row.pid));
 for(const row of table)if(leaders.has(row.pgid)&&row.pid!==root&&!found.has(row.pid))found.set(row.pid,row);
 return [...found.values()];
}

/* SIGKILL em quem ainda é o mesmo processo (pid + início). Devolve os mortos.
   A tabela pode vir pronta de quem já varreu (`sweepTreeSurvivors`). */
export function killRows(rows,table=null){
 if(!rows.length)return [];
 const alive=new Map((table||processTable()).map(row=>[row.pid,row]));
 const killed=[];
 for(const row of rows){
  const now=alive.get(row.pid);
  if(!now||now.start!==row.start)continue;
  try{process.kill(row.pid,'SIGKILL');killed.push(row.pid);}catch{/* já morreu */}
 }
 return killed;
}

function pidAlive(pid){
 try{process.kill(pid,0);return true;}catch(error){return error?.code==='EPERM';}
}

/* A árvore sob `root` é nossa para matar? No Windows o pid sozinho não
   prova nada: o main pode ter saído e o pid sido reusado pelo teste vizinho
   (2 por vez) entre a leitura do início e o `taskkill` (#775, #821) — matar
   ali derruba a árvore do vizinho em silêncio. Com a prova, a hora de início
   relida tem de ser a mesma que foi lida antes do quit; sem prova lida, não
   mata (a varredura do corredor recolhe o órfão pela cadeia de pais). No
   POSIX o pid reusado na janela do fechamento não é o cenário observado e a
   guarda de saída já mata a própria árvore: nada muda. */
export function shouldKillTree(rootStart,nowStart,{win=WIN}={}){
 if(!win)return true;
 return Boolean(rootStart)&&nowStart===rootStart;
}

/* Mata a árvore inteira abaixo de `root` (no Windows, `taskkill /T`).
   Devolve se a árvore era nossa e foi ao `taskkill` — quem chama só dá o
   SIGKILL direto no pid quando isto é verdade. */
export function killTree(root,{expectedStart=''}={}){
 if(WIN){
  if(expectedStart&&!shouldKillTree(expectedStart,processStartTime(root)))return false;
  /* `/T /F` pode pendurar num filho de console preso; o killGroup do produto
     já usa prazo, e o fechamento do teste não pode ficar 600 s nele (#165).
     Um `taskkill` só não basta: sob carga o prazo de 2 s mata o próprio
     taskkill no meio e a árvore fica viva segurando os pipes do teste (#772).
     Repete enquanto a raiz estiver de pé, com teto de tentativas. */
  for(let attempt=0;attempt<4&&pidAlive(root);attempt++){
   try{execFileSync('taskkill',['/PID',String(root),'/T','/F'],{stdio:'ignore',timeout:2000,killSignal:'SIGKILL'});}catch{/* sem filhos ou já saiu */}
  }
  return true;
 }
 killRows(descendants(root));
 return true;
}

/* Quem ainda desce de `root` numa tabela já lida, com o pid protegido contra
   reuso (#775): `rootStart` é o início do main original, lido antes do quit.
   O CIM guarda o pai de criação, então o neto órfão continua encontrável pelo
   pid do main morto — mas se o Windows reusou esse pid para o Electron do
   teste vizinho, os filhos dele também aparecem com esse pai. Só é nosso
   quem nasceu depois do main original e, havendo um pid novo no lugar,
   antes do impostor. */
export function startBefore(a,b){
 if(!/^\d+$/.test(a)||!/^\d+$/.test(b))return a<b;
 const na=a.replace(/^0+/,'')||'0',nb=b.replace(/^0+/,'')||'0';
 if(na.length!==nb.length)return na.length<nb.length;
 return na<nb;
}
export function treeSurvivors(root,table,rootStart='',bornBefore=''){
 const current=table.find(row=>row.pid===root);
 const impostor=current&&rootStart&&current.start!==rootStart?current:null;
 return descendants(root,table).filter(row=>
  (!rootStart||!startBefore(row.start,rootStart))&&
  (!impostor||startBefore(row.start,impostor.start))&&
  /* Sem a hora do main, a hora da morte dele separa: órfão nosso nasceu antes
     do `exit`; filho de um pid reusado depois dele nasceu depois (#821). */
  (!bornBefore||startBefore(row.start,bornBefore)));
}

/* Faxina pós-quit no Windows (#772): neto do Chromium que sobrevive ao main
   herda os pipes do Electron e o driver do Playwright nunca vê EOF — o
   processo de teste fica vivo para sempre com as asserções já verdes. Uma
   varredura do CIM acha os órfãos pelo pid do main e o `killRows` confere
   pid + início antes do SIGKILL. */
function sweepTreeSurvivors(pid,rootStart='',bornBefore=''){
 /* Sem o início da raiz nem a hora da morte não há como separar órfão nosso
    de filho de pid reusado: prefere não varrer a matar o vizinho (#775). Com
    a hora da morte (`bornBefore`, #821) a separação volta a ser por tempo:
    órfão nasceu antes do `exit`, filho do impostor, depois. */
 if(!WIN||!pid||(!rootStart&&!bornBefore))return;
 try{
  const table=windowsProcessTable();
  killRows(treeSurvivors(pid,table,rootStart,bornBefore),table);
 }catch{/* faxina: o que sobrar o corredor recolhe no estouro */}
}

/* Guarda do processo de teste: na saída (normal ou por SIGTERM/SIGINT/SIGHUP)
   mata com SIGKILL tudo o que o teste subiu. Os sinais não esperam o
   fechamento educado do Playwright, que trava quando o app não responde.
   No Windows ela fica desligada de propósito (#612): outro processo não entrega
   SIGTERM ao teste (o kill do corredor é TerminateProcess, sem handler), e um
   `taskkill /T` no próprio pid durante o `exit` trocaria o código de saída de
   um teste que passou. Quem limpa a árvore no Windows é o corredor, que lê a
   tabela do CIM no estouro e na falha (`run-suite.mjs`). */
let guarded=false;
export function guardChildren(){
 if(guarded||WIN)return;
 guarded=true;
 process.on('exit',()=>{killTree(process.pid);});
 for(const [signal,code] of [['SIGTERM',143],['SIGINT',130],['SIGHUP',129]]){
  process.on(signal,()=>{killTree(process.pid);process.exit(code);});
 }
}

/* Fecha o serve registrado no ledger do runtime, com a identidade do produto:
   pid + hora de início + argumentos. Devolve os pids mortos; espera a árvore
   sumir (o runtime só pode ser apagado depois disso).

   Assume um runtime EXCLUSIVO deste teste: `helpers.mjs` cria um por teste,
   então o ledger só pode ser do app que o teste subiu, e o dono não é
   consultado antes do SIGKILL. Um teste que um dia compartilhe runtime com o
   app instalado precisa checar `ownerStillRuns` antes de matar. */
export async function killLedgerServer(ledgerDir,{timeout=5000}={}){
 if(!ledgerDir)return [];
 const entry=readEntry(ledgerDir);
 if(!entry)return [];
 const mine=()=>{const info=readProcessInfo(entry.pid);return info&&isAnnotatedServe(entry,info)};
 if(!mine())return [];
 try{killGroup({pid:entry.pid,pgid:entry.pid,signal:'SIGKILL'});}catch{/* já saiu */}
 const end=Date.now()+timeout;
 while(Date.now()<end){
  if(!mine())return [entry.pid];
  await new Promise(resolve=>setTimeout(resolve,50));
 }
 return [];
}

/* `app.close()` do Playwright espera o Electron sair e não tem prazo: preso no
   fechamento, o teste trava com ele. Aqui o fechamento tem prazo; estourou,
   o app morre com SIGKILL (árvore e grupo) e o teste reprova dizendo isso — app
   que não fecha é defeito, não detalhe de teste. Depois, o ledger do runtime
   é conferido: serve vivo ali também morre (#105). */
/* Fases do fechamento no main, para a falha do Windows dizer ONDE parou
   (#165): só "não fechou em 15 s" não separa app preso no `before-quit` de
   app que saiu devagar sob carga. O arquivo mora no runtime do teste (vira
   artefato na falha) e some quando o fechamento termina. */
async function traceQuit(app,file){
 try{
  await app.evaluate(({app,BrowserWindow},file)=>{
   const fs=process.getBuiltinModule('node:fs');
   const mark=line=>{try{fs.appendFileSync(file,`${Date.now()} ${line}\n`);}catch{/* sem arquivo */}};
   mark('close pedido');
   app.on('before-quit',()=>mark('before-quit'));
   app.on('will-quit',()=>mark('will-quit'));
   app.on('quit',()=>mark('quit'));
   app.on('window-all-closed',()=>mark('window-all-closed'));
   for(const win of BrowserWindow.getAllWindows())win.on('closed',()=>mark('janela closed'));
   process.on('exit',code=>mark(`process exit ${code}`));
  },file);
 }catch{/* app já fechando: o trace é opcional */ }
}
function quitTrace(file){
 try{
  const lines=fs.readFileSync(file,'utf8').trim().split('\n').filter(Boolean);
  return lines.slice(-12).join(' | ');
 }catch{return '';}
}
/* Transportes do Playwright já derrubados: o `closeApp` chamado direto pelo
   teste (sem o `app.close()` gracioso de ninguém) quitava o Electron e soltava
   os pipes, mas a conexão com o driver ficava aberta segurando o loop do
   processo do teste depois do PASS — `config-corrompido-ui` travou assim na
   PR #890 (run 48594084963, watchdog 86 com `Socket 127.0.0.1` vivo e os três
   mains já saídos com código 0) e `chat-assets.test.mjs` na #885 (subteste ok
   em 35,8 s, arquivo cancelado aos 180 s). Quem fecha os transportes é o
   `close()` cru do Playwright; aqui ele roda best-effort com prazo curto,
   UMA vez por app, e só quando o próprio `closeApp` quitou o processo (app
   já saído na entrada foi fechado pelo `runAppClose`, dono dos transportes). */
const transportsClosed=new WeakSet();
async function closePlaywrightTransports(app){
 if(!app||typeof app!=='object'||transportsClosed.has(app))return;
 transportsClosed.add(app);
 const raw=app.summaRawClose||app.close;
 if(typeof raw!=='function')return;
 const closing=Promise.resolve().then(()=>raw.call(app)).catch(()=>{});
 let timer;
 await Promise.race([closing,new Promise(resolve=>{timer=setTimeout(resolve,3000);})]);
 clearTimeout(timer);
}
export async function closeApp(app,{timeout=15000,ledgerDir='',requestQuit=()=>app.evaluate(({app})=>app.quit())}={}){
 if(!app)return;
 const runtime=ledgerDir||app.mesaRuntime||'';
 const trace=runtime?path.join(runtime,'fechamento.log'):'';
 if(trace)await Promise.race([traceQuit(app,trace),new Promise(resolve=>setTimeout(resolve,3000))]);
 /* App que o próprio teste já fechou: o Playwright descartou o objeto e
    `process()` lança. Ainda assim o ledger é limpo. */
 let proc;
 try{proc=app.process();}catch{await killLedgerServer(runtime);return;}
 const pid=proc?.pid;
 /* Início do main antes do quit (#775): é a prova que separa o órfão nosso do
    filho de um pid que o Windows reusou para o teste vizinho (2 por vez).
    Leitura com repetição curta (#821): sob carga o CIM passa dos 2 s uma vez
    e, sem a prova, a faxina abaixo ficava desligada — o órfão segurando os
    pipes deixava o teste verde pendurado com o loop cheio e cpu parada. */
 /* Processo já saído dispensa a prova de início (#821 rodada 3): o pid não
    existe mais e a leitura só gastaria as repetições; a faxina usa o
    bornBefore da hora da saída, que ela já sabe computar. */
 const exitedNow=proc&&(proc.exitCode!=null||proc.signalCode!=null);
 let rootStart=WIN&&pid&&!exitedNow?(readProcessInfo(pid)?.startTime||''):'';
 for(let attempt=0;WIN&&pid&&!rootStart&&attempt<3;attempt++){
  await new Promise(resolve=>setTimeout(resolve,200));
  rootStart=processStartTime(pid);
 }
 /* O `app.close()` do Playwright espera o `BrowserContext.close` responder; no
    Windows os filhos do Chromium herdam o stdio e podem segurar o pipe depois
    do exit do main (rodada 43128169284: as fases mostram `process exit 0` e o
    teste ainda estourava os 15 s). Pede o quit pelo próprio app, que é o
    caminho que o usuário percorre, e mede o `exit` do processo; os pipes do
    Playwright são soltos em seguida para a conexão pendente não segurar o teste. */
 /* Hora do `exit` em FileTime: é o `bornBefore` da faxina quando a prova do
    início falhou — órfão nosso nasceu antes da morte do main, filho de pid
    reusado nasceu depois (#821). */
 let exitedAt=0;
 const exited=new Promise(resolve=>{
  if(!proc)return resolve(false);
  if(proc.exitCode!==null||proc.signalCode!==null){exitedAt=Date.now();return resolve(true);}
  proc.once('exit',()=>{exitedAt=Date.now();resolve(true);});
 });
 let quitTimer=null;
 const quitSent=Promise.race([
  requestQuit().then(()=>true,()=>true),
  new Promise(resolve=>{quitTimer=setTimeout(()=>resolve(false),2000);}),
 ]);
 await quitSent;
 clearTimeout(quitTimer);
 let timer;
 const late=new Promise(resolve=>{timer=setTimeout(()=>resolve(false),timeout);});
 const ok=await Promise.race([exited,late]);
 clearTimeout(timer);
 /* O Playwright abre cinco pipes (`stdio: 'pipe'`), mas o Electron só usa os
    três primeiros. Os fds 3 e 4 ficam sem leitor e um neto do Chromium que
    sobrevive ao main segura a ponta de escrita: soltar só 0–2 deixava o
    processo de teste vivo para sempre (#165, rodada 43364514387). */
 if(ok)for(const stream of proc?.stdio||[])try{stream?.destroy?.();}catch{/* já fechado */}
 await killLedgerServer(runtime);
 sweepTreeSurvivors(pid,rootStart,rootStart?'':String(((exitedAt||Date.now())+11644473600000)*10000));
 if(ok||!pid){
  if(trace)try{fs.rmSync(trace,{force:true});}catch{}
  if(!exitedNow)await closePlaywrightTransports(app);
  return;
 }
 /* A morte forçada só com prova (#775/#821): entre o `exited` estourar e este
    ponto passaram ledger e faxina, e o Windows pode ter reusado o pid do main
    para o teste vizinho. Sem a mesma hora de início relida, matar o pid é
    matar a árvore alheia — o app fica para a varredura do corredor, que o
    acha pela cadeia de pais com a prova guardada no spawn. */
 /* A releitura também repete (#821 rodada 3): sob carga o CIM devolve null
    uma vez, e recusar a força por isso prendia o main em "esperando o
    depurador sair" com o close gracioso pendurado junto. A prova continua
    sendo hora igual à do spawn — repetição só tenta de novo, nunca aceita
    pid reusado. */
 let provado=shouldKillTree(rootStart,WIN?processStartTime(pid):rootStart);
 for(let attempt=0;WIN&&pid&&rootStart&&!provado&&attempt<3;attempt++){
  await new Promise(resolve=>setTimeout(resolve,200));
  provado=shouldKillTree(rootStart,processStartTime(pid));
 }
 const tried=provado?killTree(pid,{expectedStart:rootStart}):false;
 if(!WIN){try{process.kill(-pid,'SIGKILL');}catch{/* grupo já foi */}}
 if(tried){try{process.kill(pid,'SIGKILL');}catch{/* já foi */}}
 /* Mesmo com o processo morto à força, os pipes ficam abertos do nosso lado
    enquanto neto nenhum fechar a ponta herdada: soltar aqui também, senão o
    teste reprovado vira timeout calado (#772). */
 for(const stream of proc?.stdio||[])try{stream?.destroy?.();}catch{/* já fechado */}
 const phases=quitTrace(trace);
 await closePlaywrightTransports(app);
 throw Error(`o app não fechou em ${Math.round(timeout/1000)} s; ${tried?'morto com SIGKILL':'não morto (pid sem prova de início para matar com segurança)'}${phases?` (fases do main: ${phases})`:''}`);
}

/* O `app.close()` cru do Playwright não tem prazo: é o fechamento que os testes
   chamam no `finally`, e foi onde o `settings-ime-ui` ficou 600 s no CI do
   Windows (#612). Com prazo: estourou, o `closeApp` força o quit e mata, e o
   erro diz as duas coisas. O `launchDesk` envolve o `close` de todo app com
   isto, então teste nenhum precisa lembrar. */
export async function runAppClose(app,{timeout=15000,ledgerDir='',close=()=>app.close()}={}){
 /* O `app.close()` é sempre chamado, vivo ou saído (#821 rodada 3): é ele
    quem fecha os transportes WS do inspetor/DevTools e a conexão do
    Playwright. Com o processo já morto, o evaluate de quit do handler
    rejeita na hora (socket morto) e o fechamento liquida em ms — dispensar
    o close, como a rodada 2 fez, deixava a conexão aberta segurando o loop
    do teste depois do PASS. Quem trava aqui é o prazo abaixo + o closeApp
    do catch. */
 const closing=close();
 let timer=null;
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(`sem resposta em ${Math.round(timeout/1000)} s`)),timeout);});
 try{await Promise.race([closing,deadline]);}
 catch(error){
  clearTimeout(timer);
  await closeApp(app,{ledgerDir,timeout}).catch(()=>{});
  throw Error(`o app.close() não terminou (${error.message}); fechamento forçado pelo closeApp`);
 }
 clearTimeout(timer);
}
