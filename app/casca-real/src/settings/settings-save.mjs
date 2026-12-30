// @ts-check
/* Cada opção das Configurações vale na hora (redesign-comportamento.md nº 22).
   Há dois caminhos:
     - as chaves da mesa (`desk`) vão por um canal leve, que não para o tutor
       nem recarrega os PDFs, e valem mesmo com ele respondendo;
     - pasta e matéria passam pelo `save-config`, que para o tutor e relê a
       matéria. Com uma resposta em curso a mudança espera ela acabar (#42).
   As gravações vão em fila: duas trocas seguidas nunca partem do mesmo arquivo. */
import core from '../generated/settingsview.core.js';

/** @typedef {(config: Record<string, any>) => Record<string, any>} ConfigChange */

let chain = /** @type {Promise<any>} */ (Promise.resolve());
/** @type {Map<string, {change: ConfigChange, done: (value: 'saved'|'cancelled') => void, fail: (error: Error) => void}>} */
const waiting = new Map();
/** `adopt` relê a matéria depois do `save-config`; `adoptDesk` só reaplica a tela.
 * @type {{busy: () => boolean, adopt: (data: any, facts: {vaultChanged: boolean}) => Promise<void>, adoptDesk: (desk: Record<string, any>) => void, paintHint: (hint: string) => void}} */
let host;

const desk = () => /** @type {any} */ (window).desk;
const enqueue = (/** @type {() => Promise<any>} */ run) => {
  const next = chain.then(run, run);
  chain = next.catch(() => {});
  return next;
};
const hint = () => host.paintHint(core.waitingHint(host.busy(), waiting.size > 0));

/**
 * Guarda chaves da mesa e reaplica a tela.
 * @param {Record<string, any>} patch
 * @returns {Promise<void>}
 * @example await saveDesk({calculator: false});
 */
export function saveDesk(patch) {
  return enqueue(async () => {
    host.adoptDesk(await desk().saveDesk(patch));
  });
}

async function flush() {
  if (host.busy() || !waiting.size) return;
  const jobs = [...waiting.values()];
  waiting.clear();
  try {
    const info = await desk().getConfig();
    const before = {...info.config, courses: Array.isArray(info.visibleCourses) ? info.visibleCourses : info.config?.courses || []};
    const next = jobs.reduce((config, job) => job.change(config), before);
    const data = await desk().saveConfig(next);
    await host.adopt(data, {vaultChanged: String(next.vaultPath || '') !== String(before.vaultPath || '')});
    for (const job of jobs) job.done('saved');
  } catch (error) {
    for (const job of jobs) job.fail(/** @type {Error} */ (error));
  }
}

/**
 * Guarda pasta, programa ou matéria. Com o tutor respondendo, espera ele acabar.
 * @param {string} key a mesma chave troca a mudança que ainda esperava
 * @param {ConfigChange} change
 * @returns {Promise<'saved'|'cancelled'>}
 * @example await saveConfig('vault', (config) => ({...config, vaultPath: '/dados'}));
 */
export function saveConfig(key, change) {
  return new Promise((done, fail) => {
    const before = waiting.get(key);
    waiting.set(key, {change, done: (value) => { before?.done(value); done(value); }, fail: (error) => { before?.fail(error); fail(error); }});
    hint();
    void enqueue(flush).finally(hint);
  });
}

/**
 * Desiste de uma mudança que ainda esperava o tutor. A que já está sendo gravada segue.
 * @param {string} key @returns {void}
 * @example cancelConfig('course:calc');
 */
export function cancelConfig(key) {
  const job = waiting.get(key);
  if (!job) return;
  waiting.delete(key);
  job.done('cancelled');
  hint();
}

/**
 * @param {typeof host} actions
 * @returns {void}
 * @example initSettingsSave({busy: () => !!S.busy, adopt, adoptDesk, paintHint: (text) => {hint.textContent = text;}});
 */
export function initSettingsSave(actions) {
  host = actions;
  window.addEventListener('desk-busy', () => {
    hint();
    if (!host.busy() && waiting.size) void enqueue(flush).finally(hint);
  });
}
