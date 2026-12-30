// @ts-check
/* Paridade de relógio das Estatísticas: a MESMA semente congelada
   (`study-stats.json` idêntico) com o MESMO instante deve devolver o
   mesmo resumo calculado dos dois lados — fiel (`statistics.cjs`
   vendorizado, `summary` com `now` congelado) e porte
   (`estudo-shim.mjs`, `agora` congelado). Sem o congelamento os
   batimentos somam tempo vivo diferente por lado (a recaptura da
   altura-linha saiu com "2 min" × "menos de 1 min"); o caso de
   sensibilidade abaixo prova que este teste pega essa divergência. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosEstudo} from '../casca-real/estudo-shim.mjs';
import studystatsCore from '../casca-real/src/generated/studystats.core.js';
import {
  INSTANTE_CONGELADO_MS, montarStoreStatsCongelado, textoStoreStatsCongelado,
} from '../scripts/semente-estado-travado.mjs';
import {extrairTextosDeTempo} from '../scripts/estrutural.mjs';

const estatisticasFiel = createRequire(import.meta.url)('../casca-real/src/study-data/statistics.cjs');
const CURSO_ID = 'curso-b1';

/** Dia local do núcleo, como os dois lados calculam (`dayNumber`). */
function diaDoInstante(ms) {
  const desloc = new Date(ms).getTimezoneOffset();
  return Number(studystatsCore.dayNumber(Math.floor(ms / 1000), Math.abs(desloc), desloc > 0));
}

/** Porte com a loja em memória servindo `texto` e o relógio dado. */
function porteComRelogio(texto, agora) {
  const loja = new Map([['study-stats.json', texto]]);
  const invoke = async (comando, args = {}) => {
    if (comando === 'casca_estudo_ler') return loja.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { loja.set(args.nome, args.texto); return null; }
    throw new Error(`invoke fake sem dono: ${comando}`);
  };
  const criado = criarMetodosEstudo({
    invoke, nucleos,
    /* Sem `textoBend`: o host fiel devolve os tokens do núcleo e o
       renderer traduz; a comparação é no token, igual dos dois lados. */
    ajudantes: {},
    agora,
    sementeDeProva: () => false,
    cursoAtual: () => ({id: CURSO_ID, name: 'Estudo (B.1)'}),
    sessaoAtual: () => ({sessionId: 'sessao-teste', conversationId: 'sessao-teste'}),
    planoAtual: () => ({tasks: [], notes: '', exams: [], examDismissedOn: ''}),
    pdfPartida: () => '',
    coletarTutor: async () => '{}',
    caminhosAutorizados: () => [],
    livrosIds: async () => [],
  });
  return {metodos: criado.metodos, loja};
}

/** Resumo da fiel sobre um runtime temporário com a semente gravada. */
function resumoFiel(texto, agoraMs) {
  const dir = mkdtempSync(path.join(tmpdir(), 'relogio-fiel-'));
  try {
    writeFileSync(path.join(dir, 'study-stats.json'), texto);
    return estatisticasFiel.summary(dir, {now: agoraMs, period: '7', courseId: CURSO_ID});
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
}

test('semente congelada é determinística e ancorada no instante', () => {
  const a = montarStoreStatsCongelado();
  const b = montarStoreStatsCongelado();
  assert.deepEqual(a, b);
  assert.equal(textoStoreStatsCongelado(), textoStoreStatsCongelado());
  const dias = Object.keys(a.activity).map(Number).sort((x, y) => x - y);
  const hoje = diaDoInstante(INSTANTE_CONGELADO_MS);
  assert.deepEqual(dias, [hoje - 5, hoje - 4, hoje - 3, hoje - 2, hoje - 1, hoje]);
  assert.equal(a.meta.frozen, true);
  /* Régua zerada: o primeiro batimento de cada lado conta 0 mesmo se
     disparar antes do relógio congelar (fiel exige régua > 0; porte
     idem) — o estado exibido não depende da corrida de boot. */
  assert.equal(a.meta.beats[CURSO_ID], 0);
  assert.deepEqual(
    {running: a.meta.timer.running, seconds: a.meta.timer.seconds, courseId: a.meta.timer.courseId},
    {running: true, seconds: 120, courseId: CURSO_ID});
  assert.equal(a.meta.timer.startedAt, INSTANTE_CONGELADO_MS - 120000);
  assert.equal(ajudantes ? a.prompts.length : 0, 4);
});

test('com o relógio congelado igual, fiel e porte calculam o mesmo resumo', async () => {
  const texto = textoStoreStatsCongelado();
  const fiel = resumoFiel(texto, INSTANTE_CONGELADO_MS);
  const {metodos} = porteComRelogio(texto, () => INSTANTE_CONGELADO_MS);
  const porte = await metodos.studyStatsSummary({courseId: CURSO_ID});
  assert.deepEqual(porte.labels, fiel.labels);
  assert.deepEqual(porte.periodLabel, fiel.periodLabel);
  assert.equal(porte.today, fiel.today);
  assert.deepEqual(
    {inicio: porte.windowStart, fim: porte.windowEnd},
    {inicio: fiel.windowStart, fim: fiel.windowEnd});
  const serie = (r) => r.series.map((d) => ({
    day: d.day, weekday: d.weekday, seconds: d.seconds, secondsLabel: d.secondsLabel, minutes: d.minutes,
  }));
  assert.deepEqual(serie(porte), serie(fiel));
  const totais = (r) => ({
    seconds: r.totals.seconds, sessions: r.totals.sessions,
    prompts: r.totals.prompts, attempts: r.totals.attempts,
  });
  assert.deepEqual(totais(porte), totais(fiel));
  const curso = (r) => ({
    courseId: r.courses[0].courseId, seconds: r.courses[0].seconds,
    secondsLabel: r.courses[0].secondsLabel, sessions: r.courses[0].sessions,
    prompts: r.courses[0].prompts, attempts: r.courses[0].attempts,
  });
  assert.deepEqual(curso(porte), curso(fiel));
  const timer = (r) => ({
    seconds: r.timer.seconds, label: r.timer.label,
    running: r.timer.running, courseId: r.timer.courseId,
  });
  assert.deepEqual(timer(porte), timer(fiel));
  /* Os textos de tempo que o diálogo mostra saem iguais dos dois
     cálculos (tokens crus de um lado, traduzidos no outro — aqui os
     dois no token porque o porte de teste não traduz). */
  assert.equal(timer(porte).seconds, 120);
});

test('sem congelar, o tempo vivo diverge (o teste pega a recaptura inválida)', async () => {
  const texto = textoStoreStatsCongelado();
  let relogio = INSTANTE_CONGELADO_MS;
  const {metodos, loja} = porteComRelogio(texto, () => relogio);
  /* A loja da semente está congelada; o boot real manda `show`, que a
     descongela (`statistics.cjs:483-499`). Sem ele a fiel não conta nada. */
  await metodos.studyStatsEvent({kind: 'show'});
  /* Batimentos avançando o relógio como o fluxo real sem congelar:
     cada um soma o intervalo ao timer e ao balde de hoje. */
  for (let i = 0; i < 4; i++) {
    await metodos.studyStatsEvent({kind: 'activity', courseId: CURSO_ID, visible: true});
    relogio += 30000;
  }
  const avancado = await metodos.studyStatsSummary({courseId: CURSO_ID});
  const congelado = resumoFiel(texto, INSTANTE_CONGELADO_MS);
  assert.equal(congelado.timer.seconds, 120);
  /* 120 + 3×30: o primeiro batimento só firma a régua (conta 0). */
  assert.equal(avancado.timer.seconds, 210);
  assert.notEqual(avancado.timer.label, congelado.timer.label);
  assert.notEqual(avancado.totals.seconds, congelado.totals.seconds);
  assert.equal(typeof loja.get('study-stats.json'), 'string');
  /* E a janela anda com o relógio: 8 dias depois os baldes saem dela. */
  const depois = resumoFiel(texto, INSTANTE_CONGELADO_MS + 8 * 24 * 60 * 60 * 1000);
  assert.equal(depois.totals.seconds, 0);
  assert.notEqual(depois.labels.active, congelado.labels.active);
});

test('extrairTextosDeTempo recolhe só os textos de duração/estatística', () => {
  const linhas = [
    {texto: '2 min de estudo', attrs: {}},
    {texto: 'Contando agora · 2 min neste bloco', attrs: {title: 'seg (14/12) · 2 min'}},
    {texto: 'Estudo (B.1)', attrs: {}},
    {texto: '', attrs: {'aria-label': 'Tempo de estudo por dia, em minutos: 7 dias, total de 2 minutos.'}},
    {texto: 'nenhuma pergunta ao tutor · melhor dia: segunda, 2 min', attrs: {}},
  ];
  const textos = extrairTextosDeTempo(linhas);
  assert.ok(textos.includes('2 min de estudo'));
  assert.ok(textos.includes('Contando agora · 2 min neste bloco'));
  assert.ok(textos.includes('seg (14/12) · 2 min'));
  assert.ok(textos.some((t) => t.includes('total de 2 minutos')));
  assert.ok(textos.some((t) => t.includes('melhor dia: segunda, 2 min')));
  assert.ok(!textos.some((t) => t.includes('Estudo (B.1)')));
});
