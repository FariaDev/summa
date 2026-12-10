import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,writeDeskJson,statusOnline} from './helpers.mjs';

/* Regressão #878 na janela real: a listagem que falha mostra o alerta e a
   reabertura com listagem boa apaga o alerta, sem importar nada. A falha é
   forjada no host trocando a pasta `livros/` do runtime por um arquivo —
   `listarLivros` rejeita no `readdir` e o canal devolve a rejeição; a
   recuperação apaga o arquivo e recria a pasta vazia. */

await withArtifacts('livros-estante-falha',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-estante-falha'),curso=seedCourse(runtime,'calc');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},
  courses:[{id:'calc',name:'Cálculo I',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',bounds:{width:1400,height:900}});
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime}});
 const page=await app.firstWindow();
 await statusOnline(page);
 const pastaLivros=path.join(runtime,'livros');
 fs.writeFileSync(pastaLivros,'bloqueio da listagem');
 const erro=page.locator('.livros-erro');
 await page.locator('#livros-tab').click();
 await erro.waitFor();
 assert.equal((await erro.textContent()).trim(),'Não foi possível abrir a estante.','a listagem que falha mostra o alerta');
 fs.rmSync(pastaLivros);
 fs.mkdirSync(pastaLivros);
 await page.locator('#review-tab').click();
 await page.locator('#livros-tab').click();
 await page.locator('.livros-vazio').waitFor();
 assert.equal(await erro.count(),0,'a reabertura com listagem boa apaga o alerta (#878)');
});
console.log('livros-estante-falha-ui: PASS — falha ao listar mostra o alerta e a listagem boa seguinte o apaga');
