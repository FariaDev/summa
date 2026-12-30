// @ts-check
/* Painel "Componentes" do Sobre (DECISÃO D29): espelho do produtor fiel
   `desk/components.cjs` (collect, systemNodeVersion, xournalVersion,
   xournalTarget, rowState) com o `xournalLatest` de `desk/updater-check.cjs`,
   o `isNewer`/`fresh` de `desk/updater-core.cjs` e os textos `component.*`
   dos locales da 1.5.3. O renderer fiel consome `{rows}` em
   `desk/src/about-update.mjs:157` (`?.rows || []`) e desenha pelo núcleo:
   a ordem é `componentIds` = opencode, node, xournal — a Mesa é calculada
   no host fiel mas filtrada fora das linhas (a versão dela vive na faixa
   de atualização), então este porte nem a computa: as linhas não mudam.
   Os fatos saem das costuras injetadas (nos testes, fakes nomeados; em
   produção, os comandos Rust `casca_*` deste módulo irmão em sobre.rs). */

const TEXTOS_COMPONENTE_PT = {
  'component.node.system': 'Node (sistema)',
  'component.node.embedded': 'Node (embutido)',
  'component.hint.nodeEmbedded': 'Sem node do sistema; usando o node embutido no Electron.',
  'component.hint.opencodeUnset': 'Não está instalado.',
  'component.hint.xournalUnset': 'Não configurado (Summa → Configurações).',
  'component.openSite': 'Abrir o site',
  'component.opencodeTooOld': 'abaixo da 2.x (o tutor exige OpenCode 2.x ou mais novo)',
  'component.nodeTooOld': 'abaixo de 22.19 (exige Node 22.19+)',
};
const TEXTOS_COMPONENTE_EN = {
  'component.node.system': 'Node (system)',
  'component.node.embedded': 'Node (embedded)',
  'component.hint.nodeEmbedded': 'System Node missing; using the Node built into Electron.',
  'component.hint.opencodeUnset': 'Not installed.',
  'component.hint.xournalUnset': 'Not set (Summa → Settings).',
  'component.openSite': 'Open the website',
  'component.opencodeTooOld': 'below 2.x (the tutor needs OpenCode 2.x or newer)',
  'component.nodeTooOld': 'below 22.19 (requires Node 22.19+)',
};

/** Texto do produtor no idioma da UI (a fiel resolve no `message` do host). @param {string} idioma @param {string} chave @returns {string} */
export function mensagemComponente(idioma, chave) {
  const tabela = idioma === 'en' ? TEXTOS_COMPONENTE_EN : TEXTOS_COMPONENTE_PT;
  return tabela[chave] || TEXTOS_COMPONENTE_PT[chave] || chave;
}

/** O `parseVersion` fiel: o primeiro `x.y(.z)` do texto, ou vazio. @param {unknown} texto @returns {string} */
export function parseVersaoComponente(texto) {
  const achado = /(\d+\.\d+(?:\.\d+)?)/.exec(String(texto || ''));
  return achado ? achado[1] : '';
}

/** Semver estrito `v?X.Y.Z` do `isNewer` fiel; fora disso, `null` (nunca "mais novo"). @param {unknown} valor @returns {[number, number, number] | null} */
export function semverEstritoComponente(valor) {
  const achado = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(valor || '').trim());
  return achado ? [Number(achado[1]), Number(achado[2]), Number(achado[3])] : null;
}

/** O `isNewer(latest, current)` fiel: os dois têm de ser semver estrito. @param {unknown} latest @param {unknown} current @returns {boolean} */
export function ehVersaoMaisNovaComponente(latest, current) {
  const novo = semverEstritoComponente(latest);
  const atual = semverEstritoComponente(current);
  if (!novo || !atual) return false;
  for (let i = 0; i < 3; i += 1) {
    if (novo[i] !== atual[i]) return novo[i] > atual[i];
  }
  return false;
}

const CACHE_COMPONENTE_TTL_MS = 24 * 60 * 60 * 1000;

/** O `fresh` fiel: entrada com `at` numérico a menos de 24 h (no futuro não vale). @param {unknown} entrada @param {number} agora @returns {boolean} */
export function versaoCacheComponenteFresca(entrada, agora) {
  const registro = /** @type {{at?: unknown} | null} */ (entrada);
  return !!registro && typeof registro.at === 'number' && agora - registro.at >= 0 && agora - registro.at < CACHE_COMPONENTE_TTL_MS;
}

/**
 * O `xournalTarget` fiel: o `xournalPath` da config, ou o `.app` padrão no
 * macOS; fora dele, vazio.
 * @param {{xournalPath?: string} | null} config @param {string} plataforma @returns {string}
 */
export function alvoXournalComponente(config, plataforma) {
  return String((config || {}).xournalPath || '') || (plataforma === 'darwin' ? '/Applications/Xournal++.app' : '');
}

const ORIGEM_XOURNAL = 'https://github.com';
const CAMINHO_TAG_XOURNAL = '/xournalpp/xournalpp/releases/tag/';

/**
 * A tag do redirecionamento de `releases/latest`, com a validação fiel: só
 * vale o Location da MESMA origem e do mesmo repositório; qualquer outro
 * destino devolve vazio (o chamador cai para o JSON da API, como na fiel).
 * @param {unknown} location @returns {string}
 */
export function tagDaUltimaPaginaXournal(location) {
  let destino;
  try {
    destino = new URL(String(location || ''), ORIGEM_XOURNAL);
  } catch {
    return '';
  }
  if (destino.origin !== ORIGEM_XOURNAL || !destino.pathname.startsWith(CAMINHO_TAG_XOURNAL)) return '';
  const resto = destino.pathname.slice(CAMINHO_TAG_XOURNAL.length).replace(/\/$/, '');
  if (!resto || resto.includes('/')) return '';
  try {
    return decodeURIComponent(resto);
  } catch {
    return resto;
  }
}

/** @typedef {{version?: string, at?: number}} EntradaCacheXournal */

/**
 * O `xournalLatest` fiel: sem clique manual e com o cache fresco (24 h),
 * vale o cache sem rede; com clique, a página `releases/latest` manda a
 * tag no redirect e a API é a reserva. Pela página a tag tem de ser
 * `vX.Y.Z` estrita; pela API vale o semver estrito com o `v` opcional
 * (o `semverParse` fiel), e sucesso grava o cache pela costura injetada.
 * @param {{cache?: {xournal?: EntradaCacheXournal | null}, manual?: boolean, now?: number,
 *   buscarLocalizacaoUltima?: () => Promise<string>, buscarJsonUltima?: () => Promise<string>,
 *   gravarUltima?: (versao: string, at: number) => void}} deps
 * @returns {Promise<{version: string, known: boolean}>}
 */
export async function ultimaVersaoXournalConhecida(deps) {
  const agora = deps.now ?? Date.now();
  const emCache = deps.cache?.xournal;
  if (!deps.manual && versaoCacheComponenteFresca(emCache, agora)) {
    return {version: String(emCache?.version || ''), known: !!emCache?.version};
  }
  const versaoDaTag = (/** @type {string} */ tag) => {
    if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw new Error(`tag inválida: ${tag}`);
    return tag.slice(1);
  };
  const versaoDaTagApi = (/** @type {string} */ tag) => {
    const limpa = String(tag || '').trim().replace(/^v/, '');
    if (!/^\d+\.\d+\.\d+$/.test(limpa)) throw new Error(`tag inválida: ${tag}`);
    return limpa;
  };
  try {
    const version = versaoDaTag(tagDaUltimaPaginaXournal(await deps.buscarLocalizacaoUltima?.()));
    deps.gravarUltima?.(version, agora);
    return {version, known: true};
  } catch {
    /* a página falhou: a API é a reserva, como na fiel */
  }
  try {
    const corpo = JSON.parse(String(await deps.buscarJsonUltima?.()));
    const version = versaoDaTagApi(String(corpo?.tag_name || ''));
    deps.gravarUltima?.(version, agora);
    return {version, known: true};
  } catch {
    return {version: '', known: false};
  }
}

/** O `rowState` fiel: sem instalada é desconhecido; sem última conhecida, offline ou desconhecido. @param {{version?: string}} entrada @param {{latest?: string, offline?: boolean}} [opcoes] @returns {{$: string, latest?: string}} */
export function estadoLinhaComponente(entrada, {latest = '', offline = false} = {}) {
  if (!entrada || !entrada.version) return {$: 'CompUnknown'};
  if (!latest) return offline ? {$: 'CompOffline'} : {$: 'CompUnknown'};
  if (ehVersaoMaisNovaComponente(latest, entrada.version)) return {$: 'CompOutdated', latest};
  return {$: 'CompOk'};
}

/** O corte `nodeState` do núcleo: abaixo de 22.19 avisa, 22.19+ está em dia. @param {number} major @param {number} minor @param {string} idioma @returns {{$: string, note?: string}} */
export function estadoNodeComponente(major, minor, idioma) {
  const antigo = major < 22 || (major === 22 && minor < 19);
  return antigo ? {$: 'CompWarn', note: mensagemComponente(idioma, 'component.nodeTooOld')} : {$: 'CompOk'};
}

/** @typedef {{id: string, label: string, version: string, state: string, latest: string, note: string, hint: string, link: string, linkLabel: string, canUpdate: boolean}} LinhaComponente */

/**
 * O `collect` fiel (sem a linha da Mesa, filtrada fora na fonte): OpenCode
 * pelo fato injetado da detecção (1.x avisa o corte da 2.x), Node do
 * sistema só quando `systemNode` (o instalador não mede o que não usa,
 * #148) e Xournal++ informativo (instalada medida; última só sob demanda
 * ou do cache). As costuras nomeadas são os comandos/programas do host.
 * @param {{idioma?: string, config?: {xournalPath?: string}, cache?: {xournal?: EntradaCacheXournal | null},
 *   manual?: boolean, testMode?: boolean, systemNode?: boolean, platform?: string, now?: number,
 *   opencodeVersion?: string, opencodeFound?: boolean,
 *   nodeVersionFact?: {version: string, source: string}, lerVersaoNodeSistema?: () => Promise<{version: string, source: string}>,
 *   lerVersaoXournal?: (alvo: string) => Promise<string>,
 *   buscarLocalizacaoUltima?: () => Promise<string>, buscarJsonUltima?: () => Promise<string>,
 *   gravarUltima?: (versao: string, at: number) => void}} deps
 * @returns {Promise<{rows: LinhaComponente[]}>}
 */
export async function coletarComponentes(deps) {
  const idioma = deps.idioma === 'en' ? 'en' : 'pt-BR';
  const msg = (/** @type {string} */ chave) => mensagemComponente(idioma, chave);
  const agora = deps.now ?? Date.now();
  const buscarPagina = deps.testMode
    ? async () => { throw new Error('modo de teste'); }
    : deps.buscarLocalizacaoUltima;
  const buscarJson = deps.testMode
    ? async () => { throw new Error('modo de teste'); }
    : deps.buscarJsonUltima;
  /** @type {Record<string, LinhaComponente>} */
  const porId = {};

  const instaladaOpenCode = parseVersaoComponente(deps.opencodeVersion);
  const majorOpenCode = Number(String(instaladaOpenCode || '').split('.')[0]) || 0;
  const estadoOpenCode = !instaladaOpenCode
    ? {$: 'CompUnknown'}
    : majorOpenCode < 2
      ? {$: 'CompWarn', note: msg('component.opencodeTooOld')}
      : {$: 'CompOk'};
  porId.opencode = {
    id: 'opencode', label: 'OpenCode', version: instaladaOpenCode,
    state: estadoOpenCode.$ === 'CompWarn' ? 'warn' : estadoOpenCode.$ === 'CompOk' ? 'ok' : 'unknown',
    latest: '', note: estadoOpenCode.$ === 'CompWarn' ? String(estadoOpenCode.note || '') : '',
    hint: instaladaOpenCode || deps.opencodeFound ? '' : msg('component.hint.opencodeUnset'),
    link: 'https://opencode.ai', linkLabel: msg('component.openSite'), canUpdate: false,
  };

  if (deps.systemNode) {
    /* Como o `systemNodeVersion` fiel: medir que rejeita cai no embutido
       rotulado, nunca derruba o painel inteiro. */
    /** @type {{version: string, source: string}} */
    let info;
    if (deps.nodeVersionFact !== undefined) {
      info = deps.nodeVersionFact;
    } else {
      try {
        info = await (deps.lerVersaoNodeSistema || (async () => ({version: '', source: 'embedded'})))();
      } catch {
        info = {version: '', source: 'embedded'};
      }
    }
    const [majorNode, minorNode] = String(info.version || '').split('.').map((n) => Number(n) || 0);
    const estadoNode = !info.version ? {$: 'CompUnknown'} : estadoNodeComponente(majorNode, minorNode, idioma);
    porId.node = {
      id: 'node',
      label: info.source === 'system' ? msg('component.node.system') : msg('component.node.embedded'),
      version: String(info.version || ''),
      state: estadoNode.$ === 'CompWarn' ? 'warn' : estadoNode.$ === 'CompOk' ? 'ok' : 'unknown',
      latest: '', note: estadoNode.$ === 'CompWarn' ? String(estadoNode.note || '') : '',
      hint: info.source === 'system' ? '' : msg('component.hint.nodeEmbedded'),
      link: '', linkLabel: '', canUpdate: false,
    };
  }

  const alvoXournal = alvoXournalComponente(deps.config || {}, deps.platform || 'darwin');
  /* Como o `xournalVersion` fiel (try/catch → ''): ler que rejeita é
     versão desconhecida desta linha, nunca exceção do painel. */
  /** @type {string} */
  let saidaXournal = '';
  if (alvoXournal) {
    try {
      saidaXournal = String(await deps.lerVersaoXournal?.(alvoXournal) || '');
    } catch {
      saidaXournal = '';
    }
  }
  const instaladaXournal = parseVersaoComponente(saidaXournal);
  const ultimaXournal = deps.manual
    ? await ultimaVersaoXournalConhecida({
        cache: deps.cache, manual: true, now: agora,
        buscarLocalizacaoUltima: buscarPagina, buscarJsonUltima: buscarJson, gravarUltima: deps.gravarUltima,
      })
    : {version: String(deps.cache?.xournal?.version || ''), known: !!deps.cache?.xournal?.version};
  const estadoXournal = alvoXournal && instaladaXournal
    ? estadoLinhaComponente({version: instaladaXournal}, {latest: ultimaXournal.version})
    : {$: 'CompUnknown'};
  porId.xournal = {
    id: 'xournal', label: 'Xournal++', version: instaladaXournal,
    state: estadoXournal.$ === 'CompOutdated' ? 'outdated' : estadoXournal.$ === 'CompOk' ? 'ok' : 'unknown',
    latest: ultimaXournal.version, note: '',
    hint: alvoXournal ? '' : msg('component.hint.xournalUnset'),
    link: 'https://github.com/xournalpp/xournalpp/releases/latest', linkLabel: msg('component.openSite'), canUpdate: false,
  };

  const rows = ['opencode', 'node', 'xournal'].map((id) => porId[id]).filter(Boolean);
  return {rows};
}

/**
 * A fábrica de produção do `desk.components`: os fatos vêm dos comandos
 * Rust `casca_opencode_fatos`/`casca_xournal_versao`/`casca_xournal_ultima_*`
 * (espelho dos programas e GETs do host fiel) e do `fatos()` do boot
 * (idioma da UI, `xournalPath` da config isolada, cache da última do
 * Xournal++ com o TTL fiel). `systemNode` é função do boot: no bundle do
 * porte o atualizador é o plugin Tauri, sem Node do sistema — a regra
 * #148 da fiel (instalador não mostra a linha nem mede o que não usa).
 * @param {{invoke: (comando: string, args?: unknown) => Promise<unknown>,
 *   registrarReal: (nome: string, detalhe: string) => void,
 *   fatos: () => Promise<{idioma: string, config: {xournalPath?: string},
 *     cache: {xournal?: EntradaCacheXournal | null}, gravarUltima: (versao: string, at: number) => void,
 *     systemNode: boolean, platform: string, testMode?: boolean}>}} deps
 * @returns {{components: (payload?: {manual?: boolean}) => Promise<{rows: LinhaComponente[]}>}}
 */
export function criarComponentesAtualizador(deps) {
  /* Dedup em voo do GET da reserva da API (o `sharedFetchJson` fiel,
     `desk/updater-check.cjs:149-155`): dois pedidos simultâneos dividem uma
     única resposta; assentada, o mapa limpa no `finally`, como lá. A URL
     mora no comando Rust; esta costura é a única consulta JSON do coletor,
     então um único voo basta. @type {Promise<string> | null} */
  let jsonEmVoo = null;
  /** @returns {Promise<string>} */
  const buscarJsonCompartilhado = () => {
    if (!jsonEmVoo) {
      jsonEmVoo = (async () => String(await deps.invoke('casca_xournal_ultima_json') || ''))()
        .finally(() => { jsonEmVoo = null; });
    }
    return jsonEmVoo;
  };
  async function components(payload) {
    const manual = !!payload?.manual;
    const fatos = await deps.fatos();
    const opencode = await deps.invoke('casca_opencode_fatos').then(
      (resposta) => /** @type {{encontrado?: boolean, versao?: string}} */ (resposta || {}),
      () => ({}),
    );
    const resultado = await coletarComponentes({
      idioma: fatos.idioma, config: fatos.config, cache: fatos.cache,
      manual, testMode: fatos.testMode === true, systemNode: fatos.systemNode === true,
      platform: fatos.platform,
      opencodeVersion: String(opencode.versao || ''), opencodeFound: opencode.encontrado === true,
      lerVersaoXournal: async () => String(await deps.invoke('casca_xournal_versao') || ''),
      buscarLocalizacaoUltima: async () => String(await deps.invoke('casca_xournal_ultima_pagina') || ''),
      buscarJsonUltima: buscarJsonCompartilhado,
      gravarUltima: fatos.gravarUltima,
    });
    deps.registrarReal('components', `manual=${manual} linhas=${resultado.rows.map((r) => `${r.id}:${r.state}`).join(',')}`);
    return resultado;
  }
  return {components};
}
