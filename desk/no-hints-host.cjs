// @ts-check
'use strict';
const path = require('node:path');
const {createHash} = require('node:crypto');
const {readJson, atomicWrite} = require('./json-file.cjs');
const material = require('./material-pdf.cjs');
const {materialDirectory} = require('./src/study-data/course-materials.cjs');
const {examOfferDays, sanitizeStudyPlan} = require('./src/study/study-plan.mjs');
const {isoOfDay, localDayOf} = require('./src/study/study-stats-range.mjs');
const {askRoundTutor} = require('./no-hints-tutor.cjs');
const core = require('./src/generated/rodadasemdicas.core.js').default;
const {maxImages} = require('./src/generated/attachments.core.js').default;

/** Create the course/session-scoped round host; only this host handles the key.
 * @param {{registrar:import('./types/host-deps').IpcRegistrar, runtime:string, current:Function, capture:Function, promptImages:Function,
 *   worker:Function, allowSender:Function, grant:Function, openPdf:Function, t:Function, language:Function, captureAvailable:()=>boolean,
 *   ask?:typeof askRoundTutor, savePdf?:typeof material.savePdf}} deps
 * @example const rounds = createNoHintsHost(deps); rounds.register();
 */
function createNoHintsHost({registrar, runtime, current, capture, promptImages, worker, allowSender, grant, openPdf, t, language, captureAvailable, ask = askRoundTutor, savePdf = material.savePdf}) {
 const pending = new Set();
 const file = ({course, session}) => path.join(runtime, 'exam-rounds', createHash('sha256').update(JSON.stringify([course.id, path.basename(session)])).digest('hex') + '.json');
 const read = scope => scope?.course && scope.session ? readJson(file(scope)) : null;
 const write = (scope, record) => atomicWrite(file(scope), JSON.stringify(record));
 const attempt = record => ({$: `Rodada.${record.phase}`});
 const same = scope => {
  const now = current();
  return now.course?.id === scope.course.id && now.session === scope.session;
 };
 const error = key => Error(t(`exam.round.${key}`));

 function eligible(examId) {
  const scope = current();
  const exam = sanitizeStudyPlan(scope.plan).exams.find(entry => entry.id === examId);
  const days = exam ? examOfferDays(exam, isoOfDay(localDayOf(new Date()))) : null;
  if (!scope.course || !exam || days === null || days > 7) throw error('unavailable');
  if (!captureAvailable()) throw error('captureUnavailable');
  return exam;
 }

 function start(exam) {
  write(current(), {phase: 'Tentando', exam});
 }

 function view(scope) {
  const record = read(scope);
  if (!record) return null;
  if (record.pdf) grant(record.pdf.path);
  return {phase:record.phase, exam:record.exam, pdf:record.pdf, captures:record.captures,
   questions:record.questions, grade:core.gabaritoPermitido(attempt(record)) ? record.grade : undefined};
 }

 function locked() {
  const record = read(current());
  return !!record && core.recusaMensagem(attempt(record));
 }

 function register() {
  registrar.handle('exam-round', async (event, action) => {
   if (!allowSender(event)) throw error('unavailable');
   const scope = current(), record = read(scope);
   if (!record || action === 'view') return view(scope);
   if (pending.has(scope.session)) throw error('busy');
   pending.add(scope.session);
   const commit = next => write(scope, next);
   const run = (stage, context, images = /** @type {any[]} */ ([])) => ask({runtime, worker, language:language(), stage, context, images, count:record.questions?.length || 0});
   try {
    if (action === 'open' && record.pdf) {
     await openPdf(record.pdf.path);
    } else if (action === 'generate' && record.phase === 'Tentando' && !record.pdf) {
     const questions = await run('questions', {subject:scope.course.name, exam:record.exam.name});
     const markdown = questions.map((question, i) => `## Questão ${i + 1}\n\n${question}`).join('\n\n');
     if (!same(scope)) throw error('unavailable');
     const title = t('exam.round.pdfTitle', {exam:record.exam.name});
     const pdf = await savePdf({dir:materialDirectory(scope.course), stem:material.sanitizeStem(title), title, markdown, model:'simulado', context:scope.course.name});
     commit({...record, questions, pdf:{path:pdf.path, name:pdf.name}});
    } else if (action === 'capture' && record.phase === 'Tentando' && record.pdf) {
     if (!captureAvailable()) throw error('captureUnavailable');
     const shot = await capture();
     if (!same(scope)) throw error('unavailable');
     if (!shot?.dataUrl) throw error('captureMissing');
     const captures = [...(record.captures || []), shot.dataUrl];
     if (captures.length > maxImages()) throw Error(t('pdf.attach.max', {max:maxImages()}));
     if (promptImages(captures).length !== captures.length) throw error('captureMissing');
     commit({...record, captures});
    } else if (action === 'abandon' && record.phase === 'Tentando') {
     commit({phase:'Abandonada', exam:record.exam});
    } else if (action === 'submit' && record.phase === 'Tentando') {
     const captures = record.captures || [];
     const next = core.entregar(attempt(record), !!(record.pdf && captures.length && promptImages(captures).length === captures.length));
     if (!core.gabaritoPermitido(next)) throw error('captureMissing');
     commit({...record, phase:'Entregue'});
    } else if (action === 'grade' && core.gabaritoPermitido(attempt(record)) && !record.grade) {
     const key = record.key || await run('key', {questions:record.questions});
     if (!record.key) commit({...record, key});
     const grade = await run('grade', {questions:record.questions, key}, promptImages(record.captures));
     commit({...record, key, grade});
    }
    return same(scope) ? view(scope) : null;
   } finally {pending.delete(scope.session);}
  });
 }
 return {eligible, start, locked, register};
}

module.exports = {createNoHintsHost};
