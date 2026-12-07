import path from 'node:path';
import {createRequire} from 'node:module';
import {readConfig,writeConfig,seedConfig,normalize,legacyCloneRuntime} from '../config.cjs';
import {writeConfigPreservingExtras} from '../config-write.cjs';
import {isMacosRelease,previousMacosRuntime} from '../macos-release.cjs';
import type {DeskConfig} from '../types/desk-config.d.ts';

const require=createRequire(import.meta.url);
const {linuxXournalPath}:typeof import('./xournal-path.mts')=require('./xournal-path.mts');

type BootConfigOptions={configFile:string,env:NodeJS.ProcessEnv,persist:boolean};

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
 * (e grava a semeada quando `persist` e há algo para guardar).
 * @returns config com os overrides de ambiente
 * @example let config=loadBootConfig({configFile,env:process.env,persist:!process.env.LEARNING_DESK_RUNTIME});
 */
export function loadBootConfig({configFile,env,persist}:BootConfigOptions):DeskConfig{
 const envRuntime=env.LEARNING_DESK_RUNTIME;
 let config=readConfig(configFile);
 if(!config){
  if(env.LEARNING_VAULT)config=normalize({vaultPath:env.LEARNING_VAULT,runtimePath:envRuntime||'',xournalPath:'',courses:[]});
  else{
   config=seedConfig({runtimePath:envRuntime||''});
   /* #119: o runtime do clone antigo fica gravado na primeira abertura do `.exe`. */
   const keepsCloneRuntime=!!config.runtimePath&&config.runtimePath===legacyCloneRuntime();
   if(persist&&(config.vaultPath||config.courses.length||keepsCloneRuntime))writeConfig(configFile,config);
  }
 }
 if(persist&&!envRuntime&&isMacosRelease()&&!config.runtimePath){
  const previous=previousMacosRuntime({configDir:path.dirname(configFile)});
  if(previous){config.runtimePath=previous;writeConfigPreservingExtras(configFile,config);}
 }
 return applyEnvOverrides(config,env);
}
