/* Estado do miolo do GeoGebra (rodada 3, achado 1): enquanto o applet não
   responde, a área mostra "Carregando o GeoGebra…" no padrão do vazio do
   Caderno em vez do branco da view nativa; na falha (`ggb-ready` com
   `{ok:false}`, o sinal real do host), mostra o que houve e o botão
   "Tentar de novo", que recarrega e volta a carregar até o `{ok:true}`.
   A carga que falha é o fake nomeado `fake-geogebra-falha.mjs`, instalado no
   processo principal no lugar dos handlers do host. */
import assert from 'node:assert/strict';
import path from 'node:path';
import {withArtifacts, newRuntime, seedCourse, writeConfigJson, writeDeskJson, launchDesk, statusOnline, freezeMotion, resizeWindow, setTheme, tinyPdf, reviewShot, screenshotDirectory} from './helpers.mjs';
import {instalarGeogebraQueFalha} from './fake-geogebra-falha.mjs';

await withArtifacts('ggb-estado', async (ctx) => {
  const runtime = ctx.runtime = newRuntime('ggb-estado');
  const course = seedCourse(runtime, 'calc');
  const pdf = path.join(course, 'Limites.pdf');
  const {writeFileSync} = await import('node:fs');
  writeFileSync(pdf, tinyPdf('Limites e derivadas'));
  writeConfigJson(runtime, {runtimePath: runtime, vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo I', path: course}]});
  writeDeskJson(runtime, {courseId: 'calc', courseStates: {calc: {pdfs: [{path: pdf, page: 1}], study: {title: '', xopp: ''}}}});
  ctx.app = await launchDesk({runtime});
  const page = await ctx.app.firstWindow();
  await statusOnline(page);
  await freezeMotion(page);
  await page.waitForSelector('.pdf-panel canvas', {timeout: 30000});
  await resizeWindow(ctx.app, page, 1440, 900);

  /* A carga que falha entra no lugar do host: abrir a aba fica carregando. */
  await ctx.app.evaluate(instalarGeogebraQueFalha);
  await page.locator('#course-tabs [data-id="geogebra"]').click();
  const estado = page.locator('#ggb-state');
  await estado.waitFor({state: 'visible'});
  assert.equal((await page.locator('#ggb-state-title').textContent()).trim(), 'Carregando o GeoGebra…', 'carregando: título serifado do estado');
  assert.equal((await page.locator('#ggb-state-body').textContent()).trim(), 'Peça ao tutor para construir e conferir aqui.', 'carregando: a frase do vazio orienta enquanto sobe');
  assert.equal(await page.locator('#ggb-state-retry').isHidden(), true, 'carregando: ainda sem botão de tentar de novo');
  assert.equal(await page.locator('#ggb-board-note').isHidden(), true, 'carregando: a barra não repete o miolo');
  assert.equal(await page.locator('#ggb-hint').isHidden(), true, 'carregando: a barra não repete a frase que o miolo já mostra (rodada 4)');
  assert.match(await page.locator('#ggb-state-title').evaluate((el) => getComputedStyle(el).fontFamily), /STIX/, 'carregando: título na serifada do vazio do Caderno');
  if (process.env.MESA_REVIEW_SHOTS) await reviewShot(estado, screenshotDirectory('ggb-estado-carregando'), 'carregando.png');

  /* A falha chega pelo sinal real do host (`ggb-ready` `{ok:false}`). */
  await ctx.app.evaluate(() => globalThis.__fakeGeogebraFalha.falhar());
  await page.waitForFunction(() => document.querySelector('#ggb-state-title')?.textContent === 'O GeoGebra não carregou', undefined, {timeout: 10000});
  assert.equal((await page.locator('#ggb-state-body').textContent()).trim(), 'Tente de novo. Se continuar assim, feche e reabra a aba GeoGebra.', 'falha: a frase diz o que houve e o próximo passo');
  assert.equal(await page.locator('#ggb-state-retry').isVisible(), true, 'falha: o botão de tentar de novo aparece');
  assert.equal((await page.locator('#ggb-state-retry').textContent()).trim(), 'Tentar de novo', 'falha: o botão reaproveita o rótulo existente');
  assert.equal(await page.locator('#ggb-board-note').isHidden(), true, 'falha: a barra não repete o miolo nem contradiz o botão');
  assert.equal(await page.locator('#ggb-hint').isVisible(), true, 'falha: o miolo diz outra frase, então a dica volta à barra');
  assert.equal((await page.locator('#ggb-hint').textContent()).trim(), 'Peça ao tutor para construir e conferir aqui.', 'falha: a barra volta à dica normal');
  if (process.env.MESA_REVIEW_SHOTS) await reviewShot(estado, screenshotDirectory('ggb-estado-falha'), 'falha.png');

  /* A 900px o estado começa abaixo da barra, mesmo com a barra em duas linhas. */
  await resizeWindow(ctx.app, page, 900, 650);
  const abaixoDaBarra = () => page.waitForFunction(() => {
    const barra = document.querySelector('#ggb-bar')?.getBoundingClientRect();
    const miolo = document.querySelector('#ggb-state')?.getBoundingClientRect();
    return Boolean(barra && miolo && barra.height > 0 && miolo.top >= barra.bottom - 1);
  }, undefined, {timeout: 10000});
  await abaixoDaBarra().catch(async () => {
    const medidas = await page.evaluate(() => ({
      barra: document.querySelector('#ggb-bar')?.getBoundingClientRect().toJSON(),
      miolo: document.querySelector('#ggb-state')?.getBoundingClientRect().toJSON(),
    }));
    assert.fail(`900px: o estado começa abaixo da barra: ${JSON.stringify(medidas)}`);
  });

  /* Tentar de novo: volta a carregar e o pronto do documento novo limpa tudo. */
  await page.locator('#ggb-state-retry').click();
  await page.waitForFunction(() => document.querySelector('#ggb-state-title')?.textContent === 'Carregando o GeoGebra…', undefined, {timeout: 10000});
  assert.equal(await page.locator('#ggb-state-retry').isHidden(), true, 'retry: o botão some enquanto recarrega');
  await estado.waitFor({state: 'hidden', timeout: 10000});
  assert.equal(await page.locator('#ggb-board-note').isHidden(), true, 'pronto: a barra limpa o carregando');
  assert.equal(await ctx.app.evaluate(() => globalThis.__fakeGeogebraFalha.tentativas), 1, 'o retry chamou a recarga do host uma vez');

  /* Rodada 4 (letra L): o reload do documento (o resize recarrega o applet)
     volta ao carregando no escuro a 900px — o host anuncia a carga de novo e
     o miolo fica nela até o pronto deste documento, sem panel em branco. */
  await setTheme(page, 'dark');
  await ctx.app.evaluate(() => globalThis.__fakeGeogebraFalha.recarregar());
  await estado.waitFor({state: 'visible', timeout: 10000});
  assert.equal((await page.locator('#ggb-state-title').textContent()).trim(), 'Carregando o GeoGebra…', 'reload no escuro a 900px: o carregando volta a aparecer');
  assert.equal(await page.locator('#ggb-hint').isHidden(), true, 'reload no carregamento: a barra não repete a frase do miolo');
  assert.equal(await page.locator('#ggb-state-retry').isHidden(), true, 'reload: ainda sem botão de tentar de novo');
  assert.equal(await page.locator('#ggb-state-title').evaluate((el) => getComputedStyle(el).color), 'rgb(255, 255, 255)', 'reload no escuro: o título lê claro sobre o fundo escuro');
  if (process.env.MESA_REVIEW_SHOTS) await reviewShot(estado, screenshotDirectory('ggb-estado-reload'), 'reload-escuro-900.png');
  await ctx.app.evaluate(() => globalThis.__fakeGeogebraFalha.ficarPronto());
  await estado.waitFor({state: 'hidden', timeout: 10000});
  assert.equal(await page.locator('#ggb-board-note').isHidden(), true, 'pronto do reload: a barra limpa o carregando');
  console.log('GGB ESTADO UI PASSED: carregando, falha com tentar de novo e pronto pelo sinal real.');
});
