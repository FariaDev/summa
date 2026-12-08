// @ts-check
'use strict';

/* Validação de uma parte de mensagem do descritor (#551 separou de
   `conversations.cjs` para ele continuar abaixo do teto). A forma canônica é
   a de `history.cjs`; nada que não esteja aqui entra no arquivo da conversa. */

const history = require('./history.cjs');
const attachments = require('./conversation-attachments.cjs');
const {isPlainObject} = require('../plain-object.mts');

/** @param {unknown} part @returns {boolean} */
function validatePart(part) {
  if (!isPlainObject(part)) return false;
  if (part.type === 'text') return typeof part.text === 'string' && part.text.length <= history.MAX_TEXT_CHARS;
  if (part.type === 'thinking') return typeof part.thinking === 'string' && part.thinking.length <= history.MAX_TEXT_CHARS;
  if (part.type === 'image') return attachments.validImagePart(part);
  if (part.type === 'toolCall') {
    if (part.id !== undefined && (typeof part.id !== 'string' || part.id.length > history.MAX_TOOL_CHARS)) return false;
    if (part.name !== undefined && (typeof part.name !== 'string' || part.name.length > history.MAX_TOOL_CHARS)) return false;
    if (part.arguments !== undefined) {
      try {
        if (JSON.stringify(part.arguments).length > history.MAX_ARGS_CHARS) return false;
      } catch {
        return false;
      }
    }
    if (part.argumentsTruncated !== undefined && part.argumentsTruncated !== true) return false;
    return true;
  }
  if (part.type === 'toolResult') {
    if (part.toolCallId !== undefined && (typeof part.toolCallId !== 'string' || part.toolCallId.length > history.MAX_TOOL_CHARS)) return false;
    if (part.text !== undefined && (typeof part.text !== 'string' || part.text.length > history.MAX_TEXT_CHARS)) return false;
    if (part.isError !== undefined && typeof part.isError !== 'boolean') return false;
    return true;
  }
  /* Marca local de turno recusado (#551): texto curto, sem mídia. */
  if (part.type === 'turnMark') {
    if (typeof part.text !== 'string' || !part.text.length || part.text.length > history.MAX_TEXT_CHARS) return false;
    if (part.state !== undefined && part.state !== 'fallback' && part.state !== 'pick') return false;
    if (part.turnId !== undefined && (typeof part.turnId !== 'string' || part.turnId.length > history.MAX_TOOL_CHARS)) return false;
    return true;
  }
  return false;
}

module.exports = {validatePart};
