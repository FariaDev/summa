// Alvos de toque da revisão do #799: a caixa visual de cada controle é a de antes da
// correção e a área de toque (o ::before) chega a 44 px, a 390 px em PT e EN.
// Rode com: SUMMA_DESK_DIR=…/desk node site/test/a11y-ui.mjs (Playwright do desk/, como o demo-ui.mjs)
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, extname, join, normalize} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from '../build.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const deskDir = process.env.SUMMA_DESK_DIR || join(here, '../../desk');
const {chromium} = createRequire(join(deskDir, 'package.json'))('playwright');
const fails = [];
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) fails.push(msg); };

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png'};
// Módulos ES não carregam de file://; um servidor estático mínimo basta (o mesmo do demo-ui.mjs).
function serve(root) {
  const server = createServer(async (req, res) => {
    let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (path.endsWith('/')) path += 'index.html';
    try {
      const body = await readFile(join(root, path));
      res.writeHead(200, {'content-type': TYPES[extname(path)] || 'application/octet-stream'});
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// A caixa visual (getBoundingClientRect) e a do ::before (estilo computado do pseudo):
// a medição vai inline no evaluate, que roda na página e não enxerga este módulo.

// [seletor, altura visual de antes, largura visual de antes (null = não confere a largura)]
const CASOS = [
  ['.mark', 20, null],
  ['#nav-btn', 28, null],
  ['#theme-btn', 28, 28],
  ['.top-actions .btn.primary', 28, null],
  ['.lang a', null, null],
  ['.egg-int', null, null],
  ['.egg-motto', null, null],
  ['#get-btn', 40, null],
  ['.get-os .btn', 28, null],
  ['.get-meta a', null, null],
  ['.os-tabs button', 40, null],
  ['footer nav a', null, null],
  ['.palette-field', 28, null],
  ['#d-check', 32, null],
  ['#send', 32, 32],
];

async function scenario(browser, base, lang) {
  const tag = `[${lang}] `;
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, reducedMotion: 'reduce', isMobile: true, hasTouch: true});
  const page = await ctx.newPage();
  await page.goto(base + (lang === 'en' ? 'en/' : ''), {waitUntil: 'load'});
  await page.waitForTimeout(1500);
  const ok = (cond, msg) => check(cond, tag + msg);
  const largura = await page.evaluate(() => document.documentElement.scrollWidth);
  ok(largura <= 390, `sem transbordo horizontal a 390 px (scrollWidth=${largura})`);
  const medido = await page.evaluate((casos) => casos.map(([sel]) => [sel, (() => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el, '::before');
    return {visual: {w: Math.round(r.width), h: Math.round(r.height)}, pseudo: {w: parseFloat(cs.width) || 0, h: parseFloat(cs.height) || 0, content: cs.content}};
  })()]), CASOS);
  for (const [sel, hAntes, wAntes] of CASOS) {
    const m = medido.find(([s]) => s === sel)?.[1];
    if (!m) { ok(false, `${sel} existe`); continue; }
    if (hAntes !== null) ok(m.visual.h === hAntes, `${sel}: caixa visual ${m.visual.w}×${m.visual.h} (altura de antes: ${hAntes})`);
    if (wAntes !== null) ok(m.visual.w === wAntes, `${sel}: largura visual de antes: ${wAntes}`);
    check(m.pseudo.content !== 'none' && m.pseudo.h >= 44, `${tag}${sel}: área de toque (::before) ${m.pseudo.w}×${m.pseudo.h}`);
  }
  // O que só aparece com a demo andando ou com outra aba aberta.
  await page.click('#d-check');
  await page.waitForSelector('.msg-foot .save-btn', {timeout: 15000}).catch(() => {});
  const operar = async (sel, hAntes, wAntes, rotulo) => {
    const m = await page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el, '::before');
      return {visual: {w: Math.round(r.width), h: Math.round(r.height)}, pseudo: {w: parseFloat(cs.width) || 0, h: parseFloat(cs.height) || 0, content: cs.content}};
    }, sel);
    if (!m) { ok(false, `${rotulo} (${sel}) existe`); return; }
    if (hAntes !== null) ok(m.visual.h === hAntes, `${rotulo}: caixa visual ${m.visual.w}×${m.visual.h} (altura de antes: ${hAntes})`);
    if (wAntes !== null) ok(m.visual.w === wAntes, `${rotulo}: largura visual de antes: ${wAntes}`);
    check(m.pseudo.content !== 'none' && m.pseudo.h >= 44 && m.pseudo.w >= 44, `${tag}${rotulo}: área de toque (::before) ${m.pseudo.w}×${m.pseudo.h}`);
  };
  await operar('.msg-foot .save-btn', 24, 24, 'Marcador da resposta');
  await page.evaluate(() => document.querySelector('#instalar-tab-linux')?.click());
  await page.waitForTimeout(300);
  await operar('.code .icon-btn', 28, 28, 'Copiar do bloco de código');
  await ctx.close();
}

const out = await mkdtemp(join(tmpdir(), 'summa-site-a11y-'));
const server = await serve(out);
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
try {
  await build({out, releases: join(here, 'fixtures/releases.json'), offline: false});
  const base = `http://127.0.0.1:${server.address().port}/`;
  for (const lang of ['pt', 'en']) await scenario(browser, base, lang);
} finally {
  await browser.close();
  server.close();
  await rm(out, {recursive: true, force: true});
}
console.log(fails.length ? `\n${fails.length} falha(s)` : '\ntudo ok');
process.exitCode = fails.length ? 1 : 0;
