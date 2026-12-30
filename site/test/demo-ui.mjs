// O site num Chromium sem tela, em PT e EN: a demonstração do topo, os exemplos de Recursos,
// Instalar, Conectar, celular e a página sem script.
//
//   node site/test/demo-ui.mjs [pt|en] [pasta-de-capturas]
//
// Precisa do Playwright: `npm i --no-save --prefix site playwright && npx --prefix site playwright install chromium`.
import {readFile} from 'node:fs/promises';
import {comSite} from './navegador.mjs';

const langs = ['pt', 'en'].includes(process.argv[2]) ? [process.argv[2]] : ['pt', 'en'];
const shots = process.argv.slice(2).find((a) => !['pt', 'en'].includes(a)) || '';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

await comSite(async ({browser, base, check}) => {
  for (const lang of langs) {
    const t = JSON.parse(await readFile(new URL(`../src/strings/${lang}.json`, import.meta.url), 'utf8'));
    const url = base + (lang === 'en' ? 'en/' : ''), plano = (html) => html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');
    const ok = (cond, msg) => check(cond, `[${lang}] ${msg}`);
    const erros = [];
    const abre = async (opcoes) => {
      const ctx = await browser.newContext({viewport: {width: 1440, height: 900}, ...opcoes});
      const page = await ctx.newPage();
      page.on('pageerror', (e) => erros.push(e.message));
      page.on('response', (r) => { if (r.status() >= 400) erros.push(`${r.status()} ${r.url()}`); });
      page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:')) erros.push(`pedido para fora: ${r.url()}`); });
      await page.goto(url);
      return page;
    };
    const foto = async (page, nome) => { if (!shots) return; await page.waitForTimeout(400); await page.screenshot({path: `${shots}/${lang}-${nome}.png`}); };
    const largura = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

    // Topo: as três matérias, do erro à conta certa.
    const page = await abre({userAgent: WINDOWS});
    const botao = (nome) => page.getByRole('button', {name: nome, exact: true});
    const visiveis = () => page.locator('#conv').innerText();
    ok(await page.locator('#baixar').innerText() === `${t['js.downloadFor']} Windows`, 'o botão do topo traz o sistema de quem visita');
    ok((await page.locator('#baixar').getAttribute('href')).endsWith('Summa-Setup-2.0.0.exe'), 'e baixa o instalador dele');
    for (const mat of ['calc', 'fis', 'alg']) {
      await page.locator('#demo').evaluate((el) => el.scrollIntoView({block: 'end', behavior: 'instant'}));
      await page.locator(`[data-mt=${mat}]`).click();
      const chip = plano(t[`demo.${mat}.chip`]);
      const confere = () => page.locator('#conferir').click();
      const recomeca = async () => { await botao(t['demo.restart']).click(); await confere(); await botao(chip).waitFor(); };
      ok(await page.locator('#topo').getAttribute('data-mat') === mat, `${mat}: a cor e a curva seguem a matéria`);
      await foto(page, `${mat}-0`);
      ok(await page.locator('#conferir.on').count() === 1 && await page.locator('#conv .cit:visible').count() === 0, `${mat}: antes de conferir, o tutor não diz nada`);
      await confere();
      await botao(chip).waitFor();
      await foto(page, `${mat}-1`);
      await botao(chip).click();
      await page.locator('#papel .fx span:visible').first().waitFor();
      ok(await page.locator('#conferir.on').count() === 1, `${mat}: a folha é corrigida e o Conferir acende`);
      await page.locator('#conferir').click();
      await botao(t['demo.restart']).waitFor();
      ok((await visiveis()).includes(plano(t[`demo.${mat}.r2`]).trim()), `${mat}: a conta fecha`);
      await page.waitForTimeout(700);
      const [fim, borda] = await page.evaluate(() => ['#conv .chips:not([hidden]) button', '#conv'].map((s) => [...document.querySelectorAll(s)].at(-1).getBoundingClientRect().bottom));
      ok(fim <= borda, `${mat}: a conversa rola até o fim`);
      ok(await page.locator('.ok-mao').isVisible(), `${mat}: o visto se desenha na folha`);
      await foto(page, `${mat}-2`);
      await recomeca();
      await botao(t['demo.me']).click();
      await botao(t['demo.restart']).waitFor();
      ok((await visiveis()).includes(plano(t[`demo.${mat}.r3`].split('</p>')[0])), `${mat}: pediu a resposta, recebeu`);
      await recomeca();
      await page.locator('#conv .cit:visible').click();
      ok(await page.locator('.apo mark:visible').count() === 1, `${mat}: a citação abre a apostila no trecho`);
      await foto(page, `${mat}-3`);
      await page.locator('.abas [data-vai=graf]').click();
      await page.locator('.graf input:visible').focus();
      const antes = await page.locator('.graf p:visible').innerText();
      await page.keyboard.press('End');
      ok(await page.locator('.graf p:visible').innerText() !== antes, `${mat}: o gráfico responde`);
      await foto(page, `${mat}-4`);
    }
    await page.locator('#gk').fill('6');
    ok((await page.locator('.graf p:visible').innerText()).includes(t['demo.alg.sameLine']), 'determinante zero: os dois na mesma reta');

    // Folha e pergunta livre.
    await page.locator('[data-mt=calc]').click();
    await page.locator('#ris').evaluate((el) => el.scrollIntoView({block: 'center', behavior: 'instant'}));
    const f = await page.locator('#ris').boundingBox();
    await page.mouse.move(f.x + 40, f.y + 340);
    await page.mouse.down();
    await page.mouse.move(f.x + 180, f.y + 350, {steps: 8});
    await page.mouse.up();
    ok((await page.locator('#ris .c0').getAttribute('d')).length > 60, 'risca a folha');
    await page.locator('#conferir').click();
    await page.getByText(t['demo.sawInk']).waitFor();
    ok(true, 'o tutor diz que viu o risco');
    await page.locator('#desfaz').click();
    ok(await page.locator('#ris .c0').count() === 0 && await page.locator('#desfaz').isDisabled(), 'desfaz o risco');
    await page.locator('#pergunta').fill('<b>oi</b>');
    await page.keyboard.press('Enter');
    ok((await visiveis()).includes('<b>oi</b>') && (await visiveis()).includes(t['js.free']), 'a pergunta livre entra como texto e é respondida');

    // Dúvida entre as linhas, livro e Caderno: nada muda de altura.
    const altura = (sel) => page.locator(sel).evaluate((el) => el.getBoundingClientRect().height);
    const h = [await altura('#trechos'), await altura('#livro'), await altura('.cad')];
    for (const k of [0, 2]) { await page.locator('.trecho').nth(k).click(); ok(await page.locator('.resp').nth(k).evaluate((el) => el.classList.contains('on')), `dúvida ${k + 1} abre`); }
    ok(await altura('#trechos') === h[0], 'trocar de dúvida não mexe na altura');
    const revelar = page.locator('#revelar');
    await revelar.click();
    await revelar.click();
    ok(await revelar.isDisabled(), 'o livro espera a resposta');
    await page.waitForTimeout(500);
    await foto(page, 'livro');
    await botao(t['book.quadruple']).click();
    ok((await page.locator('.fb').innerText()).startsWith(t['js.doubles']), 'responde a quem errou');
    await revelar.click();
    await revelar.click();
    ok(await revelar.innerText() === t['js.again'] && await altura('#livro') === h[1], 'lê até o fim sem mexer na altura');
    await revelar.click();
    ok(await page.locator('.tx.lido').count() === 1, 'reler volta ao começo');
    await page.locator('.cad').evaluate((el) => el.scrollIntoView({block: 'center', behavior: 'instant'}));
    const p = await page.locator('[data-alca=u] .pt').boundingBox();
    await page.mouse.move(p.x + 7, p.y + 7);
    await page.mouse.down();
    await page.mouse.move(p.x + 100, p.y + 15, {steps: 9});
    await page.mouse.up();
    await page.waitForTimeout(250);
    const cx = Number(await page.locator('[data-alca=u] .pt').getAttribute('cx'));
    ok(Number.isInteger((cx - 60) / 34) && !(await page.locator('.enun').innerText()).includes('(1, 2)'), 'arrastar troca a questão e a ponta assenta no inteiro');
    await page.locator('[data-alca=v]').focus();
    await page.keyboard.press('ArrowRight');
    ok((await page.locator('.enun').innerText()).includes('(4, 1)'), 'as setas também movem');
    await page.locator('#mostrar').focus();
    await page.keyboard.press('Enter');
    ok(await page.evaluate(() => document.activeElement?.matches('.notas button')), 'pelo teclado, o foco vai para as notas');
    await page.locator('.notas .n1').click();
    ok((await page.locator('#volta-dia').innerText()) === t['js.backTomorrow'], 'errou, volta amanhã');
    await page.locator('.notas .n3').click();
    await page.waitForTimeout(700);
    await foto(page, 'caderno');
    ok(await altura('.cad') === h[2], 'a resposta não mexe na altura');
    await page.locator('#refazer').click();
    ok(await page.locator('#rodada.on').count() === 0, 'refazer esconde a resposta');

    // Instalar, Conectar e tema.
    ok(await page.locator('#instalar [data-tab=win][role=tab]').getAttribute('aria-selected') === 'true', 'Instalar abre no sistema de quem visita');
    await page.locator('#instalar [data-tab=win][role=tab]').focus();
    await page.keyboard.press('ArrowRight');
    ok(await page.locator('#instalar [data-tab=linux][role=tabpanel]').isVisible(), 'as setas trocam de aba');
    if (shots) await page.locator('#instalar').evaluate((el) => el.scrollIntoView({behavior: 'instant'}));
    await foto(page, 'instalar');
    await page.locator('#conectar [data-tab=grok][role=tab]').click();
    ok((await page.locator('#conectar').innerText()).includes('SuperGrok'), 'Conectar troca de conta');
    const fundo = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const claro = await fundo();
    await page.locator('#tema').click();
    ok(await fundo() !== claro, 'troca o tema');
    await page.reload();
    ok(await fundo() !== claro, 'e lembra a escolha');
    await page.waitForTimeout(1500);
    await foto(page, 'escuro');
    for (const w of [1440, 1200, 1000, 821, 768, 390, 320]) { await page.setViewportSize({width: w, height: 900}); const sobra = await largura(page); ok(sobra <= 0, `sem rolagem lateral a ${w} px (sobra ${sobra})`); }
    await page.context().close();

    // Celular: sem instalador; o botão manda o endereço, e as seções abrem num menu.
    const cel = await abre({viewport: {width: 390, height: 844}, userAgent: IPHONE, isMobile: true, hasTouch: true, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write']});
    await cel.evaluate(() => { Object.defineProperty(navigator, 'share', {value: undefined}); });
    ok(await cel.locator('#baixar').innerText() === t['js.send'], 'celular: o botão manda para o computador');
    await cel.locator('#baixar').click();
    await cel.waitForFunction((x) => document.querySelector('#baixar').innerText === x, t['js.linkCopied']);
    ok(await cel.evaluate(() => navigator.clipboard.readText()) === url, 'celular: o endereço foi copiado');
    await foto(cel, 'celular');
    await cel.locator('#nav-btn').click();
    await foto(cel, 'celular-menu');
    await cel.locator('#nav a').nth(2).click();
    ok(await cel.locator('#nav').isHidden() && cel.url().endsWith('#instalar'), 'celular: o menu leva à seção e fecha');
    if (shots) await cel.screenshot({path: `${shots}/${lang}-celular-inteiro.png`, fullPage: true});
    await cel.context().close();

    // Sem script a página continua inteira.
    const semJs = await abre({javaScriptEnabled: false});
    ok(await semJs.locator('#papel').isVisible() && await semJs.locator('#instalar [data-tab=mac][role=tabpanel]').isVisible(), 'sem script, o conteúdo está lá');
    await semJs.context().close();
    ok(!erros.length, `sem erro de script, arquivo faltando ou pedido para fora ${erros.join(' | ')}`);
  }
});
