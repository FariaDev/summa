import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {expect} from '@playwright/test';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,writeDeskJson,statusOnline,setTheme} from './helpers.mjs';

const evidence=process.env.LIVROS_LEITOR_EVIDENCE;
const shot=async(page,nome)=>{if(evidence)await page.screenshot({path:path.join(evidence,nome+'.png')});};
const assentar=page=>page.locator('.livros-folha').evaluate(el=>Promise.allSettled(el.getAnimations({subtree:true}).map(a=>a.finished)));

async function trocarIdioma(page,idioma){
 const ajustes=page.locator('#settings-dialog');
 await page.keyboard.press('ControlOrMeta+,');
 await ajustes.locator('#settings-tab-avisos').click();
 await ajustes.locator(`#ui-language [data-level="${idioma}"]`).click();
 await expect(page.locator('html')).toHaveAttribute('lang',idioma);
 await ajustes.evaluate(d=>d.close()); /* #624: sem Salvar na seção ao vivo; fechar basta */
 await expect(ajustes).toBeHidden();
}

async function fecharSemCancelar(page,pop){
 const parar=await page.evaluateHandle(async()=>{
  const {S}=await import('./src/state.mjs');
  let cancelado=false;
  const ouvir=()=>{cancelado=true;};
  window.addEventListener('desk-stop',ouvir);
  S.busy=true;
  return ()=>{S.busy=false;window.removeEventListener('desk-stop',ouvir);return cancelado;};
 });
 await page.keyboard.press('Escape');
 assert.equal(await parar.evaluate(encerrar=>encerrar()),false,'Esc não cancela o turno com popover de Livros aberto');
 await parar.dispose();
 assert.ok(await page.locator(pop).isHidden(),'Esc fecha o popover de Livros');
}

async function medir(page,modo){
 const medido=await page.evaluate(()=>{
  const folha=document.querySelector('.livros-folha').getBoundingClientRect();
  return [...document.querySelectorAll('.livros-velo:not(.is-revealed)')].map(el=>{
   const r=el.getBoundingClientRect(),s=getComputedStyle(el);
   return {x:r.x-folha.x,y:r.y-folha.y,w:r.width,h:r.height,blur:s.backdropFilter,cor:s.backgroundColor,
    animacoes:el.getAnimations().length};
  });
 });
 assert.ok(medido.length>0,modo+': ainda há blocos cobertos');
 assert.ok(medido.every(r=>r.w>0&&r.h>0&&r.x>=0&&r.y>=0&&r.blur==='blur(5px)'&&r.cor.endsWith('0.45)')&&r.animacoes===0),
  modo+': caixas cobertas, tintura 0,45 e nenhuma transição');
 console.log('livros-leitor: cortina '+modo+' — '+medido.length+' caixas cobertas, blur(5px), alfa 0,45, sem transição');
 return medido;
}

async function medirContrasteInvertido(page){
 await page.keyboard.press('Tab');
 await page.locator('.livros-vista').focus();
 const cores=await page.locator('.livros-vista').evaluate(vista=>{
  const raiz=document.documentElement,original=raiz.dataset.accent;
  const amostra=document.createElement('span');
  amostra.style.color='var(--ring)';
  vista.append(amostra);
  try{
   return ['graphite','violet'].map(acento=>{
    raiz.dataset.accent=acento;
    return {acento,marcador:getComputedStyle(vista.querySelector('.livros-passo-atual')).backgroundColor,
     foco:getComputedStyle(vista).outlineColor,largura:getComputedStyle(vista).outlineWidth,ring:getComputedStyle(amostra).color};
   });
  }finally{
   if(original===undefined)delete raiz.dataset.accent;else raiz.dataset.accent=original;
   amostra.remove();
  }
 });
 for(const {acento,marcador,foco,largura,ring} of cores){
  const canais=marcador.match(/\d+/g).map(c=>Number(c)/255);
  const [r,g,b]=canais.map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);
  const contraste=1+(0.2126*r+0.7152*g+0.0722*b)/0.05;
  assert.ok(contraste>=3,acento+': contraste do marcador sobre preto '+contraste.toFixed(2)+':1');
  assert.equal(foco,ring,acento+': foco usa o token --ring');
  assert.equal(largura,'1px');
 }
}

await withArtifacts('livros-leitor',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros-leitor'),curso=seedCourse(runtime,'calc');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},courses:[{id:'calc',name:'Cálculo I',path:curso}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',accent:'violet',bounds:{width:1120,height:820}});
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime}});
 const page=await app.firstWindow();
 await statusOnline(page);
 const pdf=gerarLivroPdf(),arquivo=path.join(runtime,'Algorithms in practice.pdf');
 fs.writeFileSync(arquivo,pdf);
 await escolherLivros(app,[arquivo]);
 await page.locator('#livros-tab').click();
 await page.getByRole('button',{name:'Adicionar livro'}).click();
 const continuar=page.getByRole('button',{name:/^(Continuar|Começar)$/});
 await continuar.click();
 await page.locator('.livros-folha canvas').waitFor();
 assert.equal(await page.locator('.livros-velo:not(.is-revealed)').count(),0,'a capa nasce revelada: não se pede Revelar para ver o título');
 await shot(page,'01-leitor-aberto');
 const interruptor=await page.getByRole('switch',{name:'Leitura ativa'}).evaluate(async el=>{
  // O trilho anima até o acento quando o leitor marca o interruptor; lê a cor final.
  getComputedStyle(el).backgroundColor;await Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished));
  const s=getComputedStyle(el),amostra=document.createElement('span');
  amostra.style.color='var(--accent-fill)';el.after(amostra);
  const acento=getComputedStyle(amostra).color;amostra.remove();
  return {checked:el.checked,aparencia:s.appearance,largura:s.width,altura:s.height,fundo:s.backgroundColor,acento};
 });
 assert.deepEqual({...interruptor,acento:undefined,fundo:interruptor.fundo===interruptor.acento},
  {checked:true,aparencia:'none',largura:'40px',altura:'20px',acento:undefined,fundo:true},'Leitura ativa usa o interruptor redondo do design (DECISOES.md)');
 await page.emulateMedia({forcedColors:'active'});
 const contraste=await page.getByRole('switch',{name:'Leitura ativa'}).evaluate(async el=>{
  const cores=async()=>{
   getComputedStyle(el).backgroundColor;await Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished));
   return getComputedStyle(el).backgroundColor!==getComputedStyle(el,'::before').backgroundColor;
  };
  const ligado=await cores();el.checked=false;const desligado=await cores();el.checked=true;
  return {ligado,desligado};
 });
 await page.keyboard.press('Tab');await page.getByRole('switch',{name:'Leitura ativa'}).focus();
 const foco=await page.getByRole('switch',{name:'Leitura ativa'}).evaluate(el=>{
  const amostra=document.createElement('span');amostra.style.color='Highlight';el.after(amostra);
  const realce=getComputedStyle(amostra).color;amostra.remove();
  return {visivel:el.matches(':focus-visible'),realce:getComputedStyle(el).outlineColor===realce};
 });
 await page.emulateMedia({forcedColors:'none'});
 assert.deepEqual(foco,{visivel:true,realce:true},'no alto contraste o foco do interruptor usa a cor de sistema Highlight');
 assert.deepEqual(contraste,{ligado:true,desligado:true},'no modo de alto contraste o botão do interruptor continua visível sobre o trilho');
 await page.getByRole('button',{name:'Próxima página'}).click();
 await page.waitForFunction(()=>document.querySelector('.livros-leitor-cab .livros-numero')?.textContent==='p. 2 / 4');
 const canvas=await page.locator('.livros-folha canvas').elementHandle();
 const caixas=page.locator('.livros-velo');
 assert.equal(await page.locator('.livros-velo.is-revealed').count(),0,'a página nasce coberta');
 await page.locator('.livros-vista').focus();
 await shot(page,'revelar-00');
 await page.keyboard.press('ArrowDown');
 assert.equal(await page.locator('.livros-velo.is-revealed[data-passo="1"]').count(),2,'título e parágrafo compartilham o passo');
 if(evidence){
  await assentar(page);
  await shot(page,'revelar-01');
 }
 await page.keyboard.press('Space');
 assert.ok(await page.locator('.livros-velo.is-revealed[data-passo="2"]').count()>0);
 assert.equal(await canvas.evaluate(el=>el===document.querySelector('.livros-folha canvas')),true,'revelar mantém o canvas');
 await page.locator('.livros-passo-atual').waitFor();
 await medir(page,'clara');
 if(evidence){
  await assentar(page);
  await shot(page,'revelar-02');
 }
 await shot(page,'02-cortina-clara');
 assert.match(await page.locator('.livros-contagem').textContent(),/^2 \/ \d+$/);
 assert.equal(await page.locator('.livros-trilha .is-current').count(),1);
 assert.equal(await page.getByRole('button',{name:'Perguntar aqui'}).isEnabled(),true);
 const leitor=page.locator('.livros-leitor'),contagem=leitor.locator('.livros-contagem');
 const progressoAntes=await contagem.textContent();
 for(const [idioma,ativa,revelar,perguntar,anterior] of [
  ['en','Active reading','Reveal','Ask here','Previous page'],
  ['pt-BR','Leitura ativa','Revelar','Perguntar aqui','Página anterior'],
 ]){
  await trocarIdioma(page,idioma);
  await expect(leitor.locator('.livros-interruptor span')).toHaveText(ativa);
  await expect(leitor.getByRole('switch',{name:ativa,exact:true})).toBeChecked();
  await expect(leitor.getByRole('button',{name:revelar,exact:true})).toHaveText(revelar);
  const pedir=leitor.getByRole('button',{name:perguntar,exact:true});
  await expect(pedir).toHaveText(perguntar);
  await expect(pedir).toBeEnabled();
  await expect(leitor.getByRole('button',{name:anterior,exact:true})).toBeEnabled();
  await expect(leitor.locator('.livros-leitor-cab .livros-numero')).toHaveText('p. 2 / 4');
  await expect(contagem).toHaveText(progressoAntes);
  await expect(leitor.locator('.livros-velo.is-revealed').last()).toHaveAttribute('data-passo','2');
  assert.equal(await canvas.evaluate(el=>el===document.querySelector('.livros-folha canvas')),true,'trocar o idioma mantém o canvas');
 }
 console.log('livros-leitor: en → pt-BR — rótulos e nomes acessíveis atualizados sem remontar a página ou perder o progresso');
 assert.equal(await page.getByRole('button',{name:'Mais opções do livro'}).isEnabled(),true,'o inspetor também abre no tema claro');
 await page.getByRole('button',{name:'Sumário'}).click();
 await page.locator('.livros-toc-linha[aria-current]').waitFor();
 assert.match(await page.locator('.livros-toc-linha[aria-current]').getAttribute('title'),/página 2, passo 2/);
 await shot(page,'04-sumario');
 await fecharSemCancelar(page,'.livros-sumario');
 await setTheme(page,'dark');
 await medir(page,'escura');
 await shot(page,'03-cortina-escura');
 await page.getByRole('button',{name:'Mais opções do livro'}).click();
 await fecharSemCancelar(page,'.livros-menu');
 await page.getByRole('button',{name:'Mais opções do livro'}).click();
 await page.getByRole('button',{name:'Inverter página'}).click();
 assert.equal(await canvas.evaluate(el=>getComputedStyle(el).filter),'invert(1) hue-rotate(180deg)');
 await shot(page,'05-pagina-invertida');
 await medir(page,'escura invertida');
 await medirContrasteInvertido(page);
 const grande=caixas.locator('xpath=self::*[@data-passo="4"]');
 await grande.first().click({position:{x:4,y:3}});
 assert.equal(await page.locator('.livros-velo:not(.is-revealed)').evaluateAll(els=>els.some(el=>Number(el.dataset.passo)<=4)),false);
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.locator('.livros-vista').focus();
 await page.keyboard.press('PageDown');
 assert.equal(await page.locator('.livros-velo.is-revealed').last().evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
 const id=createHash('sha256').update(pdf).digest('hex'),arquivoLeitura=path.join(runtime,'livros',id,'leitura.json');
 const lido=()=>JSON.parse(fs.readFileSync(arquivoLeitura,'utf8'));
 const passo=Number(await page.locator('.livros-velo.is-revealed').last().getAttribute('data-passo'));
 assert.ok(passo>=5,'Page Down revela pelo menos mais um passo');
 await page.getByRole('button',{name:'Página anterior'}).click();
 await page.waitForFunction(()=>document.querySelector('.livros-leitor-cab .livros-numero')?.textContent==='p. 1 / 4');
 assert.deepEqual(lido().leuAte,{pagina:2,passo});
 await page.getByRole('button',{name:'Próxima página'}).click();
 await page.waitForFunction(()=>document.querySelector('.livros-leitor-cab .livros-numero')?.textContent==='p. 2 / 4');
 const larguraFolha=()=>page.locator('.livros-folha').evaluate(el=>el.getBoundingClientRect().width);
 const estreita=await larguraFolha(),nitidez=await page.locator('.livros-folha canvas').evaluate(el=>el.width);
 await page.getByRole('button',{name:'Mais opções do livro'}).click();
 const ajustar=page.getByRole('button',{name:'Ajustar à largura'});
 await expect(ajustar).toHaveAttribute('aria-pressed','false');
 await ajustar.click();
 // Larga = a largura toda da vista (até 1400px). Numa janela estreita a página
 // já ocupava tudo (o Windows do CI tem 595px úteis), então não precisa crescer.
 const util=await page.locator('.livros-vista').evaluate(el=>{const cs=getComputedStyle(el);return el.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);});
 await expect.poll(async()=>Math.abs(await larguraFolha()-Math.min(util,1400))).toBeLessThan(2);
 assert.ok(await larguraFolha()>=estreita);
 assert.ok(await page.locator('.livros-folha canvas').evaluate(el=>el.width)>nitidez,'a página larga é redesenhada em escala maior, sem borrar');
 assert.equal(await page.locator('.livros-velo.is-revealed').last().getAttribute('data-passo'),String(passo),'redesenhar não esconde o que já foi lido');
 await expect.poll(()=>lido().largura).toBe(true);
 await expect(page.getByRole('region',{name:'Mais opções do livro'})).toBeHidden();
 await expect(page.getByRole('button',{name:'Mais opções do livro'})).toBeFocused();
 await shot(page,'07-ajustar-largura');
 /* Zoom (rodada 4): + amplia em passo, a página é redesenhada nítida, a pinça
    (Ctrl+roda) amplia contínuo, − e 0 pelo teclado, e o zoom fica salvo. */
 const zoomValor=page.locator('.livros-zoom-valor');
 assert.equal(await zoomValor.textContent(),'100%');
 assert.equal(await page.getByRole('button',{name:'Diminuir o zoom'}).isDisabled(),true,'100% é o mínimo');
 const antesZoom=await larguraFolha(),canvasAntes=await page.locator('.livros-folha canvas').evaluate(el=>el.width);
 await page.getByRole('button',{name:'Aumentar o zoom'}).click();
 assert.equal(await zoomValor.textContent(),'125%');
 assert.ok(Math.abs(await larguraFolha()-antesZoom*1.25)<2,'a página cresce 25%');
 await expect.poll(()=>page.locator('.livros-folha canvas').evaluate(el=>el.width)).toBeGreaterThan(canvasAntes);
 assert.equal(await page.locator('.livros-velo.is-revealed').last().getAttribute('data-passo'),String(passo),'redesenhar no zoom não esconde o que já foi lido');
 await expect.poll(()=>lido().zoom).toBe(1.25);
 await shot(page,'08-zoom-125');
 await page.locator('.livros-vista').focus();
 await page.keyboard.press('-');
 assert.equal(await zoomValor.textContent(),'100%','− volta um passo');
 const caixaVista=await page.locator('.livros-vista').boundingBox();
 await page.mouse.move(caixaVista.x+caixaVista.width/2,caixaVista.y+caixaVista.height/3);
 await page.keyboard.down('Control');
 await page.mouse.wheel(0,-40);
 await page.keyboard.up('Control');
 await expect.poll(async()=>parseInt(await zoomValor.textContent(),10)).toBeGreaterThan(100);
 await page.keyboard.press('0');
 assert.equal(await zoomValor.textContent(),'100%','0 volta a 100%');
 await page.keyboard.press('+');await page.keyboard.press('+');
 assert.equal(await zoomValor.textContent(),'150%');
 await expect.poll(()=>lido().zoom).toBe(1.5);
 console.log('livros-leitor: zoom por botão, teclado e pinça, nítido e salvo');
 console.log('livros-leitor: Ajustar à largura alarga a página, redesenha nítido e persiste');
 await page.getByRole('button',{name:'Voltar à estante'}).click();
 const progresso=page.getByRole('progressbar',{name:'Progresso de leitura'});
 await expect.poll(()=>progresso.evaluate(el=>el.position)).toBeGreaterThan(0);
 await expect(page.locator('.livros-meta')).toContainText('Cap. 1 · Arrays');
 await page.reload();
 await statusOnline(page);
 await setTheme(page,'dark');
 await page.locator('#livros-tab').click();
 await continuar.click();
 await page.waitForFunction(()=>document.querySelector('.livros-leitor-cab .livros-numero')?.textContent==='p. 2 / 4');
 assert.equal(await page.locator('.livros-velo.is-revealed').last().getAttribute('data-passo'),String(passo));
 assert.equal(await page.locator('.livros-folha canvas').evaluate(el=>getComputedStyle(el).filter),'invert(1) hue-rotate(180deg)');
 assert.equal(await page.locator('.livros-leitor').evaluate(el=>el.classList.contains('pagina-larga')),true,'Ajustar à largura volta ao reabrir');
 assert.equal(await page.locator('.livros-zoom-valor').textContent(),'150%','o zoom volta ao reabrir');
 await shot(page,'06-retomada');
 await page.getByRole('switch',{name:'Leitura ativa'}).uncheck();
 assert.ok(await page.locator('.livros-velo').first().isHidden());
 assert.equal(await page.locator('.livros-leitor-barra').isHidden(),true);
 const ativa=page.getByRole('switch',{name:'Leitura ativa'});
 await ativa.check();
 await page.getByRole('button',{name:'Próxima página'}).click();
 await page.waitForFunction(()=>document.querySelector('.livros-leitor-cab .livros-numero')?.textContent==='p. 3 / 4');
 const vista=page.locator('.livros-vista');
 const [visivel,total]=await vista.evaluate(el=>{
  const blocos=[...el.querySelectorAll('.livros-velo')];
  const top=el.getBoundingClientRect().top,ultimo=Math.max(...blocos.map(b=>b.getBoundingClientRect().top));
  el.style.maxHeight=(ultimo-top-1)+'px';
  const limite=el.getBoundingClientRect().bottom;
  return [Math.max(0,...blocos.filter(b=>b.getBoundingClientRect().top<limite).map(b=>Number(b.dataset.passo))),
   Math.max(...blocos.map(b=>Number(b.dataset.passo)))];
 });
 assert.ok(visivel>0&&visivel<total,'o viewport deixa pelo menos um passo abaixo da dobra');
 await ativa.uncheck();
 await expect.poll(()=>lido().leuAte).toEqual({pagina:3,passo:visivel});
 await ativa.check();
 assert.ok(await page.locator(`.livros-velo[data-passo="${total}"]:not(.is-revealed)`).count(),'religar mantém o passo fora da tela coberto');
 await ativa.uncheck();
 await vista.evaluate(el=>{el.scrollTop=el.scrollHeight;});
 await expect.poll(()=>lido().leuAte).toEqual({pagina:3,passo:total});
 await vista.evaluate(el=>{el.style.maxHeight='0';el.style.padding='0';});
 await page.getByRole('button',{name:'Próxima página'}).click();
 await page.waitForFunction(()=>document.querySelector('.livros-leitor-cab .livros-numero')?.textContent==='p. 4 / 4');
 const passoFinal=page.locator('.livros-velo');
 assert.equal(await passoFinal.count(),1);
 assert.deepEqual(lido().leuAte,{pagina:3,passo:total},'o bloco da última página começa fora da vista');
 const posicao=await vista.evaluate(el=>el.scrollTop);
 await vista.evaluate(el=>{el.style.maxHeight='';el.style.padding='';});
 await expect.poll(()=>lido().leuAte).toEqual({pagina:4,passo:1});
 assert.equal(await vista.evaluate(el=>el.scrollTop),posicao,'a área cresceu sem rolar a página');
 await ativa.check();
 assert.equal(await passoFinal.evaluate(el=>el.classList.contains('is-revealed')),true,'religar não cobre o bloco já visto');
});
console.log('livros-leitor: PASS — PDF, corte, comandos, sumário, leitura e retomada');
