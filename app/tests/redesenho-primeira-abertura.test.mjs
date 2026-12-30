// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ACCOUNTS, initialSetup, goTo, nextSetup, backSetup, progressOf, restoreProgress, stepOf} from '../casca-real/src/setup/setup-flow.mjs';
import {describeScreen, shortPath} from '../casca-real/src/setup/setup-screens.mjs';
import {createAccountFlow} from '../casca-real/src/setup/setup-account.mjs';
import {sceneBars, sceneGap, sceneLayout} from '../casca-real/src/setup/setup-scene.mjs';
import {loadingScales} from '../casca-real/src/setup/setup-art.mjs';

const pt = JSON.parse(fs.readFileSync(new URL('../casca-real/src/locales/pt-BR.json', import.meta.url), 'utf8'));
const en = JSON.parse(fs.readFileSync(new URL('../casca-real/src/locales/en.json', import.meta.url), 'utf8'));
/** Chave que falta derruba o teste. @param {Record<string, string>} catalog */
const translator = (catalog) => (/** @type {string} */ key, /** @type {Record<string, any>} */ args = {}) => {
  const text = catalog[key] ?? catalog[`${key}.${args.count === 1 ? 'one' : 'other'}`];
  assert.equal(typeof text, 'string', `falta o texto ${key}`);
  return text.replace(/\{(\w+)\}/g, (_, name) => { assert.ok(name in args, `${key}: falta {${name}}`); return String(args[name]); });
};
const t = translator(pt);

const install = () => ({phase: '', percent: -1, reached: 0, code: '', detail: '', running: false});
const login = () => ({url: '', instructions: '', opened: false, waiting: /** @type {any} */ (''), error: '', command: ''});
const facts = (extra = {}) => ({recoveredFile: '', recovered: true, install: install(), login: login(), oldVersion: '1.0.220', services: [], xournalFound: true, canCapture: true, obsidian: '', ...extra});
const filled = (/** @type {'setup'|'empty'} */ kind = 'setup') => ({...initialSetup(kind), name: 'Cálculo I', folder: '/casa/Faculdade/Cálculo I', pdfCount: 14, pdfNames: ['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf'], notes: '/casa/Documentos/Summa'});

test('o caminho vai da matéria ao resumo, e cada passo exige o que falta', () => {
  let state = nextSetup(initialSetup('setup'));
  assert.equal(state.screen, 'course');
  assert.equal(nextSetup(state).screen, 'course', 'sem nome não anda');
  state = nextSetup({...state, name: 'Cálculo I'});
  assert.equal(state.screen, 'folder');
  assert.equal(nextSetup(state).screen, 'folder', 'sem pasta não anda');
  state = nextSetup({...state, folder: '/x'});
  assert.equal(state.screen, 'tutor');
  assert.equal(nextSetup(goTo(state, 'connected')).screen, 'ink');
  assert.equal(nextSetup(goTo(state, 'ink')).screen, 'ready');
});

test('voltar desfaz o caminho; na abertura sem matéria não há tela antes do nome', () => {
  assert.equal(backSetup(goTo(filled(), 'folder')).screen, 'course');
  assert.equal(backSetup(goTo(filled(), 'zenKey')).screen, 'tutor');
  assert.equal(backSetup(goTo(filled(), 'permission')).screen, 'ink');
  assert.equal(backSetup(goTo(filled(), 'course')).screen, 'start');
  assert.equal(backSetup(goTo(filled('empty'), 'course')).screen, 'course');
  assert.equal(describeScreen(goTo(filled('empty'), 'course'), facts(), t).secondary, undefined);
});

test('quem troca uma linha do resumo volta para o resumo', () => {
  const editing = {...goTo(filled(), 'folder'), review: true};
  assert.equal(nextSetup(editing).screen, 'ready');
  assert.equal(backSetup(editing).screen, 'ready');
  assert.equal(nextSetup({...goTo(editing, 'connected')}).screen, 'ready');
  assert.equal(nextSetup(editing).review, false);
});

test('o andamento guardado não leva chave, código nem conta que não entrou', () => {
  const saved = progressOf({...filled(), screen: 'zenKey', account: ACCOUNTS.free});
  assert.equal(saved.conta, '');
  assert.deepEqual(Object.keys(saved).sort(), ['conta', 'escrita', 'figura', 'fora', 'nome', 'nomes', 'notas', 'pasta', 'pdfs', 'tela']);
});

test('reabrir volta ao mesmo ponto, com tudo o que foi escolhido', () => {
  const before = {...filled(), screen: 'reopen', account: ACCOUNTS.openai, accountReady: true, ink: /** @type {const} */ ('other'), figure: 'fis'};
  const after = restoreProgress(initialSetup('setup'), JSON.parse(JSON.stringify(progressOf(before))));
  assert.deepEqual(after, before);
});

test('o que dependia de algo em curso volta à escolha, e dado torto recomeça', () => {
  for (const screen of ['install', 'signIn', 'code', 'zenKey', 'silent']) {
    assert.equal(restoreProgress(initialSetup('setup'), progressOf({...filled(), screen})).screen, 'tutor', screen);
  }
  assert.equal(restoreProgress(initialSetup('setup'), {tela: 'ready', nome: 'X'}).screen, 'folder');
  assert.equal(restoreProgress(initialSetup('setup'), {tela: 'ready', pasta: '/x'}).screen, 'course');
  assert.equal(restoreProgress(initialSetup('setup'), {tela: 'inventada', nome: 3, nomes: 'x'}).screen, 'start');
  assert.equal(restoreProgress(initialSetup('empty'), null).screen, 'course');
});

test('toda tela tem texto nos dois idiomas, com os mesmos botões', () => {
  const screens = ['start', 'recovered', 'course', 'folder', 'tutor', 'services', 'catalog', 'install', 'installError', 'old', 'signIn', 'code', 'noBrowser', 'expired', 'signInFailed', 'command', 'zenKey', 'apiKey', 'connected', 'silent', 'ink', 'permission', 'reopen', 'ready'];
  for (const screen of screens) {
    const state = {...filled(), screen, account: ACCOUNTS.openai};
    const [one, two] = [t, translator(en)].map((tr) => describeScreen(state, facts({login: {...login(), opened: true, waiting: 'browser'}, obsidian: '/casa/cofre'}), tr));
    assert.ok(one.title && two.title && one.title !== two.title, screen);
    assert.deepEqual([one.primary?.action, one.secondary?.action, one.link?.action], [two.primary?.action, two.secondary?.action, two.link?.action]);
    assert.equal(one.step, stepOf(screen));
  }
});

test('só o resumo cria a matéria, e estudar sem matéria continua à mão', () => {
  assert.equal(describeScreen(goTo(filled(), 'ready'), facts(), t).primary?.action, 'create');
  for (const screen of ['course', 'folder']) assert.equal(describeScreen({...goTo(filled(), screen), folder: ''}, facts(), t).link?.action, 'free');
  assert.equal(describeScreen(goTo({...filled(), folder: ''}, 'ready'), facts(), t).blocked, true);
});

test('os nove erros da instalação têm texto próprio e saída', () => {
  const codes = ['network', 'integrity', 'unsupported', 'busy', 'permission', 'space', 'symlink', 'version', 'qualquer'];
  const seen = codes.map((code) => describeScreen(goTo(filled(), 'installError'), facts({install: {...install(), code}}), t));
  assert.equal(new Set(seen.map((screen) => screen.title)).size, 9);
  assert.deepEqual(seen.map((screen) => screen.primary?.action), codes.map((code) => (code === 'unsupported' ? 'installHelp' : 'retry')));
  assert.ok(seen.every((screen) => screen.link?.action === 'chooseProgram' && screen.secondary?.action === 'back'));
});

test('a pasta mostra quantos PDFs há, o que ficou de fora e a falha', () => {
  const folder = (extra = {}) => describeScreen({...goTo(filled(), 'folder'), ...extra}, facts(), t);
  assert.deepEqual(folder().folder?.names.at(-1), 'e mais 10 PDFs');
  assert.equal(folder({pdfCount: 5, pdfNames: ['1', '2', '3', '4']}).folder?.names.at(-1), 'e mais 1 PDF');
  assert.equal(folder({elsewhere: 2}).notice?.title, '2 arquivos ficaram de fora');
  assert.equal(folder({pdfCount: 0, pdfNames: []}).blocked, false);
  assert.equal(folder({folder: '', folderFailed: true}).notice?.alert, true);
  assert.equal(folder({dragging: true}).drop?.active, true);
  assert.equal(shortPath('C:\\Users\\ana\\Faculdade\\Física'), 'Faculdade/Física');
});

test('o resumo esconde Notas quando a pasta já valia e só oferece o cofre', () => {
  const rows = (/** @type {any} */ state, extra = {}) => describeScreen(goTo(state, 'ready'), facts(extra), t).rows ?? [];
  assert.deepEqual(rows(filled('empty')).map((row) => row.id), ['pdfs', 'tutor', 'ink']);
  const notes = rows(filled(), {obsidian: '/casa/cofre'}).at(-1);
  assert.equal(notes?.value, 'Documentos/Summa');
  assert.equal(notes?.arg, '/casa/cofre');
  assert.equal(notes?.extra?.action, 'notes');
  assert.equal(rows({...filled(), notes: '/casa/cofre'}, {obsidian: '/casa/cofre'}).at(-1)?.arg, undefined);
});

test('sem captura no sistema, "Outro programa" não aparece', () => {
  const args = (canCapture = true) => describeScreen(goTo(filled(), 'ink'), facts({canCapture}), t).choices?.map((choice) => choice.arg);
  assert.deepEqual(args(), ['xournal', 'other', 'paper']);
  assert.deepEqual(args(false), ['xournal', 'paper']);
});

test('as barras refinam a cada passo, até virarem a área embaixo da curva', () => {
  const layout = sceneLayout(1440, 900, 609);
  const counts = [0, 1, 2, 3, 4, 5].map((step) => sceneBars(layout, 1440, step).length);
  assert.ok(counts.every((count, i) => !i || count > counts[i - 1]), String(counts));
  assert.ok(sceneGap(layout, 4) > 0);
  assert.equal(sceneGap(layout, 5), 0);
});

test('o desenho vai até a borda direita e não passa por cima do texto', () => {
  for (const [width, height, text] of [[1920, 1080, 643], [1440, 900, 609], [1280, 720, 598], [900, 520, 571], [620, 800, 536]]) {
    const layout = sceneLayout(width, height, text);
    for (let step = 0; step <= 5; step++) {
      const bars = sceneBars(layout, width, step), last = bars[bars.length - 1];
      assert.ok(last.x + last.width >= width, `${width} passo ${step}: falta a borda direita`);
      for (const bar of bars.filter((one) => one.height && one.x < text)) assert.ok(bar.height <= layout.low, `${width} passo ${step}: barra sobre o texto`);
    }
  }
});

test('no carregamento as barras partem do mesmo toco e sobem uma por vez, sem descer', () => {
  for (const width of [1280, 1440]) {
    const layout = sceneLayout(width, 900, 609);
    /* A lasca cortada pela borda sobe com a última barra inteira. */
    const whole = sceneBars(layout, width, 3).filter((bar) => width - bar.x > bar.width * 0.3).length;
    const heights = sceneBars(layout, width, 3).map((bar) => bar.height);
    const shown = (/** @type {number} */ percent) => sceneBars(layout, width, 3, percent).map((bar) => bar.height * bar.scale);
    const stub = shown(0)[0];
    for (const percent of [-1, 0]) assert.ok(shown(percent).every((height) => Math.abs(height - stub) < 0.01), 'todas no mesmo ponto de partida');
    assert.ok(shown(100).every((height, i) => Math.abs(height - heights[i]) < 0.01));
    let before = shown(0);
    for (let percent = 1; percent <= 100; percent++) {
      const now = shown(percent), moving = now.slice(0, whole).filter((height, i) => height > stub + 0.01 && height < heights[i] - 0.01);
      assert.ok(now.every((height, i) => height >= before[i]), `${percent}% desceu`);
      assert.ok(moving.length <= 1, `${percent}%: mais de uma subindo`);
      before = now;
    }
  }
  assert.deepEqual(loadingScales([10, 20], 2, 50), [1, 0.1]);
});

/* ---------- a conta ---------- */

const oauthRow = (/** @type {string} */ id, status = 'off') => ({id, name: id, status, environment: false, command: '', plan: undefined, methods: [{id: 'browser', type: 'oauth', label: '', hasForm: false, usable: true}]});

/** @param {Record<string, any>} [desk] */
function harness(desk = {}, program = {found: '/bin/opencode', installable: true}) {
  const seen = /** @type {string[]} */ ([]);
  const calls = /** @type {any[]} */ ([]);
  const world = {screen: 'tutor', link: '', ready: false, accountId: ''};
  const note = (/** @type {string} */ name, /** @type {Function} */ run) => async (/** @type {any} */ ...args) => { calls.push([name, ...args]); return run(...args); };
  const all = {
    getConfig: async () => ({detectedOpenCode: '/bin/opencode'}),
    openCodeInstall: async () => ({ok: true, binary: '/bin/opencode'}),
    opencodeProviders: async () => ({state: 'ready', providers: [oauthRow('openai')], others: [{...oauthRow('openrouter'), methods: [{id: '', type: 'key', label: '', hasForm: false, usable: true}]}]}),
    opencodeProviderLoginStart: async () => ({ok: true, kind: 'oauth', attemptID: 'a1', url: 'https://exemplo.com', mode: 'auto', browser: true, expiresInMs: 60_000}),
    opencodeProviderLoginStatus: async () => ({status: 'complete', relinked: true}),
    opencodeProviderLoginComplete: async () => ({ok: true, relinked: true}),
    opencodeProviderLoginCancel: async () => ({ok: true}),
    opencodeProviderLoginOpen: async () => ({ok: true}),
    opencodeKeySave: async () => ({ok: true, relink: {relinked: true}}),
    ...desk,
  };
  const flow = createAccountFlow({
    desk: Object.fromEntries(Object.entries(all).map(([name, run]) => [name, note(name, run)])),
    show: (screen) => { world.screen = screen; seen.push(screen); }, screen: () => world.screen, paint: () => {},
    choose: (account, ready) => { world.accountId = account.id; world.ready = ready; },
    relink: async () => { world.link = 'online'; }, link: () => world.link, t, text: String, sleep: async () => {},
  });
  flow.setProgram({found: '', old: '', ...program});
  return {flow, seen, calls, world, names: () => calls.map(([name]) => name)};
}

test('sem navegador, o código do site ainda tem onde entrar', async () => {
  const start = async () => ({ok: true, kind: 'oauth', attemptID: 'a1', url: 'https://exemplo.com', mode: 'code', browser: false});
  const {flow, world, calls} = harness({opencodeProviderLoginStart: start}, {found: '/bin/opencode'});
  await flow.pick(ACCOUNTS.openai);
  assert.equal(world.screen, 'noBrowser');
  assert.equal(flow.login.byCode, true);
  await flow.submit('1234');
  assert.deepEqual(calls.find(([name]) => name === 'opencodeProviderLoginComplete'), ['opencodeProviderLoginComplete', {attemptID: 'a1', code: '1234'}]);
  assert.equal(world.screen, 'connected');
});

test('escolher a conta instala o programa e segue para a entrada dela', async () => {
  const {flow, seen, world, names} = harness({}, {found: '', installable: true});
  await flow.pick(ACCOUNTS.openai);
  assert.deepEqual(seen, ['install', 'signIn', 'signIn', 'connected']);
  assert.ok(names().indexOf('openCodeInstall') < names().indexOf('opencodeProviderLoginStart'));
  assert.deepEqual([world.accountId, world.ready], ['openai', true]);
});

test('a fase sem número, depois do download, não faz as barras descerem', async () => {
  const {flow} = harness({openCodeInstall: () => new Promise(() => {})}, {found: '', installable: true});
  void flow.pick(ACCOUNTS.openai);
  await new Promise((resolve) => setImmediate(resolve));
  const reached = [{phase: 'download', percent: 40}, {phase: 'download', percent: 30}, {phase: 'verify'}].map((payload) => { flow.progress(payload); return flow.install.reached; });
  assert.deepEqual(reached, [40, 40, 40]);
  assert.equal(flow.install.percent, -1, 'o texto não inventa número');
});

test('quem segue enquanto baixa não é puxado de volta', async () => {
  /** @type {(value: any) => void} */ let done = () => {};
  const {flow, seen, world} = harness({openCodeInstall: () => new Promise((resolve) => { done = resolve; })}, {found: '', installable: true});
  const running = flow.pick(ACCOUNTS.openai);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(flow.install.running, true);
  world.screen = 'ink';
  done({ok: true, binary: '/bin/opencode'});
  await running;
  assert.equal(world.screen, 'ink');
  assert.deepEqual(seen, ['install']);
  assert.equal(flow.install.running, false);
});

test('a falha da instalação guarda o código, não a mensagem crua', async () => {
  const {flow, world} = harness({openCodeInstall: async () => ({ok: false, code: 'space', message: 'ENOSPC /Users/ana'})}, {found: '', installable: true});
  await flow.pick(ACCOUNTS.free);
  assert.equal(world.screen, 'installError');
  assert.deepEqual([flow.install.code, flow.install.detail], ['space', '']);
});

test('sem instalação automática ou com programa antigo, a tela diz antes de baixar', async () => {
  const none = harness({}, {found: '', installable: false});
  await none.flow.pick(ACCOUNTS.xai);
  assert.equal(none.world.screen, 'installError');
  assert.equal(none.flow.install.code, 'unsupported');
  const old = harness({}, /** @type {any} */ ({found: '', old: '1.0.220', installable: true}));
  await old.flow.pick(ACCOUNTS.xai);
  assert.equal(old.world.screen, 'old');
  assert.equal(old.names().includes('openCodeInstall'), false);
});

test('conta que já estava ligada não pede entrada de novo', async () => {
  const {flow, names, world} = harness({opencodeProviders: async () => ({state: 'ready', providers: [oauthRow('openai', 'connected')], others: []})});
  await flow.pick(ACCOUNTS.openai);
  assert.equal(world.screen, 'connected');
  assert.equal(names().includes('opencodeProviderLoginStart'), false);
});

test('navegador fechado, código e prazo têm tela própria', async () => {
  const start = (/** @type {any} */ extra) => async () => ({ok: true, kind: 'oauth', attemptID: 'a1', url: 'https://exemplo.com', mode: 'auto', browser: true, ...extra});
  const closed = harness({opencodeProviderLoginStart: start({browser: false})});
  await closed.flow.pick(ACCOUNTS.openai);
  assert.ok(closed.seen.includes('noBrowser'));
  const code = harness({opencodeProviderLoginStart: start({mode: 'code'})});
  await code.flow.pick(ACCOUNTS.openai);
  assert.equal(code.world.screen, 'code');
  await code.flow.submit('  1234  ');
  assert.deepEqual(code.calls.find(([name]) => name === 'opencodeProviderLoginComplete')?.[1], {attemptID: 'a1', code: '1234'});
  assert.equal(code.world.screen, 'connected');
  const late = harness({opencodeProviderLoginStatus: async () => ({status: 'expired'})});
  await late.flow.pick(ACCOUNTS.openai);
  assert.equal(late.world.screen, 'expired');
});

test('chave recusada fica no campo, com o motivo; a chave não sobra em lugar nenhum', async () => {
  const {flow, world} = harness({opencodeKeySave: async () => ({ok: false, outcome: 'rejected', message: 'x'})});
  await flow.pick(ACCOUNTS.free);
  assert.equal(world.screen, 'zenKey');
  await flow.submit('   ');
  assert.equal(flow.login.error, pt['setup.key.needed']);
  await flow.submit('sk-inventada-123456');
  assert.equal(flow.login.error, pt['setup.zenKey.refused']);
  assert.equal(world.ready, false);
  assert.doesNotMatch(JSON.stringify([flow.login, flow.install, flow.program()]), /inventada/);
});

test('o tutor que não responde depois da conta não vira "pronto"', async () => {
  const {flow, world} = harness();
  world.link = 'error';
  const relinked = harness({opencodeProviders: async () => ({state: 'timeout'})});
  await relinked.flow.pick(ACCOUNTS.openai);
  assert.equal(relinked.world.screen, 'silent');
  assert.equal(relinked.world.ready, false);
  assert.equal(flow.login.waiting, '');
});

test('sair no meio cancela a entrada e a resposta atrasada é descartada', async () => {
  /** @type {(value: any) => void} */ let answer = () => {};
  const {flow, world, calls, seen} = harness({opencodeProviderLoginStatus: () => new Promise((resolve) => { answer = resolve; })});
  const running = flow.pick(ACCOUNTS.openai);
  while (!calls.some(([name]) => name === 'opencodeProviderLoginStatus')) await new Promise((resolve) => setImmediate(resolve));
  await flow.leave();
  world.screen = 'tutor';
  answer({status: 'complete'});
  await running;
  assert.deepEqual(calls.find(([name]) => name === 'opencodeProviderLoginCancel')?.[1], {attemptID: 'a1'});
  assert.equal(world.screen, 'tutor');
  assert.equal(seen.includes('connected'), false);
});

test('a lista completa espera o programa e entra pelo plano de cada serviço', async () => {
  const {flow, world} = harness({}, {found: '', installable: true});
  await flow.openCatalog();
  assert.equal(world.screen, 'catalog');
  assert.deepEqual(flow.services().map(({id}) => id), ['openai', 'openrouter']);
  await flow.pick({id: 'openrouter', name: 'OpenRouter', how: 'any'});
  assert.equal(world.screen, 'apiKey');
});

test('o progresso não volta para trás', () => {
  const {flow} = harness();
  flow.install.running = true;
  flow.progress({phase: 'download', percent: 60});
  flow.progress({phase: 'download', percent: 40});
  assert.equal(flow.install.percent, 60);
  flow.progress({phase: 'verify'});
  assert.deepEqual([flow.install.phase, flow.install.percent], ['verify', -1]);
});

test('trocar de matéria tira o leitor da matéria anterior do segundo lugar', () => {
  const source = fs.readFileSync(new URL('../casca-real/src/support.mjs', import.meta.url), 'utf8');
  const attach = source.match(/export function attachPanels\(panels\)\{[\s\S]*?\n\}/)?.[0].replace('export ', '');
  assert.ok(attach);
  const node = (/** @type {string} */ cls = '') => {
    /** @type {any} */ const self = {children: [], parent: null, classList: {contains: (/** @type {string} */ name) => name === cls}};
    self.append = (/** @type {any} */ child) => { child.remove(); child.parent = self; self.children.push(child); };
    self.remove = () => { if (self.parent) self.parent.children = self.parent.children.filter((/** @type {any} */ item) => item !== self); self.parent = null; };
    return self;
  };
  const grid = node();
  const run = new Function('$', 'document', `let slot=null,body=null;const apply=()=>{};${attach};return {attachPanels,body:()=>body};`)(() => grid, {createElement: () => node()});
  const reader = () => ({el: node('pdf-panel')});
  run.attachPanels([reader(), reader()]);
  const second = reader();
  run.attachPanels([reader(), second]);
  assert.deepEqual(run.body().children, [second.el]);
});
