import fs from 'node:fs';
import path from 'node:path';
import {execFile,execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {promisify} from 'node:util';

const require=createRequire(import.meta.url);
const execFileAsync=promisify(execFile);

/* Rótulo de versão do Sobre: versão do app (ou do package.json) e, num clone,
   o `git describe`. Calculado uma vez. Saiu do main.cjs na #43 fase 2.
   O `prime` faz a mesma conta sem `execFileSync`: o `init` do renderer espera
   essa promessa e o processo principal não fica parado no git (#desempenho). */

/**
 * @param {{app:{getVersion:()=>string}, deskDir:string}} options app do Electron e pasta desk/
 * @returns {{label:()=>string, prime:()=>Promise<string>}} rótulo memorizado, como "0.5.0 ca681f7-dirty"
 * @example const {label,prime}=createDeskVersionLabel({app,deskDir}); await prime(); label();
 */
export function createDeskVersionLabel({app,deskDir}:{app:{getVersion:()=>string},deskDir:string}){
 let deskVersionMemo:string|null=null,priming:Promise<string>|null=null;
 function packageVersion(){
  /* A versão da Summa é a do package.json do desk/: em lançamento sem
     pacote ao lado do ponto de entrada, `app.getVersion()` devolve a
     versão do ELECTRON (45.x), que não é a da Summa. */
  try{
   const parsed=JSON.parse(fs.readFileSync(path.join(deskDir,'package.json'),'utf8')) as {version?:unknown};
   const version=typeof parsed.version==='string'?parsed.version:'';
   return /^\d+\.\d+\.\d+/.test(version)?version:'';
  }catch{return '';}
 }
 function baseVersion(){
  let version=packageVersion();
  if(!version){
   try{version=app.getVersion()||'';}catch{/* sem versão do app: cai no require abaixo */}
   /* Sem package.json legível, a versão do próprio Electron continua não
      servindo: é a do runtime, não a da Summa. */
   if(version&&version===process.versions.electron)version='';
  }
  if(!version){try{version=(require('../package.json') as typeof import('../package.json')).version||'';}catch{/* sem versão: o rótulo fica vazio */}}
  return version;
 }
 function repoHasGit(version:string){try{return !!version&&fs.existsSync(path.join(deskDir,'..','.git'));}catch{return false;}}
 function label(){
  if(deskVersionMemo!=null)return deskVersionMemo;
  const version=baseVersion();
  let suffix='';
  try{
   if(repoHasGit(version))suffix=execFileSync('git',['describe','--always','--dirty'],{cwd:path.join(deskDir,'..'),timeout:5000}).toString().trim();
  }catch{/* sem git ou timeout: o rótulo fica sem sufixo */}
  deskVersionMemo=suffix?`${version} ${suffix}`:version;
  return deskVersionMemo;
 }
 function prime(){
  if(deskVersionMemo!=null)return Promise.resolve(deskVersionMemo);
  if(priming)return priming;
  const version=baseVersion();
  priming=Promise.resolve()
   .then(async()=>{
    let suffix='';
    try{
     if(repoHasGit(version))suffix=String((await execFileAsync('git',['describe','--always','--dirty'],{cwd:path.join(deskDir,'..'),timeout:5000})).stdout||'').trim();
    }catch{/* sem git ou timeout: o rótulo fica sem sufixo */}
    /* O `label` síncrono pode ter vencido a corrida: o primeiro resultado vale. */
    if(deskVersionMemo==null)deskVersionMemo=suffix?`${version} ${suffix}`:version;
    return deskVersionMemo;
   })
   .finally(()=>{priming=null;});
  return priming;
 }
 return {label,prime};
}

/**
 * A versão que decide a janela de novidades. Em teste, só a da chave
 * `LEARNING_DESK_RELEASE_VERSION`: sem ela, os testes de janela não dependem do
 * número do `package.json` nem ganham um modal a cada release.
 * @param {string} label rótulo do Sobre
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string}
 * @example releaseNotesVersion('1.1.0 ca681f7-dirty', {}) // '1.1.0'
 */
export function releaseNotesVersion(label:string,env:NodeJS.ProcessEnv=process.env){
 if(env.DESK_TEST==='1')return String(env.LEARNING_DESK_RELEASE_VERSION||'');
 return String(label||'').split(' ')[0];
}
