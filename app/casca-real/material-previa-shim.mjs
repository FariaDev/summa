// @ts-check
/* Prévia do PDF do material (porta de `desk/material-preview-host.cjs` da
   1.5.3): bytes transitórios (nada é gravado), um pedido por vez com
   cancelamento, payload conferido campo a campo e o escopo do material
   conferido antes de renderizar e depois do render — o `scopeIsCurrent`
   fiel (`boot-host.mts:384`) é falso durante a navegação e quando o curso,
   a sessão ou a sessão Livre mudam. */

import {descreverRecebido} from './figura-shim.mjs';

const TEXTOS_PREVIA = {
  'pt-BR': {
    invalid: 'Prévia inválida: {field} recebeu {received}; esperado {expected}.',
    sessionChanged: 'A sessão mudou.',
    cancelled: 'Prévia cancelada; gere novamente.',
  },
  en: {
    invalid: 'Invalid preview: {field} received {received}; expected {expected}.',
    sessionChanged: 'The session changed.',
    cancelled: 'Preview canceled; generate it again.',
  },
};

/** @param {unknown} valor @param {number} max @param {number} [min] @returns {boolean} */
const ehTexto = (valor, max, min = 1) => typeof valor === 'string' && valor.length >= min && valor.length <= max;

/**
 * Os campos do pedido de prévia (o `PREVIEW_FIELDS` fiel de
 * material-preview-host.cjs:12-20); `modelosConhecidos` é o catálogo de
 * modelos do PDF (`MODEL_IDS` de materials/model.mjs).
 * @param {ReadonlyArray<string>} modelosConhecidos
 * @returns {Array<[string, (valor: unknown) => boolean, string]>}
 */
function camposDaPrevia(modelosConhecidos) {
  return [
    ['title', (v) => v === undefined || ehTexto(v, 120, 0), 'string(0..120)'],
    ['markdown', (v) => ehTexto(v, 262144) && String(v).trim() !== '', 'string(1..262144)'],
    ['revision', (v) => ehTexto(v, 128), 'string(1..128)'],
    ['requestId', (v) => ehTexto(v, 64), 'string(1..64)'],
    ['model', (v) => v === undefined || (typeof v === 'string' && modelosConhecidos.includes(v)), modelosConhecidos.join('|')],
    ['options', (v) => v === undefined || (!!v && typeof v === 'object' && !Array.isArray(v) && JSON.stringify(v).length <= 2000), 'object(JSON ..2000)'],
  ];
}

/**
 * @param {{
 *   renderPdf: (pedido: any) => Promise<any>,
 *   capturarEscopo: () => any,
 *   escopoVigente: (escopo: any) => boolean,
 *   modelosConhecidos: ReadonlyArray<string>,
 *   idioma?: () => string,
 *   contextName?: () => string,
 * }} deps
 */
export function criarHostPreviaMaterial(deps) {
  const {renderPdf, capturarEscopo, escopoVigente, modelosConhecidos} = deps;
  const idioma = deps.idioma || (() => 'pt-BR');
  const contextName = deps.contextName || (() => '');
  const campos = camposDaPrevia(modelosConhecidos);
  /** @type {{requestId: string, escopo: any, controller: AbortController} | null} */
  let job = null;

  /** @param {string} chave @param {Record<string, string>} [variaveis] @returns {string} */
  function texto(chave, variaveis = {}) {
    const tabela = TEXTOS_PREVIA[idioma() === 'en' ? 'en' : 'pt-BR'];
    return tabela[chave].replace(/\{(\w+)\}/g, (_marca, nome) => String(variaveis[nome] ?? `{${nome}}`));
  }

  /** @param {string} field @param {unknown} value @param {string} expected @returns {Error} */
  function erroDeCampo(field, value, expected) {
    return new Error(texto('invalid', {field, received: descreverRecebido(value), expected}));
  }

  /** @param {unknown} payload */
  function afirmarPayloadPrevia(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw erroDeCampo('payload', payload, 'object');
    for (const [field, valido, expected] of campos) {
      if (!valido(payload[field])) throw erroDeCampo(field, payload[field], expected);
    }
  }

  /** @param {string} [requestId] @returns {boolean} */
  function cancelar(requestId) {
    if (job && (!requestId || job.requestId === requestId)) {
      job.controller.abort();
      job = null;
      return true;
    }
    return false;
  }

  /**
   * O `preview` fiel (material-preview-host.cjs:60-88): o escopo é conferido
   * antes de renderizar (`err.session.changed`) e depois do render
   * (`err.preview.cancelled`, junto com cancelamento e pedido superado).
   * @param {any} payload
   */
  async function previa(payload) {
    afirmarPayloadPrevia(payload);
    const {title = '', markdown, revision, requestId, model, options} = payload;
    const escopo = capturarEscopo();
    if (!escopoVigente(escopo)) throw new Error(texto('sessionChanged'));
    cancelar();
    const corrente = {requestId, escopo, controller: new AbortController()};
    job = corrente;
    try {
      const renderizado = await renderPdf({title, markdown, model, options, context: contextName(), signal: corrente.controller.signal, timeoutMs: 60000});
      if (job !== corrente || corrente.controller.signal.aborted || !escopoVigente(escopo)) throw new Error(texto('cancelled'));
      return {
        requestId, revision, pdf: new Uint8Array(renderizado.buffer), sha256: renderizado.sha256,
        diagnostics: renderizado.diagnostics || [], templateHash: renderizado.templateHash || null,
        model: renderizado.model || 'livre', options: renderizado.options || {},
        columns: renderizado.columns || 1, columnsAuto: renderizado.columnsAuto === true,
        columnsLabel: renderizado.columnsLabel || '', fit: renderizado.fit || null,
      };
    } finally {
      if (job === corrente) job = null;
    }
  }

  /** O `material-preview-cancel` fiel (material-preview-host.cjs:89-95). @param {any} payload */
  function cancelamento(payload) {
    if (typeof payload?.requestId !== 'string' || payload.requestId.length > 64) {
      throw erroDeCampo('requestId', payload?.requestId, 'string(0..64)');
    }
    return {cancelled: cancelar(payload.requestId)};
  }

  return {previa, cancelar, cancelamento};
}
