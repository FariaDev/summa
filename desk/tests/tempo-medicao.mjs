// Medição de tempo da partida e dos PDFs (#teto-tempo): sobe a Mesa real
// N vezes com PDFs sintéticos, lê as marcas do próprio app
// (`summa:*`, ver src/startup-marks.mjs e o main) e imprime uma linha JSON
// por medida. Com `--output`, grava o relatório completo (amostras +
// mediana/dispersão) e, ao lado, o `.jsonl` das amostras. Com `--check`,
// reprova quando a mediana passa do teto da plataforma em TETOS — o teto é
// a mediana medida na CI × a folga ao lado (justificativa em numeros.md da
// PR que fixou os valores).
//   node tests/tempo-medicao.mjs [--runs 5] [--output relatorio.json] [--check]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {_electron as electron} from '@playwright/test';
import {DESK,UNTHROTTLED_SWITCHES,deskEnv,tinyPdf} from './helpers.mjs';
import {multiPagePdf} from './synthetic-pdf.mjs';
import {closeApp} from './proc-tree.mjs';
import {primeHiddenFrames} from './frame-prime.mjs';

/* Teto por plataforma (ms) = mediana da CI × folga, arredondado para cima
   (rodada 48418499141, 5 subidas por plataforma; tabela completa na PR que
   fixou estes valores). A mediana de 5 absorve a 1ª subida fria do runner
   (sozinha ela passava de 2× a mediana em várias medidas), e as subidas
   mornas ficaram apertadas (máx/mediana ≤ 1,31): folga 2 nas medidas com
   essa dispersão morna e 2,5 nas curtas, onde um único soluço frio bateu
   5,9× a mediana (pdf-grande no Windows). Linux e Windows repetiram a
   referência na rodada seguinte (partida 1283/1535, dentro dos tetos).
   O macOS ficou SEM teto de propósito: entre duas rodadas sem mudança de
   código no app, a mediana da partida foi de 1271 para 2820 ms (×2,2) e
   todas as medidas acompanharam ~×2 — variância entre runners, não do
   app. Um teto que dispara por runner lento vira alarme ignorado; o macOS
   continua medindo e reportando (o relatório da CI guarda os números)
   para um teto honesto voltar quando a dispersão entre jobs permitir.
   O `pdf-grande` do Windows também ficou só medindo: entre jobs a mediana
   foi de 109 para 409 ms (layout→renderizada de 82 para ~380, com o
   doc→layout estável) — a pintura em software do runner varia mais que a
   folga, e o resto das medidas do Windows repetiu dentro de ×1,3.
   `partida-externa` também fica sem teto em toda plataforma: carrega a
   subida do Electron pelo driver de teste (dispersão até 3,28). */
const TETOS = {
  partida: {linux: 2210, win32: 2980},
  'pdf-pequeno-boot': {linux: 430, win32: 410},
  'pdf-grande': {linux: 180},
  'curso-troca': {linux: 240, win32: 260},
  'aba-troca': {linux: 210, win32: 200},
};

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i < 0) return fallback;
  assert.ok(process.argv[i + 1], `${name} exige um valor`);
  return process.argv[i + 1];
}
const runs = Number(arg('--runs', '5'));
assert.ok(Number.isInteger(runs) && runs >= 1 && runs <= 10, `--runs deve estar entre 1 e 10, recebi "${process.argv[process.argv.indexOf('--runs') + 1] || ''}"`);
const output = arg('--output', '');
const check = process.argv.includes('--check');

/** @param {number[]} values @returns {number} */
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/** @param {number[]} values @returns {{median: number, min: number, max: number, mean: number, spread: number}} */
function stats(values) {
  const med = median(values);
  return {
    median: med,
    min: Math.min(...values),
    max: Math.max(...values),
    mean: Math.round(values.reduce((sum, value) => sum + value, 0) / values.length),
    spread: med ? Math.round((Math.max(...values) / med) * 100) / 100 : 0,
  };
}

/** Lê marcas, recursos e navegação da página; epoch = timeOrigin + startTime. */
async function readMarks(page) {
  return page.evaluate(() => ({
    origin: performance.timeOrigin,
    marks: performance.getEntriesByType('mark').map(entry => ({name: entry.name, epochMs: Math.round(performance.timeOrigin + entry.startTime)})),
    resources: performance.getEntriesByType('resource')
      .map(entry => ({name: entry.name.split('/').pop().split('?')[0], durationMs: Math.round(entry.duration), startMs: Math.round(entry.startTime)}))
      .sort((a, b) => b.durationMs - a.durationMs)
      .slice(0, 12),
    navigation: performance.getEntriesByType('navigation')[0]
      ? {domContentLoadedMs: Math.round(performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd || 0), loadMs: Math.round(performance.getEntriesByType('navigation')[0].loadEventEnd || 0)}
      : null,
  }));
}

/**
 * @param {{name: string, epochMs: number}[]} marks
 * @param {string} name
 * @param {number} [afterEpoch]
 * @returns {{name: string, epochMs: number}|undefined}
 */
function firstMark(marks, name, afterEpoch = 0) {
  return marks.find(mark => mark.name === name && mark.epochMs >= afterEpoch);
}

/** @param {{name: string, epochMs: number}|undefined} from @param {{name: string, epochMs: number}|undefined} to @returns {number|null} */
function between(from, to) {
  return from && to && to.epochMs >= from.epochMs ? to.epochMs - from.epochMs : null;
}

/** Espera a N-ésima marca com o nome aparecer (contagem sobe a cada etapa). */
async function waitForMark(page, name, atLeast, timeoutMs = 90000) {
  await page.waitForFunction(
    ([markName, count]) => performance.getEntriesByType('mark').filter(entry => entry.name === markName).length >= count,
    [name, atLeast],
    {timeout: timeoutMs, polling: 50},
  );
}

/* A timeline tem buffer pequeno e os recursos do boot o ocupam: entre etapas
   o harness limpa marcas/medidas já lidas, senão a marca seguinte pode nem
   entrar na lista. As épocas não mudam (timeOrigin fica). */
async function clearMarks(page) {
  await page.evaluate(() => {
    performance.clearMarks();
    performance.clearMeasures();
  });
}

const samples = [];
/** @param {string} measure @param {number|null} ms @param {number} run @param {Record<string, number|null>} [breakdown] @param {unknown} [extra] */
function recordSample(measure, ms, run, breakdown = {}, extra = undefined) {
  if (ms == null) return;
  const sample = {type: 'summa-tempo-sample', run, measure, ms: Math.round(ms), platform: process.platform, breakdown: Object.fromEntries(Object.entries(breakdown).filter(([, value]) => value != null).map(([key, value]) => [key, Math.round(value)]))};
  if (extra !== undefined) sample.resourcesTop = extra;
  samples.push(sample);
  console.log(JSON.stringify(sample));
}

for (let run = 1; run <= runs; run++) {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-tempo-'));
  let app;
  try {
    const learning = path.join(runtime, 'learning');
    const courseA = path.join(learning, 'Courses', 'MedidaA');
    const courseB = path.join(learning, 'Courses', 'MedidaB');
    fs.mkdirSync(courseA, {recursive: true});
    fs.mkdirSync(courseB, {recursive: true});
    const pequeno = path.join(courseA, 'Pequeno.pdf');
    const reserva = path.join(courseA, 'Reserva.pdf');
    const grande = path.join(courseA, 'Grande.pdf');
    const outro = path.join(courseB, 'Outro.pdf');
    fs.writeFileSync(pequeno, tinyPdf('Documento pequeno de medicao', 1));
    fs.writeFileSync(reserva, tinyPdf('Documento reserva de medicao', 1));
    fs.writeFileSync(grande, multiPagePdf(80, n => `Pagina ${n} do documento grande de medicao`));
    fs.writeFileSync(outro, tinyPdf('Documento da outra materia', 1));
    fs.writeFileSync(path.join(runtime, 'config.json'), JSON.stringify({
      vaultPath: learning,
      courses: [{id: 'MedidaA', name: 'Medida A', path: courseA}, {id: 'MedidaB', name: 'Medida B', path: courseB}],
      desk: {pinnedExtensions: false, panels: [{label: 'Leitura', prefer: ['pequeno']}, {label: 'Apoio', prefer: ['reserva']}]},
    }));
    fs.writeFileSync(path.join(runtime, 'desk.json'), JSON.stringify({courseId: 'MedidaA', pdfs: [{path: pequeno, page: 1}, {path: reserva, page: 1}]}));

    const mainLog = path.join(runtime, 'tempo-main.jsonl');
    const startedAt = Date.now();
    app = await electron.launch({args: [...UNTHROTTLED_SWITCHES, path.join(DESK, 'main.cjs')], cwd: DESK, env: deskEnv(runtime, {SUMMA_TEMPO: '1', SUMMA_TEMPO_LOG: mainLog})});
    const page = await app.firstWindow({timeout: 30000});
    /* A janela de teste nasce escondida e, sem quadros, o compositor entrega
       ~1 BeginFrame/s: o rAF do leitor mediria o ritmo da janela, não o
       trabalho do PDF (foi o que a 1ª rodada de CI mostrou: ~2 s parados em
       layout→renderizada). O screencast do CDP alimenta os quadros como nos
       demais testes de janela (helpers.launchDesk). */
    await primeHiddenFrames(page).catch(() => {});
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await waitForMark(page, 'summa:interactive', 1);
    const partidaMs = Date.now() - startedAt;
    await waitForMark(page, 'summa:pdf-page-rendered', 1).catch(() => {});
    const afterBoot = await readMarks(page);
    const mainMarks = fs.existsSync(mainLog)
      ? fs.readFileSync(mainLog, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)).map(row => ({name: row.name, epochMs: row.epochMs}))
      : [];

    /* Partida: a do processo (main-boot → interativa, pelas marcas do app) é
       a medida do teto; a externa (lançamento do harness → interativa) fica
       como contexto, porque carrega o custo de subir o Electron pelo driver. */
    const interactive = firstMark(afterBoot.marks, 'summa:interactive');
    const mainBoot = firstMark(mainMarks, 'summa:main-boot');
    recordSample('partida-externa', partidaMs, run);
    recordSample('partida', between(mainBoot, interactive), run, {
      'main-boot->app-ready': between(mainBoot, firstMark(mainMarks, 'summa:app-ready')),
      'app-ready->window-created': between(firstMark(mainMarks, 'summa:app-ready'), firstMark(mainMarks, 'summa:window-created')),
      'window-created->renderer-loaded': between(firstMark(mainMarks, 'summa:window-created'), firstMark(mainMarks, 'summa:renderer-loaded')),
      'renderer-boot->init-data': between(firstMark(afterBoot.marks, 'summa:renderer-boot'), firstMark(afterBoot.marks, 'summa:init-data')),
      'init-data->interactive': between(firstMark(afterBoot.marks, 'summa:init-data'), interactive),
      'main-boot->interactive': between(mainBoot, interactive),
    }, afterBoot.resources);

    /* PDF pequeno na partida: do pedido (loadCourse do boot) à 1ª página pintada. */
    const bootRequest = firstMark(afterBoot.marks, 'summa:pdf-request');
    const bootRendered = firstMark(afterBoot.marks, 'summa:pdf-page-rendered', bootRequest?.epochMs || 0);
    recordSample('pdf-pequeno-boot', between(bootRequest, bootRendered), run, {
      'bytes-ou-cache': between(bootRequest, firstMark(afterBoot.marks, 'summa:pdf-bytes', bootRequest?.epochMs || 0)),
      'pdfjs-ou-cache': between(bootRequest, firstMark(afterBoot.marks, 'summa:pdfjs', bootRequest?.epochMs || 0)),
      'doc': between(firstMark(afterBoot.marks, 'summa:pdf-doc', bootRequest?.epochMs || 0), firstMark(afterBoot.marks, 'summa:pdf-layout', bootRequest?.epochMs || 0)),
      'layout->renderizada': between(firstMark(afterBoot.marks, 'summa:pdf-layout', bootRequest?.epochMs || 0), bootRendered),
    });

    /* PDF grande aberto depois da partida, pelo seletor do primeiro leitor. */
    await clearMarks(page);
    const renderedBefore = 0;
    const requestBefore = 0;
    await page.evaluate(targetPath => {
      const select = document.querySelector('.pdf-panel .pdf-select');
      if (!select) throw new Error('seletor do leitor não encontrado');
      select.value = targetPath;
      select.dispatchEvent(new Event('change', {bubbles: true}));
    }, grande).catch(error => {
      throw new Error(`não consegui pedir o PDF grande (${grande}): ${error.message}`);
    });
    await waitForMark(page, 'summa:pdf-request', requestBefore + 1);
    await waitForMark(page, 'summa:pdf-page-rendered', renderedBefore + 1);
    const afterGrande = await readMarks(page);
    const grandeRequest = afterGrande.marks.filter(mark => mark.name === 'summa:pdf-request')[requestBefore];
    const grandeRendered = afterGrande.marks.filter(mark => mark.name === 'summa:pdf-page-rendered')[renderedBefore];
    const at = (name) => firstMark(afterGrande.marks, name, grandeRequest?.epochMs || 0);
    recordSample('pdf-grande', between(grandeRequest, grandeRendered), run, {
      'bytes': between(grandeRequest, at('summa:pdf-bytes')),
      'pdfjs': between(grandeRequest, at('summa:pdfjs')),
      'doc->layout': between(at('summa:pdf-doc'), at('summa:pdf-layout')),
      'layout->renderizada': between(at('summa:pdf-layout'), grandeRendered),
    });

    /* Troca de matéria (clique na aba da matéria B): curso-request→ready.
       Troca de aba (voltar à A): tab-request→tab-ready, o caminho do clique. */
    const switchAndMeasure = async (targetId, measure, primary) => {
      await clearMarks(page);
      const readyBefore = 0;
      const tabReadyBefore = 0;
      /* A aba fica desabilitada enquanto o tutor conecta (na CI lenta o
         clique do Playwright estourava o prazo) e a janela escondida não
         passa na checagem de visibilidade: espera habilitar e clica por
         evaluate — a medida começa na marca do clique, não nesta espera. */
      await page.waitForFunction(id => {
        const button = document.querySelector(`#course-tabs button[data-id="${CSS.escape(id)}"]`);
        return !!button && !button.disabled && !button.classList.contains('active');
      }, targetId, {timeout: 90000, polling: 100});
      await page.evaluate(id => {
        const button = document.querySelector(`#course-tabs button[data-id="${CSS.escape(id)}"]`);
        if (!button) throw new Error(`aba ${id} não encontrada`);
        button.click();
      }, targetId);
      try {
        await waitForMark(page, 'summa:course-ready', readyBefore + 1, 30000);
      } catch (error) {
        const marks = (await readMarks(page).catch(() => null))?.marks.map(mark => mark.name) || [];
        const tabs = await page.evaluate(() => [...document.querySelectorAll('#course-tabs button')].map(button => ({id: button.dataset.id, active: button.classList.contains('active'), disabled: button.disabled}))).catch(() => []);
        throw new Error(`troca para ${targetId} sem marca de prontidão: ${error.message}; marcas: ${marks.join(',')}; abas: ${JSON.stringify(tabs)}; erros de página: ${pageErrors.join('; ')}`);
      }
      await waitForMark(page, 'summa:tab-ready', tabReadyBefore + 1, 30000).catch(() => {});
      const marks = (await readMarks(page)).marks;
      const courseRequest = marks.filter(mark => mark.name === 'summa:course-request').at(-1);
      const courseReady = marks.filter(mark => mark.name === 'summa:course-ready').at(-1);
      const tabRequest = marks.filter(mark => mark.name === 'summa:tab-request').at(-1);
      const tabReady = marks.filter(mark => mark.name === 'summa:tab-ready').at(-1);
      const loadStart = marks.filter(mark => mark.name === 'summa:loadcourse-start').at(-1);
      const pdfsDone = marks.filter(mark => mark.name === 'summa:loadcourse-pdfs-done').at(-1);
      recordSample(measure, primary === 'curso' ? between(courseRequest, courseReady) : between(tabRequest, tabReady), run, {
        'curso-request->ready': between(courseRequest, courseReady),
        'tab-request->ready': between(tabRequest, tabReady),
        'tab->course-request': between(tabRequest, courseRequest),
        'loadcourse-pdfs': between(loadStart, pdfsDone),
      });
    };
    await switchAndMeasure('MedidaB', 'curso-troca', 'curso');
    await switchAndMeasure('MedidaA', 'aba-troca', 'aba');

    assert.deepEqual(pageErrors, [], `erros de página durante a medição: ${pageErrors.join('; ')}`);
  } finally {
    await closeApp(app).catch(() => {});
    fs.rmSync(runtime, {recursive: true, force: true});
  }
}

const byMeasure = {};
for (const sample of samples) (byMeasure[sample.measure] ??= []).push(sample.ms);
const summary = {platform: process.platform, arch: process.arch, runs, samples: samples.length, measures: Object.fromEntries(Object.entries(byMeasure).map(([measure, values]) => [measure, stats(values)]))};
console.log(JSON.stringify({type: 'summa-tempo-summary', ...summary}));
if (output) {
  const outPath = path.resolve(output);
  fs.writeFileSync(outPath, JSON.stringify({samples, summary}, null, 2) + '\n');
  fs.writeFileSync(outPath.replace(/\.json$/, '.jsonl'), samples.map(sample => JSON.stringify(sample)).join('\n') + '\n');
}

if (check) {
  const failures = [];
  for (const [measure, byPlatform] of Object.entries(TETOS)) {
    const ceiling = byPlatform[process.platform];
    const measured = summary.measures[measure];
    if (!ceiling) continue;
    if (!measured) failures.push(`teto de tempo: medida "${measure}" não foi medida nesta rodada (plataforma ${process.platform}, teto ${ceiling} ms)`);
    else if (measured.median > ceiling) failures.push(`teto de tempo estourado: medida "${measure}" mediana ${measured.median} ms > teto ${ceiling} ms (${process.platform}; mínimo ${measured.min} ms, máximo ${measured.max} ms em ${runs} rodadas)`);
  }
  assert.deepEqual(failures, [], failures.join('\n'));
  console.log(JSON.stringify({type: 'summa-tempo-check', ok: true, ceilings: Object.fromEntries(Object.entries(TETOS).map(([measure, byPlatform]) => [measure, byPlatform[process.platform] || null]))}));
}
