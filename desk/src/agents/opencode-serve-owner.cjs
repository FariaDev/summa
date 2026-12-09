// @ts-check
'use strict';

/* Dono do `opencode serve` da Mesa (#57): UM servidor por app, que a Mesa sobe
   na primeira conversa OpenCode, reaproveita nas seguintes e encerra ao sair.

   - Partida: `sweepAtBoot()` recolhe só o servidor que o ledger do runtime
     registrou (ver `opencode-orphans.cjs`); nunca procura por nome.
   - A chave do Zen entra no ambiente do filho na hora de subir. Trocar ou
     remover a chave muda a impressão digital (sha256, só na memória) e o
     próximo `acquire()` sobe outro servidor; a chave nunca vai para log.
   - Servidor que caiu sozinho é trocado no próximo `acquire()`.
   - Tudo de fora entra por parâmetro (`start`, `sweep`, `findBinary`, `keyEnv`):
     o teste usa o `fake-opencode.mjs` e não abre o binário real. */

const crypto = require('node:crypto');
const fs = require('node:fs');
const {startOpenCodeServer} = require('./opencode-process.cjs');
const {sweepOrphans} = require('./opencode-orphans.cjs');
const {message} = require('../i18n.mjs');

/**
 * @typedef {import('./opencode-process.cjs').OpenCodeServer} OpenCodeServer
 * @typedef {{baseUrl: string, password: string, binary: string, pid?: number}} ServeLease
 */

/** @param {Record<string, string>} env @returns {string} */
function fingerprint(env) {
  return crypto.createHash('sha256').update(String(env.OPENCODE_API_KEY || '')).digest('hex');
}

/**
 * Cria o dono do servidor.
 * @param {{findBinary: () => string, keyEnv: () => Record<string, string> | Promise<Record<string, string>>, baseEnv?: () => Record<string, string|undefined>, settingsPrint?: () => string,
 *   cwd: string, ledgerDir: string, log?: (area: string, line: string) => void,
 *   start?: typeof startOpenCodeServer, sweep?: typeof sweepOrphans}} deps
 * @example const owner = createServeOwner({findBinary, keyEnv: () => opencodeHost.keyEnv(), cwd, ledgerDir: runtime});
 */
function createServeOwner({findBinary, keyEnv, baseEnv = () => process.env, settingsPrint = () => '', cwd, ledgerDir, log = () => {}, start = startOpenCodeServer, sweep = sweepOrphans}) {
  /** @type {OpenCodeServer|null} */
  let server = null;
  let serverPrint = '';
  /** @type {{generation: number, promise: Promise<ServeLease>, print?: string, binary?: string, revalidation?: Promise<void>, printSettled?: Promise<void>, resolvePrint?: () => void}|null} */
  let starting = null;
  /** @type {Promise<ServeLease>|null} */
  let authStarting = null;
  /** @type {AbortController|null} */
  let startController = null;
  /* Época da subida (só cresce): `stop()` e o cancelamento total invalidam a
     época, e o `launch` só publica o servidor se a época ainda for a dele. Se o
     `start` resolve depois da época ter mudado (sinal chegou depois do spawn ou
     o `start` não honra o abort), o recém-nascido é parado na hora em vez de
     ficar vivo sem dono. */
  let launchGeneration = 0;
  /* Quem espera a subida: cada `acquire()` ganha um lugar nesta lista. Como a
     subida é dividida (principal + lateral + rascunho), cancelar é desistir do
     PRÓPRIO lugar — a subida só aborta quando ninguém mais espera (#57). */
  /** @type {{seat?: Record<string, any>, resolve: (lease: ServeLease) => void, reject: (error: unknown) => void, settled: boolean}[]} */
  let waiters = [];

  /* Cancelar desiste da subida em nome de quem pediu (`seat`, um por adaptador):
     uma conversa já ligada ou a que chegou primeiro não pode derrubar a espera
     da outra. O servidor já pronto continua para todas.

     `keepStarting` separa a navegação da desistência da pessoa (#538): trocar
     de matéria/sessão com a primeira subida em voo não pode jogar fora o
     `opencode serve` que já estava nascendo (o servidor é um só; a conversa é
     que muda). A subida segue e publica o servidor para o próximo `acquire`,
     que chega logo depois. Cancelar a chamada ou sair do app aborta de
     verdade. */
  function cancelStarting(seat, {keepStarting = false, reason = ''} = {}) {
    const mine = waiters.filter((entry) => entry.seat === seat);
    if (!mine.length) return;
    waiters = waiters.filter((entry) => entry.seat !== seat);
    for (const entry of mine) {
      entry.settled = true;
      entry.reject(notSent(Error(message('tutor.error.cancelled'))));
    }
    log('opencode', `espera da subida cancelada${reason ? ` (${reason})` : ''}; segue(m) ${waiters.length}`);
    if (waiters.length > 0) return;
    if (keepStarting && starting && starting.generation === launchGeneration) {
      /* A navegação só troca a conversa: o servidor que está subindo continua e
         o próximo `acquire` o recebe pronto, sem uma segunda subida (#538). */
      log('opencode', 'subida em voo mantida para a próxima conversa');
      return;
    }
    if (starting && starting.generation === launchGeneration) log('opencode', 'subida do servidor abortada; nenhuma conversa espera');
    try { startController?.abort(); } catch { /* já cancelado */ }
    /* Cancelamento total invalida a época: o `launch` em voo (só o da chave —
       a entrada por provedor tem dono próprio no `acquireAuth`) não publica o
       servidor tardio. `starting` sai na hora para um `acquire` logo depois
       não herdar a promessa que já vai rejeitar (#538). */
    if (!authStarting) {
      launchGeneration += 1;
      starting = null;
    }
  }

  async function closeServer() {
    const current = server;
    server = null;
    serverPrint = '';
    try { await current?.stop(); } catch (error) { log('opencode', `servidor não encerrado: ${error.message}`); }
  }

  async function stop() {
    /* A saída derruba tudo: cada espera rejeita como cancelada e a subida
       aborta, em vez de desistir de um lugar só. A época muda para o `launch`
       em voo não publicar o servidor tardio. */
    launchGeneration += 1;
    starting = null;
    const pending = waiters;
    waiters = [];
    for (const entry of pending) {
      if (entry.settled) continue;
      entry.settled = true;
      entry.reject(notSent(Error(message('tutor.error.cancelled'))));
    }
    try { startController?.abort(); } catch { /* já cancelado */ }
    /* Só volta depois do exit real (ou do teto do stop); o `before-quit`
       espera para o serve não ficar órfão (#105). */
    await closeServer();
  }

  /** @param {string} binary @param {Record<string, string>} keys @param {string} print
   *  @param {AbortSignal} [signal] @param {number} [generation] */
  async function launch(binary, keys, print, signal = undefined, generation = launchGeneration) {
    /* Só a subida corrente publica: `stop()` ou o cancelamento total avançam a
       época no meio do caminho, e o `start` tardio (sinal chegou depois do
       spawn ou o `start` não honra o abort) é parado na hora em vez de ficar
       vivo sem dono. A troca de chave passa pela mesma conferência: o
       `closeServer` acima para o antigo, e só esta subida publica o novo. */
    if (generation !== launchGeneration) throw notSent(Error(message('tutor.error.cancelled')));
    await closeServer();
    try { fs.mkdirSync(cwd, {recursive: true}); } catch (error) { log('opencode', `pasta de trabalho não criada: ${error.message}`); }
    const next = await start({binary, cwd, ledgerDir, log, env: {...baseEnv(), ...keys}, signal});
    /* Época mudou enquanto o `start` estava em voo (`stop()` ou cancelamento
       total com ninguém esperando): o recém-nascido não tem dono, então para
       na hora em vez de ficar vivo sem `stop()`. */
    if (generation !== launchGeneration) {
      try { await next?.stop(); } catch (error) { log('opencode', `servidor tardio não encerrado: ${error.message}`); }
      throw notSent(Error(message('tutor.error.cancelled')));
    }
    server = next;
    serverPrint = print;
    next.onExit((code) => {
      if (server !== next) return;
      server = null;
      log('opencode', `servidor saiu sozinho (código ${code}); o próximo envio sobe outro`);
    });
    log('opencode', `servidor da Mesa em ${next.baseUrl} (pid ${next.pid})`);
    return {baseUrl: next.baseUrl, password: next.password, binary: next.binary, pid: next.pid};
  }

  /**
   * O servidor vivo com a chave de agora; sobe ou troca se preciso.
   * @returns {Promise<ServeLease>}
   */
  /* Falha antes de o servidor existir: nada foi escrito no motor, então a
     entrega pode ser repetida (o cartão mostra Reenviar; a fila devolve o
     item). Sem esta marca o envio virava "incerto" e a mensagem ficava presa
     em Enviando (#92/#57 na migração dos testes). */
  /** @param {unknown} error */
  function notSent(error) {
    if (error && typeof error === 'object') /** @type {{notSent?: boolean}} */ (error).notSent = true;
    return error;
  }

  /** @param {{print?: string, binary?: string, resolvePrint?: () => void}} attempt */
  async function acquireReady(attempt) {
    /* Época capturada no ponto de decisão (antes de qualquer `await`): só esta
       subida pode publicar o servidor; `stop()` ou cancelamento total no meio
       do caminho avançam a época e invalidam o tardio. A subida dividida usa a
       mesma época para todos os lugares: cancelar um lugar só (ainda há quem
       espere) não invalida, só o cancelamento total com ninguém esperando. */
    const generation = launchGeneration;
    const controller = new AbortController();
    startController = controller;
    try {
      const keys = await keyEnv();
      /* Ligar ou desligar a busca na web também troca o servidor: o config dela é do servidor. */
      const settings = settingsPrint();
      const print = fingerprint(keys) + settings;
      if (server && serverPrint === print) {
        attempt.print = print;
        attempt.binary = server.binary;
        attempt.resolvePrint?.();
        return {baseUrl: server.baseUrl, password: server.password, binary: server.binary, pid: server.pid};
      }
      const binary = findBinary();
      if (!binary) {
        /* A tela não mostra caminho nem variável; o log guarda o que foi procurado. */
        log('opencode', 'binário não encontrado; procurei LEARNING_DESK_OPENCODE, a cópia da Mesa no runtime, ~/.opencode/bin/opencode e o PATH');
        throw notSent(Error(message('err.opencode.notFound')));
      }
      attempt.print = print;
      attempt.binary = binary;
      /* O print assentou: quem se juntou durante a leitura da chave pode
         revalidar agora, sem esperar o servidor subir (#654). */
      attempt.resolvePrint?.();
      return await launch(binary, keys, print, controller.signal, generation);
    } catch (error) {
      throw notSent(error);
    } finally {
      attempt.resolvePrint?.();
      if (startController === controller) startController = null;
    }
  }

  /** @param {Record<string, any>} [seat] quem espera: `cancelStarting(seat)` desiste só deste lugar */
  function acquire(seat) {
    /* Cada chamada ganha o seu lugar na espera, mas a subida é uma só: duas
       chamadas juntas dividem o mesmo `starting` mesmo com a chave vindo do
       cofre assíncrono. Quem cancela rejeita só o próprio lugar (#57). */
    /** @type {{seat?: Record<string, any>, resolve: (lease: ServeLease) => void, reject: (error: unknown) => void, settled: boolean}|null} */
    let entry = null;
    const waiting = new Promise((resolve, reject) => { entry = {seat, resolve, reject, settled: false}; });
    waiters.push(/** @type {NonNullable<typeof entry>} */ (entry));
    ensureStarting().catch(() => {});
    /* O `catch` acima segura a subida órfã (ninguém mais esperando): cada
       lugar recebe o seu desfecho pela lista, nunca pela subida dividida. */
    return waiting;
  }

  /* A subida guardada pela navegação leu a config do servidor no instante em
     que a chave saiu do cofre. Se Salvar/restaurar mudou a busca na web, o
     binário ou a chave do provedor antes de a conversa nova chegar, o servidor
     nasceria com a config velha (#538, #591). Revalida no `acquire` que se
     junta comparando a configuração inteira da subida — o `print` (impressão
     da chave + busca na web) guardado no `attempt` e o binário — com a de
      agora, e aborta a guardada se divergir; as esperas existentes passam para
     a subida nova. A chave vem do cofre assíncrono, então a revalidação lê a
     chave de novo antes de decidir. Quem se junta durante a leitura da chave
     espera o print assentar e revalida então (#654): desistir dela herdava o
     servidor com a chave velha. */
  async function revalidateKept(attempt) {
    if (attempt.printSettled) await attempt.printSettled.catch(() => {});
    if (attempt.print === undefined) return;
    let print;
    try { print = fingerprint(await keyEnv()) + settingsPrint(); }
    catch { return; }
    /* A subida assentou ou foi substituída enquanto a chave era lida: quem a
       substituiu já decidiu com a config de agora, e o `acquireReady` confere
       o `serverPrint` antes de reaproveitar um servidor pronto. */
    if (starting !== attempt || attempt.generation !== launchGeneration) return;
    let changed = print !== attempt.print;
    try { changed = changed || attempt.binary !== findBinary(); }
    catch { /* binário sumiu agora: a subida nova trata a falta */ }
    if (!changed) return;
    log('opencode', 'configuração do servidor mudou durante a subida; recomeçando com a nova');
    try { startController?.abort(); } catch { /* já cancelado */ }
    launchGeneration += 1;
    starting = null;
  }

  function startNewAttempt() {
    /* `starting` é marcado antes do primeiro await: duas chamadas juntas
       dividem a mesma subida mesmo com a chave vindo do cofre assíncrono. */
    /* Espera a subida da entrada por provedor: duas subidas em paralelo deixariam
       a primeira sem dono, porque `launch` só para o servidor já registrado. */
    /* Quem desistiu enquanto a entrada subia não dispara subida nova: sem
       ninguém esperando, o encadeamento rejeita como cancelado (#57). */
    const generation = launchGeneration;
    /** @type {{generation: number, promise: Promise<ServeLease>, print?: string, binary?: string, revalidation?: Promise<void>, printSettled: Promise<void>, resolvePrint: () => void}} */
    let attempt;
    /** @type {() => void} */
    let resolvePrint = () => {};
    const printSettled = new Promise((resolve) => { resolvePrint = () => resolve(undefined); });
    const afterAuth = authStarting ? authStarting.catch(() => {}) : Promise.resolve();
    const promise = afterAuth.then(() => {
      /* A época pode ter mudado na espera da entrada: esta subida não é mais
         a dona do servidor e não pode fechar o de uma conversa nova. */
      if (generation !== launchGeneration) throw notSent(Error(message('tutor.error.cancelled')));
      if (waiters.length === 0) throw notSent(Error(message('tutor.error.cancelled')));
      return acquireReady(attempt);
    }).then(
      async (lease) => {
        /* Uma conversa que se juntou à subida guardada pediu revalidação: a
           entrega espera a decisão, para o servidor nascido com a config velha
           não chegar a quem esperava a nova. Se divergiu, a revalidação
           abortou e invalidou a época, e quem assenta as esperas é a subida
           nova (#591). A promessa é capturada antes de esperar: ao assentar,
           a revalidação sai do attempt e a próxima conversa lê de novo. */
        attempt.resolvePrint();
        const revalidation = attempt.revalidation;
        if (revalidation) await revalidation.catch(() => {});
        if (starting && starting !== attempt && starting.generation === launchGeneration) return starting.promise;
        settleWaiters(generation, null, lease);
        return lease;
      },
      async (error) => {
        /* Espelha a entrega: se uma conversa se juntou pedindo revalidação, o
           erro desta subida espera a decisão. Divergiu, quem assenta as
           esperas é a subida nova e o erro da mantida não chega a quem
           esperava a config nova; sem divergência, o erro é o desfecho (#591).
           O resolvePrint destrava a revalidação de caminhos que nem chegaram
           ao acquireReady (época invalida na espera da entrada por provedor). */
        attempt.resolvePrint();
        const revalidation = attempt.revalidation;
        if (revalidation) await revalidation.catch(() => {});
        if (starting && starting !== attempt && starting.generation === launchGeneration) return starting.promise;
        settleWaiters(generation, error, null);
        throw error;
      },
    );
    attempt = {generation, promise, printSettled, resolvePrint};
    starting = attempt;
    return promise;
  }

  /** Publica a revalidação em voo no attempt e limpa o cache ao assentar
   *  (só se ainda for a corrente: uma encadeada pode tê-la substituído). */
  function shareRevalidation(kept, revalidation) {
    kept.revalidation = revalidation;
    const clearRevalidation = () => { if (kept.revalidation === revalidation) kept.revalidation = undefined; };
    revalidation.then(clearRevalidation, clearRevalidation);
  }

  function ensureStarting() {
    /* Subida de uma época já invalidada (cancelamento ou saída) não é
       herdada: o `acquire` novo abre a dele. Antes, ele entrava na promessa
       que estava para rejeitar e a conversa nova caía em "Chamar de novo"
       mesmo com o servidor subindo (#538). */
    if (starting && starting.generation === launchGeneration) {
      const kept = starting;
      /* A revalidação é compartilhada só ENQUANTO está em voo: duas conversas
         que chegam juntas dividem a mesma leitura da chave e a mesma
         decisão, mas ao assentar o cache limpa e a próxima conversa que se
         junta lê a config de novo — a troca pode ter acontecido depois da
         decisão anterior, e uma leitura que falhou não pode valer para sempre
         (#591, revisão). */
      if (!kept.revalidation) shareRevalidation(kept, revalidateKept(kept));
      /* Print já assentado: a leitura em voo pode ter capturado a chave ANTES
         deste join (#654) — relê em série quando ela assentar, em vez de
         herdar a decisão alheia. Antes do print, todos esperam a mesma. */
      else if (kept.print !== undefined) shareRevalidation(kept, (kept.revalidation ?? Promise.resolve()).catch(() => {}).then(() => revalidateKept(kept)));
      return (kept.revalidation ?? Promise.resolve()).then(() => {
        if (starting && starting.generation === launchGeneration) return starting.promise;
        return startNewAttempt();
      });
    }
    return startNewAttempt();
  }

  /** Entrega o desfecho da subida a cada lugar ainda esperando. Só a subida
   *  ainda corrente mexe na lista: a que foi substituída não pode apagar a
   *  espera da conversa nova (#538).
   *  @param {number} generation época da subida que está assentando
   *  @param {unknown} error @param {ServeLease|null} lease */
  function settleWaiters(generation, error, lease) {
    if (!starting || starting.generation !== generation) return;
    const pending = waiters;
    waiters = [];
    starting = null;
    for (const entry of pending) {
      if (entry.settled) continue;
      entry.settled = true;
      if (error) entry.reject(error);
      else entry.resolve(/** @type {ServeLease} */ (lease));
    }
  }

  /**
   * O servidor para a entrada por provedor. Se já existe um servidor vivo,
   * devolve o mesmo SEM chamar `keyEnv`: abrir Configurações não pode pedir o
   * cofre (#104). Sem servidor, sobe um sem `OPENCODE_API_KEY` — as rotas de
   * credencial não usam a chave do Zen, e o `.json`/SQLite de credenciais do
   * OpenCode continua sendo lido pelo próprio servidor.
   * @returns {Promise<ServeLease>}
   */
  function acquireAuth() {
    /* Juntar-se à subida em voo revalida como o acquire (#654): devolver a
       promessa guardada crua entregava credenciais do servidor nascido da
       config velha quando binário/chave trocaram durante a primeira subida.
       O join registra um waiter como o acquire: sem ele, a subida que acorda
       da espera da entrada por provedor (#654, revisão) encontra a lista vazia
       depois que a conversa dona cancelou com keepStarting e rejeita este
       pedido como cancelado, mesmo com o join esperando. O lugar sem seat
       não casa com cancelStarting de conversa nenhuma. */
    if (starting && starting.generation === launchGeneration) {
      /** @type {{seat?: Record<string, any>, resolve: (lease: ServeLease) => void, reject: (error: unknown) => void, settled: boolean}|null} */
      let entry = null;
      const waiting = new Promise((resolve, reject) => { entry = {resolve, reject, settled: false}; });
      waiting.catch(() => {});
      waiters.push(/** @type {NonNullable<typeof entry>} */ (entry));
      return ensureStarting();
    }
    if (server) return Promise.resolve({baseUrl: server.baseUrl, password: server.password, binary: server.binary, pid: server.pid});
    if (authStarting) return authStarting;
    authStarting = (async () => {
      const found = findBinary();
      if (!found) {
        log('opencode', 'binário não encontrado; procurei LEARNING_DESK_OPENCODE, a cópia da Mesa no runtime, ~/.opencode/bin/opencode e o PATH');
        throw Error(message('err.opencode.notFound'));
      }
      return launch(found, {}, fingerprint({}));
    })().finally(() => { authStarting = null; });
    return authStarting;
  }

  /** Recolhe o servidor de uma queda anterior; chamar uma vez na partida. */
  function sweepAtBoot() {
    try {
      const result = sweep({dir: ledgerDir});
      for (const item of result.killed) log('opencode', `servidor órfão da Mesa recolhido (pid ${item.pid})`);
      for (const item of result.skipped) log('opencode', `registro velho não recolhido (pid ${item.pid}: ${item.reason})`);
      return result;
    } catch (error) {
      log('opencode', `recolha de órfãos falhou: ${error.message}`);
      return {killed: [], skipped: [], entry: null};
    }
  }

  return {acquire, acquireAuth, stop, cancelStarting, sweepAtBoot, running: () => server !== null, binary: () => findBinary()};
}

module.exports = {createServeOwner};
