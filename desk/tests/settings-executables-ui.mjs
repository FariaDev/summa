/* Caminho do Xournal++ nas Configurações (#83), na janela real
   e com o `save-config` de verdade: o renderer não troca esses caminhos por
   mensagem própria (um `saveConfig` com xournalPath arbitrário é ignorado); só o
   diálogo do main (`pickExecutable`) e o Limpar do campo mudam o valor, e o
   Salvar grava. O diálogo nativo é trocado por um stub no processo principal.
   O `userData` aponta para o runtime do teste, como em `settings-sections-ui.mjs`,
   para o `config.json` ser gravado de verdade. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {_electron as electron} from '@playwright/test';
import {DESK,comPrazo,deskEnv,newRuntime,seedCourse,teeElectronStdio,writeConfigJson,withArtifacts,writeUserDataEntry} from './helpers.mjs';

/* Troca o `showOpenDialog` do processo principal pela resposta dada. */
const stubDialog=(app,answer)=>app.evaluate(({dialog},value)=>{dialog.showOpenDialog=async()=>value;},answer);

await withArtifacts('configuracoes-executaveis',async ctx=>{
 const runtime=ctx.runtime=newRuntime('settings-executables');
 const course=seedCourse(runtime,'A');
 const bin=path.join(runtime,'bin');fs.mkdirSync(bin,{recursive:true});
 const fakeExecutable=name=>{const file=path.join(bin,name);fs.writeFileSync(file,'#!/bin/sh\nexit 0\n');fs.chmodSync(file,0o755);return file;};
 const xournalChosen=fakeExecutable('xournalpp-escolhido');
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,claudePath:'/opt/claude-salvo',xournalPath:'/opt/xournal-salvo',courses:[{id:'A',name:'Cálculo',path:course}]});
 const configFile=path.join(runtime,'config.json');
 const readConfig=()=>JSON.parse(fs.readFileSync(configFile,'utf8'));
 const entry=writeUserDataEntry(runtime);
 const env=deskEnv(runtime);delete env.LEARNING_DESK_RUNTIME;
 /* Subida e primeira janela com prazo (#821): este arquivo sobe o Electron
    fora do `launchDesk` (entry próprio), e o `electron.launch`/`firstWindow`
    crus esperavam sem teto — a trava de 300 s muda produzia zero saída. */
 const subindo=electron.launch({args:[entry],cwd:DESK,env});
 ctx.app=await comPrazo(subindo,{timeoutMs:60000,mensagem:`a subida do Electron não terminou em 60 s (runtime ${runtime}); esperado: o driver do Playwright entregar o app`})
  .catch(error=>{subindo.then(novo=>novo.close().catch(()=>{})).catch(()=>{});throw error;});
 teeElectronStdio(ctx.app,process.env.SUMMA_HARNESS_DIAG||'');
 const page=await ctx.app.firstWindow({timeout:30000});
 await page.waitForFunction(()=>window.desk&&typeof window.desk.pickExecutable==='function');
 await page.waitForSelector('#status-dot.online',{state:'attached',timeout:30000});
 const current=async()=>(await page.evaluate(()=>window.desk.getConfig())).config;
 const save=config=>page.evaluate(next=>window.desk.saveConfig(next),config);

 /* A regressão: o renderer manda um caminho que ninguém escolheu. */
 await save({...await current(),xournalPath:'/tmp/evil-xournal'});
 assert.equal(readConfig().xournalPath,'/opt/xournal-salvo','save-config com xournalPath arbitrário não altera o caminho');

 /* O canal de diálogo: cancelar não muda; escolher muda, pelo Salvar. */
 await stubDialog(ctx.app,{canceled:true,filePaths:[]});
 assert.equal(await page.evaluate(()=>window.desk.pickExecutable('xournal')),null,'cancelar o diálogo devolve null');
 await stubDialog(ctx.app,{canceled:false,filePaths:[xournalChosen]});
 assert.equal(await page.evaluate(()=>window.desk.pickExecutable('xournal')),xournalChosen,'o diálogo do main devolve o caminho escolhido');
 await save({...await current(),xournalPath:xournalChosen});
 assert.equal(readConfig().xournalPath,xournalChosen,'o caminho escolhido no diálogo é gravado');

 /* Pelas Configurações: Escolher… no Xournal++, Salvar. */
 await page.keyboard.press('ControlOrMeta+,');
 await page.waitForSelector('#settings-dialog[open]');
 await page.locator('#settings-tab-pastas').click();
 assert.notEqual(await page.locator('#cfg-xournal').getAttribute('readonly'),null,'o campo não aceita digitação');
 await stubDialog(ctx.app,{canceled:false,filePaths:[xournalChosen]});
 await page.locator('#cfg-xournal-browse').click();
 /* Sem foco o campo mostra o meio cortado (rodada 3): o escolhido inteiro
    é o que o campo guarda e o que vai no title. */
 const xournalShown=await page.locator('#cfg-xournal').evaluate(el=>({full:el.dataset.fullPath||el.value,title:el.title}));
 assert.equal(xournalShown.full,xournalChosen,'o campo guarda o caminho escolhido inteiro');
 assert.equal(xournalShown.title,xournalChosen,'o completo fica no title');
 await page.locator('#settings-save').click();
 await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
 assert.equal(readConfig().xournalPath,xournalChosen,'Salvar grava o Xournal++ escolhido');

 /* Limpar: volta ao automático (vazio), e o Salvar aceita o vazio. */
 await page.keyboard.press('ControlOrMeta+,');
 await page.waitForSelector('#settings-dialog[open]');
 await page.locator('#settings-tab-pastas').click();
 await page.locator('#cfg-xournal-clear').click();
 assert.equal(await page.locator('#cfg-xournal').inputValue(),'','Limpar esvazia o campo');
 await page.locator('#settings-save').click();
 await page.waitForFunction(()=>!document.querySelector('#settings-dialog').open);
 assert.equal(readConfig().xournalPath,'','Limpar volta ao automático');
});
