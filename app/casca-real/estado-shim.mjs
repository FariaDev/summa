// @ts-check
/* Normalização do estado persistido do porte: o layout (`saveState`/
   `deskLayout` de `desk/state-adapter.cjs` sobre o núcleo `core/state.bend`)
   e os demais campos do `save-state` fiel (`desk/desk-state-host.cjs:33-52`),
   usando os saneadores fiéis de `casca-real/src` quando existem. O restante
   do estado do porte (snapshot inteiro, desenho B.1) persiste cru. */
import {normalizeRecents, normalizeFavorites} from './src/model-picker.mjs';
import {normalizeMaterialFolders} from './src/material-picker.mjs';
import {normalizeModelDefault} from './src/model-default.mjs';
import {loadedComposerPins, savedComposerPins} from './src/composer/composer-pins.mjs';
import {normalizeAccessibility} from './src/settings/accessibility-preferences.mjs';
import {normalizeDisplayChoices} from './src/settings/display-preferences.mjs';
import {normalizeAccent} from './src/accent-state.mjs';
import {MAX_PDF_TABS, sanitizePdfPapers, sanitizeTabs} from './src/tabs-model.mjs';
import {sanitizeStudyPlan} from './src/study/study-plan.mjs';
import {sanitizeMemory} from './src/materials/model.mjs';
import {sanitizeQuadro} from './src/study/quadro/quadro-state.mjs';
import {cleanDismissals} from './src/passivity-calibration.mjs';
import {normalizarEscolhaConferir} from './conferir-shim.mjs';
import {idiomaSalvoNormalizado, normalizarIdiomaTutor, sanitizarLojaPresetsConfig} from './config-shim.mjs';
import {normalizarRascunhoPdfLivre} from './livre-shim.mjs';

/** @typedef {{draft: string, theme: string, referenceVisible: boolean, chatWidth: number, calcHeight: number, pdfSplit: number}} LayoutNormalizadoEstado */

const TEMAS_DE_LAYOUT = ['auto', 'light', 'dark'];
const TETO_RASCUNHO_ESTADO = 100000;
const NAT_MAX_ESTADO = 2 ** 48 - 1;
const MAX_MINIMIZED_VIEW = 2;

/** @param {number} valor @param {number} minimo @param {number} maximo @returns {number} */
function limitarFaixaLayout(valor, minimo, maximo) {
  return Math.max(minimo, Math.min(maximo, valor));
}

/* Os literais F32 do núcleo (.2/.8) voltam ao decimal canônico, como o
   `splitValue` fiel; valor legítimo dentro da faixa passa intacto. */
/** @param {number} valor @returns {number} */
function splitCanonico(valor) {
  if (valor === Math.fround(.2)) return .2;
  if (valor === Math.fround(.8)) return .8;
  return valor;
}

/** @param {unknown} bruto @returns {Record<string, unknown>} */
function registroDeEstado(bruto) {
  return bruto && typeof bruto === 'object' ? /** @type {Record<string, unknown>} */ (bruto) : {};
}

/**
 * Os rascunhos de PDF das matérias (`pdfDrafts`, chave `[courseId, session]`):
 * o equivalente do `pdf-drafts.json` fiel (`src/study-data/course-materials.cjs`)
 * no estado isolado do porte; entrada inválida some como no `read`/`getDraft`.
 * @param {unknown} valor @returns {Record<string, Record<string, any>>}
 */
function sanitizarRascunhosPdf(valor) {
  /** @type {Record<string, Record<string, any>>} */
  const saida = {};
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return saida;
  for (const [chave, bruto] of Object.entries(valor)) {
    if (!chave || chave === '__proto__' || chave.length > 400) continue;
    const draft = normalizarRascunhoPdfLivre(bruto);
    if (draft) saida[chave] = draft;
  }
  return saida;
}

/**
 * O layout ao carregar (o `deskLayout` fiel): defaults do núcleo para
 * ausente/tipo errado, refs default true, números coagidos e encostados
 * nas faixas — inclusive o `chatWidth` a 1000 ou o rascunho acima do
 * teto de um arquivo editado à mão (bloco CANONICAL do oráculo).
 * @param {unknown} salvoBruto o estado vindo do disco
 * @returns {LayoutNormalizadoEstado}
 */
export function normalizarLayoutCarregado(salvoBruto) {
  const salvo = registroDeEstado(salvoBruto);
  return {
    draft: typeof salvo.draft === 'string' ? salvo.draft.slice(0, TETO_RASCUNHO_ESTADO) : '',
    theme: TEMAS_DE_LAYOUT.includes(/** @type {string} */ (salvo.theme)) ? /** @type {string} */ (salvo.theme) : 'auto',
    referenceVisible: typeof salvo.referenceVisible === 'boolean' ? salvo.referenceVisible : true,
    chatWidth: limitarFaixaLayout(Number(salvo.chatWidth) || 390, 300, 700),
    calcHeight: limitarFaixaLayout(Number(salvo.calcHeight) || 220, 72, 900),
    pdfSplit: splitCanonico(limitarFaixaLayout(Number(salvo.pdfSplit) || .5, .2, .8)),
  };
}

/**
 * O layout ao gravar (`saveState` fiel de `desk/state-adapter.cjs:101-112`,
 * fallbacks do JS antigo por campo): draft fora de string (inclusive ausente)
 * cai em '', tema fora da whitelist cai no corrente, refs sempre coagidas com
 * `!!` (ausente é false), chatWidth ausente em 390 e calcHeight/pdfSplit
 * ausentes no corrente (já normalizado).
 * @param {unknown} atualBruto o estado em memória antes do save
 * @param {unknown} recebidoBruto o snapshot recebido no save
 * @returns {LayoutNormalizadoEstado}
 */
export function normalizarLayoutAoGravar(atualBruto, recebidoBruto) {
  const atual = normalizarLayoutCarregado(atualBruto);
  const recebido = registroDeEstado(recebidoBruto);
  const rascunho = recebido.draft;
  const tema = recebido.theme;
  return {
    draft: typeof rascunho === 'string' ? rascunho.slice(0, TETO_RASCUNHO_ESTADO) : '',
    theme: TEMAS_DE_LAYOUT.includes(/** @type {string} */ (tema)) ? /** @type {string} */ (tema) : atual.theme,
    referenceVisible: !!recebido.referenceVisible,
    chatWidth: limitarFaixaLayout(Number(recebido.chatWidth) || 390, 300, 700),
    calcHeight: limitarFaixaLayout(Number(recebido.calcHeight) || atual.calcHeight || 220, 72, 900),
    pdfSplit: splitCanonico(limitarFaixaLayout(Number(recebido.pdfSplit) || atual.pdfSplit || .5, .2, .8)),
  };
}

/** Giro do leitor: só o que `rotationNormalize` do núcleo aceita (0/90/180/270). @param {unknown} valor @returns {number} */
export function sanitizarRotacaoLeitor(valor) {
  if (typeof valor !== 'number' || !Number.isInteger(valor) || valor < 0 || valor > 270) return 0;
  return [0, 90, 180, 270].includes(valor) ? valor : 0;
}

/** Mapa por caminho do `sanitizePdfRotations` fiel. @param {unknown} valor @returns {Record<string, number>} */
export function sanitizarRotacoesPdf(valor) {
  /** @type {Record<string, number>} */
  const saidas = {};
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return saidas;
  for (const [chave, rotacao] of Object.entries(valor)) {
    if (!chave || chave === '__proto__') continue;
    const giro = sanitizarRotacaoLeitor(rotacao);
    if (giro) saidas[chave] = giro;
  }
  return saidas;
}

/** @param {unknown} valor @returns {number} */
function arredondarNatEstado(valor) {
  const inteiro = Math.trunc(Math.round(Number(valor)));
  if (!Number.isFinite(inteiro)) return 0;
  return Math.min(NAT_MAX_ESTADO, Math.max(0, inteiro));
}

/** @param {unknown} valor @returns {number | null} */
function numeroOuNulo(valor) {
  if (typeof valor !== 'number' && (typeof valor !== 'string' || !valor.trim())) return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

/** @param {number} valor @returns {number} */
function splitNatEstado(valor) {
  const limitado = Math.max(200 / 1000, Math.min(800 / 1000, valor));
  return arredondarNatEstado(limitado * 1000);
}

/**
 * O `layoutPolicy.normalizeViewLayout` fiel (`desk/layout-presets.cjs:165-181`):
 * parcial, apara as faixas do núcleo e devolve null quando não sobra campo.
 * @param {unknown} bruto
 * @returns {Record<string, unknown> | null}
 */
export function normalizarViewLayout(bruto) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const brutoRegistro = /** @type {Record<string, unknown>} */ (bruto);
  /** @type {Record<string, unknown>} */
  const saida = {};
  const chatWidth = numeroOuNulo(brutoRegistro.chatWidth);
  if (chatWidth !== null) saida.chatWidth = limitarFaixaLayout(arredondarNatEstado(chatWidth), 300, 700);
  const calcHeight = numeroOuNulo(brutoRegistro.calcHeight);
  if (calcHeight !== null) saida.calcHeight = limitarFaixaLayout(arredondarNatEstado(calcHeight), 72, 900);
  const pdfSplit = numeroOuNulo(brutoRegistro.pdfSplit);
  if (pdfSplit !== null) saida.pdfSplit = limitarFaixaLayout(splitNatEstado(pdfSplit), 200, 800) / 1000;
  for (const chave of ['chatCollapsed', 'calculatorCollapsed', 'referenceVisible']) {
    if (typeof brutoRegistro[chave] === 'boolean') saida[chave] = brutoRegistro[chave];
  }
  const minimizado = brutoRegistro.minimized;
  if (Array.isArray(minimizado) && minimizado.length <= MAX_MINIMIZED_VIEW && minimizado.every((flag) => typeof flag === 'boolean')) {
    saida.minimized = minimizado.slice();
  }
  return Object.keys(saida).length ? saida : null;
}

/** O `asComposerHeight` fiel (`desk/desk-state-sanitize.cjs:31-34`). @param {unknown} valor @returns {number | undefined} */
function comoAlturaComposer(valor) {
  const numero = Number(valor);
  return Number.isFinite(numero) && numero > 0 ? Math.round(numero) : undefined;
}

/** @param {unknown} valor @returns {boolean} o `isPlainObject` fiel */
function objetoSimples(valor) {
  return !!valor && typeof valor === 'object' && !Array.isArray(valor);
}

/** @param {unknown} valor @returns {Record<string, any>} */
function registroOuVazio(valor) {
  return objetoSimples(valor) ? /** @type {Record<string, any>} */ (valor) : {};
}

/** @param {unknown} valor @returns {string} */
function textoOuVazio(valor) {
  return typeof valor === 'string' ? valor : '';
}

/** @param {unknown} valor @returns {unknown[]} */
function listaOuVazia(valor) {
  return Array.isArray(valor) ? valor : [];
}

/** O `asBounds` fiel (`desk/desk-state-sanitize.cjs:35-41`). @param {unknown} valor @returns {{x: number, y: number, width: number, height: number} | undefined} */
function comoBounds(valor) {
  if (!objetoSimples(valor)) return undefined;
  const registro = /** @type {Record<string, unknown>} */ (valor);
  const finito = (/** @type {unknown} */ numero) => typeof numero === 'number' && Number.isFinite(numero);
  const {x, y, width, height} = registro;
  if (!finito(x) || !finito(y) || !finito(width) || !finito(height) || /** @type {number} */ (width) <= 0 || /** @type {number} */ (height) <= 0) return undefined;
  return {x: /** @type {number} */ (x), y: /** @type {number} */ (y), width: /** @type {number} */ (width), height: /** @type {number} */ (height)};
}

/** O `sanitizeCourseState` fiel (`desk/desk-state-sanitize.cjs:76-89`). @param {unknown} valor @returns {Record<string, any>} */
export function sanitizarEstadoCurso(valor) {
  const fonte = registroOuVazio(valor);
  return {
    ...fonte,
    pdfs: listaOuVazia(fonte.pdfs),
    tabs: sanitizeTabs(fonte.tabs),
    sessions: listaOuVazia(fonte.sessions).filter((entrada) =>
      objetoSimples(entrada) && typeof /** @type {any} */ (entrada).path === 'string' && /** @type {any} */ (entrada).path),
    session: textoOuVazio(fonte.session),
    sessionStudies: objetoSimples(fonte.sessionStudies) ? fonte.sessionStudies : {},
    study: objetoSimples(fonte.study) ? fonte.study : {},
    pdfRotations: sanitizarRotacoesPdf(fonte.pdfRotations),
    pdfPapers: sanitizePdfPapers(fonte.pdfPapers),
    materialFolders: normalizeMaterialFolders(fonte.materialFolders),
    studyPlan: sanitizeStudyPlan(fonte.studyPlan),
    passivityDismissals: cleanDismissals(fonte.passivityDismissals),
    ggbBase64: textoOuVazio(fonte.ggbBase64),
  };
}

/** @param {unknown} valor @returns {Record<string, Record<string, any>>} */
function sanitizarSessoesLivres(valor) {
  /** @type {Record<string, Record<string, any>>} */
  const saida = {};
  if (!objetoSimples(valor)) return saida;
  for (const [id, entrada] of Object.entries(/** @type {Record<string, unknown>} */ (valor))) {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(id)) continue;
    if (!objetoSimples(entrada)) continue;
    saida[id] = sanitizarEstadoCurso(entrada);
  }
  return saida;
}

/** O `sanitizeFreeState` fiel (`desk/desk-state-sanitize.cjs:70-75`), com os `workspaces` do porte (B.11). @param {unknown} valor @returns {Record<string, any>} */
function sanitizarEstadoLivre(valor) {
  const fonte = registroOuVazio(valor);
  const sessions = sanitizarSessoesLivres(fonte.sessions);
  const activeId = typeof fonte.activeId === 'string' && sessions[fonte.activeId]
    ? fonte.activeId : (Object.keys(sessions)[0] || '');
  /** @type {Record<string, any>} */
  const saida = {activeId, sessions};
  if (objetoSimples(fonte.workspaces)) saida.workspaces = fonte.workspaces;
  return saida;
}

/** O `path.isAbsolute` do Node para a plataforma corrente. @param {string} arquivo @param {string} plataforma @returns {boolean} */
function caminhoAbsoluto(arquivo, plataforma) {
  if (plataforma === 'win32') return arquivo.startsWith('/') || arquivo.startsWith('\\') || /^[A-Za-z]:[\\/]/.test(arquivo);
  return arquivo.startsWith('/');
}

/** O `sanitizePdfPageOffsets` fiel (`desk/desk-state-sanitize.cjs:155-161`). @param {unknown} valor @param {string} [plataforma] @returns {Record<string, number>} */
export function sanitizarDeslocamentosPaginaPdf(valor, plataforma = '') {
  /** @type {Record<string, number>} */
  const saida = {};
  if (!objetoSimples(valor)) return saida;
  for (const [arquivo, deslocamento] of Object.entries(/** @type {Record<string, unknown>} */ (valor)).slice(0, 2000)) {
    if (caminhoAbsoluto(arquivo, plataforma) && arquivo.length <= 4096
      && Number.isInteger(deslocamento) && Math.abs(/** @type {number} */ (deslocamento)) <= 1000000) {
      saida[arquivo] = /** @type {number} */ (deslocamento);
    }
  }
  return saida;
}

/**
 * O espelho do `sanitizeState` fiel (`desk/desk-state-sanitize.cjs:90-152`):
 * saneia só os campos que a fiel saneia ali e preserva o resto do `...source`
 * (layout, `pdfPageOffsets`, `accent`, preferências de leitura, `mascot`,
 * `appIcon` seguem crus, como no restauro de backup da fiel, `main.cjs:274`).
 * Extensões do porte: `studyPlan` do topo e `free.workspaces`; o nome antigo
 * `sidechatDetachedBounds` é lido uma vez como `sidechatBounds` (se ambos
 * existirem, vale `sidechatBounds`) e some do estado saneado.
 * @param {unknown} salvoBruto
 * @returns {Record<string, any>}
 */
export function sanitizarEstadoFiel(salvoBruto) {
  const fonte = registroOuVazio(salvoBruto);
  /** @type {Record<string, any>} */
  const saida = {
    ...fonte,
    pdfs: listaOuVazia(fonte.pdfs),
    tabs: sanitizeTabs(fonte.tabs),
    session: textoOuVazio(fonte.session),
    study: objetoSimples(fonte.study) ? fonte.study : {},
    pdfRotations: sanitizarRotacoesPdf(fonte.pdfRotations),
    pdfPapers: sanitizePdfPapers(fonte.pdfPapers),
    materialFolders: normalizeMaterialFolders(fonte.materialFolders),
    ggbBase64: textoOuVazio(fonte.ggbBase64),
    viewLayout: normalizarViewLayout(fonte.viewLayout),
    layoutPresets: sanitizarLojaPresetsConfig(fonte.layoutPresets),
    free: sanitizarEstadoLivre(fonte.free),
    conferirApp: normalizarEscolhaConferir(fonte.conferirApp),
    conferirGlobal: fonte.conferirGlobal === true,
    uiLanguage: idiomaSalvoNormalizado(fonte.uiLanguage),
    tutorLanguage: normalizarIdiomaTutor(fonte.tutorLanguage),
    opencodeModel: textoOuVazio(fonte.opencodeModel).slice(0, 120),
    opencodePaidOk: fonte.opencodePaidOk === true,
    pdfModels: sanitizeMemory(fonte.pdfModels),
    quadro: sanitizeQuadro(fonte.quadro),
    modelRecents: normalizeRecents(fonte.modelRecents),
    modelFavorites: normalizeFavorites(fonte.modelFavorites),
    modelDefault: normalizeModelDefault(fonte.modelDefault),
    modelLast: normalizeModelDefault(fonte.modelLast),
    sidechatDetached: fonte.sidechatDetached === true,
    sidechatAlwaysOnTop: fonte.sidechatAlwaysOnTop === true,
    miniAlwaysOnTop: fonte.miniAlwaysOnTop !== false,
    inkReading: fonte.inkReading === true,
    passivityNotice: fonte.passivityNotice !== false,
    webSearch: fonte.webSearch === true,
    composerPins: loadedComposerPins(fonte.composerPins),
    a11y: normalizeAccessibility(fonte.a11y),
    composerAlong: fonte.composerAlong !== false,
    offlineNotice: fonte.offlineNotice !== false,
    releaseNotesSeen: textoOuVazio(fonte.releaseNotesSeen).slice(0, 24),
    courseStates: {},
    studyPlan: sanitizeStudyPlan(fonte.studyPlan),
  };
  const estados = objetoSimples(fonte.courseStates) ? fonte.courseStates : {};
  for (const [id, entrada] of Object.entries(/** @type {Record<string, unknown>} */ (estados))) {
    if (id === '__proto__') continue;
    saida.courseStates[id] = sanitizarEstadoCurso(entrada);
  }
  /* Rascunhos de PDF das matérias (reabertura 20/12, fix 473): só existem
     quando gravados; entrada inválida some como no `getDraft` fiel. */
  if (Object.prototype.hasOwnProperty.call(fonte, 'pdfDrafts')) {
    saida.pdfDrafts = sanitizarRascunhosPdf(fonte.pdfDrafts);
  }
  const alturaComposer = comoAlturaComposer(fonte.composerHeight);
  if (alturaComposer) saida.composerHeight = alturaComposer; else delete saida.composerHeight;
  for (const campo of ['bounds', 'miniBounds']) {
    const limites = comoBounds(fonte[campo]);
    if (limites) saida[campo] = limites; else delete saida[campo];
  }
  /* Fiel: `sidechatBounds` (`desk-state-sanitize.cjs:147-148`). Legado do
     porte (`sidechatDetachedBounds`): lido uma vez como `sidechatBounds` só
     quando é o único presente; com ambos vale `sidechatBounds`; o nome
     antigo sai do estado saneado e não é regravado no próximo save. */
  const fonteLimites = Object.hasOwn(fonte, 'sidechatBounds')
    ? fonte.sidechatBounds
    : (Object.hasOwn(fonte, 'sidechatDetachedBounds') ? fonte.sidechatDetachedBounds : undefined);
  const limitesLateral = comoBounds(fonteLimites);
  if (limitesLateral) saida.sidechatBounds = limitesLateral; else delete saida.sidechatBounds;
  delete saida.sidechatDetachedBounds;
  return saida;
}

/**
 * A carga do estado da fiel (`desk/desk-state-sanitize.cjs:90-151` +
 * `src/boot-host.mts:113-120`): o espelho `sanitizeState` +
 * `sanitizePdfPageOffsets`, `deskLayout` (layout, acento, preferências de
 * leitura) e `mascot`/`appIcon` fora. O restauro de backup da fiel roda só
 * `sanitizeState` (`main.cjs:274`), então usa `sanitizarEstadoFiel` direto.
 * @param {unknown} salvoBruto
 * @param {{plataforma?: string}} [opcoes]
 * @returns {Record<string, any>}
 */
export function normalizarEstadoCarregado(salvoBruto, {plataforma = ''} = {}) {
  const fonte = registroOuVazio(salvoBruto);
  const saida = sanitizarEstadoFiel(fonte);
  saida.pdfPageOffsets = sanitizarDeslocamentosPaginaPdf(fonte.pdfPageOffsets, plataforma);
  Object.assign(saida, normalizarLayoutCarregado(fonte));
  saida.accent = normalizeAccent(fonte.accent);
  Object.assign(saida, normalizeDisplayChoices(fonte, fonte));
  delete saida.mascot;
  delete saida.appIcon;
  return saida;
}

/**
 * O ramo de matéria do `applyCourse(id)` fiel
 * (`desk/course-state-host.cjs:148-163`) no restauro: `saved =
 * sanitizeCourseState(courseStates[id])` (`:153`); `session` é o retorno do
 * equivalente fiel de `resumeSession` (`:157`, `sessaoResolvida`) e o estudo
 * restaurado usa essa sessão (`saved.sessionStudies[session] || saved.study`,
 * `:158`); `ggbBase64` (`:159`, `ggbCache.read(id) || saved.ggbBase64 || ''`
 * com o cache lido da matéria em `ggbDoCache`); o layout de
 * `deskLayout({...saved, theme: estado.theme})` (`:161`); e os campos de
 * `live.state` (`:162`). `accent` e leitura ficam os do topo cru do
 * `sanitizeState` (`main.cjs:274`).
 * @param {unknown} estadoBruto estado já passado pelo `sanitizarEstadoFiel`
 * @param {string} idAlvo matéria resolvida
 * @param {string} [sessaoResolvida] resultado de `resumeSession(saved.session, id)`
 * @param {string} [ggbDoCache] valor de `ggbCache.read(idAlvo)`
 * @returns {Record<string, any>}
 */
export function aplicarCursoDoRestauroFiel(estadoBruto, idAlvo, sessaoResolvida, ggbDoCache = '') {
  const estado = registroDeEstado(estadoBruto);
  const salvo = sanitizarEstadoCurso(registroOuVazio(estado.courseStates)[idAlvo]);
  const layout = normalizarLayoutCarregado({...salvo, theme: estado.theme});
  const sessao = typeof sessaoResolvida === 'string' ? sessaoResolvida : salvo.session;
  const estudoDaSessao = sessao ? salvo.sessionStudies?.[sessao] : undefined;
  const estudo = estudoDaSessao || salvo.study || {};
  return {
    ...estado,
    pdfs: salvo.pdfs || [],
    tabs: salvo.tabs || null,
    materialFolders: salvo.materialFolders || {},
    pdfRotations: salvo.pdfRotations || {},
    pdfPapers: salvo.pdfPapers || null,
    referenceVisible: layout.referenceVisible,
    chatWidth: layout.chatWidth,
    calcHeight: layout.calcHeight,
    pdfSplit: layout.pdfSplit,
    draft: layout.draft,
    theme: layout.theme,
    ggbBase64: (typeof ggbDoCache === 'string' ? ggbDoCache : '') || salvo.ggbBase64 || '',
    study: estudo,
    studyPlan: salvo.studyPlan,
    session: sessao,
  };
}

/** @param {unknown} pdfs @param {Set<string>} permitidos @returns {Record<string, unknown>[]} */
function normalizarPdfsAoGravar(pdfs, permitidos) {
  return (/** @type {any[]} */ (pdfs) || [])
    .filter((p, i) => (p?.path ? permitidos.has(p.path) : i < 2))
    .slice(0, MAX_PDF_TABS)
    .map((p) => ({
      path: p.path, page: p.page, zoom: p.zoom, rotation: sanitizarRotacaoLeitor(p.rotation),
      scrollX: Number(p.scrollX) || 0, scrollY: Number(p.scrollY) || 0,
      invert: !!p.invert, minimized: !!p.minimized,
    }));
}

/**
 * Os campos do `save-state` fiel (`desk/desk-state-host.cjs:34-42`): o estado
 * antigo é a base dos campos ausentes/inválidos; o recebido é o snapshot do
 * renderer; `allowed` é o conjunto exato do leitor (pdfGrants + estado).
 * @param {unknown} atualBruto
 * @param {unknown} recebidoBruto
 * @param {{allowed?: Set<string>}} [opcoes]
 * @returns {Record<string, unknown>}
 */
export function normalizarEstadoAoGravar(atualBruto, recebidoBruto, {allowed} = {}) {
  const atual = registroDeEstado(atualBruto);
  const recebido = registroDeEstado(recebidoBruto);
  const permitidos = allowed instanceof Set ? allowed : new Set();
  const accent = normalizeAccent(recebido.accent, normalizeAccent(atual.accent));
  return {
    ...normalizarLayoutAoGravar(atualBruto, recebidoBruto),
    accent,
    ...normalizeDisplayChoices(recebido, atual),
    pdfs: normalizarPdfsAoGravar(recebido.pdfs, permitidos),
    tabs: sanitizeTabs(recebido.tabs),
    pdfRotations: sanitizarRotacoesPdf(recebido.pdfRotations),
    pdfPapers: sanitizePdfPapers(recebido.pdfPapers),
    viewLayout: normalizarViewLayout(recebido.viewLayout) ?? atual.viewLayout ?? null,
    composerHeight: recebido.composerHeight === null ? undefined : comoAlturaComposer(recebido.composerHeight) ?? atual.composerHeight,
    modelRecents: recebido.modelRecents === undefined ? atual.modelRecents : normalizeRecents(recebido.modelRecents),
    modelFavorites: recebido.modelFavorites === undefined ? atual.modelFavorites : normalizeFavorites(recebido.modelFavorites),
    modelDefault: recebido.modelDefault === undefined ? atual.modelDefault : normalizeModelDefault(recebido.modelDefault),
    modelLast: recebido.modelLast === undefined ? atual.modelLast : normalizeModelDefault(recebido.modelLast),
    composerPins: savedComposerPins(atual.composerPins, recebido.composerPins),
    composerAlong: typeof recebido.composerAlong === 'boolean' ? recebido.composerAlong : atual.composerAlong !== false,
    offlineNotice: typeof recebido.offlineNotice === 'boolean' ? recebido.offlineNotice : atual.offlineNotice !== false,
    a11y: recebido.a11y === undefined ? atual.a11y : normalizeAccessibility(recebido.a11y, atual.a11y),
    studyPlan: recebido.studyPlan === undefined ? atual.studyPlan : sanitizeStudyPlan(recebido.studyPlan, {allowed: permitidos}),
    materialFolders: recebido.materialFolders === undefined ? atual.materialFolders : normalizeMaterialFolders(recebido.materialFolders),
    releaseNotesSeen: typeof recebido.releaseNotesSeen === 'string' ? recebido.releaseNotesSeen.slice(0, 24) : atual.releaseNotesSeen,
  };
}
