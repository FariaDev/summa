// @ts-check
/* Painel "Componentes" do Sobre: versão instalada e estado do OpenCode
   (o motor do tutor), de Node e de Xournal++. As decisões de texto/estrutura são do núcleo
   (`core/dialogsview.bend` → `dialogsview.core.js`); aqui são os fatos de host.

   - Mesa: `app.getVersion()` (ou o que o chamador passar) comparado com a
     última release (cache da checagem do updater).
   - Node: só em quem roda do código ou do bundle ligado a ele; o instalador
     (.exe, AppImage, DMG) se atualiza sem Node e não mostra a linha (#148).
     O que o worker/setup usam é o node do SISTEMA — medido com
     `node --version` (o `process.versions.node` do main do Electron é o
     runtime EMBUTIDO e não serve); sem resposta cai no embutido, rotulado
     como tal. Abaixo de 22.19 o painel avisa. O corte é decisão do núcleo
     (`nodeState`).
   - Xournal++: macOS lê `CFBundleShortVersionString`, Windows roda o `.exe
     --version`; a comparação com `xournalpp/xournalpp/releases/latest` é só
     informativa (com link) — o app não atualiza o Xournal++.
   - OpenCode: a versão vem da detecção que o app já tem (o prime do boot
     lê `opencode --version` e grava no cache por mtime); o painel só lê
     esse fato injetado, sem comando novo na abertura. Abaixo da 2.x o
     turno do tutor não roda (o mesmo corte de `oldOpenCode`).

   Cache de 24 h em runtime/update.json (compartilhado com o updater); checagem
   automática 1×/dia cobre a Mesa; Node e Xournal++ só sob demanda no painel.
   Somente GETs públicos; zero telemetria. */
const fs=require('node:fs');
const path=require('node:path');
const updater=require('./updater.cjs');
const dialogsCore=require('./src/generated/dialogsview.core.js').default;
const {message}=require('./src/i18n.mjs');

function coreListToArray(node){
 const out=[];
 for(let current=node;current&&current.$==='Con';current=current.tail)out.push(current.head);
 return out;
}

function defaultRun(cmd,args=[],opts={}){
 return updater.defaultRun(cmd,args,opts);
}

function parseVersion(text){
 const m=/(\d+\.\d+(?:\.\d+)?)/.exec(String(text||''));
 return m?m[1]:'';
}

/* B3: o Node que interessa é o do SISTEMA (o que o worker/setup e o npm usam).
   `process.versions.node` no main do Electron é o runtime EMBUTIDO; medir de
   verdade com `node --version`. Sem resposta = embutido, rotulado como tal. */
/** @param {{run?: any, timeout?: number}} [options] */
async function systemNodeVersion({run=defaultRun,timeout=5000}={}){
 try{
  const r=await run('node',['--version'],{timeout});
  const version=parseVersion(r.stdout);
  if(version)return {version,source:'system'};
 }catch{}
 return {version:String(process.versions.node||''),source:'embedded'};
}

/**
 * O programa de escrita que a Mesa usa para o Xournal++ (#133): o `xournalPath`
 * do usuário, ou o `.app` padrão no macOS; fora dele, vazio.
 * @param {{xournalPath?: string}} config
 * @param {string} platform
 * @returns {string}
 * @example xournalTarget({xournalPath: '/opt/xournalpp'}, 'linux') // '/opt/xournalpp'
 */
function xournalTarget(config,platform){
 return String((config||{}).xournalPath||'')||(platform==='darwin'?'/Applications/Xournal++.app':'');
}

/* Xournal++: .app no macOS (plist), .exe no Windows (--version). */
/** @param {{target?: any, platform?: any, run?: any}} options */
async function xournalVersion({target,platform=process.platform,run=defaultRun}){
 if(!target)return '';
 try{
  if(platform==='darwin'){
   const app=target.endsWith('.app')?target:target+'.app';
   const plist=path.join(app,'Contents','Info.plist');
   if(!fs.existsSync(plist))return '';
   try{
    const r=await run('/usr/libexec/PlistBuddy',['-c','Print :CFBundleShortVersionString',plist],{timeout:5000});
    return parseVersion(r.stdout);
   }catch{
    const r=await run('plutil',['-extract','CFBundleShortVersionString','raw','-o','-',plist],{timeout:5000});
    return parseVersion(r.stdout);
   }
  }
  if(!fs.existsSync(target))return '';
  const r=await run(target,['--version'],{timeout:8000});
  return parseVersion(r.stdout);
 }catch{return '';}
}

/** @param {any} entry @param {{latest?: string, offline?: boolean}} [options] */
function rowState(entry,{latest='',offline=false}={}){
 /* Sem resposta do registry a Mesa não adivinha, nunca ✓: com a versão
    instalada conhecida isso é "não deu para conferir" (offline, não é erro);
    sem ela, "desconhecido". */
 if(!entry||!entry.version)return {$:'CompUnknown'};
 if(!latest)return offline?{$:'CompOffline'}:{$:'CompUnknown'};
 if(updater.isNewer(latest,entry.version))return {$:'CompOutdated',latest};
 return {$:'CompOk'};
}

const OPENCODE_SITE_URL='https://opencode.ai';

/* Linhas na ordem do núcleo (`componentIds`): opencode, node, xournal (a Mesa fica fora da lista). */
async function collect(opts={}){
 const {
  config={},cacheFile='',version='',manual=false,testMode=false,
  fetchJson=updater.defaultFetchJson,fetchPage=updater.defaultFetchPage,run=defaultRun,now=Date.now(),
  platform=process.platform,nodeVersion,nodeSource,systemNode=true,
  opencodeVersion='',opencodeFound,
 }=opts;
 const fetchNet=testMode?async()=>{throw Error('modo de teste');}:fetchJson;
 const fetchPageNet=testMode?async()=>{throw Error('modo de teste');}:fetchPage;
 const cache=cacheFile?updater.readCache(cacheFile):{};
 const byId={};

 /* Mesa: a checagem do updater (cache 24 h) é a única fonte da última release. */
 {
  const release=cache.release;
  const state=release
   ? rowState({version}, {latest:String(release.version||'')})
   : {$:'CompUnknown'};
  byId.mesa={id:'mesa',label:'Mesa',version:String(version||''),
   state:state.$==='CompOutdated'?'outdated':state.$==='CompOk'?'ok':'unknown',
   latest:String(release&&release.version||''),note:'',hint:'',link:'',linkLabel:'',canUpdate:false};
 }

 /* OpenCode: o motor do tutor, sempre no painel. A versão é o fato injetado
    da detecção do app (cache do prime do boot); 1.x conhecida avisa como o
    Node antigo avisa — sem comparar com release nenhuma. */
 {
  const installed=parseVersion(opencodeVersion);
  const major=Number(String(installed||'').split('.')[0])||0;
  const state=!installed?{$:'CompUnknown'}:(major<2?{$:'CompWarn',note:message('component.opencodeTooOld')}:{$:'CompOk'});
  byId.opencode={
   id:'opencode',label:'OpenCode',version:installed,
   state:state.$==='CompWarn'?'warn':state.$==='CompOk'?'ok':'unknown',
   latest:'',note:state.$==='CompWarn'?String(state.note||''):'',
   hint:installed||opencodeFound?'':message('component.hint.opencodeUnset'),
   link:OPENCODE_SITE_URL,linkLabel:message('component.openSite'),canUpdate:false,
  };
 }

 /* Node: B3 — mede o node do SISTEMA (o que o worker/setup usam); o corte
    22.19 é do núcleo. Instalador não usa Node para nada: sem linha e sem medir. */
 if(systemNode){
  const info=nodeVersion===undefined?await systemNodeVersion({run}):{version:String(nodeVersion||''),source:nodeSource||'system'};
  const [major,minor]=String(info.version||'').split('.').map(n=>Number(n)||0);
  const state=!info.version?{$:'CompUnknown'}:dialogsCore.nodeState(major,minor);
  byId.node={
   id:'node',label:info.source==='system'?message('component.node.system'):message('component.node.embedded'),version:String(info.version||''),
   state:state.$==='CompWarn'?'warn':state.$==='CompOk'?'ok':'unknown',
   latest:'',note:state.$==='CompWarn'?String(state.note||''):'',
   hint:info.source==='system'?'':message('component.hint.nodeEmbedded'),
   link:'',linkLabel:'',canUpdate:false,
  };
 }

 /* Xournal++: informativo — última release só sob demanda; link oficial sempre. */
 {
  const target=xournalTarget(config,platform);
  const installed=await xournalVersion({target,platform,run});
  const latest=manual?await updater.xournalLatest({cacheFile,fetchJson:fetchNet,fetchPage:fetchPageNet,now,manual}):{version:(cache.xournal&&cache.xournal.version)||'',known:!!(cache.xournal&&cache.xournal.version)};
  const state=target&&installed?rowState({version:installed},{latest:latest.version}):{$:'CompUnknown'};
  byId.xournal={
   id:'xournal',label:'Xournal++',version:installed,
   state:state.$==='CompOutdated'?'outdated':state.$==='CompOk'?'ok':'unknown',
   latest:latest.version,note:'',
   hint:target?'':message('component.hint.xournalUnset'),
   link:updater.XOURNAL_SITE_URL,linkLabel:message('component.openSite'),canUpdate:false,
  };
 }

 const rows=coreListToArray(dialogsCore.componentIds()).map(id=>byId[id]).filter(Boolean);
 return {rows};
}

module.exports={systemNodeVersion,xournalVersion,xournalTarget,collect,OPENCODE_SITE_URL};
