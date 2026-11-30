// Portão de memória da Mesa com PDFs (#253): sem um teto medido, o que a #252
// ganhar no leitor de PDF se perde de novo. Abre a Mesa com dois PDFs gerados
// (nunca material de curso), mede parada, rola ~40 telas no primeiro leitor e
// mede de novo. Falha quando o total depois de rolar passa do teto da
// plataforma e imprime a quebra por tipo de processo.
//
// Rodar em desk/ (Linux sem tela: `xvfb-run -a`):
//   node tests/hunt-memory.mjs
// Só medir, sem exigir o teto (para recalibrar depois de mudar o leitor):
//   SUMMA_MEMORY_BASELINE=1 node tests/hunt-memory.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {_electron as electron} from '@playwright/test';
import {withArtifacts,launchDesk,newRuntime,seedCourse,writeDeskJson,writeConfigJson,statusOnline,resizeWindow,UNTHROTTLED_SWITCHES} from './helpers.mjs';
import {testEnv} from './electron-env.mjs';
import {closeApp} from './proc-tree.mjs';
import {tempDir} from './temp-dir.mjs';
import {pdfRenderIdle} from './waits.mjs';
import {multiPagePdf} from './synthetic-pdf.mjs';
import {memoryProbe,electronMemory,formatMemory} from './memory-meter.mjs';

/* Teto em MB do total depois de rolar: o valor medido com uns 15% de folga.
   Linux: 570–588 MB antes da #252 (Debian 13, Xvfb, DPR 1 e o `--disable-gpu`
   dos testes, 2026-11-30); com o worker único e o canvas na escala da tela,
   450–451 MB em duas rodadas; 451 × 1,15 ≈ 520.
   macOS: 550–568 MB em três rodadas depois da #252 (MacBook Air M2, Retina
   DPR 2, `footprint`, 2026-11-30); 568 × 1,15 ≈ 655. Quase tudo é GPU, que no
   Mac solta parte das texturas ao rolar: parado mede mais (611–670 MB). */
const CEILING_MB={linux:520,darwin:655};
const BASELINE=process.env.SUMMA_MEMORY_BASELINE==='1';
const SCREENS=40;
const WIDTH=1440,HEIGHT=900;

const probe=memoryProbe();
if(!probe.ok){
 console.log(`PULADO: ${probe.reason}`);
 process.exit(77);
}

/** Piso: um Electron vazio, janela do mesmo tamanho, com `--user-data-dir`
 *  temporário (sem ele, grava na pasta `Electron` do usuário). */
async function measureEmptyElectron(){
 const dir=tempDir('mesa-hunt-memory-floor');
 const main=path.join(dir,'main.cjs');
 fs.writeFileSync(main,`const {app,BrowserWindow}=require('electron');
app.whenReady().then(()=>{const win=new BrowserWindow({width:${WIDTH},height:${HEIGHT},show:false});win.loadURL('about:blank');});
app.on('window-all-closed',()=>app.quit());\n`);
 const app=await electron.launch({args:[...UNTHROTTLED_SWITCHES,`--user-data-dir=${path.join(dir,'data')}`,main],env:testEnv()});
 try{
  await (await app.firstWindow()).waitForLoadState('load');
  return await electronMemory(app,probe.read);
 }finally{await closeApp(app);}
}

/** Rola o primeiro leitor tela a tela, esperando as páginas a cada passo: com a
 *  janela oculta o pdf.js fica mais lento, e tempo fixo mediria antes do render. */
async function scrollFirstReader(page,screens){
 for(let i=0;i<screens;i++){
  const moved=await page.evaluate(()=>{
   const box=document.querySelector('.pdf-panel .pdf-viewport');
   const before=box.scrollTop;
   box.scrollTop=before+box.clientHeight;
   return box.scrollTop>before;
  });
  assert.ok(moved,`o primeiro leitor rola a tela ${i+1} de ${screens}: o PDF precisa de mais páginas`);
  await pdfRenderIdle(page,{timeout:60000});
 }
}

let failed=false;
await withArtifacts('hunt-memory',async ctx=>{
 const floor=await measureEmptyElectron();
 console.log(`piso, Electron vazio ${WIDTH}×${HEIGHT}: ${formatMemory(floor)}`);

 const runtime=ctx.runtime=newRuntime('hunt-memory'),course=seedCourse(runtime,'Memoria');
 const longo=path.join(course,'Longo.pdf'),curto=path.join(course,'Curto.pdf');
 fs.writeFileSync(longo,multiPagePdf(120,(n,total)=>`Pagina ${n} de ${total} - leitura longa`));
 fs.writeFileSync(curto,multiPagePdf(20,(n,total)=>`Resumo ${n} de ${total}`));
 writeConfigJson(runtime,{vaultPath:runtime,courses:[{id:'Memoria',name:'Memória',path:course}]});
 writeDeskJson(runtime,{courseId:'Memoria',pdfs:[{path:longo,page:1,zoom:1},{path:curto,page:1,zoom:1}]});

 const app=ctx.app=await launchDesk({runtime});
 const page=await app.firstWindow();
 await resizeWindow(app,page,WIDTH,HEIGHT);
 await statusOnline(page);
 await page.waitForFunction(()=>document.querySelectorAll('.pdf-panel').length===2&&[...document.querySelectorAll('.pdf-panel')].every(panel=>panel.querySelector('.pdf-page canvas')),undefined,{timeout:60000});
 await pdfRenderIdle(page,{timeout:60000});
 const idle=await electronMemory(app,probe.read);
 console.log(`Mesa com 2 PDFs, parada: ${formatMemory(idle)}`);

 await scrollFirstReader(page,SCREENS);
 const scrolled=await electronMemory(app,probe.read);
 console.log(`Mesa com 2 PDFs, depois de rolar ${SCREENS} telas: ${formatMemory(scrolled)}`);

 const ceiling=CEILING_MB[process.platform];
 if(BASELINE){console.log(`SUMMA_MEMORY_BASELINE=1: só medida (${probe.label}).`);return;}
 if(ceiling==null){console.log(`sem teto para ${process.platform} ainda: meça com SUMMA_MEMORY_BASELINE=1 e preencha CEILING_MB.`);return;}
 failed=scrolled.totalMb>ceiling;
 console.log(`${failed?'FAIL':'ok  '} total depois de rolar ${scrolled.totalMb} MB, teto ${ceiling} MB (${probe.label})`);
});
if(failed)process.exit(1);
