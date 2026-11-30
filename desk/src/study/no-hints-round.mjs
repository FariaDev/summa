// @ts-check
import {$, S, toast} from '../state.mjs';
import {t} from '../ui-text.mjs';
import {newSession} from '../course-conversations.mjs';

/** @typedef {{phase:string, questions:string[], pdf?:{path:string,name:string}, captures?:string[], grade?:{correct:boolean, feedback:string, errorKind:string}[]}} Round */
/** @type {Round|null} */
let round = null;
let scope = '', revision = 0;
const busy = new Set();
const msg = (key, args) => t(`exam.round.${key}`, args);
const identity = () => JSON.stringify([S.currentCourseId, S.currentSession]);

/** Whether ordinary tutor interaction is locally declined.
 * @returns {boolean}
 * @example if (roundLocked()) return;
 */
export function roundLocked() {
 return scope === identity() && round?.phase === 'Tentando';
}

/** Request a round action for the visible session.
 * @param {'view'|'open'|'generate'|'capture'|'submit'|'grade'|'abandon'} action
 * @example void roundAction('capture');
 */
export async function roundAction(action) {
 const key = identity(), changesRound = action !== 'view';
 if (busy.has(key) && (changesRound || key === scope)) return;
 if (changesRound) busy.add(key);
 const request = ++revision;
 if (key !== scope) {round = null; scope = key; paint();}
 try {
  const next = await window.desk.examRound(action);
  if (key !== identity() || request !== revision) return;
  round = next;
  paint();
 } catch (error) {
  if (request === revision && key === identity()) toast(error.message);
  return;
 } finally {
  if (changesRound) {
   busy.delete(key);
   if (key === identity() && request !== revision) void roundAction('view');
  }
 }
 if (action === 'submit' && round?.phase === 'Entregue' && !round.grade) await roundAction('grade');
}

/** Start an opt-in round in a fresh session.
 * @param {string} id
 * @example void startExamRound('p1');
 */
export async function startExamRound(id) {
 if (await newSession({roundExamId:id})) await roundAction('generate');
}

function button(label, run) {
 const node = document.createElement('button');
 node.type = 'button'; node.textContent = label; node.onclick = run;
 return node;
}

function paint() {
 const panel = $('#exam-round');
 if (!panel) return;
 const active = round;
 panel.replaceChildren();
 panel.hidden = !active || active.phase === 'Abandonada';
 window.dispatchEvent(new Event('desk-round-changed'));
 if (panel.hidden || !active) return;
 const add = (label, action) => panel.append(button(msg(label), () => void roundAction(action)));
 const status = document.createElement('p');
 status.textContent = msg(roundLocked() ? 'noHints' : 'delivered');
 panel.append(status);
 if (active.pdf) add('openPdf', 'open');
 if (roundLocked()) {
  if (!active.pdf) add('generate', 'generate');
  else {
   add('capture', 'capture');
   for (const capture of active.captures || []) {
    const image = document.createElement('img');
    image.src = capture;
    image.alt = msg('capture');
    image.width = 100;
    panel.append(image);
   }
   const submit = button(msg('submit'), () => void roundAction('submit'));
   submit.disabled = !active.captures?.length;
   panel.append(submit);
  }
  add('abandon', 'abandon');
 } else if (!active.grade) add('grade', 'grade');
 else active.grade.forEach((result, i) => {
  const row = document.createElement('p');
  row.textContent = `${i + 1}. ${result.feedback}`;
  if (!result.correct && active.pdf) {
   const item = {question:active.questions[i], difficulty:result.feedback, errorKind:result.errorKind};
   const ref = {name:active.pdf.name, path:active.pdf.path, page:1};
   row.append(' ', button(msg('review'), () => {
    const key = identity();
    import('../review.mjs').then(({openReviewDialog}) => {
     if (key === identity()) openReviewDialog({item, ref});
    }).catch(error => toast(error.message));
   }));
  }
  panel.append(row);
 });
}

window.addEventListener('desk-conversation-changed', () => void roundAction('view'));
window.addEventListener('desk-layout-ready', () => void roundAction('view'));
window.addEventListener('desk-language', paint);
