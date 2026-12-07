// node tests/composer-latex-ui.mjs — LaTeX desenhado no Composer enquanto se digita (#56), na janela.
// Cobre: digitar `$x^2$` e seguir escrevendo desenha a fórmula; o cursor que chega pela seta ou o
// clique na fórmula devolvem o código; fórmula aberta ou inválida fica texto, sem aviso; várias
// fórmulas na linha, na citação e com \(…\)/\[…\]; o leitor de tela lê o código; ⇧⏎ quebra a linha,
// ⌘/Ctrl+Z desfaz, o ⏎ do IME não envia; o envio chega ao tutor com o texto como foi digitado.
// Nos dois temas; capturas só com MESA_REVIEW_SHOTS.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
 withArtifacts,newRuntime,seedCourse,writeConfigJson,writeDeskJson,launchDesk,statusOnline,tinyPdf,
 reviewShot,screenshotDirectory,setTheme,freezeMotion,resizeWindow
} from './helpers.mjs';
import {nextFrames,pollUntil} from './waits.mjs';

const out=screenshotDirectory('composer-latex');
const escapedDollar=String.raw`Literal dollar in Markdown: \$x$ next.`;
const value=page=>page.locator('#composer-field').evaluate(el=>el.value);
const formulas=page=>page.locator('#composer-field .composer-math').evaluateAll(nodes=>nodes.map(node=>({
 label:node.getAttribute('aria-label'),katex:!!node.querySelector('.katex'),hidden:node.firstElementChild?.getAttribute('aria-hidden'),
 display:node.classList.contains('composer-math-display'),
})));
const labels=async page=>(await formulas(page)).map(formula=>formula.label);
const waitLabels=(page,want,what)=>pollUntil(()=>labels(page),got=>JSON.stringify(got)===JSON.stringify(want),{what});
const shot=async(page,name)=>reviewShot(page.locator('#composer'),out,name);

await withArtifacts('composer-latex',async ctx=>{
 const runtime=ctx.runtime=newRuntime('composer-latex');
 const course=seedCourse(runtime,'calc');
 const pdf=path.join(course,'Limites.pdf');fs.writeFileSync(pdf,tinyPdf('Limites'));
 writeConfigJson(runtime,{runtimePath:runtime,vaultPath:runtime,courses:[{id:'calc',name:'Cálculo I',path:course}]});
 writeDeskJson(runtime,{courseId:'calc',courseStates:{calc:{pdfs:[{path:pdf,page:1}],study:{title:'',xopp:''}}}});
 const promptLog=path.join(runtime,'prompts.jsonl');
 ctx.app=await launchDesk({runtime,env:{FAKE_OPENCODE_QUEUE_LOG:promptLog,FAKE_OPENCODE_REPLY:escapedDollar}});
 const page=await ctx.app.firstWindow(),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await resizeWindow(ctx.app,page,1440,900);
 await statusOnline(page);
 await freezeMotion(page);
 await page.evaluate(async()=>{await (await import('./src/state.mjs')).connect();});
 await page.waitForFunction(()=>!document.querySelector('#send').disabled,undefined,{timeout:30000});
 const field=page.locator('#prompt');

 await field.click();
 await page.keyboard.type('Seja $x^2$');
 assert.deepEqual(await labels(page),[],'com o cursor encostado, a fórmula recém-fechada ainda é código');
 await page.keyboard.type(' e');
 await waitLabels(page,['$x^2$'],'a fórmula desenhar ao seguir escrevendo');
 const [drawn]=await formulas(page);
 assert.equal(drawn.katex,true,'o desenho é do KaTeX');
 assert.equal(drawn.hidden,'true','o desenho fica escondido do leitor de tela, que lê o código');
 assert.equal(await value(page),'Seja $x^2$ e','o texto guarda o LaTeX como foi digitado');
 for(const theme of ['light','dark']){await setTheme(page,theme);await shot(page,`desenhada-${theme}.png`);}
 await setTheme(page,'light');

 await page.keyboard.press('ArrowLeft');await page.keyboard.press('ArrowLeft');
 await waitLabels(page,[],'o cursor que chega pela seta mostrar o código');
 await shot(page,'cursor-na-formula.png');
 await page.keyboard.press('End');
 await waitLabels(page,['$x^2$'],'a fórmula voltar ao desenho quando o cursor sai');
 await page.locator('#composer-field .composer-math').click();
 await waitLabels(page,[],'o clique na fórmula mostrar o código');
 await page.keyboard.press('End');

 await page.keyboard.type(' e $y');
 assert.deepEqual(await labels(page),['$x^2$'],'fórmula aberta continua texto');
 await page.keyboard.type(' com $\\frac{1}{$ e mais');
 assert.deepEqual(await labels(page),['$x^2$'],'fórmula que o KaTeX recusa fica texto');
 assert.equal(await page.locator('#composer .katex-error, .toast').count(),0,'sem aviso de erro');

 await field.fill('> cite $a$ e $b$ e \\(c\\)\n$$\\int_0^1 f$$ e \\[d\\]\nfim');
 await waitLabels(page,['$a$','$b$','\\(c\\)','$$\\int_0^1 f$$','\\[d\\]'],'citação, várias na linha e \\(…\\)/\\[…\\] desenharem');
 assert.deepEqual((await formulas(page)).map(formula=>formula.display),[false,false,false,true,true],'$$ e \\[ desenham em bloco');
 await shot(page,'varias-formulas.png');

 await field.fill(`${escapedDollar}\nReal math: $y$ next.`);
 await waitLabels(page,['$y$'],'só o cifrão sem escape desenha a fórmula');
 assert.ok((await value(page)).startsWith(escapedDollar),'o Composer preserva a barra de escape');

 const escapedBacktick='O símbolo \\` é uma crase. Escreva $x^2$ e use `echo $HOME` no terminal.';
 await field.fill(escapedBacktick);
 await nextFrames(page);
 await shot(page,'formula-depois-de-crase-escapada.png');
 assert.deepEqual(await labels(page),['$x^2$'],'crase escapada não transforma a fórmula seguinte em código');
 assert.equal((await value(page)).trimEnd(),escapedBacktick,'o Composer preserva a crase escapada e o código');

 const aligned='$$\\begin{aligned}\na&=b+c\\\\\nd&=e+f\n\\end{aligned}$$';
 const wide=`$$${'x+y+'.repeat(80)}z$$`;
 await field.fill(`Aligned equation:\n${aligned}\n${wide}\nContinue typing.`);
 await waitLabels(page,[aligned,wide],'as fórmulas curtas e largas desenharem');
 await page.evaluate(()=>document.fonts.ready.then(()=>{}));
 const displays=page.locator('#composer-field .composer-math-display');
 const shortMath=await displays.first().evaluate(node=>({width:node.clientWidth,scrollWidth:node.scrollWidth}));
 assert.ok(shortMath.scrollWidth<=shortMath.width,`aligned curto cabe sem rolagem (${shortMath.scrollWidth} > ${shortMath.width})`);
 const wideMathScrolls=await displays.last().evaluate(node=>[node,node.closest('.cm-scroller')].some(box=>{
  box.scrollLeft=box.scrollWidth;
  return box.scrollWidth>box.clientWidth&&box.scrollLeft>0;
 }));
 assert.ok(wideMathScrolls,'fórmula larga ainda rola na horizontal');

 await field.fill('');
 await page.keyboard.type('linha um');
 await page.keyboard.press('Shift+Enter');
 await page.keyboard.type('$z$ ');
 assert.equal(await value(page),'linha um\n$z$ ','⇧⏎ quebra a linha sem enviar');
 await page.keyboard.press('ControlOrMeta+z');
 assert.notEqual(await value(page),'linha um\n$z$ ','⌘/Ctrl+Z desfaz o que foi digitado');
 await field.fill('');

 const cdp=await page.context().newCDPSession(page);
 await page.keyboard.type('IME $k$ ');
 await cdp.send('Input.imeSetComposition',{text:'あ',selectionStart:1,selectionEnd:1});
 await page.keyboard.press('Enter');
 await cdp.send('Input.insertText',{text:'あ'});
 assert.match(await value(page),/^IME \$k\$ あ/,'o ⏎ do IME só fecha a composição: o texto fica no campo, sem enviar');
 // espera fixa: um envio por engano gravaria o log no tique seguinte
 await page.waitForTimeout(500);
 assert.equal(fs.existsSync(promptLog)&&fs.readFileSync(promptLog,'utf8').trim()!=='',false,'nada chegou ao tutor');

 const typed='Calcule $\\lim_{x\\to 0} \\frac{\\sin x}{x}$ e $$\\int_0^1 x^2\\,dx$$ — ok?';
 await field.fill(typed);
 await waitLabels(page,['$\\lim_{x\\to 0} \\frac{\\sin x}{x}$','$$\\int_0^1 x^2\\,dx$$'],'as fórmulas do envio desenharem');
 await shot(page,'antes-de-enviar.png');
 await page.keyboard.press('Enter');
 const received=await pollUntil(()=>{try{return fs.readFileSync(promptLog,'utf8').trim().split('\n').filter(Boolean).map(line=>JSON.parse(line).message);}catch{return [];}},list=>list.length>0,{what:'a mensagem chegar ao tutor'});
 assert.ok(received[0].startsWith(typed),`o tutor recebe o LaTeX byte a byte (${JSON.stringify(received[0])})`);
 assert.equal(await value(page),'','o envio esvazia o campo');
 const reply=page.locator('#messages .message.assistant .body').last();
 await reply.getByText('Literal dollar in Markdown: $x$ next.',{exact:true}).waitFor();
 assert.equal(await reply.locator('.katex').count(),0,'o chat mostra os cifrões como texto');
 assert.deepEqual(errors,[],'sem erro de página');
});
console.log('composer-latex-ui: PASS — o LaTeX desenha enquanto se digita, o código volta no cursor e no clique, fórmula aberta ou inválida fica texto e o envio leva o texto como foi digitado.');
