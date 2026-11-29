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

module.exports = {hashOf, pickPiecePayload};
