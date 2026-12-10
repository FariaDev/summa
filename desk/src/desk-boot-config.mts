import path from 'node:path';
import {createRequire} from 'node:module';
import {readConfig,writeConfig,seedConfig,normalize,legacyCloneRuntime,quarantineCorruptConfig,newestCorruptConfigBackup,recoverCorruptConfigBackup} from '../config.cjs';
import {writeConfigPreservingExtras} from '../config-write.cjs';
import {isMacosRelease,previousMacosRuntime} from '../macos-release.cjs';
import {automationSignal,cofreRealRecusado,realHome,seedForaDoCofreMessage} from './cofre-real.mts';
import type {DeskConfig} from '../types/desk-config.d.ts';

const require=createRequire(import.meta.url);
const {linuxXournalPath}:typeof import('./xournal-path.mts')=require('./xournal-path.mts');

type BootConfigOptions={configFile:string,env:NodeJS.ProcessEnv,persist:boolean,home?:string,refusal?:(message:string)=>void,corruptNotice?:(backupFile:string,recovered?:boolean)=>void};

/* Config da partida (#43 fase 2: saiu do main.cjs). Os overrides de ambiente
   valem só para esta execução e eram repetidos duas vezes no main: na leitura
   inicial e na releitura depois do diário da promoção Livre. */

/**
 * Aplica os caminhos que o ambiente fixa (testes e instalação portátil) sobre a config lida.
 * @param config config normalizada (é alterada e devolvida)
 * @param env normalmente `process.env`
 * @returns a mesma config
 * @example applyEnvOverrides(readConfig(file),process.env)
 */
export function applyEnvOverrides(config:DeskConfig,env:NodeJS.ProcessEnv):DeskConfig{
 if(process.platform==='linux'&&!config.xournalPath)config.xournalPath=linuxXournalPath({env});
 if(env.LEARNING_VAULT)config.vaultPath=env.LEARNING_VAULT;
 if(env.LEARNING_DESK_CLAUDE)config.claudePath=env.LEARNING_DESK_CLAUDE;
 return config;
}

/**
 * Lê a config do disco; sem ela, monta a do cofre do ambiente ou semeia os padrões
 * (e grava a semeada quando `persist` e há algo para guardar). Config existente
 * mas ilegível vai antes para `config.json.corrompido-<data>`; o nome da cópia
 * sai pelo `corruptNotice` derivado do disco (sem config + cópia presente),
 * então o aviso volta a cada boot até a config nova ser salva. Sem guardar a
 * cópia, o boot para com erro em vez de sobrescrevê-la (#664). O prefixo legível
 * da cópia semeia cofre, runtime e matérias completas (#684) — o `corruptNotice`
 * leva `recovered:true` só quando esta execução de fato os semeou (sem
 * `LEARNING_VAULT`, fora de automação; string em branco é ausente e o runtime
 * do ambiente vence o salvado). Se o normalize do recuperado estoura a pilha
 * do núcleo, o boot cai na semente com o aviso antigo em vez de não abrir
 * (#743). Sob automação,
 * valida runtime/vault/matérias antes de qualquer descoberta e recusa o cofre
 * real pelo `refusal` (o main passa `refuseBoot`).
 * @param {{configFile: string, env: NodeJS.ProcessEnv, persist: boolean, home?: string, refusal?: (message: string) => void, corruptNotice?: (backupFile: string, recovered?: boolean) => void}} options
 * @returns config com os overrides de ambiente
 * @example let config=loadBootConfig({configFile,env:process.env,persist:!process.env.LEARNING_DESK_RUNTIME});
 */
export function loadBootConfig({configFile,env,persist,home=realHome(),refusal,corruptNotice}:BootConfigOptions):DeskConfig{
 const envRuntime=env.LEARNING_DESK_RUNTIME;
 const automation=automationSignal(env);
 const refuse=(message:string):never=>{
  refusal?.(message);
  throw new Error(message);
 };
 /* O disco guarda a config sem os overrides de ambiente: `LEARNING_VAULT` e
    `LEARNING_DESK_CLAUDE` entram só na cópia `config` usada pela checagem e no
    retorno (#571). `diskConfig` é o que `writeConfig` grava. Antes da leitura,
    o ilegível existente sai para a quarentena: ressemear por cima dele era a
    perda silenciosa da #664. */
 quarantineCorruptConfig(configFile);
 let diskConfig: DeskConfig | null = readConfig(configFile);
 /* #684: sem config válida, o prefixo legível da cópia semeia o boot — só o
    que fechou no truncado, filtrado pelo mesmo normalize do arquivo válido.
    Relê-se a cópia inteira a cada boot sem config salva: mesmo cru, mesma
    config, nenhuma quarentena nova (idempotente). Um normalize só (#743-F5):
    o resultado dele é a config recuperada e a prova do que sobreviveu —
    string em branco é ausente (#743-F4) e o runtime do ambiente vence o
    salvado. Se o núcleo estoura a pilha com matérias demais (#743-F1), cai
    na semente com o aviso antigo em vez de o boot não abrir nunca mais. */
 const recoveredRaw=!diskConfig?recoverCorruptConfigBackup(configFile):null;
 let recoveredConfig: DeskConfig | null = null;
 if(recoveredRaw){
  try{
   const salvaged={...recoveredRaw};
   for(const field of ['vaultPath','runtimePath','piPath','claudePath','xournalPath','opencodePath']){
    const value=salvaged[field];
    if(typeof value==='string'&&!value.trim())delete salvaged[field];
   }
   const merged=normalize({...seedConfig({runtimePath:envRuntime||''}),...salvaged,...(envRuntime?{runtimePath:envRuntime}:{})});
   const salvagedText=(field:string):string=>{
    const value=salvaged[field];
    return typeof value==='string'&&value.trim()?value:'';
   };
   const algoRecuperado=!!(salvagedText('vaultPath')||salvagedText('piPath')||salvagedText('claudePath')||salvagedText('xournalPath')||salvagedText('opencodePath')||(!envRuntime&&salvagedText('runtimePath'))||merged.courses.length||merged.hiddenCourses.length);
   if(algoRecuperado)recoveredConfig=merged;
  }catch{/* recuperado que o núcleo não sustenta: semente com o aviso antigo */}
 }
 const hasRecovered=!!recoveredConfig;
 const recoveredHere=hasRecovered&&!env.LEARNING_VAULT&&!automation;
 /* #664: o aviso deriva do disco, não do evento da quarentena: sem config e
    com cópia em quarentena ele volta a cada boot — fechar a primeira
    abertura no meio não o gasta, a segunda instância que sai pela trava não
    o consome — e para sozinho quando a config nova é salva. */
 if(!diskConfig){
  const corruptBackup=newestCorruptConfigBackup(configFile);
  if(corruptBackup)corruptNotice?.(corruptBackup,recoveredHere);
 }
 const fromDisk=!!diskConfig;
 let config: DeskConfig;
 if(!diskConfig){
  if(env.LEARNING_VAULT){
   diskConfig=normalize({vaultPath:'',runtimePath:envRuntime||'',xournalPath:'',courses:[]});
   config=normalize({...diskConfig,vaultPath:env.LEARNING_VAULT});
  }else if(automation)return refuse(seedForaDoCofreMessage({automation,home}));
  else if(recoveredConfig){
   diskConfig=recoveredConfig;
   config={...diskConfig};
  }else{
   diskConfig=seedConfig({runtimePath:envRuntime||''});
   config={...diskConfig};
  }
 }else config={...diskConfig};
 config=applyEnvOverrides(config,env);
 if(automation){
  const recusa=cofreRealRecusado({automation,vault:config.vaultPath,coursePaths:(config.courses||[]).map((course)=>course.path),home,env});
  if(recusa)return refuse(recusa.message);
 }
 if(!fromDisk&&!env.LEARNING_VAULT&&diskConfig){
  /* #119: o runtime do clone antigo fica gravado na primeira abertura do `.exe`. */
  const keepsCloneRuntime=!!diskConfig.runtimePath&&diskConfig.runtimePath===legacyCloneRuntime();
  if(persist&&(hasRecovered||diskConfig.vaultPath||diskConfig.courses.length||keepsCloneRuntime))writeConfig(configFile,diskConfig);
 }
 if(persist&&!envRuntime&&isMacosRelease()&&!config.runtimePath){
  const previous=previousMacosRuntime({configDir:path.dirname(configFile)});
  if(previous){
   config.runtimePath=previous;
   diskConfig={...diskConfig,runtimePath:previous};
   writeConfigPreservingExtras(configFile,diskConfig);
  }
 }
 return config;
}
