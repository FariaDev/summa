// @ts-check
/* Validador de descritor congelado em c781453 (main antes da #551).
   O teste de compatibilidade usa ESTA cópia para provar que uma conversa com
   `turnMarks` no topo continua legível pelo app antigo: `validDescriptor` só
   olha os campos conhecidos e ignora qualquer campo novo. Não modernize este
   arquivo; ele é a fotografia do contrato antigo. */

import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const history = require('../../src/agents/history.cjs');
const attachments = require('../../src/agents/conversation-attachments.cjs');
const {validateNativeTurns} = require('../../src/agents/native-turns.cjs');
const {validNativeId} = require('../../src/agents/native-identity.cjs');
const {validateDelivery} = require('../../src/agents/conversation-turn.cjs');
const {isPlainObject} = require('../../src/plain-object.mts');
const {MAX_PATH, validateOrigin, validateHandoff} = require('../../src/agents/conversation-handoff.cjs');

const SCHEMA_VERSION = 1;
const ENGINE_CLAUDE = 'claude';
const MAX_MESSAGE_COUNT = 5000;
const MAX_MESSAGES_BYTES = 12 * 1024 * 1024;
const MAX_COURSE_ID = 400;
const MAX_PREVIEW = 4000;
const MAX_MODEL = 400;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const bytes = (value) => Buffer.byteLength(JSON.stringify(value));
const isUuid = (value) => typeof value === 'string' && UUID_RE.test(value);
const boundedString = (value, max) => typeof value === 'string' && value.length <= max;

/** @param {any} part @returns {boolean} */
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
  return false;
}

/** @param {any} message @returns {boolean} */
function validateMessage(message) {
  if (!isPlainObject(message)) return false;
  if (message.role !== 'user' && message.role !== 'assistant' && message.role !== 'toolResult') return false;
  if (!Array.isArray(message.content) || message.content.length > history.MAX_CONTENT_PARTS) return false;
  if (message.timestamp !== undefined && !(Number.isFinite(message.timestamp) && message.timestamp > 0)) return false;
  if ((message.model !== undefined && !boundedString(message.model, MAX_MODEL)) || (message.modelName !== undefined && !boundedString(message.modelName, MAX_MODEL))) return false;
  if (message.toolCallId !== undefined && (typeof message.toolCallId !== 'string' || message.toolCallId.length > history.MAX_TOOL_CHARS)) return false;
  if (message.isError !== undefined && typeof message.isError !== 'boolean') return false;
  for (const part of message.content) if (!validatePart(part)) return false;
  return true;
}

/** @param {any} messages @param {number} descriptorBytes @returns {boolean} */
function validateMessages(messages, descriptorBytes = Infinity) {
  if (!Array.isArray(messages) || messages.length > MAX_MESSAGE_COUNT) return false;
  if (messages.length && descriptorBytes * 6 > MAX_MESSAGES_BYTES && bytes(messages) > MAX_MESSAGES_BYTES) return false;
  for (const message of messages) if (!validateMessage(message)) return false;
  return true;
}

/**
 * O `validDescriptor` de c781453, campo a campo. Ignora `turnMarks` de
 * propósito — é a compatibilidade que a #551 precisa manter.
 * @param {any} raw @param {string} uuid @param {string} [engine] @param {number} [descriptorBytes]
 * @returns {boolean}
 * @example validDescriptorC781453(record, uuid, 'opencode') // true
 */
export function validDescriptorC781453(raw, uuid, engine = ENGINE_CLAUDE, descriptorBytes = Infinity) {
  if (!isPlainObject(raw)) return false;
  if (raw.schemaVersion !== SCHEMA_VERSION) return false;
  if (raw.engine !== engine) return false;
  if (!isUuid(raw.id) || raw.id.toLowerCase() !== uuid.toLowerCase()) return false;
  if (!validNativeId(engine, raw.nativeSessionId)) return false;
  if (typeof raw.nativeEstablished !== 'boolean') return false;
  if (!boundedString(raw.courseId, MAX_COURSE_ID)) return false;
  if (!Number.isFinite(raw.started) || raw.started < 0) return false;
  if (!boundedString(raw.preview, MAX_PREVIEW)) return false;
  if (raw.model !== undefined && !boundedString(raw.model, MAX_MODEL)) return false;
  if (raw.effort !== undefined && !boundedString(raw.effort, 24)) return false;
  if (raw.pinnedExecutable !== undefined && !boundedString(raw.pinnedExecutable, MAX_PATH)) return false;
  if (raw.delivery !== undefined && !validateDelivery(raw.delivery)) return false;
  if (raw.nativeTurns !== undefined && !validateNativeTurns(raw.nativeTurns)) return false;
  if (raw.messages !== undefined && !validateMessages(raw.messages, descriptorBytes)) return false;
  if (raw.importedTranscript !== undefined && !boundedString(raw.importedTranscript, 50000)) return false;
  if (raw.importedPrefixLength !== undefined && (!Number.isInteger(raw.importedPrefixLength) || raw.importedPrefixLength < 0 || raw.importedPrefixLength > MAX_MESSAGE_COUNT)) return false;
  if (raw.origin !== undefined && !validateOrigin(raw.origin)) return false;
  if (raw.handoff !== undefined && !validateHandoff(raw.handoff)) return false;
  return true;
}
