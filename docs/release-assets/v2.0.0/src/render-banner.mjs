#!/usr/bin/env node
/* Banner dos READMEs com o desenho do site: a marca, a frase e a curva com barras.
     node docs/release-assets/v2.0.0/src/render-banner.mjs */
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {curva} from '../../../../site/src/assets/js/curva.js';

const SRC = import.meta.dirname;
const SITE = path.resolve(SRC, '..', '..', '..', '..', 'site', 'src');
const {chromium} = createRequire(path.join(process.cwd(), 'x.js'))('playwright');
const simbolo = /<symbol id="simbolo"[\s\S]*?<\/symbol>/.exec(fs.readFileSync(path.join(SITE, 'page.html'), 'utf8'))?.[0];
if (!simbolo) throw new Error('site/src/page.html sem o <symbol id="simbolo">');
const fonte = fs.readFileSync(path.join(SITE, 'assets', 'fonts', 'STIXTwoText.woff2')).toString('base64');
const {barras, linha} = curva({W: 1280, H: 480, base: 446, alt: 380, cx: 1040, s: 150, inc: 26, passo: 20, vao: 2});
/* As cores são --bg, --ink e --violeta de site/src/assets/style.css. */
const CORES = {claro: ['#fff', '#161616', '#8f7ddb'], escuro: ['#161616', '#f4f4f4', '#a596e6']};

const b = await chromium.launch();
const p = await b.newPage({viewport: {width: 1280, height: 480}, deviceScaleFactor: 2});
for (const lang of ['pt', 'en']) {
  const frase = JSON.parse(fs.readFileSync(path.join(SITE, 'strings', `${lang}.json`), 'utf8'))['hero.title'];
  for (const [tema, [bg, ink, violeta]] of Object.entries(CORES)) {
    await p.setContent(`<style>@font-face{font-family:S;src:url(data:font/woff2;base64,${fonte});font-weight:400 700}
      body{margin:0;background:${bg};color:${ink};font-family:S}.vi{fill:${violeta}}svg.c{position:absolute;inset:0}
      .m{position:absolute;left:60px;top:44px;display:flex;align-items:center;gap:15px;font:600 40px/1 S}.m svg{width:52px;height:44px}
      h1{position:absolute;left:60px;top:150px;margin:0;font:600 56px/1.16 S;letter-spacing:-.01em}</style>
      <svg width="0" height="0" style="position:absolute">${simbolo}</svg>
      <svg class="c" width="1280" height="480"><path class="vi" d="${barras}"/><path d="${linha}" fill="none" stroke="${ink}" stroke-width="3"/></svg>
      <div class="m"><svg><use href="#simbolo"/></svg>Summa</div><h1>${frase}</h1>`);
    await p.evaluate(() => document.fonts.ready);
    const nome = `banner-readme-${lang === 'en' ? 'en-' : ''}${tema}.png`;
    await p.screenshot({path: path.join(SRC, '..', nome)});
    console.log(nome);
  }
}
await b.close();
