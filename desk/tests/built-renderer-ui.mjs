/* Build do electron-vite (#125): `npm run build` grava o renderer em
   `out/renderer/` e o main só o carrega quando o electron-vite abriu o app
   (`npm run preview`, NODE_ENV_ELECTRON_VITE=production). Aqui o teste faz o
   build, abre a Mesa desse jeito e confere que a página é a do build, que a
   Mesa monta e que nenhum recurso falta (folha, worker, fonte). */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {DESK,newRuntime,launchDesk,withArtifacts} from './helpers.mjs';

const cli=path.join(DESK,'node_modules','electron-vite','bin','electron-vite.js');
const build=spawnSync(process.execPath,[cli,'build'],{cwd:DESK,encoding:'utf8'});
assert.equal(build.status,0,`electron-vite build falhou:\n${build.stdout}\n${build.stderr}`);
for(const dir of ['cmaps','wasm','standard_fonts']){
 assert.ok(fs.existsSync(path.join(DESK,'out','renderer','node_modules','pdfjs-dist',dir)),`dados do pdf.js ausentes: ${dir}`);
}
/* O script inline de primeira pintura (#836) precisa sobreviver ao build com
   o hash batendo na CSP do artefato: se um build futuro reformatar o script,
   a CSP bloqueia, a classe i18n-pending nunca entra e o flash em PT volta
   sem a suíte perceber. */
const builtHtml=fs.readFileSync(path.join(DESK,'out','renderer','index.html'),'utf8');
const pendingScript=/<script>([^<]*i18n-pending[^<]*)<\/script>/.exec(builtHtml);
assert.ok(pendingScript,'o build manteve o script inline i18n-pending no index.html');
const pendingHash=crypto.createHash('sha256').update(pendingScript[1]).digest('base64');
assert.ok(builtHtml.includes(`sha256-${pendingHash}`),`a CSP do build aceita o script inline pelo hash sha256-${pendingHash}`);

await withArtifacts('built-renderer',async(ctx)=>{
 ctx.runtime=newRuntime('built-renderer');
 const missing=[];
 ctx.app=await launchDesk({runtime:ctx.runtime,env:{NODE_ENV_ELECTRON_VITE:'production'}});
 const page=await ctx.app.firstWindow();
 page.on('console',msg=>{if(msg.type()==='error')missing.push(msg.text());});
 page.on('requestfailed',req=>missing.push(`${req.url()} ${req.failure()?.errorText||''}`));
 await page.waitForSelector('#messages',{state:'attached',timeout:30000});
 await page.waitForLoadState('load');
 const url=page.url();
 assert.ok(url.replace(/\\/g,'/').split('?')[0].endsWith('/out/renderer/index.html'),`a Mesa abriu ${url}, não o build`);
 const look=await page.evaluate(()=>({
  scripts:[...document.querySelectorAll('script[type="module"]')].map(s=>s.getAttribute('src')),
  materials:[...document.querySelectorAll('link[data-material-model]')].filter(l=>l.sheet).length,
  katex:[...document.styleSheets].some(s=>{try{return [...s.cssRules].some(r=>String(r.cssText).includes('.katex'));}catch{return false;}}),
 }));
 assert.ok(look.scripts.every(src=>/assets\/index-[\w-]+\.js$/.test(src||'')),`entrada do build esperada, veio ${look.scripts.join(', ')}`);
 assert.equal(look.materials,6,'as folhas de modelo de material ficam ligadas por caminho (vite-ignore) e carregam do build');
 assert.ok(look.katex,'o CSS do KaTeX entra no bundle');
 const cmap=await page.evaluate(async()=>{
  const response=await fetch(new URL('node_modules/pdfjs-dist/cmaps/Add-RKSJ-V.bcmap',document.baseURI));
  return {ok:response.ok,status:response.status};
 });
 assert.equal(cmap.ok,true,`CMap do build não carregou: HTTP ${cmap.status}`);
 await page.waitForTimeout(1500);// espera fixa: "nada falta em 1,5 s" — worker e folhas tardias têm tempo de pedir o recurso
 assert.deepEqual(missing.filter(line=>/ERR_FILE_NOT_FOUND|Failed to load|net::/.test(line)),[],'recurso faltando no build');
 console.log('BUILD PASSED: a Mesa abre do out/renderer com entrada única, folhas de material e KaTeX, sem recurso faltando.');
});
