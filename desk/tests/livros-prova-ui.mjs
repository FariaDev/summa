import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,writeDeskJson,statusOnline,setTheme} from './helpers.mjs';

/* Evidência da #581: o gabarito não é capítulo (Prova do capítulo desabilitada
   com motivo) e a falha permanente não oferece "Tentar de novo". O motor falso
   devolve um quiz sem alternativas para provocar a falha de formato. */
const evidence=process.env.LIVROS_PROVA_EVIDENCE;
const shot=async(page,nome)=>{if(evidence)await page.screenshot({path:path.join(evidence,nome+'.png'),animations:'disabled'});};

function contagem(page){
 const texto=page.locator('.livros-contagem');
 return {
  visto:()=>texto.textContent().then(valor=>Number(String(valor).split('/')[0])),
  total:()=>texto.textContent().then(valor=>Number(String(valor).split('/')[1])),
 };
}

async function revelarSecao(page){
 const {visto,total}=contagem(page),max=await total();
 for(let passo=await visto();passo<max;passo=await visto()){
  await page.getByRole('button',{name:'Revelar',exact:true}).click();
  await page.waitForFunction(anterior=>{
   const texto=document.querySelector('.livros-contagem')?.textContent||'';
   return Number(texto.split('/')[0])>anterior;
  },passo);
 }
}

async function abrirMenu(page){
 await page.getByRole('button',{name:'Mais opções do livro'}).click();
 const menu=page.getByRole('region',{name:'Mais opções do livro'});
 await menu.waitFor({state:'visible'});
 return menu;
}

await withArtifacts('livros-prova',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-prova'),curso=seedCourse(runtime,'calc');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},
  courses:[{id:'calc',name:'Cálculo I',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',bounds:{width:1120,height:820}});
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime,FAKE_OPENCODE_QUIZ:'invalido'}});
 const page=await app.firstWindow();
 await statusOnline(page);
 const pdf=gerarLivroPdf(),arquivo=path.join(runtime,'Algorithms in practice.pdf');
 fs.writeFileSync(arquivo,pdf);
 await escolherLivros(app,[arquivo]);
 await page.locator('#livros-tab').click();
 await page.getByRole('button',{name:'Adicionar livro'}).click();
 await page.getByRole('button',{name:/^(Continuar|Começar)$/}).click();
 await page.locator('.livros-folha canvas').waitFor();

 /* Capítulo 1 lido até o fim: a prova abre e falha em formato, que não muda
    ao repetir. Antes da #581 o painel oferecia "Tentar de novo". */
 await page.getByRole('button',{name:'Próxima página'}).click();
 await page.waitForFunction(()=>document.querySelector('.livros-leitor-cab .livros-numero')?.textContent==='p. 2 / 4');
 await revelarSecao(page);
 const menuCapitulo=await abrirMenu(page);
 await menuCapitulo.getByRole('button',{name:'Prova do capítulo'}).click();
 const painel=page.locator('.livros-prova');
 await painel.waitFor({state:'visible'});
 await painel.getByText('O modelo devolveu uma pergunta incompleta.').waitFor();
 await shot(page,'01-painel-formato-claro');
 await setTheme(page,'dark');
 await shot(page,'02-painel-formato-escuro');
 const tentarDeNovo=await painel.getByRole('button',{name:'Tentar de novo'}).count();
 await painel.getByRole('button',{name:'Fechar'}).click();
 await setTheme(page,'light');

 /* Gabarito lido até o fim: o item continua no menu, mas desabilitado e com o
    motivo no tooltip; antes da #581 ele ficava habilitado e abria a prova. */
 await page.getByRole('button',{name:'Próxima página'}).click();
 await page.waitForFunction(()=>document.querySelector('.livros-leitor-cab .livros-numero')?.textContent==='p. 3 / 4');
 await revelarSecao(page);
 const menuGabarito=await abrirMenu(page);
 const prova=menuGabarito.getByRole('button',{name:'Prova do capítulo'});
 await shot(page,'03-menu-gabarito-claro');
 await setTheme(page,'dark');
 await shot(page,'04-menu-gabarito-escuro');
 const desabilitada=await prova.isDisabled(),motivo=await prova.getAttribute('title');

 assert.equal(desabilitada,true,'a prova não abre no gabarito');
 assert.equal(motivo,'Esta seção não é um capítulo.','o item desabilitado diz por quê');
 assert.equal(tentarDeNovo,0,'falha de formato não oferece "Tentar de novo"');
});
console.log('livros-prova: PASS — gabarito sem prova e falha permanente sem retry');
