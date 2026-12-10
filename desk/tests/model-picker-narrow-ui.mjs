// node tests/model-picker-narrow-ui.mjs — o popover estreito do seletor de
// modelo (#796): nos 900 px, a linha de detalhe do Livros e a do aviso do
// chat lateral não podem cortar justamente a privacidade ("Não guarda nem
// treina") e o preço ("US$ … por mi"), nem o nome do "Automático (o OpenCode
// escolhe)". O popover largo do chat principal quebra a nota em até duas
// linhas (achado 9 da rodada 3). Mede o
// retângulo do trecho dentro da caixa: cortado, o fim do trecho passa da
// caixa; quebrado em duas linhas, fica dentro dela.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
 withArtifacts,newRuntime,seedCourse,seedNativeSession,writeConfigJson,writeDeskJson,launchDesk,statusOnline,
 resizeWindow,setTheme,freezeMotion,openModelPop,closeModelPop,fakeEngineLauncher,showSidechat,
} from './helpers.mjs';
import {pollUntil} from './waits.mjs';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {createFakeOpencode} from './fake-opencode.mjs';

const FAKE_OPENCODE_BIN=fakeEngineLauncher(path.resolve(import.meta.dirname,'fake-opencode.mjs'));
const CIPHER=path.resolve(import.meta.dirname,'fake-secret-cipher.cjs');
const KEY='sk-janela-teste-limite-lateral-11223344';
const DEEPSEEK='["opencode","deepseek-v4.1-flash-free"]';
const GPT='["opencode","gpt-5.5"]';
const PRIVACIDADE='Não guarda nem treina';
const PRECO='US\\$\\s[\\d.,]+/\\d+ por milhão de tokens';
const AUTOMATICO='Automático \\(o OpenCode escolhe\\)';

/* O trecho (por padrão de regex) aparece inteiro dentro do elemento? Nome e
   nota têm um nó de texto só; o Range diz onde o trecho caiu na tela. */
async function trechoInteiro(page,rowSelector,elementSelector,pattern){
 return page.evaluate(({rowSelector,elementSelector,pattern})=>{
  const row=document.querySelector(rowSelector);
  if(!row)return {ok:false,why:'linha ausente',text:''};
  const el=row.querySelector(elementSelector);
  if(!el)return {ok:false,why:'elemento ausente',text:row.textContent||''};
  const text=el.textContent||'',match=new RegExp(pattern).exec(text);
  if(!match||!el.firstChild)return {ok:false,why:`${pattern} fora de "${text}”`,text};
  const range=document.createRange();
  range.setStart(el.firstChild,match.index);
  range.setEnd(el.firstChild,match.index+match[0].length);
  const box=el.getBoundingClientRect(),seg=range.getBoundingClientRect();
  const dentro=seg.left>=box.left-1&&seg.right<=box.right+1&&seg.top>=box.top-1&&seg.bottom<=box.bottom+1;
  return {ok:dentro&&el.scrollWidth<=el.clientWidth+1,why:dentro?'':'o trecho passa da caixa',text,
   scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,lines:Math.round(seg.height)};
 },{rowSelector,elementSelector,pattern});
}

const linha=(pop,key)=>`${pop} [data-key='${key}']`;
async function exigeTrecho(page,rowSelector,elementSelector,pattern,oQue){
 const got=await trechoInteiro(page,rowSelector,elementSelector,pattern);
 assert.equal(got.ok,true,`${oQue}: ${got.why} (texto "${got.text}", scrollWidth ${got.scrollWidth} > clientWidth ${got.clientWidth})`);
 return got;
}

/* ---- chat principal largo + Livros estreito, na mesma janela ---- */
await withArtifacts('model-picker-narrow-livros',async ctx=>{
 const runtime=ctx.runtime=newRuntime('model-picker-narrow');
 const curso=seedCourse(runtime,'calc');
 const arquivo=path.join(runtime,'Algorithms in practice.pdf');
 fs.writeFileSync(arquivo,gerarLivroPdf({paginas:3}));
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo',path:curso}]});
 const session=seedNativeSession(runtime,[{role:'user',content:[{type:'text',text:'modelo atual'}]}],{courseId:'calc',model:'opencode/deepseek-v4.1-flash-free'});
 writeDeskJson(runtime,{courseId:'calc',session});
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime,FAKE_OPENCODE_MANY_MODELS:'1',FAKE_OPENCODE_SECOND_MODEL:'1',FAKE_OPENCODE_REASONING:'1'}});
 const page=await app.firstWindow();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await resizeWindow(app,page,900,650);
 await statusOnline(page);
 await freezeMotion(page);

 /* Largo do chat: a nota quebra em até duas linhas (achado 9 da rodada 3 de
    UI/UX reverteu o D9: o preço cortava em "por milh…"). O trecho inteiro
    nela depende da fonte da plataforma — no Linux o Sonnet passa por 5px —,
    então o largo se guarda pela quebra em duas linhas, não pelo corte. */
 await openModelPop(page);
 const sonnetNote=page.locator(`${linha('#model-list','["anthropic","sonnet-5"]')} .model-row-note`);
 assert.notEqual(await sonnetNote.evaluate(el=>getComputedStyle(el).whiteSpace),'nowrap','chat principal: a nota quebra (o largo mudou no achado 9)');
 assert.ok(await sonnetNote.evaluate(el=>el.getBoundingClientRect().height)<=36,'chat principal: a nota do Sonnet fica em no máximo duas linhas');
 await closeModelPop(page);

 /* Livros a 900 px: a coluna do tutor tem uns 275 px e o popover mora nela. */
 await escolherLivros(app,[arquivo]);
 await page.locator('#livros-tab').click();
 await page.getByRole('button',{name:'Adicionar livro'}).click();
 await page.getByRole('button',{name:/^(Continuar|Começar)$/}).click();
 const chip=page.locator('.livros-tutor-escolha .model-indicator');
 await pollUntil(()=>chip.isVisible(),visible=>visible,{what:'o chip do tutor do livro',timeout:30000});
 await chip.click();
 await page.locator('#livros-model-pop').waitFor({state:'visible',timeout:5000});
 await exigirTudo(page,'Livros claro a 900 px');
 await setTheme(page,'dark');
 await exigirTudo(page,'Livros escuro a 900 px');
 await setTheme(page,'light');
 assert.deepEqual(errors,[],'nenhum erro de página');
 console.log('MODEL PICKER NARROW LIVROS PASSED: privacidade, preço e Automático inteiros a 900 px no Livros; o largo do chat quebra a nota em até duas linhas (achado 9 da rodada 3).');
});

async function exigirTudo(page,surface){
 await exigeTrecho(page,linha('#livros-model-list',DEEPSEEK),'.model-row-note',PRIVACIDADE,`${surface}: a privacidade do DeepSeek`);
 await exigeTrecho(page,linha('#livros-model-list',GPT),'.model-row-note',PRECO,`${surface}: o preço do GPT 5.5`);
 await exigeTrecho(page,'#livros-model-pop .model-row-default','.model-row-name',AUTOMATICO,`${surface}: o Automático`);
}

/* ---- lateral estreito: o aviso do limite abre o mesmo popover ---- */
await withArtifacts('model-picker-narrow-lateral',async ctx=>{
 const fake=await createFakeOpencode({validKeys:[KEY]});
 const runtime=ctx.runtime=newRuntime('model-picker-narrow-side');
 const folder=seedCourse(runtime,'Calculo');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,courses:[{id:'Calculo',name:'Cálculo',path:folder}]});
 const session=seedNativeSession(runtime,[{role:'user',content:[{type:'text',text:'pergunta'}]}],{courseId:'Calculo',model:'opencode/deepseek-v4.1-flash-free'});
 writeDeskJson(runtime,{courseId:'Calculo',session});
 fs.chmodSync(FAKE_OPENCODE_BIN,0o755);
 const app=ctx.app=await launchDesk({runtime,opencode:false,env:{
  LEARNING_DESK_OPENCODE:FAKE_OPENCODE_BIN,FAKE_OPENCODE_FAIL:'free-limit',
  LEARNING_DESK_OPENCODE_BASE:fake.url,LEARNING_DESK_SECRET_CIPHER:CIPHER}});
 const page=await app.firstWindow();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await resizeWindow(app,page,900,650);
 await statusOnline(page,{timeout:60000});
 await freezeMotion(page);
 /* A chave guardada pelo canal real (a conversa de teste com o console falso):
   sem ela o aviso pede login; com ela, o botão abre o seletor do lateral. */
 await page.evaluate(key=>window.desk.opencodeKeySave(key),KEY);
 await pollUntil(()=>page.evaluate(()=>window.desk.opencodeStatus()),status=>status?.saved===true,{what:'a chave guardada',timeout:30000});
 await showSidechat(page);
 await page.locator('#sidechat-prompt').fill('Explique derivadas, por favor');
 await page.locator('#sidechat-send').click();
 await page.locator('#sidechat-free-limit-note:not([hidden])').waitFor({timeout:30000});
 await page.waitForFunction(async()=>{
  const mod=await import('./src/sidechat/sidechat.mjs');
  const state=mod.sidechatState();
  return !state.busy&&!state.sending;
 },undefined,{timeout:30000});
 const note=page.locator('#sidechat-free-limit-note');
 assert.equal(await note.getAttribute('data-saved'),'1','com a chave, o aviso oferece escolher outro modelo');
 await note.locator('.free-limit-action').click();
 await page.locator('#sidechat-model-pop').waitFor({state:'visible',timeout:5000});
 await exigeTrecho(page,linha('#sidechat-model-list',DEEPSEEK),'.model-row-note',PRIVACIDADE,'lateral a 900 px: a privacidade do DeepSeek');
 await exigeTrecho(page,linha('#sidechat-model-list',GPT),'.model-row-note',PRECO,'lateral a 900 px: o preço do GPT 5.5');
 await exigeTrecho(page,'#sidechat-model-pop .model-row-default','.model-row-name',AUTOMATICO,'lateral a 900 px: o Automático');
 assert.deepEqual(errors,[],'nenhum erro de página');
 console.log('MODEL PICKER NARROW LATERAL PASSED: privacidade, preço e Automático inteiros a 900 px no lateral (#796).');
});
