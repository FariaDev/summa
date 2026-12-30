// @ts-check
/* Correções do bloco pre/código/KaTeX da mesa do tutor (fatia
   tutor-pre-mono) que só valem no WebKit (WKWebView no macOS, WebKitGTK no
   Linux): no Windows o porte roda em WebView2 (Chromium, o mesmo motor da
   fiel) e os overrides não podem entrar. O gate é pela plataforma resolvida
   (`plataformaAtual()` de shim-boot.mjs → `resolverPlataforma`). */
import {absolutizarUrlsFonte} from './apoio-shim.mjs';

/**
 * Diz se a plataforma usa o motor WebKit que precisa dos overrides de
 * pré/código/KaTeX: `win32` fica fora (WebView2/Chromium).
 * @param {string} plataforma resultado de `plataformaAtual()` (`darwin`, `linux` ou `win32`)
 * @returns {boolean} `true` em darwin/linux; `false` em win32
 */
export function plataformaUsaCorrecoesWebKit(plataforma) {
  if (typeof plataforma !== 'string' || plataforma.trim() === '') {
    throw new Error(`plataforma=${JSON.stringify(plataforma)}; esperado 'darwin', 'linux' ou 'win32'`);
  }
  return plataforma !== 'win32';
}

/**
 * Face 600 do IBM Plex Mono: o fonts.css da fiel declara 400 Regular e 500
 * Medium; `[data-hl=kw]` pede 600. No Chromium da fiel o 600 usa a Medium
 * com negrito sintético sem mudar o avanço (45px em `const`); no WebKit o
 * negrito sintético alarga o avanço para 47,083px. Declarar a face 600 com
 * a mesma Medium remove a síntese e o avanço volta aos 45px medidos na
 * fiel; a espessura do traço é ajustada em `aplicarEstiloPreMono`.
 * @param {Document} documento
 * @param {(metodo: string, detalhe?: unknown) => void} registrarReal
 */
export function aplicarFonteMonoPeso600(documento, registrarReal = () => {}) {
  if (!documento || !documento.head) return;
  if (documento.getElementById('shim-fonte-mono-600')) return;
  let regra = '';
  for (const folha of Array.from(documento.styleSheets || [])) {
    let regras = [];
    try { regras = Array.from(folha.cssRules || []); } catch { continue; }
    for (const item of regras) {
      if (typeof CSSFontFaceRule === 'undefined' || !(item instanceof CSSFontFaceRule)) continue;
      const familia = String(item.style.getPropertyValue('font-family')).replace(/["']/g, '').trim();
      if (familia.toLowerCase() !== 'ibm plex mono') continue;
      if (String(item.style.getPropertyValue('font-weight')).trim() !== '500') continue;
      const src = absolutizarUrlsFonte(item.style.getPropertyValue('src'), String(folha.href || ''));
      regra = `@font-face{font-family:"IBM Plex Mono";src:${src};font-weight:600;font-style:normal;font-display:swap}`;
      break;
    }
    if (regra) break;
  }
  if (!regra) {
    registrarReal('fonteMono600', 'face 500 do IBM Plex Mono não achada nas folhas; nada aplicado');
    return;
  }
  const estilo = documento.createElement('style');
  estilo.id = 'shim-fonte-mono-600';
  estilo.textContent = regra;
  documento.head.appendChild(estilo);
  registrarReal('fonteMono600', 'face 600 do IBM Plex Mono declarada com a fonte Medium');
}

/**
 * Deriva a altura de linha usada pela fiel (Blink) para o bloco `pre` a
 * partir das métricas das duas fontes do line box e do line-height
 * computado da fiel (`.message pre`/`.codeblock pre`: 1.55, 23,25px a
 * 15px). O strut do `pre` é Menlo (monospace padrão do Chromium no macOS)
 * e o `code` filho é IBM Plex Mono; cada caixa recebe o mesmo
 * meio-leading `(L - (A + D)) / 2` e as duas dividem a linha de base.
 * A união vertical mede `L + |Δ_plex - Δ_menlo| / 2`, com `Δ = A - D`
 * das métricas que o motor reporta em `fontBoundingBoxAscent/Descent`
 * (inteiros em px, iguais em Blink e WebKit): Menlo 14/4 (Δ 10), Plex
 * Mono 15/4 (Δ 11) a 15px → 23,25 + |11 - 10| / 2 = 23,75px.
 * @param {number} linhaComputadaPx line-height computado da fiel em px
 * @param {{ascent: number, descent: number}} metricasMenlo métricas do strut
 * @param {{ascent: number, descent: number}} metricasPlex métricas do código
 * @returns {number} altura de linha usada pela fiel, em px
 */
export function derivarLinhaPre(linhaComputadaPx, metricasMenlo, metricasPlex) {
  if (!Number.isFinite(linhaComputadaPx) || linhaComputadaPx <= 0) {
    throw new Error(`linhaComputadaPx=${JSON.stringify(linhaComputadaPx)}; esperado número > 0 em px`);
  }
  const validarMetrica = (/** @type {string} */ nome, /** @type {any} */ metrica) => {
    const ascent = metrica && metrica.ascent;
    const descent = metrica && metrica.descent;
    if (!Number.isFinite(ascent) || !Number.isFinite(descent) || ascent <= 0 || descent < 0) {
      throw new Error(`${nome}=${JSON.stringify(metrica)}; esperado {ascent > 0, descent >= 0} finitos em px`);
    }
    return ascent - descent;
  };
  const deltaMenlo = validarMetrica('metricasMenlo', metricasMenlo);
  const deltaPlex = validarMetrica('metricasPlex', metricasPlex);
  const usada = linhaComputadaPx + Math.abs(deltaPlex - deltaMenlo) / 2;
  return Math.round(usada * 10000) / 10000;
}

/**
 * Lê na própria folha da fiel (sem override ainda) o font-size e o
 * line-height computados de um `pre` dentro de `.message`: assim a
 * derivação acompanha os degraus de leitura (`--reading-code-size`).
 * @param {Document} documento
 * @returns {{tamanhoFontePx: number, linhaComputadaPx: number}}
 */
function lerLinhaComputadaFielPre(documento) {
  const corpo = documento.body || documento.documentElement;
  if (!corpo || typeof corpo.appendChild !== 'function') {
    throw new Error('documento sem body/documentElement; esperado corpo para a sonda de line-height do pre');
  }
  const caixa = documento.createElement('div');
  caixa.className = 'message';
  caixa.style.cssText = 'position:fixed;left:-9999px;top:0;visibility:hidden;pointer-events:none;';
  const probe = documento.createElement('pre');
  caixa.appendChild(probe);
  corpo.appendChild(caixa);
  try {
    const vista = documento.defaultView || (typeof window !== 'undefined' ? window : null);
    if (!vista || typeof vista.getComputedStyle !== 'function') {
      throw new Error('documento sem getComputedStyle; esperado janela para ler font-size/line-height do pre');
    }
    const estilo = vista.getComputedStyle(probe);
    const tamanhoFontePx = Number.parseFloat(estilo.fontSize);
    const linhaComputadaPx = Number.parseFloat(estilo.lineHeight);
    if (!Number.isFinite(tamanhoFontePx) || tamanhoFontePx <= 0) {
      throw new Error(`font-size=${JSON.stringify(estilo.fontSize)}; esperado px positivo no pre da fiel`);
    }
    if (!Number.isFinite(linhaComputadaPx) || linhaComputadaPx <= 0) {
      throw new Error(`line-height=${JSON.stringify(estilo.lineHeight)}; esperado px positivo no pre da fiel`);
    }
    return {tamanhoFontePx, linhaComputadaPx};
  } finally {
    if (typeof caixa.remove === 'function') caixa.remove();
    else corpo.removeChild(caixa);
  }
}

/**
 * Mede no motor as métricas de linha das duas fontes do `pre` da fiel no
 * tamanho corrente: espera a IBM Plex Mono carregar (`document.fonts`)
 * para não medir a fonte de fallback e usa o canvas do próprio WebKit,
 * cujo `fontBoundingBoxAscent/Descent` arredondado (14/4 e 15/4 a 15px)
 * é o mesmo que o Blink usa no line box.
 * @param {Document} documento
 * @param {number} tamanhoFontePx
 * @returns {Promise<{menlo: {ascent: number, descent: number}, plex: {ascent: number, descent: number}}>}
 */
async function medirMetricasFontesPre(documento, tamanhoFontePx) {
  const fontes = documento.fonts;
  if (!fontes || typeof fontes.load !== 'function') {
    throw new Error('document.fonts ausente; esperado FontFaceSet para carregar a IBM Plex Mono antes de medir');
  }
  const carregadas = await fontes.load(`400 ${tamanhoFontePx}px "IBM Plex Mono"`);
  if (!Array.isArray(carregadas) || carregadas.length === 0) {
    throw new Error(`document.fonts.load("400 ${tamanhoFontePx}px \\"IBM Plex Mono\\"") devolveu ${JSON.stringify(carregadas)}; esperado ao menos uma face da IBM Plex Mono`);
  }
  const canvas = documento.createElement('canvas');
  const contexto = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!contexto) {
    throw new Error('canvas 2d indisponível no documento; esperado getContext("2d") para medir as métricas das fontes');
  }
  const medir = (/** @type {string} */ familia, /** @type {string} */ rotulo) => {
    contexto.font = `400 ${tamanhoFontePx}px ${familia}`;
    const medida = contexto.measureText('const');
    const ascent = medida && medida.fontBoundingBoxAscent;
    const descent = medida && medida.fontBoundingBoxDescent;
    if (!Number.isFinite(ascent) || !Number.isFinite(descent)) {
      throw new Error(`métricas de ${rotulo} em ${tamanhoFontePx}px=${JSON.stringify({ascent, descent})}; esperado fontBoundingBoxAscent/Descent finitos`);
    }
    return {ascent, descent};
  };
  return {
    menlo: medir('Menlo', 'Menlo'),
    plex: medir('"IBM Plex Mono"', 'IBM Plex Mono'),
  };
}

/**
 * Lê a sonda da fiel sem o override de line-height do próprio shim: no boot
 * o `<style>` ainda não existe, e numa troca de degrau em sessão limpar o
 * `<style>` garante que a sonda (um `pre` nu, sem `<code>` filho) leia a
 * folha da fiel mesmo que o seletor do shim volte a alcançá-la.
 * @param {Document} documento
 * @returns {{tamanhoFontePx: number, linhaComputadaPx: number}}
 */
function lerLinhaFielPreSemOverride(documento) {
  const estiloShim = documento.getElementById('shim-pre-mono');
  const regrasAtuais = estiloShim ? estiloShim.textContent : '';
  if (estiloShim) estiloShim.textContent = '';
  try {
    return lerLinhaComputadaFielPre(documento);
  } finally {
    if (estiloShim) estiloShim.textContent = regrasAtuais;
  }
}

/**
 * Compensação do floor de line-height do WebKitGTK (Linux):
 * `pre` mantém o line-height computado da fiel, `pre code` recebe o inteiro
 * arredondado da linha usada (`23.75 -> 24`), e o padding vertical do `pre`
 * compensa a diferença (`23.75 - 24 = -0.25px`) para que 2 linhas fechem 71,5px.
 * @param {number} linhaComputadaPx
 * @param {number} linhaUsadaPx
 * @returns {{linhaComputadaPx: number, linhaInteiraPx: number, deltaPaddingPx: number}}
 */
export function derivarAjustePreWebKitGtk(linhaComputadaPx, linhaUsadaPx) {
  if (!Number.isFinite(linhaComputadaPx) || linhaComputadaPx <= 0) {
    throw new Error(`derivarAjustePreWebKitGtk: linhaComputadaPx=${linhaComputadaPx}; esperado número > 0 em px`);
  }
  if (!Number.isFinite(linhaUsadaPx) || linhaUsadaPx <= 0) {
    throw new Error(`derivarAjustePreWebKitGtk: linhaUsadaPx=${linhaUsadaPx}; esperado número > 0 em px`);
  }
  const arredondar4 = (valor) => Math.round(valor * 10000) / 10000;
  const linhaInteiraPx = Math.round(linhaUsadaPx);
  const deltaPaddingPx = arredondar4(linhaUsadaPx - linhaInteiraPx);
  return {
    linhaComputadaPx: arredondar4(linhaComputadaPx),
    linhaInteiraPx,
    deltaPaddingPx,
  };
}

/**
 * Deriva a linha do pre no estado corrente do documento: a única dona da
 * conta é `derivarLinhaPre`, alimentada pela sonda da fiel e pelas métricas
 * do motor no font-size vigente (os degraus mudam o font-size em sessão).
 * No Linux (WebKitGTK) devolve também `linhaComputadaPx` para a compensação
 * do floor inteiro em `pre code`/padding; no macOS devolve só `linhaUsadaPx`.
 * @param {Document} documento
 * @param {string} plataforma
 * @returns {Promise<{linhaUsadaPx: number, linhaComputadaPx?: number}>}
 */
async function derivarLinhaPreDoDocumento(documento, plataforma) {
  const {tamanhoFontePx, linhaComputadaPx} = lerLinhaFielPreSemOverride(documento);
  const metricas = await medirMetricasFontesPre(documento, tamanhoFontePx);
  const linhaUsadaPx = derivarLinhaPre(linhaComputadaPx, metricas.menlo, metricas.plex);
  if (plataforma !== 'linux') return {linhaUsadaPx};
  return {linhaUsadaPx, linhaComputadaPx};
}

/**
 * Monta o texto do `<style>` de pre/kw para a linha derivada (ou o resto do
 * override sem linha, quando a derivação falha). O seletor restrito cobre só
 * `pre` com `<code>` filho e `.codeblock pre` (`pre.note-content` sem `<code>`
 * fica fora); no Linux compensa o floor do WebKitGTK em `pre > code`.
 * @param {string} plataforma
 * @param {{linhaUsadaPx: number, linhaComputadaPx?: number}|null} derivacao
 * @returns {string}
 */
function montarRegrasPreMono(plataforma, derivacao) {
  const kw = '.message [data-hl="kw"]{-webkit-text-stroke:0.5px currentColor}';
  if (!derivacao) return '.message pre:has(> code),.message .codeblock pre{font-family:var(--font-mono)}' + kw;
  if (plataforma !== 'linux') {
    return `.message pre:has(> code),.message .codeblock pre{font-family:var(--font-mono);line-height:${derivacao.linhaUsadaPx}px}` + kw;
  }
  const ajuste = derivarAjustePreWebKitGtk(/** @type {number} */ (derivacao.linhaComputadaPx), derivacao.linhaUsadaPx);
  const sinal = ajuste.deltaPaddingPx < 0 ? '-' : '+';
  const modulo = Math.abs(ajuste.deltaPaddingPx);
  const padding = ajuste.deltaPaddingPx === 0
    ? ''
    : `;padding-top:calc(var(--space-5) ${sinal} ${modulo}px);padding-bottom:calc(var(--space-5) ${sinal} ${modulo}px)`;
  return `.message pre:has(> code),.message .codeblock pre{font-family:var(--font-mono);line-height:${ajuste.linhaComputadaPx}px${padding}}`
    + `.message pre:has(> code) code{line-height:${ajuste.linhaInteiraPx}px}`
    + kw;
}

/**
 * @param {string} plataforma
 * @param {{linhaUsadaPx: number, linhaComputadaPx?: number}|null} derivacao
 * @param {string} verbo 'aplicado' no boot, 'atualizado' na troca de degrau
 * @returns {string}
 */
function textoLogPreMono(plataforma, derivacao, verbo) {
  if (!derivacao) {
    return `override de pre/código ${verbo} sem derivação de linha (pre Plex Mono; kw text-stroke 0,5px; sem paddings KaTeX)`;
  }
  if (plataforma !== 'linux') {
    return `override de pre/código ${verbo} (pre Plex Mono/${derivacao.linhaUsadaPx}px derivado; kw text-stroke 0,5px; sem paddings KaTeX)`;
  }
  const ajuste = derivarAjustePreWebKitGtk(/** @type {number} */ (derivacao.linhaComputadaPx), derivacao.linhaUsadaPx);
  return `override de pre/código ${verbo} (pre Plex Mono/${ajuste.linhaComputadaPx}px da fiel; code ${ajuste.linhaInteiraPx}px inteiro WebKitGTK; padding ${ajuste.deltaPaddingPx}px; kw text-stroke 0,5px; sem paddings KaTeX)`;
}

/**
 * @param {unknown} erro
 * @param {(metodo: string, detalhe?: unknown) => void} registrarReal
 */
function registrarFalhaDerivacaoPreMono(erro, registrarReal) {
  registrarReal('preMono', `derivação da linha do pre falhou: ${String(erro && erro.message || erro)}`);
}

/**
 * @param {Document} documento
 * @param {string} plataforma
 * @param {{linhaUsadaPx: number, linhaComputadaPx?: number}|null} derivacao
 * @param {(metodo: string, detalhe?: unknown) => void} registrarReal
 */
function gravarRegrasAtualizadasPreMono(documento, plataforma, derivacao, registrarReal) {
  const estilo = documento.getElementById('shim-pre-mono');
  if (!estilo) return;
  estilo.textContent = montarRegrasPreMono(plataforma, derivacao);
  registrarReal('preMono', textoLogPreMono(plataforma, derivacao, 'atualizado'));
}

/**
 * Acompanha `data-reading-size`/`data-code-size` em `<html>`: na fiel a
 * linha muda por CSS puro (`font-size:var(--reading-code-size)` com
 * `line-height:1.55` sem unidade), então cada troca re-deriva pelo mesmo
 * dono. Só a última geração grava (corrida entre `document.fonts.load` de
 * trocas seguidas).
 * @param {Document} documento
 * @param {string} plataforma
 * @param {(metodo: string, detalhe?: unknown) => void} registrarReal
 */
function instalarObservadorTamanhoPre(documento, plataforma, registrarReal) {
  const janela = documento.defaultView || (typeof window !== 'undefined' ? window : null);
  const Observador = (janela && janela.MutationObserver) || (typeof MutationObserver === 'function' ? MutationObserver : null);
  const raiz = documento.documentElement;
  if (typeof Observador !== 'function' || !raiz || typeof raiz !== 'object') return;
  let geracao = 0;
  const recalcular = async () => {
    const vigente = ++geracao;
    let derivacao = null;
    try {
      derivacao = await derivarLinhaPreDoDocumento(documento, plataforma);
    } catch (erro) {
      if (vigente !== geracao) return;
      registrarFalhaDerivacaoPreMono(erro, registrarReal);
      gravarRegrasAtualizadasPreMono(documento, plataforma, null, registrarReal);
      return;
    }
    if (vigente === geracao) gravarRegrasAtualizadasPreMono(documento, plataforma, derivacao, registrarReal);
  };
  const observador = new Observador(() => { void recalcular(); });
  observador.observe(raiz, {attributes: true, attributeFilter: ['data-reading-size', 'data-code-size']});
  /* O tutor em tela cheia tem outro tamanho de letra. */
  janela?.addEventListener?.('desk-chat-full-changed', () => { void recalcular(); });
}

/**
 * Overrides do bloco pre/código/KaTeX medidos no par travado (fiel 1.5.3 ×
 * porte, claro e escuro):
 *  - `pre`: a fiel deixa o `pre` com o `monospace` padrão do Chromium
 *    (Menlo no macOS) como strut e o `code` filho com a IBM Plex Mono,
 *    ambos com line-height 1.55; a linha usada nasce da união das duas
 *    caixas no line box do Blink e é derivada em `derivarLinhaPre` a
 *    partir do line-height computado da fiel e das métricas medidas no
 *    motor (sem número fixo). Fixar a família Plex Mono no `pre` iguala
 *    strut e `code` e declarar o line-height derivado reproduz a caixa
 *    de 71,5px e o passo de 23,75px da fiel a 15px.
 *  - token `[data-hl=kw]`: a face 600 com a Medium (sem negrito sintético)
 *    devolve o avanço de 45px, mas fica mais fina que a fiel (o Chromium
 *    sintetiza negrito sobre a Medium). `-webkit-text-stroke:0.5px`
 *    (medido em área de tinta e largura média do traço: 758,7px²/4,43px
 *    contra 757px²/4,37px da fiel em WKWebView) devolve a espessura sem
 *    mudar o avanço.
 *  - KaTeX: os paddings fracionários de 0,296875px/0,1015625px foram
 *    removidos na rodada 2; sem eles o resíduo máximo do KaTeX é 0,2734px
 *    e a cascata até o bloco de código é 0,4453px (≤ 1px), dentro do
 *    critério de 2px do Duet.
 * @param {Document} documento
 * @param {string} plataforma
 * @param {(metodo: string, detalhe?: unknown) => void} registrarReal
 */
export async function aplicarEstiloPreMono(documento, plataforma, registrarReal = () => {}) {
  if (!documento || !documento.head) return;
  if (documento.getElementById('shim-pre-mono')) return;
  let derivacao = null;
  try {
    derivacao = await derivarLinhaPreDoDocumento(documento, plataforma);
  } catch (erro) {
    registrarFalhaDerivacaoPreMono(erro, registrarReal);
  }
  if (documento.getElementById('shim-pre-mono')) return;
  const estilo = documento.createElement('style');
  estilo.id = 'shim-pre-mono';
  estilo.textContent = montarRegrasPreMono(plataforma, derivacao);
  documento.head.appendChild(estilo);
  registrarReal('preMono', textoLogPreMono(plataforma, derivacao, 'aplicado'));
  instalarObservadorTamanhoPre(documento, plataforma, registrarReal);
}

/**
 * Aplica as correções de pré/código/KaTeX só quando a plataforma pede WebKit:
 * em `win32` (WebView2/Chromium) nenhum `<style>` é inserido.
 * @param {Document} documento
 * @param {string} plataforma resultado de `plataformaAtual()`
 * @param {(metodo: string, detalhe?: unknown) => void} registrarReal
 * @returns {Promise<boolean>} `true` se aplicou; `false` quando pulado pela plataforma
 */
export async function aplicarCorrecoesPreMonoWebKit(documento, plataforma, registrarReal = () => {}) {
  if (!plataformaUsaCorrecoesWebKit(plataforma)) return false;
  aplicarFonteMonoPeso600(documento, registrarReal);
  await aplicarEstiloPreMono(documento, plataforma, registrarReal);
  return true;
}
