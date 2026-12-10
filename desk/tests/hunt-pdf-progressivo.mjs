// Primeira pintura progressiva (#835): com o `getPage` das páginas 20-40
// preso numa porteira, o leitor restaurou a página 150, pintou e ancorou
// nela; goto sob demanda espera a medida, zoom no meio da medida libera o
// goto (null do medidor velho), o preenchimento completa o layout, e
// trocar de PDF no meio do preenchimento não deixa resíduo do anterior.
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
  await pollUntil(
    () => page.evaluate(() => !!document.querySelector('.pdf-page[data-page="150"][data-rendered] canvas')),
    ok => ok === true,
    {what: 'a página 150 pintada', timeout: 30000},
  );
  await pollUntil(
    () => page.evaluate(() => window.__waitingGate === true),
    ok => ok === true,
    {what: 'a porteira do getPage segurando o preenchimento', timeout: 30000},
  );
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

  /* 3) Segunda porteira (60-70) e goto sob demanda: com a porteira 20-40
     ainda fechada, o goto(65) fica pendente na medida; abrindo a 20-40, o
     preenchimento avança e trava na 60-70, e o goto(58) — medido mas ainda
     não aplicado — mede, rola e pinta. */
  await page.evaluate(() => {
    const panel = window.__progressivoPanel;
    const original = panel.doc.getPage.bind(panel.doc);
    let release;
    const gate = new Promise(resolve => {
      release = resolve;
    });
    window.__releaseGate65 = () => {
      window.__gate65Open = true;
      release();
    };
    panel.doc.getPage = async n => {
      const result = await original(n);
      if (n >= 60 && n <= 70 && !window.__gate65Open) await gate;
      return result;
    };
    panel.goto(65);
  });
  await pollUntil(
    () => page.evaluate(() => window.__progressivoPanel._gotoPending),
    v => v === 65,
    {what: 'goto 65 pendente na medida presa', timeout: 30000},
  );
  await page.evaluate(() => {
    window.__origRaf = window.requestAnimationFrame;
    window.__rafQueue = [];
    window.requestAnimationFrame = cb => {
      window.__rafQueue.push(cb);
      return window.__rafQueue.length;
    };
  });
  await page.evaluate(() => window.__releaseGate());
  await pollUntil(
    () => page.evaluate(() => window.__progressivoPanel._layingOut),
    ok => ok === true,
    {what: 'preenchimento aplicando com _layingOut aceso', timeout: 30000},
  );
  // Rolagem da pessoa de verdade (escrita no scrollTop, sem evento sintético
  // nem zerar a testemunha na mão): o evento real cancela o goto mesmo com
  // `_layingOut` aceso — e esperá-lo aqui garante que nenhum evento de
  // compensação atrasado caia depois do próximo goto.
  await page.evaluate(() => {
    const box = window.__progressivoPanel.q('.pdf-viewport');
    box.scrollTop += 500;
  });
  await pollUntil(
    () => page.evaluate(() => window.__progressivoPanel._gotoPending),
    v => v === null,
    {what: 'rolagem da pessoa no meio do preenchimento cancela o goto', timeout: 30000},
  );
  await page.evaluate(() => {
    window.requestAnimationFrame = window.__origRaf;
    for (const cb of window.__rafQueue.splice(0)) cb();
    window.__progressivoPanel.goto(65);
  });
  await pollUntil(
    () => page.evaluate(() => window.__progressivoPanel._gotoPending),
    v => v === 65,
    {what: 'goto 65 pendente de novo após a rolagem cancelada', timeout: 30000},
  );
  await pollUntil(
    () => page.evaluate(() => {
      const panel = window.__progressivoPanel;
      return {measured56: !!panel.pageEls[55]._viewport, pending: panel._gotoPending};
    }),
    v => v.measured56 && v.pending === 65,
    {what: 'preenchimento até a página 56 com o goto 65 ainda pendente', timeout: 30000},
  );
  await page.evaluate(() => window.__progressivoPanel.goto(58));
  await pollUntil(
    () => page.evaluate(() => !!document.querySelector('.pdf-page[data-page="58"][data-rendered] canvas')),
    ok => ok === true,
    {what: 'a página 58 pintada', timeout: 30000},
  );
  await pollUntil(
    () => page.evaluate(() => {
      const panel = window.__progressivoPanel;
      const box = panel.q('.pdf-viewport');
      return Math.abs(box.scrollTop - panel.pageEls[57].offsetTop) <= 2 && panel.page === 58;
    }),
    ok => ok === true,
    {what: 'o goto 58 concluído sob demanda', timeout: 30000},
  );

  /* 4) Zoom no meio da medida de um goto: o medidor velho devolve null e o
     goto não rola nem fica pendente para sempre; a rolagem manual volta a
     valer depois (achado da revisão da #891). */
  await page.evaluate(() => {
    const panel = window.__progressivoPanel;
    window.__oldLayout = panel._layout;
    window.__top65Before = panel.pageEls[64].offsetTop;
    window.__scrollTos = [];
    const box = panel.q('.pdf-viewport');
    const originalScrollTo = box.scrollTo.bind(box);
    box.scrollTo = (...args) => {
      window.__scrollTos.push({seq: panel._renderSeq, top: args[0]?.top});
      return originalScrollTo(...args);
    };
    panel.goto(65);
  });
  await pollUntil(
    () => page.evaluate(() => window.__progressivoPanel._gotoPending),
    v => v === 65,
    {what: 'goto 65 pendente de novo', timeout: 30000},
  );
  await page.evaluate(() => window.__progressivoPanel.nudgeZoom(0.2));
  await pollUntil(
    () => page.evaluate(() => window.__progressivoPanel._layout !== window.__oldLayout),
    ok => ok === true,
    {what: 'o render do zoom instalado', timeout: 30000},
  );
  await page.evaluate(() => {
    window.__seqAfterZoom = window.__progressivoPanel._renderSeq;
  });
  await page.evaluate(() => window.__releaseGate65());
  await pollUntil(
    () => page.evaluate(() => {
      const panel = window.__progressivoPanel;
      return {pending: panel._gotoPending, measured: panel.pageEls.filter(el => el._viewport).length};
    }),
    v => v.pending === null && v.measured === 400,
    {what: 'goto superseded liberado e layout refeito após o zoom', timeout: 60000},
  );
  const scrollAfterZoom = await page.evaluate(() => {
    return window.__scrollTos.filter(entry => entry.seq === window.__seqAfterZoom && Math.abs(entry.top - window.__top65Before) <= 2);
  });
  assert.deepEqual(scrollAfterZoom, [], 'goto superseded não rola depois do zoom');
  await page.evaluate(() => {
    const panel = window.__progressivoPanel;
    const box = panel.q('.pdf-viewport');
    box.scrollTop = panel.pageEls[9].offsetTop;
    box.dispatchEvent(new Event('scroll'));
  });
  await pollUntil(
    () => page.evaluate(() => window.__progressivoPanel.page),
    v => v === 10,
    {what: 'página recalculada da rolagem manual', timeout: 30000},
  );

  /* 5) Preenchimento completo: marca registrada e toda caixa medida. */
  await pollUntil(
    () => page.evaluate(() => performance.getEntriesByType('mark').some(m => m.name === 'summa:pdf-layout-completo')),
    ok => ok === true,
    {what: 'a marca de layout completo', timeout: 60000},
  );
  const complete = await page.evaluate(() => {
    const panel = window.__progressivoPanel;
    return {measured: panel.pageEls.filter(el => el._viewport).length};
  });
  assert.equal(complete.measured, 400, 'todas as páginas medidas ao fim do preenchimento');

  /* 6) Trocar de PDF no meio do preenchimento: outro doc de 120 páginas com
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
  await pollUntil(
    () => page.evaluate(() => {
      const panel = window.__progressivoPanel;
      return {els: panel.pageEls.length, numPages: panel.doc?.numPages ?? null, dom: document.querySelectorAll('.pdf-page').length};
    }),
    v => v.els === 120 && v.numPages === 120,
    {what: 'o outro PDF montado com 120 páginas', timeout: 60000},
  );
  await pollUntil(
    () => page.evaluate(() => {
      const panel = window.__progressivoPanel;
      const first = panel.pageEls[0];
      return {
        rendered1: !!first?.hasAttribute('data-rendered') && !!first.querySelector('canvas'),
        page: panel.page,
        scrollTop: panel.q('.pdf-viewport')?.scrollTop ?? null,
      };
    }),
    v => v.rendered1 === true,
    {what: 'a página 1 do outro PDF pintada', timeout: 60000},
  );
  await page.evaluate(async firstPath => {
    const panel = window.__progressivoPanel;
    const select = panel.q('.pdf-select');
    select.value = firstPath;
    select.dispatchEvent(new Event('change', {bubbles: true}));
    window.__releaseOutro();
  }, file);
  await pollUntil(
    () => page.evaluate(() => window.__progressivoPanel.doc?.numPages === 400),
    ok => ok === true,
    {what: 'o primeiro PDF de volta', timeout: 60000},
  );
  await pollUntil(
    () => page.evaluate(() => window.__progressivoPanel.pageEls.some(el => el.hasAttribute('data-rendered') && el.querySelector('canvas'))),
    ok => ok === true,
    {what: 'página pintada após a volta', timeout: 60000},
  );
  const swapped = await page.evaluate(() => ({pages: window.__progressivoPanel.pageEls.length, numPages: window.__progressivoPanel.doc.numPages}));
  assert.equal(swapped.pages, 400, 'o primeiro PDF refez as próprias caixas');
  assert.equal(swapped.numPages, 400);
  assert.deepEqual(pageErrors, [], `erros de página: ${pageErrors.join('; ')}`);
  console.log('PDF PROGRESSIVO PASSED: primeira pintura sem o layout inteiro, âncora mantida, goto sob demanda e troca de PDF no meio do preenchimento.');
});
