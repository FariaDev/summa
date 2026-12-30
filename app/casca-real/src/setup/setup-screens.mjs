// @ts-check
/* Cada tela da primeira abertura como dado: título, texto, blocos e botões. Sem
   DOM; quem pinta é o `setup-view.mjs`, e quem age é o `first-run.mjs`, pelo
   nome da ação. */

import {stepOf, setupBlocked} from './setup-flow.mjs';
import {installErrorText, installPhaseText} from './install-text.mjs';

/** @typedef {import('./setup-flow.mjs').SetupState} SetupState */
/** @typedef {(key: string, args?: Record<string, unknown>) => string} Translate */
/** @typedef {{action: string, label: string, title?: string}} Button */
/** @typedef {{action: string, title: string, note: string, arg?: string}} Choice */
/** @typedef {{id: string, label: string, value: string, note?: string, action: string, button: string, arg?: string, title?: string, extra?: Button}} Row */
/**
 * @typedef {object} Facts
 * @property {string} recoveredFile
 * @property {boolean} recovered a parte legível voltou
 * @property {{phase: string, percent: number, reached: number, code: string, detail: string, running: boolean}} install
 * @property {string} oldVersion
 * @property {{url: string, instructions: string, opened: boolean, byCode?: boolean, waiting: ''|'opening'|'browser'|'testing'|'tutor', error: string, command: string}} login
 * @property {Array<{id: string, name: string}>} services os outros serviços do OpenCode
 * @property {boolean} xournalFound
 * @property {boolean} canCapture
 * @property {string} obsidian
 */
/**
 * @typedef {object} Screen
 * @property {string} id
 * @property {number} step
 * @property {string} title
 * @property {string} [body]
 * @property {boolean} [course] o nome e a figura
 * @property {{title: string, note: string, active: boolean}} [drop]
 * @property {{path: string, full: string, names: string[]}} [folder]
 * @property {{title: string, note: string, alert: boolean}} [notice]
 * @property {Choice[]} [choices]
 * @property {Array<{id: string, name: string}>} [catalog]
 * @property {{phase: string, percent: number, reached: number}} [progress] `reached` é até onde as barras já subiram
 * @property {string} [copy] texto com o botão Copiar
 * @property {string} [wait]
 * @property {{label: string, placeholder: string, secret: boolean}} [field]
 * @property {string} [error]
 * @property {Row[]} [rows]
 * @property {Button} [primary]
 * @property {Button} [secondary]
 * @property {Button} [link]
 * @property {boolean} blocked
 */

const NEW_VERSION = '2.4.6';
/** As duas últimas partes do caminho; o resto fica na dica.
 * @param {string} path @returns {string} @example shortPath('/Users/ana/Faculdade/Cálculo I') // 'Faculdade/Cálculo I' */
export function shortPath(path) {
  return path.split(/[/\\]/).filter(Boolean).slice(-2).join('/') || path;
}

/** O nome dentro do título; "I" não fica sozinho na linha de baixo. @param {string} name */
const inTitle = (name) => name.trim().replace(/ (?=\S{1,3}$)/, '\u00a0');

/** @param {SetupState} state @param {Facts} facts @param {Translate} t @returns {Screen} */
export function describeScreen(state, facts, t) {
  const id = state.screen;
  const say = (/** @type {string} */ key, /** @type {Record<string, unknown>} */ args = {}) => t(`setup.${key}`, args);
  const back = {action: 'back', label: say('back')};
  const cancel = {action: 'cancel', label: say('cancel')};
  const go = {action: 'next', label: say('continue')};
  const retry = {action: 'retry', label: say('retry')};
  const free = {action: 'free', label: say('free'), title: say('freeTitle')};
  const without = {action: 'noTutor', label: say('noTutor')};
  const who = state.account?.id === 'free' ? 'OpenCode' : state.account?.name || '';
  const {install, login} = facts;
  const waiting = login.waiting ? say(`wait.${login.waiting}`) : '';
  /** @param {Partial<Screen> & {title: string}} parts @returns {Screen} */
  const make = (parts) => ({id, step: stepOf(id), blocked: setupBlocked(state) || (!!waiting && !!parts.field), ...parts});

  switch (id) {
    case 'start':
      return make({title: say('start.title'), body: say('start.body'), primary: {action: 'next', label: say('start.go')}, secondary: {action: 'tour', label: say('start.tour')}});
    case 'recovered':
      return make({title: say('recovered.title'), body: say(facts.recovered ? 'recovered.body' : 'recovered.bodyLost'), copy: facts.recoveredFile, primary: go});
    case 'course':
      return make({title: say('course.title'), course: true, primary: go, ...(state.kind === 'empty' && !state.review ? {} : {secondary: back}), link: free});
    case 'folder':
      return folderScreen();
    case 'tutor':
      return make({
        title: say('tutor.title'),
        choices: [
          {action: 'account', arg: 'free', title: say('tutor.free'), note: say('tutor.freeNote')},
          {action: 'account', arg: 'openai', title: 'ChatGPT', note: say('tutor.browserNote')},
          {action: 'account', arg: 'xai', title: 'Grok', note: say('tutor.browserNote')},
          {action: 'services', title: say('tutor.other'), note: say('tutor.otherNote')},
        ],
        secondary: back, link: without,
      });
    case 'services':
      return make({
        title: say('services.title'),
        choices: [
          {action: 'account', arg: 'opencode-go', title: 'OpenCode Go', note: say('services.browser')},
          {action: 'account', arg: 'openrouter', title: 'OpenRouter', note: say('services.key')},
          {action: 'account', arg: 'google', title: 'Google', note: say('services.key')},
          {action: 'account', arg: 'deepseek', title: 'DeepSeek', note: say('services.key')},
        ],
        secondary: back, link: {action: 'catalog', label: say('services.all')},
      });
    case 'catalog':
      return make({title: say('services.title'), ...(facts.services.length ? {catalog: facts.services} : {wait: say('wait.services')}), secondary: back});
    case 'install':
      return make({
        title: say('install.title'), body: say('install.body'),
        progress: {phase: installPhaseText(install.phase, t), percent: install.percent, reached: install.reached},
        secondary: back, link: {action: 'meanwhile', label: say('install.meanwhile')},
      });
    case 'installError': {
      const copy = installErrorText(install.code, install.detail, t);
      return make({
        title: copy.title, body: copy.body,
        primary: install.code === 'unsupported' ? {action: 'installHelp', label: t('firstrun.install.openDocs')} : retry,
        secondary: back, link: {action: 'chooseProgram', label: say('install.haveIt'), title: t('firstrun.tutor.pickOpenCodeTitle')},
      });
    }
    case 'old':
      return make({
        title: say('old.title'), body: say('old.body', {version: facts.oldVersion, next: NEW_VERSION}),
        primary: {action: 'install', label: say('old.go', {next: NEW_VERSION})},
        secondary: back, link: {action: 'chooseProgram', label: say('old.choose'), title: t('firstrun.tutor.pickOpenCodeTitle')},
      });
    case 'signIn':
      return make({
        title: say('signIn.title', {name: who}), ...(login.opened ? {body: say('signIn.body')} : {}),
        ...(login.instructions ? {notice: {title: say('signIn.onPage'), note: login.instructions, alert: false}} : {}),
        wait: waiting, secondary: cancel, ...(login.opened ? {link: {action: 'openAgain', label: say('signIn.again')}} : {}),
      });
    case 'code':
      return make({
        title: say('code.title', {name: who}), body: say('code.body'),
        field: {label: say('code.field'), placeholder: '', secret: false}, error: login.error, wait: waiting,
        primary: {action: 'submit', label: say('code.go')}, secondary: cancel, link: {action: 'openAgain', label: say('signIn.again')},
      });
    case 'noBrowser':
      return make({title: say('noBrowser.title'), body: say('noBrowser.body', {name: who}), ...(login.instructions ? {notice: {title: say('signIn.onPage'), note: login.instructions, alert: false}} : {}), copy: login.url, wait: waiting, secondary: cancel,
        /* O link copiado abre em outro lugar e devolve um código: ele entra aqui mesmo. */
        ...(login.byCode ? {field: {label: say('code.field'), placeholder: '', secret: false}, error: login.error, primary: {action: 'submit', label: say('code.go')}} : {})});
    case 'expired':
      return make({title: say('expired.title'), body: say('expired.body'), primary: retry, secondary: back});
    case 'signInFailed':
      return make({title: say('signInFailed.title'), body: say('expired.body'), primary: retry, secondary: back});
    case 'command':
      return make({title: say('command.title', {name: who}), body: say('command.body'), copy: login.command, primary: {action: 'next', label: say('continue')}, secondary: back});
    case 'zenKey':
      return make({
        title: say('zenKey.title'), body: say('zenKey.body'),
        field: {label: say('zenKey.field'), placeholder: 'sk-…', secret: true}, error: login.error, wait: waiting,
        primary: {action: 'submit', label: say('zenKey.go')}, secondary: back, link: {action: 'openSite', label: say('zenKey.site')},
      });
    case 'apiKey':
      return make({
        title: say('apiKey.title', {name: who}), body: say('apiKey.body'),
        field: {label: say('apiKey.field'), placeholder: '', secret: true}, error: login.error, wait: waiting,
        primary: {action: 'submit', label: say('zenKey.go')}, secondary: back,
      });
    case 'connected':
      return make({
        title: say('connected.title'), body: state.account?.id === 'free' ? say('connected.free') : say('connected.account', {name: who}),
        primary: go, secondary: {action: 'tutor', label: say('connected.change')},
      });
    case 'silent':
      return make({title: say('silent.title'), body: say('silent.body'), wait: waiting, ...(waiting ? {} : {primary: retry}), secondary: back, link: without});
    case 'ink':
      return make({
        title: say('ink.title'), body: say('ink.body'),
        choices: [
          facts.xournalFound
            ? {action: 'ink', arg: 'xournal', title: 'Xournal++', note: say('ink.xournalFound')}
            : {action: 'getXournal', title: say('ink.xournalGet'), note: say('ink.xournalGetNote')},
          ...(facts.canCapture ? [{action: 'ink', arg: 'other', title: say('ink.other'), note: say('ink.otherNote')}] : []),
          {action: 'ink', arg: 'paper', title: say('ink.paper'), note: say('ink.paperNote')},
        ],
        secondary: back, link: {action: 'inkLater', label: say('later')},
      });
    case 'permission':
      return make({
        title: say('permission.title'),
        body: say(state.ink === 'xournal' ? 'permission.bodyXournal' : 'permission.bodyOther'),
        primary: {action: 'askCapture', label: say('permission.go')}, secondary: back, link: {action: 'skipCapture', label: say('later')},
      });
    case 'reopen':
      return make({title: say('reopen.title'), body: say('reopen.body'), primary: {action: 'reopen', label: say('reopen.go')}, link: {action: 'skipCapture', label: say('reopen.later')}});
    case 'ready':
      return make({
        title: say('ready.title', {name: inTitle(state.name)}), rows: summaryRows(),
        ...(state.createFailed ? {notice: {title: say('ready.failed'), note: say('ready.failedNote'), alert: true}} : {}),
        primary: state.createFailed ? {action: 'create', label: say('retry')} : {action: 'create', label: say('create')},
        secondary: back,
      });
    default:
      throw Error(`describeScreen: recebido ${JSON.stringify(id)}; esperado uma tela do setup-flow`);
  }

  function folderScreen() {
    const has = !!state.folder;
    const where = say('folder.title', {name: inTitle(state.name)});
    const drop = {title: say(state.dragging ? 'folder.drop' : 'folder.pick'), note: say(state.dragging ? 'folder.dropNote' : 'folder.pickNote'), active: state.dragging};
    const failed = state.folderFailed ? {notice: {title: say('folder.failed'), note: say('folder.failedNote'), alert: true}} : {};
    if (!has || state.dragging) return make({title: where, body: say('folder.body'), ...failed, drop, primary: go, secondary: back, link: free});
    const names = state.pdfNames.slice(0, state.pdfCount > 5 ? 4 : 5);
    const rest = state.pdfCount - names.length;
    const list = rest > 0 && names.length ? [...names, say('folder.more', {count: rest})] : names;
    const away = state.elsewhere > 0 ? {title: say('folder.away', {count: state.elsewhere}), note: say('folder.awayNote'), alert: false} : null;
    return make({
      title: state.pdfCount ? say('folder.found', {count: state.pdfCount}) : say('folder.none'),
      ...(state.pdfCount ? {} : {body: say('folder.noneNote')}),
      folder: {path: shortPath(state.folder), full: state.folder, names: list},
      ...(away ? {notice: away} : {}), ...failed,
      primary: go, secondary: back,
    });
  }

  /** @returns {Row[]} */
  function summaryRows() {
    const change = say('change');
    /** @type {Row[]} */
    const rows = [{id: 'pdfs', label: 'PDFs', value: shortPath(state.folder), title: state.folder, note: say('ready.pdfs', {count: state.pdfCount}), action: 'edit', arg: 'folder', button: change}];
    const tutor = {id: 'tutor', label: say('ready.tutor'), action: 'edit', arg: 'tutor'};
    if (state.accountReady) rows.push({...tutor, value: state.account?.id === 'free' ? say('tutor.free') : who, button: change});
    else if (install.running) rows.push({...tutor, value: t('firstrun.install.phase.download'), note: say('ready.signInLater'), action: 'edit', arg: 'install', button: say('ready.see')});
    else if (install.code) rows.push({...tutor, value: installErrorText(install.code, install.detail, t).title, note: say('ready.signInLater'), action: 'edit', arg: 'installError', button: say('ready.see')});
    else rows.push({...tutor, value: say('ready.noAccount'), note: say('ready.signInLater'), button: say('ready.signIn')});
    const written = {'': say('ready.undecided'), xournal: 'Xournal++', other: say('ink.other'), paper: say('ink.paper')}[state.ink];
    rows.push({id: 'ink', label: say('ready.ink'), value: written, action: 'edit', arg: 'ink', button: state.ink ? change : say('ready.choose')});
    if (state.kind !== 'empty' && state.notes) {
      const offer = facts.obsidian && facts.obsidian !== state.notes;
      rows.push({
        id: 'notes', label: say('ready.notes'), value: shortPath(state.notes), title: state.notes, action: 'notes',
        ...(offer ? {note: say('ready.vault'), arg: facts.obsidian, button: say('ready.useVault'), extra: {action: 'notes', label: change}} : {button: change}),
      });
    }
    return rows;
  }
}
