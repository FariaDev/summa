// @ts-check
/* Figura do tutor no executor (B.11 fatias 8/11, DECISÃOs nº 6 e nº 8):
   valida o pedido como o `cleanRequest` fiel de `figure-preview.cjs`, monta
   o corpo pelo markup do chat (o renderer fiel desenha a cerca `plot`) e
   compõe os avisos como a página `figure-page.mjs` da 1.5.3. A medição no
   documento montado fica no medidor (`previsao-shim.mjs`) e a impressão,
   no `impressao-shim.mjs`. */

/** Larguras do `cleanRequest` fiel (`figure-preview.cjs`). */
const LARGURA_PADRAO = 560;
const LARGURA_MINIMA = 240;
const LARGURA_MAXIMA = 1600;
const MAX_SOURCE_CHARS = 8000;
const TIPOS_FIGURA = ['plot', 'svg'];

/* O valor recebido em notação curta, sem conteúdo: a porta exata do
   `describeReceived` fiel de `error-detail.mjs` (SAFE_TEXT, MAX_KEYS=6 com
   `, +N` e chave insegura virando `?`). */
/** @param {unknown} valor @returns {string} */
export function descreverRecebido(valor) {
  if (valor === null || valor === undefined) return String(valor);
  if (typeof valor === 'string') {
    return /^(?![/~])[\p{L}\p{N} _.,:@+#=/-]{0,40}$/u.test(valor) ? JSON.stringify(valor) : `string(${valor.length})`;
  }
  if (typeof valor === 'number' || typeof valor === 'boolean' || typeof valor === 'bigint') return String(valor);
  if (typeof valor === 'function') return 'function';
  if (Array.isArray(valor)) return `array(${valor.length})`;
  if (typeof valor !== 'object') return typeof valor;
  const chaves = Object.keys(valor);
  const mostradas = chaves.slice(0, 6).map((chave) => (/^(?![/~])[\p{L}\p{N} _.,:@+#=/-]{0,40}$/u.test(chave) ? chave : '?'));
  const mais = chaves.length > 6 ? `, +${chaves.length - 6}` : '';
  return `{${mostradas.join(', ')}${mais}}`;
}

/** @param {string} campo @param {unknown} valor @param {string} esperado @returns {Error} */
function valorInvalido(campo, valor, esperado) {
  return new Error(`${campo} inválido: recebido ${descreverRecebido(valor)}; esperado ${esperado}`);
}

/**
 * Valida e limpa o pedido de figura (o `cleanRequest` fiel).
 * @param {any} bruto
 * @returns {{kind: 'plot' | 'svg', source: string, theme: string, width: number}}
 */
export function validarPedidoFigura(bruto) {
  const pedido = bruto && typeof bruto === 'object' ? bruto : {};
  if (!TIPOS_FIGURA.includes(String(pedido.kind))) {
    throw valorInvalido('kind', pedido.kind, '"plot" ou "svg"');
  }
  if (typeof pedido.source !== 'string' || !pedido.source.trim() || pedido.source.length > MAX_SOURCE_CHARS) {
    throw valorInvalido(
      'source',
      typeof pedido.source === 'string' ? `${pedido.source.length} caracteres` : pedido.source,
      `texto de 1 a ${MAX_SOURCE_CHARS} caracteres`,
    );
  }
  const larguraNumero = Math.round(Number(pedido.width));
  const width = Number.isFinite(larguraNumero) && larguraNumero > 0
    ? Math.min(LARGURA_MAXIMA, Math.max(LARGURA_MINIMA, larguraNumero)) : LARGURA_PADRAO;
  return {
    kind: /** @type {'plot' | 'svg'} */ (String(pedido.kind)),
    source: pedido.source,
    theme: pedido.theme === 'escuro' || pedido.theme === 'dark' ? 'escuro' : 'claro',
    width,
  };
}

/* O CSS da figura no documento montado: as regras da cerca `plot` fiéis do
   chat (`tutor-chat.css:300-309`), com os valores do tema (`style.css`:
   `--plot-*` por `light-dark()`, resolvido pelo `color-scheme` que o
   `documentThemeCss` grava no `:root`). O documento de atividade expõe os
   `--mesa-*`; os apelidos abaixo ligam os nomes do chat aos do documento
   sem mudar nenhum valor. O SVG do plot usa `currentColor` (eixos/títulos)
   e `var(--plot-N)` (séries) — sem `--plot-*` a série caía no hex do
   fallback, claro nos dois temas. */
export const CSS_FIGURA = [
  ':root{--fg:var(--mesa-fg);--muted:var(--mesa-muted);--warn:var(--mesa-warn);--code:var(--mesa-code-bg);--font-mono:var(--mesa-font-mono);--r-sm:4px;--fs-xs:11px;--space-2:6px;--space-3:8px;--plot-1:light-dark(#2548c7,#8fa8ff);--plot-2:light-dark(#c2410c,#fb923c);--plot-3:light-dark(#0f7b55,#34d399);--plot-4:light-dark(#a21caf,#e879f9);--plot-5:light-dark(#6d28d9,#a78bfa);--plot-6:light-dark(#a16207,#facc15);--plot-bg:var(--mesa-surface)}',
  '#mesa-activity-root .plot-figure{margin:var(--space-3) 0;color:var(--fg)}',
  '#mesa-activity-root .plot-figure svg{display:block;max-width:min(100%,720px);height:auto}',
  '#mesa-activity-root :is(p,div,li,td,th,blockquote)>svg[viewBox]:not([class]){display:block;width:100%;max-width:min(100%,480px);height:auto;max-height:min(78vh,600px)}',
  '#mesa-activity-root :is(p,div,li,td,th,blockquote) svg:not([class]){max-width:100%;max-height:min(78vh,600px)}',
  '#mesa-activity-root .plot-warning{margin:var(--space-3) 0;padding:var(--space-2) var(--space-3);border-left:3px solid var(--warn);background:var(--code);border-radius:var(--r-sm);font-size:var(--fs-xs);color:var(--muted)}',
  '#mesa-activity-root .plot-warning>span{display:block}',
  '#mesa-activity-root .plot-warning-got,#mesa-activity-root .plot-warning-want{font-family:var(--font-mono);white-space:pre-wrap;overflow-wrap:anywhere}',
].join('\n');

/**
 * O corpo HTML da figura pelo markup do chat (o `render` de
 * `figure-page.mjs`): cerca `plot` vira a figura ou o aviso; SVG solto
 * passa pelo sanitizador do renderer.
 * @param {'plot' | 'svg'} kind
 * @param {string} source
 * @param {{markup: (texto: string, permitirAssets?: boolean) => string, figureMarkdown: (kind: 'plot' | 'svg', source: string) => string}} deps
 * @returns {string}
 */
export function montarCorpoFigura(kind, source, deps) {
  return deps.markup(deps.figureMarkdown(kind, source), false);
}

/**
 * O documento da figura (B4): monta pelo construtor de documento de
 * atividade SEM passar pelo `normalizarSpecAtividade` — os tetos de cartão
 * (51.200/65.536 e o "html ou js vazio") valem para atividade do aluno, não
 * para a figura; um corpo só com `.plot-warning` (plot inválido) é figura
 * válida que imprime o aviso. O `source` já foi limitado a 8.000 caracteres
 * na validação do pedido.
 * @param {string} corpoHtml o corpo do markup (`montarCorpoFigura`)
 * @param {string} tema `dark`/`light`
 * @param {(spec: any, meta: any, cssTema: string) => string} montarDocumento o `montarDocumentoAtividade` do cartão
 * @param {string} cssTema as variáveis do tema (`documentThemeCss(...)`)
 * @returns {string}
 */
export function montarDocumentoFigura(corpoHtml, tema, montarDocumento, cssTema) {
  return montarDocumento(
    {
      title: 'Figura', objective: 'Figura do tutor', alternativeMarkdown: 'figura',
      html: corpoHtml, css: CSS_FIGURA, js: '', katex: false,
    },
    {id: 'figura-medicao', version: 1, hash: 'figura', theme: tema},
    cssTema,
  );
}

/**
 * Contagens e avisos lidos do corpo HTML (a reserva quando a medição no
 * documento não sai): plots são as cercas desenhadas, SVGs somam os soltos
 * e os avisos são o texto de cada `.plot-warning` — o mesmo que a medição
 * lê do DOM, sem DOM.
 * @param {string} corpoHtml
 * @returns {{plots: number, svgs: number, plotWarnings: string[]}}
 */
export function contagensDoCorpo(corpoHtml) {
  const texto = String(corpoHtml || '');
  const plots = (texto.match(/class="plot-figure"/g) || []).length;
  const totalSvg = (texto.match(/<svg[\s>]/gi) || []).length;
  /** @type {string[]} */
  const plotWarnings = [];
  for (const bloco of texto.matchAll(/<div class="plot-warning"[^>]*>([\s\S]*?)<\/div>/g)) {
    const limpo = String(bloco[1] || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ').trim();
    if (limpo) plotWarnings.push(limpo);
  }
  return {plots, svgs: Math.max(0, totalSvg - plots), plotWarnings};
}

/**
 * Nomes de elementos e atributos de segurança de um HTML (`namesOf` fiel de
 * `figure-page.mjs`): elementos como `<nome>`, atributos de evento ou de
 * endereço como `@nome`, um por ocorrência. Com DOM, lê a árvore parseada;
 * sem DOM (teste Node), varre o texto com a mesma regra de nomes.
 * @param {string} html
 * @param {Document | null} [documento]
 * @returns {string[]}
 */
export function nomesDeHtml(html, documento = null) {
  const doc = documento || (typeof document !== 'undefined' ? document : null);
  if (doc && typeof doc.implementation?.createHTMLDocument === 'function') {
    const parsed = doc.implementation.createHTMLDocument('').createElement('body');
    parsed.innerHTML = html;
    /** @type {string[]} */
    const nomes = [];
    // @ts-ignore querySelectorAll devolve NodeList no DOM real.
    for (const node of parsed.querySelectorAll('*')) {
      nomes.push(`<${node.localName}>`);
      for (const atributo of node.attributes || []) {
        if (/^on/i.test(atributo.name) || /href$/i.test(atributo.name)) nomes.push(`@${atributo.name.toLowerCase()}`);
      }
    }
    return nomes;
  }
  /** @type {string[]} */
  const nomes = [];
  for (const match of String(html).matchAll(/<([a-zA-Z][\w:.-]*)((?:\s[^>]*)?)>/g)) {
    nomes.push(`<${match[1].toLowerCase()}>`);
    for (const atributo of String(match[2] || '').matchAll(/([\w:.-]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'`=<>]+))?/g)) {
      const nome = atributo[1].toLowerCase();
      if (/^on/.test(nome) || /href$/.test(nome)) nomes.push(`@${nome}`);
    }
  }
  return nomes;
}

/**
 * Avisos da figura como a página fiel os compõe (`figure-page.mjs:37-43`):
 * avisos da cerca, linha em branco e rótulo empilhado (só no SVG), nomes
 * de sobreposição. O texto do que o sanitizador tirou vai à parte (`removed`),
 * como no host.
 * @param {{kind: 'plot' | 'svg', source: string, corpoHtml: string,
 *   infoDocumento: {plotWarnings: string[], overlaps: string[]},
 *   ajudantes: {blankLineWarning: (fonte: string) => string, stackedTextWarning: (fonte: string) => string, removedNames: (antes: string[], depois: string[]) => string[]},
 *   documento?: Document | null}} entrada
 * @returns {{warnings: string[], removed: string[]}}
 */
export function montarAvisosFigura({kind, source, corpoHtml, infoDocumento, ajudantes, documento = null}) {
  const warnings = [...(infoDocumento.plotWarnings || [])];
  if (kind === 'svg') {
    const linhaEmBranco = ajudantes.blankLineWarning(source);
    if (linhaEmBranco) warnings.push(linhaEmBranco);
    const empilhado = ajudantes.stackedTextWarning(source);
    if (empilhado) warnings.push(empilhado);
  }
  for (const nota of infoDocumento.overlaps || []) warnings.push(nota);
  const removed = kind === 'svg'
    ? ajudantes.removedNames(nomesDeHtml(source, documento), nomesDeHtml(corpoHtml, documento))
    : [];
  return {warnings, removed};
}
