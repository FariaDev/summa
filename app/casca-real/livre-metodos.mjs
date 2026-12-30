// @ts-check
/* Sessões da aba Livre (B.11 fatia 19): a loja em memória sobre o `free` do
   estado isolado — registros, layouts por sessão, guardas fiéis de
   mutação/escopo e o ciclo criar/garantir/hidratar/persistir do
   `free-session-host.cjs` da 1.5.3. Espelhos puros em `livre-shim.mjs`;
   materiais e promoções em `livre-materiais.mjs`. */
import {
  ErroLivre, ID_LIVRE, PREFIXO_TOKEN_LIVRE, VERSAO_REGISTRO_LIVRE,
  ajustarTituloLivre, caminhoNativoLivre, inteiroLivre, mensagemLivre, normalizarRascunhoPdfLivre,
  normalizarRegistroLivre, ordenarRegistrosLivres, payloadWorkspaceLivre, recortarRascunhoLivre,
  tetoTituloLivre, tituloPadraoLivre,
} from './livre-shim.mjs';
import {ligarConversaQuadro, sanitizarLigadasQuadro} from './quadro-abrir-shim.mjs';
import {normalizarLayoutCarregado, sanitizarEstadoCurso} from './estado-shim.mjs';

/** @param {unknown} caminho @returns {boolean} caminho nativo de JSONL do Pi antigo (cortado) */
function caminhoPiLegado(caminho) {
  const base = String(caminho || '').replace(/\\/g, '/').split('/').pop() || '';
  return /^pi-\d+\.jsonl$/.test(base);
}

/**
 * Loja das sessões livres sobre o `free` do estado isolado. Deps injetados:
 * `gravarEstado(bruto)` (a escrita única do shim), `agoraIso`, `novoId`,
 * `novoCaminhoNativo(engine, sessionId)`, `enginePadrao`, `enginesVisiveis`,
 * `registrarReal`, `registrarChamada`, `limparEstudo?`, `aoEntrarSessao?`.
 * @param {any} deps
 */
function criarSessoesLivres(deps) {
  /** @type {Map<string, Record<string, any>>} */
  const registros = new Map();
  /** @type {Record<string, Record<string, any>>} o `free.sessions` fiel (layout por sessão) */
  let layouts = {};
  let ativoId = '';
  let rotuloMutacao = '';
  let navEmCurso = false;
  /** @type {Array<() => void>} */
  let esperasMutacao = [];

  /** @returns {Record<string, any>} o `free` inteiro, pronto para gravar */
  function brutoEstado() {
    /** @type {Record<string, Record<string, any>>} */
    const workspaces = {};
    for (const [id, registro] of registros) workspaces[id] = registro;
    return {activeId: ativoId, sessions: layouts, workspaces};
  }

  /** Persiste o `free` inteiro no estado isolado. */
  async function persistir() {
    await deps.gravarEstado(brutoEstado());
  }

  /**
   * Hidrata a loja do bruto salvo. Registro corrupto é pulado e logado (o
   * `findWorkspace` fiel devolve null e a lista o pula).
   * @param {unknown} bruto
   */
  function restaurar(bruto) {
    registros.clear();
    layouts = {};
    ativoId = '';
    if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return;
    const cru = /** @type {Record<string, any>} */ (bruto);
    const workspaces = cru.workspaces && typeof cru.workspaces === 'object' && !Array.isArray(cru.workspaces) ? cru.workspaces : {};
    for (const [id, registroBruto] of Object.entries(workspaces)) {
      try {
        registros.set(id, normalizarRegistroLivre(registroBruto, id, deps.agoraIso));
      } catch (erro) {
        deps.registrarChamada('livre.restaurar', `sessão ${id} ignorada: ${erro instanceof Error ? erro.message : String(erro)}`);
      }
    }
    if (cru.sessions && typeof cru.sessions === 'object' && !Array.isArray(cru.sessions)) {
      layouts = /** @type {Record<string, Record<string, any>>} */ (cru.sessions);
    }
    if (typeof cru.activeId === 'string' && registros.has(cru.activeId)) ativoId = cru.activeId;
  }

  /** @returns {Record<string, any>[]} registros válidos, recentes primeiro */
  function listar() {
    return ordenarRegistrosLivres([...registros.values()]);
  }

  /**
   * Busca pelo id; null quando não existe ou o id é inválido (o
   * `findWorkspace` fiel).
   * @param {unknown} id @returns {Record<string, any> | null}
   */
  function buscar(id) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(id.trim()) || id.trim().includes('..')) return null;
    return registros.get(id.trim()) || null;
  }

  /** @returns {Record<string, any> | null} o registro ativo, se houver */
  function ativo() {
    return ativoId ? buscar(ativoId) : null;
  }

  /**
   * O `bump`+`updateWorkspace` fiel (store.cjs:84): rev+1 e `updatedAt`
   * novo; `expectRev` divergente é STALE. Interna mas exportada: os
   * materiais registram sobre ela.
   * @param {Record<string, any>} registro @param {Record<string, any>} patch
   * @param {number} [expectRev] @returns {Record<string, any>}
   */
  function gravarRegistro(registro, patch, expectRev) {
    if (expectRev !== undefined && expectRev !== null && registro.rev !== inteiroLivre(expectRev)) {
      throw new ErroLivre('STALE', mensagemLivre('err.freews.staleNothing'));
    }
    /** @type {Record<string, any>} */
    const proximo = {...registro, ...patch, updatedAt: deps.agoraIso(), rev: inteiroLivre(registro.rev) + 1};
    if (Object.prototype.hasOwnProperty.call(patch, 'title')) proximo.title = ajustarTituloLivre(patch.title);
    if (Object.prototype.hasOwnProperty.call(patch, 'draft')) proximo.draft = recortarRascunhoLivre(patch.draft);
    if (Object.prototype.hasOwnProperty.call(patch, 'nativePath')) {
      proximo.nativePath = caminhoNativoLivre(patch.nativePath, 'BAD_PATH');
    }
    registros.set(proximo.id, proximo);
    return proximo;
  }

  /**
   * O `assertOpen` fiel (record.cjs:54): promovida ou com promoção em
   * andamento não aceita mutação.
   * @param {Record<string, any>} registro
   */
  function assertAberto(registro) {
    const plano = registro.promotion;
    if (!plano) return;
    if (plano.status === 'promoted') throw new ErroLivre('ALREADY_PROMOTED', mensagemLivre('err.freews.alreadyPromoted'));
    if (plano.status === 'committing') throw new ErroLivre('PENDING', mensagemLivre('err.freews.pending'));
  }

  /**
   * O `captureScope` fiel (store.cjs:143): fatia congelada para rechecar
   * depois de cada await. @param {string} sessionId
   * @returns {Readonly<Record<string, any>>}
   */
  function capturarEscopo(sessionId) {
    const registro = buscar(sessionId);
    if (!registro) throw new ErroLivre('NOT_FOUND', mensagemLivre('err.freews.notFound'));
    return Object.freeze({
      kind: 'free',
      sessionId: registro.id,
      courseId: ID_LIVRE,
      rev: registro.rev,
      promotedCourseId: registro.promotion && registro.promotion.status === 'promoted' ? registro.promotion.courseId : '',
    });
  }

  /** O `scopeIsCurrent` fiel (store.cjs:154). @param {unknown} escopo @returns {boolean} */
  function escopoAtual(escopo) {
    if (!escopo || typeof escopo !== 'object' || Array.isArray(escopo)) return false;
    const registro = buscar(/** @type {any} */ (escopo).sessionId);
    if (!registro) return false;
    const revEsperada = /** @type {any} */ (escopo).rev;
    if (revEsperada !== undefined && revEsperada !== null && registro.rev !== inteiroLivre(revEsperada)) return false;
    if (registro.promotion && registro.promotion.status === 'promoted') return false;
    return true;
  }

  /** O `assertScope` fiel (store.cjs:167). @param {unknown} escopo */
  function assertEscopo(escopo) {
    if (!escopoAtual(escopo)) throw new ErroLivre('STALE', mensagemLivre('err.freews.staleCancelled'));
  }

  /** Textos fiéis de `err.busy.operation`/`err.busy.switch` no idioma corrente. */
  function textosOcupado() {
    const textos = typeof deps.textosOcupado === 'function' ? deps.textosOcupado() : null;
    return {
      operacao: textos?.operacao || 'Aguarde a operação em andamento terminar.',
      troca: textos?.troca || 'Aguarde a troca de sessão terminar.',
    };
  }

  /** Há mutação livre em andamento (o `freeMutate` fiel)? @returns {boolean} */
  function mutacaoAtiva() {
    return rotuloMutacao !== '';
  }

  /** Há navegação em andamento (o `withHostNav` fiel)? @returns {boolean} */
  function navegacaoAtiva() {
    return navEmCurso;
  }

  /** O `assertNoFreeMutation` fiel (desk-guards-host.cjs:21). */
  function afirmarSemMutacao() {
    if (rotuloMutacao) throw new ErroLivre('BUSY', textosOcupado().operacao);
  }

  /** O `assertNoNav` fiel (desk-guards-host.cjs:22). */
  function afirmarSemNavegacao() {
    if (navEmCurso) throw new ErroLivre('BUSY', textosOcupado().troca);
  }

  /**
   * Espera a mutação Livre corrente terminar (o `freeMutationIdle` fiel de
   * `desk-guards-host.cjs:26,43`): só a mutação acorda a espera; o fim de
   * uma navegação não a libera.
   * @returns {Promise<void>}
   */
  function esperarMutacao() {
    if (!rotuloMutacao) return Promise.resolve();
    return new Promise((resolver) => esperasMutacao.push(resolver));
  }

  function acordarEsperasMutacao() {
    const esperas = esperasMutacao;
    esperasMutacao = [];
    for (const acordar of esperas) acordar();
  }

  /**
   * Serializa uma mutação livre (o `freeMutate` fiel): a segunda
   * concorrente recusa com `err.busy.operation`.
   * @template T @param {string} rotulo @param {() => Promise<T>} operacao
   * @returns {Promise<T>}
   */
  async function comMutacao(rotulo, operacao) {
    if (rotuloMutacao || navEmCurso) throw new ErroLivre('BUSY', textosOcupado().operacao);
    rotuloMutacao = rotulo;
    try {
      return await operacao();
    } finally {
      rotuloMutacao = '';
      try {
        if (typeof deps.aoEncerrarMutacao === 'function') await deps.aoEncerrarMutacao();
      } finally {
        acordarEsperasMutacao();
      }
    }
  }

  /**
   * O `withHostNav` fiel (desk-guards-host.cjs:46-52): navegação que não é
   * mutação Livre; recusa mutação/navegação concorrente e não adia persist.
   * @template T @param {() => Promise<T>} operacao @returns {Promise<T>}
   */
  async function comNavegacao(operacao) {
    afirmarSemMutacao();
    afirmarSemNavegacao();
    navEmCurso = true;
    try {
      return await operacao();
    } finally {
      navEmCurso = false;
    }
  }

  /** O motor da conversa nova (o `freeEngine` fiel). @param {any} pedido @returns {string} */
  function motorEscolhidoLivre(pedido) {
    const visiveis = typeof deps.enginesVisiveis === 'function' ? deps.enginesVisiveis() : ['opencode'];
    return visiveis.includes(pedido) ? pedido : deps.enginePadrao();
  }

  /**
   * O `ensureFreeNativePath` fiel (free-session-host.cjs:59): aloca o
   * caminho uma vez; promovida não ganha caminho novo.
   * @param {Record<string, any>} registro @returns {Promise<Record<string, any>>}
   */
  async function garantirCaminho(registro) {
    if (registro.nativePath) return registro;
    if (registro.promotion && registro.promotion.status === 'promoted') {
      throw new ErroLivre('ALREADY_PROMOTED', mensagemLivre('err.freews.alreadyPromoted'));
    }
    const nativo = await deps.novoCaminhoNativo(deps.enginePadrao(), registro.id);
    return gravarRegistro(registro, {nativePath: nativo});
  }

  /**
   * O reparo de boot do `free-boot-recovery.cjs:26`: uma sessão sem
   * `nativePath` ganha o caminho nativo alocado (o `setNativePath` fiel),
   * inclusive promovida — não passa pela recusa do `ensureFreeNativePath`.
   * @param {Record<string, any>} registro @returns {Promise<Record<string, any>>}
   */
  async function atribuirCaminhoNativo(registro) {
    const nativo = await deps.novoCaminhoNativo('opencode', registro.id);
    return gravarRegistro(registro, {nativePath: nativo});
  }

  /**
   * Troca o plano da promoção e grava na hora, como o `writeRecord` do store
   * fiel. Se o disco recusa, a memória volta ao registro anterior: o próximo
   * salvamento não pode publicar um plano que esta gravação não confirmou.
   * @param {string} id @param {Record<string, any> | null} promotion
   * @returns {Promise<Record<string, any>>}
   */
  async function gravarPromocao(id, promotion) {
    const anterior = buscar(id);
    if (!anterior) throw new ErroLivre('NOT_FOUND', mensagemLivre('err.freews.notFound'));
    const proximo = gravarRegistro(anterior, {promotion});
    try { await persistir(); }
    catch (erro) {
      if (registros.get(proximo.id) === proximo) registros.set(anterior.id, anterior);
      throw erro;
    }
    return proximo;
  }

  /**
   * O `createFreeRecord` fiel (free-session-host.cjs:74): registro novo
   * com o título padrão, caminho alocado e layout vazio; vira a ativa.
   * @param {any} [enginePedido] @returns {Promise<Record<string, any>>}
   */
  async function criarRegistro(enginePedido) {
    const engine = motorEscolhidoLivre(enginePedido);
    const id = deps.novoId();
    const agora = deps.agoraIso();
    /** @type {Record<string, any>} */
    const novo = {
      version: VERSAO_REGISTRO_LIVRE, id, title: tituloPadraoLivre(), draft: '', nativePath: '',
      materials: [], promotion: null, rev: 0, createdAt: agora, updatedAt: agora,
    };
    registros.set(id, novo);
    const nativo = await deps.novoCaminhoNativo(engine, id);
    const criado = gravarRegistro(novo, {nativePath: nativo});
    layouts = {...layouts, [id]: {nativePath: nativo, engine, draft: '', study: {title: '', xopp: ''}}};
    ativoId = id;
    await persistir();
    deps.registrarReal('livre.criarSessao', `${id} engine=${engine}`);
    return criado;
  }

  /**
   * O `ensureFreeRecord` fiel (free-session-host.cjs:86): a ativa, senão a
   * mais recente, senão uma nova. Sem o `:68 usableNativePath` fiel (todo
   * caminho do porte é usável; DECISÃO f19-D4).
   * @returns {Promise<Record<string, any>>}
   */
  async function garantirAtivo() {
    const candidatos = listar().filter((registro) => !(registro.promotion && registro.promotion.status === 'promoted')
      && !caminhoPiLegado(registro.nativePath));
    let escolhido = candidatos.find((registro) => registro.id === ativoId) || candidatos[0] || null;
    if (escolhido && !escolhido.nativePath) escolhido = await garantirCaminho(escolhido);
    if (escolhido) {
      ativoId = escolhido.id;
      return escolhido;
    }
    return criarRegistro(deps.enginePadrao());
  }

  /**
   * O `freeRecordForToken` fiel (free-session-host.cjs:48): o caminho
   * nativo aberto ou o token `free-session:<id>`.
   * @param {unknown} arquivo @returns {Record<string, any> | null}
   */
  function registrarPorToken(arquivo) {
    if (typeof arquivo !== 'string' || !arquivo) return null;
    for (const registro of listar()) {
      if (registro.nativePath && registro.nativePath === arquivo) {
        return caminhoPiLegado(arquivo) ? null : registro;
      }
    }
    if (arquivo.startsWith(PREFIXO_TOKEN_LIVRE)) {
      const registro = buscar(arquivo.slice(PREFIXO_TOKEN_LIVRE.length));
      return registro && !caminhoPiLegado(registro.nativePath) ? registro : null;
    }
    return null;
  }

  /**
   * A hidratação do `hydrateFreeRecord` fiel
   * (`desk/free-session-host.cjs:104-132`): saneia a entrada ativa
   * (`sanitizeCourseState`, `:106`), calcula o layout por `deskLayout` com o
   * tema do topo (`:107`), tira o rascunho cru da entrada ou do registro
   * (`:122`) e devolve o patch de estado; o shim aplica o patch, o quadro e
   * os materiais. Marca a sessão como ativa nos layouts.
   * @param {Record<string, any>} registro
   * @param {unknown} [theme] tema do estado vivo (`live.state.theme` fiel)
   * @returns {Record<string, any>}
   */
  function hidratar(registro, theme = 'auto') {
    const entrada = layouts[registro.id] && typeof layouts[registro.id] === 'object' ? layouts[registro.id] : {};
    const salvo = sanitizarEstadoCurso(entrada);
    const layout = normalizarLayoutCarregado({...salvo, theme});
    const patch = {
      pdfs: salvo.pdfs.slice(),
      tabs: salvo.tabs,
      pdfRotations: salvo.pdfRotations,
      pdfPapers: salvo.pdfPapers,
      referenceVisible: layout.referenceVisible,
      chatWidth: layout.chatWidth,
      calcHeight: layout.calcHeight,
      pdfSplit: layout.pdfSplit,
      draft: typeof entrada.draft === 'string' ? entrada.draft : (registro.draft || ''),
      theme: layout.theme,
      study: salvo.study,
      ggbBase64: salvo.ggbBase64,
    };
    layouts = {
      ...layouts,
      [registro.id]: {
        ...entrada,
        nativePath: registro.nativePath || entrada.nativePath || '',
        engine: entrada.engine || (typeof deps.enginePadrao === 'function' ? deps.enginePadrao() : 'opencode'),
      },
    };
    ativoId = registro.id;
    if (typeof deps.aoEntrarSessao === 'function') deps.aoEntrarSessao(registro);
    return patch;
  }

  /**
   * Grava o `ggbBase64` no layout de uma sessão livre já hidratada (o ramo
   * livre do `captureGgbSnapshotTarget` fiel, `course-state-host.cjs:132-137`).
   * @param {string} id @param {string} ggbBase64 @returns {boolean}
   */
  function definirGgbDaSessao(id, ggbBase64) {
    const entrada = layouts[id];
    if (!id || !entrada || typeof entrada !== 'object') return false;
    layouts = {...layouts, [id]: {...entrada, ggbBase64}};
    return true;
  }

  /**
   * O `persistFreeSession` fiel (free-session-host.cjs:135): rascunho e
   * caminho vão ao registro (STALE relê e segue), o resto fica no layout.
   * @param {Record<string, any>} entradaCorrente
   * @returns {Record<string, any> | null}
   */
  function atualizarSessao(entradaCorrente) {
    const atual = ativo();
    if (!atual) return null;
    let registro = atual;
    const rascunho = recortarRascunhoLivre(typeof entradaCorrente.draft === 'string' ? entradaCorrente.draft : '');
    const nativo = entradaCorrente.nativePath || registro.nativePath;
    if (registro.draft !== rascunho || (nativo && registro.nativePath !== nativo)) {
      try {
        registro = gravarRegistro(registro, {draft: rascunho, nativePath: nativo}, registro.rev);
      } catch (erro) {
        if (erro instanceof ErroLivre && erro.code === 'STALE') registro = buscar(registro.id) || registro;
        else throw erro;
      }
    }
    const entradaAnterior = layouts[registro.id] && typeof layouts[registro.id] === 'object' ? layouts[registro.id] : {};
    const estudoLimpo = typeof deps.limparEstudo === 'function'
      ? deps.limparEstudo(entradaCorrente.study && typeof entradaCorrente.study === 'object' ? entradaCorrente.study : {})
      : (entradaCorrente.study && typeof entradaCorrente.study === 'object' ? entradaCorrente.study : {});
    layouts = {
      ...layouts,
      [registro.id]: {
        ...entradaAnterior,
        nativePath: registro.nativePath || nativo || '',
        /* Prévia e peça lembrada do quadro (o `previewFile` e o
           `quadro[free:<id>].open` fiéis): sem texto novo, o anterior
           fica — quem chama entrega a prévia do descritor do tutor. */
        preview: typeof entradaCorrente.preview === 'string' && entradaCorrente.preview
          ? entradaCorrente.preview : (entradaAnterior.preview || ''),
        quadroOpen: typeof entradaCorrente.quadroOpen === 'string'
          ? entradaCorrente.quadroOpen : (entradaAnterior.quadroOpen || ''),
        engine: entradaCorrente.engine || entradaAnterior.engine || 'opencode',
        draft: rascunho,
        pdfs: Array.isArray(entradaCorrente.pdfs) ? entradaCorrente.pdfs : [],
        tabs: entradaCorrente.tabs || null,
        pdfRotations: entradaCorrente.pdfRotations && typeof entradaCorrente.pdfRotations === 'object' ? entradaCorrente.pdfRotations : {},
        pdfPapers: entradaCorrente.pdfPapers || null,
        study: estudoLimpo,
        referenceVisible: entradaCorrente.referenceVisible !== false,
        chatWidth: inteiroLivre(entradaCorrente.chatWidth) || 390,
        calcHeight: inteiroLivre(entradaCorrente.calcHeight) || 220,
        pdfSplit: typeof entradaCorrente.pdfSplit === 'number' && entradaCorrente.pdfSplit > 0 ? entradaCorrente.pdfSplit : 0.5,
        ggbBase64: typeof entradaCorrente.ggbBase64 === 'string' ? entradaCorrente.ggbBase64 : '',
      },
    };
    ativoId = registro.id;
    return registro;
  }

  /** @param {Record<string, any>} entradaCorrente */
  async function persistirSessao(entradaCorrente) {
    const registro = atualizarSessao(entradaCorrente);
    if (registro) await persistir();
    return registro;
  }

  /**
   * O `freeSessionList` fiel (free-session-host.cjs:157): o índice das
   * abas de conversa, recentes primeiro; a prévia é a do layout gravado
   * no persist (`previewFile` fiel, do descritor do tutor no porte).
   * @returns {Record<string, any>[]}
   */
  function indice() {
    const padrao = tituloPadraoLivre();
    const rotuloPadrao = typeof deps.rotuloPadrao === 'string' && deps.rotuloPadrao ? deps.rotuloPadrao : padrao;
    const linhas = [];
    for (const registro of listar()) {
      if (!registro.nativePath || caminhoPiLegado(registro.nativePath)) continue;
      const promovido = !!(registro.promotion && registro.promotion.status === 'promoted');
      const motorLayout = layouts[registro.id] && typeof layouts[registro.id].engine === 'string' ? layouts[registro.id].engine : '';
      linhas.push({
        path: registro.nativePath,
        started: Date.parse(registro.createdAt) || Date.parse(registro.updatedAt) || 0,
        preview: (layouts[registro.id] && typeof layouts[registro.id].preview === 'string' ? layouts[registro.id].preview : ''),
        engine: motorLayout === 'claude' ? 'claude' : 'opencode',
        label: (registro.title === padrao ? rotuloPadrao : registro.title) || rotuloPadrao,
        promoted: promovido,
        promotedCourseId: promovido ? registro.promotion.courseId : '',
        sessionId: registro.id,
        rev: registro.rev,
      });
    }
    return linhas.sort((a, b) => (b.started || 0) - (a.started || 0));
  }

  /**
   * As conversas ligadas de uma sessão livre (o `linked` do layout fiel),
   * saneadas na leitura como no host do quadro fiel.
   * @param {string} sessionId @returns {Array<{courseId: string, session: string}>}
   */
  function ligadasDe(sessionId) {
    const entrada = layouts[sessionId] && typeof layouts[sessionId] === 'object' ? layouts[sessionId] : {};
    return sanitizarLigadasQuadro(entrada.linked);
  }

  /**
   * Liga a conversa da matéria à sessão livre (`selectCopy` fiel): a fonte
   * entra no `linked` do layout uma vez e o layout persiste no `free`.
   * @param {string} sessionId @param {{courseId: string, session: string}} fonte
   * @param {boolean} [persistirAgora] false deixa a gravação para o persist seguinte
   */
  async function vincularSessao(sessionId, fonte, persistirAgora = true) {
    const registro = buscar(sessionId);
    if (!registro) throw new ErroLivre('NOT_FOUND', mensagemLivre('err.freews.notFound'));
    const anterior = layouts[sessionId] && typeof layouts[sessionId] === 'object' ? layouts[sessionId] : {};
    layouts = {...layouts, [sessionId]: {...anterior, linked: ligarConversaQuadro(anterior.linked, fonte)}};
    if (persistirAgora) await persistir();
    return ligadasDe(sessionId);
  }

  /**
   * O payload do workspace ativo para o `initialData` (o
   * `freeWorkspacePayload` fiel): o `quadroOpen` é o id da peça aberta na
   * aba do quadro da sessão, que o boot lê do estado (`free:<id>.open`);
   * sem o argumento vivo, vale o lembrado persistido no layout.
   * @param {unknown} [quadroAberto] @returns {Record<string, any>}
   */
  function payloadAtivo(quadroAberto) {
    const registro = ativo();
    const lembrado = registro && layouts[registro.id] && typeof layouts[registro.id].quadroOpen === 'string'
      ? layouts[registro.id].quadroOpen : '';
    const quadroOpen = typeof quadroAberto === 'string' ? quadroAberto : lembrado;
    if (!registro) {
      return {kind: 'free', id: ID_LIVRE, sessionId: '', title: tituloPadraoLivre(), materials: [], promotedCourseId: '', quadroOpen};
    }
    return {...payloadWorkspaceLivre(registro), quadroOpen};
  }

  /**
   * O registro ativo ou o erro do host (`err.free.inactive`).
   * @returns {Record<string, any>}
   */
  function registroAtivoOuErro() {
    const registro = ativo();
    if (!registro) throw new ErroLivre('INACTIVE', 'A sessão Livre não está ativa.');
    if (!buscar(registro.id)) throw new ErroLivre('UNAVAILABLE', 'A sessão Livre não está disponível.');
    return registro;
  }

  /**
   * O `free-rename` fiel (free-host.cjs:102): título cortado no teto do
   * núcleo, `rev` novo; quem chama devolve o `initialData` inteiro.
   * @param {unknown} tituloBruto @returns {Promise<Record<string, any>>}
   */
  async function renomear(tituloBruto) {
    const titulo = typeof tituloBruto === 'string' ? tituloBruto.slice(0, tetoTituloLivre()) : '';
    return comMutacao('rename', async () => {
      const registro = registroAtivoOuErro();
      assertAberto(registro);
      const renomeado = gravarRegistro(registro, {title: titulo});
      await persistir();
      if (typeof deps.aoRenomearSessao === 'function') await deps.aoRenomearSessao(renomeado);
      deps.registrarReal('livre.renomear', `${renomeado.id} rev=${renomeado.rev}`);
      return renomeado;
    });
  }

  /**
   * O ramo `pdfDraft` do `updateWorkspace` fiel (`free-workspace-store.cjs:84`):
   * carrega o registro pelo id, valida o rascunho (`normalizePdfDraft`, com
   * `BAD_DRAFT`/`NOT_FOUND` fiéis), grava com `rev`+1 e devolve o registro
   * novo. Quem chama persiste (`persistir()`), como o `writeRecord` fiel.
   * @param {unknown} sessionId @param {unknown} pdfDraft
   * @returns {Record<string, any>}
   */
  function atualizarRascunhoPdf(sessionId, pdfDraft) {
    const registro = buscar(sessionId);
    if (!registro) throw new ErroLivre('NOT_FOUND', mensagemLivre('err.freews.notFound'));
    const draft = normalizarRascunhoPdfLivre(pdfDraft);
    if (pdfDraft !== null && !draft) throw new ErroLivre('BAD_DRAFT', 'conteúdo do PDF inválido');
    const proximo = gravarRegistro(registro, {pdfDraft: draft});
    if (!draft) delete proximo.pdfDraft;
    return proximo;
  }

  return {
    restaurar, brutoEstado, persistir, listar, buscar, ativo, gravarRegistro,
    capturarEscopo, escopoAtual, assertEscopo, assertAberto, mutacaoAtiva, navegacaoAtiva,
    afirmarSemMutacao, afirmarSemNavegacao, esperarMutacao, comMutacao, comNavegacao, garantirCaminho, criarRegistro, garantirAtivo,
    registrarPorToken, hidratar, definirGgbDaSessao, atualizarSessao, persistirSessao, indice, payloadAtivo,
    atribuirCaminhoNativo, gravarPromocao, ligadasDe, vincularSessao, registroAtivoOuErro, renomear,
    atualizarRascunhoPdf,
  };
}

export {criarSessoesLivres};
