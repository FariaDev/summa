// @ts-check
'use strict';

const crypto = require('node:crypto');
const {normalizeSpec, canonicalSpec, isSafeId, ActivityStoreError} = require('./activity-store.cjs');
const {invalidValue} = require('./src/error-detail.mjs');

function hashOf(value) {
  return 'sha256:' + crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Normalize a complete criar_peca call before correlating or publishing it.
 * @param {any} raw
 * @example pickPiecePayload({...piece, alternativeMarkdown: 'Busca', pecaId: 'act-abc'})
 */
function pickPiecePayload(raw) {
  const activityId = raw?.pecaId ?? '';
  if (activityId !== '' && !isSafeId(activityId)) {
    throw new ActivityStoreError('BAD_INPUT', invalidValue('pecaId', activityId, 'act-[a-z0-9-]{3,64}'));
  }
  const spec = normalizeSpec({title: raw?.titulo, objective: raw?.titulo, alternativeMarkdown: raw?.alternativeMarkdown, peca: raw});
  const toolCallId = typeof raw?.toolCallId === 'string' ? raw.toolCallId.slice(0, 160) : '';
  const callRef = typeof raw?.callRef === 'string' ? raw.callRef.slice(0, 80) : '';
  const paramsHash = hashOf('peca\n' + canonicalSpec(spec) + '\n' + activityId);
  return {spec, toolCallId, callRef, paramsHash, activityId};
}

/** Normalize a ver_peca call: either a published pecaId or an inline piece definition, plus optional entradas override.
 * @param {any} raw
 * @example pickPieceViewPayload({pecaId: 'act-abc', entradas: {alvo: '40'}})
 */
function pickPieceViewPayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ActivityStoreError('BAD_INPUT', invalidValue('ver_peca', raw, 'objeto com pecaId ou peca'));
  }
  const inlineSource = raw.peca && typeof raw.peca === 'object' && !Array.isArray(raw.peca)
    ? raw.peca
    : (raw.roteiro !== undefined || raw.codigo !== undefined || raw.titulo !== undefined ? raw : null);
  const entradasRaw = raw.entradas;
  /** @type {Record<string, string>} */
  const entradas = {};
  if (entradasRaw !== undefined && !(inlineSource === raw && entradasRaw && typeof entradasRaw === 'object' && Object.values(entradasRaw).some(v => v && typeof v === 'object'))) {
    if (!entradasRaw || typeof entradasRaw !== 'object' || Array.isArray(entradasRaw)) {
      throw new ActivityStoreError('BAD_INPUT', invalidValue('entradas', entradasRaw, 'objeto de strings'));
    }
    for (const [key, value] of Object.entries(entradasRaw)) {
      if (typeof value !== 'string' || value.length > 512) {
        throw new ActivityStoreError('BAD_INPUT', invalidValue(`entradas.${key}`, value, 'string de até 512 caracteres'));
      }
      entradas[key] = value;
    }
  }
  if (inlineSource) {
    const spec = normalizeSpec({title: inlineSource.titulo, objective: inlineSource.titulo, alternativeMarkdown: inlineSource.alternativeMarkdown || inlineSource.titulo || 'Peça', peca: inlineSource});
    return {pecaId: '', spec, entradas, theme: raw.tema ?? raw.theme, width: raw.largura ?? raw.width};
  }
  const pecaId = typeof raw.pecaId === 'string' ? raw.pecaId.trim() : '';
  if (!isSafeId(pecaId)) {
    throw new ActivityStoreError('BAD_INPUT', invalidValue('pecaId', raw.pecaId, 'act-[a-z0-9-]{3,64}'));
  }
  return {pecaId, spec: null, entradas, theme: raw.tema ?? raw.theme, width: raw.largura ?? raw.width};
}

module.exports = {hashOf, pickPiecePayload, pickPieceViewPayload};
