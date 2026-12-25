// @ts-check
/* Updater por clique da Mesa: checagem (GitHub releases da tag pública) e
   aplicação (git / bundle / zip) com rollback.

   - Checagem (#598): a versão vem do redirecionamento da página
     `releases/latest` (sem o limite de 60 pedidos/hora da API); a API fica
     como fonte secundária das notas e dos tamanhos, e o `tags` como último
     fallback. Semver ESTRITO contra `app.getVersion()` (prerelease/build não
     vira "versão estável"); cache de 24 h no runtime (`update.json`) com
     gravação serializada (duas checagens concorrentes não perdem entrada);
     fetch com prazo (rede presa não segura o Sobre) e dedup dos GETs em voo;
     offline/erro = silêncio (status "error", sem drama); limite da API vira
     `rateLimited` com o horário de `x-ratelimit-reset`.
   - Aplicação: o app grava uma CÓPIA DESTE ARQUIVO no tmpdir e a dispara
     destacada (`spawn` detached); o script espera o PID sair, aplica e reabre.
     Por isso este módulo só usa builtins do Node — ele viaja sozinho.
     O arranque do worker tem HANDSHAKE (arquivo de status escrito antes de
     qualquer mutação): quem chamou só fecha o app depois de o worker confirmar
     que subiu — Node ausente do PATH, spawn que falha ou handshake que não
     chega abortam a atualização COM o app ainda de pé.
   - Assinatura (#80): todo modo exige o manifesto Ed25519 da Release
     (`mesa-manifest-vX.Y.Z.json` + `.sig`, chave pública em
     `desk/update-signing-key.pub`). O manifesto declara versão, commit,
     `zipSha256` e `zipBytes`; git/bundle conferem o commit da tag e o modo zip
     baixa o ZIP ASSINADO da Release (não o codeload, que muda de bytes),
     confere tamanho/SHA-256 e só então aplica. Sem manifesto, com assinatura
     inválida ou hash/commit diferente, o update é recusado com o motivo.
   - Teto de download: manifesto 64 KB, assinatura 8 KB e zip 64 MB; o stream
     é cancelado assim que passa do teto (content-length ou leitura em pedaços).
   - Origem: clone (`desk/../.git`) → `git merge --ff-only` até o commit da tag
     assinada (a versão final é conferida no package.json; clone com
     trabalho local é recusado antes de qualquer mutação); bundle com
     `install-source.json` → atualiza o clone e re-sincroniza (install-app);
     sem git → baixa o zip assinado da tag, valida a versão no staging,
     substitui SÓ a lista explícita de arquivos de código (o manifesto gravado
     na instalação define o que é gerenciado: órfão gerenciado sai, arquivo
     local fica), nunca os caminhos protegidos.
   - Invariantes: NUNCA tocar `config.json`, Application Support/%APPDATA%,
     `desk/.runtime/` (só append em `desk.json`/`desk.log` do runtime é do
     app), sessões (`*.jsonl`), PDFs, `.xopp`, `node_modules`, `install-source.json`
     ou templates do usuário (as cópias do vault/matéria estão fora daqui).
     Somente GETs públicos; zero telemetria.
   - A aplicação é uma TRANSAÇÃO: instantâneo dos arquivos que a atualização
     gerencia ANTES de qualquer mutação (nada de percorrer a raiz toda), lock
     compartilhado entre Sobre/Atualizar/CLI, o app tem de ter SAÍDO no
     prazo (senão aborta sem tocar nada) e a instalação anterior permanece até
     a confirmação.
   - Rollback é REQUISITO: falhou no meio → instantâneo volta ao lugar (+ git
     reset para a cabeça antiga no modo git + `npm ci` de recuperação quando as
     dependências foram mexidas + re-sync do payload no bundle), o motivo vai
     para `.runtime/desk.log` e a
     versão antiga reabre. Se a própria recuperação falhar, o BACKUP fica no
     lugar (caminho no log) — nunca apagado em cima de um rollback incompleto. */
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {causeText,describeReceived}=require('./src/error-detail.mjs');
const {createI18n}=require('./src/i18n.mjs');
const ptCatalog=require('./src/locales/pt-BR.json');

/* Motivo em texto puro, como os demais `reason` do updater: o worker só leva
   o catálogo pt-BR (`WORKER_FILES`), então os dois idiomas apontam para ele. */
const REFUSED=createI18n({catalogs:{'pt-BR':ptCatalog,en:ptCatalog},language:'pt-BR'}).t;
const {CHECK_TTL,LATEST_RELEASE_URL,RELEASES_URL,TAGS_URL,XOURNAL_RELEASES_URL,XOURNAL_SITE_URL,appendLog,cacheWrite,fresh,isNativeVersion,isNewer,markToasted,readCache,semverCompare,semverParse,writeCache}=require('./updater-core.cjs');
const {LOCK_STALE_MS,acquireLock,defaultRun,doReopen,lockFileOf,needsShell,pidAlive,releaseLock,resolveNode,spawnReopen,spawnWorker,stageWorkerFiles,WORKER_FILES,waitForHandshake,waitForPid,workerEnv,writeHandshake}=require('./updater-worker.cjs');
const {applyZip,assertRealTarget,assertSafeEntries,isProtected,isReplaceable,manifestFile,normalizeRel,readManifest,readZip,removeOrphans,restoreTree,snapshotTree,stripCommonRoot,writeManifest}=require('./updater-files.cjs');
const {checkForUpdates,defaultFetchBuffer,defaultFetchJson,defaultFetchPage,latestReleaseFromPage,releaseFromGithub,releaseFromRedirect,releaseFromTags,sharedFetchJson,timedFetch,xournalLatest}=require('./updater-check.cjs');
const {defaultSleep,listElectronProcesses:defaultListElectronProcesses,npmCiWithRetry,waitForElectronProcesses}=require('./updater-npm-ci.cjs');
const {MANIFEST_MAX_BYTES,SIGNATURE_MAX_BYTES,ZIP_MAX_BYTES,assertAppliedCommitMatches,assertTagCommitMatches,loadSignedRelease,normalizeVersion,readUpdatePublicKey,tagMissingError}=require('./updater-signature.cjs');

/* ---------- aplicação ---------- */

function readFileSafe(file){
 try{return fs.readFileSync(file);}catch{return null;}
}

function lockChangedSince(before,lockFile){
 const after=readFileSafe(lockFile);
 if(!before&&!after)return false;
 if(!before||!after)return true;
 return !before.equals(after);
}

function installedVersion(dir){
 try{return String(JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8')).version||'');}catch{return '';}
}

/* #23: sem `install-source.json` (bundle antigo) ou com a origem sumida/sem
   `desk/`, o update recusa antes de qualquer download ou mutação. */
function bundleSourceError(sourceDir){
 if(!sourceDir)return REFUSED('err.update.sourceMissing');
 if(fs.existsSync(sourceDir)&&fs.existsSync(path.join(sourceDir,'desk')))return '';
 return REFUSED('err.update.sourceGone');
}

/* #6: no Windows, `npm ci` apaga o `node_modules` e um processo do Electron
   ainda vivo (MCP via ELECTRON_RUN_AS_NODE, chat lateral, filho do app) trava
   `electron.exe` com EPERM/EBUSY — o rollback reabre a versão antiga. Espera
   com prazo antes do ci e repete com espera crescente quando a falha é trava;
   quem segurava vai para o log com pid e caminho, nunca para a mensagem do
   Sobre. Fora do Windows nada muda. */
/** @param {{deskDir?: any, run?: any, platform?: any, log?: any, sleep?: any, listElectronProcesses?: any}} options */
async function npmCi({deskDir,run,platform=process.platform,log=()=>{},sleep=defaultSleep,listElectronProcesses=defaultListElectronProcesses}){
 if(platform==='win32')await waitForElectronProcesses({deskDir,platform,list:listElectronProcesses,sleep,log});
 await npmCiWithRetry({deskDir,run,platform,log,sleep});
}

/* Resultado real da aplicação, persistido no cache do runtime: é o que o
   Sobre mostra na reabertura (atualizada / recuperada / incompleta). */
function persistResult(cacheFile,result){
 if(!cacheFile)return Promise.resolve();
 return cacheWrite(cacheFile,cache=>({...cache,lastResult:{...result,at:Date.now()}}));
}

/* Pós-aplicação no macOS: a lógica do install-app (sync + codesign + registra
   no LaunchServices) re-rodando quando há bundle. Falha do install-app em modo
   git/zip não derruba o update (a fonte está íntegra; o bundle fica
   desatualizado e o motivo vai para o log) — em modo bundle é o próprio apply
   e aí sim vira rollback. */
/** Apaga o instantâneo quando ele não serve mais (update aplicado ou rollback
 * COMPLETO). Falha ao apagar só vai ao log: a transação já terminou e não pode
 * virar rollback nem "rollback incompleto" (2026-11-05).
 * @param {string} backup pasta do instantâneo
 * @param {(line:string)=>void} log
 * @returns {boolean} true se apagou
 * @example discardUpdateBackup('/tmp/mesa-update-backup-x', console.log)
 */
function discardUpdateBackup(backup,log){
 try{fs.rmSync(backup,{recursive:true,force:true});return true}
 catch(err){log(`update: instantâneo não foi apagado (${String(err&&err.message||err)})`);return false}
}

/* #155: a saída do install-app vai para o desk.log — no Mac de alguém, a linha
   `Electron do bundle: X → Y` precisa dizer se o Electron foi trocado. */
function logRunOutput(result,log){
 for(const line of String(result&&result.stdout||'').split('\n')){
  const text=line.trim();
  if(text)log(text);
 }
}

/** @param {{mode?: any, sourceDir?: any, run?: any, log?: any, platform?: any}} options */
async function syncBundle({mode,sourceDir,run,log,platform=process.platform}){
 const installScript=path.join(sourceDir,'desk','scripts','install-app.mjs');
 /* #181: no Windows o app instalado mora fora do clone
    (`%LOCALAPPDATA%\Programs\Summa`), então só o modo bundle tem o
    que re-sincronizar — o install-app copia Electron + payload para lá de
    novo. Git/zip (rodando do código) não têm instalação para tocar. */
 if(platform==='win32'){
  if(mode!=='bundle')return;
  logRunOutput(await run('node',[installScript],{cwd:path.join(sourceDir,'desk')}),log);
  return;
 }
 if(platform!=='darwin')return;
 const bundle=path.join(sourceDir,'Summa.app');
 /* #190: quem atualiza da versão antiga ainda tem o bundle com o nome antigo;
    o install-app cria o novo e apaga o velho depois. */
 const legacyBundle=path.join(sourceDir,'Mesa de Estudos.app');
 if(mode==='bundle'){
  logRunOutput(await run('node',[installScript],{cwd:path.join(sourceDir,'desk')}),log);
  return;
 }
 if(!fs.existsSync(bundle)&&!fs.existsSync(legacyBundle))return;
 try{logRunOutput(await run('node',[installScript],{cwd:path.join(sourceDir,'desk')}),log);}
 catch(e){log('update: install-app falhou ('+String(e&&e.message||e)+') — fonte atualizada, bundle desatualizado; rode npm run install-app');}
}

/* Modo git: o avanço só é seguro num clone sem trabalho local — `git reset
   --hard` do rollback destruiria essas mudanças. Política EXPLÍCITA: o update
   recusa clones sujos (modificação em arquivo rastreado) antes de qualquer
   mutação; arquivos não rastreados (`??`) sobrevivem ao reset e não bloqueiam. */
async function assertCleanClone(sourceDir,run){
 let status;
 try{status=(await run('git',['status','--porcelain'],{cwd:sourceDir})).stdout;}catch(e){
  throw Error('git status não respondeu ('+causeText(e)+') — clone recusado');
 }
 const sujos=status.split('\n').filter(l=>l.trim()&&!l.startsWith('??'));
 if(sujos.length){
  /* #160: código estável e contagem para o Sobre explicar a recusa sem parsear
     o texto do log (que continua o mesmo, para quem lê o desk.log). */
  const error=/** @type {Error & {code?: string, [field: string]: any}} */ (Error('o clone tem trabalho local (git status não limpo: '+sujos.length+' arquivo(s)) — atualização abortada para não destruir mudanças; commit/stash e rode de novo'));
  error.code='DIRTY_CLONE';
  error.files=sujos.length;
  throw error;
 }
}

/* #80: a tag anunciada pode ainda não existir no clone (release nova). Busca
   as tags e resolve o commit; tag ausente depois disso recusa o update. */
/** @param {{sourceDir?: any, version?: any, run?: any, log?: any}} options */
async function resolveTagCommit({sourceDir,version,run,log}){
 const tag=`v${normalizeVersion(version)}`;
 const rev=async()=>{
  try{return (await run('git',['rev-parse','--verify',`${tag}^{commit}`],{cwd:sourceDir})).stdout.trim();}
  catch{return '';}
 };
 let commit=await rev();
 if(commit)return {tag,commit};
 log(`update: tag ${tag} ausente no clone — buscando tags do remoto`);
 try{await run('git',['fetch','--tags','--force','origin'],{cwd:sourceDir});}
 catch(e){log('update: git fetch --tags falhou ('+causeText(e)+')');}
 commit=await rev();
 if(!commit)throw tagMissingError(version);
 return {tag,commit};
}

/* O coração do updater: uma TRANSAÇÃO verificável.
   `ok:false` = abortado antes de qualquer mutação ou rollback aplicado, e a
   versão antiga sobe de novo sozinha (o `reopen` roda nos caminhos que tocam
   o disco). A versão devolvida em `version` é a CONFERIDA no package.json —
   nunca a anunciada sem conferência. */
async function applyUpdate(opts={}){
 const {
  mode='zip',rootDir='',deskDir='',runtime='',announcedVersion='',sourceInfo=null,publicKey='',
  waitPid=0,reopen=null,run=defaultRun,fetchBuffer=defaultFetchBuffer,
  cacheFile='',lockFile='',pidTimeout=120000,
  manifestMaxBytes=MANIFEST_MAX_BYTES,signatureMaxBytes=SIGNATURE_MAX_BYTES,zipMaxBytes=ZIP_MAX_BYTES,
  snapshot=snapshotTree,restore=restoreTree, /* injeção de teste (mesma ideia do run) */
  platform=process.platform, /* injeção de teste para o sync do bundle */
  sleep=defaultSleep, /* #6: injeção de teste da espera/retry do npm ci */
  listElectronProcesses=defaultListElectronProcesses, /* #6: injeção de teste */
  allowOlder=false, /* só o CLI passa (`--versao` explícito): a chamada automática nunca */
 }=opts;
 const logFile=runtime?path.join(runtime,'desk.log'):'';
 const log=line=>appendLog(logFile,line);
 const finish=(result)=>{
  releaseLock(lockFile);
  doReopen(reopen,log);
  return result;
 };
 const sourceDir=mode==='zip'?rootDir:(mode==='bundle'?String(sourceInfo&&sourceInfo.path||''):rootDir);
 /* #23: o bundle pode ter vindo de um clone (`git`) ou de uma pasta extraída
    do zip (`zip`); a fonte sem `.git` aplica o zip NA própria fonte e o
    install-app re-sincroniza o payload. */
 const sourceMode=mode==='bundle'?(fs.existsSync(path.join(sourceDir,'.git'))?'git':'zip'):mode;
 const zipTarget=sourceMode==='zip'?(mode==='bundle'?sourceDir:rootDir):'';
 /* Snapshot cobre só o que a atualização gerencia: o payload do bundle (que o
    install-app reescreve por inteiro, node_modules incluso) ou, em git/zip, a
    lista explícita + o manifesto anterior — nunca a raiz toda. No bundle-zip a
    fonte é que é gerida pelo zip; o payload é refeito pelo install-app. */
 const snapshotRoot=mode==='bundle'&&sourceMode==='git'?deskDir:zipTarget||sourceDir;
 const npmCiDir=mode==='bundle'?path.join(sourceDir,'desk'):deskDir;
 if(!rootDir||!deskDir)throw Error(`applyUpdate: caminhos incompletos: recebido rootDir ${describeReceived(rootDir)}, deskDir ${describeReceived(deskDir)}; esperados os dois`);
 /* O zip e a tag da Summa 2 não são este código: aplicados no lugar, apagariam
    o app. Vale para o Sobre e para `npm run update`, com ou sem `--versao`. */
 if(isNativeVersion(announcedVersion)){
  const reason=REFUSED('err.update.nativeNeedsInstaller',{version:announcedVersion});
  log(`update: FALHOU (${reason})`);
  releaseLock(lockFile);
  return {ok:false,mode,version:announcedVersion,reason,refused:true,code:'NATIVE_ONLY'};
 }
 log(`update: começando (${mode} → v${announcedVersion||'?'} em ${rootDir})`);
 /* #23: bundle antigo sem `install-source.json` ou origem registrada que sumiu
    (ou não tem `desk/`) recusa ANTES de baixar e de tocar no payload — o modo
    `zip` sobre a raiz do bundle atualizaria `Contents/Resources`, fora do app. */
 if(mode==='bundle'){
  const sourceError=bundleSourceError(sourceDir);
  if(sourceError){
   log(`update: FALHOU (${sourceError})`);
   persistResult(cacheFile,{status:'refused',reason:'source-missing',mode,version:announcedVersion});
   return finish({ok:false,mode,version:announcedVersion,reason:sourceError,refused:true,code:'SOURCE_MISSING'});
  }
 }
 if(!sourceDir)throw Error(`applyUpdate: caminhos incompletos: recebido sourceDir ${describeReceived(sourceDir)}; esperado o caminho da instalação ou da origem registrada`);
 /* Anti-rollback (auditoria de segurança): quem controla os metadados da
    Release pública, sem a chave, pode marcar uma versão assinada antiga como
    `latest`. A anunciada tem de ser mais nova que a instalada — antes de
    qualquer mutação e antes de baixar. Instalada ilegível não prova rollback
    (segue para as conferências assinadas); anunciada fora do semver estável
    cai no `normalizeVersion` do manifesto. Igual também recusa: reinstalar a
    mesma versão não é update (nenhum fluxo do produto depende disso). */
 const installed=installedVersion(deskDir);
 if(!allowOlder&&semverParse(announcedVersion)&&semverParse(installed)&&semverCompare(announcedVersion,installed)<=0){
  const reason=`a v${announcedVersion} anunciada não é mais nova que a instalada (v${installed}) — atualização recusada`;
  log(`update: FALHOU (${reason})`);
  releaseLock(lockFile);
  /* O app nunca saiu — reabrir abriria uma segunda instância à toa (a mesma
     razão do aborto por PID no prazo). */
  return {ok:false,mode,version:announcedVersion,reason};
 }
 /* A4: o app tem de ter SAÍDO no prazo — sem "aplica mesmo assim" (duas
    instâncias escrevendo os mesmos arquivos). Aborta SEM tocar nada. */
 if(waitPid){
  const gone=await waitForPid(waitPid,pidTimeout);
  if(!gone){
   const reason='o app não encerrou no prazo — atualização abortada sem tocar nada';
   log('update: FALHOU ('+reason+')');
   releaseLock(lockFile);
   /* A4: o app NUNCA saiu — reabrir abriria uma segunda instância à toa. */
   return {ok:false,mode,version:announcedVersion,reason};
  }
 }
 const lockBefore=readFileSafe(path.join(npmCiDir,'package-lock.json'));
 let backup=null,created=[],written=[],head='',depsTouched=false,diverged=false,confirmedVersion=announcedVersion,cloneClean=false;
 try{
  const manifestRoot=mode==='bundle'&&sourceMode==='git'?deskDir:zipTarget||rootDir;
  const previous=readManifest(manifestRoot);
  backup=fs.mkdtempSync(path.join(os.tmpdir(),'mesa-update-backup-'));
  const snapshotInclude=mode==='bundle'&&sourceMode==='git'
   ?null // o payload inteiro é gerenciado pelo install-app
   :rel=>isReplaceable(rel)||normalizeRel(rel)==='.update-manifest.json';
  snapshot(snapshotRoot,backup,snapshotInclude);
  if(mode==='bundle'&&platform==='darwin'){
   /* O Info.plist mora fora do payload; entra no backup com nome reservado. */
   const plist=path.join(path.resolve(deskDir,'..','..','..'),'Contents','Info.plist');
   if(fs.existsSync(plist))fs.copyFileSync(plist,path.join(backup,'__Info.plist__'));
  }
  /* #80: nada é aplicado sem o manifesto assinado pela chave do autor. O zip
     baixado é o asset da Release (bytes estáveis), não o codeload. */
  const release=await loadSignedRelease({version:announcedVersion,publicKey,fetchBuffer,needZip:sourceMode==='zip',manifestMaxBytes,signatureMaxBytes,zipMaxBytes});
  log(`update: release v${release.manifest.version} assinada conferida (commit ${release.manifest.commit.slice(0,12)}${release.zip?`, zip ${release.manifest.zipBytes} bytes`:''})`);
  if(sourceMode==='zip'){
   /* `created`/`written` são do chamador: se a cópia morrer no meio, o
      rollback ainda sabe o que apagar e o que era gerenciado. */
   const result=applyZip(release.zip,{rootDir:zipTarget,announcedVersion:release.manifest.version,log,created,written});
   log(`update: zip aplicado (${result.replaced} arquivo(s) de código, ${result.skipped} pulado(s))`);
   writeManifest(manifestRoot,release.manifest.version,written);
   removeOrphans(zipTarget,previous,written,log);
   if(mode==='bundle')log(`update: fonte atualizada por zip — re-sincronizando o bundle a partir de ${sourceDir}`);
  }else{
   head=(await run('git',['rev-parse','HEAD'],{cwd:sourceDir})).stdout.trim();
   await assertCleanClone(sourceDir,run);
   /* Passou do portão: o clone estava limpo — o reset do rollback sabe disso. */
   cloneClean=true;
   const tag=await resolveTagCommit({sourceDir,version:announcedVersion,run,log});
   assertTagCommitMatches(release.manifest,tag.commit,{tag:tag.tag});
   log(`update: tag ${tag.tag} confere com o manifesto assinado (commit ${tag.commit.slice(0,12)})`);
   /* Avança até o commit ASSINADO da tag, não até a ponta da branch: com
      `git pull`, um commit no main depois da tag deixava o HEAD fora do
      manifesto e toda atualização por git era recusada até o próximo release.
      `--ff-only` mantém a regra antiga: nunca faz merge de histórico local. */
   await run('git',['merge','--ff-only',tag.commit],{cwd:sourceDir});
   log(`update: git merge --ff-only ${tag.tag} ok (commit da Release)`);
   /* Só o commit da Release é autenticado: clone já à frente da tag (código
      não assinado) não vira update. */
   const applied=(await run('git',['rev-parse','HEAD'],{cwd:sourceDir})).stdout.trim();
   assertAppliedCommitMatches(release.manifest,applied);
   log(`update: HEAD no commit assinado ${applied.slice(0,12)}`);
   if(mode==='bundle')log(`update: re-sincronizando o bundle a partir de ${sourceDir}`);
  }
  /* A1: "dependências mexidas" é estado INDEPENDENTE — vale desde que o lock
     mudou (antes do npm ci começar) e NÃO volta a false quando o ci termina;
     qualquer falha depois disso refaz o npm ci no rollback. */
  if(lockChangedSince(lockBefore,path.join(npmCiDir,'package-lock.json'))){
   log('update: package-lock.json mudou — rodando npm ci');
   depsTouched=true;
   await npmCi({deskDir:npmCiDir,run,platform,log,sleep,listElectronProcesses});
  }
  /* A3: "vX no lugar" só depois de conferir a versão INSTALADA no
     package.json. No modo git o commit da tag pode trazer outra versão no
     package.json — divergir da tag anunciada é aviso explícito, não sucesso silencioso. */
  const finalVersion=installedVersion(npmCiDir);
  if(announcedVersion&&finalVersion&&finalVersion!==String(announcedVersion)){
   diverged=true;
   confirmedVersion=finalVersion;
   log(`update: aviso — a versão instalada é v${finalVersion}, não a v${announcedVersion} anunciada (o modo git segue a branch de desenvolvimento)`);
  }else if(finalVersion){
   confirmedVersion=finalVersion;
  }
  await syncBundle({mode,sourceDir,run,log,platform});
  /* O update já está aplicado e conferido: falha ao limpar o instantâneo não
     pode cair no catch e desfazer a versão nova com um backup meio apagado
     (revisão de segurança, 2026-11-05). */
  discardUpdateBackup(backup,log);
  backup=null;
  if(diverged){
   log(`update: concluído — v${confirmedVersion||'?'} no lugar (divergente da v${announcedVersion} anunciada)`);
  }else{
   log(`update: concluído — v${confirmedVersion||'?'} no lugar (conferida no package.json)`);
  }
  persistResult(cacheFile,{status:'applied',mode,version:confirmedVersion||''});
  return finish({ok:true,mode,version:confirmedVersion||'',announced:announcedVersion,diverged});
 }catch(e){
  const reason=String(e&&e.message||e)||'falha desconhecida';
  if(!backup){
   /* Falha depois do commit (backup já dispensado) — raro, mas não há como
      piorar: o update está no lugar; reporta como sucesso perdido? Não:
      reporta a falha sem rollback possível. */
   log(`update: FALHOU (${reason}) — após o commit do backup; versão aplicada permanece`);
   persistResult(cacheFile,{status:'applied',mode,version:confirmedVersion||announcedVersion});
   return finish({ok:false,mode,version:confirmedVersion||announcedVersion,reason});
  }
  log(`update: FALHOU (${reason}) — rollback para a versão anterior`);
  try{
   /* A5: o reset só é seguro quando o clone estava LIMPO no portão (o reset
      descartaria trabalho do usuário); recusado no portão, nada é mexido. */
   if(head&&cloneClean){try{await run('git',['reset','--hard',head],{cwd:sourceDir});}catch(err){log('update: git reset falhou ('+String(err&&err.message||err)+')');}}
   restore(snapshotRoot,backup,created);
   /* Info.plist do bundle de volta (o install-app mexe nele fora do payload). */
   const plistBackup=path.join(backup,'__Info.plist__');
   if(fs.existsSync(plistBackup)){
    fs.copyFileSync(plistBackup,path.join(path.resolve(deskDir,'..','..','..'),'Contents','Info.plist'));
   }
   log('update: rollback aplicado; a versão anterior sobe de novo');
   /* O único estado que o rollback de código não cobre sozinho: lock trocado
      com dependências mexidas (npm ci morto no meio, node_modules da versão
      nova). Refaz o ci com o lock antigo e registra o motivo no desk.log. */
   if(depsTouched){
    try{await npmCi({deskDir:npmCiDir,run,platform,log,sleep,listElectronProcesses});log('update: npm ci de recuperação ok (lock antigo de volta)');}
    catch(err2){log('update: npm ci de recuperação TAMBÉM falhou ('+String(err2&&err2.message||err2)+') — rode npm ci à mão; node_modules pode estar inconsistente');}
   }
   /* A1: as dependências do payload do bundle NÃO vivem no instantâneo (o
      install-app apaga e reescreve o node_modules) — a recuperação é
      RE-RODAR o sync: o install-app copia os runtimeDeps do clone já
      restaurado (lock antigo, ci de recuperação acima), reescreve o payload
      e re-assina. Sem sync, o fallback re-assina a cópia devolvida e avisa
      que as dependências podem estar inconsistentes. No Windows (#181) o
      mesmo sync repõe a cópia instalada, sem código de assinatura. */
   if(mode==='bundle'&&(platform==='darwin'||platform==='win32')){
    try{
     await syncBundle({mode,sourceDir,run,log,platform});
     log('update: payload do bundle re-sincronizado após o rollback (dependências refeitas do clone restaurado)');
    }catch(err2){
     log('update: sync de recuperação falhou ('+String(err2&&err2.message||err2)+') — dependências do payload podem estar inconsistentes');
     if(platform==='darwin'){
      const bundle=path.resolve(deskDir,'..','..','..');
      try{await run('codesign',['--force','--deep','--sign','-',bundle],{timeout:120000});log('update: bundle re-assinado (ad-hoc) após o rollback');}
      catch(err3){log('update: re-assinatura do bundle falhou ('+String(err3&&err3.message||err3)+')');}
     }
    }
   }else if(platform==='darwin'){
    /* git/zip com bundle instalado do lado: melhor esforço — devolve o
       bundle à versão restaurada; falha não piora o rollback (só log). */
    await syncBundle({mode,sourceDir,run,log,platform});
   }
   /* Rollback COMPLETO dispensa o instantâneo: o A5 preserva o backup só no
      rollback incompleto. Sem este rm, cada update desfeito deixava uma cópia
      inteira da instalação em /tmp (`mesa-update-backup-*`, 2026-11-05).
      Falha ao apagar fica fora do catch: o rollback já está completo e não
      pode virar "incompleto" com um backup meio apagado. */
   discardUpdateBackup(backup,log);
   backup=null;
   /* #160: a recusa por clone sujo vem ANTES de qualquer escrita (o portão
      roda antes do merge e do npm ci), então nada foi trocado — o resultado
      é `refused`, nunca `recovered` ("a versão anterior voltou"). */
   if(e&&e.code==='DIRTY_CLONE'){
    const files=Number(e.files)||0;
    persistResult(cacheFile,{status:'refused',reason:'dirty-clone',files,mode,version:confirmedVersion||announcedVersion});
    return finish({ok:false,mode,version:confirmedVersion||announcedVersion,reason,refused:true,code:'DIRTY_CLONE',files});
   }
   persistResult(cacheFile,{status:'recovered',mode,version:confirmedVersion||announcedVersion,reason});
   return finish({ok:false,mode,version:confirmedVersion||announcedVersion,reason});
  }catch(err){
   /* A5: rollback incompleto NUNCA apaga o backup — é a última cópia da
      instalação anterior; o caminho vai no log. */
   const detail=String(err&&err.message||err);
   log(`update: rollback incompleto (${detail}) — backup PRESERVADO em ${backup}`);
   persistResult(cacheFile,{status:'incomplete',mode,version:announcedVersion,reason:`${reason}; rollback incompleto: ${detail}`});
   return finish({ok:false,mode,version:announcedVersion,reason:`${reason} (rollback incompleto: ${detail}; backup em ${backup})`,incomplete:true,backup});
  }
 }
}

/* ---------- entrada do worker (cópia deste arquivo no tmpdir) ---------- */

if(require.main===module&&process.argv[2]==='--apply'){
 let args={};
 try{args=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));}catch{}
 /* Handshake (A4): o arquivo de status sai ANTES de qualquer mutação — quem
    chamou só fecha o app depois de ver este arquivo. */
 if(args._status)writeHandshake(args._status,{pid:process.pid,phase:'started',at:Date.now()});
 (async()=>{
  const result=await applyUpdate(args);
  process.exit(result&&result.ok?0:1);
 })().catch(e=>{
  appendLog(args.runtime?path.join(args.runtime,'desk.log'):'',`update: worker caiu (${causeText(e)})`,{level:'error'});
  releaseLock(args.lockFile||'');
  process.exit(1);
 });
}

module.exports={
 RELEASES_URL,LATEST_RELEASE_URL,TAGS_URL,XOURNAL_RELEASES_URL,XOURNAL_SITE_URL,CHECK_TTL,
 semverParse,semverCompare,isNewer,readCache,writeCache,cacheWrite,fresh,markToasted,
 defaultFetchJson,defaultFetchBuffer,defaultFetchPage,timedFetch,sharedFetchJson,releaseFromGithub,releaseFromTags,releaseFromRedirect,latestReleaseFromPage,
 checkForUpdates,xournalLatest,
 normalizeRel,isProtected,isReplaceable,readZip,assertSafeEntries,stripCommonRoot,applyZip,
 assertRealTarget,manifestFile,readManifest,writeManifest,removeOrphans,
 snapshotTree,restoreTree,discardUpdateBackup,readFileSafe,lockChangedSince,installedVersion,defaultRun,needsShell,
 spawnReopen,doReopen,spawnWorker,stageWorkerFiles,WORKER_FILES,waitForPid,pidAlive,resolveNode,workerEnv,
 writeHandshake,waitForHandshake,acquireLock,releaseLock,lockFileOf,LOCK_STALE_MS,
 applyUpdate,syncBundle,appendLog,persistResult,readUpdatePublicKey,
 MANIFEST_MAX_BYTES,SIGNATURE_MAX_BYTES,ZIP_MAX_BYTES,
};
