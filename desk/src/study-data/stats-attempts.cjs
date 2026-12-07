// @ts-check
'use strict';

/* Tentativas do Conferir nas Estatísticas (rodada 4). Uma tentativa é uma
   pergunta ACEITA que levou ao menos uma captura do Conferir (imagem com
   `capturedAt`, a proveniência que o `pending.cjs` guarda). O exercício é o que
   estava ativo na hora da captura. A Summa não sabe se a resolução estava
   certa: o que ela mostra é onde você mais voltou a conferir. */

const MAX_EXERCISE = 120;

/**
 * O que a pergunta leva do Conferir: `{attempt: 1, exercise?}` ou nada.
 * @param {unknown} images imagens do envio (`payload.images`)
 * @returns {{attempt?: number, exercise?: string}}
 * @example attemptOf([{dataUrl: 'data:…', capturedAt: 1, exercise: 'Lista 3 · Q5'}]) // {attempt: 1, exercise: 'Lista 3 · Q5'}
 */
function attemptOf(images) {
  const captures = (Array.isArray(images) ? images : [])
    .filter((image) => image && typeof image === 'object' && Number(image.capturedAt) > 0);
  if (!captures.length) return {};
  return cleanAttempt({attempt: 1, exercise: captures.map((image) => image.exercise).find((one) => typeof one === 'string' && one.trim())});
}

/**
 * Saneia o registro gravado ou recebido: só `attempt: 1` e o exercício aparado.
 * @param {any} raw
 * @returns {{attempt?: number, exercise?: string}}
 * @example cleanAttempt({attempt: true, exercise: '  Q5 '}) // {attempt: 1, exercise: 'Q5'}
 */
function cleanAttempt(raw) {
  if (!raw || (raw.attempt !== 1 && raw.attempt !== true)) return {};
  const exercise = typeof raw.exercise === 'string' ? raw.exercise.trim().slice(0, MAX_EXERCISE) : '';
  return exercise ? {attempt: 1, exercise} : {attempt: 1};
}

/**
 * Soma as tentativas das perguntas que `keep` aceita: total, por matéria e os
 * exercícios com duas ou mais, do mais tentado ao menos.
 * @param {Array<{courseId: string, attempt?: number, exercise?: string}>} prompts
 * @param {(prompt: any) => boolean} keep
 * @param {number} [top]
 * @returns {{total: number, byCourse: Map<string, number>, exercises: Array<{courseId: string, exercise: string, attempts: number}>}}
 * @example summarizeAttempts(store.prompts, (p) => p.day >= start).exercises
 */
function summarizeAttempts(prompts, keep, top = 3) {
  const byCourse = new Map();
  const byExercise = new Map();
  let total = 0;
  for (const prompt of prompts) {
    if (prompt.attempt !== 1 || !keep(prompt)) continue;
    total += 1;
    byCourse.set(prompt.courseId, (byCourse.get(prompt.courseId) || 0) + 1);
    if (!prompt.exercise) continue;
    const key = `${prompt.courseId}\u0000${prompt.exercise}`;
    const entry = byExercise.get(key) || {courseId: prompt.courseId, exercise: prompt.exercise, attempts: 0};
    entry.attempts += 1;
    byExercise.set(key, entry);
  }
  const exercises = [...byExercise.values()]
    .filter((entry) => entry.attempts >= 2)
    .sort((a, b) => (b.attempts - a.attempts) || a.exercise.localeCompare(b.exercise))
    .slice(0, top);
  return {total, byCourse, exercises};
}

module.exports = {attemptOf, cleanAttempt, summarizeAttempts};
