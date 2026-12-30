// @ts-check
/* Os campos das Configurações, seção por seção. Cada um guarda ao mudar
   (`settings-save.mjs`); o que não deu certo volta ao valor antigo, com o erro
   embaixo da linha. */
import {$, S, save, toast} from '../state.mjs';
import {t, text} from '../ui-text.mjs';
import {paintChoiceStrip} from './choice-strip.mjs';
import {paintConferirField} from '../conferir.mjs';
import {passivityEnabled, setPassivityEnabled} from '../chat/passivity-notice.mjs';
import {paintFreeSettings} from '../study/free-models-loader.mjs';
import {refreshOpenCodeProviders} from '../opencode-providers-loader.mjs';
import {saveConfig, saveDesk} from './settings-save.mjs';
import {paintSwitch, rowError, wireSwitch} from './settings-row.mjs';
import {paintPath, setHomeFolder} from './display-path.mjs';
import {initCourseSettings, paintCourseSettings} from './settings-courses.mjs';
import {initPdfSettings, paintPdfSettings} from './settings-pdfs.mjs';
import {initBackupSettings, paintBackupSettings} from './settings-backup.mjs';

/** Chaves do `desk` que nascem ligadas. */
const DESK_FLAGS = ['endDay', 'studyContext', 'calculator', 'xournal', 'conferir', 'refsToggle', 'notebookTab', 'geogebraTab', 'booksTab', 'freeTab', 'planTab'];

/** @type {{ink: {refresh: () => Promise<void>}, createCourse: (course: any) => Promise<unknown>, backup: any, share: () => void, printed: () => void, presets: {open: () => void, all: () => {name: string}[]}, openNews: () => void, openReport: () => void, openAbout: () => void}} */
let host;

/** Guarda a linha "vai junto" e a repinta. @param {boolean} on */
async function setAlong(on) {
  S.composerAlong = on;
  window.dispatchEvent(new Event('desk-composer-along'));
  save(true);
}

/** @param {boolean} on */
async function setOfflineNotice(on) {
  S.offlineNotice = on;
  window.dispatchEvent(new Event('desk-context-notice'));
  save(true);
}

/** @param {boolean} on */
async function setPassivity(on) {
  await window.desk.passivityPreference(on);
  setPassivityEnabled(on);
}

/** @param {boolean} on */
async function setWebSearch(on) {
  await window.desk.webSearchPreference(on);
  S.webSearch = on;
}

/* ---------- pastas e programas ---------- */

/** @param {string} row @param {() => Promise<unknown>} run */
async function attempt(row, run) {
  rowError($(row));
  try { await run(); } catch (error) { rowError($(row), error); }
}

/* A pasta sai do seletor do sistema e o host confere se dá para escrever nela
   antes de valer (`firstRunPrepare`, o mesmo da primeira abertura). */
async function pickVault() {
  const folder = await window.desk.firstRunPickDataFolder();
  if (!folder) return;
  await window.desk.firstRunPrepare(folder);
  await saveConfig('vault', (config) => ({...config, vaultPath: folder}));
  paintPaths();
}

/** @param {'xournal'|'opencode'} kind */
async function pickProgram(kind) {
  const file = await window.desk.pickExecutable(kind);
  if (!file) return;
  await saveConfig(kind, (config) => ({...config, [`${kind}Path`]: file}));
  paintPaths();
  if (kind === 'opencode') await paintOpenCode();
}

function paintPaths() {
  paintPath($('#cfg-vault'), S.appConfig.vaultPath || '');
  paintPath($('#cfg-xournal'), S.appConfig.xournalPath || '', t('settings.ink.found'));
  $('#cfg-xournal-clear').hidden = !S.appConfig.xournalPath;
}

/* Versão e estado do OpenCode: a mesma linha de "Programas usados". */
async function paintOpenCode() {
  const rows = (await window.desk.components({manual: false}).catch(() => null))?.rows || [];
  const row = rows.find((/** @type {any} */ item) => item.id === 'opencode');
  $('#cfg-opencode-name').textContent = ['OpenCode', row?.version].filter(Boolean).join(' ');
  $('#cfg-opencode-state').textContent = !row ? '' : row.state === 'ok' ? t('settings.tutor.upToDate') : text(row.hint || row.note || '');
  /* Faltou ou está velho: a linha aparece sem procurar. */
  if (row && row.state !== 'ok') /** @type {HTMLDetailsElement} */ ($('#tutor-more')).open = true;
}

/* ---------- pintura e ligação ---------- */

/** Relê o que está valendo. @returns {Promise<void>} */
export async function paintSettingsPanel() {
  const info = await window.desk.getConfig();
  S.appConfig = {...S.appConfig, ...info.config, platform: info.platform};
  setHomeFolder(info.home);
  const desk = S.appConfig.desk || {};
  for (const key of DESK_FLAGS) paintSwitch($(`#cfg-desk-${key}`), desk[key] !== false);
  paintSwitch($('#cfg-passivity-notice'), passivityEnabled());
  paintSwitch($('#cfg-offline-notice'), S.offlineNotice !== false);
  paintSwitch($('#cfg-web-search'), S.webSearch === true);
  paintSwitch($('#cfg-composer-along'), S.composerAlong !== false);
  const title = /** @type {HTMLInputElement} */ ($('#cfg-title'));
  if (document.activeElement !== title) title.value = desk.title || '';
  paintPaths();
  paintCourseSettings(Array.isArray(info.visibleCourses) ? info.visibleCourses : S.appConfig.courses || []);
  paintPdfSettings();
  paintConferirField();
  const language = await window.desk.languageGet();
  paintChoiceStrip($('#ui-language'), language.ui);
  paintChoiceStrip($('#tutor-language'), language.tutor);
}

/* O que custa caro (servidor do OpenCode, disco do backup) só se lê com a
   seção à vista. */
function onSection(/** @type {string} */ id) {
  if (id === 'tutor') {
    void refreshOpenCodeProviders('settings');
    void paintFreeSettings().catch(() => {});
    void paintOpenCode();
  } else if (id === 'escrita') void host.ink.refresh();
  else if (id === 'dados') void paintBackupSettings();
}

/** @param {typeof host} actions */
export function initSettingsPanel(actions) {
  host = actions;
  for (const key of DESK_FLAGS) wireSwitch($(`#cfg-desk-${key}`), (on) => saveDesk({[key]: on}));
  wireSwitch($('#cfg-passivity-notice'), setPassivity);
  wireSwitch($('#cfg-offline-notice'), setOfflineNotice);
  wireSwitch($('#cfg-web-search'), setWebSearch);
  wireSwitch($('#cfg-composer-along'), setAlong);
  const title = /** @type {HTMLInputElement} */ ($('#cfg-title'));
  title.addEventListener('change', () => attempt('label:has(> #cfg-title)', () => saveDesk({title: title.value.trim()})));
  title.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.isComposing) title.blur(); });
  $('#cfg-vault-browse').addEventListener('click', () => attempt('.set-row:has(#cfg-vault)', pickVault));
  $('#cfg-vault-open').addEventListener('click', () => attempt('.set-row:has(#cfg-vault)', () => window.desk.backupOpenFolder(S.appConfig.vaultPath || '')));
  $('#cfg-xournal-browse').addEventListener('click', () => attempt('#cfg-xournal-wrap', () => pickProgram('xournal')));
  $('#cfg-xournal-clear').addEventListener('click', () => attempt('#cfg-xournal-wrap', async () => {
    await saveConfig('xournal', (config) => ({...config, xournalPath: ''}));
    paintPaths();
  }));
  $('#cfg-opencode-pick').addEventListener('click', () => attempt('#cfg-opencode-row', () => pickProgram('opencode')));
  $('#cfg-opencode-log').addEventListener('click', () => attempt('#cfg-opencode-row', () => window.desk.openLog()));
  $('#cfg-stats-erase').addEventListener('click', () => attempt('.set-row:has(#cfg-stats-erase)', async () => {
    if (!window.confirm(t('stats.eraseConfirm'))) return;
    await window.desk.studyStatsReset({confirm: true});
    toast(t('settings.data.erased'));
  }));
  $('#cfg-printed').addEventListener('click', host.printed);
  $('#about-news').addEventListener('click', host.openNews);
  $('#about-report').addEventListener('click', host.openReport);
  initCourseSettings(host);
  initPdfSettings(host.presets);
  initBackupSettings(host.backup);
  window.addEventListener('desk-settings-section', (event) => onSection(/** @type {CustomEvent} */ (event).detail.id));
}
