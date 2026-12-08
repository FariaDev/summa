// @ts-check
/* Validação de uma parte de mensagem do descritor (#551 saiu de
   `conversations.cjs` para ele continuar abaixo do teto). A marca de turno
   recusado NÃO é parte: ela vive no topo (`turnMarks`), então este contrato
   segue exatamente o de c781453. */

import history from './history.cjs';
import attachments from './conversation-attachments.cjs';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * @param {unknown} part
 * @returns {boolean}
 * @example validatePart({type: 'text', text: 'oi'}) // true
 */
export function validatePart(part) {
  if (!isObject(part)) return false;
  const block = /** @type {Record<string, any>} */ (part);
  if (block.type === 'text') return typeof block.text === 'string' && block.text.length <= history.MAX_TEXT_CHARS;
  if (block.type === 'thinking') return typeof block.thinking === 'string' && block.thinking.length <= history.MAX_TEXT_CHARS;
  if (block.type === 'image') return attachments.validImagePart(block);
  if (block.type === 'toolCall') {
    if (block.id !== undefined && (typeof block.id !== 'string' || block.id.length > history.MAX_TOOL_CHARS)) return false;
    if (block.name !== undefined && (typeof block.name !== 'string' || block.name.length > history.MAX_TOOL_CHARS)) return false;
    if (block.arguments !== undefined) {
      try {
        if (JSON.stringify(block.arguments).length > history.MAX_ARGS_CHARS) return false;
      } catch {
        return false;
      }
    }
    if (block.argumentsTruncated !== undefined && block.argumentsTruncated !== true) return false;
    return true;
  }
  if (block.type === 'toolResult') {
    if (block.toolCallId !== undefined && (typeof block.toolCallId !== 'string' || block.toolCallId.length > history.MAX_TOOL_CHARS)) return false;
    if (block.text !== undefined && (typeof block.text !== 'string' || block.text.length > history.MAX_TEXT_CHARS)) return false;
    if (block.isError !== undefined && typeof block.isError !== 'boolean') return false;
    return true;
  }
  return false;
}
