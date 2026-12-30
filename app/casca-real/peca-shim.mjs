// @ts-check
/* Runtime de peças do tutor (B.11 fatia 12, DECISÃO nº 7): porta de
   `desk/activity-store.cjs` (normalizePeca), `desk/activity-piece.cjs`
   (pickPiecePayload/pickPieceViewPayload/hashOf), do miolo de
   `desk/activity-preview.cjs` (checkPiece/inspectPiece) e de
   `desk/activity-document.cjs` (roteiroBody) sobre o kit vendorizado
   (`src/quadro/kit-roteiro/`, byte-fiel). As fábricas do kit são puras
   (estruturas/gravar/inspecionar/medidas), então criar/ver peça executam o
   roteiro de verdade no executor, sem janela oculta: mesma gravação dupla,
   mesmos avisos e bloqueios da 1.5.3. A lib clássica do documento é a
   montagem fiel de `libRoteiro()` (fábricas por toString + núcleo Bend),
   embutida inline no documento em vez de servida por `mesa-activity://`
   (transporte do porte; o resultado visível é o mesmo). */

import {estruturas} from './src/quadro/kit-roteiro/estruturas.mjs';
import {gravador} from './src/quadro/kit-roteiro/gravar.mjs';
import {inspecionar} from './src/quadro/kit-roteiro/inspecionar.mjs';
import {palco} from './src/quadro/kit-roteiro/palco.mjs';
import {pergunta} from './src/quadro/kit-roteiro/pergunta.mjs';
import {transporte} from './src/quadro/kit-roteiro/transporte.mjs';
import {QUADRO_CORE_TEXTO, CSS_ROTEIRO, TEXTOS_ROTEIRO_PT, TEXTOS_ROTEIRO_EN} from './peca-lib-gerada.mjs';
import {sha256HexTexto, normalizarSpecAtividade, marcarErroCatalogo} from './cartao-atividades-shim.mjs';
import {descreverRecebido} from './figura-shim.mjs';
import {urlMesaActivity} from './protocolo-custom.mjs';

const MAX_TITULO_PECA = 160;
const MAX_ROTEIRO_PECA = 32768;

/* Textos dos catálogos fiéis (`desk/src/locales/{pt-BR,en}.json:646,655-656`):
   `err.activity.field`, `err.activity.pieceRecording` e `err.activity.pieceBlocked`. */
const TEXTOS_ERRO_PECA = {
  'pt-BR': {
    field: 'Atividade: {field} recebeu {received}; esperado {expected}.',
    pieceRecording: 'A peça retornou {received}; esperadas duas gravações idênticas de 1 a 400 passos.',
    pieceBlocked: 'A peça não foi publicada por aviso bloqueante: {reasons}',
  },
  en: {
    field: 'Activity: {field} received {received}; expected {expected}.',
    pieceRecording: 'The piece returned {received}; expected two identical recordings with 1 to 400 steps.',
    pieceBlocked: 'The piece was not published due to a blocking warning: {reasons}',
  },
};

/** @param {string} idioma @param {'field'|'pieceRecording'|'pieceBlocked'} chave @param {Record<string, unknown>} [variaveis] @returns {string} */
export function mensagemErroPeca(idioma, chave, variaveis = {}) {
  const tabela = TEXTOS_ERRO_PECA[idioma === 'en' ? 'en' : 'pt-BR'];
  return tabela[chave].replace(/\{(\w+)\}/g, (_marca, nome) => String(variaveis[nome] ?? `{${nome}}`));
}

/** `ActivityStoreError` fiel (`desk/activity-store.cjs:59-66`). */
function erroAtividadePeca(codigo, mensagem) {
  const erro = new Error(mensagem);
  erro.name = 'ActivityStoreError';
  // @ts-ignore campo de erro do store fiel
  erro.code = codigo;
  // @ts-ignore campo de erro do store fiel
  erro.details = null;
  return erro;
}

/** Mensagem fiel de campo inválido (`err.activity.field`). */
function erroCampoPeca(campo, valor, esperado, codigo = 'BAD_SPEC', idioma = 'pt-BR') {
  const variaveis = {field: campo, received: descreverRecebido(valor), expected: esperado};
  return marcarErroCatalogo(
    erroAtividadePeca(codigo, mensagemErroPeca(idioma, 'field', variaveis)),
    'field',
    variaveis,
  );
}

/** Erro de catálogo da peça com chave/argumentos guardados para o boundary do
 *  tutor (`activity-bridge.cjs:341`; `language-host.cjs:48`). */
export function erroMensagemPeca(idioma, chave, variaveis = {}) {
  return marcarErroCatalogo(new Error(mensagemErroPeca(idioma, chave, variaveis)), chave, variaveis);
}

/** `invalidValue` fiel (`desk/src/error-detail.mjs:64-66`): texto pt-BR, sem ponto final. */
function valorInvalidoPeca(campo, valor, esperado) {
  return `${campo} inválido: recebido ${descreverRecebido(valor)}; esperado ${esperado}`;
}

const ehObjetoPeca = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && [Object.prototype, null].includes(Object.getPrototypeOf(v));

/** Texto obrigatório com o teto e o formato do host (`requireString`). */
function textoPeca(valor, campo, max, {allowEmpty = false, idioma = 'pt-BR'} = {}) {
  const esperado = `string(${allowEmpty ? 0 : 1}..${max})`;
  if (typeof valor !== 'string' || valor.length > max || (!allowEmpty && valor.trim() === '')) {
    throw erroCampoPeca(campo, valor, esperado, 'BAD_SPEC', idioma);
  }
  return valor;
}

/**
 * Porta de `revisedPieceState` (`desk/activity-store.cjs:242-255`) com o
 * `revisePiece` do núcleo (`quadroview.core.js`): na revisão de peça o passo
 * salvo é limitado ao total de passos da peça nova e as entradas ficam só as
 * que a peça nova declara; kit diferente zera passo e entradas.
 * @param {{values?: {passo?: unknown, entradas?: unknown}} | null | undefined} estado
 * @param {{kit: string, entradas: Record<string, unknown>}} pecaAnterior
 * @param {{kit: string, entradas: Record<string, unknown>}} pecaNova
 * @param {number} total
 * @returns {{values: {passo: number, entradas: Record<string, string>}}}
 */
export function revisarEstadoPeca(estado, pecaAnterior, pecaNova, total) {
  const valores = estado && typeof estado === 'object' ? /** @type {any} */ (estado).values : null;
  const passo = Number.isSafeInteger(valores?.passo) ? valores.passo : 0;
  if (pecaAnterior?.kit !== pecaNova?.kit) return {values: {passo: 0, entradas: {}}};
  const limite = total < 1 ? 0 : total - 1;
  const passoRevisado = passo < 0 ? 0 : (passo < limite ? passo : limite);
  const nomes = new Set(Object.keys(pecaNova?.entradas || {}));
  const entradas = {};
  const brutas = ehObjetoPeca(valores?.entradas) ? valores.entradas : {};
  for (const [nome, valor] of Object.entries(brutas)) {
    if (!nomes.has(nome)) continue;
    if (typeof valor !== 'string' || valor.length > 512) continue;
    entradas[nome] = valor;
  }
  return {values: {passo: passoRevisado, entradas}};
}

/** Porta 1:1 de `normalizePeca` (activity-store.cjs:88-114). */
export function normalizarPeca(bruto, idioma = 'pt-BR') {
  if (!ehObjetoPeca(bruto)) throw erroCampoPeca('peca', bruto, 'object', 'BAD_SPEC', idioma);
  if (bruto.kit !== 'roteiro') throw erroCampoPeca('peca.kit', bruto.kit, `'roteiro'`, 'BAD_SPEC', idioma);
  if (!Array.isArray(bruto.codigo) || bruto.codigo.length < 1 || bruto.codigo.length > 400) {
    throw erroCampoPeca('peca.codigo', bruto.codigo, 'string[1..400]', 'BAD_SPEC', idioma);
  }
  if (!ehObjetoPeca(bruto.entradas) || Object.keys(bruto.entradas).length > 16) {
    throw erroCampoPeca('peca.entradas', bruto.entradas, '{[name]: {valor: string, rotulo: string}} (0..16)', 'BAD_SPEC', idioma);
  }
  const entradas = Object.fromEntries(Object.entries(bruto.entradas).map(([nome, entrada]) => {
    if (!nome.trim() || nome.length > 80) throw erroCampoPeca('peca.entradas', nome, 'key(1..80)', 'BAD_SPEC', idioma);
    if (!ehObjetoPeca(entrada)) throw erroCampoPeca(`peca.entradas.${nome}`, entrada, '{valor: string, rotulo: string}', 'BAD_SPEC', idioma);
    return [nome, {
      valor: textoPeca(entrada.valor, `peca.entradas.${nome}.valor`, 512, {allowEmpty: true, idioma}),
      rotulo: textoPeca(entrada.rotulo, `peca.entradas.${nome}.rotulo`, 80, {idioma}),
    }];
  }));
  return {
    kit: 'roteiro',
    titulo: textoPeca(bruto.titulo, 'peca.titulo', MAX_TITULO_PECA, {idioma}),
    arquivo: textoPeca(bruto.arquivo, 'peca.arquivo', MAX_TITULO_PECA, {idioma}),
    linguagem: textoPeca(bruto.linguagem, 'peca.linguagem', 80, {idioma}),
    codigo: Array.from(bruto.codigo, (linha, indice) => textoPeca(linha, `peca.codigo[${indice}]`, 512, {allowEmpty: true, idioma})),
    entradas,
    roteiro: textoPeca(bruto.roteiro, 'peca.roteiro', MAX_ROTEIRO_PECA, {idioma}),
  };
}

/** Id seguro de atividade (`isSafeId` fiel). */
export const idAtividadeSeguro = (v) => typeof v === 'string' && /^act-[a-z0-9][a-z0-9-]{2,63}$/.test(v);

/** Erro `MISSING` do `viewPiece` por `pecaId` (`desk/activity-host.cjs:204,206`). */
export function erroPecaIdAusente(pecaId) {
  return erroAtividadePeca('MISSING', valorInvalidoPeca('pecaId', pecaId, 'peça do Quadro nesta conversa'));
}

/** Recusa entradas não declaradas pela peça (`viewPiece`, `desk/activity-host.cjs:209-211`). */
export function validarEntradasVerPeca(spec, entradas) {
  const declaradas = spec?.peca?.entradas && typeof spec.peca.entradas === 'object' ? spec.peca.entradas : {};
  const desconhecidas = Object.keys(entradas || {}).filter((chave) => !Object.hasOwn(declaradas, chave));
  if (desconhecidas.length) {
    throw erroAtividadePeca('BAD_INPUT', valorInvalidoPeca(
      'entradas', desconhecidas[0], Object.keys(declaradas).join(' | ') || 'sem entradas',
    ));
  }
}

/**
 * Porta de `pickPiecePayload` (`activity-piece.cjs:16-26`): o spec sai de
 * `normalizeSpec` (`normalizarSpecAtividade`): title/objective com trim,
 * ordem title→objective→alternativeMarkdown→peca e teto total de 64 KiB.
 * @param {any} bruto @returns {{spec: any, toolCallId: string, callRef: string, paramsHash: string, activityId: string}}
 */
export function montarPayloadPeca(bruto, idioma = 'pt-BR') {
  const activityId = bruto?.pecaId ?? '';
  if (activityId !== '' && !idAtividadeSeguro(activityId)) {
    throw erroAtividadePeca('BAD_INPUT', valorInvalidoPeca('pecaId', activityId, 'act-[a-z0-9-]{3,64}'));
  }
  const spec = normalizarSpecAtividade({
    title: bruto?.titulo,
    objective: bruto?.titulo,
    alternativeMarkdown: bruto?.alternativeMarkdown,
    peca: bruto,
  }, idioma);
  const toolCallId = typeof bruto?.toolCallId === 'string' ? bruto.toolCallId.slice(0, 160) : '';
  const callRef = typeof bruto?.callRef === 'string' ? bruto.callRef.slice(0, 80) : '';
  const paramsHash = 'sha256:' + sha256HexTexto(`peca\n${JSON.stringify(spec)}\n${activityId}`);
  return {spec, toolCallId, callRef, paramsHash, activityId: String(activityId)};
}

/**
 * Porta de `pickPieceViewPayload` (activity-piece.cjs), com a mesma leitura
 * das entradas embutidas da definição inline.
 * @param {any} bruto
 */
export function montarPayloadVerPeca(bruto, idioma = 'pt-BR') {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) {
    throw erroAtividadePeca('BAD_INPUT', valorInvalidoPeca('ver_peca', bruto, 'objeto com pecaId ou peca'));
  }
  const inlineSource = bruto.peca && typeof bruto.peca === 'object' && !Array.isArray(bruto.peca)
    ? bruto.peca
    : (bruto.roteiro !== undefined || bruto.codigo !== undefined || bruto.titulo !== undefined ? bruto : null);
  const entradasBrutas = bruto.entradas;
  /** @type {Record<string, string>} */
  const entradas = {};
  const embutidasComoDefinicao = inlineSource === bruto && entradasBrutas && typeof entradasBrutas === 'object'
    && Object.values(entradasBrutas).some((v) => v && typeof v === 'object');
  if (entradasBrutas !== undefined && !embutidasComoDefinicao) {
    if (!entradasBrutas || typeof entradasBrutas !== 'object' || Array.isArray(entradasBrutas)) {
      throw erroAtividadePeca('BAD_INPUT', valorInvalidoPeca('entradas', entradasBrutas, 'objeto de strings'));
    }
    for (const [chave, valor] of Object.entries(entradasBrutas)) {
      if (typeof valor !== 'string' || valor.length > 512) {
        throw erroAtividadePeca('BAD_INPUT', valorInvalidoPeca(`entradas.${chave}`, valor, 'string de até 512 caracteres'));
      }
      entradas[chave] = valor;
    }
  }
  if (inlineSource) {
    /* `pickPieceViewPayload` fiel (`activity-piece.cjs:53-55`): o spec inline
       passa por `normalizeSpec` (ordem dos campos, trim de title/objective e
       teto total de 64 KiB). */
    const spec = normalizarSpecAtividade({
      title: inlineSource.titulo,
      objective: inlineSource.titulo,
      alternativeMarkdown: inlineSource.alternativeMarkdown || inlineSource.titulo || 'Peça',
      peca: inlineSource,
    }, idioma);
    return {
      pecaId: '', entradas, spec,
      theme: bruto.tema ?? bruto.theme, width: bruto.largura ?? bruto.width,
    };
  }
  const pecaId = typeof bruto.pecaId === 'string' ? bruto.pecaId.trim() : '';
  if (!idAtividadeSeguro(pecaId)) {
    throw erroAtividadePeca('BAD_INPUT', valorInvalidoPeca('pecaId', bruto.pecaId, 'act-[a-z0-9-]{3,64}'));
  }
  return {pecaId, spec: null, entradas, theme: bruto.tema ?? bruto.theme, width: bruto.largura ?? bruto.width};
}

/** Rótulos do kit no idioma (`textosRoteiro` fiel). */
export function textosRoteiroShim(idioma) {
  return {...(idioma === 'en' ? TEXTOS_ROTEIRO_EN : TEXTOS_ROTEIRO_PT)};
}

const escaparHtmlPeca = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const escaparScriptPeca = (v) => String(v).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\u0021--');

/** `jsonSize` fiel (activity-messages.mjs). */
function tamanhoJsonPeca(value) {
  try {
    const text = JSON.stringify(value);
    if (typeof text !== 'string') return Infinity;
    if (typeof TextEncoder === 'function') return new TextEncoder().encode(text).byteLength;
    return unescape(encodeURIComponent(text)).length;
  } catch {
    return Infinity;
  }
}

let libRoteiroCache = null;
/** A lib clássica do documento: fábricas do kit por toString + núcleo Bend. */
export function montarLibRoteiro() {
  if (libRoteiroCache) return libRoteiroCache;
  const exportDefault = /\bexport\s*\{\s*(\w+)\s+as default\s*\};\s*$/;
  if (!exportDefault.test(QUADRO_CORE_TEXTO)) throw new Error('quadroview.core.js: expected a default export');
  const nucleoClassico = QUADRO_CORE_TEXTO.replace(exportDefault, 'return $1;');
  const fabricas = [estruturas, gravador, inspecionar, palco, pergunta, transporte, tamanhoJsonPeca]
    .map((fabrica) => fabrica.toString()).join('\n');
  libRoteiroCache = `(() => {
  'use strict';
  ${fabricas}
  const core = (() => { ${nucleoClassico} })();
  window.summaQuadroRoteiro = (def, roteiro, textos) => {
    const elementos = estruturas(textos);
    const stage = palco();
    const gravar = gravador(elementos, stage.medidas, textos);
    transporte(document.getElementById('mesa-activity-root'), {...def, roteiro}, {
      gravar, palco: stage, inspecionar: inspecionar(gravar, stage.medirArvore, textos, elementos.mensagem),
      clampStep: core.clampStep, pergunta: pergunta(elementos.mensagem, core.askStep), textos, mensagem: elementos.mensagem, mesa: window.mesa,
      jsonSize: tamanhoJsonPeca, maxStateBytes: 16384
    });
  };
  /* Análise headless do executor (fatia 12): o CSP da casca bloqueia a
     avaliação de string da janela principal — como a janela oculta da
     fiel, a gravação dupla roda no documento sandboxado da atividade.
     Com pintar (captura da folha, activity-preview.cjs:182,201-209),
     pinta a folha com inspecionar.pintarFolha no próprio documento
     (transporte.mjs:213) e mede a altura pelo measure() do runtime
     (activity-page-script.mjs): body + margens e scrollHeight maior. */
  window.__summaAnalisarRoteiro = (def, entradas, pintar) => {
    const elementos = estruturas(def.textos);
    const stage = palco();
    const gravar = gravador(elementos, stage.medidas, def.textos);
    const inspetor = inspecionar(gravar, stage.medirArvore, def.textos, elementos.mensagem);
    const resultado = inspetor.analisar(def, entradas);
    if (pintar !== true) return resultado;
    const raiz = document.getElementById('mesa-activity-root');
    inspetor.pintarFolha(raiz, def, resultado, stage);
    const doc = document.documentElement;
    const body = document.body;
    let altura = 0;
    if (body) {
      const style = window.getComputedStyle(body);
      altura = body.getBoundingClientRect().height + (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0);
    }
    if (doc && doc.scrollHeight > doc.clientHeight) altura = Math.max(altura, doc.scrollHeight);
    altura = Math.ceil(altura);
    return {resultado, folhaHtml: raiz.innerHTML, folhaAltura: altura > 0 ? altura : 0};
  };
})();`;
  return libRoteiroCache;
}

/** Porta de `markupRoteiro` (documento.cjs). */
function marcarRoteiro(textos) {
  const t = textos; const esc = escaparHtmlPeca;
  return `<section class="qr" aria-labelledby="qr-titulo">
  <header class="qr-head"><h1 id="qr-titulo" data-r="titulo"></h1><small data-r="arquivo"></small></header>
  <div class="qr-transporte">
    <button type="button" data-r="play">${esc(t.rodar)}</button>
    <button type="button" data-r="prev" aria-label="${esc(t.anterior)}" title="${esc(t.anterior)}">←</button>
    <button type="button" data-r="next" aria-label="${esc(t.proximo)}" title="${esc(t.proximo)}">→</button>
    <div class="qr-scrub" data-r="scrub" role="slider" aria-valuemin="1" tabindex="0" aria-label="${esc(t.scrub)}"></div>
    <span class="qr-read" data-r="read"></span>
    <button type="button" class="qr-ask" data-r="ask">${esc(t.perguntar)}</button>
  </div>
  <div class="qr-grid">
    <div class="qr-code" data-r="code" aria-label="${esc(t.codigo)}"></div>
    <div class="qr-col">
      <svg class="qr-stage" data-r="stage" role="img"><g data-camada="0"></g><g data-camada="1"></g><g data-camada="2"></g></svg>
      <div class="qr-row">
        <div class="qr-pilha" data-r="pilha" hidden></div>
        <div class="qr-vars" data-r="vars"></div>
      </div>
      <p class="qr-nota" data-r="nota" aria-live="polite"></p>
      <div class="qr-entradas" data-r="entradas"><button type="button" data-primary data-r="fork">${esc(t.aplicar)}</button></div>
    </div>
  </div>
</section>`;
}

/** Porta de `roteiroBody`: marcação + lib + montagem com a definição do modelo. */
export function montarCorpoPeca(peca, idioma) {
  const textos = textosRoteiroShim(idioma);
  const {roteiro, ...definicao} = peca;
  const args = JSON.stringify(JSON.stringify(definicao));
  const mount = `window.summaQuadroRoteiro(JSON.parse(${args}), (\n${roteiro}\n), ${JSON.stringify(textos)});`;
  const abre = '<scr' + 'ipt>'; const fecha = '</scr' + 'ipt>';
  return `<div id="mesa-activity-root">${marcarRoteiro(textos)}</div>\n${abre}${escaparScriptPeca(montarLibRoteiro())}${fecha}\n${abre}${escaparScriptPeca(mount)}${fecha}`;
}

/**
 * Corpo do documento de análise headless: lib inline + corredor que grava o
 * roteiro duas vezes (literal, sem eval) e devolve o resultado por
 * postMessage. Espelho da janela oculta de `activity-preview.cjs` para
 * quando o CSP da casca bloqueia o `new Function` local.
 */
export function montarCorpoAnalisePeca(peca, entradasBrutas, idioma, opcoes = {}) {
  const abre = '<scr' + 'ipt>'; const fecha = '</scr' + 'ipt>';
  const {lib, corredor} = partesAnalisePeca(peca, entradasBrutas, idioma, opcoes);
  return `${abre}${escaparScriptPeca(lib)}${fecha}\n${abre}${escaparScriptPeca(corredor)}${fecha}`;
}

/**
 * Código JS cru da análise (lib + corredor, sem tags): no documento do
 * porte o `spec.html` entra por innerHTML (script não executa), então o
 * executor passa este código como `spec.js`, que o documento roda em
 * bloco de script próprio.
 * @param {any} peca @param {Record<string, string>} entradasBrutas @param {string} idioma
 * @param {{folha?: boolean}} [opcoes]
 */
export function montarCodigoAnalisePeca(peca, entradasBrutas, idioma, opcoes = {}) {
  const {lib, corredor} = partesAnalisePeca(peca, entradasBrutas, idioma, opcoes);
  return `${escaparScriptPeca(lib)}\n${escaparScriptPeca(corredor)}`;
}

/** @param {any} peca @param {Record<string, string>} entradasBrutas @param {string} idioma @param {{folha?: boolean}} [opcoes] */
function partesAnalisePeca(peca, entradasBrutas, idioma, opcoes = {}) {
  const textos = textosRoteiroShim(idioma);
  const valores = Object.fromEntries(Object.entries(peca.entradas || {}).map(([nome, entrada]) => [nome, entrada.valor]));
  for (const [nome, valor] of Object.entries(entradasBrutas || {})) valores[nome] = valor;
  const folha = opcoes.folha === true;
  const definicao = {
    kit: peca.kit, titulo: peca.titulo, arquivo: peca.arquivo, linguagem: peca.linguagem,
    codigo: peca.codigo, entradas: peca.entradas, textos,
  };
  const corredor = `try {
  var bruto = window.__summaAnalisarRoteiro({...${JSON.stringify(definicao)}, roteiro: (
${peca.roteiro}
)}, ${JSON.stringify(valores)}, ${folha ? 'true' : 'false'});
  var resultado = bruto && bruto.resultado ? bruto.resultado : bruto;
  var payload = {passos: resultado.passos, avisos: resultado.avisos, quadros: resultado.quadros, entradas: ${JSON.stringify(valores)}};
  ${folha ? "if (bruto && typeof bruto.folhaHtml === 'string') payload.folhaHtml = bruto.folhaHtml;" : ''}
  window.parent.postMessage({v: 1, type: 'peca-run-result', payload: payload}, '*');
} catch (erroAnalise) {
  window.parent.postMessage({v: 1, type: 'peca-run-result', payload: {erro: String((erroAnalise && erroAnalise.message) || erroAnalise)}}, '*');
}`;
  return {lib: montarLibRoteiro(), corredor};
}

/** A função do roteiro a partir do texto da peça (expressão, como no documento). */
function funcaoRoteiro(texto) {
  // eslint-disable-next-line no-new-func
  return new Function(`return (${texto});`)();
}

/**
 * `cleanWidth` fiel (`desk/activity-preview.cjs:55-59`; padrão 800 em `:180`;
 * MIN_WIDTH/MAX_WIDTH 240/1600 em `:32-33`).
 * @param {unknown} valor @param {number} [padrao]
 */
export function larguraVerPeca(valor, padrao = 800) {
  const numero = Math.round(Number(valor));
  if (!Number.isFinite(numero) || numero <= 0) return padrao;
  return Math.min(1600, Math.max(240, numero));
}

/**
 * `cleanTheme` fiel (`desk/activity-preview.cjs:61-63`; padrão claro em `:178`).
 * @param {unknown} valor
 */
export function temaVerPeca(valor) {
  return valor === 'escuro' || valor === 'dark' ? 'dark' : 'light';
}

/**
 * Altura da folha capturada (`desk/activity-preview.cjs:201`): mínimo 120,
 * máximo `MAX_CAPTURE` 4000, padrão 360 quando o conteúdo mediu 0.
 * @param {unknown} contentHeight
 */
export function alturaCapturaPeca(contentHeight) {
  return Math.min(4000, Math.max(120, /** @type {any} */ (contentHeight) || 360));
}

/**
 * Executa o roteiro duas vezes no kit puro e devolve o resultado de
 * `inspectPiece` sem a captura (passos, avisos, quadros, entradas). Com
 * `opcoes.folha` e um documento, pinta a folha num nó solto (como o
 * `pintarFolha` do documento sandboxado da 1.5.3, `transporte.mjs:213`) e
 * devolve também `folhaHtml`.
 * @param {any} peca @param {Record<string, string>} entradasBrutas @param {string} idioma
 * @param {{folha?: boolean, documento?: any}} [opcoes]
 */
export function inspecionarRoteiro(peca, entradasBrutas, idioma, opcoes = {}) {
  const textos = textosRoteiroShim(idioma);
  const valores = Object.fromEntries(Object.entries(peca.entradas || {}).map(([nome, entrada]) => [nome, entrada.valor]));
  for (const [nome, valor] of Object.entries(entradasBrutas || {})) valores[nome] = valor;
  const elemento = estruturas(textos);
  const estagio = palco();
  const gravar = gravador(elemento, estagio.medidas, textos);
  const inspetor = inspecionar(gravar, estagio.medirArvore, textos, elemento.mensagem);
  let resultado;
  let definicao;
  try {
    definicao = {...peca, roteiro: funcaoRoteiro(peca.roteiro)};
    resultado = inspetor.analisar(definicao, valores);
  } catch (erro) {
    const recebido = erro instanceof Error ? erro.message : String(erro);
    throw erroMensagemPeca(idioma, 'pieceRecording', {received: recebido});
  }
  const passos = resultado.passos;
  if (!(typeof passos === 'number' && Number.isInteger(passos) && passos >= 1 && passos <= 400)) {
    throw erroMensagemPeca(idioma, 'pieceRecording', {received: descreverRecebido(passos)});
  }
  const avisos = resultado.avisos;
  /** @type {Record<string, unknown>} */
  const saida = {
    passos, avisos, quadros: resultado.quadros, entradas: valores,
    bloqueante: avisos.some((aviso) => aviso?.bloqueante === true),
  };
  if (opcoes.folha === true && opcoes.documento && typeof opcoes.documento.createElement === 'function') {
    try {
      const raiz = opcoes.documento.createElement('div');
      inspetor.pintarFolha(raiz, definicao, resultado, estagio);
      saida.folhaHtml = raiz.innerHTML;
    } catch (erro) {
      const recebido = erro instanceof Error ? erro.message : String(erro);
      throw erroMensagemPeca(idioma, 'pieceRecording', {received: recebido});
    }
  }
  return saida;
}

/**
 * `checkPiece` fiel: inspeciona e recusa com os avisos bloqueantes juntos.
 * @param {any} peca @param {Record<string, string>} entradas @param {string} idioma
 */
export function verificarRoteiro(peca, entradas, idioma) {
  const resultado = inspecionarRoteiro(peca, entradas, idioma);
  if (resultado.bloqueante) {
    const motivos = resultado.avisos.filter((aviso) => aviso.bloqueante).map((aviso) => aviso.texto).join('; ');
    throw erroMensagemPeca(idioma, 'pieceBlocked', {reasons: motivos});
  }
  return resultado.passos;
}

/**
 * URL de um documento `mesa-activity` na plataforma do porte. No Windows o
 * wry/WebView2 intercepta `http(s)://mesa-activity.<host>.mesa-activity.localhost`
 * e reverte o pedido ao protocolo customizado (`wry custom_protocol_workaround`):
 * navegações de iframe criadas depois do boot precisam nascer já nessa forma;
 * nos outros sistemas o esquema customizado é usado direto.
 * @param {string} id id interno já validado/mintado pelo porte
 * @param {number} versao revisão do documento
 * @param {string} plataforma plataforma no formato Node (`win32`, `darwin`, `linux`)
 * @returns {string} URL navegável do documento
 * @example urlDocumentoMesaActivity('act-abc123', 1, 'win32') // 'http://mesa-activity.act-abc123--v1.mesa-activity.localhost/index.html'
 */
export function urlDocumentoMesaActivity(id, versao, plataforma) {
  return urlMesaActivity(id, versao, '/index.html', {windows: plataforma === 'win32'});
}

/** Métodos do runtime de peças com idioma injetado. */
export function criarMetodosPeca(deps = {}) {
  const idioma = () => (deps.idioma?.() === 'en' ? 'en' : 'pt-BR');
  return {
    normalizarPeca: (bruto) => normalizarPeca(bruto, idioma()),
    montarPayloadPeca: (bruto) => montarPayloadPeca(bruto, idioma()),
    montarPayloadVerPeca: (bruto) => montarPayloadVerPeca(bruto, idioma()),
    textosRoteiro: () => textosRoteiroShim(idioma()),
    montarLibRoteiro,
    cssRoteiro: () => CSS_ROTEIRO,
    montarCorpoPeca: (peca) => montarCorpoPeca(normalizarPeca(peca, idioma()), idioma()),
    montarCorpoAnalisePeca: (peca, entradas = {}, opcoes = {}) => montarCorpoAnalisePeca(normalizarPeca(peca, idioma()), entradas, idioma(), opcoes),
    montarCodigoAnalisePeca: (peca, entradas = {}, opcoes = {}) => montarCodigoAnalisePeca(normalizarPeca(peca, idioma()), entradas, idioma(), opcoes),
    idiomaPeca: idioma,
    inspecionarRoteiro: (bruta, entradas = {}, opcoes = {}) => inspecionarRoteiro(normalizarPeca(bruta, idioma()), entradas, idioma(), opcoes),
    verificarRoteiro: (bruta, entradas = {}) => verificarRoteiro(normalizarPeca(bruta, idioma()), entradas, idioma()),
  };
}

