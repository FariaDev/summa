// @ts-check
/* Provedores e chave do Zen (B.6): o lugar de `desk/opencode-host.cjs`
   (chave: testar/guardar/remover, área de transferência, auth.json) e de
   `desk/opencode-providers-host.cjs` (lista de integrações e login
   OAuth/chave) na casca Tauri. O transporte continua o do tutor fake
   (B.3): com o tutor ligado, a lista e o login falam com o serve falso
   pelos mesmos caminhos `/api/integration…`; desligado, o estado é o do
   host fiel sem binário (missing) ou com binário sem servidor
   (unreachable — subir o OpenCode real é dono da etapa do tutor/servidor,
   ver RESULTADO-B6). A chave mora no cofre do sistema pelo Rust (`cofre.rs`) e
   nunca volta ao renderer: só a máscara do núcleo sai daqui. */
import {needsModelProof, normalizeAttempt, normalizeAttemptStatus, providerView, safeReason} from './src/opencode-providers-state.mjs';

/**
 * @typedef {{
 *   invoke: (comando: string, args?: Record<string, unknown>) => Promise<unknown>,
 *   registrarReal: (metodo: string, detalhe?: unknown) => void,
 *   registrarChamada: (metodo: string, detalhe?: unknown) => void,
 *   tutorLigado: () => boolean,
 *   garantirTutor?: () => Promise<void>,
 *   tutorHttp: (metodo: string, rota: string, corpo?: unknown) => Promise<{status: number, payload: any}>,
 *   tutorOAuthIniciar: (integrationId: string, methodId: string) => Promise<{status: number, payload: any}>,
 *   tutorBinario: () => string,
 *   tutorVersaoAntiga?: () => string,
 *   lerEstado: () => Record<string, any>,
 *   aplicarEstado: (patch: Record<string, unknown>) => Promise<void>,
 *   relinkTutor: () => Promise<{relinked: boolean, busy?: boolean}>,
 *   confirmar: (pedido: {titulo: string, mensagem: string, confirmar: string, cancelar?: string}) => Promise<boolean>,
 *   idioma?: () => string,
 *   binarioConfigurado: () => string,
 *   modeloCorrenteTutor?: () => Promise<string>,
 * }} DepsProvedores
 */

const URL_CONSOLE_PROVEDORES = 'https://opencode.ai/auth';
/** Os textos das confirmações nativas de chave: o catálogo 1.5.3
 *  `freeModels.removeNative.*` / `freeModels.useFileNative.*` +
 *  `common.cancel`, nos dois idiomas (confirm-native.mts:12-39 monta o
 *  pedido fiel a partir deles). A máscara do detalhe da remoção é a
 *  fixa do host fiel (`••••••••`, opencode-host.cjs:236). */
const TEXTOS_CONFIRMACAO_CHAVE_PROVEDORES = {
  'pt-BR': {
    remover: {titulo: 'Apagar a chave do OpenCode?', detalhe: 'A chave •••••••• sai do cofre da Summa e o modelo padrão volta ao grátis.', confirmar: 'Apagar chave'},
    usarArquivo: {titulo: 'Usar a chave do arquivo do OpenCode?', detalheComArquivo: (/** @type {string} */ arquivo) => `A Summa vai ler ${arquivo} e guardar a chave dele no cofre.`, confirmar: 'Usar esta chave'},
    cancelar: 'Cancelar',
  },
  en: {
    remover: {titulo: 'Delete the OpenCode key?', detalhe: 'The •••••••• key leaves Summa\'s vault and the default model goes back to free.', confirmar: 'Delete key'},
    usarArquivo: {titulo: 'Use the key from the OpenCode file?', detalheComArquivo: (/** @type {string} */ arquivo) => `Summa will read ${arquivo} and store its key in the vault.`, confirmar: 'Use this key'},
    cancelar: 'Cancel',
  },
};

const MENSAGENS_DESFECHO = {
  ok: 'freeModels.test.ok',
  invalid: 'freeModels.test.invalid',
  billing: 'freeModels.test.billing',
  network: 'freeModels.test.network',
  shape: 'freeModels.test.shape',
  unexpected: 'freeModels.test.unexpected',
  unreadable: 'err.opencode.keyUnreadable',
  vault: 'freeModels.save.noVault',
  cancelled: 'freeModels.cancelled',
};

/** As mensagens-cabo fiéis de `keyStore.save` (`desk/opencode-key-store.cjs:107-110`):
 *  U+E000 + chave. Numa linha de log com prefixo o `logText` não traduz
 *  (`desk/desk-log.cjs:29`; `desk/src/i18n.mjs:78-79,258-260`), então a chave sai
 *  crua como na 1.5.3 (`desk/opencode-host.cjs:203`). O desfecho vem do código
 *  estável do host (`cofre.rs`, `CofreGravacao.outcome`), nunca do texto de `Err`. */
const MENSAGENS_ERRO_GUARDAR_CHAVE = {
  badKey: '\uE000err.opencode.badKey',
  vaultUnavailable: '\uE000err.opencode.vaultUnavailable',
  notEncrypted: '\uE000err.opencode.notEncrypted',
};

/**
 * A forma que o núcleo aceita como chave digitada (`typedKey` do
 * `freemodels.core.js`): 20 a 200 caracteres de `[0-9A-Za-z_-]`.
 * @param {unknown} chave
 * @returns {boolean}
 */
export function chaveValidaProvedores(chave) {
  return typeof chave === 'string'
    && chave.length >= 20 && chave.length <= 200
    && /^[0-9A-Za-z_-]+$/.test(chave);
}

/**
 * A máscara do núcleo (`mask` fiel): válida mostra o começo e os 4 últimos.
 * @param {string} chave
 * @returns {string}
 */
export function mascaraProvedores(chave) {
  if (!chaveValidaProvedores(chave)) return '••••';
  return `${chave.slice(0, 3)}••••${chave.slice(-4)}`;
}

/**
 * A chave da área de transferência vale quando é `sk-…` no formato do núcleo
 * (`clipboardKey` fiel).
 * @param {unknown} texto
 * @returns {boolean}
 */
export function chaveDaAreaProvedores(texto) {
  return typeof texto === 'string' && texto.startsWith('sk-') && chaveValidaProvedores(texto);
}

/**
 * O desfecho pela resposta HTTP (o `statusFailure` fiel dos provedores).
 * @param {number} status
 * @returns {string}
 */
function falhaPorStatusProvedores(status) {
  if (status === 401 || status === 403) return 'server';
  if (status === 404) return 'notFound';
  if (status === 400 || status === 409) return 'rejected';
  return status >= 500 ? 'server' : 'unreachable';
}

/** O `failureOf` do host fiel (`opencode-providers-host.cjs:63-70`). @param {unknown} erro @returns {string} */
function falhaDeTransporteProvedores(erro) {
  const fonte = /** @type {{name?: string, code?: string, timeout?: boolean}} */ (erro) || {};
  if (['port', 'missing', 'server', 'notFound', 'rejected', 'timeout'].includes(String(fonte.code))) return String(fonte.code);
  if (fonte.name === 'TimeoutError' || fonte.timeout || fonte.code === 'timeout') return 'timeout';
  if (fonte.code === 'ECONNREFUSED') return 'port';
  if (fonte.code === 'ENOENT') return 'missing';
  return 'unreachable';
}

/** A mensagem de erro em texto comum, como `String(error?.message || error)`. @param {unknown} erro @returns {string} */
function mensagemDeErroProvedores(erro) {
  const mensagem = erro && typeof erro === 'object' ? /** @type {{message?: unknown}} */ (erro).message : undefined;
  return String(mensagem || erro);
}

/**
 * Cria os métodos `opencode*` da casca sobre as dependências injetadas.
 * @param {DepsProvedores} deps
 */
export function criarMetodosProvedores(deps) {
  /** @type {Map<string, {integrationID: string, url: string, relinked: boolean, at: number}>} */
  const tentativas = new Map();
  /** @type {string} */
  let candidata = '';
  /** @type {string | null} */
  let binarioDetectadoCache = null;

  const {invoke, registrarReal, tutorLigado, tutorHttp} = deps;
  const registrarLogFiel = typeof deps.registrarLogFiel === 'function' ? deps.registrarLogFiel : () => {};

  /** Os textos de confirmação no idioma resolvido da UI (sem a
   *  dependência, o pt-BR dos fakes antigos). */
  const textosDeChave = () => TEXTOS_CONFIRMACAO_CHAVE_PROVEDORES[deps.idioma?.() === 'en' ? 'en' : 'pt-BR'];

  /** A linha fiel da recusa ao guardar a chave (`desk/opencode-host.cjs:203`),
   *  com a mensagem-cabo da causa; o texto do keyring e a chave nunca entram.
   *  @param {string} desfecho */
  function registrarChaveNaoGuardada(desfecho) {
    const chave = MENSAGENS_ERRO_GUARDAR_CHAVE[desfecho] || MENSAGENS_ERRO_GUARDAR_CHAVE.vaultUnavailable;
    registrarLogFiel('opencode', 'info', `chave não guardada: ${chave}`);
  }

  /* Um diálogo de chave por vez (confirmKeyAberto fiel,
     opencode-host.cjs:86-89): a segunda pede e volta cancelada sem
     abrir outro diálogo por cima do primeiro. */
  let confirmacaoDeChaveAberta = false;

  /**
   * @param {{titulo: string, mensagem: string, confirmar: string}} pedido os textos do catálogo, já no idioma da UI
   * @returns {Promise<boolean>}
   */
  async function confirmarChaveNativa(pedido) {
    if (confirmacaoDeChaveAberta) return false;
    confirmacaoDeChaveAberta = true;
    try {
      return await deps.confirmar({...pedido, cancelar: textosDeChave().cancelar});
    } finally {
      confirmacaoDeChaveAberta = false;
    }
  }

  /** A máscara guardada agora, ou null sem chave (o `peek` fiel sem o
   *  segredo: aqui só a máscara sai do Rust). @returns {Promise<string | null>} */
  async function mascaraGuardadaAgora() {
    const cofre = /** @type {any} */ (await invoke('casca_cofre_status').catch(() => null));
    return cofre?.saved === true ? String(cofre.masked || '') : null;
  }

  /**
   * O binário anunciado: a configuração guardada, o do tutor fake ou o
   * achado no caminho (uma leitura só por sessão).
   * @returns {Promise<string>}
   */
  async function binarioAnunciado() {
    const configurado = deps.binarioConfigurado();
    if (configurado) return configurado;
    if (tutorLigado()) return deps.tutorBinario();
    if (!binarioDetectadoCache) {
      try {
        binarioDetectadoCache = String((await invoke('casca_opencode_detectado')) || '');
      } catch {
        binarioDetectadoCache = '';
      }
    }
    return binarioDetectadoCache;
  }

  /**
   * Testa no Rust uma chave digitada ou guardada.
   * @param {string} [digitada]
   * @returns {Promise<{ok: boolean, outcome: string, message: string, masked?: string}>}
   */
  async function testarChave(digitada = '') {
    const chave = String(digitada || '').trim();
    if (chave && !chaveValidaProvedores(chave)) {
      /* opencode-host.cjs:193: a forma inválida também passa pelo desfecho do teste. */
      registrarLogFiel('opencode', 'info', 'teste da chave: shape');
      return {ok: false, outcome: 'shape', message: MENSAGENS_DESFECHO.shape, masked: mascaraProvedores(chave)};
    }
    const teste = /** @type {any} */ (await invoke('casca_cofre_testar', {chave: chave || null}));
    const desfecho = String(teste?.outcome || 'unexpected');
    if (desfecho === 'unreadable') {
      /* opencode-host.cjs:186-187: chave guardada ilegível devolve `unreadable`
         (a linha ilegível/não lida sai no Rust) antes do `teste da chave` de :193.
         A 1.5.3 devolve só ok, outcome e message, sem masked. */
      return {
        ok: false,
        outcome: 'unreadable',
        message: MENSAGENS_DESFECHO.unreadable,
      };
    }
    /* opencode-host.cjs:193: o desfecho do teste da chave vai ao log fiel. */
    registrarLogFiel('opencode', 'info', `teste da chave: ${desfecho}`);
    return {
      ok: desfecho === 'ok',
      outcome: desfecho,
      message: MENSAGENS_DESFECHO[desfecho] || MENSAGENS_DESFECHO.unexpected,
      masked: String(teste?.masked || (chave ? mascaraProvedores(chave) : '••••')),
    };
  }

  /**
   * Aceita uma chave provada: guarda no cofre, limpa o modelo pago à mão e
   religa o tutor (o `accept` fiel).
   * @param {string} chave
   * @param {string} origem
   */
  async function aceitarChave(chave, origem) {
    const teste = await testarChave(chave);
    if (!teste.ok) return {...teste, relinked: false};
    /** @type {any} */
    let gravacao;
    try {
      gravacao = await invoke('casca_cofre_gravar', {chave});
    } catch {
      /* opencode-host.cjs:203: recusa do cofre (ponte fora do contrato) grava a
         chave crua fiel, não o texto do keyring/cofre. */
      registrarChaveNaoGuardada('vaultUnavailable');
      return {ok: false, outcome: 'vault', message: MENSAGENS_DESFECHO.vault, masked: teste.masked, relinked: false};
    }
    const desfechoCofre = String(gravacao?.outcome || '');
    if (desfechoCofre !== 'ok') {
      /* opencode-host.cjs:203: a recusa do cofre grava a chave crua fiel da causa. */
      registrarChaveNaoGuardada(desfechoCofre);
      return {ok: false, outcome: 'vault', message: MENSAGENS_DESFECHO.vault, masked: teste.masked, relinked: false};
    }
    const mascaraGuardada = String(gravacao?.masked || teste.masked);
    await deps.aplicarEstado({opencodeModel: ''});
    /* opencode-host.cjs:207: a chave guardada com sucesso vai ao log fiel. */
    registrarLogFiel('opencode', 'info', `chave guardada (${origem})`);
    registrarReal('opencodeKeySave', `guardada (${origem}) religa o tutor`);
    const relink = await religarAposLogin();
    return {ok: true, outcome: 'ok', message: MENSAGENS_DESFECHO.ok, masked: mascaraGuardada, relink};
  }

  /** O retorno plano do relink: só `busy===true` vira a marca da UI.
   *  @param {{relinked?: boolean, busy?: boolean} | null | undefined} relink
   *  @returns {{relinked: boolean, busy?: true}} */
  function relinkNormalizado(relink) {
    return {relinked: relink?.relinked === true, ...(relink?.busy === true ? {busy: true} : {})};
  }

  /** Religa o tutor depois de um login completo (o `relinkTutor` fiel).
   *  @returns {Promise<{relinked: boolean, busy?: true}>} */
  async function religarAposLogin() {
    const relink = await deps.relinkTutor().catch(() => ({relinked: false}));
    return relinkNormalizado(relink);
  }

  /** O `relink()` do host de provedores (`opencode-providers-host.cjs:176-181`):
   *  a falha do `relinkTutor` vira linha fiel e `{relinked:false}`. */
  async function religarAposLoginProvedor() {
    try {
      return relinkNormalizado(await deps.relinkTutor());
    } catch (erro) {
      registrarLogFiel('opencode', 'info', `religação depois do login falhou: ${String(mensagemDeErroProvedores(erro) || erro).slice(0, 160)}`);
      return {relinked: false};
    }
  }

  /** O `attempts.delete` da 1.5.3 (`opencode-providers-host.cjs:222,242,272`)
   *  fecha também a tentativa guardada no Rust; sem isso um invoke direto reabria a
   *  URL por até 15 min depois de complete/cancel/remove. */
  async function removerTentativaOAuth(id) {
    tentativas.delete(id);
    await invoke('casca_tutor_oauth_remover', {attemptId: id}).catch(() => {});
  }

  if (typeof deps.registrarConsultaOAuth === 'function') {
    deps.registrarConsultaOAuth(() => tentativas.size > 0);
  }

  return {
    /* ---- chave do Zen (o `createOpenCodeHost` fiel) ---- */
    opencodeStatus: async () => {
      registrarReal('opencodeStatus', 'cofre + autenticação da máquina');
      const estado = deps.lerEstado();
      /** @type {any} */
      let cofre = {saved: false, readable: false, masked: ''};
      try {
        const lido = /** @type {any} */ (await invoke('casca_cofre_status'));
        if (lido && typeof lido === 'object') cofre = lido;
      } catch { /* cofre indisponível: o estado vazio é o honesto */ }
      /** @type {any} */
      let arquivo = {exists: false, display: '~/.local/share/opencode/auth.json'};
      try {
        const lido = /** @type {any} */ (await invoke('casca_auth_info'));
        if (lido && typeof lido === 'object') arquivo = lido;
      } catch { /* idem */ }
      const modeloSalvo = String(estado.opencodeModel || '');
      const modeloTutor = !modeloSalvo && deps.modeloCorrenteTutor
        ? await deps.modeloCorrenteTutor().catch(() => '')
        : '';
      return {
        saved: cofre.saved === true,
        readable: cofre.readable === true,
        masked: cofre.saved ? String(cofre.masked || '••••') : '',
        authFile: {exists: arquivo.exists === true, display: String(arquivo.display || '~/.local/share/opencode/auth.json')},
        model: modeloSalvo || modeloTutor,
        paidConfirmed: estado.opencodePaidOk === true,
        consoleUrl: URL_CONSOLE_PROVEDORES,
      };
    },
    opencodeKeyTest: async (/** @type {any} */ chave) => {
      registrarReal('opencodeKeyTest', chave ? 'chave digitada/colada' : 'chave guardada');
      return await testarChave(typeof chave === 'string' ? chave : '');
    },
    opencodeKeySave: async (/** @type {any} */ chave) => {
      const texto = typeof chave === 'string' ? chave.trim() : '';
      if (!texto || !chaveValidaProvedores(texto)) {
        /* opencode-host.cjs:193: o `accept` fiel chama `test`, que loga o desfecho shape. */
        registrarLogFiel('opencode', 'info', 'teste da chave: shape');
        return {ok: false, outcome: 'shape', message: MENSAGENS_DESFECHO.shape, masked: mascaraProvedores(texto), relinked: false};
      }
      return await aceitarChave(texto, 'campo');
    },
    opencodeKeyRemove: async () => {
      registrarReal('opencodeKeyRemove', 'confirmação nativa antes de apagar');
      const textos = textosDeChave().remover;
      /* A rechecagem fiel (opencode-host.cjs:236-252): a máscara lida
         antes do diálogo é conferida depois dele; trocou, cancela —
         a confirmação antiga nunca apaga a chave nova. */
      const mascaraMostrada = await mascaraGuardadaAgora();
      const confirmado = await confirmarChaveNativa({
        titulo: textos.titulo,
        mensagem: textos.detalhe,
        confirmar: textos.confirmar,
      });
      if (!confirmado) return {ok: false, outcome: 'cancelled', message: MENSAGENS_DESFECHO.cancelled};
      if (await mascaraGuardadaAgora() !== mascaraMostrada) {
        return {ok: false, outcome: 'cancelled', message: MENSAGENS_DESFECHO.cancelled};
      }
      let apagou;
      try {
        apagou = await invoke('casca_cofre_apagar');
      } catch {
        return {ok: false, outcome: 'vault', message: MENSAGENS_DESFECHO.unreadable};
      }
      candidata = '';
      await deps.aplicarEstado({opencodeModel: ''});
      /* opencode-host.cjs:283: a chave removida vai ao log fiel. */
      registrarLogFiel('opencode', 'info', 'chave removida');
      const relink = await religarAposLogin();
      registrarReal('opencodeKeyRemove', `apagada=${apagou === true}`);
      return {ok: true, relink};
    },
    opencodeClipboardPeek: async () => {
      registrarReal('opencodeClipboardPeek', 'área de transferência do sistema');
      candidata = '';
      let texto = '';
      try {
        texto = String((await navigator.clipboard.readText()) || '').trim();
      } catch {
        return {found: false};
      }
      if (!texto || texto.length > 400 || !chaveDaAreaProvedores(texto)) return {found: false};
      candidata = texto;
      return {found: true, masked: mascaraProvedores(texto)};
    },
    opencodeClipboardForget: async () => {
      candidata = '';
      return undefined;
    },
    opencodeClipboardAccept: async () => {
      registrarReal('opencodeClipboardAccept', 'candidata da área de transferência');
      const chave = candidata;
      candidata = '';
      if (!chave) {
        return {ok: false, outcome: 'shape', message: MENSAGENS_DESFECHO.shape, relinked: false};
      }
      return await aceitarChave(chave, 'área de transferência');
    },
    opencodeAuthFileUse: async () => {
      registrarReal('opencodeAuthFileUse', 'auth.json do OpenCode (confirmação nativa)');
      const info = /** @type {any} */ (await invoke('casca_auth_info').catch(() => ({display: '~/.local/share/opencode/auth.json'})));
      const textos = textosDeChave().usarArquivo;
      const confirmado = await confirmarChaveNativa({
        titulo: textos.titulo,
        mensagem: textos.detalheComArquivo(String(info.display || '')),
        confirmar: textos.confirmar,
      });
      if (!confirmado) return {ok: false, outcome: 'cancelled', message: MENSAGENS_DESFECHO.cancelled};
      /** @type {any} */
      const uso = await invoke('casca_auth_usar').catch(() => null);
      if (!uso || typeof uso !== 'object') {
        /* opencode-host.cjs:242: leitura/parse do auth.json que falha vai ao log. */
        registrarLogFiel('opencode', 'info', 'auth.json do OpenCode não lido: ilegível');
        return {ok: false, outcome: 'authFile', message: 'freeModels.authFile.unreadable', relinked: false};
      }
      if (uso.ok !== true) {
        const outcome = String(uso.outcome || 'authFile');
        if (outcome === 'authFile') {
          registrarLogFiel('opencode', 'info', `auth.json do OpenCode não lido: ${uso.code || 'ilegível'}`);
        } else if (outcome === 'vault') {
          /* O teste da chave passou antes de o cofre recusar a gravação;
             a 1.5.3 (`opencode-host.cjs:202-204`) loga o teste e a recusa. */
          registrarLogFiel('opencode', 'info', 'teste da chave: ok');
          registrarChaveNaoGuardada('vaultUnavailable');
        } else if (outcome !== 'noKey') {
          /* opencode-host.cjs:193: o teste da chave do auth.json vai ao log fiel. */
          registrarLogFiel('opencode', 'info', `teste da chave: ${outcome}`);
        }
        return {ok: false, outcome, message: String(uso.message || 'freeModels.authFile.unreadable'), relinked: false};
      }
      /* opencode-host.cjs:193,207: o uso aceito do auth.json testa e guarda a chave. */
      registrarLogFiel('opencode', 'info', 'teste da chave: ok');
      registrarLogFiel('opencode', 'info', 'chave guardada (auth.json do OpenCode)');
      await deps.aplicarEstado({opencodeModel: ''});
      const relink = await religarAposLogin();
      return {ok: true, outcome: 'ok', message: MENSAGENS_DESFECHO.ok, masked: String(uso.masked || '••••'), relink};
    },
    opencodeOpenConsole: async () => {
      registrarReal('opencodeOpenConsole', URL_CONSOLE_PROVEDORES);
      await invoke('casca_opencode_abrir_console', {}).catch(() => {});
      return undefined;
    },
    opencodePaidAck: async () => {
      registrarReal('opencodePaidAck', 'confirmação do modelo pago registrada');
      await deps.aplicarEstado({opencodePaidOk: true});
      return undefined;
    },
    /* ---- provedores e login (o `createOpenCodeProvidersHost` fiel) ---- */
    opencodeProviders: async () => {
      const platform = typeof deps.plataforma === 'function' ? deps.plataforma() : 'darwin';
      const version = deps.tutorVersaoAntiga?.();
      if (version) return {state: 'old', binary: deps.tutorBinario(), version, platform};
      const binario = await binarioAnunciado();
      if (!binario) {
        registrarReal('opencodeProviders', 'missing: nenhum opencode achado');
        return {state: 'missing', binary: '', platform};
      }
      /* Sem ponte ligada, o host fiel sobe o servidor ao listar
         (`acquireAuth` em `opencode-providers-host.cjs`): a lista não
         depende de o tutor já ter conectado; falha de subida vira
         `unreachable` no `catch` abaixo, como na fiel. */
      registrarReal('opencodeProviders', 'GET /api/integration do serve');
      try {
        await deps.garantirTutor?.();
        const resposta = await tutorHttp('GET', '/api/integration', undefined, 15000);
        if (resposta.status !== 200) {
          const outcome = falhaPorStatusProvedores(resposta.status);
          /* opencode-providers-host.cjs:107: a lista não lida vai ao log fiel. */
          registrarLogFiel('opencode', 'info', `provedores não lidos: ${outcome} ${safeReason(`HTTP ${resposta.status}`)}`);
          return {state: outcome === 'notFound' ? 'old' : outcome, binary: binario, platform};
        }
        /** @type {Set<string>|null} */
        let withModels = null;
        if (needsModelProof(resposta.payload)) {
          const modelos = await tutorHttp('GET', '/api/model', undefined, 15000).catch(() => null);
          const lista = modelos?.status === 200 ? modelos.payload?.data ?? modelos.payload : null;
          if (Array.isArray(lista)) withModels = new Set(lista.map((/** @type {any} */ m) => String(m?.providerID || '')));
        }
        return {state: 'ready', ...providerView(resposta.payload, {withModels}), binary: binario, platform};
      } catch (erro) {
        const outcome = falhaDeTransporteProvedores(erro);
        /* opencode-providers-host.cjs:107: a falha de transporte da lista vai ao log fiel. */
        registrarLogFiel('opencode', 'info', `provedores não lidos: ${outcome} ${safeReason(mensagemDeErroProvedores(erro))}`);
        return {state: 'unreachable', binary: binario, platform};
      }
    },
    opencodeProviderLoginStart: async (/** @type {any} */ pedido) => {
      const corpo = pedido && typeof pedido === 'object' ? pedido : {};
      const id = String(corpo.integrationID || '');
      registrarReal('opencodeProviderLoginStart', id);
      if (!tutorLigado()) return {ok: false, outcome: deps.tutorVersaoAntiga?.() ? 'old' : 'missing'};
      try {
        await deps.garantirTutor?.();
        if (corpo.key !== undefined) {
          const chave = String(corpo.key || '');
          if (!chave || chave.length > 400) return {ok: false, outcome: 'rejected'};
          const resposta = await tutorHttp('POST', `/api/integration/${encodeURIComponent(id)}/connect/key`, {key: chave}, 30000);
          if (resposta.status < 200 || resposta.status >= 300) {
            return {ok: false, outcome: [400, 401, 403].includes(resposta.status) ? 'rejected' : falhaPorStatusProvedores(resposta.status)};
          }
          /* opencode-providers-host.cjs:165: login por chave completo vai ao log fiel. */
          registrarLogFiel('opencode', 'info', `login ${id} por chave: completo`);
          return {ok: true, kind: 'complete', ...(await religarAposLoginProvedor())};
        }
        const metodo = String(corpo.methodID || '');
        if (!metodo) return {ok: false, outcome: 'invalid'};
        const resposta = await deps.tutorOAuthIniciar(id, metodo);
        if (resposta.status < 200 || resposta.status >= 300) return {ok: false, outcome: falhaPorStatusProvedores(resposta.status)};
        const tentativa = normalizeAttempt(resposta.payload);
        if (!tentativa) return {ok: false, outcome: 'server'};
        tentativas.set(tentativa.attemptID, {integrationID: id, url: tentativa.url, relinked: false, at: Date.now()});
        /** @type {boolean} */
        let navegador = false;
        if (tentativa.url) {
          try {
            await invoke('casca_tutor_oauth_abrir', {attemptId: tentativa.attemptID});
            navegador = true;
          } catch { navegador = false; }
        }
        /* opencode-providers-host.cjs:156: tentativa OAuth aberta vai ao log fiel. */
        registrarLogFiel('opencode', 'info', `login ${id} por ${metodo}: tentativa aberta`);
        return {ok: true, kind: 'oauth', ...tentativa, browser: navegador};
      } catch (erro) {
        const outcome = falhaDeTransporteProvedores(erro);
        /* opencode-providers-host.cjs:203: a falha do começo do login vai ao log fiel. */
        registrarLogFiel('opencode', 'info', `login ${id} falhou: ${outcome} ${safeReason(mensagemDeErroProvedores(erro))}`);
        return {ok: false, outcome: 'unreachable'};
      }
    },
    opencodeProviderLoginStatus: async (/** @type {any} */ pedido) => {
      const id = String(pedido?.attemptID || '');
      const tentativa = tentativas.get(id);
      if (!tentativa) return {status: 'expired'};
      if (Date.now() - tentativa.at > 15 * 60 * 1000) {
        await removerTentativaOAuth(id);
        return {status: 'expired'};
      }
      registrarReal('opencodeProviderLoginStatus', id);
      try {
        const resposta = await tutorHttp('GET', `/api/integration/${encodeURIComponent(tentativa.integrationID)}/connect/oauth/${encodeURIComponent(id)}`, undefined, 30000);
        if (resposta.status === 404) {
          await removerTentativaOAuth(id);
          return {status: 'expired'};
        }
        if (resposta.status < 200 || resposta.status >= 300) return {status: 'failed', outcome: falhaPorStatusProvedores(resposta.status)};
        const proximo = normalizeAttemptStatus(resposta.payload);
        if (proximo.status !== 'complete') return proximo;
        await removerTentativaOAuth(id);
        const relink = tentativa.relinked ? {relinked: false} : await religarAposLoginProvedor();
        /* opencode-providers-host.cjs:223: login OAuth completo vai ao log fiel. */
        registrarLogFiel('opencode', 'info', `login ${tentativa.integrationID}: completo`);
        return {status: 'complete', ...relink};
      } catch (erro) {
        const outcome = falhaDeTransporteProvedores(erro);
        /* opencode-providers-host.cjs:228: estado do login não lido vai ao log fiel. */
        registrarLogFiel('opencode', 'info', `estado do login ${tentativa.integrationID} não lido: ${outcome} ${safeReason(mensagemDeErroProvedores(erro))}`);
        return {status: 'failed', outcome: 'unreachable'};
      }
    },
    opencodeProviderLoginComplete: async (/** @type {any} */ pedido) => {
      const id = String(pedido?.attemptID || '');
      const codigo = String(pedido?.code || '').trim();
      const tentativa = tentativas.get(id);
      registrarReal('opencodeProviderLoginComplete', id);
      if (!tentativa) return {ok: false, outcome: 'expired'};
      if (!codigo || codigo.length > 4000) return {ok: false, outcome: 'invalid'};
      try {
        const resposta = await tutorHttp('POST', `/api/integration/${encodeURIComponent(tentativa.integrationID)}/connect/oauth/${encodeURIComponent(id)}/complete`, {code: codigo}, 30000);
        if (resposta.status < 200 || resposta.status >= 300) return {ok: false, outcome: falhaPorStatusProvedores(resposta.status)};
        await removerTentativaOAuth(id);
        /* opencode-providers-host.cjs:243: código OAuth concluído vai ao log fiel. */
        registrarLogFiel('opencode', 'info', `login ${tentativa.integrationID}: código concluído`);
        return {ok: true, status: 'complete', ...(await religarAposLoginProvedor())};
      } catch {
        return {ok: false, outcome: 'unreachable'};
      }
    },
    opencodeProviderLoginOpen: async (/** @type {any} */ pedido) => {
      const id = String(pedido?.attemptID || '');
      const tentativa = tentativas.get(id);
      registrarReal('opencodeProviderLoginOpen', id);
      if (!tentativa?.url) return {ok: false, outcome: 'expired'};
      try {
        await invoke('casca_tutor_oauth_abrir', {attemptId: id});
        return {ok: true};
      } catch {
        return {ok: false, outcome: 'unreachable'};
      }
    },
    opencodeProviderLoginCancel: async (/** @type {any} */ pedido) => {
      const id = String(pedido?.attemptID || '');
      const tentativa = tentativas.get(id);
      registrarReal('opencodeProviderLoginCancel', id);
      if (!tentativa) return {ok: true};
      await removerTentativaOAuth(id);
      try {
        await tutorHttp('DELETE', `/api/integration/${encodeURIComponent(tentativa.integrationID)}/connect/oauth/${encodeURIComponent(id)}`, undefined, 30000);
        /* opencode-providers-host.cjs:275: cancelamento confirmado vai ao log fiel. */
        registrarLogFiel('opencode', 'info', `login ${tentativa.integrationID}: cancelado`);
      } catch (erro) {
        /* opencode-providers-host.cjs:277: cancelamento sem resposta vai ao log fiel. */
        registrarLogFiel('opencode', 'info', `login ${tentativa.integrationID}: cancelamento sem resposta (${falhaDeTransporteProvedores(erro)})`);
      }
      return {ok: true};
    },
  };
}
