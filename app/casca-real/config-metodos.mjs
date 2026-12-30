// @ts-check
/* Fábrica dos métodos desk.* de config (B.6): liga o disco isolado do Rust
   (`config.rs`/`janela.rs`) ao renderer copiado — config completa e
   `saveConfig` persistente, `needsSetup` da primeira abertura, idiomas com
   troca em tela, preferências finas, favoritos, presets de layout,
   preparação da primeira abertura e os seletores de arquivo/pasta/
/* executável pelo diálogo nativo. Os puros (normalização) moram em
   `config-shim.mjs`; aqui só o estado da caixa e a fiação. */
import {
  cursosVisiveisConfig, descobrirCursosConfig, idiomaSalvoNormalizado, modificarFavoritosConfig, modificarLojaPresetsConfig,
  normalizarConfig, normalizarFavoritoConfig, normalizarIdiomaTutor, precisaDeSetupConfig,
  resolverIdiomaUi, sanitizarLojaPresetsConfig, sementeConfig, withHiddenCourses,
} from './config-shim.mjs';
import {normalizarLayoutCarregado} from './estado-shim.mjs';
import {criarFilaDeLojas} from './fila-lojas.mjs';
import {mensagemBackup} from './backup-textos.mjs';
import {mensagemTutor} from './tutor-fake.mjs';

/** A versão que a tela Sobre, as Novidades e o relatório de problema usam.
    Igual à do package.json (tests/versao-do-app.test.mjs confere). */
export const VERSAO_SUMMA = '2.0.0';

/**
 * @typedef {import('./config-shim.mjs').DepsConfig & {
 *   abrirNotaCurso?: (pedido: {courseId: string, rel: string}) => Promise<unknown>,
 *   aoAplicarCurso?: (id: string) => Promise<void> | void,
 *   invalidarConnect?: (motivo?: string) => void
 * }} DepsMetodosConfig
 */
const ID_LIVRE_METODOS = 'mesa-free';
const IDIOMAS_METODOS = ['pt-BR', 'en'];

/** Títulos do diálogo de executável por idioma da UI: os textos do
 *  catálogo `settings.pickExecutable.*` (executable-host.cjs:50). Os
 *  outros seletores desta fábrica (pasta, .xopp, primeira vez) abrem
 *  SEM título na fiel — pickDirectory/showOpenDialog sem `title`
 *  (first-run.cjs:134, boot-ipc-host.mts:110,117) —, por isso os
 *  chamadores passam `''` e o Rust cai no título padrão do SO. */
const TITULOS_EXECUTAVEL_METODOS = {
  'pt-BR': {xournal: 'Escolher o Xournal++', opencode: 'Escolher o executável do OpenCode'},
  en: {xournal: 'Choose Xournal++', opencode: 'Choose the OpenCode executable'},
};

/**
 * O PDF preferido de um painel (o `pickPdfs` fiel, simplificado ao usado):
 * o primeiro cujo caminho contém a preferência, senão o primeiro livre.
 * @param {any[]} biblioteca
 * @param {any} painel
 * @param {Set<string>} usados
 * @returns {string | null}
 */
export function escolherPdfPreferidoMetodos(biblioteca, painel, usados) {
  const tokens = (Array.isArray(painel?.prefer) ? painel.prefer : [painel?.prefer])
    .filter((token) => typeof token === 'string' && token.trim())
    .map((token) => token.trim().toLowerCase())
    /* O padrão é guardado em português; em inglês o arquivo se chama "Limits". */
    .flatMap((token) => (token === 'limites' ? [token, 'limits'] : [token]));
  const livres = biblioteca.filter((item) => !usados.has(item.path));
  if (tokens.length) {
    const achado = livres.find((item) => tokens.some((token) => item.path.toLowerCase().includes(token) || item.name.toLowerCase().includes(token)));
    if (achado) {
      usados.add(achado.path);
      return achado.path;
    }
  }
  const primeiro = livres[0];
  if (primeiro) usados.add(primeiro.path);
  return primeiro?.path || null;
}

/** Frase de um erro do `invoke`: o Tauri rejeita com texto ou com o
 * `{message, code}` de `casca_config_gravar`. @param {any} erro @returns {string} */
export function mensagemDoErroInvoke(erro) {
  return typeof erro?.message === 'string' ? erro.message : String(erro);
}

/**
 * Cria os métodos de config e o construtor dos dados iniciais sobre as
 * dependências injetadas (o estado e o idioma moram no shim-boot).
 * @param {DepsMetodosConfig} deps
 */
export function criarMetodosConfig(deps) {
  /** @type {'legado' | 'config' | null} */
  let modo = null;
  /** @type {Record<string, any> | null} */
  let configGuardada = null;
  const naVezDaLoja = criarFilaDeLojas();
  /** O `live.courses` fiel: matérias visíveis (config explícito existente +
   *  cofre descoberto − ocultas), snapshot atualizado no boot, Salvar,
   *  promoção da Livre, restauração e adoção — nunca só por ler. @type {any[]} */
  let cursosVivos = [];
  /** Última resposta de `casca_cursos_descobrir` (`{cursos, erro}`);
   *  comando ausente (fakes antigos) = lista vazia, sem erro. */
  let descobertaCursos = {cursos: [], erro: ''};
  /**
   * Caminhos de pastas de matéria existentes no último `casca_config_ler`;
   * `null` = comando antigo sem o campo (desconhecido: tudo existe).
   * @type {Set<string> | null}
   */
  let caminhosCursosExistentesConfig = null;
  let vaultExiste = false;
  /** @type {Set<string>} */
  const pastasEntregues = new Set();
  /** @type {Map<string, Set<string>>} */
  const executaveisEntregues = new Map();
  /** @type {Map<string, string>} */
  const caminhosSoltos = new Map();
  let solturaRegistada = false;
  /* Guardas de navegação/mutação fiéis (`desk-guards-host.cjs:21-22,46-52`):
     injetadas pelo shim-boot; fakes antigos sem elas seguem passando. */
  const comNavegacao = typeof deps.comNavegacao === 'function' ? deps.comNavegacao : (/** @type {any} */ fn) => fn();
  const afirmarSemMutacao = typeof deps.afirmarSemMutacao === 'function' ? deps.afirmarSemMutacao : () => {};
  const afirmarSemNavegacao = typeof deps.afirmarSemNavegacao === 'function' ? deps.afirmarSemNavegacao : () => {};
  const registrarLogFiel = typeof deps.registrarLogFiel === 'function' ? deps.registrarLogFiel : () => {};

  /** Captura os caminhos de um arrastar-e-soltar quando a webview os expõe
   *  (`File.path`); sem caminho, regista uma vez o que o evento trouxe. */
  function aoSoltarCaptura(/** @type {any} */ evento) {
    const arquivos = evento?.dataTransfer?.files;
    if (!arquivos) return;
    for (const arquivo of Array.from(arquivos)) {
      const caminho = typeof arquivo?.path === 'string' && arquivo.path ? arquivo.path : '';
      if (caminho && typeof arquivo.name === 'string') {
        caminhosSoltos.set(`${arquivo.name}:${arquivo.size}`, caminho);
        caminhosSoltos.set(arquivo.name, caminho);
      }
    }
    if (!solturaRegistada && arquivos.length && ![...arquivos].some((a) => typeof a?.path === 'string' && a.path)) {
      solturaRegistada = true;
      const chaves = arquivos.length ? Object.keys(arquivos[0]) : [];
      deps.registrarChamada('soltarSemCaminho', `arquivos sem path (${chaves.join(',') || 'sem chaves'}) — DECISÃO B.6`);
    }
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('drop', aoSoltarCaptura, true);
  }

  /** Promessa da carga única da config: quem chama junto espera a mesma
   *  leitura em vez de reler o disco ou sair com a guardada vazia. */
  let promessaConfigCarregada = null;
  /** Impede segundo `casca_barra_menu` enquanto o popup nativo ainda está aberto. */
  let menuBarraEmVoo = false;

  /** Carrega o `config.json` isolado e compartilha a leitura entre quem chama. */
  function carregarConfig(reler = false) {
    if (reler) promessaConfigCarregada = carregarConfigUmaVez();
    promessaConfigCarregada ??= carregarConfigUmaVez();
    return promessaConfigCarregada;
  }

  const configSemMaterias = () => configGuardada != null && cursosVivos.length === 0;

  /** A plataforma da identidade das matérias (mesma de `construirDadosIniciais`). */
  const plataformaConfig = () => {
    const informada = typeof deps.plataforma === 'function' ? deps.plataforma() : '';
    return informada || 'darwin';
  };

  /**
   * O `fs.existsSync(c.path)` do `mergeCourses` fiel (`desk/courses.cjs:153`)
   * chega pelo Rust no `casca_config_ler` (`caminhos_cursos_existentes`). Fakes
   * antigos sem o campo deixam `caminhosCursosExistentesConfig` nulo e não
   * escondem matéria.
   * @param {any} lida
   */
  function guardarExistenciaCursosConfig(lida) {
    caminhosCursosExistentesConfig = Array.isArray(lida?.caminhos_cursos_existentes)
      ? new Set(lida.caminhos_cursos_existentes.filter((/** @type {unknown} */ item) => typeof item === 'string'))
      : null;
  }

  /** @param {string} caminho @returns {boolean} */
  function pastaMateriaExisteConfig(caminho) {
    if (!caminho) return false;
    if (caminhosCursosExistentesConfig === null) return true;
    return caminhosCursosExistentesConfig.has(caminho);
  }

  /** A descoberta vem do Rust (`casca_cursos_descobrir`), que lê o
   *  `vaultPath` da config gravada e não aceita caminho da webview. Comando
   *  ausente/antigo ou erro de IPC = sem descoberta (o config explícito segue
   *  valendo, como num fake legado). */
  async function lerDescobertaCursosConfig() {
    try {
      const resposta = /** @type {any} */ (await deps.invoke('casca_cursos_descobrir'));
      descobertaCursos = {
        cursos: Array.isArray(resposta?.cursos)
          ? resposta.cursos.filter((/** @type {unknown} */ nome) => typeof nome === 'string' && nome)
          : [],
        erro: typeof resposta?.erro === 'string' ? resposta.erro : '',
      };
    } catch {
      descobertaCursos = {cursos: [], erro: ''};
    }
  }

  /** O `appendLog(area, line)` fiel (`desk/courses.cjs:50-51`) na área do log. */
  const registrarLogCursosConfig = (/** @type {string} */ area, /** @type {string} */ linha) => {
    registrarLogFiel(area, 'info', linha);
  };

  /**
   * O `mergeCourses(config, log)` fiel (`desk/courses.cjs:147-173`): aplica
   * rótulos à descoberta, prefiltra o config explícito pela existência da
   * pasta e mescla com as ocultas pelo núcleo (`cursosVisiveisConfig`). O log
   * do erro de leitura de `Courses` sai pela área `courses`; a promoção da
   * Livre passa `registrarLog` no-op porque `free-promotion-host.cjs:161`
   * chama `mergeCourses(live.config)` sem `appendLog`.
   */
  function atualizarCursosVivos(
    config = configGuardada,
    plataforma = plataformaConfig(),
    registrarLog = registrarLogCursosConfig,
  ) {
    const descobertos = descobrirCursosConfig(config || {}, descobertaCursos, registrarLog, plataforma);
    cursosVivos = cursosVisiveisConfig(config || {}, plataforma, descobertos, pastaMateriaExisteConfig);
    return cursosVivos;
  }

  /** O `live.courses` fiel da mesa (para lista, troca, backup, biblioteca,
   *  busca): `{id, name, path}` como o `mergeCourses` da 1.5.3 devolve. */
  const cursosAtuais = () => cursosVivos.map((/** @type {any} */ curso) => ({
    id: String(curso.id), name: String(curso.name ?? ''), path: String(curso.path ?? ''),
  }));

  function cursoAtivoConfig(estado = deps.lerEstado()) {
    const id = estado.activeCourseId;
    if (!configGuardada || id === ID_LIVRE_METODOS) return null;
    return cursosVivos.find((/** @type {any} */ curso) => curso.id === id) || cursosVivos[0] || null;
  }

  /** @param {string} pasta */
  async function bibliotecaCursoConfig(pasta) {
    /** @type {any[]} */
    let library = [];
    if (pasta) {
      try {
        const achados = await deps.invoke('casca_listar_pdfs', {dir: pasta});
        if (Array.isArray(achados)) {
          library = achados
            .filter((item) => item && typeof item.path === 'string')
            .map((item) => ({name: String(item.name || ''), path: item.path, folder: String(item.folder || '')}));
        }
      } catch {
        library = [];
      }
    }
    const usados = new Set();
    const paineis = configGuardada?.desk.panels;
    const preferred = [
      escolherPdfPreferidoMetodos(library, paineis?.[0], usados),
      escolherPdfPreferidoMetodos(library, paineis?.[1], usados),
    ];
    return {library, preferred};
  }

  async function carregarConfigUmaVez() {
    /** @type {any} */
    let lida = null;
    try {
      lida = await deps.invoke('casca_config_ler');
    } catch (erroConfig) {
      deps.registrarChamada('configLerFalha', String(erroConfig));
      lida = null;
    }
    const formaValida = !!lida && typeof lida === 'object' && ('config' in lida || 'existe' in lida);
    if (!formaValida) {
      deps.registrarChamada('configModo', `legado (lida=${JSON.stringify(lida)?.slice(0, 120)})`);
      modo ??= 'legado';
      return modo;
    }
    deps.registrarReal('configModo', 'config');
    modo = 'config';
    vaultExiste = lida.vault_existe === true;
    guardarExistenciaCursosConfig(lida);
    await lerDescobertaCursosConfig();
    const casca = await deps.lerConfigCasca().catch(() => null);
    const virgem = casca?.virgem === true && !lida.existe;
    if (virgem || !lida.config || typeof lida.config !== 'object') {
      /* Instalação Linux virgem (`existe: false`, `config: null`): o Rust
         detecta o `xournalpp` e o embarca em `xournal_path_linux`, como o
         `seedConfig` fiel que nasce com `detectXournalPath()`. A semente
         conserva `existe: false`/`needsSetup` do boot virgem. */
      configGuardada = sementeConfig(deps.dirCasca(), typeof lida.xournal_path_linux === 'string' ? lida.xournal_path_linux : '');
      if (virgem) vaultExiste = false;
    } else {
      configGuardada = normalizarConfig(lida.config, {});
    }
    /* Boot (`boot-host.mts:124`): uma vez por carga da config, com o mesmo
       log da fiel para `Courses` ilegível. */
    atualizarCursosVivos(configGuardada);
    return modo;
  }

  /** Re-lê os fatos de disco (`vaultExiste`, pastas das matérias e a
   *  descoberta do cofre) após gravar. */
  async function atualizarVaultExiste() {
    try {
      const lida = /** @type {any} */ (await deps.invoke('casca_config_ler'));
      if (lida && typeof lida === 'object' && 'vault_existe' in lida) vaultExiste = lida.vault_existe === true;
      if (lida && typeof lida === 'object') guardarExistenciaCursosConfig(lida);
    } catch { /* o fato fica o anterior */ }
    await lerDescobertaCursosConfig();
  }

  /**
   * Os favoritos da matéria ativa a partir da loja isolada.
   * @param {string} cursoId
   * @returns {Promise<any[]>}
   */
  async function lerFavoritos(cursoId) {
    if (!cursoId) return [];
    try {
      const loja = /** @type {any} */ (await deps.invoke('casca_bookmarks_ler'));
      const lista = loja && typeof loja === 'object' && Array.isArray(loja[cursoId]) ? loja[cursoId] : [];
      return lista.map(normalizarFavoritoConfig).filter(Boolean);
    } catch {
      return [];
    }
  }

  /**
   * O payload `language` fiel (language-host.cjs:43,49): a UI é resolvida
   * (salvo normalizado manda; sem salvo vale o locale do sistema — R5),
   * mas o tutor volta GUARDADO, inclusive `'follow'` — a faixa do
   * renderer pinta "Acompanhar" dele; quem consome o idioma do tutor
   * resolve follow→UI na ponta. Sem a dependência `idiomaSistema`
   * (fakes antigos), o idioma de boot faz o papel de locale já
   * resolvido pelo shim.
   * @param {Record<string, any>} estado
   */
  function idiomaResolvido(estado) {
    const salvo = idiomaSalvoNormalizado(estado.uiLanguage);
    const sistema = typeof deps.idiomaSistema === 'function' ? deps.idiomaSistema() : deps.idiomaAtual();
    const ui = resolverIdiomaUi(salvo, sistema);
    return {ui, tutor: normalizarIdiomaTutor(estado.tutorLanguage), chosen: salvo !== ''};
  }

  /** O `lastPdfModel` fiel (`course-state-host.cjs:203-204,254`): o último
   *  modelo de PDF salvo por matéria/sessão Livre. */
  function modeloPdfSalvo(estado) {
    const idCurso = estado.courseId || estado.activeCourseId || '';
    const chave = idCurso === ID_LIVRE_METODOS ? `free:${estado.free?.activeId || ''}` : `course:${idCurso}`;
    const salvo = estado.pdfModels && typeof estado.pdfModels === 'object' ? estado.pdfModels[chave] : null;
    return salvo && typeof salvo === 'object' ? salvo : null;
  }

  /** Título do seletor de executável no idioma resolvido da UI (o
   *  `t('settings.pickExecutable.*')` fiel, executable-host.cjs:50). */
  const tituloDoExecutavel = (/** @type {'xournal' | 'opencode'} */ tipo) =>
    TITULOS_EXECUTAVEL_METODOS[idiomaResolvido(deps.lerEstado()).ui][tipo];

  async function pastaMateriaAtiva() {
    await carregarConfig();
    const estado = deps.lerEstado();
    if (estado.activeCourseId === ID_LIVRE_METODOS || configSemMaterias()) return '';
    if (modo === 'legado') return estado.courseId === ID_LIVRE_METODOS ? '' : deps.dirCasca();
    return cursoAtivoConfig(estado)?.path || '';
  }

  /** O `config` do payload de tela. */
  const configDaTela = (cfg = /** @type {Record<string, any>} */ (configGuardada)) => ({
    vaultPath: cfg.vaultPath,
    runtimePath: cfg.runtimePath || deps.dirCasca(),
    piPath: cfg.piPath, claudePath: cfg.claudePath,
    xournalPath: cfg.xournalPath, opencodePath: cfg.opencodePath,
    courses: cfg.courses, hiddenCourses: cfg.hiddenCourses,
    desk: cfg.desk, platform: plataformaConfig(),
  });

  /** Monta os dados iniciais da config real (B.6) ou cai no legado injetado. */
  async function construirDadosIniciais() {
    const estadoBase = deps.lerEstado();
    await carregarConfig();
    /* B.11 fatia 13 (B1 + ESTADO-CRU): o restore do curso limpa e
       autoriza o estudo a partir do estado corrente e o layout sai
       normalizado, como no `initialData` fiel — antes do ramo legado,
       que repete o restore de forma idempotente. */
    if (typeof deps.restaurarEstudoXopp === 'function' && estadoBase && typeof estadoBase === 'object') {
      estadoBase.study = await deps.restaurarEstudoXopp(estadoBase.study || {});
    }
    if (estadoBase && typeof estadoBase === 'object') {
      Object.assign(estadoBase, normalizarLayoutCarregado(estadoBase));
    }
    if (modo === 'legado') return deps.comMetaTutor(await hidratarResume(await deps.dadosLegados(estadoBase)));
    const cfg = /** @type {Record<string, any>} */ (configGuardada);
    const plataforma = plataformaConfig();
    /* O `live.courses` fiel: snapshot atualizado no boot/Salvar/promoção/
       restauração (não redescobre a cada payload nem a cada getConfig). */
    const visiveis = cursosVivos;
    const estado = {...estadoBase};
    const ativoSalvo = typeof estado.activeCourseId === 'string' ? estado.activeCourseId : '';
    const ehLivre = ativoSalvo === ID_LIVRE_METODOS || configSemMaterias();
    const cursoAtivo = cursoAtivoConfig(estado);
    const [{library: biblioteca, preferred}, bookmarks] = await Promise.all([
      bibliotecaCursoConfig(cursoAtivo?.path || ''),
      lerFavoritos(cursoAtivo?.id || ''),
    ]);
    const pdfsSalvos = Array.isArray(estado.pdfs) ? estado.pdfs : [];
    if (biblioteca[0] && !pdfsSalvos[0]?.path) {
      estado.pdfs = [
        {path: preferred[0] || biblioteca[0].path, page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false, minimized: false},
        ...pdfsSalvos.slice(1),
      ];
    }
    const fatos = deps.fatosTutor();
    const language = idiomaResolvido(estado);
    const dados = {
      /* `needsSetup` fiel recebe `live.courses` (`boot-ipc-host.mts:107`): a
         matéria descoberta no cofre conta como matéria. */
      needsSetup: precisaDeSetupConfig(cfg, vaultExiste, cursosVivos),
      courseId: ehLivre ? ID_LIVRE_METODOS : (cursoAtivo?.id || ''),
      course: ehLivre ? (language.ui === 'en' ? 'Free' : 'Livre') : (cursoAtivo?.name || ''),
      courses: visiveis.map((/** @type {any} */ curso) => ({
        kind: 'course', id: curso.id, name: curso.name, path: curso.path, color: curso.color || '#graphite',
        ...(curso.figure ? {figure: curso.figure} : {}),
      })),
      visibleCourses: visiveis,
      workspace: ehLivre ? {kind: 'free', id: ID_LIVRE_METODOS} : {kind: 'course', id: cursoAtivo?.id || ''},
      library: biblioteca,
      preferred,
      bookmarks,
      state: estado,
      config: configDaTela(cfg),
      engine: 'opencode',
      detectedOpenCode: fatos.versaoAntiga ? '' : (fatos.ligado ? fatos.binario : (cfg.opencodePath || '')),
      detectedOpenCodeOldVersion: fatos.versaoAntiga || '', visibleEngines: ['opencode'],
      session: '', sessions: [], caps: null, capabilities: null, conversationStatus: null,
      pdfDraft: null, pdfModel: modeloPdfSalvo(estado), messages: [], cards: [], pending: null, resume: null, review: [],
      /* Fiel `captureAvailable() = windowCaptureAvailable() || ambitusLinked()`
         (`desk/src/boot-host.mts:239,244`; initialData em
         `desk/course-state-host.cjs:267`): independente do tutor ligado. */
      captureAvailable: deps.capturarAtiva() || deps.ambitusLigado?.() === true,
      windowCaptureAvailable: deps.capturarAtiva(), ambitusLinked: deps.ambitusLigado?.() === true,
      platform: plataforma, home: deps.home?.() || '',
      language,
      deskVersion: `${VERSAO_SUMMA} (casca B.1)`, releaseVersion: VERSAO_SUMMA, usesSystemNode: false, /* D29/#148: bundle sem Node do sistema */
    };
    /* B.11 fatia 19: a aba Livre (B.6) tinha o workspace vazio aqui; a
       fábrica do shim injeta o payload da sessão, a Livre encabeçando as
       matérias e o índice de conversas livres, como no host fiel. */
    if (ehLivre && typeof deps.livrePayload === 'function') {
      const livre = await deps.livrePayload();
      if (livre) {
        dados.workspace = livre.workspace;
        dados.courses = livre.courses(dados.courses);
        dados.library = livre.library;
        dados.preferred = [null, null];
        dados.resume = null;
        dados.bookmarks = [];
        dados.pdfDraft = null;
        dados.session = livre.session;
        dados.sessions = livre.sessions;
        dados.course = livre.courseName;
      }
    }
    /* `allCourses` fiel (course-state-host.cjs:140): o payload encabeça
       sempre com a Livre — é ela que a paleta (⌘K) lista quando a ativa é
       uma matéria real (o catálogo pula só a ativa); sem isto, uma
       matéria só esvaziava a seção Matérias nos dois temas. Com a Livre
       ativa ela já entrou pelo `livrePayload` acima; aqui só repõe
       quando faltou. `visibleCourses`/`config.courses` seguem só reais. */
    if (!dados.courses.some((/** @type {any} */ curso) => curso?.id === ID_LIVRE_METODOS)) {
      dados.courses = [
        {kind: 'free', id: ID_LIVRE_METODOS, name: language.ui === 'en' ? 'Free' : 'Livre', path: ''},
        ...dados.courses,
      ];
    }
    return deps.comMetaTutor(await hidratarResume(dados));
  }

  /* R1 (revisão geral B.11): o `resume: resumePayload()` do `initialData`
     fiel — o registro do "Encerrar por hoje" volta no payload do boot e da
     troca de matéria; na Livre é null, como lá. Sem a dependência (testes
     antigos), ficam os nulls de antes. */
  async function hidratarResume(/** @type {any} */ dados) {
    if (typeof deps.lerResume !== 'function' || !dados || typeof dados !== 'object') return dados;
    if (dados.courseId === ID_LIVRE_METODOS) return dados;
    dados.resume = await deps.lerResume(dados).catch(() => null);
    return dados;
  }

  /**
   * Um diálogo de arquivo/pasta pela costura única do Rust. `campo` identifica
   * ao host qual executável o seletor entregou (sem ele, o Rust não lembra o
   * caminho — a regra fail-closed do S1-A).
   * @param {'pdf' | 'pasta' | 'xopp' | 'executavel'} tipo
   * @param {string} titulo
   * @param {string} [campo]
   * @returns {Promise<string | null>}
   */
  async function invocarEscolha(tipo, titulo, campo) {
    const resposta = /** @type {any} */ (await deps.invoke('casca_escolher', {tipo, titulo, ...(campo ? {campo} : {})}));
    const caminho = resposta && typeof resposta.caminho === 'string' ? resposta.caminho : null;
    deps.registrarReal(`escolher:${tipo}`, resposta?.nativo === true ? 'painel nativo' : (caminho ? 'costura de prova' : 'cancelado'));
    return caminho;
  }

  /**
   * O objeto realmente gravado pelo Rust. Harnesses antigos devolviam
   * `undefined`/`{ok:true}` no invoke falso; neles vale o objeto enviado.
   * @param {unknown} retorno
   * @param {Record<string, any>} enviada
   * @returns {Record<string, any>}
   */
  function configGravadaEfetiva(retorno, enviada) {
    const registro = retorno && typeof retorno === 'object' && !Array.isArray(retorno)
      ? /** @type {Record<string, any>} */ (retorno)
      : null;
    const pareceConfig = !!registro && typeof registro.vaultPath === 'string'
      && typeof registro.runtimePath === 'string' && Array.isArray(registro.courses);
    return pareceConfig ? registro : enviada;
  }

  /**
   * Os caminhos absolutos de um soltar-e-soltar do renderer (o `File.path`
   * quando a webview expõe; senão o mapa capturado no ouvinte acima).
   * @param {unknown} arquivos
   * @returns {string[]}
   */
  function caminhosDoSolto(arquivos) {
    if (!Array.isArray(arquivos)) return [];
    /** @type {string[]} */
    const caminhos = [];
    for (const arquivo of arquivos) {
      const direto = typeof (/** @type {any} */ (arquivo)?.path) === 'string' && (/** @type {any} */ (arquivo)).path
        ? (/** @type {any} */ (arquivo)).path
        : '';
      const pelaCaptura = arquivo && typeof (/** @type {any} */ (arquivo).name) === 'string'
        ? (caminhosSoltos.get(`${(/** @type {any} */ (arquivo)).name}:${(/** @type {any} */ (arquivo)).size}`) || caminhosSoltos.get((/** @type {any} */ (arquivo)).name)) || ''
        : '';
      const caminho = direto || pelaCaptura;
      if (caminho) caminhos.push(caminho);
    }
    return caminhos;
  }

  /**
   * Valida um payload de idioma com o valor recebido e o formato esperado.
   * @param {unknown} payload
   */
  function validarIdiomaPayload(payload) {
    const registro = payload && typeof payload === 'object' && !Array.isArray(payload)
      ? /** @type {Record<string, any>} */ (payload)
      : {};
    /* Os textos fiéis de language-host.cjs:61,64 (valor recebido em
       JSON + formatos esperados) — o renderer mostra a mensagem como
       ela vem do host. */
    if (registro.ui !== undefined && !IDIOMAS_METODOS.includes(registro.ui)) {
      throw new Error(`Idioma da interface ${JSON.stringify(registro.ui)} desconhecido; esperado "pt-BR" ou "en".`);
    }
    if (registro.tutor !== undefined && registro.tutor !== 'follow' && !IDIOMAS_METODOS.includes(registro.tutor)) {
      throw new Error(`Idioma do tutor ${JSON.stringify(registro.tutor)} desconhecido; esperado "follow", "pt-BR" ou "en".`);
    }
  }

  /** @type {Record<string, any>} */
  const metodos = {
    getConfig: async () => {
      /* Sem tutor, quem pergunta de novo pode ter acabado de instalar o programa. */
      if (!deps.fatosTutor?.().ligado) await deps.redetectarTutor?.();
      const dados = await construirDadosIniciais();
      /* As Configurações mandam de volta a config inteira que leem aqui. Montar o
         resto demora (lista os PDFs da pasta): vale a config do fim, com a
         gravação em curso, ou salvar outra coisa a desfaria. */
      await naVezDaLoja('config.json', async () => {});
      if (modo === 'config') { dados.config = configDaTela(); dados.visibleCourses = cursosVivos; }
      deps.registrarReal('getConfig', dados.needsSetup ? 'com setup' : 'com config');
      return dados;
    },
    saveConfig: async (/** @type {any} */ recebida) => comNavegacao(async () => {
      await carregarConfig();
      if (modo === 'legado') {
        deps.registrarReal('saveConfig', 'legado B.1 (descarta, como antes)');
        return deps.dadosLegados(deps.lerEstado());
      }
      /* `assertIdle(err.idle.settings)` (`boot-ipc-host.mts:128`). */
      await deps.afirmarRepouso?.();
      const {efetiva, mudouOpenCode, plataforma} = await naVezDaLoja('config.json', async () => {
        let gravadaConfig;
        const normalizada = normalizarConfig(recebida, {
          guardada: configGuardada,
          entregues: executaveisEntregues,
          /* executable-host.cjs:44 (main.cjs:250): o caminho ignorado fica no log. */
          aoIgnorarExecutavel: (campo) => registrarLogFiel('config', 'info', `${campo} ignorado: o caminho muda só pelo botão Escolher ou Detectar`),
        });
        /* boot-ipc-host.mts:129: `withHiddenCourses(live.courses, hidden, next, appendLog, live.config.courses)`
           recalcula as ocultas e preserva matéria de pasta ausente antes do normalize final.
           A lista anterior é `live.courses` (já mesclada com a descoberta): a
           matéria descoberta que o aluno tira do formulário entra nas ocultas. */
        const plataforma = plataformaConfig();
        const visiveisAnteriores = cursosVivos;
        const comOcultas = withHiddenCourses(
          visiveisAnteriores,
          configGuardada?.hiddenCourses || [],
          normalizada,
          (area, linha) => registrarLogFiel(area, 'info', linha),
          configGuardada?.courses || [],
          plataforma,
        );
        const salva = normalizarConfig(comOcultas, {
          guardada: configGuardada,
          entregues: executaveisEntregues,
        });
        try {
          gravadaConfig = await deps.invoke('casca_config_gravar', {configJson: JSON.stringify(salva)});
        } catch (erro) {
          /* boot-ipc-host.mts:145: o código do erro vai ao log, nunca à tela; a
             mensagem da tela continua a mesma (o Rust manda {message, code}). */
          const mensagem = mensagemDoErroInvoke(erro);
          const code = String(erro?.code || erro?.name || 'Error');
          registrarLogFiel('config', 'info', `falha ao salvar configurações: ${code}`);
          deps.registrarChamada('saveConfigFalha', mensagem);
          throw Object.assign(new Error(mensagem), code !== 'Error' ? {code} : {});
        }
        /* boot-ipc-host.mts:149: o save bem-sucedido vai ao log fiel. */
        registrarLogFiel('config', 'info', 'configurações salvas');
        const anterior = configGuardada;
        const efetiva = configGravadaEfetiva(gravadaConfig, salva);
        const mudouOpenCode = efetiva.opencodePath !== anterior?.opencodePath;
        configGuardada = efetiva;
        return {efetiva, mudouOpenCode, plataforma};
      });
      await atualizarVaultExiste();
      /* `boot-ipc-host.mts:152`: `live.courses = mergeCourses(live.config, appendLog)`
         depois de gravar. */
      atualizarCursosVivos(efetiva, plataforma);
      /* Fiel `save-config` (`boot-ipc-host.mts:151-153`): depois de gravar a
         config com sucesso, `stopBridge('configuração salva')` antes de aplicar. */
      if (typeof deps.invalidarConnect === 'function') deps.invalidarConnect('configuração salva');
      deps.registrarReal('saveConfig', 'config.json isolado gravado');
      // B.9: o menu nativo guarda a flag do Conferir e o nome do app.
      if (typeof deps.aoSalvarConfig === 'function') await deps.aoSalvarConfig(efetiva, mudouOpenCode);
      return construirDadosIniciais();
    }),
    switchCourse: async (/** @type {any} */ id) => {
      deps.registrarReal('switchCourse', String(id || ''));
      await carregarConfig();
      if (modo === 'legado') return deps.dadosLegados(deps.lerEstado());
      await deps.aplicarEstado({activeCourseId: String(id || '')});
      if (typeof deps.aoAplicarCurso === 'function') await deps.aoAplicarCurso(String(id || ''));
      return construirDadosIniciais();
    },
    languageGet: async () => idiomaResolvido(deps.lerEstado()),
    languageSet: async (/** @type {any} */ payload) => {
      validarIdiomaPayload(payload);
      const registro = /** @type {Record<string, any>} */ (payload);
      /** @type {Record<string, any>} */
      const patch = {};
      if (registro.ui) {
        patch.uiLanguage = registro.ui;
        deps.definirIdioma(registro.ui);
      }
      if (registro.tutor !== undefined) patch.tutorLanguage = registro.tutor;
      await deps.aplicarEstado(patch);
      const resolvido = idiomaResolvido(deps.lerEstado());
      deps.registrarReal('languageSet', `${resolvido.ui}/${resolvido.tutor}`);
      /* R5: espelha o `onChange: () => buildMenu()` fiel (desk/main.cjs:330):
         trocar o idioma retraduz o menu nativo na hora, sem reboot nem save. */
      if (typeof deps.aoTrocarIdioma === 'function') deps.aoTrocarIdioma(resolvido);
      return {ui: resolvido.ui, tutor: resolvido.tutor, chosen: resolvido.chosen};
    },
    languageRelink: async () => {
      deps.registrarReal('languageRelink', deps.tutorLigado() ? 'tutor ligado' : 'tutor desligado');
      if (!deps.tutorLigado()) return {relinked: false};
      const resposta = /** @type {any} */ (await deps.relinkTutor());
      /* O campo fiel é `busy` (o renderer copia lê `outcome.busy` para
         avisar sem derrubar o turno); `reason` nunca era lido. */
      return {relinked: resposta?.relinked === true, ...(resposta?.busy ? {busy: true} : {})};
    },
    layoutPresetsGet: async () => {
      deps.registrarReal('layoutPresetsGet', '');
      return sanitizarLojaPresetsConfig(deps.lerEstado().layoutPresets);
    },
    layoutPresetsSave: async (/** @type {any} */ payload) => {
      deps.registrarReal('layoutPresetsSave', String(payload?.action || ''));
      afirmarSemMutacao();afirmarSemNavegacao();
      const resultado = modificarLojaPresetsConfig(deps, deps.lerEstado().layoutPresets, payload);
      if (!resultado.ok) throw new Error(resultado.error || 'Layout inválido.');
      await deps.aplicarEstado({layoutPresets: resultado.store});
      return resultado.store;
    },
    /* O renderer fiel manda o booleano cru (`passivityPreference(enabled)`),
       e o host da 1.5.3 grava `enabled !== false` / `enabled === true`. */
    passivityPreference: async (/** @type {unknown} */ enabled) => {
      const avisa = enabled !== false;
      deps.registrarReal('passivityPreference', avisa ? 'avisa' : 'silencioso');
      await deps.aplicarEstado({passivityNotice: avisa});
    },
    webSearchPreference: async (/** @type {unknown} */ enabled) => {
      const ligado = enabled === true;
      deps.registrarReal('webSearchPreference', ligado ? 'ligado' : 'desligado');
      await deps.aplicarEstado({webSearch: ligado});
    },
    bookmarksSave: async (/** @type {any} */ payload) => naVezDaLoja('bookmarks.json', async () => {
      deps.registrarReal('bookmarksSave', String(payload?.mode || ''));
      /** @type {Record<string, any>} */
      let loja = {};
      try {
        const lida = /** @type {any} */ (await deps.invoke('casca_bookmarks_ler'));
        if (lida && typeof lida === 'object' && !Array.isArray(lida)) loja = lida;
      } catch (erro) {
        deps.registrarChamada('bookmarksLerFalha', String(erro));
      }
      const cursoId = String(payload?.courseId || '');
      const lista = modificarFavoritosConfig(Array.isArray(loja[cursoId]) ? loja[cursoId] : [], payload || {});
      if (cursoId) loja[cursoId] = lista;
      try {
        await deps.invoke('casca_bookmarks_gravar', {storeJson: JSON.stringify(loja)});
      } catch (erro) {
        deps.registrarChamada('bookmarksSaveFalha', String(erro));
      }
      return lista;
    }),
    firstRunDefaults: async () => {
      deps.registrarReal('firstRunDefaults', 'pasta de dados');
      try {
        const sugestao = /** @type {any} */ (await deps.invoke('casca_primeira_defaults'));
        if (sugestao && typeof sugestao.dataFolder === 'string') {
          const obsidianVault = String(sugestao.obsidianVault || '');
          pastasEntregues.add(sugestao.dataFolder);
          if (obsidianVault) pastasEntregues.add(obsidianVault);
          return {dataFolder: sugestao.dataFolder, obsidianVault};
        }
      } catch { /* o fallback de baixo cobre o fake dos testes */ }
      const fallback = {dataFolder: `${deps.dirCasca()}/Documents/Summa`, obsidianVault: ''};
      pastasEntregues.add(fallback.dataFolder);
      return fallback;
    },
    firstRunPrepare: async (/** @type {any} */ pasta) => {
      const alvo = String(pasta || '');
      deps.registrarReal('firstRunPrepare', alvo);
      if (!pastasEntregues.has(alvo)) {
        throw new Error(`Pasta de dados inesperada: ${alvo}. Escolha a pasta pelo seletor.`);
      }
      await deps.invoke('casca_primeira_preparar', {folder: alvo});
      return alvo;
    },
    /* O andamento da primeira abertura fica no host: o macOS só libera a
       captura depois de reabrir, e a pessoa volta ao mesmo ponto. */
    firstRunSaveProgress: async (/** @type {any} */ andamento) => {
      await deps.invoke('casca_primeira_guardar', {andamento: andamento ?? null});
    },
    firstRunProgress: async () => {
      const andamento = /** @type {any} */ (await deps.invoke('casca_primeira_retomar'));
      if (!andamento || typeof andamento !== 'object') return null;
      if (typeof andamento.notas === 'string') pastasEntregues.add(andamento.notas);
      return andamento;
    },
    firstRunResolveSaved: async (/** @type {any} */ pasta) => deps.invoke('casca_primeira_resolver', {paths: [String(pasta || '')]}),
    firstRunReopen: async () => { await deps.invoke('casca_primeira_reabrir'); },
    captureAllowed: async () => (await deps.invoke('casca_captura_liberada')) === true,
    xournalFound: async () => (await deps.invoke('casca_xournal_achado')) === true,
    captureAsk: async () => (await deps.invoke('casca_captura_pedir')) === true,
    firstRunPickDataFolder: async () => {
      /* Fiel sem título: pickDirectory() de first-run.cjs:134. `campo`
         identifica ao host a entrega para `casca_primeira_preparar`. */
      const caminho = await invocarEscolha('pasta', '', 'primeira');
      if (caminho) pastasEntregues.add(caminho);
      deps.registrarReal('firstRunPickDataFolder', caminho || 'cancelado');
      return caminho;
    },
    firstRunResolvePickedFolder: async () => {
      /* Fiel sem título: o mesmo pickDirectory() (first-run.cjs:156). */
      const caminho = await invocarEscolha('pasta', '');
      if (!caminho) return null;
      deps.registrarReal('firstRunResolvePickedFolder', caminho);
      return deps.invoke('casca_primeira_resolver', {paths: [caminho]});
    },
    firstRunResolveDrop: async (/** @type {any} */ arquivos) => {
      const caminhos = caminhosDoSolto(arquivos);
      deps.registrarReal('firstRunResolveDrop', `${caminhos.length} caminhos`);
      if (!caminhos.length) throw new Error(mensagemTutor('err.firstrun.dropPdfs'));
      return deps.invoke('casca_primeira_resolver', {paths: caminhos});
    },
    pickFolder: async () => {
      /* Fiel sem título: showOpenDialog sem `title` (boot-ipc-host.mts:110). */
      const caminho = await invocarEscolha('pasta', '');
      deps.registrarReal('pickFolder', caminho || 'cancelado');
      return caminho;
    },
    pickXopp: async () => {
      /* Fiel sem título, só com o filtro .xopp (boot-ipc-host.mts:117). */
      const caminho = await invocarEscolha('xopp', '');
      deps.registrarReal('pickXopp', caminho || 'cancelado');
      /* B.11 fatia 13 (B4): a escolha autoriza no ato, como o
         `authorizeXopp(pick result)` fiel; o caminho volta de qualquer
         forma (o renderer mostra o erro dele mesmo sem tocar o disco). */
      if (caminho && typeof deps.aoEscolherXopp === 'function') await deps.aoEscolherXopp(caminho);
      return caminho;
    },
    pickExecutable: async (/** @type {any} */ tipo) => {
      if (tipo !== 'xournal' && tipo !== 'opencode') {
        throw new Error(`Tipo de executável desconhecido: ${String(tipo)}. Use xournal ou opencode.`);
      }
      const caminho = await invocarEscolha('executavel', tituloDoExecutavel(tipo), tipo);
      if (caminho) {
        const campo = tipo === 'xournal' ? 'xournalPath' : 'opencodePath';
        if (!executaveisEntregues.has(campo)) executaveisEntregues.set(campo, new Set());
        executaveisEntregues.get(campo)?.add(caminho);
      }
      deps.registrarReal('pickExecutable', `${tipo}: ${caminho || 'cancelado'}`);
      return caminho;
    },
    setUiScale: async (/** @type {any} */ escala) => {
      deps.registrarReal('setUiScale', String(escala));
      try {
        await deps.invoke('casca_zoom', {escala});
      } catch (erro) {
        deps.registrarChamada('setUiScaleFalha', String(escala));
      }
    },
    /* Chaves da mesa trocadas nas Configurações (redesenho nº 22): grava só o
       `desk`, sem parar o tutor nem reler a matéria. O erro sobe para a linha. */
    saveDesk: async (/** @type {any} */ mudanca) => naVezDaLoja('config.json', async () => {
      deps.registrarReal('saveDesk', Object.keys(mudanca || {}).join(','));
      await carregarConfig();
      if (modo === 'legado') return {...mudanca};
      const base = /** @type {Record<string, any>} */ (configGuardada);
      const normalizada = normalizarConfig(
        {...base, desk: {...base.desk, ...mudanca}},
        {guardada: base, entregues: executaveisEntregues},
      );
      let gravada;
      try {
        gravada = await deps.invoke('casca_config_gravar', {configJson: JSON.stringify(normalizada)});
      } catch (erro) {
        throw new Error(mensagemDoErroInvoke(erro));
      }
      configGuardada = configGravadaEfetiva(gravada, normalizada);
      if (typeof deps.aoSalvarMesa === 'function') await deps.aoSalvarMesa();
      return configGuardada.desk;
    }),
    setCalculatorVisible: async (/** @type {any} */ visivel) => naVezDaLoja('config.json', async () => {
      deps.registrarReal('setCalculatorVisible', visivel === true ? 'visível' : 'oculta');
      await carregarConfig();
      if (modo === 'legado') return;
      const base = /** @type {Record<string, any>} */ (configGuardada);
      const normalizada = normalizarConfig(
        {...base, desk: {...base.desk, calculator: visivel === true}},
        {guardada: base, entregues: executaveisEntregues},
      );
      let gravada;
      try {
        gravada = await deps.invoke('casca_config_gravar', {configJson: JSON.stringify(normalizada)});
      } catch (erro) {
        deps.registrarChamada('setCalculatorVisibleFalha', mensagemDoErroInvoke(erro));
        return;
      }
      configGuardada = configGravadaEfetiva(gravada, normalizada);
    }),
    badge: async (/** @type {any} */ total) => {
      deps.registrarReal('badge', String(total));
      try {
        await deps.invoke('casca_badge', {n: typeof total === 'number' && Number.isFinite(total) ? total : 0});
      } catch { /* o selo é decorativo */ }
    },
    /** Só no Linux (`src/copy.mjs`): copia e confere. @param {{text?: string, png?: string}} dados */
    copyToClipboard: async ({text, png}) => {
      const copiou = await deps.invoke('casca_area_copiar', typeof text === 'string' ? {texto: text} : {png}) === true;
      deps.registrarReal('copyToClipboard', copiou ? 'copiado e conferido' : 'a área de transferência não recebeu');
      return copiou;
    },
    /** Só no Linux (`src/paste-image.mjs`): o que o evento de colar escondeu. @returns {Promise<{texto?: string | null, png?: string | null}>} */
    readClipboard: async () => {
      const colado = await deps.invoke('casca_area_colar');
      deps.registrarReal('readClipboard', colado?.png ? 'imagem' : colado?.texto ? 'texto' : 'nada');
      return colado;
    },
    openExternal: async (/** @type {any} */ alvo) => {
      /* O "Abrir" do Caderno manda `{kind: 'course-note', courseId, rel}`
         (o `openCourseNote` do open-external-host fiel), não uma URL. */
      if (alvo?.kind === 'course-note') {
        const rel = typeof alvo.rel === 'string' ? alvo.rel : '';
        if (!rel) throw new Error(`course-note: recebido ${String(JSON.stringify(alvo)).slice(0, 80)}; esperado {kind, courseId, rel: string}`);
        deps.registrarReal('openExternal', `course-note ${rel}`);
        if (!deps.abrirNotaCurso) throw new Error('note.error.badPath');
        await deps.abrirNotaCurso(alvo);
        return;
      }
      const url = typeof alvo === 'string' ? alvo : String(alvo?.url || '');
      deps.registrarReal('openExternal', url);
      if (!url.startsWith('https://')) {
        throw new Error('URL inválida. Use https.');
      }
      const label = alvo?.kind === 'external-link' && typeof alvo.label === 'string' ? alvo.label : undefined;
      await deps.invoke('casca_abrir_externo', {url, label});
    },
    // Notificação real do SO (B.9): o Rust valida o corpo e entrega pelo
    // UNUserNotificationCenter só com a janela fora de foco (a regra fiel).
    notify: async (/** @type {any} */ payload) => {
      const corpo = typeof payload === 'string' ? payload : String(payload?.body ?? '');
      deps.registrarReal('notify', corpo.slice(0, 80));
      const titulo = typeof payload?.title === 'string' ? payload.title : null;
      const destino = payload?.destination && typeof payload.destination === 'object' ? payload.destination : null;
      const mostrou = await deps.invoke('casca_notificar', {body: corpo, titulo, destino});
      return mostrou === true;
    },
    // Barra própria (B.11, B9#3): o Rust confere cor/altura (os erros
    // fiéis) e guarda o overlay; o shim pinta os próprios botões com
    // ele. Com a barra do sistema o Rust devolve {ok:false}.
    titleBarOverlay: async (/** @type {any} */ overlay) => {
      const {color, symbolColor, height, top = 0} = overlay || {};
      deps.registrarReal('titleBarOverlay', `${color}/${symbolColor}/${height}`);
      const resultado = await deps.invoke('casca_barra_overlay', {color, symbolColor, height});
      if (resultado?.ok === true && typeof deps.aplicarOverlayBarra === 'function') {
        deps.aplicarOverlayBarra({color, symbolColor, height, top});
      }
      return resultado;
    },
    // O ≡ da faixa própria (B.11, B9#3): o menu do app abre na posição.
    titleBarMenu: async (/** @type {any} */ posicao) => {
      if (menuBarraEmVoo) return {ok: false};
      menuBarraEmVoo = true;
      try {
        const x = Number(posicao?.x);
        const y = Number(posicao?.y);
        deps.registrarReal('titleBarMenu', `${x},${y}`);
        return await deps.invoke('casca_barra_menu', {
          x: Number.isFinite(x) ? x : 0,
          y: Number.isFinite(y) ? y : 0,
        });
      } finally {
        menuBarraEmVoo = false;
      }
    },
    // "Ver o log" real (B.9): o Rust escreve a versão legível do desk.log e
    // abre no editor padrão, como o open-log fiel.
    openLog: async () => {
      const resultado = await deps.invoke('casca_abrir_log', {});
      deps.registrarReal('openLog', String(resultado?.caminho || ''));
      return resultado;
    },
  };

  /* A guardada sync (null antes da carga ou no legado): o espelho do
     `live.config` fiel que o menu nativo lê (`desk-menu.cjs:78`). */
  const configGuardadaAtual = () => configGuardada;
  /* Adoção pós-promoção Livre (`free-promotion-host.cjs:160-161`):
     `live.config = normalize(...); live.courses = mergeCourses(live.config)`
     — sem `appendLog`, como a fiel. */
  const adotarConfigPromovida = async (/** @type {any} */ config) => {
    configGuardada = normalizarConfig(config, {});
    await atualizarVaultExiste();
    atualizarCursosVivos(configGuardada, plataformaConfig(), () => {});
  };
  /* `main.cjs:281`: id repetido no `live.courses` é recusado com
     `err.course.importExists` antes de qualquer leitura/escrita da adoção;
     `adotarCursoImportado` repete a verificação por último, na gravação. */
  const verificarCursoImportado = async (/** @type {any} */ curso) => {
    if (!configGuardada) await carregarConfig();
    if (!configGuardada || modo !== 'config') return;
    if (curso?.id && cursosVivos.some((/** @type {any} */ item) => item?.id === curso.id)) {
      const idioma = deps.idiomaAtual() === 'en' ? 'en' : 'pt-BR';
      throw new Error(mensagemBackup(idioma, 'err.course.importExists'));
    }
  };
  /* Adoção de pacote importado (`main.cjs:280-284`): id repetido sobe
     `err.course.importExists` antes de qualquer gravação; depois de gravar com
     sucesso, entra no config e `cursos = mergeCourses(config, appendLog)`.
     Falha ao gravar sobe e não troca `configGuardada` nem `cursosVivos`. */
  const adotarCursoImportado = (/** @type {any} */ curso) => naVezDaLoja('config.json', async () => {
    await verificarCursoImportado(curso);
    if (!configGuardada || modo !== 'config') return null;
    const base = configGuardada;
    const next = normalizarConfig({...base, courses: [...(Array.isArray(base.courses) ? base.courses : []), curso]}, {guardada: base});
    const gravada = await deps.invoke('casca_config_gravar', {configJson: JSON.stringify(next)});
    const efetiva = configGravadaEfetiva(gravada, next);
    configGuardada = efetiva;
    await atualizarVaultExiste();
    atualizarCursosVivos(efetiva, plataformaConfig());
    return efetiva;
  });
  const idsCursosConhecidos = async () => {
    await carregarConfig();
    if (modo === 'legado') {
      const base = await deps.dadosLegados(deps.lerEstado()).catch(() => null);
      return (base?.courses || []).map((/** @type {any} */ c) => c?.id).filter(Boolean);
    }
    return cursosVivos.map((/** @type {any} */ c) => c?.id).filter(Boolean);
  };
  return {
    metodos, construirDadosIniciais, idsCursosConhecidos, carregarConfig, configGuardadaAtual, configSemMaterias,
    cursoAtivoConfig, cursosAtuais, bibliotecaCursoConfig, pastaMateriaAtiva,
    adotarConfigPromovida, adotarCursoImportado, verificarCursoImportado,
    /** A vez do `config.json`, para a promoção, que o grava e só depois o adota. @param {() => Promise<any>} acao */
    naVezDaConfig: (acao) => naVezDaLoja('config.json', acao),
  };
}
