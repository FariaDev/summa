// node tests/composer-pins-ui.mjs — ações fixas do composer (#99), na janela.
// O clique direito no Anexar (e Shift+F10/tecla Menu) abre a escolha; até duas
// ações saem do menu e ficam na fileira; a terceira é recusada com aviso curto;
// a escolha sobrevive ao reload pelo estado de interface (desk.json).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
 withArtifacts,newRuntime,seedCourse,writeConfigJson,writeDeskJson,launchDesk,captureFixtureEnv,toastWait,resizeWindow,setTheme
} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

const shots='/tmp/mesa-99-amostras';
fs.mkdirSync(shots,{recursive:true});

const pinIds=page=>page.evaluate(()=>[...document.querySelectorAll('#attach-pin-pop [data-pin-action]')].map(el=>({id:el.dataset.pinAction,checked:el.getAttribute('aria-checked')})));
const rowIds=page=>page.evaluate(()=>[...document.querySelectorAll('#composer-box .composer-actions [data-pinned="true"]')].map(el=>el.id));
const menuIds=page=>page.evaluate(()=>[...document.querySelectorAll('#attach-pop button[role="menuitem"]')].filter(el=>!el.hidden).map(el=>el.id));

await withArtifacts('composer-pins',async ctx=>{
 const runtime=ctx.runtime=newRuntime('composer-pins');
 const course=seedCourse(runtime,'calc');
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'calc',name:'Cálculo I',path:course}]});
 /* Lista vazia gravada: quem desafixou tudo. Sem o campo, o Conferir vem fixo
    (Mesa afinada; composer-box-ui cobre o padrão). */
 writeDeskJson(runtime,{courseId:'calc',composerPins:[],courseStates:{calc:{pdfs:[],study:{title:'',xopp:''}}}});
 ctx.app=await launchDesk({runtime,env:captureFixtureEnv(runtime)});
 const page=await ctx.app.firstWindow();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await resizeWindow(ctx.app,page,1440,900,{content:true});
 await page.waitForSelector('#attach');

 /* ---------- 1. sem fixos gravados: tudo no menu do clipe ---------- */
 assert.deepEqual(await rowIds(page),[],'nenhuma ação fixa no composer');
 assert.deepEqual(await menuIds(page),['attach-file','phone-photo','check'],'as três ações ficam no menu Anexar');

 /* ---------- 2. clique direito abre a escolha de fixar ---------- */
 await page.locator('#attach').click({button:'right'});
 await page.waitForSelector('#attach-pin-pop:not([hidden])');
 assert.equal(await page.locator('#attach').getAttribute('aria-expanded'),'true','o Anexar diz que o menu está aberto');
 assert.deepEqual(await pinIds(page),[
  {id:'attach-file',checked:'false'},{id:'phone-photo',checked:'false'},{id:'check',checked:'false'}
 ],'a escolha lista as três ações, nenhuma fixa');
 await page.screenshot({path:path.join(shots,'escolha-fixar.png')});

 /* ---------- 3. fixa duas ações; a terceira é recusada com aviso ---------- */
 await page.locator('#pin-check').click();
 await page.waitForFunction(()=>document.querySelector('#check')?.closest('.composer-actions'));
 assert.deepEqual(await rowIds(page),['check'],'o Conferir fixado vai para a fileira');

 /* #629: fixo e desabilitado (captura indisponível), o Conferir segue
    legível na fileira — opacity 1, cor --faint distinta da do habilitado
    (--muted) nos dois temas, motivo no title. */
 const conferirLook=()=>page.evaluate(()=>{const el=document.querySelector('#check');const cs=getComputedStyle(el);return {disabled:el.disabled,opacity:cs.opacity,color:cs.color,title:el.title};});
 const captura=valor=>page.evaluate(async valor=>{const state=await import('./src/state.mjs');state.applyCaptureAvailability({captureAvailable:valor});},valor);
 /* A cor do botão transiciona na troca de tema e de estado: só compara
    depois de duas leituras iguais (cor assentada). */
 const corEstavel=async rotulo=>{
  let anterior=await conferirLook();
  for(let tentativa=0;tentativa<30;tentativa++){
   await page.waitForTimeout(180);// espera fixa: intervalo entre leituras da cor em transição de tema
   const atual=await conferirLook();
   if(atual.color===anterior.color)return atual;
   anterior=atual;
  }
  throw new Error(`cor do Conferir não assentou (${rotulo}): ${JSON.stringify(anterior)}`);
 };
 /* O voo de connect do boot escreve `S.captureOk` com o `captureAvailable`
   do host real (no Windows ele é true) ao resolver; se ele vence depois do
   `captura(false)` abaixo, o Conferir volta habilitado e a espera do
   `disabled===true` estoura os 30 s (run 48254782667, tentativa 2; mesmo voo
   da #708). Assentar o voo antes torna o payload falso a última escrita. */
await pollUntil(()=>page.evaluate(async()=>{const {S}=await import('./src/state.mjs');return {connected:S.connected,connecting:!!S.connecting};}),v=>v.connected&&!v.connecting,{timeout:30000,what:'o connect do boot assentar (connected sem voo em curso)'});
for(const theme of ['light','dark']){
  await setTheme(page,theme);
  await captura(true);
  await page.waitForFunction(()=>document.querySelector('#check')?.disabled===false);
  const habilitado=await corEstavel(`${theme} habilitado`);
  await captura(false);
  await page.waitForFunction(()=>document.querySelector('#check')?.disabled===true);
  const desabilitado=await corEstavel(`${theme} desabilitado`);
  assert.equal(desabilitado.opacity,'1',`${theme}: o Conferir fixo desabilitado não é fantasma (#629): ${JSON.stringify(desabilitado)}`);
  assert.notEqual(desabilitado.color,habilitado.color,`${theme}: desabilitado distingue do habilitado (${habilitado.color} → ${desabilitado.color})`);
  assert.ok(desabilitado.title.length>0,'o motivo do desligado está no title do Conferir fixo');
 }
 await setTheme(page,'light');
 await captura(true);
 await page.waitForFunction(()=>document.querySelector('#check')?.disabled===false);
 assert.deepEqual(await menuIds(page),['attach-file','phone-photo'],'ele sai do menu do clipe');
 assert.equal(await page.locator('#pin-check').getAttribute('aria-checked'),'true');

 await page.locator('#pin-attach-file').click();
 await page.waitForFunction(()=>document.querySelectorAll('#composer-box .composer-actions [data-pinned="true"]').length===2);
 assert.deepEqual(await rowIds(page),['attach-file','check'],'dois fixos na fileira, na ordem canônica');
 assert.deepEqual(await menuIds(page),['phone-photo'],'só a Foto do celular fica no menu');
 await page.screenshot({path:path.join(shots,'dois-fixos-na-fileira.png')});

 await page.locator('#pin-phone-photo').click();
 await toastWait(page,'No máximo 2 ações fixas');
 assert.equal(await page.locator('#pin-phone-photo').getAttribute('aria-checked'),'false','o terceiro não fica fixo');
 assert.deepEqual(await rowIds(page),['attach-file','check'],'a recusa não muda a fileira');
 assert.deepEqual(await menuIds(page),['phone-photo'],'nem o menu');
 await resizeWindow(ctx.app,page,900,650,{content:true});
 assert.ok(await page.evaluate(()=>{const row=document.querySelector('#composer-box .composer-actions');return row.scrollWidth<=row.clientWidth+1;}),'os dois fixos cabem na fileira em coluna estreita');
 await resizeWindow(ctx.app,page,1440,900,{content:true});

 /* ---------- 4. a preferência é estado de interface e sobrevive ao reload ---------- */
 const deskFile=path.join(runtime,'desk.json');
 const saved=await pollUntil(()=>{
  try{return JSON.parse(fs.readFileSync(deskFile,'utf8')).composerPins;}catch{return null;}
 },pins=>Array.isArray(pins)&&pins.join(',')==='check,attach-file',{what:'os fixos chegarem ao desk.json'});
 assert.deepEqual(saved,['check','attach-file'],'a ordem escolhida é a gravada');

 await page.reload({waitUntil:'load'});
 await page.waitForSelector('#composer-box');
 await page.waitForFunction(()=>document.querySelectorAll('#composer-box .composer-actions [data-pinned="true"]').length===2);
 assert.deepEqual(await rowIds(page),['attach-file','check'],'o reload devolve os dois fixos');
 assert.deepEqual(await menuIds(page),['phone-photo'],'e mantém o resto no menu');

 /* ---------- 5. teclado: Shift+F10 e a tecla Menu abrem; Esc fecha e volta o foco ---------- */
 await page.locator('#attach').focus();
 await page.keyboard.press('Shift+F10');
 await page.waitForSelector('#attach-pin-pop:not([hidden])');
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>document.querySelector('#attach-pin-pop').hidden===true);
 assert.equal(await page.evaluate(()=>document.activeElement?.id),'attach','o foco volta ao Anexar');
 await page.keyboard.press('ContextMenu');
 await page.waitForSelector('#attach-pin-pop:not([hidden])');

 /* ---------- 6. desafixar devolve ao menu e o estado persiste ---------- */
 await page.locator('#pin-check').click();
 await page.waitForFunction(()=>document.querySelector('#check')?.closest('#attach-pop'));
 assert.deepEqual(await rowIds(page),['attach-file'],'desafixado, o Conferir sai da fileira');
 assert.deepEqual(await menuIds(page),['phone-photo','check'],'e volta ao menu na ordem canônica');
 await page.locator('#pin-attach-file').click();
 await page.waitForFunction(()=>document.querySelectorAll('#composer-box .composer-actions [data-pinned="true"]').length===0);
 assert.deepEqual(await rowIds(page),[],'sem fixos');
 assert.deepEqual(await menuIds(page),['attach-file','phone-photo','check'],'o menu volta inteiro e na ordem');
 await page.locator('#pin-attach-file').click();
 await page.waitForFunction(()=>document.querySelectorAll('#composer-box .composer-actions [data-pinned="true"]').length===1);
 await page.locator('#pin-attach-file').click();
 await page.waitForFunction(()=>document.querySelectorAll('#composer-box .composer-actions [data-pinned="true"]').length===0);
 await pollUntil(()=>{
  try{return JSON.parse(fs.readFileSync(deskFile,'utf8')).composerPins;}catch{return null;}
 },pins=>Array.isArray(pins)&&pins.length===0,{what:'a remoção dos fixos chegar ao desk.json'});
 /* ---------- 7. ação desligada não ocupa vaga; fixada, continua desafixável ---------- */
 await page.keyboard.press('Escape');
 await page.evaluate(()=>{document.querySelector('#phone-photo').hidden=true;});
 await page.locator('#attach').click({button:'right'});
 await page.waitForSelector('#attach-pin-pop:not([hidden])');
 assert.equal(await page.locator('#pin-phone-photo').isHidden(),true,'a Foto do celular desligada sai da escolha de fixos');
 await page.keyboard.press('Escape');
 await page.evaluate(()=>{document.querySelector('#phone-photo').hidden=false;});
 await page.locator('#attach').click({button:'right'});
 await page.locator('#pin-phone-photo').click();
 await page.keyboard.press('Escape');
 await page.evaluate(()=>{document.querySelector('#phone-photo').hidden=true;});
 await page.locator('#attach').click({button:'right'});
 await page.waitForSelector('#attach-pin-pop:not([hidden])');
 assert.equal(await page.locator('#pin-phone-photo').isVisible(),true,'fixada antes de desligar, ainda dá para desafixar');
 assert.deepEqual(errors,[],'sem erro de página');
 console.log('composer-pins-ui: PASS — clique direito e teclado abrem a escolha; até dois fixos na fileira; terceiro recusado com aviso; escolha e remoção sobrevivem ao reload pelo desk.json.');
});
