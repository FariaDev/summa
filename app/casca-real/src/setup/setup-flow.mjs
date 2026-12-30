// @ts-check
/* O fluxo da primeira abertura, sem DOM nem rede. São cinco passos: matéria,
   PDFs, tutor, escrita e pronto. Cada passo tem uma ou mais telas, e cada tela
   faz uma pergunta só. A matéria nasce no botão da última tela, nunca antes. */

import firstRun from '../generated/firstrun.core.js';

/** @typedef {'free'|'openai'|'xai'|'opencode-go'|'openrouter'|'google'|'deepseek'} KnownAccount */
/** @typedef {{id: string, name: string, how: 'zen'|'browser'|'key'|'any'}} Account */
/** @typedef {''|'xournal'|'other'|'paper'} Ink */
/**
 * @typedef {object} SetupState
 * @property {'setup'|'empty'} kind
 * @property {string} screen
 * @property {boolean} review veio do resumo: ao terminar, volta para ele
 * @property {string} name
 * @property {string} figure escolhida à mão; vazia, vale a sugerida pelo nome
 * @property {string} folder
 * @property {number} pdfCount
 * @property {string[]} pdfNames
 * @property {number} elsewhere
 * @property {boolean} folderFailed
 * @property {boolean} dragging
 * @property {Account|null} account
 * @property {boolean} accountReady o tutor respondeu com essa conta
 * @property {Ink} ink
 * @property {string} notes
 * @property {boolean} createFailed
 */

/** Passo de cada tela; as de fora da conta valem 0. @type {Record<string, number>} */
const STEP = {
  start: 0, recovered: 0, course: 1, folder: 2,
  tutor: 3, services: 3, catalog: 3, install: 3, installError: 3, old: 3, signIn: 3, code: 3,
  noBrowser: 3, expired: 3, signInFailed: 3, command: 3, zenKey: 3, apiKey: 3, connected: 3, silent: 3,
  ink: 4, permission: 4, reopen: 4, ready: 5,
};

/** As contas que a tela oferece pelo nome. @type {Record<KnownAccount, Account>} */
export const ACCOUNTS = Object.freeze({
  free: {id: 'free', name: '', how: 'zen'},
  openai: {id: 'openai', name: 'ChatGPT', how: 'browser'},
  xai: {id: 'xai', name: 'Grok', how: 'browser'},
  'opencode-go': {id: 'opencode-go', name: 'OpenCode Go', how: 'browser'},
  openrouter: {id: 'openrouter', name: 'OpenRouter', how: 'key'},
  google: {id: 'google', name: 'Google', how: 'key'},
  deepseek: {id: 'deepseek', name: 'DeepSeek', how: 'key'},
});

/** @param {'setup'|'empty'} kind @returns {SetupState} @example initialSetup('empty').screen // 'course' */
export function initialSetup(kind) {
  return {
    kind, screen: kind === 'empty' ? 'course' : 'start', review: false,
    name: '', figure: '', folder: '', pdfCount: 0, pdfNames: [], elsewhere: 0, folderFailed: false, dragging: false,
    account: null, accountReady: false, ink: '', notes: '', createFailed: false,
  };
}

/** @param {string} screen @returns {number} @example stepOf('permission') // 4 */
export const stepOf = (screen) => STEP[screen] ?? 0;

/** Vai para uma tela. Os avisos da tela de antes não seguem junto.
 * @param {SetupState} state @param {string} screen @returns {SetupState} */
export function goTo(state, screen) {
  if (!(screen in STEP)) throw Error(`goTo: recebido ${JSON.stringify(screen)}; esperado uma tela de STEP`);
  return {...state, screen, review: screen === 'ready' ? false : state.review, dragging: false, folderFailed: false, createFailed: false};
}

/** Falta algo para o botão principal desta tela?
 * @param {SetupState} state @returns {boolean} @example setupBlocked(initialSetup('empty')) // true */
export function setupBlocked(state) {
  if (state.screen === 'course') return !state.name.trim();
  if (state.screen === 'folder') return !state.folder;
  if (state.screen === 'ready') return !firstRun.canCreate(state.name, state.folder);
  return false;
}

const AFTER = {start: 'course', recovered: 'course', course: 'folder', folder: 'tutor'};

/** A tela seguinte de um passo concluído. Quem veio do resumo volta para ele.
 * @param {SetupState} state @returns {SetupState}
 * @example nextSetup({...initialSetup('empty'), name: 'Física I'}).screen // 'folder' */
export function nextSetup(state) {
  if (setupBlocked(state)) return state;
  if (state.review) return goTo(state, 'ready');
  const step = stepOf(state.screen);
  const next = step === 3 ? 'ink' : step >= 4 ? 'ready' : AFTER[/** @type {keyof typeof AFTER} */ (state.screen)];
  return next ? goTo(state, next) : state;
}

/** A tela anterior. @param {SetupState} state @returns {SetupState} */
export function backSetup(state) {
  if (state.review && ['course', 'folder', 'tutor', 'ink'].includes(state.screen)) return goTo(state, 'ready');
  const step = stepOf(state.screen);
  if (state.screen === 'course') return state.kind === 'empty' ? state : goTo(state, 'start');
  if (state.screen === 'folder') return goTo(state, 'course');
  if (state.screen === 'tutor') return goTo(state, 'folder');
  if (step === 3) return goTo(state, 'tutor');
  if (state.screen === 'ink') return goTo(state, 'tutor');
  if (step >= 4) return goTo(state, 'ink');
  return state;
}

/* ---------- guardar e retomar ---------- */

/** O que vai ao disco: só escolhas da tela. Chave, código e endereço de entrada nunca.
 * @param {SetupState} state @returns {Record<string, unknown>} */
export function progressOf(state) {
  return {
    tela: state.screen, nome: state.name, figura: state.figure, pasta: state.folder,
    pdfs: state.pdfCount, nomes: state.pdfNames.slice(0, 8), fora: state.elsewhere,
    conta: state.accountReady && state.account ? state.account.id : '',
    escrita: state.ink, notas: state.notes,
  };
}

const text = (/** @type {unknown} */ value) => (typeof value === 'string' ? value : '');

/**
 * Volta ao ponto guardado. As telas de conta que dependiam de algo em curso
 * (instalar, esperar o navegador) voltam à escolha; `ready` só com nome e pasta.
 * @param {SetupState} state @param {unknown} saved @returns {SetupState}
 * @example restoreProgress(initialSetup('setup'), {tela: 'reopen', nome: 'Cálculo I', pasta: '/x'}).screen // 'reopen'
 */
export function restoreProgress(state, saved) {
  if (!saved || typeof saved !== 'object') return state;
  const from = /** @type {Record<string, unknown>} */ (saved);
  const id = text(from.conta);
  const ink = text(from.escrita);
  const next = /** @type {SetupState} */ ({
    ...state,
    name: text(from.nome), figure: text(from.figura), folder: text(from.pasta),
    pdfCount: Number(from.pdfs) || 0, elsewhere: Number(from.fora) || 0,
    pdfNames: Array.isArray(from.nomes) ? from.nomes.filter((name) => typeof name === 'string') : [],
    account: id ? ACCOUNTS[/** @type {KnownAccount} */ (id)] ?? {id, name: id, how: 'any'} : null,
    accountReady: !!id,
    ink: ['xournal', 'other', 'paper'].includes(ink) ? ink : '',
    notes: text(from.notas) || state.notes,
  });
  const wanted = text(from.tela);
  const step = stepOf(wanted);
  let screen = step ? wanted : state.screen;
  if (step === 3) screen = wanted === 'connected' && next.accountReady ? 'ink' : 'tutor';
  if (step > 1 && !next.name.trim()) screen = 'course';
  else if (step > 2 && !next.folder) screen = 'folder';
  return {...next, screen};
}
