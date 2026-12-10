// Primeira pintura progressiva (#835): com o `getPage` das páginas 20-40
// preso numa porteira, o leitor restaurou a página 150, pintou e ancorou
// nela; o `goto(30)` esperou a medida (e só rolou depois do release), o
// preenchimento completou o layout, e trocar de PDF no meio do
// preenchimento não deixou resíduo do documento anterior.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts, launchDesk, newRuntime, seedCourse, writeDeskJson, writeConfigJson} from './helpers.mjs';
import {pollUntil} from './waits.mjs';

/* PDF sintético de `count` páginas Carta; `heightOf(n)` altura da folha em
   pontos (a estimativa inicial erra justamente onde a altura difere). */
function pdf(count, heightOf) {
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Kids[${Array.from({length: count}, (_, i) => `${4 + i} 0 R`).join(' ')}]/Count ${count}>>`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  for (let i = 0; i < count; i++) objects.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 ${heightOf(i + 1)}]/Resources<</Font<</F1 3 0 R>>>>/Contents ${4 + count + i} 0 R>>`);
  for (let i = 0; i < count; i++) {
    const text = `BT /F1 16 Tf 72 720 Td (Page ${i + 1}) Tj ET`;
    objects.push(`<</Length ${text.length}>>\nstream\n${text}\nendstream`);
  }
  let text = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((obj, i) => {
    offsets.push(text.length);
    text += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = text.length;
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(text);
}

await withArtifacts('pdf-progressivo', async ctx => {
  const runtime = ctx.runtime = newRuntime('pdf-progressivo');
  const course = seedCourse(runtime, 'Progressivo');
  // 400 páginas: as 19 primeiras têm metade da altura (a estimativa pela
  // página restaurada, 150, erra nelas); a página 150 é Carta cheia.
  const file = path.join(course, 'progressivo.pdf');
  fs.writeFileSync(file, pdf(400, n => (n <= 19 ? 396 : 792)));
  const outro = path.join(course, 'outro.pdf');
  fs.writeFileSync(outro, pdf(120, () => 792));
  writeConfigJson(runtime, {vaultPath: path.join(runtime, 'learning'), courses: [{id: 'Progressivo', name: 'Progressivo', path: course}], desk: {panels: [{label: 'Progressivo', prefer: ['progressivo']}]}});
  writeDeskJson(runtime, {courseId: 'Progressivo', pdfs: [{path: file, page: 150}]});
  const app = ctx.app = await launchDesk({runtime});
  const page = await app.firstWindow();
  /** @type {string[]} */
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));

  /* Porteira no `getPage` das páginas 20-40, instalada assim que o doc
     existe (antes do preenchimento alcançar a faixa). */
  await pollUntil(
    () => page.evaluate(async () => {
      const {S} = await import('./src/state.mjs');
      const panel = S.panels[0];
      if (!panel?.doc || window.__gateInstalled) return !!panel?.doc;
      const original = panel.doc.getPage.bind(panel.doc);
      let release;
      const gate = new Promise(resolve => {
        release = resolve;
      });
      window.__releaseGate = () => {
        window.__gateOpen = true;
        release();
      };
      panel.doc.getPage = async n => {
        const result = await original(n);
        if (n >= 20 && n <= 40 && !window.__gateOpen) {
          window.__waitingGate = true;
          await gate;
        }
        return result;
      };
      window.__gateInstalled = true;
      window.__progressivoPanel = panel;
      return true;
    }),
    ok => ok === true,
    {what: 'a porteira do getPage instalada', timeout: 30000},
  );

  /* 1) Primeira pintura sem esperar as 400: página 150 pintada com a
     porteira ainda fechada, e a página 30 ainda estimada (sem _viewport). */
  await page.waitForFunction(() => document.querySelector('.pdf-page[data-page="150"][data-rendered] canvas'), undefined, {timeout: 30000});
  await page.waitForFunction(() => window.__waitingGate === true, undefined, {timeout: 30000});
  const gated = await page.evaluate(() => {
    const panel = window.__progressivoPanel;
    return {viewport30: panel.pageEls[29]._viewport ?? null, canvas30: !!panel.pageEls[29].querySelector('canvas'), page: panel.page, els: panel.pageEls.length};
  });
  assert.equal(gated.els, 400, 'todas as caixas existem desde a primeira pintura');
  assert.equal(gated.viewport30, null, 'página 30 segue estimada com a porteira fechada');
  assert.equal(gated.canvas30, false);
  assert.equal(gated.page, 150, 'a restauração pousou na página 150 sem esperar o layout inteiro');

  /* 2) Âncora durante o preenchimento: as páginas 1-16 medem metade da
     estimativa (o lote 17-24 está preso na porteira); ao serem corrigidas,
     o scroll acompanha e a página 150 continua sob o topo. */
  await pollUntil(
    () => page.evaluate(() => {
      const panel = window.__progressivoPanel;
      const el = panel.pageEls[149];
      const box = panel.q('.pdf-viewport');
      return {measuredAbove: !!panel.pageEls[15]._viewport, anchored: Math.abs(box.scrollTop - el.offsetTop) <= 2, page: panel.page};
    }),
    v => v.measuredAbove && v.anchored && v.page === 150,
    {what: 'a página 150 ancorada após corrigir as alturas acima', timeout: 30000},
  );

  /* 3) goto para página ainda estimada: não rola enquanto a medida está
     presa; depois do release, mede, rola e pinta. */
  await page.evaluate(() => window.__progressivoPanel.goto(30));
  const beforeRelease = await page.evaluate(() => {
    const panel = window.__progressivoPanel;
    return {page: panel.page, top: panel.q('.pdf-viewport').scrollTop, top30: panel.pageEls[29].offsetTop};
  });
  assert.equal(beforeRelease.page, 30);
  assert.ok(Math.abs(beforeRelease.top - beforeRelease.top30) > 100, `goto não rolou com a medida presa (topo ${beforeRelease.top}, página 30 estimada em ${beforeRelease.top30})`);
  await page.evaluate(() => window.__releaseGate());
  await page.waitForFunction(() => document.querySelector('.pdf-page[data-page="30"][data-rendered] canvas'), undefined, {timeout: 30000});
  await pollUntil(
    () => page.evaluate(() => {
      const panel = window.__progressivoPanel;
      const box = panel.q('.pdf-viewport');
      return Math.abs(box.scrollTop - panel.pageEls[29].offsetTop) <= 2 && panel.page === 30;
    }),
    ok => ok === true,
    {what: 'o goto concluído na página 30 depois do release', timeout: 30000},
  );

  /* 4) Preenchimento completo: marca registrada e toda caixa medida. */
  await page.waitForFunction(() => performance.getEntriesByType('mark').some(m => m.name === 'summa:pdf-layout-completo'), undefined, {timeout: 60000});
  const complete = await page.evaluate(() => {
    const panel = window.__progressivoPanel;
    return {measured: panel.pageEls.filter(el => el._viewport).length};
  });
  assert.equal(complete.measured, 400, 'todas as páginas medidas ao fim do preenchimento');

  /* 5) Trocar de PDF no meio do preenchimento: outro doc de 120 páginas com
     porteira nas páginas >= 10; voltar ao primeiro não herda nada dele. */
  await page.evaluate(async outroPath => {
    const panel = window.__progressivoPanel;
    const select = panel.q('.pdf-select');
    select.value = outroPath;
    select.dispatchEvent(new Event('change', {bubbles: true}));
    // Porteira no doc novo, instalada na primeira leitura dele.
    const started = Date.now();
    while (panel.doc?.numPages !== 120 && Date.now() - started < 20000) await new Promise(r => setTimeout(r, 5)); // espera fixa: sondagem curta até o load trocar o documento
    const original = panel.doc.getPage.bind(panel.doc);
    let release;
    const gate = new Promise(resolve => {
      release = resolve;
    });
    window.__releaseOutro = () => {
      window.__outroOpen = true;
      release();
    };
    panel.doc.getPage = async n => {
      const result = await original(n);
      if (n >= 10 && !window.__outroOpen) await gate;
      return result;
    };
  }, outro);
  await page.waitForFunction(() => document.querySelectorAll('.pdf-page').length === 120 && window.__progressivoPanel.doc.numPages === 120, undefined, {timeout: 30000});
  await page.waitForFunction(() => document.querySelector('.pdf-page[data-page="1"][data-rendered] canvas'), undefined, {timeout: 30000});
  await page.evaluate(async firstPath => {
    const panel = window.__progressivoPanel;
    const select = panel.q('.pdf-select');
    select.value = firstPath;
    select.dispatchEvent(new Event('change', {bubbles: true}));
    window.__releaseOutro();
  }, file);
  await page.waitForFunction(() => window.__progressivoPanel.doc?.numPages === 400, undefined, {timeout: 30000});
  await page.waitForFunction(() => document.querySelector('.pdf-page[data-rendered] canvas'), undefined, {timeout: 30000});
  const swapped = await page.evaluate(() => ({pages: window.__progressivoPanel.pageEls.length, numPages: window.__progressivoPanel.doc.numPages}));
  assert.equal(swapped.pages, 400, 'o primeiro PDF refez as próprias caixas');
  assert.equal(swapped.numPages, 400);
  assert.deepEqual(pageErrors, [], `erros de página: ${pageErrors.join('; ')}`);
  console.log('PDF PROGRESSIVO PASSED: primeira pintura sem o layout inteiro, âncora mantida, goto sob demanda e troca de PDF no meio do preenchimento.');
});
