// node tests/tooltip-target-gone-ui.mjs — o balão de dica não pode sobreviver
// ao alvo (#550): o "Parar" some quando o turno termina e o balão "Parar"
// continuava pendurado sobre o composer. A janela real reproduz o caso em
// claro e escuro e também tira o alvo do DOM, o esconde, o desabilita e o
// deixa invisível: em todos, o balão some. As capturas de "depois do turno"
// servem de evidência e saem nos dois temas quando MESA_REVIEW_SHOTS aponta
// uma pasta.
import assert from 'node:assert/strict';
import {
 withArtifacts,newRuntime,seedCourse,seedNativeSession,writeConfigJson,writeDeskJson,launchDesk,statusOnline,
 screenshotDirectory,reviewShot,setTheme,freezeMotion
} from './helpers.mjs';
import {nextFrames} from './waits.mjs';

const out=screenshotDirectory('tooltip-alvo-sumiu');
const tipOpen=page=>page.evaluate(()=>{
 const tip=document.querySelector('.tip');
 return !!tip&&!tip.hidden&&getComputedStyle(tip).opacity!=='0'&&tip.getClientRects().length>0;
});
const waitTip=async(page,text)=>{
 await page.waitForFunction(expected=>{
  const tip=document.querySelector('.tip');
  return !!tip&&!tip.hidden&&getComputedStyle(tip).opacity!=='0'&&tip.textContent.trim()===expected;
 },text,{timeout:5000});
};
/* Espera o observer reagir e diz se o balão continuou na tela. */
const tipAfter=async page=>{
 await nextFrames(page);
 return tipOpen(page);
};
/* Alvo sintético no canto, longe do composer: o teste controla a vida dele. */
const fixture=async(page,id,text)=>{
 await page.evaluate(([name,label])=>{
  const el=document.createElement('button');
  el.id=name;
  el.type='button';
  el.textContent=label;
  el.title=label;
  el.style.cssText='position:fixed;left:120px;top:200px;z-index:300';
  document.body.append(el);
 },[id,text]);
};
const away=page=>page.mouse.move(2,2);

await withArtifacts('tooltip-alvo-sumiu',async ctx=>{
 const runtime=ctx.runtime=newRuntime('tooltip-alvo-sumiu');
 const course=seedCourse(runtime,'calc');
 const session=seedNativeSession(runtime,[{role:'user',content:[{type:'text',text:'sessão do balão'}],timestamp:1700000000000}],{courseId:'calc',started:1700000000000,preview:'sessão do balão'});
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'calc',name:'Cálculo I',path:course}]});
 writeDeskJson(runtime,{courseId:'calc',session,courseStates:{calc:{session,sessions:[{path:session,started:1700000000000}],pdfs:[],study:{title:'',xopp:''}}}});
 /* O turno segura o Parar à vista: dá tempo de o ponteiro pousar e o balão abrir antes de o fake responder. */
 const env={FAKE_OPENCODE_QUEUE_HOLD_MS:'6000',FAKE_OPENCODE_REPLY:'resposta do fake'};
 const app=ctx.app=await launchDesk({runtime,env});
 const page=await app.firstWindow();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await statusOnline(page);
 await freezeMotion(page);

 const busy=()=>page.waitForFunction(()=>!document.querySelector('#stop').hidden,undefined,{timeout:15000});
 const idle=()=>page.waitForFunction(()=>document.querySelector('#stop').hidden,undefined,{timeout:60000});
 const send=async text=>{
  await away(page);
  await page.locator('#prompt').fill(text);
  await page.locator('#send').click();
  await busy();
 };
 const hanging=[];
 const check=(ok,label)=>{if(!ok)hanging.push(label);};

 /* 1. O mesmo fim de turno com o balão armado sem o ponteiro físico (o
    Chromium não emite o `pointerout` de compensação quando o botão some, como
    no relato da #539). É o retrato de "antes/depois" da PR, claro e escuro. */
 for(const theme of ['light','dark']){
  await setTheme(page,theme);
  await send(`pergunta sem ponteiro no tema ${theme}`);
  await away(page);
  await page.evaluate(()=>document.querySelector('#stop').dispatchEvent(new PointerEvent('pointerover',{bubbles:true})));
  await waitTip(page,'Parar');
  await idle();
  await reviewShot(page,out,`depois-do-turno-${theme}.png`);
  check(!(await tipAfter(page)),`o balão do Parar some quando o turno ${theme} termina sem evento de ponteiro`);
 }
 await away(page);

 /* 2. O caso da issue: o ponteiro está no Parar quando o turno termina. */
 for(const theme of ['light','dark']){
  await setTheme(page,theme);
  await send(`pergunta no tema ${theme}`);
  await page.locator('#stop').hover();
  await waitTip(page,'Parar');
  await idle();
  check(!(await tipAfter(page)),`o balão do Parar some quando o turno ${theme} termina`);
 }
 await away(page);

 /* 3. Teclado: o foco arma o balão e o turno termina sem evento de ponteiro. */
 await send('pergunta com o Parar focado');
 await away(page);
 await page.evaluate(()=>document.querySelector('#stop').focus());
 await waitTip(page,'Parar');
 await idle();
 check(!(await tipAfter(page)),'o balão do Parar some quando o turno termina com o alvo focado');
 await away(page);

 /* 4. Alvo removido do DOM (ponteiro real e, depois, só o evento de entrada). */
 await fixture(page,'tip-removido','Alvo removido');
 await page.locator('#tip-removido').hover();
 await waitTip(page,'Alvo removido');
 await page.evaluate(()=>document.querySelector('#tip-removido').remove());
 check(!(await tipAfter(page)),'o balão some quando o alvo sai do DOM');
 await away(page);

 await fixture(page,'tip-removido-sem-ponteiro','Alvo removido sem ponteiro');
 /* `pointerover` sem mexer o cursor: o Chromium não gera o `pointerout` de
    compensação quando o alvo some, como no relato da #539. */
 await page.evaluate(()=>document.querySelector('#tip-removido-sem-ponteiro').dispatchEvent(new PointerEvent('pointerover',{bubbles:true})));
 await waitTip(page,'Alvo removido sem ponteiro');
 await page.evaluate(()=>document.querySelector('#tip-removido-sem-ponteiro').remove());
 check(!(await tipAfter(page)),'o balão some quando o alvo sai do DOM sem evento de ponteiro');
 await away(page);

 /* 5. Alvo escondido pelo atributo `hidden`. */
 await fixture(page,'tip-escondido','Alvo escondido');
 await page.locator('#tip-escondido').hover();
 await waitTip(page,'Alvo escondido');
 await page.evaluate(()=>document.querySelector('#tip-escondido').setAttribute('hidden',''));
 check(!(await tipAfter(page)),'o balão some quando o alvo fica hidden');
 await away(page);

 /* 6. Alvo desabilitado. */
 await fixture(page,'tip-desabilitado','Alvo desabilitado');
 await page.locator('#tip-desabilitado').hover();
 await waitTip(page,'Alvo desabilitado');
 await page.evaluate(()=>{document.querySelector('#tip-desabilitado').disabled=true;});
 check(!(await tipAfter(page)),'o balão some quando o alvo fica disabled');
 await away(page);

 /* 7. Alvo que deixa de ser visível sem sair do layout (opacidade zero). */
 await fixture(page,'tip-invisivel','Alvo invisível');
 await page.locator('#tip-invisivel').hover();
 await waitTip(page,'Alvo invisível');
 await page.evaluate(()=>{document.querySelector('#tip-invisivel').style.opacity='0';});
 check(!(await tipAfter(page)),'o balão some quando o alvo deixa de ser visível');
 await away(page);

 assert.deepEqual(hanging,[],`balão pendurado depois de o alvo sumir: ${hanging.join('; ')}`);
 assert.deepEqual(errors,[],'nenhum erro de página durante o fluxo');
});
