// Acessibilidade medida na página de verdade, nos dois idiomas e temas: contraste AA de todo
// texto visível, tamanho dos alvos de toque a 390 px (#799), nomes e ordem dos títulos.
//
//   node site/test/a11y-ui.mjs (precisa do Playwright, como o demo-ui.mjs)
import {comSite} from './navegador.mjs';

// Roda na página: devolve os textos com contraste abaixo do mínimo (4,5; 3 para letra grande).
function contrasteBaixo() {
  const tela = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
  const cor = (css) => { tela.clearRect(0, 0, 1, 1); tela.fillStyle = css; tela.fillRect(0, 0, 1, 1); const [r, g, b, a] = tela.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
  const sobre = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = (c) => c.slice(0, 3).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ruins = [], anda = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = anda.nextNode(); n; n = anda.nextNode()) {
    const el = n.parentElement;
    if (!n.data.trim() || !el.checkVisibility({opacityProperty: true, visibilityProperty: true}) || el.closest('svg,script,style,.sr-only,.pula,[aria-hidden=true],:disabled')) continue;
    const camadas = [];
    for (let e = el; e; e = e.parentElement) { const c = cor(getComputedStyle(e).backgroundColor); if (c[3]) camadas.push(c); if (c[3] === 1) break; }
    const fundo = camadas.reverse().reduce((b, c) => sobre(c, b), [255, 255, 255, 1]), s = getComputedStyle(el), frente = sobre(cor(s.color), fundo);
    const [a, b] = [lum(frente), lum(fundo)].sort((x, y) => y - x), razao = (a + 0.05) / (b + 0.05), px = parseFloat(s.fontSize);
    if (razao < (px >= 24 || (px >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5)) ruins.push(`${n.data.trim().slice(0, 30)} (${razao.toFixed(2)})`);
  }
  return [...new Set(ruins)];
}

// Roda na página: alvos menores que o mínimo. Link no meio de frase não conta (WCAG 2.5.8).
function alvosPequenos() {
  const grandes = '.topo a:not(.marca),.topo button,#baixar,[role=tab],.pn .pri,.opc button,.chips button';
  return [...document.querySelectorAll('a,button,input,summary')].filter((e) => e.checkVisibility({visibilityProperty: true}) && !e.closest('p,li,.pula,.cart') && e.getBoundingClientRect().width).map((e) => {
    const r = e.getBoundingClientRect(), minimo = e.matches(grandes) ? 40 : 24;
    return Math.min(r.width, r.height) < minimo - 0.5 ? `${e.id || e.className || e.textContent.trim().slice(0, 20)} ${Math.round(r.width)}×${Math.round(r.height)}` : '';
  }).filter(Boolean);
}

function estrutura() {
  const semNome = [...document.querySelectorAll('a,button,input,[role=slider],svg[role=img],nav')].filter((e) => !(e.getAttribute('aria-label') || e.textContent.trim() || e.closest('label')?.textContent.trim())).map((e) => e.outerHTML.slice(0, 80));
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id), repetidos = ids.filter((id, i) => ids.indexOf(id) !== i);
  const quebrados = [...document.querySelectorAll('a[href^="#"],use')].map((e) => e.getAttribute('href').slice(1)).filter((id) => !document.getElementById(id));
  const niveis = [...document.querySelectorAll('h1,h2,h3')].filter((h) => !h.closest('#demo')).map((h) => Number(h.tagName[1]));
  return {semNome, repetidos, quebrados, h1: niveis.filter((n) => n === 1).length, saltos: niveis.filter((n, i) => i && n - niveis[i - 1] > 1).length};
}

await comSite(async ({browser, base, check}) => {
  for (const lang of ['pt', 'en']) {
    const url = base + (lang === 'en' ? 'en/' : '');
    for (const colorScheme of ['light', 'dark']) {
      const page = await browser.newPage({viewport: {width: 1440, height: 900}, colorScheme, reducedMotion: 'reduce'});
      await page.goto(url);
      for (const passo of ['', '#conferir', '[data-faz=responde]:visible', '#revelar', '#revelar', '#mostrar', '.notas .n1']) {
        if (passo) await page.locator(passo).first().click();
        if (passo === '#conferir') await page.locator('[data-faz=responde]:visible').waitFor();
        if (passo.includes('responde')) await page.locator('#conferir.on').waitFor();
        const ruins = await page.evaluate(contrasteBaixo);
        check(!ruins.length, `[${lang}] ${colorScheme} contraste${passo && ` depois de ${passo}`} ${ruins.join(' | ')}`);
      }
      if (colorScheme === 'light') {
        const e = await page.evaluate(estrutura);
        check(!e.semNome.length, `[${lang}] tudo que se clica tem nome ${e.semNome.join(' | ')}`);
        check(!e.repetidos.length && !e.quebrados.length, `[${lang}] ids únicos e referências inteiras ${[...e.repetidos, ...e.quebrados].join(' ')}`);
        check(e.h1 === 1 && !e.saltos, `[${lang}] um título principal e nenhum nível pulado`);
        await page.keyboard.press('Home');
        await page.evaluate(() => { /** @type {HTMLElement} */ (document.activeElement)?.blur(); });
      }
      await page.close();
    }
    const cel = await browser.newPage({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, reducedMotion: 'reduce'});
    await cel.goto(url);
    const pequenos = await cel.evaluate(alvosPequenos);
    check(!pequenos.length, `[${lang}] celular: alvos de toque ${pequenos.join(' | ')}`);
    await cel.close();
  }
});
