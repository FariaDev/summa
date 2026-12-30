// @ts-check
/* Configurações, idioma, matéria e primeira abertura (B.6): o lugar dos
   hosts fiéis `desk/config.cjs` (get/save config), `desk/language-host.cjs`
   (idiomas), `desk/desk-state-host.cjs` (preferências finas),
   `desk/layout-presets.cjs` (presets pessoais), `desk/bookmarks.cjs`
   (favoritos), `desk/first-run.cjs` (primeira abertura) e
   `desk/executable-host.cjs` (escolher executável) na casca Tauri. O disco
   é o Rust isolado (`config.rs`/`janela.rs`): `config.json`,
   `bookmarks.json` e o `estado.json` da pasta `SUMMA_NATIVO_CASCA_DIR` —
   a config real do usuário nunca é tocada. Sem config gravada e sem a
   costura virgem, o comportamento das provas B.1–B.5 (curso sintético)
   segue intacto pelo caminho legado injetado. */
/* Núcleos gerados da cópia fiel (`casca-real/src/generated`, intocáveis):
   `normalizeHidden` (`desk/config.cjs:192-214` → `core/config.bend`) e
   `hiddenAfterSave`/`mergeCourses` (`desk/courses.cjs:147-173,185-190` →
   `core/courses.bend`) usam o MESMO artefato da 1.5.3, sem regra à mão. */
import configCore from './src/generated/config.core.js';
import coursesCore from './src/generated/courses.core.js';

/** Rótulos padrão das matérias descobertas no cofre (`desk/courses.cjs:5`,
 *  cópia exata; nomes da config vencem por id em `descobrirCursosConfig`). */
export const DEFAULT_LABELS = Object.freeze({
  'Calculus I': 'Cálculo I',
  'Discrete Math': 'Matemática Discreta',
  'Physics I': 'Física I',
  'Algorithms II': 'Algoritmos II',
});

/**
 * @typedef {{
 *   invoke: (comando: string, args?: Record<string, unknown>) => Promise<unknown>,
 *   registrarReal: (metodo: string, detalhe?: unknown) => void,
 *   registrarChamada: (metodo: string, detalhe?: unknown) => void,
 *   lerConfigCasca: () => Promise<any>,
 *   lerEstado: () => Record<string, any>,
 *   aplicarEstado: (patch: Record<string, unknown>) => Promise<Record<string, any>>,
 *   idiomaAtual: () => string,
 *   definirIdioma: (novo: string) => void,
 *   idiomaSistema?: () => string,
 *   aoTrocarIdioma?: (resolvido: {ui: string, tutor: string}) => void,
 *   aoSalvarConfig?: (config: any, mudouOpenCode: boolean) => void | Promise<void>,
 *   tutorLigado: () => boolean,
 *   relinkTutor: () => Promise<{relinked: boolean, busy?: boolean}>,
 *   dadosLegados: (estado: Record<string, any>) => Promise<any>,
 *   comMetaTutor: (dados: any) => Promise<any>,
 *   fatosTutor: () => {ligado: boolean, binario: string, versaoAntiga?: string},
 *   capturarAtiva: () => boolean,
 *   ambitusLigado?: () => boolean,
 *   plataforma?: () => string,
 *   dirCasca: () => string,
 *   restaurarEstudoXopp?: (estudo: any) => Promise<any>,
 *   aoEscolherXopp?: (caminho: string) => Promise<unknown>,
 *   lerResume?: (dados: any) => Promise<any>,
 * }} DepsConfig
 */

/* R5 (menu i18n + idioma virgem): espelho puro do núcleo fiel
   `core/language.bend` (desk/src/generated/language.core.js): o salvo só
   vale como "pt-BR"/"en" exatos; sem salvo, o locale do sistema decide —
   português (pt/PT/Pt/pT) vira pt-BR, qualquer outro locale (inclusive o
   vazio) vira en. A ordem é salvo > sistema, como no `resolveUi` fiel. */

/**
 * Resolve a plataforma no formato `process.platform` do Electron/Node
 * (`darwin`, `win32`, `linux`), priorizando `casca_config().platform` do Rust
 * com fallback para `navigator.platform` quando ausente.
 * @param {unknown} doRust
 * @param {unknown} [doNavigator]
 * @returns {string}
 */
export function resolverPlataforma(doRust, doNavigator = '') {
  const rust = typeof doRust === 'string' ? doRust.trim() : '';
  if (rust) {
    if (rust === 'macos') return 'darwin';
    if (rust === 'windows') return 'win32';
    return rust;
  }
  const nav = typeof doNavigator === 'string' ? doNavigator : '';
  if (/win/i.test(nav)) return 'win32';
  if (/linux/i.test(nav)) return 'linux';
  if (/mac/i.test(nav)) return 'darwin';
  return 'darwin';
}

/** @param {unknown} valor @returns {'' | 'pt-BR' | 'en'} o `storedUi` fiel */
export function idiomaSalvoNormalizado(valor) {
  return valor === 'pt-BR' ? 'pt-BR' : valor === 'en' ? 'en' : '';
}

/** @param {unknown} locale @returns {boolean} o `isPortugueseLocale` fiel */
export function localeEhPortugues(locale) {
  return typeof locale === 'string'
    && (locale.startsWith('pt') || locale.startsWith('PT') || locale.startsWith('Pt') || locale.startsWith('pT'));
}

/** @param {unknown} locale @returns {'pt-BR' | 'en'} o `fromSystem` fiel */
export function idiomaDoLocaleSistema(locale) {
  return localeEhPortugues(locale) ? 'pt-BR' : 'en';
}

/**
 * O `resolveUi` fiel: salvo normalizado manda; sem ele, o sistema decide.
 * @param {unknown} salvo @param {unknown} localeSistema @returns {'pt-BR' | 'en'}
 */
export function resolverIdiomaUi(salvo, localeSistema) {
  const normalizado = idiomaSalvoNormalizado(salvo);
  return normalizado || idiomaDoLocaleSistema(localeSistema);
}

/** @param {unknown} valor @returns {'follow' | 'pt-BR' | 'en'} o `tutor` fiel */
export function normalizarIdiomaTutor(valor) {
  return valor === 'pt-BR' ? 'pt-BR' : valor === 'en' ? 'en' : 'follow';
}

/** O `defaultDesk` do núcleo fiel (`config.cjs`), valor por valor. */
export const DESK_PADRAO_CONFIG = Object.freeze({
  title: 'Summa', calculator: true, xournal: true, conferir: true, refsToggle: true,
  endDay: true, studyContext: true, notebookTab: true, geogebraTab: true,
  booksTab: true, freeTab: true, planTab: true,
  panels: Object.freeze([
    Object.freeze({label: 'Enunciado', prefer: Object.freeze(['Limites']), toggle: ''}),
    Object.freeze({label: 'Formulário & apoio', prefer: Object.freeze(['Formul']), toggle: 'Formulário'}),
  ]),
});
const CAMPOS_EXECUTAVEIS_CONFIG = ['xournalPath', 'opencodePath', 'claudePath'];
const ID_LIVRE_CONFIG = 'mesa-free';
const MAX_PRESETS_CONFIG = 24;
const MAX_NOME_PRESET_CONFIG = 60;
const MAX_FAVORITOS_CONFIG = 200;
const TEXTOS_PRESET_CONFIG = {
  'pt-BR': {
    invalid: 'Layout inválido: confira o nome e os campos da view.',
    limit: 'Limite de {max} layouts pessoais atingido.',
    invalidPersonal: 'Layout pessoal inválido.',
    notFound: 'Layout não encontrado.',
    noName: 'Dê um nome ao layout.',
    badAction: 'Ação de layout desconhecida.',
  },
  en: {
    invalid: 'Invalid layout: check the name and the view fields.',
    limit: 'Limit of {max} personal layouts reached.',
    invalidPersonal: 'Invalid personal layout.',
    notFound: 'Layout not found.',
    noName: 'Give the layout a name.',
    badAction: 'Unknown layout action.',
  },
};

/**
 * Texto cortado (o `trimmed`/`slice` do host fiel).
 * @param {unknown} valor
 * @param {number} maximo
 * @returns {string}
 */
function cortarTextoConfig(valor, maximo) {
  return typeof valor === 'string' ? valor.trim().slice(0, maximo) : '';
}

/**
 * O miolo `desk` normalizado (espelho enxuto do `normalize` fiel): textos
 * cortados, interruptores booleanos e painéis com rótulo/preferência/toggle.
 * @param {unknown} bruto
 * @returns {Record<string, any>}
 */
export function normalizarDeskConfig(bruto) {
  const fonte = bruto && typeof bruto === 'object' ? /** @type {Record<string, unknown>} */ (bruto) : {};
  const padrao = DESK_PADRAO_CONFIG;
  const interruptor = (/** @type {string} */ campo, /** @type {boolean} */ padraoCampo) =>
    (typeof fonte[campo] === 'boolean' ? fonte[campo] : padraoCampo);
  const paineisBrutos = Array.isArray(fonte.panels) ? fonte.panels.slice(0, 2) : [];
  const paineis = [0, 1].map((indice) => {
    const padraoPainel = padrao.panels[indice];
    const brutoPainel = paineisBrutos[indice];
    const registro = brutoPainel && typeof brutoPainel === 'object' && !Array.isArray(brutoPainel)
      ? /** @type {Record<string, unknown>} */ (brutoPainel)
      : {};
    const preferBruta = Array.isArray(registro.prefer) ? registro.prefer : [];
    const prefer = preferBruta
      .map((token) => (typeof token === 'string' ? token.trim().slice(0, 80) : ''))
      .filter(Boolean)
      .slice(0, 4);
    return {
      label: cortarTextoConfig(registro.label, 40) || padraoPainel.label,
      prefer: prefer.length ? prefer : [...padraoPainel.prefer],
      toggle: typeof registro.toggle === 'string' ? registro.toggle.slice(0, 40) : padraoPainel.toggle,
    };
  });
  return {
    title: cortarTextoConfig(fonte.title, 60) || padrao.title,
    calculator: interruptor('calculator', padrao.calculator),
    xournal: interruptor('xournal', padrao.xournal),
    conferir: interruptor('conferir', padrao.conferir),
    refsToggle: interruptor('refsToggle', padrao.refsToggle),
    endDay: interruptor('endDay', padrao.endDay),
    studyContext: interruptor('studyContext', padrao.studyContext),
    notebookTab: interruptor('notebookTab', padrao.notebookTab),
    geogebraTab: interruptor('geogebraTab', padrao.geogebraTab),
    booksTab: interruptor('booksTab', padrao.booksTab),
    freeTab: interruptor('freeTab', padrao.freeTab),
    planTab: interruptor('planTab', padrao.planTab),
    panels: paineis,
  };
}

/**
 * Uma matéria normalizada (o núcleo fiel filtra id/caminho vazios).
 * @param {unknown} bruto
 * @returns {{id: string, name: string, path: string, color?: string, figure?: string} | null}
 */
export function normalizarMateriaConfig(bruto) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const registro = /** @type {Record<string, unknown>} */ (bruto);
  const path = typeof registro.path === 'string' ? registro.path.trim().slice(0, 4096) : '';
  if (!path) return null;
  const nome = typeof registro.name === 'string' && registro.name.trim() ? registro.name.trim().slice(0, 200) : '';
  const idInformado = typeof registro.id === 'string' ? registro.id.trim().slice(0, 200) : '';
  const baseDoCaminho = path.split(/[\\/]/).pop() || '';
  const slug = baseDoCaminho.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const id = idInformado || slug || 'curso';
  const cor = typeof registro.color === 'string' && registro.color.trim() ? registro.color.trim().slice(0, 40) : '';
  /* `figure` só se lê e se devolve: quem sugere a figura é `src/subject.mjs`. */
  const figura = typeof registro.figure === 'string' ? registro.figure.trim().slice(0, 40) : '';
  return {id, name: nome || id, path, ...(cor ? {color: cor} : {}), ...(figura ? {figure: figura} : {})};
}

/* ---------- ocultas (#516/#665-1/#706-2), espelho de desk/courses.cjs ---------- */

/** @param {unknown} valor @returns {string} plataforma do host, sem `process` no webview */
function plataformaPadraoConfig() {
  return typeof process !== 'undefined' && process && typeof process.platform === 'string' ? process.platform : 'darwin';
}

/** @param {string} plataforma @returns {boolean} darwin/win32 dobram; linux casa exato */
function dobraIdentidadeConfig(plataforma) {
  return plataforma === 'darwin' || plataforma === 'win32';
}

/** @param {string} texto @returns {string} `path.posix.normalize` puro (sem node:path na webview) */
function normalizarCaminhoPosixConfig(texto) {
  if (!texto) return '.';
  const absoluto = texto.startsWith('/');
  const saida = [];
  for (const parte of texto.split('/')) {
    if (!parte || parte === '.') continue;
    if (parte === '..') {
      if (saida.length && saida[saida.length - 1] !== '..') saida.pop();
      else if (!absoluto) saida.push('..');
    } else saida.push(parte);
  }
  const junto = saida.join('/');
  return absoluto ? `/${junto}` : (junto || '.');
}

/** @param {string} texto @returns {string} `path.win32.normalize` puro */
function normalizarCaminhoWin32Config(texto) {
  const entrada = texto.replace(/\//g, '\\');
  let prefixo = '';
  let resto = entrada;
  if (entrada.startsWith('\\\\')) {
    const partes = entrada.slice(2).split('\\');
    const servidor = partes.shift() || '';
    const recurso = partes.shift() || '';
    prefixo = `\\\\${servidor}${recurso ? `\\${recurso}` : '\\'}`;
    resto = partes.join('\\');
  } else if (/^[A-Za-z]:/.test(entrada)) {
    prefixo = entrada.slice(0, 2);
    resto = entrada.slice(2);
    if (resto.startsWith('\\')) { prefixo += '\\'; resto = resto.slice(1); }
  } else if (entrada.startsWith('\\')) {
    prefixo = '\\';
    resto = entrada.slice(1);
  }
  const absoluto = prefixo.endsWith('\\') || prefixo.startsWith('\\\\');
  const saida = [];
  for (const parte of resto.split('\\')) {
    if (!parte || parte === '.') continue;
    if (parte === '..') {
      if (saida.length && saida[saida.length - 1] !== '..') saida.pop();
      else if (!absoluto) saida.push('..');
    } else saida.push(parte);
  }
  const junto = prefixo + saida.join('\\');
  if (!junto) return '.';
  return /^[A-Za-z]:$/.test(junto) ? `${junto}.` : junto;
}

/** @param {unknown} valor @param {string} [plataforma] @returns {string} o `hiddenPath` fiel */
function caminhoOcultoConfig(valor, plataforma = plataformaPadraoConfig()) {
  const texto = String(valor ?? '');
  const semBarra = texto.replace(/[\\/]+$/, '') || texto;
  if (!semBarra) return '';
  const normalizado = plataforma === 'win32'
    ? normalizarCaminhoWin32Config(semBarra)
    : normalizarCaminhoPosixConfig(semBarra);
  return dobraIdentidadeConfig(plataforma) ? normalizado.normalize('NFC') : normalizado;
}

/** O `path.join` do host para os caminhos exibidos das matérias descobertas
 *  (`discoverCourses`: `path.join(vault, 'Courses', name)`), sem node:path na
 *  webview: posix no darwin/linux e win32 no Windows. @param {string[]} partes
 *  @param {string} [plataforma] @returns {string} */
function juntarCaminhoConfig(partes, plataforma = plataformaPadraoConfig()) {
  return plataforma === 'win32'
    ? normalizarCaminhoWin32Config(partes.join('\\'))
    : normalizarCaminhoPosixConfig(partes.join('/'));
}

/** @param {unknown} valor @param {string} [plataforma] @returns {string} `path.basename` do host */
function basenameCaminhoConfig(valor, plataforma = plataformaPadraoConfig()) {
  const texto = String(valor ?? '');
  const limpo = texto.replace(plataforma === 'win32' ? /[\\/]+$/ : /\/+$/g, '');
  if (!limpo) return '';
  const partes = limpo.split(plataforma === 'win32' ? /[\\/]/ : /\//);
  return partes[partes.length - 1] || '';
}

/** @param {unknown} valor @param {string} plataforma @returns {string} o `identityOf` fiel */
function identidadeTextoConfig(valor, plataforma) {
  const texto = String(valor ?? '');
  return dobraIdentidadeConfig(plataforma) ? texto.normalize('NFC').toLowerCase() : texto;
}

/** @param {any} entrada @param {string} plataforma @returns {{id: string, path: string}} */
function entradaIdentidadeConfig(entrada, plataforma) {
  return {
    id: identidadeTextoConfig(entrada?.id, plataforma),
    path: identidadeTextoConfig(caminhoOcultoConfig(entrada?.path, plataforma), plataforma),
  };
}

/** @param {{id?: string, path?: string}} a @param {{id?: string, path?: string}} b @returns {boolean} */
function mesmaIdentidadeConfig(a, b) {
  return !!((a.id && b.id && a.id === b.id) || (a.path && b.path && a.path === b.path));
}

/** @param {unknown} valor @returns {{$:'None'}|{$:'Some', value: string}} `stringFact` fiel */
function fatoTextoConfig(valor) {
  return valor ? {$: 'Some', value: String(valor)} : {$: 'None'};
}

/** @param {any[]} itens @returns {any} lista `Con`/`Nil` do núcleo */
function listaParaNucleoConfig(itens) {
  let no = {$: 'Nil'};
  for (let i = itens.length - 1; i >= 0; i -= 1) no = {$: 'Con', head: itens[i], tail: no};
  return no;
}

/** @param {any} no @returns {any[]} */
function listaDoNucleoConfig(no) {
  const saida = [];
  for (let atual = no; atual && atual.$ === 'Con'; atual = atual.tail) saida.push(atual.head);
  return saida;
}

/** @param {any[]} cursos @returns {any} */
function paraNucleoCursosConfig(cursos) {
  return listaParaNucleoConfig(cursos.map((c) => ({
    id: String(c?.id ?? ''), name: String(c?.name ?? ''), path: String(c?.path ?? ''),
  })));
}

/** @param {any} no @returns {Array<{id: string, name: string, path: string}>} */
function deNucleoCursosConfig(no) {
  return listaDoNucleoConfig(no).map((c) => ({id: String(c.id), name: String(c.name), path: String(c.path)}));
}

/** @param {any[]} ocultas @returns {any} */
function paraNucleoOcultasConfig(ocultas) {
  return listaParaNucleoConfig(ocultas.map((h) => ({id: String(h?.id ?? ''), path: String(h?.path ?? '')})));
}

/** @param {any} no @returns {Array<{id: string, path: string}>} */
function deNucleoOcultasConfig(no) {
  return listaDoNucleoConfig(no).map((h) => ({id: String(h.id), path: String(h.path)}));
}

/**
 * `hiddenCourses` normalizado como a 1.5.3 (`desk/config.cjs:192-214` +
 * `core/config.bend` via `config.core.js`): campos aparados, id/path
 * opcionais (os dois vazios descartam o item), lista ausente vazia. Texto
 * legado do porte vira `{id: texto, path: ''}`; a saída é sempre `{id, path}`.
 * @param {unknown} bruto
 * @returns {Array<{id: string, path: string}>}
 */
export function normalizarOcultasConfig(bruto) {
  const lista = Array.isArray(bruto) ? bruto : [];
  const fatos = lista.map((item) => {
    if (typeof item === 'string') {
      return {$: 'HiddenCourseFacts', id: fatoTextoConfig(item), path: {$: 'None'}};
    }
    const registro = item && typeof item === 'object' ? /** @type {Record<string, unknown>} */ (item) : {};
    return {$: 'HiddenCourseFacts', id: fatoTextoConfig(registro.id), path: fatoTextoConfig(registro.path)};
  });
  return deNucleoOcultasConfig(configCore.normalizeHidden(listaParaNucleoConfig(fatos)));
}

/**
 * O `hiddenCoursesAfterSave` fiel (`desk/courses.cjs:185-190`): quem saiu do
 * config visível entra; quem voltou (mesmo id ou caminho normalizado) sai.
 * @param {{courses?: any[], hiddenCourses?: any[]}} previous
 * @param {Array<{id?: string, name?: string, path?: string}>} nextCourses
 * @param {string} [platform]
 * @returns {Array<{id: string, path: string}>}
 */
export function hiddenCoursesAfterSave(previous, nextCourses, platform = plataformaPadraoConfig()) {
  const previousCourses = (previous?.courses || []).map((c) => ({...c, path: caminhoOcultoConfig(c?.path, platform)}));
  const previousHidden = (previous?.hiddenCourses || []).map((h) => ({
    id: String(h?.id ?? ''), path: caminhoOcultoConfig(h?.path, platform),
  }));
  const next = (nextCourses || []).map((c) => ({...c, path: caminhoOcultoConfig(c?.path, platform)}));
  return deNucleoOcultasConfig(coursesCore.hiddenAfterSave(
    paraNucleoCursosConfig(previousCourses),
    paraNucleoCursosConfig(next),
    paraNucleoOcultasConfig(previousHidden),
  ));
}

/** @param {any} entrada @param {string} plataforma @returns {string} o `savedCourseId` fiel */
function idMateriaSalvaConfig(entrada, plataforma) {
  const id = String(entrada?.id ?? '').trim();
  if (id) return id;
  const pasta = String(entrada?.path ?? '').replace(/[\\/]+$/g, '');
  return pasta ? basenameCaminhoConfig(pasta, plataforma) : '';
}

/** @param {any} a @param {any} b @param {string} plataforma @returns {boolean} */
function mesmaMateriaSalvaConfig(a, b, plataforma) {
  return mesmaIdentidadeConfig(
    entradaIdentidadeConfig({...a, id: idMateriaSalvaConfig(a, plataforma)}, plataforma),
    entradaIdentidadeConfig({...b, id: idMateriaSalvaConfig(b, plataforma)}, plataforma),
  );
}

/**
 * O `coursesPreservedAfterSave` fiel (`desk/courses.cjs:210-219`): linhas do
 * formulário mais as matérias salvas que ele nunca viu (pasta ausente na
 * abertura), sem duplicar e sem perder as removidas de propósito.
 * @param {any[]} savedCourses
 * @param {any[]} visibleCourses
 * @param {any[]} nextCourses
 * @param {string} [platform]
 * @returns {any[]}
 */
export function coursesPreservedAfterSave(savedCourses, visibleCourses, nextCourses, platform = plataformaPadraoConfig()) {
  const courses = [...(nextCourses || [])];
  for (const entry of savedCourses || []) {
    if (!entry || typeof entry !== 'object') continue;
    if ((visibleCourses || []).some((course) => mesmaMateriaSalvaConfig(entry, course, platform))) continue;
    if (courses.some((course) => mesmaMateriaSalvaConfig(entry, course, platform))) continue;
    courses.push({...entry});
  }
  return courses;
}

/**
 * O `withHiddenCourses` fiel (`desk/courses.cjs:237-245`): devolve o config
 * do Salvar com a lista de ocultas recalculada e matérias de pasta ausente
 * preservadas; loga só quando `hiddenCourses` muda ou há preservada.
 * @param {any[]} previousCourses matérias visíveis antes do Salvar
 * @param {any[]} previousHidden `config.hiddenCourses` antes do Salvar
 * @param {Record<string, any>} incoming config normalizada do formulário
 * @param {(area: string, line: string) => void} [log]
 * @param {any[]} [previousSavedCourses] `config.courses` salvo antes do Salvar
 * @param {string} [platform]
 * @returns {Record<string, any>}
 */
export function withHiddenCourses(
  previousCourses,
  previousHidden,
  incoming,
  log = () => {},
  previousSavedCourses = previousCourses,
  platform = plataformaPadraoConfig(),
) {
  const nextCourses = incoming?.courses || [];
  const courses = coursesPreservedAfterSave(previousSavedCourses, previousCourses, nextCourses, platform);
  const hidden = hiddenCoursesAfterSave({courses: previousCourses, hiddenCourses: previousHidden}, courses, platform);
  if (JSON.stringify(hidden) !== JSON.stringify(previousHidden || [])) {
    log('config', `matérias ocultas: ${hidden.map((item) => item.id || basenameCaminhoConfig(item.path, platform)).join(', ') || 'nenhuma'}`);
  }
  const preserved = courses.slice(nextCourses.length);
  if (preserved.length) {
    log('config', `matérias com pasta ausente preservadas no config: ${preserved.map((item) => idMateriaSalvaConfig(item, platform) || caminhoOcultoConfig(item.path, platform)).join(', ')}`);
  }
  return {...incoming, courses, hiddenCourses: hidden};
}

/**
 * O `config.json` inteiro normalizado. Sem `guardada` é o `normalize` fiel de
 * leitura (`desk/config.cjs:192-214`): o que veio do disco (inclusive os
 * executáveis salvos/autodetectados) fica. Com `guardada`, aplica a regra
 * `keepSaved` dos executáveis fiéis (`desk/executable-host.cjs:54-62`): vazio,
 * o guardado, ou o que a sessão entregou num diálogo/pick; o resto volta ao
 * guardado (nunca um caminho digitado solto vira executável sem passar pelo
 * seletor).
 * @param {unknown} bruto
 * @param {{guardada?: Record<string, any> | null, entregues?: Map<string, Set<string>> | Set<string>, aoIgnorarExecutavel?: (campo: string) => void}} [opcoes]
 * @returns {Record<string, any>}
 */
export function normalizarConfig(bruto, opcoes = {}) {
  const fonte = bruto && typeof bruto === 'object' && !Array.isArray(bruto)
    ? /** @type {Record<string, any>} */ (bruto)
    : {};
  const guardada = opcoes.guardada || null;
  const entregues = opcoes.entregues || new Map();
  const cursos = (Array.isArray(fonte.courses) ? fonte.courses : [])
    .map(normalizarMateriaConfig)
    .filter(Boolean)
    .filter((curso, indice, lista) => lista.findIndex((outro) => outro.id === curso.id) === indice);
  const ocultas = normalizarOcultasConfig(fonte.hiddenCourses);
  /** @type {Record<string, any>} */
  const config = {
    vaultPath: typeof fonte.vaultPath === 'string' ? fonte.vaultPath.trim().slice(0, 4096) : '',
    runtimePath: typeof fonte.runtimePath === 'string' ? fonte.runtimePath.trim().slice(0, 4096) : '',
    piPath: typeof fonte.piPath === 'string' ? fonte.piPath.trim().slice(0, 4096) : '',
    claudePath: typeof fonte.claudePath === 'string' ? fonte.claudePath.trim().slice(0, 4096) : '',
    xournalPath: typeof fonte.xournalPath === 'string' ? fonte.xournalPath.trim().slice(0, 4096) : '',
    opencodePath: typeof fonte.opencodePath === 'string' ? fonte.opencodePath.trim().slice(0, 4096) : '',
    courses: cursos,
    hiddenCourses: ocultas,
    desk: normalizarDeskConfig(fonte.desk),
  };
  if (guardada) {
    for (const campo of CAMPOS_EXECUTAVEIS_CONFIG) {
      const guardado = guardada && typeof guardada[campo] === 'string' ? guardada[campo] : '';
      const pedido = config[campo];
      const entreguesDoCampo = entregues instanceof Map
        ? (entregues.get(campo) || new Set())
        : entregues;
      const aceito = pedido === '' || pedido === guardado || entreguesDoCampo.has(pedido);
      if (!aceito && typeof opcoes.aoIgnorarExecutavel === 'function') opcoes.aoIgnorarExecutavel(campo);
      config[campo] = aceito ? pedido : guardado;
    }
  }
  return config;
}

/**
 * A semente `(config.json)` de uma pasta nova: sem matérias, o `needsSetup`
 * nasce verdadeiro como na 1.5.3 virgem. O `xournalPath` é o detectado no
 * Linux virgem (`casca_config_ler.xournal_path_linux`), como o
 * `detectXournalPath()` do `seedConfig` fiel (`desk/config.cjs:335`).
 * @param {string} runtimePath
 * @param {string} [xournalPath]
 * @returns {Record<string, any>}
 */
export function sementeConfig(runtimePath, xournalPath = '') {
  return {
    vaultPath: '', runtimePath, piPath: '', claudePath: '', xournalPath, opencodePath: '',
    courses: [], hiddenCourses: [], desk: normalizarDeskConfig(null),
  };
}

/**
 * As matérias descobertas no cofre a partir do que o comando Rust de leitura
 * `casca_cursos_descobrir` devolveu (`{cursos: string[], erro?: string}`),
 * espelho de `discoverCourses` (`desk/courses.cjs:25-52`): a pasta de
 * `Courses` só entra se o Rust já conferiu diretório (symlink seguido) e
 * `_state.md`; aqui entram os rótulos (`DEFAULT_LABELS` + `id`/`name` da
 * config), o caminho `path.join(vaultPath, 'Courses', nome)` e a linha fiel do
 * erro de leitura de `Courses` na área `courses`.
 * @param {Record<string, any>} config config normalizada
 * @param {{cursos?: string[], erro?: string} | null | undefined} descoberta resposta do comando Rust
 * @param {(area: string, line: string) => void} [log] diário do host
 * @param {string} [platform] plataforma do `path.join`
 * @returns {Array<{id: string, name: string, path: string}>}
 */
export function descobrirCursosConfig(
  config,
  descoberta,
  log = () => {},
  platform = plataformaPadraoConfig(),
) {
  if (!descoberta || typeof descoberta !== 'object') return [];
  const vault = typeof config?.vaultPath === 'string' ? config.vaultPath.trim() : '';
  if (!vault) return [];
  const erro = typeof descoberta.erro === 'string' ? descoberta.erro : '';
  if (erro) log('courses', `pasta Courses do cofre ilegível (${erro}): nenhuma matéria descoberta`);
  const pastas = Array.isArray(descoberta.cursos)
    ? descoberta.cursos.filter((nome) => typeof nome === 'string' && nome)
    : [];
  /** @type {Record<string, string>} */
  const labels = {};
  for (const c of Array.isArray(config?.courses) ? config.courses : []) {
    if (c?.id && c.name) labels[c.id] = c.name;
  }
  const nomes = {...DEFAULT_LABELS, ...labels};
  return pastas.map((name) => ({
    id: name,
    name: nomes[name] || name,
    path: juntarCaminhoConfig([vault, 'Courses', name], platform),
  }));
}

/**
 * As matérias visíveis (o `mergeCourses` fiel): config explícito que vence
 * oculta; ocultas casam por id OU caminho (normalizado sem barra final),
 * dobrando caixa/forma em darwin/win32 e exatas no Linux. `descobertos` é a
 * lista já descoberta por `descobrirCursosConfig`. `existe` reproduz o
 * prefiltro `fs.existsSync(c.path)` de `desk/courses.cjs:153` (aplicado ao
 * config explícito ANTES do núcleo, como na 1.5.3; sem ele, tudo existe).
 * @param {Record<string, any>} config
 * @param {string} [platform]
 * @param {Array<{id: string, name?: string, path: string}>} [descobertos]
 * @param {(path: string) => boolean} [existe]
 * @returns {any[]}
 */
export function cursosVisiveisConfig(config, platform = plataformaPadraoConfig(), descobertos = [], existe = null) {
  const fichas = Array.isArray(config?.courses) ? config.courses : [];
  /** @type {Array<{id: string, name: string, path: string}>} */
  const cfg = [];
  for (const curso of fichas) {
    if (!curso?.path) continue;
    if (typeof existe === 'function' && !existe(curso.path)) continue;
    cfg.push({
      id: curso.id || basenameCaminhoConfig(curso.path, platform),
      name: curso.name || '',
      path: curso.path,
    });
  }
  const hidden = (Array.isArray(config?.hiddenCourses) ? config.hiddenCourses : [])
    .map((h) => ({id: String(h?.id ?? ''), path: caminhoOcultoConfig(h?.path, platform)}));
  const filtered = (Array.isArray(descobertos) ? descobertos : [])
    .map((curso) => ({
      id: String(curso?.id || basenameCaminhoConfig(curso?.path, platform)),
      name: String(curso?.name || ''),
      path: caminhoOcultoConfig(curso?.path, platform),
    }));
  const foldedHidden = hidden.map((entry) => entradaIdentidadeConfig(entry, platform));
  const exactHidden = (/** @type {{id: string, path: string}} */ entry) =>
    hidden.some((h) => (h.id && h.id === entry.id) || (h.path && h.path === entry.path));
  const exactCfg = (/** @type {{id: string, path: string}} */ entry) =>
    cfg.some((c) => (c.id && c.id === entry.id) || (c.path && c.path === entry.path));
  const visible = filtered.filter((course) => {
    const folded = entradaIdentidadeConfig(course, platform);
    const byCfg = cfg.find((entry) => mesmaIdentidadeConfig(entradaIdentidadeConfig(entry, platform), folded));
    if (byCfg && !exactCfg(course)) {
      if (!byCfg.name) byCfg.name = course.name;
      return false;
    }
    if (!byCfg && !exactHidden(course) && foldedHidden.some((entry) => mesmaIdentidadeConfig(entry, folded))) return false;
    return true;
  });
  const mesclados = deNucleoCursosConfig(coursesCore.mergeCourses(
    paraNucleoCursosConfig(visible),
    paraNucleoCursosConfig(cfg),
    paraNucleoOcultasConfig(hidden),
  ));
  const porId = new Map(fichas.filter((c) => c?.id).map((c) => [c.id, c]));
  return mesclados.map((curso) => ({
    kind: 'course', id: curso.id, name: curso.name || curso.id, path: curso.path || '',
    color: porId.get(curso.id)?.color || '#graphite',
    ...(porId.get(curso.id)?.figure ? {figure: porId.get(curso.id)?.figure} : {}),
  }));
}

/**
 * O `needsSetup` fiel (`$needsSetup`: NOT usable AND courses empty): sem
 * pasta de dados utilizável E sem nenhuma matéria, a primeira abertura tem vez.
 * A lista de matérias é o `live.courses` mesclado (config + descobertas),
 * como `needsSetup(live.config, live.courses)` em `boot-ipc-host.mts:107`;
 * sem o terceiro argumento cai em `config.courses` (compatibilidade dos
 * chamadores antigos).
 * @param {Record<string, any>} config
 * @param {boolean} vaultExiste
 * @param {any[] | null} [cursos]
 * @returns {boolean}
 */
export function precisaDeSetupConfig(config, vaultExiste, cursos = null) {
  const lista = Array.isArray(cursos) ? cursos : (Array.isArray(config.courses) ? config.courses : []);
  return vaultExiste !== true && lista.length === 0;
}

/**
 * O inteiro natural do favorito (o `wholeNat` fiel, com piso 1 na validação).
 * @param {unknown} valor
 * @returns {number}
 */
function inteiroFavoritoConfig(valor) {
  const numero = typeof valor === 'number' ? valor : Number(valor);
  return Number.isFinite(numero) ? Math.floor(numero) : 0;
}

/**
 * Um favorito normalizado, ou `null` quando falta nome, caminho ou página.
 * @param {unknown} bruto
 * @returns {{name: string, path: string, page: number} | null}
 */
export function normalizarFavoritoConfig(bruto) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const registro = /** @type {Record<string, unknown>} */ (bruto);
  const favorito = {
    name: typeof registro.name === 'string' ? registro.name.trim().slice(0, 60) : '',
    path: typeof registro.path === 'string' ? registro.path.trim().slice(0, 1024) : '',
    page: inteiroFavoritoConfig(registro.page),
  };
  return favorito.name && favorito.path && favorito.page >= 1 ? favorito : null;
}

/**
 * Aplica `add`/`remove` (o `modify` fiel dos favoritos, teto 200).
 * @param {unknown} listaBruta
 * @param {{mode?: unknown, item?: unknown}} pedido
 * @returns {any[]}
 */
export function modificarFavoritosConfig(listaBruta, pedido) {
  const lista = (Array.isArray(listaBruta) ? listaBruta : [])
    .map(normalizarFavoritoConfig)
    .filter(Boolean)
    .slice(0, MAX_FAVORITOS_CONFIG);
  const alvo = normalizarFavoritoConfig(pedido?.item);
  if (!alvo) return lista;
  const semAlvo = lista.filter((item) => !(item.name === alvo.name && item.path === alvo.path));
  if (pedido?.mode === 'remove') return semAlvo;
  return [alvo, ...semAlvo].slice(0, MAX_FAVORITOS_CONFIG);
}

/**
 * O número do layout (o `numberOrNull` fiel: número ou texto numérico).
 * @param {unknown} valor
 * @returns {number | null}
 */
function numeroLayoutConfig(valor) {
  if (typeof valor !== 'number' && (typeof valor !== 'string' || !valor.trim())) return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

/** @param {number} valor @returns {number} */
function arredondarNatConfig(valor) {
  return Math.max(0, Math.round(valor));
}

/**
 * O nome do preset (o `name` do núcleo `mesaqollayout`: `String_trim` só
 * tira espaço/controle ASCII e o corte é por pontos de código).
 * @param {unknown} bruto
 * @returns {string}
 */
export function nomePresetConfig(bruto) {
  if (typeof bruto !== 'string') return '';
  return [...bruto.replace(/^[\t\n\v\f\r ]+|[\t\n\v\f\r ]+$/g, '')].slice(0, MAX_NOME_PRESET_CONFIG).join('');
}

/**
 * Um `layout` completo do preset (a forma fiel, sem segmentos): números
 * aparados nos limites do núcleo (chat 300–700, calculadora 72–900,
 * divisão 200–800 em milésimos), booleanos de verdade e no máximo 2
 * recolhidos; qualquer campo torto devolve `null`.
 * @param {unknown} bruto
 * @returns {Record<string, any> | null}
 */
export function normalizarLayoutPresetConfig(bruto) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const registro = /** @type {Record<string, unknown>} */ (bruto);
  const chat = numeroLayoutConfig(registro.chatWidth);
  const calc = numeroLayoutConfig(registro.calcHeight);
  const divisao = numeroLayoutConfig(registro.pdfSplit);
  if (chat == null || calc == null || divisao == null) return null;
  if (typeof registro.chatCollapsed !== 'boolean'
    || typeof registro.calculatorCollapsed !== 'boolean'
    || typeof registro.referenceVisible !== 'boolean') return null;
  if (!Array.isArray(registro.minimized) || registro.minimized.length > 2) return null;
  if (!registro.minimized.every((flag) => typeof flag === 'boolean')) return null;
  const limitada = Math.min(0.8, Math.max(0.2, divisao));
  return {
    chatWidth: Math.min(700, Math.max(300, arredondarNatConfig(chat))),
    calcHeight: Math.min(900, Math.max(72, arredondarNatConfig(calc))),
    pdfSplit: arredondarNatConfig(limitada * 1000) / 1000,
    chatCollapsed: registro.chatCollapsed,
    calculatorCollapsed: registro.calculatorCollapsed,
    referenceVisible: registro.referenceVisible,
    minimized: [...registro.minimized],
  };
}

const ID_PRESET_CONFIG = /^[a-z][a-z0-9-]{2,39}$/;
const IDS_EMBUTIDOS_PRESET_CONFIG = ['mesa-leitura', 'mesa-exercicios', 'mesa-comparar'];

/**
 * Um preset pessoal (o `normalizePreset` fiel): id opcional com forma
 * pessoal, nome não vazio e layout completo; `builtin` nunca vem do usuário.
 * @param {unknown} bruto
 * @returns {{id: string, name: string, layout: Record<string, any>, builtin: false} | null}
 */
export function normalizarPresetConfig(bruto) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const registro = /** @type {Record<string, unknown>} */ (bruto);
  const id = registro.id === undefined || registro.id === null || registro.id === ''
    ? ''
    : String(registro.id);
  if (id && (!ID_PRESET_CONFIG.test(id) || IDS_EMBUTIDOS_PRESET_CONFIG.includes(id))) return null;
  const name = nomePresetConfig(registro.name);
  if (!name) return null;
  const layout = normalizarLayoutPresetConfig(registro.layout);
  if (!layout) return null;
  return {id, name, layout, builtin: false};
}

/**
 * A loja sanitizada (a leitura fiel): descarta lixo, exige id, deduplica e
 * para no teto de 24.
 * @param {unknown} bruto
 * @returns {{version: number, presets: any[]}}
 */
export function sanitizarLojaPresetsConfig(bruto) {
  const fonte = Array.isArray(bruto)
    ? {presets: bruto}
    : bruto && typeof bruto === 'object' ? /** @type {Record<string, unknown>} */ (bruto) : {};
  const lista = Array.isArray(fonte.presets) ? fonte.presets : [];
  /** @type {any[]} */
  const presets = [];
  const vistos = new Set();
  for (const item of lista) {
    const preset = normalizarPresetConfig(item);
    if (!preset?.id || vistos.has(preset.id)) continue;
    vistos.add(preset.id);
    presets.push(preset);
    if (presets.length >= MAX_PRESETS_CONFIG) break;
  }
  return {version: 1, presets};
}

/** @param {DepsConfig} deps @returns {'pt-BR' | 'en'} */
function idiomaTextosPresetConfig(deps) {
  return deps.idiomaAtual() === 'en' ? 'en' : 'pt-BR';
}

/**
 * Gera um id pessoal novo (o `newId` fiel).
 * @returns {string}
 */
function novoIdPresetConfig() {
  const carimbo = Date.now().toString(36);
  const aleatorio = Math.floor(Math.random() * 0x10000).toString(36).padStart(3, '0');
  return `p-${carimbo}-${aleatorio}`;
}

/**
 * Aplica um comando à loja (o `modify` fiel): devolve `{ok, store, preset?}`
 * ou `{ok: false, error}` com o texto do catálogo (`err.layout.*`) já no
 * idioma corrente — o handler fiel rejeitava o invoke com esse texto.
 * @param {DepsConfig} deps
 * @param {unknown} lojaBruta
 * @param {unknown} pedido
 * @returns {{ok: boolean, store: any, preset?: any, error?: string}}
 */
export function modificarLojaPresetsConfig(deps, lojaBruta, pedido) {
  const textos = TEXTOS_PRESET_CONFIG[idiomaTextosPresetConfig(deps)];
  const falha = (/** @type {string} */ mensagem) => ({ok: false, store: sanitizarLojaPresetsConfig(lojaBruta), error: mensagem});
  const loja = sanitizarLojaPresetsConfig(lojaBruta);
  const comando = pedido && typeof pedido === 'object' && !Array.isArray(pedido)
    ? /** @type {Record<string, any>} */ (pedido)
    : {};
  if (comando.action === 'upsert') {
    const preset = normalizarPresetConfig(comando.preset);
    if (!preset) return {...falha(textos.invalid), ok: false, error: textos.invalid};
    const id = preset.id || novoIdPresetConfig();
    const indice = loja.presets.findIndex((item) => item.id === id);
    if (indice >= 0) {
      const presets = loja.presets.slice();
      presets[indice] = {...preset, id};
      return {ok: true, store: {version: 1, presets}, preset: presets[indice]};
    }
    if (loja.presets.length >= MAX_PRESETS_CONFIG) {
      return {...falha(textos.limit), ok: false, error: textos.limit.replace('{max}', String(MAX_PRESETS_CONFIG))};
    }
    const salvo = {...preset, id};
    return {ok: true, store: {version: 1, presets: [...loja.presets, salvo]}, preset: salvo};
  }
  if (comando.action === 'rename') {
    const id = comando.id;
    if (typeof id !== 'string' || !ID_PRESET_CONFIG.test(id) || IDS_EMBUTIDOS_PRESET_CONFIG.includes(id)) {
      return {...falha(textos.invalidPersonal), ok: false, error: textos.invalidPersonal};
    }
    const indice = loja.presets.findIndex((item) => item.id === id);
    if (indice < 0) return {...falha(textos.notFound), ok: false, error: textos.notFound};
    const name = nomePresetConfig(comando.name);
    if (!name) return {...falha(textos.noName), ok: false, error: textos.noName};
    const presets = loja.presets.slice();
    presets[indice] = {...presets[indice], name};
    return {ok: true, store: {version: 1, presets}, preset: presets[indice]};
  }
  if (comando.action === 'delete') {
    const id = comando.id;
    if (typeof id !== 'string' || !ID_PRESET_CONFIG.test(id) || IDS_EMBUTIDOS_PRESET_CONFIG.includes(id)) {
      return {...falha(textos.invalidPersonal), ok: false, error: textos.invalidPersonal};
    }
    const indice = loja.presets.findIndex((item) => item.id === id);
    if (indice < 0) return {...falha(textos.notFound), ok: false, error: textos.notFound};
    const presets = loja.presets.slice();
    presets.splice(indice, 1);
    return {ok: true, store: {version: 1, presets}};
  }
  return {...falha(textos.badAction), ok: false, error: textos.badAction};
}
