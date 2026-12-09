// A página do celular no Chromium, contra o host de verdade em 127.0.0.1:
// o título "Enviadas" só aparece depois do primeiro envio, sem lista duplicada,
// erro de tamanho com contraste AA e foco visível, "Tentar de novo" com foco e
// alvo de 44 px, e link vencido com a página de 404 legível (revisão da #799).
// Não é coletado pelo corredor de UI (não termina em -ui.mjs): rode à mão com
//   SUMMA_DESK_DIR=…/desk node desk/tests/phone-page-check.mjs
// (HOME temporário é do ambiente; o Chromium vem do Playwright do desk apontado.)
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createI18n} from '../src/i18n.mjs';
import ptBR from '../src/locales/pt-BR.json' with {type: 'json'};

const here = dirname(fileURLToPath(import.meta.url));
const deskDir = process.env.SUMMA_DESK_DIR || join(here, '..');
const require = createRequire(import.meta.url);
const {createPhoneHost} = require('../phone-host.cjs');
const {phoneLookCss, readPalette} = require('../phone-look.cjs');
const {phoneCastCss} = require('../phone-cast.cjs');
const {chromium} = createRequire(join(deskDir, 'package.json'))('playwright');
const {syntheticJpeg} = await import('./phone-photo-fixtures.mjs');

const fails = [];
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) fails.push(msg); };
const i18n = createI18n({catalogs: {'pt-BR': ptBR}, language: 'pt-BR'});
const styleCss = await readFile(join(here, '../style.css'), 'utf8');
const castCss = phoneCastCss({
  styleCss,
  motionCss: await readFile(join(here, '../src/motion.css'), 'utf8'),
  trioCss: await readFile(join(here, '../src/mascote/trio.css'), 'utf8'),
  pageCss: await readFile(join(here, '../src/phone/phone-page.css'), 'utf8'),
});
const palette = readPalette(styleCss);
let tema = 'light';
const host = createPhoneHost({
  t: i18n.t, language: () => 'pt-BR', interfaces: () => ({}), forcedAddress: '127.0.0.1',
  send: () => {}, lookCss: () => phoneLookCss({theme: tema, accent: 'graphite', palette}), castCss: () => castCss,
});
const {url} = await host.start({});
const jpeg = syntheticJpeg();
const foto = {name: 'pagina.jpg', mimeType: 'image/jpeg', buffer: jpeg};
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});

try {
  for (const theme of ['light', 'dark']) {
    tema = theme;
    const ctx = await browser.newContext({viewport: {width: 390, height: 844}, colorScheme: theme, reducedMotion: 'reduce', isMobile: true, hasTouch: true});
    const page = await ctx.newPage();
    const tag = `[${theme}] `;
    await page.goto(url, {waitUntil: 'load'});
    await page.waitForTimeout(800);
    const tituloEscondido = await page.$eval('.sent-title', (el) => el.hidden);
    check(tituloEscondido, `${tag}o título de enviadas começa escondido`);
    check((await page.$('#log')) === null, `${tag}sem a lista que repetia o progresso`);
    const alturas = await page.$$eval('.btn', (els) => els.map((el) => Math.round(el.getBoundingClientRect().height)).filter((h) => h > 0));
    check(alturas.every((h) => h >= 44), `${tag}botões de foto com 44 px ou mais (${alturas.join(', ')})`);
    // Enviando: o título continua escondido enquanto a miniatura está pendente.
    await page.route('**/photo', async (route) => { await new Promise((r) => setTimeout(r, 4000)); await route.continue(); });
    await page.setInputFiles('#gallery', [foto]);
    await page.waitForTimeout(900);
    check(await page.$eval('.sent-title', (el) => el.hidden), `${tag}enviando, o título continua escondido`); await page.unrouteAll({behavior: 'wait'});
    await page.waitForFunction(() => document.querySelector('.sent-title') && !document.querySelector('.sent-title').hidden, null, {timeout: 30000});
    check(true, `${tag}depois do envio, o título aparece`);
    // Erro de tamanho: texto com o que fazer, em rosa com contraste AA sobre a faixa.
    await page.reload({waitUntil: 'load'});
    await page.waitForTimeout(700);
    await page.route('**/photo', (route) => route.fulfill({status: 413, contentType: 'application/json', body: JSON.stringify({ok: false, reason: 'size'})}));
    await page.setInputFiles('#gallery', [foto]);
    await page.waitForFunction(() => document.querySelector('#status')?.classList.contains('bad'), null, {timeout: 15000});
    const erro = await page.evaluate(() => {
      const el = document.querySelector('#status');
      const cs = getComputedStyle(el);
      const lum = (r, g, b) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const rgb = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number);
      const bgEl = document.querySelector('#progress');
      const a = lum(...rgb(cs.color)), b = lum(...rgb(getComputedStyle(bgEl).backgroundColor.startsWith('color(srgb') ? `rgb(${getComputedStyle(bgEl).backgroundColor.match(/[\d.]+/g).slice(0, 3).map((n) => Math.round(Number(n) * 255)).join(',')})` : getComputedStyle(bgEl).backgroundColor));
      return {texto: el.textContent, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)};
    });
    check(erro.texto.includes('Tire outra'), `${tag}o erro de tamanho diz o que fazer`);
    check(erro.ratio >= 4.5, `${tag}o erro em rosa tem contraste AA (${erro.ratio.toFixed(2)})`);
    await page.unrouteAll({behavior: 'wait'});
    // Sem conexão: Tentar de novo com alvo e foco visíveis; nada de transição com movimento reduzido.
    await page.reload({waitUntil: 'load'});
    await page.waitForTimeout(700);
    await page.route('**/photo', (route) => route.abort('failed'));
    await page.setInputFiles('#gallery', [foto]);
    await page.waitForSelector('.offline', {state: 'visible', timeout: 20000});
    const retry = await page.$eval('#retry', (el) => {
      el.focus();
      const cs = getComputedStyle(el);
      return {h: Math.round(el.getBoundingClientRect().height), outline: `${cs.outlineWidth} ${cs.outlineStyle}`};
    });
    check(retry.h >= 44, `${tag}Tentar de novo com 44 px ou mais (${retry.h})`);
    check(/^[2-9]/.test(retry.outline) && !retry.outline.includes('none'), `${tag}Tentar de novo com foco visível (${retry.outline})`);
    const transicoes = await page.evaluate(() => [...document.querySelectorAll('*')].map((el) => getComputedStyle(el).transitionDuration).filter((d) => d !== '0s'));
    check(transicoes.length === 0, `${tag}sem transição quando o movimento é reduzido`);
    await page.unrouteAll({behavior: 'wait'});
    await ctx.close();
  }
  // Link vencido: token errado na forma da página ganha a página de 404 legível.
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
  const page = await ctx.newPage();
  const resposta = await page.goto(url.replace(/\/[^/]+$/, '/token-invalido-0000000000000'), {waitUntil: 'load'});
  check(resposta.status() === 404, 'token inválido responde 404');
  const corpo = await page.evaluate(() => document.body.innerText);
  check(corpo.includes('código de novo'), 'a página de link vencido diz o que fazer');
  await ctx.close();
} finally {
  await browser.close();
  host.stop();
}
console.log(fails.length ? `\n${fails.length} falha(s)` : '\ntudo ok');
process.exitCode = fails.length ? 1 : 0;
