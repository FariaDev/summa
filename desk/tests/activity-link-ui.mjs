/* Link de atividade na janela real: a atividade (gerada pelo modelo, aqui
   pelo Pi sintético) tem um link https; o clique vai ao main sem diálogo da
   Mesa (#635 — quem confirma é o diálogo nativo do main, que o renderer não
   falsifica; em modo de teste o main pula o nativo). Cancelar/Abrir do nativo
   são cobertos pelo teste node de fronteira. O navegador do sistema vira um
   registro no processo principal (`shell.openExternal`), então nada sai da
   máquina do teste. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {launchDesk,withArtifacts,enterFree,freezeMotion} from './helpers.mjs';
import {tempDir} from './temp-dir.mjs';
import {specFor} from './fixtures/activity-specs.mjs';
import {pollUntil} from './waits.mjs';

await withArtifacts('activity-link-ui',async ctx=>{
 ctx.runtime=tempDir('mesa-activity-link');
 fs.writeFileSync(path.join(ctx.runtime,'config.json'),JSON.stringify({runtimePath:ctx.runtime,vaultPath:ctx.runtime,courses:[]}));
 const call={name:'criar_atividade',id:'integrated-call-1',input:specFor('com link')};
 ctx.app=await launchDesk({runtime:ctx.runtime,env:{FAKE_OPENCODE_MCP_CALL:JSON.stringify(call)}});
 const page=await ctx.app.firstWindow(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await ctx.app.evaluate(({shell})=>{globalThis.__openedLinks=[];shell.openExternal=async url=>{globalThis.__openedLinks.push(url);};});
 const opened=()=>ctx.app.evaluate(()=>globalThis.__openedLinks);
 await enterFree(page);
 await page.evaluate(async()=>{await (await import('./src/state.mjs')).connect();});
 await freezeMotion(page);

 await page.locator('#prompt').fill('Crie uma atividade com link.');
 await page.locator('#send').click();
 await page.locator('.activity-slot .activity-card[data-state="ready"]').waitFor({timeout:12000});
 const frame=page.frames().find(f=>f.url().startsWith('mesa-activity://act-'));
 assert.ok(frame,'o quadro da atividade está na página');
 const dialog=page.locator('#link-dialog');
 /* O clique de verdade (isTrusted) entra pelo teclado: foco no link dentro do
    quadro e Enter. O mouse do Playwright não chega ao iframe do quadro neste
    ambiente (os eventos caem no próprio iframe), e o Enter é o mesmo clique
    que a pessoa faz com Tab + Enter. */
 const activateLink=async()=>{
  await page.evaluate(()=>document.querySelector('iframe.activity-iframe').focus());
  await frame.evaluate(()=>document.querySelector('#ver').focus());
  await page.keyboard.press('Enter');
 };

 /* O clique vai ao main sem diálogo da Mesa (#635); em modo de teste o main
    abre direto e o stub registra o destino que o nativo confirmaria. */
 await activateLink();
 await pollUntil(opened,list=>list.length>0,{what:'o link da atividade entregue ao main'});
 assert.deepEqual(await opened(),['https://exemplo.com/ver/resposta?caso=1'],'o destino chega ao navegador');
 assert.equal(await dialog.evaluate(el=>el.open),false,'o diálogo da Mesa não abre neste caminho');
 assert.deepEqual(errors,[],'sem erro na página');
});
