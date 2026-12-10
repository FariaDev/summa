import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {gerarPdfEscaneado} from './fixtures/acervo-dificil.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {VERSAO_INDICE} from '../src/livros/indice-versao.mjs';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeConfigJson,writeDeskJson,statusOnline,resizeWindow,freezeMotion} from './helpers.mjs';

const evidence=process.env.LIVROS_EVIDENCE;
const shot=async(page,nome)=>{if(evidence)await page.screenshot({path:path.join(evidence,nome+'.png')});};

function fixture(runtime,nome,options) {
 const arquivo=path.join(runtime,nome+'.pdf'),pdf=gerarLivroPdf(options);
 fs.writeFileSync(arquivo,pdf);
 return {arquivo,pdf,id:createHash('sha256').update(pdf).digest('hex')};
}

function lerResultado(runtime,{arquivo,pdf,id}) {
 const dir=path.join(runtime,'livros',id);
 assert.deepEqual(fs.readFileSync(arquivo),pdf,'PDF original intocado');
 assert.deepEqual(fs.readFileSync(path.join(dir,'livro.pdf')),pdf,'cópia byte a byte');
 assert.deepEqual([...fs.readFileSync(path.join(dir,'capa.png')).subarray(0,8)],[137,80,78,71,13,10,26,10]);
 return JSON.parse(fs.readFileSync(path.join(dir,'indice.json'),'utf8'));
}

async function barraCompacta(app,page) {
 await resizeWindow(app,page,900,650);
 await page.locator('#course-menu .nav-trigger').click();
 await page.locator('#course-pop').waitFor({state:'visible'});
 const medido=await page.evaluate(()=>{
  const rect=s=>document.querySelector(s).getBoundingClientRect().toJSON();
  return {menu:rect('#course-menu .nav-trigger'),caderno:rect('#review-tab'),ggb:rect('.ggb-tab'),
   livros:rect('#livros-tab'),pop:rect('#course-pop'),tabs:rect('#course-tabs'),
   acoes:rect('.header-actions'),largura:innerWidth};
 });
 const {menu,caderno,ggb,livros,pop,tabs,acoes,largura}=medido;
 assert.equal(largura,900);
 assert.ok(menu.right<=caderno.left&&caderno.right<=ggb.left&&ggb.right<=livros.left,JSON.stringify(medido));
 assert.ok(livros.width>0&&livros.right<=tabs.right+1&&livros.right<=acoes.left,JSON.stringify(medido));
 assert.ok(pop.width>0&&pop.left>=0&&pop.right<=largura,JSON.stringify(medido));
 await shot(page,'05-barra-900x650');
 await page.keyboard.press('Escape');
 console.log('livros-ui: 900×650 — Caderno, GeoGebra, Livros e #course-pop cabem');
}

await withArtifacts('livros',async ctx=>{
 const runtime=ctx.runtime=newRuntime('livros'),curso=seedCourse(runtime,'calc'),extra=seedCourse(runtime,'algo');
 const pastaLivros=path.join(runtime,'Courses','livros');
 fs.mkdirSync(pastaLivros,{recursive:true});
 fs.writeFileSync(path.join(pastaLivros,'_state.md'),'# livros\n');
 writeConfigJson(runtime,{vaultPath:runtime,runtimePath:runtime,language:{ui:'pt-BR',tutor:'pt-BR'},
  courses:[{id:'calc',name:'Cálculo I',path:curso},{id:'algo',name:'Algoritmos e Estruturas de Dados',path:extra}]});
 writeDeskJson(runtime,{courseId:'calc',theme:'light',bounds:{width:1200,height:820}});
 const app=ctx.app=await launchDesk({runtime,env:{LEARNING_VAULT:runtime}});
 const page=await app.firstWindow();
 await statusOnline(page);
 if(evidence)await freezeMotion(page);
 if(evidence)await resizeWindow(app,page,1200,820);
 await shot(page,'01-barra-depois');
 await page.locator('#livros-tab').click();
 const adicionar=page.getByRole('button',{name:'Adicionar livro'}),cartao=page.locator('.livros-card');
 await adicionar.waitFor();
 /* Estante vazia (rodada 3, achado 4): título serifado e frase do Caderno
    abrem a página, com o cartão e o campo do arXiv como ações abaixo. */
 const vazioTitulo=page.locator('.livros-vazio .review-empty-title');
 await vazioTitulo.waitFor();
 assert.equal((await vazioTitulo.textContent()).trim(),'Nenhum livro ainda','estante vazia: título do vazio');
 assert.equal((await page.locator('.livros-vazio .review-empty').textContent()).trim(),'Adicione um PDF do computador ou baixe um paper do arXiv para começar a ler.','estante vazia: frase de convite');
 assert.match(await vazioTitulo.evaluate(el=>getComputedStyle(el).fontFamily),/STIX/,'estante vazia: título na serifada do Caderno');
 const caixaVazio=await vazioTitulo.boundingBox(),caixaCartao=await adicionar.boundingBox();
 assert.ok(caixaVazio&&caixaCartao&&caixaCartao.y>caixaVazio.y,'estante vazia: o cartão fica abaixo do título');
 const caixaBloco=await page.locator('.livros-vazio').boundingBox();
 assert.ok(caixaBloco&&caixaCartao&&Math.abs(caixaBloco.x-caixaCartao.x)<=2,'estante vazia: título e cartão partilham a borda esquerda');
 assert.equal(await page.locator('#livros-arxiv-link').isVisible(),true,'estante vazia: o campo do arXiv segue como ação');
 await shot(page,'02-estante-vazia');
 await barraCompacta(app,page);
 if(evidence)await resizeWindow(app,page,1200,820);
 const livro=fixture(runtime,'Algorithms in practice',{paginas:250});
 const semMarcadores=fixture(runtime,'Sem marcadores',{marcadores:false});
 await escolherLivros(app,[livro.arquivo,livro.arquivo,semMarcadores.arquivo,semMarcadores.arquivo,semMarcadores.arquivo]);
 const iniciado=performance.now();
 await adicionar.click();
 const progresso=page.getByText(/Página \d+ de 250/),erro=page.locator('.livros-erro');
 await progresso.or(erro).waitFor();
 assert.deepEqual(await erro.allTextContents(),[]);
 const montagem=page.locator('.livros-montagem');
 const [caixaMontagem,caixaTitulo,caixaAdicionar]=await Promise.all([
  montagem.boundingBox(),montagem.locator('h2').boundingBox(),adicionar.boundingBox(),
 ]);
 assert.ok(caixaTitulo.y-caixaMontagem.y<=20,'card de montagem começa pelo título');
 assert.ok(caixaMontagem.width>caixaAdicionar.width*2,'card de montagem ocupa duas colunas');
 await shot(page,'03-montagem');
 await page.getByRole('heading',{name:'Algorithms in practice'}).and(page.locator('.livros-card:not(.livros-montagem) h2')).waitFor({timeout:45000});
 assert.equal(await page.locator('.livros-vazio').count(),0,'com livro na estante, o bloco vazio some');
 console.log('livros-ui: importação de 250 páginas em '+((performance.now()-iniciado)/1000).toFixed(2)+' s');
 await shot(page,'04-importacao-concluida');
 const indice=lerResultado(runtime,livro);
 assert.ok(await page.locator('.livros-capa').evaluate(async img=>{await img.decode();return img.naturalWidth>0;}));
 assert.equal(indice.versao,VERSAO_INDICE);
 assert.equal(indice.paginas,250);
 assert.deepEqual(indice.secoes.map(s=>[s.nivel,s.titulo]),[[1,'Chapter 1'],[2,'Arrays'],[1,'Answers to exercises'],[1,'Credits']]);
 assert.equal(indice.capitulos,1,'gabarito e créditos não são capítulos (#581)');
 assert.deepEqual(indice.paginasRespostas,[249,250],'gabarito e créditos são fim de livro');
 const resposta=indice.respostas[indice.blocos.find(b=>b.exercicio==='1.1').exercicioId];
 assert.equal(resposta.pagina,249);
 assert.match(resposta.texto,/Use a table/);
 const primeira=indice.blocos.filter(b=>b.pagina===2);
 assert.deepEqual(new Set(primeira.map(b=>b.tipo)),new Set(['titulo','texto','codigo','nota','figura','exercicio']));
 assert.ok(primeira.some(b=>b.texto==='This paragraph describes an algorithm. Its second line stays together.'));
 assert.equal(primeira.find(b=>b.tipo==='codigo').texto,'for i in range(4):\n  print(i)');
 assert.ok(primeira.every(b=>b.caixa.every(Number.isFinite)));
 assert.ok(!primeira.some(b=>b.texto.includes('SYNTHETIC RUNNING HEAD')||b.texto==='2'));
 assert.equal(primeira.filter(b=>b.tipo==='figura').length,1,'texto não vira figura');
 assert.equal(primeira.find(b=>b.tipo==='nota').passo,primeira.find(b=>b.tipo==='figura').passo);
 assert.deepEqual(primeira.filter(b=>b.tipo==='exercicio').map(b=>b.exercicio),['1.1','1.2']);
 assert.deepEqual(indice.blocos.filter(b=>b.pagina===250),[{pagina:250,passo:1,tipo:'figura',caixa:[0,0,540,792],texto:'',exercicio:null}]);
 assert.match(await cartao.innerText(),/0 no Caderno/);
 await adicionar.click();
 await page.waitForFunction(()=>!document.querySelector('.livros-adicionar').disabled);
 assert.equal(await cartao.count(),1,'hash reutiliza o livro');

 await adicionar.click();
 const confirmar=page.getByRole('button',{name:'Confirmar seções'});
 await confirmar.waitFor();
 assert.ok(!fs.existsSync(path.join(runtime,'livros',semMarcadores.id)));
 await page.getByRole('button',{name:'Cancelar',exact:true}).click();
 await adicionar.click();
 await confirmar.click();
 await page.getByRole('heading',{name:'Sem marcadores'}).and(page.locator('.livros-card:not(.livros-montagem) h2')).waitFor();
 const indiceInferido=lerResultado(runtime,semMarcadores);
 assert.equal(indiceInferido.origemSumario,'titulos');
 assert.equal(indiceInferido.paginasRespostas[0],3,'título inferido delimita o apêndice');
 const respostaInferida=indiceInferido.respostas[indiceInferido.blocos.find(b=>b.exercicio==='1.1').exercicioId];
 assert.equal(respostaInferida.pagina,3);
 assert.match(respostaInferida.texto,/Use a table/);
 await page.reload();
 await statusOnline(page);
 await page.locator('#livros-tab').click();
 await page.getByRole('heading',{name:'Sem marcadores'}).waitFor();
 assert.equal(await cartao.count(),2,'estante recarrega os livros do runtime');

 const segundo=cartao.filter({has:page.getByRole('heading',{name:'Sem marcadores'})});
 const continuar=segundo.getByRole('button',{name:/^(Continuar|Começar)$/});
 const botaoAnterior=await continuar.elementHandle();
 await continuar.press('Enter');
 await page.locator('.livros-folha canvas').waitFor();
 const focoAoVoltar=await page.evaluateHandle(()=>{
  const foco={titulo:null};
  document.querySelector('#livros-grid').addEventListener('focusin',event=>{
   foco.titulo=event.target.closest('.livros-card')?.querySelector('h2')?.textContent??null;
  },{once:true});
  return foco;
 });
 await page.getByRole('button',{name:'Voltar à estante'}).press('Enter');
 await page.waitForFunction(botao=>!botao.isConnected,botaoAnterior);
 assert.equal(await focoAoVoltar.evaluate(foco=>foco.titulo),'Sem marcadores','ao voltar, o foco retorna ao segundo livro');
 assert.ok(await continuar.evaluate(botao=>botao===document.activeElement),'a atualização da estante mantém o foco no segundo livro');
 console.log('livros-ui: foco volta ao segundo livro e permanece após atualizar a estante');

 const restaurado=path.join(runtime,'livros',semMarcadores.id);
 const indiceRestaurado=fs.readFileSync(path.join(restaurado,'indice.json'),'utf8');
 for(const binario of ['livro.pdf','capa.png'])fs.rmSync(path.join(restaurado,binario));
 await page.reload();
 await statusOnline(page);
 await page.locator('#livros-tab').click();
 await page.getByRole('heading',{name:'Algorithms in practice'}).waitFor();
 assert.equal(await cartao.count(),1,'backup sem binários não exibe o livro incompleto');
 await adicionar.click();
 await page.getByRole('heading',{name:'Sem marcadores'}).and(page.locator('.livros-card:not(.livros-montagem) h2')).waitFor();
 lerResultado(runtime,semMarcadores);
 assert.equal(fs.readFileSync(path.join(restaurado,'indice.json'),'utf8'),indiceRestaurado,'reimportar restaura os binários sem trocar o índice confirmado');

 /* #629: livro escaneado (só imagem) — o cartão não para no jargão
    "Páginas sem texto": diz o próximo passo (ler a imagem ou recortar com
    Perguntar aqui). */
 const escaneadoPdf=gerarPdfEscaneado({paginas:3});
 fs.writeFileSync(path.join(runtime,'Escaneado.pdf'),escaneadoPdf);
 await escolherLivros(app,[path.join(runtime,'Escaneado.pdf')]);
 await adicionar.click();
 const confirmarEscaneado=page.getByRole('button',{name:'Confirmar seções'});
 await confirmarEscaneado.waitFor({timeout:45000}).catch(()=>null);
 if(await confirmarEscaneado.isVisible().catch(()=>false))await confirmarEscaneado.click();
 await page.waitForFunction(()=>document.querySelectorAll('.livros-card:not(.livros-montagem)').length===3,{timeout:45000});
 const cartaoEscaneado=page.locator('.livros-card:not(.livros-montagem)').filter({has:page.getByRole('heading',{name:'Escaneado'})});
 assert.equal(await cartaoEscaneado.locator('.livros-semtexto-dica').count(),1,'o cartão do escaneado traz a dica do próximo passo');
 const textoEscaneado=await cartaoEscaneado.innerText();
 assert.match(textoEscaneado,/Páginas sem texto/,'o cartão nomeia as páginas sem texto');
 assert.match(textoEscaneado,/leia a imagem ou recorte com Perguntar aqui/,'a dica diz o que fazer nas páginas sem texto');
 await shot(page,'06-escaneado-dica');
 await resizeWindow(app,page,900,650);
 await shot(page,'07-escaneado-dica-900');
 /* Sem voltar a 1200px: a 900px o menu da matéria é o compacto, visível, e o
    bloco final (trocar de matéria) não depende da largura. */
 await page.locator('#course-menu .nav-trigger').click();
 await page.locator('#course-pop [data-id="livros"]').click();
 await statusOnline(page);
 assert.equal(await page.locator('#livros-shelf').isVisible(),false,'matéria descoberta fecha a estante');
 await page.waitForFunction(()=>document.querySelector('#course-tabs [data-id="livros"][aria-selected="true"]'));
 assert.equal(await page.locator('#livros-tab').getAttribute('aria-selected'),'false');
});
console.log('livros-ui: PASS — estante, importação, hash, rasterização e confirmação sem marcadores');
