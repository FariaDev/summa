// @ts-check
/* Backup das Configurações: pasta, automático, frequência e versões. Cada opção
   vale na hora pelo mesmo canal do painel antigo; restaurar abre o diálogo com a
   prévia (`backup-panel.mjs`). O Git saiu do porte (`corte-git-backup.mjs`). */
import {$} from '../state.mjs';
import {LANGUAGE_EVENT, t, text} from '../ui-text.mjs';
import {buildBackupPanelView, formatBytes} from '../backup-panel.mjs';
import {initChoiceStrip} from './choice-strip.mjs';
import {paintPath} from './display-path.mjs';
import {paintSwitch, rowError, wireSwitch} from './settings-row.mjs';

const DAY = 24, WEEK = 168, KEEPS = ['5', '10', '30'], OTHER = 'other';
/** @type {{ipc: Record<string, (...args: any[]) => Promise<any>>, restore: () => void}} */
let host;
/** @type {ReturnType<typeof buildBackupPanelView>|null} */
let view = null;
/** "Outra" escolhida antes de digitar o número. */
let custom = {every: false, keep: false};

const row = (/** @type {string} */ title, /** @type {string} */ note, /** @type {string} */ control, /** @type {string} */ id) =>
  `<div class="set-row" id="${id}"><span class="set-text"><span id="${id}-label">${t(title)}</span><small class="set-desc" id="${id}-note">${note ? t(note) : ''}</small></span>${control}</div>`;
const strip = (/** @type {string} */ id) => `<div id="${id}-mode" class="effort-strip setup-segmented" role="radiogroup" aria-labelledby="${id}-label"></div>`;
const button = (/** @type {string} */ id, /** @type {string} */ key) => `<button type="button" class="set-btn" id="${id}">${t(key)}</button>`;
const toggle = (/** @type {string} */ id, /** @type {string} */ title, /** @type {string} */ note = '') =>
  `<label class="set-row set-check" id="${id}"><span class="set-text"><span>${t(title)}</span><small class="set-desc" id="${id}-note">${note ? t(note) : ''}</small></span><input type="checkbox" class="set-switch" id="${id}-on" aria-describedby="${id}-note"></label>`;
const number = (/** @type {string} */ id, /** @type {number} */ min, /** @type {number} */ max) => `<input type="number" id="${id}-value" min="${min}" max="${max}" aria-labelledby="${id}-label">`;

function markup() {
  return toggle('cfg-bk-auto', 'backup.auto')
    + row('settings.backup.folder', '', `<span class="set-btns">${button('cfg-bk-folder-pick', 'settings.pick')}</span>`, 'cfg-bk-folder')
    + row('settings.backup.every', '', strip('cfg-bk-every'), 'cfg-bk-every')
    + row('settings.backup.hours', '', number('cfg-bk-hours', 1, 720), 'cfg-bk-hours')
    + row('settings.backup.idle', 'settings.backup.idleNote', number('cfg-bk-idle', 5, 1440), 'cfg-bk-idle')
    + row('settings.backup.keep', '', strip('cfg-bk-keep'), 'cfg-bk-keep')
    + row('settings.backup.keepOther', '', number('cfg-bk-count', 1, 200), 'cfg-bk-count')
    + row('settings.backup.now', '', `<span class="set-btns">${button('cfg-bk-run', 'settings.backup.do')}</span>`, 'cfg-bk-now')
    + row('settings.backup.restore', 'settings.backup.restoreNote', `<span class="set-btns">${button('cfg-bk-restore', 'settings.pick')}</span>`, 'cfg-bk-back');
}

/** Guarda só o que mudou; o resto segue como está. @param {Record<string, any>} change */
async function store(change) {
  const {settings, destination} = /** @type {NonNullable<typeof view>} */ (view);
  await host.ipc.definirConfig({...settings, destination, ...change});
  await paintBackupSettings();
}

/** @param {string} id @param {() => Promise<unknown>} run */
async function attempt(id, run) {
  rowError($(`#${id}`));
  try { await run(); } catch (error) { rowError($(`#${id}`), error); }
}

async function pickFolder() {
  const destination = await host.ipc.escolherPasta();
  if (destination) await store({destination});
  return destination;
}

function wire() {
  wireSwitch($('#cfg-bk-auto-on'), async (on) => {
    if (on && !view?.destination && !(await pickFolder())) throw Error(t('settings.backup.need'));
    await store({auto: on});
  });
  $('#cfg-bk-folder-pick').addEventListener('click', () => attempt('cfg-bk-folder', pickFolder));
  $('#cfg-bk-restore').addEventListener('click', host.restore);
  const amount = (/** @type {string} */ id, /** @type {string} */ key) => $(`#${id}-value`).addEventListener('change', (/** @type {Event} */ event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    if (!input.value || !input.checkValidity()) { void paintBackupSettings(); return; }
    void attempt(id, () => store({[key]: Number(input.value)}));
  });
  amount('cfg-bk-hours', 'intervalHours');
  amount('cfg-bk-idle', 'idleMinutes');
  amount('cfg-bk-count', 'keep');
  $('#cfg-bk-run').addEventListener('click', () => running ? undefined : attempt('cfg-bk-now', async () => {
    lock(true);
    say('cfg-bk-now', t('backup.msg.running'));
    try {
      const result = await host.ipc.rodar({reason: 'manual', label: ''});
      await paintBackupSettings();
      say('cfg-bk-now', t('backup.msg.done', {count: result.entries, size: formatBytes(result.bytes), pruned: result.pruned?.length ? t('backup.msg.pruned', {count: result.pruned.length}) : ''}));
    } catch (error) { say('cfg-bk-now', ''); throw error; } finally { lock(false); }
  }));
}

/* Uma cópia por vez: o segundo clique faria outra igual logo depois. Repintar no meio mantém o botão travado. */
let running = false;
function lock(/** @type {boolean} */ on) {
  running = on;
  $('#cfg-bk-run').disabled = on || !view?.destination;
}
const say = (/** @type {string} */ id, /** @type {string} */ message) => { $(`#${id}-note`).textContent = message; };
const show = (/** @type {string[]} */ ids, /** @type {boolean} */ on) => { for (const id of ids) $(`#${id}`).hidden = !on; };

function paint() {
  const {settings, status, destination} = /** @type {NonNullable<typeof view>} */ (view);
  paintSwitch($('#cfg-bk-auto-on'), settings.auto);
  say('cfg-bk-auto', text(status.lastError ? t('backup.lastError', {error: status.lastError}) : status.autoError ? t('backup.autoError', {error: status.autoError}) : status.lastId ? t('settings.backup.last', {at: status.lastAt}) : status.lastAt));
  paintPath($('#cfg-bk-folder-note'), destination, t('backup.noFolder'));
  const every = settings.intervalHours === DAY ? 'daily' : settings.intervalHours === WEEK ? 'weekly' : OTHER;
  const keep = KEEPS.includes(String(settings.keep)) ? String(settings.keep) : OTHER;
  initChoiceStrip($('#cfg-bk-every-mode'), {
    values: ['daily', 'weekly', OTHER], value: custom.every ? OTHER : every,
    labelOf: (value) => t(value === 'daily' ? 'settings.backup.daily' : value === 'weekly' ? 'settings.backup.weekly' : 'settings.backup.other'),
    pick: (value) => {
      custom.every = value === OTHER;
      if (custom.every) { paint(); return; }
      void attempt('cfg-bk-every', () => store({intervalHours: value === 'daily' ? DAY : WEEK}));
    },
  });
  initChoiceStrip($('#cfg-bk-keep-mode'), {
    values: [...KEEPS, OTHER], value: custom.keep ? OTHER : keep, labelOf: (value) => (value === OTHER ? t('settings.backup.other') : value),
    pick: (value) => {
      custom.keep = value === OTHER;
      if (custom.keep) { paint(); return; }
      void attempt('cfg-bk-keep', () => store({keep: Number(value)}));
    },
  });
  $('#cfg-bk-hours-value').value = String(settings.intervalHours);
  $('#cfg-bk-idle-value').value = String(settings.idleMinutes);
  $('#cfg-bk-count-value').value = String(settings.keep);
  show(['cfg-bk-every', 'cfg-bk-idle', 'cfg-bk-keep'], settings.auto);
  show(['cfg-bk-hours'], settings.auto && (custom.every || every === OTHER));
  show(['cfg-bk-count'], settings.auto && (custom.keep || keep === OTHER));
  $('#cfg-bk-run').disabled = running || !destination;
}

/** Relê o backup e repinta. @returns {Promise<void>} @example await paintBackupSettings(); */
export async function paintBackupSettings() {
  const box = $('#cfg-backup');
  if (!box.childElementCount) {
    box.innerHTML = markup();
    wire();
  }
  rowError($('#cfg-bk-auto'));
  try {
    const [status, config] = await Promise.all([host.ipc.status(), host.ipc.obterConfig()]);
    view = buildBackupPanelView({status, config: config || {}});
    paint();
  } catch (error) { rowError($('#cfg-bk-auto'), error); }
}

/** @param {typeof host} actions @returns {void} */
export function initBackupSettings(actions) {
  host = actions;
  window.addEventListener(LANGUAGE_EVENT, () => {
    $('#cfg-backup').replaceChildren();
    if (!$('#settings-sec-dados').hidden) void paintBackupSettings();
  });
}
