// @ts-check
/* Conferir (B.5): o host da captura de janela no shim — o lugar de
   `desk/conferir-host.cjs` + `desk/capture-mac.cjs` + `desk/conferir-create.cjs`
   do Electron. A decisão de qual janela capturar é a regra do Bend
   (`core/conferir.bend`, provada contra o núcleo gerado no teste), o
   mundo (listar/capturar de verdade) é os comandos Rust `casca_capturar_*`
   do ScreenCaptureKit/WindowServer, e a escolha salva + o atalho global
   ⌘⇧C moram no estado isolado da casca e no Rust (Carbon). O renderer
   copiado (`conferir.mjs`/`conferir-global.mjs`) é o mesmo da 1.5.3. */

/**
 * @typedef {{id: string, app: string, title: string, bounds: Record<string, unknown>}} JanelaCrua
 * @typedef {{ $: 'ConfWin', id: string, app: string, key: string, title: string, usable: boolean, self: boolean }} FatoJanela
 * @typedef {{app: string, key: string}} EscolhaConferir
 * @typedef {{type: 'captura', id: string, app: string, title: string} | {type: 'ausente', app: string, saved: boolean}} DecisaoConferir
 * @typedef {{enabled: boolean, registered: boolean, captureAvailable: boolean, accelerator: string}} StatusGlobalConferir
 * @typedef {{
 *   invoke: (comando: string, args?: Record<string, unknown>) => Promise<unknown>,
 *   registrarReal: (metodo: string, detalhe?: unknown) => void,
 *   lerEscolha: () => EscolhaConferir | null,
 *   gravarEscolha: (escolha: EscolhaConferir | null) => Promise<void>,
 *   lerGlobalSalvo: () => boolean,
 *   gravarGlobal: (ligado: boolean) => Promise<void>,
 *   capturaDisponivel: () => boolean,
 *   conferirHabilitado?: () => boolean,
 *   idioma?: () => (string | null),
 *   ambitusLigado?: () => boolean,
 *   ambitusPedido?: () => Promise<{ok: true, png: string, caminho: string, pagina: number, nome: string, recorte?: Record<string, unknown>} | {ok: false, reason: string}>,
 * }} DepsConferir
 */

/** Textos do catálogo pt-BR da 1.5.3, os mesmos que o host fiel lançava. */
export const ERRO_PERMISSAO_CONFERIR = 'Autorize Gravação de Tela para a Summa em Ajustes do Sistema > Privacidade e Segurança > Gravação de Tela. Depois reabra o aplicativo.';
export const ERRO_NAO_PNG_CONFERIR = 'A captura não produziu uma imagem PNG válida.';
export const ERRO_LISTA_CONFERIR = 'Não foi possível listar as janelas abertas.';
export const ERRO_JANELA_SUMIU_CONFERIR = 'Essa janela não está mais aberta. Atualize a lista e escolha de novo.';
/* Adendo B5#7: os mesmos textos no catálogo EN fiel (`err.capture.*` /
   `err.conferir.*` do `en.json` da 1.5.3); o Rust do Conferir tem o
   espelho (`TextosConferir`), escolhido pelo mesmo `uiLanguage`. */
export const ERRO_PERMISSAO_CONFERIR_EN = 'Allow Screen Recording for Summa in System Settings > Privacy & Security > Screen Recording. Then reopen the app.';
export const ERRO_NAO_PNG_CONFERIR_EN = 'The capture did not produce a valid PNG image.';
export const ERRO_LISTA_CONFERIR_EN = 'Could not list the open windows.';
export const ERRO_JANELA_SUMIU_CONFERIR_EN = 'That window is no longer open. Refresh the list and pick again.';
/* B.11 Ambitus (D27): os textos `err.ambitus.*`/`conferir.ambitus*` do
   catálogo fiel (pt-BR e EN), os mesmos que o host Electron lançava. */
export const ERRO_AMBITUS_SEM_PAGINA_CONFERIR = 'O Ambitus não tem uma página aberta para conferir.';
export const ERRO_AMBITUS_SEM_RESPOSTA_CONFERIR = 'O Ambitus não respondeu. Confira se ele está aberto e tente de novo.';
export const ERRO_AMBITUS_SEM_PAGINA_CONFERIR_EN = 'Ambitus has no open page to check.';
export const ERRO_AMBITUS_SEM_RESPOSTA_CONFERIR_EN = 'Ambitus did not answer. Check that it is open and try again.';

/**
 * Os textos de erro no idioma da sessão (`en` → catálogo EN; o resto,
 * o PT fiel).
 * @param {() => (string | null)} [idioma]
 */
export function textosConferir(idioma) {
  if (idioma?.() === 'en') {
    return {
      permissao: ERRO_PERMISSAO_CONFERIR_EN,
      naoPng: ERRO_NAO_PNG_CONFERIR_EN,
      lista: ERRO_LISTA_CONFERIR_EN,
      janelaSumiu: ERRO_JANELA_SUMIU_CONFERIR_EN,
      ambitusSemPagina: ERRO_AMBITUS_SEM_PAGINA_CONFERIR_EN,
      ambitusSemResposta: ERRO_AMBITUS_SEM_RESPOSTA_CONFERIR_EN,
      tituloAmbitus: (/** @type {string} */ nome, /** @type {number} */ pagina) => nome
        ? `${nome} · p. ${pagina}` : `Untitled notebook · p. ${pagina}`,
    };
  }
  return {
    permissao: ERRO_PERMISSAO_CONFERIR,
    naoPng: ERRO_NAO_PNG_CONFERIR,
    lista: ERRO_LISTA_CONFERIR,
    janelaSumiu: ERRO_JANELA_SUMIU_CONFERIR,
    ambitusSemPagina: ERRO_AMBITUS_SEM_PAGINA_CONFERIR,
    ambitusSemResposta: ERRO_AMBITUS_SEM_RESPOSTA_CONFERIR,
    tituloAmbitus: (/** @type {string} */ nome, /** @type {number} */ pagina) => nome
      ? `${nome} · p. ${pagina}` : `Caderno sem título · p. ${pagina}`,
  };
}
/** O atalho do host fiel (`conferir-global-shortcut.cjs`). */
export const ACELERADOR_CONFERIR_GLOBAL = 'CommandOrControl+Shift+C';

/**
 * O nome do programa no rótulo "Conferir {app}" do menu (`desk-menu.cjs:78`:
 * a escolha salva manda; sem escolha vale o `writingApp()` fiel — Ambitus
 * com a ponte ligada, senão Xournal++).
 * @param {unknown} escolhaApp o `app` da escolha salva (ou nada)
 * @param {boolean} ambitusLigado a ponte Ambitus está ligada?
 * @returns {string}
 */
export function appDoRotuloConferir(escolhaApp, ambitusLigado) {
  const nomeada = typeof escolhaApp === 'string' ? escolhaApp.trim() : '';
  if (nomeada) return nomeada;
  return ambitusLigado === true ? 'Ambitus' : 'Xournal++';
}
/** Comprimento máximo do nome do programa escolhido (`MAX_APP` do host). */
const MAX_APP_CONFERIR = 120;

/**
 * Normaliza um nome para comparar (`normKey` do host fiel): só apara e
 * baixa a caixa — o `py` sem espaços do Bend entra só no `systemKey`.
 * @param {string} nome
 * @returns {string}
 */
export function chaveConferir(nome) {
  return nome.trim().toLowerCase();
}

/** Janelas do sistema que nunca são alvo (`systemKey` do Bend, exato). */
const CHAVES_SISTEMA_CONFERIR = new Set([
  'window server', 'dock', 'control center', 'systemuiserver',
  'notification center', 'spotlight', 'loginwindow', 'windowmanager',
  'textinputhost', 'shellexperiencehost', 'searchhost', 'applicationframehost',
]);

/**
 * O `systemKey` do Bend: o sistema de janelas ou um serviço sem conteúdo
 * do aluno nunca entram na lista (comparação sobre a chave do host).
 * @param {string} chave
 * @returns {boolean}
 */
export function ehJanelaSistemaConferir(chave) {
  return CHAVES_SISTEMA_CONFERIR.has(chave);
}

/** Os cadernos de anotação que são alvo padrão (`defaultApp` do Bend). */
const CHAVES_PADRAO_CONFERIR = new Set(['xournal++', 'xournalpp', 'xournal']);

/**
 * O `defaultApp` do Bend sobre a chave normalizada: o Xournal++ e os
 * nomes antigos dele são o alvo quando nada foi escolhido.
 * @param {string} chave
 * @returns {boolean}
 */
export function ehAppPadraoConferir(chave) {
  return CHAVES_PADRAO_CONFERIR.has(chave);
}

/**
 * Nome de exibição (`displayName` do Bend): o rótulo do Xournal++ é
 * sempre "Xournal++"; um programa sem nome legível cai no padrão.
 * @param {string} app
 * @param {string} chave
 * @returns {string}
 */
export function nomeExibicaoConferir(app, chave) {
  return ehAppPadraoConferir(chave) ? 'Xournal++' : app;
}

/**
 * Este programa (nunca alvo de si mesmo): no porte, o app Tauri e os
 * nomes da janela do WebView. O `Electron` do host fiel não entra —
 * não há Electron no porte (DECISÃO B.5 nº 4).
 */
const CHAVES_PROPRIAS_CONFERIR = new Set(['summa nativo tauri', 'summa-nativo-tauri', 'summa']);

/**
 * Fato de uma janela crua do mundo (`windowFact` do host fiel):
 * utilizável quando mede mais de 100×100 (sem medida, entra);
 * própria quando é janela deste app.
 * @param {JanelaCrua} crua
 * @returns {FatoJanela}
 */
export function fatoDeJanelaConferir(crua) {
  const limites = crua.bounds && typeof crua.bounds === 'object' ? crua.bounds : null;
  const app = crua.app.trim();
  const chave = chaveConferir(app);
  return {
    $: 'ConfWin',
    id: crua.id,
    app,
    key: chave,
    title: crua.title,
    usable: limites ? Number(limites.Width ?? limites.width ?? 0) > 100 && Number(limites.Height ?? limites.height ?? 0) > 100 : true,
    self: CHAVES_PROPRIAS_CONFERIR.has(chave),
  };
}

/**
 * As janelas que podem ser alvo (`eligibleWins` do Bend): utilizáveis,
 * de outro programa, com dono nomeado e fora do sistema.
 * @param {FatoJanela[]} fatos
 * @returns {FatoJanela[]}
 */
export function janelasElegiveisConferir(fatos) {
  return fatos.filter((fato) => fato.usable && !fato.self && !!fato.key && !ehJanelaSistemaConferir(fato.key));
}

/**
 * A decisão do Bend (`decide`), sobre fatos crus já montados: a escolha
 * salva manda (e a ausência dela é `saved`); sem escolha, a primeira
 * janela do programa padrão da frente; sem nenhuma, o padrão ausente.
 * @param {FatoJanela[]} fatos
 * @param {EscolhaConferir | null} escolha
 * @returns {DecisaoConferir}
 */
export function decidirConferir(fatos, escolha) {
  const elegiveis = janelasElegiveisConferir(fatos);
  if (escolha) {
    const daEscolha = elegiveis.find((fato) => fato.key === escolha.key);
    if (daEscolha) {
      return {type: 'captura', id: daEscolha.id, app: nomeExibicaoConferir(daEscolha.app, daEscolha.key), title: daEscolha.title};
    }
    return {type: 'ausente', app: escolha.app, saved: true};
  }
  const padrao = elegiveis.find((fato) => ehAppPadraoConferir(fato.key));
  if (padrao) {
    return {type: 'captura', id: padrao.id, app: nomeExibicaoConferir(padrao.app, padrao.key), title: padrao.title};
  }
  return {type: 'ausente', app: 'Xournal++', saved: false};
}

/**
 * O `normalizeChoice` fiel (`desk/conferir-host.cjs:29-37`): só texto com
 * nome; a chave é recalculada do nome e o PID do Windows só vale se for
 * inteiro positivo de 32 bits.
 * @param {unknown} valor
 * @returns {{app: string, key: string, processId?: string} | null}
 */
export function normalizarEscolhaConferir(valor) {
  if (!valor || typeof valor !== 'object') return null;
  const registro = /** @type {Record<string, unknown>} */ (valor);
  const app = typeof registro.app === 'string' ? registro.app.trim() : '';
  if (!app || app.length > MAX_APP_CONFERIR) return null;
  const key = chaveConferir(app);
  const processId = String(registro.processId ?? '');
  const alvo = /^[1-9]\d*$/.test(processId) && Number(processId) <= 0xffffffff ? {processId} : {};
  return key ? {app, key, ...alvo} : null;
}

/**
 * A escolha do usuário normalizada (`normalizeChoice` do host fiel), sem o
 * `Electron` que não existe no porte (DECISÃO B.5 nº 4).
 * @param {unknown} valor
 * @returns {{app: string, key: string} | null}
 */
function escolhaNormalizadaConferir(valor) {
  const escolhida = normalizarEscolhaConferir(valor);
  return escolhida && escolhida.app === 'Electron' ? null : escolhida;
}

/**
 * O texto da ausência (`absentLead` do Bend nos textos do catálogo): com
 * escolha salva, nomeia o programa; sem ela, pede para abrir o Xournal++.
 * @param {DecisaoConferir} decisao
 * @returns {string}
 */
function textoAusenciaConferir(decisao) {
  if (decisao.type === 'captura') return '';
  return decisao.saved
    ? `O ${decisao.app} não está aberto.`
    : 'Abra o Xournal++ primeiro: se ele não estiver aberto, a captura não tem o que mostrar.';
}

/**
 * Os métodos `desk.capture*`/`desk.conferirGlobal*` do shim, com o mundo
 * pelo invoke injetado (listar/capturar/atalho) e a escolha salva pelo
 * estado injetado — o host fiel trocava o mundo do mesmo jeito.
 * @param {DepsConferir} deps
 * @returns {Record<string, unknown>}
 */
export function criarMetodosConferir(deps) {
  const {invoke, registrarReal, lerEscolha, gravarEscolha, lerGlobalSalvo, gravarGlobal, capturaDisponivel} = deps;
  /** @type {StatusGlobalConferir | null} */
  let statusGlobal = null;

  const statusDeReserva = () => ({
    enabled: lerGlobalSalvo(),
    registered: false,
    captureAvailable: capturaDisponivel(),
    accelerator: ACELERADOR_CONFERIR_GLOBAL,
  });

  /**
   * O mundo de listagem (`listWindowsMac` fiel): permissão relida,
   * janelas cruas validadas e fatos montados. Sem permissão, o erro do
   * catálogo — o Rust já pediu a permissão ao listar.
   * @returns {Promise<{cruas: JanelaCrua[], fatos: FatoJanela[]}>}
   */
  const listarMundo = async () => {
    const listagem = /** @type {{permission?: unknown, windows?: unknown[]} | null} */ (
      await invoke('casca_capturar_listar')
    );
    if (!listagem || typeof listagem !== 'object') throw Error(textosConferir(deps.idioma).lista);
    if (!listagem.permission) throw Error(textosConferir(deps.idioma).permissao);
    const cruas = (Array.isArray(listagem.windows) ? listagem.windows : []).map((janela) => {
      const registro = /** @type {Record<string, unknown>} */ (janela && typeof janela === 'object' ? janela : {});
      return {
        id: String(registro.id ?? ''),
        app: typeof registro.app === 'string' ? registro.app : '',
        title: typeof registro.title === 'string' ? registro.title : '',
        bounds: registro.bounds && typeof registro.bounds === 'object'
          ? /** @type {Record<string, unknown>} */ (registro.bounds) : {},
      };
    });
    return {cruas, fatos: cruas.map(fatoDeJanelaConferir)};
  };

  /**
   * Captura uma janela pelo id e valida a data URL PNG
   * (`captureWindow` fiel: o Rust já validou os bytes).
   * @param {string} id
   * @returns {Promise<string>}
   */
  const capturarJanela = async (id) => {
    const dataUrl = await invoke('casca_capturar_janela', {id: Number(id)});
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) {
      throw Error(textosConferir(deps.idioma).naoPng);
    }
    return dataUrl;
  };

  /**
   * @param {JanelaCrua[]} cruas
   * @param {string} id
   * @returns {JanelaCrua | undefined}
   */
  const cruaPorId = (cruas, id) => cruas.find((crua) => crua.id === String(id));

  return {
    /**
     * A janela do Conferir agora (o `captureReady` do host fiel): com a
     * imagem pronta, ou ausente nomeando o programa que falta.
     * @type {() => Promise<unknown>}
     */
    captureReady: async () => {
      const escolha = escolhaNormalizadaConferir(lerEscolha());
      /* B.11 Ambitus (D27): sem app salvo e com a ponte ligada, a página vem
         do Ambitus pelo long-poll (`viaAmbitus` do `conferir-host.cjs`
         fiel), antes de qualquer captura de janela. */
      if (!escolha && typeof deps.ambitusPedido === 'function' && deps.ambitusLigado?.()) {
        const textos = textosConferir(deps.idioma);
        registrarReal('captureReady', 'real: página do Ambitus pela ponte');
        const pagina = await deps.ambitusPedido();
        if (!pagina.ok) {
          throw Error(pagina.reason === 'no-page' ? textos.ambitusSemPagina : textos.ambitusSemResposta);
        }
        return {
          title: textos.tituloAmbitus(pagina.nome || '', pagina.pagina),
          dataUrl: `data:image/png;base64,${pagina.png}`,
          app: 'Ambitus',
          ambitus: {
            caminho: pagina.caminho, pagina: pagina.pagina, nome: pagina.nome,
            ...(pagina.recorte ? {recorte: pagina.recorte} : {}),
          },
        };
      }
      registrarReal('captureReady', 'real: listar e capturar a janela do Conferir');
      const {cruas, fatos} = await listarMundo();
      const decisao = decidirConferir(fatos, escolha);
      if (decisao.type === 'ausente') {
        return {absent: true, app: decisao.app, saved: decisao.saved, message: textoAusenciaConferir(decisao)};
      }
      const dataUrl = await capturarJanela(decisao.id);
      const titulo = cruaPorId(cruas, decisao.id)?.title || decisao.title || decisao.app;
      return {title: titulo, dataUrl, app: decisao.app};
    },

    /**
     * Os fatos para a tela de configurações (`captureWindows` fiel):
     * janelas, a escolha atual e se dá para voltar ao padrão.
     * @type {() => Promise<unknown>}
     */
    captureWindows: async () => {
      registrarReal('captureWindows', 'real: listar as janelas para a tela de configurações');
      const {fatos} = await listarMundo();
      const escolha = escolhaNormalizadaConferir(lerEscolha());
      return {windows: fatos, choice: escolha, canGoBack: !!escolha};
    },

    /**
     * Escolhe uma janela-alvo (`captureChoose` fiel): captura primeiro
     * (prova de que dá), só então grava a escolha no estado isolado.
     * @type {(argumento: unknown) => Promise<unknown>}
     */
    captureChoose: async (argumento) => {
      const pedido = /** @type {{id?: unknown}} */ (argumento && typeof argumento === 'object' ? argumento : {});
      registrarReal('captureChoose', `real: capturar e gravar a escolha id=${String(pedido.id ?? '')}`);
      const {cruas, fatos} = await listarMundo();
      const alvo = janelasElegiveisConferir(fatos).find((fato) => fato.id === String(pedido.id ?? ''));
      if (!alvo) {
        throw Error(textosConferir(deps.idioma).janelaSumiu);
      }
      const dataUrl = await capturarJanela(alvo.id);
      const escolha = {app: nomeExibicaoConferir(alvo.app, alvo.key), key: alvo.key};
      await gravarEscolha(escolha);
      const titulo = cruaPorId(cruas, alvo.id)?.title || alvo.title || alvo.app;
      return {title: titulo, dataUrl, app: escolha.app, choice: escolha};
    },

    /**
     * Volta ao programa padrão (`captureDefault` fiel): limpa a escolha.
     * @type {() => Promise<unknown>}
     */
    captureDefault: async () => {
      registrarReal('captureDefault', 'real: limpar a escolha do Conferir');
      await gravarEscolha(null);
      return {choice: null};
    },

    /**
     * O estado do atalho global (`conferirGlobalGet` fiel): o Rust é a
     * fonte; sem invoke (teste em Node), o espelho local com o salvo.
     * @type {() => Promise<unknown>}
     */
    conferirGlobalGet: async () => {
      registrarReal('conferirGlobalGet', 'real: estado do atalho global ⌘⇧C');
      try {
        const status = /** @type {StatusGlobalConferir} */ (await invoke('casca_conferir_global_obter'));
        if (status && typeof status === 'object') statusGlobal = status;
      } catch {
        /* sem mundo: o espelho abaixo responde */
      }
      return statusGlobal ?? statusDeReserva();
    },

    /**
     * Liga/desliga o atalho global (`conferirGlobalSet` fiel): valida o
     * booleano, grava o salvo no estado isolado e aplica no Rust.
     * @type {(valor: unknown) => Promise<unknown>}
     */
    conferirGlobalSet: async (valor) => {
      if (typeof valor !== 'boolean') {
        throw Error(
          `conferir-global-set: esperava true ou false, recebi ${valor === undefined ? 'undefined' : JSON.stringify(valor)}`,
        );
      }
      registrarReal('conferirGlobalSet', `real: atalho global ⌘⇧C ${valor}`);
      await gravarGlobal(valor);
      /* `desk.conferir:false` tira o item E o registro do global (o
         interruptor único do `desk-menu.cjs:75-78`); sem a dependência
         (fakes antigos), vale ligado como antes. */
      const deskConferir = typeof deps.conferirHabilitado === 'function'
        ? deps.conferirHabilitado() === true
        : true;
      try {
        const status = /** @type {StatusGlobalConferir} */ (
          await invoke('casca_conferir_global_definir', {enabled: valor, deskConferir})
        );
        if (status && typeof status === 'object') statusGlobal = status;
      } catch {
        statusGlobal = {...statusDeReserva(), enabled: valor};
      }
      return statusGlobal;
    },
  };
}

/**
 * Assina o evento Tauri do atalho global (`casca-menu-check`, emitido
 * pelo Rust quando o ⌘⇧C dispara): mostra/foca já é do Rust; aqui só o
 * `menu-check` do renderer roda o Conferir — o `onTrigger` fiel. A escuta
 * usa a API oficial de eventos injetada pelo boot (B.9: sem internals);
 * sem ela (teste Node), fica o stub nomeado.
 * @param {{
 *   escutaEvento?: (canal: string, tratar: () => void) => boolean,
 *   registrarChamada: (metodo: string, detalhe?: unknown) => void,
 *   disparar: (nome: string, arg: unknown) => void,
 * }} deps
 * @returns {boolean} true quando a assinatura foi feita no Tauri real
 */
export function assinarMenuCheckConferir(deps) {
  if (typeof deps.escutaEvento !== 'function') {
    deps.registrarChamada(
      'menuCheckEvent',
      'STUB sem a API oficial de eventos: o atalho global ⌘⇧C fica nomeado até o boot no Tauri',
    );
    return false;
  }
  return deps.escutaEvento('casca-menu-check', () => {
    deps.disparar('onMenuCheck', undefined);
  });
}
