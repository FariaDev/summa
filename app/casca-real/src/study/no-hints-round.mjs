// @ts-check
import {$, S, toast} from '../state.mjs';
import {icon} from '../../icons.mjs';
import {t, text} from '../ui-text.mjs';
import {newSession} from '../course-conversations.mjs';
import {openRef} from '../nav-loader.mjs';
import {paintMathText} from '../math-text.mjs';
import {penCheck} from '../hand-drawn.mjs';

/* A rodada sem dicas ocupa a coluna do tutor: enquanto a pessoa tenta, só o
   relógio, as páginas enviadas e as duas saídas. A correção chega inteira
   depois da entrega (`rodadasemdicas`), e daí a conversa volta. */

/** @typedef {{phase:string, questions:string[], startedAt?:number, deliveredAt?:number, pdf?:{path:string,name:string}, captures?:string[], timing?:{at:number, current:number, times:number[]}, grade?:{correct:boolean, feedback:string, errorKind:string}[]}} Round */
/** @type {Round|null} */
let round = null;
let scope = '', revision = 0;
/** Depois da entrega: a conversa no lugar da correção. */
let talking = false;
/** Quando a correção chegou: os vistos se desenham só nessa hora. */
let gradedAt = 0;
/** Por que o simulado não saiu, até a próxima tentativa. @type {{key:string, text:string}|null} */
let failure = null;
/** @type {ReturnType<typeof setInterval>|undefined} */
let ticking;
const busy = new Set();
/** O toque numa questão que ainda está sendo gravado. @type {Promise<void>|null} */
let marking = null;
/** Refaz relógio e fileira no lugar, sem trocar os nós: quem está com o foco fica com ele. */
let drawTiming = () => {};
const CLOCK_STORE = 'mesa.roundClock';
let clockShown = true;
try { clockShown = localStorage.getItem(CLOCK_STORE) !== '0'; } catch {}
const PAGE_LIMIT = 4;
/** @param {string} key @param {Record<string, string|number>} [args] */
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
 * @param {'view'|'open'|'generate'|'capture'|'remove'|'submit'|'grade'|'abandon'} action
 * @param {number} [page] a página que sai, em `remove`
 * @example void roundAction('capture');
 */
export async function roundAction(action, page) {
 const key = identity(), changesRound = action !== 'view';
 /* O host recusa duas ações juntas; Entregar logo depois de tocar num número espera a marca. */
 while (marking && changesRound) await marking;
 if (key !== identity()) return;
 if (busy.has(key) && (changesRound || key === scope)) return;
 if (changesRound) busy.add(key);
 if (changesRound) failure = null;
 const request = ++revision;
 if (key !== scope) {round = null; talking = false; scope = key;}
 paint();
 try {
  const next = await window.desk.examRound(action, page);
  if (key !== identity() || request !== revision) return;
  if (action === 'grade' && next?.grade) gradedAt = Date.now();
  round = next;
 } catch (error) {
  if (request === revision && key === identity()) {
   /* Sem simulado, a frase fica no painel da prova; o aviso sumia por cima da conversa. */
   if (round && !round.pdf) failure = {key, text: text(error.message)};
   else toast(error.message);
  }
  return;
 } finally {
  if (changesRound) {
   busy.delete(key);
   if (key === identity() && request !== revision) void roundAction('view');
  }
  if (key === identity() && request === revision) paint();
 }
 if ((action === 'generate' || action === 'open') && round?.pdf) await showExam(round.pdf);
 if (action === 'submit' && round?.phase === 'Entregue' && !round.grade) await roundAction('grade');
}

/** Diz em que questão a pessoa está; na que já conta, para. @param {number} question de 1 ao total */
function markQuestion(question) {
 const key = identity();
 const turn = (marking || Promise.resolve()).then(() => sendMark(question, key)).finally(() => {
  if (marking === turn) marking = null;
 });
 marking = turn;
}

/** @param {number} question @param {string} key */
async function sendMark(question, key) {
 if (key !== identity() || key !== scope || busy.has(key)) return;
 const request = ++revision;
 try {
  const next = await window.desk.examRound('mark', question);
  if (key !== identity()) return;
  if (request !== revision) {void roundAction('view'); return;}
  round = next;
  if (roundLocked()) drawTiming();
  else paint();
 } catch (error) {
  if (key === identity()) toast(error.message);
 }
}

/** O simulado abre na folha, em aba própria; recém-criado, ele ainda não está na lista da matéria. @param {{path:string,name:string}} pdf */
async function showExam({path, name}) {
 if (!S.library.some((/** @type {{path:string}} */ item) => item.path === path)) {
  S.library.push({name, path, folder: ''});
  S.panels.forEach((/** @type {{populate: () => void}} */ panel) => panel.populate());
 }
 await openRef(name, 1, path);
}

/** Start an opt-in round in a fresh session.
 * @param {string} id
 * @example void startExamRound('p1');
 */
export async function startExamRound(id) {
 if (await newSession({roundExamId:id})) await roundAction('generate');
}

/**
 * O tempo da rodada; com `spoken`, por extenso ("47 min 50 s").
 * @param {number} ms @param {boolean} [spoken]
 * @returns {string}
 * @example roundClock(2530000) // '42:10'
 */
export function roundClock(ms, spoken = false) {
 const total = Math.max(0, Math.floor(ms / 1000));
 const hours = Math.floor(total / 3600), minutes = Math.floor(total / 60) % 60, seconds = total % 60;
 if (spoken) return [hours && `${hours} h`, minutes && `${minutes} min`, !hours && `${seconds} s`].filter(Boolean).join(' ');
 const two = (/** @type {number} */ value) => String(value).padStart(2, '0');
 return hours ? `${hours}:${two(minutes)}:${two(seconds)}` : `${two(minutes)}:${two(seconds)}`;
}

/** @param {string} tag @param {string} [className] @param {Array<Node|string>} [kids] */
function node(tag, className = '', kids = []) {
 const el = document.createElement(tag);
 if (className) el.className = className;
 el.append(...kids);
 return el;
}

/** @param {string} label @param {() => void} run @param {string} [className] */
function button(label, run, className = 'plan-pill') {
 const el = /** @type {HTMLButtonElement} */ (node('button', className, [label]));
 el.type = 'button';
 el.disabled = busy.has(scope);
 el.onclick = run;
 return el;
}
/** @param {string} label @param {Parameters<typeof roundAction>[0]} action @param {string} [className] */
const act = (label, action, className) => button(msg(label), () => void roundAction(action), className);

function paint() {
 const panel = $('#exam-round');
 if (!panel) return;
 clearInterval(ticking);
 drawTiming = () => {};
 const active = round;
 panel.hidden = !active || active.phase === 'Abandonada';
 panel.dataset.phase = panel.hidden || !active ? '' : roundLocked() ? 'trying' : talking ? 'talking' : 'graded';
 /* Sem dicas ou com a correção à vista, a rodada ocupa a coluna do tutor. */
 const fills = ['trying', 'graded'].includes(panel.dataset.phase);
 for (const box of ['#chat', '#composer']) $(box)?.toggleAttribute?.('data-round', fills);
 window.dispatchEvent(new Event('desk-round-changed'));
 if (panel.hidden || !active) {panel.replaceChildren(); return;}
 const focused = panel.contains(document.activeElement);
 panel.replaceChildren(...(roundLocked() ? trying(active) : talking ? [
  button(msg('seeGrade'), () => {talking = false; paint();}, 'plan-quiet'),
 ] : delivered(active)));
 /* O botão acionado saiu da tela; sem isto o teclado volta ao começo da página. */
 if (focused) {
  panel.tabIndex = -1;
  (/** @type {HTMLElement|null} */ (panel.querySelector('.round-actions button:not(:disabled)')) ?? panel).focus({preventScroll: true});
 }
}

/** O relógio conta desde que o simulado ficou pronto. Rodada antiga não guardou a hora: fica sem ele. @param {Round} active @returns {Node[]} */
function timing({startedAt, questions}) {
 if (!startedAt) return [];
 const clock = button('', () => {
  clockShown = !clockShown;
  try {
   if (clockShown) localStorage.removeItem(CLOCK_STORE);
   else localStorage.setItem(CLOCK_STORE, '0');
  } catch {}
  drawTiming();
 });
 clock.disabled = false;
 const total = timer(), spent = timer();
 total.id = 'round-total';
 const numbers = questions.map((_, index) => {
  const one = button(String(index + 1), () => markQuestion(index + 1), 'round-number');
  return one;
 });
 const tick = () => {
  const now = Date.now(), {at = now, current = 0, times = []} = round?.timing || {};
  total.textContent = roundClock(now - startedAt);
  spent.textContent = current ? msg('questionTime', {n: current, time: roundClock(times[current - 1] + Math.max(0, now - at))}) : '';
 };
 drawTiming = () => {
  clearInterval(ticking);
  const label = msg(clockShown ? 'hideClock' : 'showClock');
  clock.className = clockShown ? 'round-clock' : 'round-link';
  clock.title = clockShown ? label : '';
  clock.setAttribute('aria-label', label);
  /* O nome diz o que o botão faz; a hora fica na descrição, para quem ouve a tela. */
  if (clockShown) clock.setAttribute('aria-describedby', total.id);
  else clock.removeAttribute('aria-describedby');
  if (!clockShown) clock.textContent = label;
  else if (total.parentNode !== clock) clock.replaceChildren(total);
  spent.hidden = !clockShown;
  numbers.forEach((one, index) => {
   const time = round?.timing?.times[index] || 0;
   one.setAttribute('aria-pressed', String(index + 1 === round?.timing?.current));
   one.classList.toggle('timed', time > 0);
   one.title = msg('markQuestion', {n: index + 1}) + (time && clockShown ? ` (${roundClock(time)})` : '');
   one.setAttribute('aria-label', one.title);
  });
  if (!clockShown) return;
  tick();
  ticking = setInterval(tick, 1000);
 };
 drawTiming();
 const name = node('span', '', [msg('question')]);
 name.setAttribute('aria-hidden', 'true');
 const row = node('div', 'round-numbers', [name, ...numbers]);
 row.setAttribute('role', 'group');
 row.setAttribute('aria-label', msg('question'));
 return [node('div', 'round-times', [clock, spent]), row];
}

/** O painel é `aria-live`; sem o `off`, o leitor de tela falaria a cada segundo. */
function timer() {
 const time = node('time');
 time.setAttribute('role', 'timer');
 time.setAttribute('aria-live', 'off');
 return time;
}

/** @param {string} reason */
function failed(reason) {
 const line = node('p', 'round-error', [reason]);
 line.setAttribute('role', 'alert');
 return line;
}

/** @param {Round} active @returns {Node[]} */
function trying(active) {
 const captures = active.captures || [];
 if (!active.pdf) {
  const working = busy.has(scope);
  return [
   node('p', '', [msg(working ? 'generating' : 'rule')]),
   ...(failure?.key === scope && !working ? [failed(failure.text)] : []),
   node('div', 'round-actions', [...(working ? [] : [act('generate', 'generate', 'plan-pill primary')]), act('abandon', 'abandon')]),
  ];
 }
 const pages = node('div', 'round-pages', captures.map((source, index) => {
  const image = /** @type {HTMLImageElement} */ (node('img'));
  image.src = source;
  image.alt = '';
  const remove = button('', () => void roundAction('remove', index + 1), 'round-remove');
  remove.innerHTML = icon('close');
  remove.title = msg('removePage', {n: index + 1});
  remove.setAttribute('aria-label', remove.title);
  return node('figure', '', [image, node('figcaption', '', [msg('page', {n: index + 1})]), remove]);
 }));
 if (captures.length < PAGE_LIMIT) {
  const add = act('add', 'capture', 'round-add');
  add.insertAdjacentHTML('afterbegin', icon('scan'));
  add.title = msg('capture');
  pages.append(add);
 }
 const submit = act('submit', 'submit', 'plan-pill primary');
 submit.disabled ||= !captures.length;
 if (!captures.length) submit.title = msg('captureMissing');
 /* Sair joga fora o simulado e o relógio, sem volta: confirma antes. */
 const leave = button(msg('abandon'), () => {if (window.confirm(msg('abandonConfirm'))) void roundAction('abandon');});
 return [
  ...timing(active),
  node('p', '', [msg('rule')]),
  act('openPdf', 'open', 'round-link'),
  node('h3', '', [msg('pages')]),
  pages,
  node('div', 'round-actions', [submit, leave]),
 ];
}

/** @param {Round} active @returns {Node[]} */
function delivered(active) {
 const {grade} = active;
 const talk = button(msg('talk'), () => {talking = true; paint();});
 const took = active.startedAt && active.deliveredAt ? [node('p', '', [msg('took', {time: roundClock(active.deliveredAt - active.startedAt, true)})])] : [];
 if (!grade) {
  const working = busy.has(scope);
  return [
   node('p', '', [msg(working ? 'grading' : 'delivered')]), ...took,
   node('div', 'round-actions', [...(working ? [] : [act('grade', 'grade', 'plan-pill primary')]), talk]),
  ];
 }
 const right = grade.filter((one) => one.correct).length;
 let order = 0;
 const list = node('ol', 'round-grade', grade.map((result, index) => {
  const item = node('li', '', [
   node('p', 'round-question', [active.questions?.[index] || '']),
   node('p', '', [result.feedback]),
  ]);
  paintMathText(item.children);
  item.dataset.right = String(result.correct);
  const spent = active.timing?.times[index] || 0;
  if (spent >= 1000) item.prepend(node('p', 'round-spent', [roundClock(spent, true)]));
  const title = node('strong', '', [`${index + 1}. ${msg(result.correct ? 'right' : 'wrong')}`]);
  if (result.correct) title.append(penCheck({since: gradedAt, order: order++}));
  item.prepend(title);
  if (!result.correct && active.pdf) item.append(button(msg('review'), () => keep(active, index), 'round-link'));
  return item;
 }));
 return [
  node('strong', 'round-score', [msg('score', {right, total: grade.length})]), ...took,
  act('openPdf', 'open', 'round-link'),
  list,
  node('div', 'round-actions', [talk]),
 ];
}

/** @param {Round} active @param {number} index */
function keep(active, index) {
 const result = active.grade?.[index];
 if (!result || !active.pdf) return;
 const item = {question:active.questions[index], difficulty:result.feedback, errorKind:result.errorKind};
 const ref = {name:active.pdf.name, path:active.pdf.path, page:1};
 const key = identity();
 import('../review.mjs').then(({openReviewDialog}) => {
  if (key === identity()) openReviewDialog({item, ref});
 }).catch(error => toast(error.message));
}

window.addEventListener('desk-conversation-changed', () => void roundAction('view'));
window.addEventListener('desk-layout-ready', () => void roundAction('view'));
window.addEventListener('desk-language', paint);
