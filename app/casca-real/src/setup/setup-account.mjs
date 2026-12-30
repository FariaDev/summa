// @ts-check
/* A conta do tutor na primeira abertura: a escolha instala o OpenCode, se
   faltar, e segue para a entrada daquela conta. Sem DOM: cada passo chama
   `show(tela)` e quem pinta decide o resto. A chave e o código passam por aqui
   só como argumento; nada os guarda, mostra ou escreve em log. */

import {CURATED, loginPlan, providersResult, providersSettled} from '../opencode-providers-state.mjs';

/** @typedef {import('./setup-flow.mjs').Account} Account */
/** @typedef {import('../opencode-providers-state.mjs').ProviderRow} ProviderRow */

const POLL_MS = 1500;
const CATALOG_TRIES = 12;
const LINK_TRIES = 40;

/** Falha da entrada → tela. O que não está aqui é "não terminou". @type {Record<string, string>} */
const FAILURE_SCREEN = {
  expired: 'expired', cancelled: 'tutor',
  missing: 'silent', old: 'silent', port: 'silent', server: 'silent', timeout: 'silent', unreachable: 'silent',
};

/**
 * @typedef {object} AccountDeps
 * @property {any} desk
 * @property {(screen: string) => void} show
 * @property {() => string} screen a tela de agora
 * @property {() => void} paint
 * @property {(account: Account, ready: boolean) => void} choose
 * @property {(result: any) => Promise<void>} relink religa o tutor depois da conta
 * @property {() => string} link estado do tutor: online, connecting, error ou vazio
 * @property {(key: string) => string} t
 * @property {(raw: unknown) => string} text traduz a mensagem que vem do host
 * @property {(ms: number) => Promise<void>} [sleep]
 */

/** @param {AccountDeps} deps */
export function createAccountFlow({desk, show, screen, paint, choose, relink, link, t, text, sleep = (ms) => new Promise((done) => setTimeout(done, ms))}) {
  /** @type {Account|null} */
  let account = null;
  /* Cada escolha é uma volta nova; a resposta que chega para uma volta velha é descartada. */
  let turn = 0;
  let program = {found: '', old: '', installable: false, platform: ''};
  /* `reached` guarda até onde o download foi: as fases seguintes não têm número, e as barras não descem. */
  const install = {phase: '', percent: -1, reached: 0, code: '', detail: '', running: false};
  const login = {url: '', instructions: '', opened: false, byCode: false, waiting: /** @type {''|'opening'|'browser'|'testing'|'tutor'} */ (''), error: '', command: ''};
  let attempt = '';
  /** @type {ProviderRow[]} */
  let services = [];

  const clearLogin = () => { Object.assign(login, {url: '', instructions: '', opened: false, byCode: false, waiting: '', error: '', command: ''}); attempt = ''; };
  const failed = (/** @type {unknown} */ outcome) => { clearLogin(); show(FAILURE_SCREEN[String(outcome || '')] ?? 'signInFailed'); };

  /** @param {Account} next */
  async function pick(next) {
    await dropAttempt();
    turn++;
    account = next;
    choose(next, false);
    clearLogin();
    if (install.running) { show('install'); return; }
    if (program.found) { await signIn(); return; }
    if (program.old) { show('old'); return; }
    await runInstall();
  }

  async function runInstall() {
    if (install.running) { show('install'); return; }
    if (!program.installable) { Object.assign(install, {code: 'unsupported', detail: ''}); show('installError'); return; }
    Object.assign(install, {phase: 'prepare', percent: -1, reached: 0, code: '', detail: '', running: true});
    show('install');
    try {
      const result = await desk.openCodeInstall();
      if (!result?.ok) throw Object.assign(Error(String(result?.message || '')), {code: result?.code});
      await detect(String(result.detected?.detectedOpenCode || result.binary || ''));
      install.running = false;
    } catch (error) {
      /* O código escolhe o texto; a mensagem técnica fica no log do host. */
      const code = String(/** @type {any} */ (error)?.code || 'failed');
      Object.assign(install, {running: false, percent: -1, code, detail: code === 'extract' ? text(/** @type {any} */ (error)?.message) : ''});
    }
    if (screen() !== 'install') { paint(); return; }
    if (install.code) show('installError');
    else await signIn();
  }

  /** Relê o que o host acha do programa. @param {string} [known] */
  async function detect(known = '') {
    try {
      const data = await desk.getConfig();
      program = {...program, found: String(data?.detectedOpenCode || known), old: String(data?.detectedOpenCodeOldVersion || '')};
    } catch { program = {...program, found: known || program.found}; }
    return program.found;
  }

  async function signIn() {
    if (!account) return;
    if (!account.id) { await openCatalog(); return; }
    const mine = turn;
    clearLogin();
    if (account.how === 'zen') { show('zenKey'); return; }
    login.waiting = 'opening';
    show('signIn');
    const row = await findService(account.id, mine);
    if (mine !== turn) return;
    if (!row) return;
    if (row.status === 'connected') { await finish({relinked: false}); return; }
    const plan = row.plan?.kind ? row.plan : loginPlan(row, preferredOf(account.id));
    if (plan.kind === 'key') { clearLogin(); show('apiKey'); return; }
    if (plan.kind !== 'oauth') { clearLogin(); login.command = row.command || `opencode auth login ${row.id}`; show('command'); return; }
    let next;
    try { next = await desk.opencodeProviderLoginStart({integrationID: account.id, methodID: plan.methodID}); }
    catch { next = {ok: false, outcome: 'unreachable'}; }
    if (mine !== turn) { if (next?.attemptID) desk.opencodeProviderLoginCancel({attemptID: String(next.attemptID)}).catch(() => {}); return; }
    if (!next?.ok) { failed(next?.outcome); return; }
    if (next.kind === 'complete') { await finish(next); return; }
    if (!next.attemptID) { failed('server'); return; }
    attempt = String(next.attemptID);
    Object.assign(login, {url: String(next.url || ''), opened: next.browser === true, instructions: String(next.instructions || '')});
    const byCode = next.mode === 'code';
    login.byCode = byCode;
    login.waiting = byCode ? '' : 'browser';
    show(!login.opened ? 'noBrowser' : byCode ? 'code' : 'signIn');
    if (!byCode) await waitBrowser(mine, Date.now() + Number(next.expiresInMs || 600_000));
  }

  const preferredOf = (/** @type {string} */ id) => CURATED.find((spec) => spec.id === id)?.preferred ?? [];

  /* O serviço recém-ligado devolve a lista vazia por alguns segundos. */
  /** @param {string} id @param {number} mine @returns {Promise<ProviderRow|null>} */
  async function findService(id, mine) {
    const all = await loadServices(mine);
    if (!all) return null;
    const row = all.find((item) => item.id === id);
    if (!row && mine === turn) failed('');
    return row ?? null;
  }

  /** @param {number} mine @returns {Promise<ProviderRow[]|null>} null quando já mostrou a falha */
  async function loadServices(mine) {
    let outcome = 'unreachable';
    for (let tries = 0; tries < CATALOG_TRIES; tries++) {
      if (tries) await sleep(POLL_MS);
      if (mine !== turn) return null;
      let result;
      try { result = providersResult(await desk.opencodeProviders()); } catch { continue; }
      if (mine !== turn) return null;
      if (providersSettled(result)) return [...result.providers, ...result.others];
      outcome = result.state === 'ready' ? 'timeout' : result.state;
      if (outcome === 'missing' || outcome === 'old') break;
    }
    failed(outcome);
    return null;
  }

  /** @param {number} mine @param {number} deadline */
  async function waitBrowser(mine, deadline) {
    for (;;) {
      await sleep(POLL_MS);
      if (mine !== turn) return;
      if (Date.now() >= deadline) { await dropAttempt(); failed('expired'); return; }
      let next;
      try { next = await desk.opencodeProviderLoginStatus({attemptID: attempt}); }
      catch { next = {status: 'failed', outcome: 'unreachable'}; }
      if (mine !== turn) return;
      if (next?.status === 'pending') continue;
      if (next?.status === 'complete') { await finish(next); return; }
      failed(next?.status === 'expired' ? 'expired' : next?.outcome);
      return;
    }
  }

  /** A chave ou o código do campo. @param {string} raw */
  async function submit(raw) {
    const value = raw.trim();
    const at = login.byCode ? 'code' : screen();
    if (login.waiting || !account) return;
    if (!value) { login.error = t(at === 'code' ? 'setup.code.needed' : 'setup.key.needed'); paint(); return; }
    const mine = turn;
    Object.assign(login, {error: '', waiting: 'testing'});
    paint();
    let next;
    try {
      if (at === 'zenKey') next = await desk.opencodeKeySave(value);
      else if (at === 'code') next = await desk.opencodeProviderLoginComplete({attemptID: attempt, code: value});
      else next = await desk.opencodeProviderLoginStart({integrationID: account.id, key: value});
    } catch { next = {ok: false, outcome: 'unreachable'}; }
    if (mine !== turn) return;
    if (next?.ok) { await finish(next.relink ?? next); return; }
    login.waiting = '';
    const outcome = String(next?.outcome || '');
    if (at === 'zenKey') login.error = ['rejected', 'shape', 'invalid'].includes(outcome) ? t('setup.zenKey.refused') : text(next?.message) || t('setup.key.failed');
    else if (outcome === 'rejected' || outcome === 'invalid') login.error = t(at === 'code' ? 'setup.code.refused' : 'setup.apiKey.refused');
    else { failed(outcome); return; }
    paint();
  }

  /** A conta entrou: religa o tutor e só diz que está pronto quando ele responde. @param {any} result */
  async function finish(result) {
    const mine = turn;
    attempt = '';
    login.waiting = 'tutor';
    paint();
    try { await relink(result); } catch { /* o estado do tutor, abaixo, diz o que houve */ }
    for (let tries = 0; mine === turn && tries < LINK_TRIES && !['online', 'error'].includes(link()); tries++) await sleep(500);
    if (mine !== turn) return;
    const ready = link() === 'online';
    clearLogin();
    if (ready && account) choose(account, true);
    show(ready ? 'connected' : 'silent');
  }

  async function retry() {
    const at = screen();
    turn++;
    if (at === 'installError') { await runInstall(); return; }
    if (at === 'silent') {
      /* O tutor calou antes da escolha: a lista de serviços volta. */
      if (account?.how === 'any' && !account.id) { await openCatalog(); return; }
      const mine = turn;
      login.waiting = 'tutor';
      paint();
      if (program.found && account?.how !== 'zen') {
        const row = (await loadServices(mine))?.find((item) => item.id === account?.id);
        if (mine !== turn || screen() !== 'silent' || !login.waiting) return;
        if (row && row.status !== 'connected') { await signIn(); return; }
      }
      await finish({relinked: true});
      return;
    }
    await signIn();
  }

  /** Todos os serviços do OpenCode. A lista vem do programa, então ele vem antes. */
  async function openCatalog() {
    turn++;
    if (!program.found) {
      account = {id: '', name: '', how: 'any'};
      if (program.old) show('old'); else await runInstall();
      return;
    }
    const mine = turn;
    services = [];
    show('catalog');
    const all = await loadServices(mine);
    if (!all || mine !== turn) return;
    services = all;
    paint();
  }

  async function dropAttempt() {
    const id = attempt;
    attempt = '';
    if (!id) return;
    try { await desk.opencodeProviderLoginCancel({attemptID: id}); } catch { /* já saiu */ }
  }

  return {
    install, login, pick, submit, retry, runInstall, detect,
    program: () => program,
    /** @param {Partial<typeof program>} facts */
    setProgram(facts) { program = {...program, ...facts}; },
    services: () => services.map(({id, name}) => ({id, name})),
    /* Quem sai da tela larga a espera; a instalação segue por baixo. */
    async leave() { turn++; await dropAttempt(); clearLogin(); },
    async openAgain() {
      if (!attempt) return;
      const result = await desk.opencodeProviderLoginOpen({attemptID: attempt}).catch(() => null);
      if (!result?.ok) { login.opened = false; show('noBrowser'); }
    },
    openCatalog,
    /** O programa escolhido à mão. @param {string} found @param {string} old */
    async adopt(found, old) {
      program = {...program, found, old};
      Object.assign(install, {code: '', detail: ''});
      if (found && account) { turn++; await signIn(); } else if (old) show('old');
    },
    /** @param {any} payload */
    progress(payload) {
      if (!install.running) return;
      const percent = Number(payload?.percent);
      const next = percent >= 0 ? Math.min(100, percent) : -1;
      install.phase = String(payload?.phase || install.phase);
      install.percent = next < 0 ? -1 : Math.max(install.percent, next);
      install.reached = Math.max(install.reached, next);
      paint();
    },
  };
}
