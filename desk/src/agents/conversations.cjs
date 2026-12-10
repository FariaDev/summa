// @ts-check
'use strict';

const {describeReceived, invalidValue} = require('../error-detail.mjs');

/* Registro de conversa nativa da Mesa (#717): um descritor JSON REAL por conversa
   em `runtime/conversations/claude-<uuid>.json` ou `opencode-<uuid>.json` (OpenCode
   #57, nativo `ses_…`). A UI/fila/estado usam o CAMINHO do arquivo como identidade
   (o mesmo `session`); Pi continua JSONL e este módulo nunca o lê nem escreve. O
   nome no disco é o formato gravado e não muda (#717).
   Descritor (schemaVersion 1):
     {
       schemaVersion: 1,
       engine: 'claude',
       id: '<uuid>',                 // = nome do arquivo (claude-<uuid>.json)
       nativeSessionId: '<uuid>',    // separado e explícito; criado uma vez (OpenCode: null até o servidor criar)
       nativeEstablished: false,     // só true depois de init/replay do nativo
       courseId: '<string>',
       started: <epoch ms>,
       preview: '<string>',
       model?: '<string>',
       pinnedExecutable?: '<caminho>', // último binário observado; não fixa o launcher futuro
       delivery?: {id, status: 'transmitting'|'accepted'|'settled'|'uncertain'|'refused'},
       messages?: [normalizado por history.cjs, para exibição offline]
     }

   Regras:
   - `nativeSessionId` precriado NÃO autoriza retomar: retomar só quando
     `nativeEstablished` for true (o adaptador marca depois do init/replay).
     Um envio novo que falhou depois de possível transmissão é detectado pelo
     adaptador/entrega — aqui só se guarda o estado.
   - `messages` é cache de exibição limitado (~12 MiB); o teto corta do começo
     (mais antigas) e NUNCA encolhe `delivery`/metadados de incerteza.
   - Toda escrita é atômica (tmp + rename); em falha/entrada inválida o arquivo
     anterior fica byte a byte. `create` usa link exclusivo (nunca sobrescreve).
   - `read`/`conversationEngine` com `runtime` resolvem realpath e recusam
     escape de symlink para fora de `runtime/conversations`.

   I/O puro e síncrono: sem IPC, DOM, relógio além do `started` e processos. */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const history = require('./history.cjs'); const {validateNativeTurns, patchNativeTurns} = require('./native-turns.cjs');
const attachments = require('./conversation-attachments.cjs');
const {pruneTurnMarks, sanitizeTurnMarks, upsertTurnMark} = require('./turn-marks.mts');
const {validatePart} = require('./conversation-part-validation.mts');

const SCHEMA_VERSION = 1;
const ENGINE_CLAUDE = 'claude';
const ENGINE_PI = 'pi';
const ENGINE_OPENCODE = 'opencode';
const NATIVE_ENGINES = Object.freeze([ENGINE_CLAUDE, ENGINE_OPENCODE]);
const CONVERSATIONS_DIR = 'conversations';
const CORRUPT_DESCRIPTOR_CODE = 'CLAUDE_DESCRIPTOR_INVALID';

const {MAX_MESSAGES_BYTES, MAX_MESSAGE_COUNT, boundMessages} = require('./conversation-bounds.mts');
/* Folga para o metadado que nunca é cortado pelo teto de `messages`. */
const MAX_DESCRIPTOR_BYTES = 13 * 1024 * 1024;
const MAX_COURSE_ID = 400;
const MAX_PREVIEW = 4000;
const MAX_MODEL = 400;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DESCRIPTOR_RE = /^(claude|opencode)-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/;
const {validNativeId, nextNativeId} = require('./native-identity.cjs');
/* Estado do turno em voo (#119) e a escrita atômica comum aos dois arquivos. */
const {
  PATCH_ERROR_CODE, DELIVERY_STATUSES, MAX_DELIVERY_ID, TURN_METADATA_SUFFIX,
  validateDelivery, writeJsonAtomic: writeDescriptorAtomic, writeTurnMetadata,
  turnMetadataPatch, turnMetadataExists, clearTurnMetadata, pendingMessagesForRecovery, pendingMessagesOf, recordedTerminalDelivery,
} = require('./conversation-turn.cjs');
const {engineVisible} = require('../../visible-engines.cjs'); const {isPlainObject} = require('../plain-object.mts');
const {MAX_PATH, MAX_HANDOFF_BYTES, HANDOFF_KINDS, ORIGIN_ENGINES, validateOrigin, validateHandoff, validateHandoffOptions, sameValue} = require('./conversation-handoff.cjs');
const bytes = (value) => Buffer.byteLength(JSON.stringify(value));
const isUuid = (value) => typeof value === 'string' && UUID_RE.test(value);
const boundedString = (value, max) => typeof value === 'string' && value.length <= max;

function patchError(message) {
  const error = /** @type {Error & {code?: string, [field: string]: any}} */ (new Error(message));
  error.code = PATCH_ERROR_CODE;
  return error;
}

function corruptError(file) {
  const error = /** @type {Error & {code?: string, [field: string]: any}} */ (new Error(`Descritor de sessão inválido: ${path.basename(String(file))}`));
  error.code = CORRUPT_DESCRIPTOR_CODE;
  return error;
}

function conversationsDir(runtime) {
  return path.join(runtime, CONVERSATIONS_DIR);
}

function descriptorName(id, engine) {
  if (!NATIVE_ENGINES.includes(engine)) throw new Error(invalidValue('engine', engine, NATIVE_ENGINES.join('|')));
  return `${engine}-${id}.json`;
}

function descriptorPath(runtime, id, engine) {
  return path.join(conversationsDir(runtime), descriptorName(id, engine));
}

/* O motor do nome gerenciado (`claude-…`/`opencode-…`), ou null. */
function managedEngine(file) {
  const match = typeof file === 'string' ? DESCRIPTOR_RE.exec(path.basename(file)) : null;
  return match ? match[1] : null;
}

/* Nome gerenciado (claude-/opencode-<uuid>.json) → uuid; qualquer outro arquivo é Pi. */
function managedUuid(file) {
  if (typeof file !== 'string' || !file) return null;
  const match = DESCRIPTOR_RE.exec(path.basename(file));
  return match ? match[2].toLowerCase() : null;
}

function insideConversations(file, runtime) {
  const dir = path.resolve(runtime, CONVERSATIONS_DIR);
  const target = path.resolve(file);
  return target !== dir && target.startsWith(dir + path.sep);
}

/* Contenção por realpath: symlink para fora de runtime/conversations não passa. */
function realInside(file, runtime) {
  try {
    const dir = fs.realpathSync(path.resolve(runtime, CONVERSATIONS_DIR));
    return fs.realpathSync(file).startsWith(dir + path.sep);
  } catch {
    return false;
  }
}

/* ---------- validação (fonte única dos tetos em history.cjs) ---------- */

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

function validateMessages(messages, descriptorBytes = Infinity) {
  if (!Array.isArray(messages) || messages.length > MAX_MESSAGE_COUNT) return false;
  // Six times the source bounds canonical JSON, including numeric expansion (1e20 → 21 digits).
  if (messages.length && descriptorBytes * 6 > MAX_MESSAGES_BYTES && bytes(messages) > MAX_MESSAGES_BYTES) return false;
  for (const message of messages) if (!validateMessage(message)) return false;
  return true;
}
/* Descritor válido (schema exato). Fora disso é null — nunca Pi silencioso. */
function validDescriptor(raw, uuid, engine, descriptorBytes = Infinity) {
  if (!NATIVE_ENGINES.includes(engine) || !isPlainObject(raw)) return false;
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
  if (raw.importedPrefixLength !== undefined && (!Number.isInteger(raw.importedPrefixLength)||raw.importedPrefixLength<0||raw.importedPrefixLength>MAX_MESSAGE_COUNT)) return false;
  if (raw.origin !== undefined && !validateOrigin(raw.origin)) return false;
  if (raw.handoff !== undefined && !validateHandoff(raw.handoff)) return false;
  return true;
}
/* ---------- leitura ---------- */
/** @param {any} file @param {{runtime?: any}} [options] */ function readNativeConversation(file, {runtime} = {}) {
  const uuid = managedUuid(file);
  if (!uuid) return null;
  const base = typeof runtime === 'string' && runtime ? runtime : '';
  if (base) {
    if (!insideConversations(file, base)) return null;
    if (!realInside(file, base)) return null;
  }
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    return null;
  }
  if (!stat.isFile() || stat.size > MAX_DESCRIPTOR_BYTES) return null;
  let raw, payload;
  try {
    payload = fs.readFileSync(file, 'utf8');
    raw = JSON.parse(payload);
  } catch {
    return null;
  }
  if (!validDescriptor(raw, uuid, managedEngine(file), Buffer.byteLength(payload))) return null;
  /* O turno em voo manda nos campos que ele mudou; o resto continua no descritor. */
  const pendingTurn = turnMetadataPatch(file);
  const record = pendingTurn ? {...raw, ...pendingTurn} : raw;
  /* #551: marca malformada é descartada, nunca invalida a conversa. O validador
     antigo ignora `turnMarks`; o novo só entrega as marcas completas. */
  const marks = sanitizeTurnMarks(record.turnMarks);
  if (marks.length) record.turnMarks = marks;
  else delete record.turnMarks;
  return record;
}

/* ---------- escrita ---------- */

/* Publica o tmp sem sobrescrever: link exclusivo e, onde o sistema não deixar criar hard link (ex.: volumes no Windows), `wx` também é exclusivo. */
function publishExclusive(tmp, file, payload) {
  try {
    fs.linkSync(tmp, file);
    return 'linked';
  } catch (error) {
    if (error && error.code === 'EEXIST') return 'exists';
    fs.writeFileSync(file, payload, {flag: 'wx'});
    return 'created';
  }
}

/** Cria o descritor sem sobrescrever nada: escreve um tmp e publica com link
   exclusivo (EEXIST → tenta outro id). Devolve o CAMINHO do arquivo.
   A passagem (#87) entra já na criação: `importedTranscript`, `origin` e
   `handoff` são gravados uma vez e nunca sobrescrevem o descritor de origem.
   @param {{runtime?: string, courseId?: string, model?: string, effort?: string, engine?: string, importedTranscript?: string, origin?: {session: string, engine: string}, handoff?: {kind: string, bytes: number, createdAt: number}}} [options] */
function createNativeConversation({runtime, courseId, model, effort, engine, importedTranscript, origin, handoff} = {}) {
  if (typeof runtime !== 'string' || !runtime) throw new Error(invalidValue('runtime', runtime, 'string(1..)'));
  if (!NATIVE_ENGINES.includes(engine)) throw new Error(invalidValue('engine', engine, NATIVE_ENGINES.join('|')));
  if (effort !== undefined && !boundedString(effort, 24)) throw new Error(invalidValue('effort', effort, 'string(0..24)'));
  const invalidHandoff = validateHandoffOptions({importedTranscript, origin, handoff});
  if (invalidHandoff) throw new Error(invalidValue(invalidHandoff, {importedTranscript, origin, handoff}[invalidHandoff], invalidHandoff === 'importedTranscript' ? 'string(0..50000)' : invalidHandoff === 'origin' ? `{session: string(1..${MAX_PATH}), engine: ${ORIGIN_ENGINES.join('|')}}` : `{kind: ${HANDOFF_KINDS.join('|')}, bytes: integer(0..${MAX_HANDOFF_BYTES}), createdAt: number(0..)}`));
  const dir = conversationsDir(runtime);
  fs.mkdirSync(dir, {recursive: true});
  const course = typeof courseId === 'string' ? courseId.slice(0, MAX_COURSE_ID) : '';
  for (let attempt = 0; attempt < 8; attempt++) {
    const id = crypto.randomUUID();
    const file = path.join(dir, descriptorName(id, engine));
    const descriptor = {
      schemaVersion: SCHEMA_VERSION,
      engine,
      id,
      nativeSessionId: engine === ENGINE_OPENCODE ? null : crypto.randomUUID(), // o `ses_` vem do servidor (native-identity.cjs)
      nativeEstablished: false,
      courseId: course,
      started: Date.now(),
      preview: ''
    };
    if (typeof model === 'string' && model) descriptor.model = model.slice(0, MAX_MODEL);
    if (effort !== undefined) descriptor.effort = effort;
    if (importedTranscript !== undefined) descriptor.importedTranscript = importedTranscript;
    if (origin !== undefined) descriptor.origin = {session: origin.session, engine: origin.engine};
    if (handoff !== undefined) descriptor.handoff = {kind: handoff.kind, bytes: handoff.bytes, createdAt: handoff.createdAt};
    const payload = JSON.stringify(descriptor);
    const tmp = `${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    fs.writeFileSync(tmp, payload);
    try {
      const published = publishExclusive(tmp, file, payload);
      try {
        fs.unlinkSync(tmp);
      } catch {}
      if (published === 'exists') continue;
      return file;
    } catch (error) {
      try {
        fs.unlinkSync(tmp);
      } catch {}
      if (error && error.code === 'EEXIST') continue;
      throw error;
    }
  }
  throw new Error('não foi possível reservar um arquivo de sessão nativa: 8 ids sorteados já existiam.');
}

/* Mescla campos permitidos; `null` remove opcionais. Qualquer outra chave
   (id, engine, schemaVersion, path, file, runtime…) é ignorada. Em falha de
   validação/escrita o descritor anterior fica intacto. */
/** @param {any} file @param {any} patch @param {{runtime?: any}} [options] */ function updateNativeConversation(file, patch, {runtime} = {}) {
  if (!isPlainObject(patch)) throw patchError(invalidValue('patch da sessão nativa', patch, 'object'));
  const current = readNativeConversation(file, {runtime});
  if (!current) {
    if (managedUuid(file) && fs.existsSync(file)) throw corruptError(file);
    return null;
  }
  const next = {...current};
  if (Object.hasOwn(patch, 'nativeSessionId')) next.nativeSessionId = nextNativeId(current.engine, current.nativeSessionId, patch.nativeSessionId, patchError);
  if (Object.hasOwn(patch, 'nativeEstablished')) {
    if (typeof patch.nativeEstablished !== 'boolean') throw patchError(invalidValue('nativeEstablished', patch.nativeEstablished, 'boolean'));
    next.nativeEstablished = patch.nativeEstablished;
  }
  if (Object.hasOwn(patch, 'courseId')) {
    if (!boundedString(patch.courseId, MAX_COURSE_ID)) throw patchError(invalidValue('courseId', patch.courseId, `string(0..${MAX_COURSE_ID})`));
    next.courseId = patch.courseId;
  }
  if (Object.hasOwn(patch, 'started')) {
    if (!Number.isFinite(patch.started) || patch.started < 0) throw patchError(invalidValue('started', patch.started, 'number(0..)'));
    next.started = patch.started;
  }
  if (Object.hasOwn(patch, 'preview')) {
    if (!boundedString(patch.preview, MAX_PREVIEW)) throw patchError(invalidValue('preview', patch.preview, `string(0..${MAX_PREVIEW})`));
    next.preview = patch.preview;
  }
  if (Object.hasOwn(patch, 'model')) {
    if (patch.model === null) delete next.model;
    else if (!boundedString(patch.model, MAX_MODEL)) throw patchError(invalidValue('model', patch.model, `string(0..${MAX_MODEL})|null`));
    else next.model = patch.model;
  }
  if (Object.hasOwn(patch, 'effort')) {
    if (patch.effort === null) delete next.effort;
    else if (!boundedString(patch.effort, 24)) throw patchError(invalidValue('effort', patch.effort, 'string(0..24)|null'));
    else next.effort = patch.effort;
  }
  if (Object.hasOwn(patch, 'pinnedExecutable')) {
    if (patch.pinnedExecutable === null) delete next.pinnedExecutable;
    else if (!boundedString(patch.pinnedExecutable, MAX_PATH)) throw patchError(invalidValue('pinnedExecutable', patch.pinnedExecutable, `string(0..${MAX_PATH})|null`));
    else next.pinnedExecutable = patch.pinnedExecutable;
  }
  if (Object.hasOwn(patch, 'delivery')) {
    if (patch.delivery === null) delete next.delivery;
    else if (!validateDelivery(patch.delivery)) throw patchError(invalidValue('delivery', patch.delivery, `{id: string(1..${MAX_DELIVERY_ID}), status}|null`));
    else next.delivery = {id: patch.delivery.id, status: patch.delivery.status};
  }
  patchNativeTurns(next, patch, patchError, invalidValue);
  if (Object.hasOwn(patch, 'importedPrefixLength')) {
    if (!Number.isInteger(patch.importedPrefixLength)||patch.importedPrefixLength<0||patch.importedPrefixLength>MAX_MESSAGE_COUNT) throw patchError(invalidValue('importedPrefixLength', patch.importedPrefixLength, `integer(0..${MAX_MESSAGE_COUNT})`));
    next.importedPrefixLength=patch.importedPrefixLength;
  }
  if (Object.hasOwn(patch, 'messages')) {
    if (patch.messages === null) {delete next.messages;if(next.importedPrefixLength!==undefined)next.importedPrefixLength=0;}
    else if (!Array.isArray(patch.messages)) throw patchError(invalidValue('messages', patch.messages, 'array|null'));
    else {
      const normalized=history.normalizeClaudeMessages(patch.messages);
      /* #4: o `data` inline sai para arquivo antes do teto, para a migração
         não perder imagem por causa do tamanho do JSON. */
      const messages = attachments.storeMessages(normalized, {runtime, descriptor: file});
      if(next.importedPrefixLength!==undefined)next.importedPrefixLength=Math.max(0,Math.min(messages.length,next.importedPrefixLength-(normalized.length-messages.length)));
      if (messages.length) next.messages = messages;
      else delete next.messages;
    }
  }
  if (Object.hasOwn(patch, 'turnMarks') || Object.hasOwn(patch, 'messages')) {
    const source = Object.hasOwn(patch, 'turnMarks') ? patch.turnMarks : next.turnMarks;
    const marks = Object.hasOwn(patch, 'messages') ? pruneTurnMarks(source, next.messages) : sanitizeTurnMarks(source);
    if (marks.length) next.turnMarks = marks;
    else delete next.turnMarks;
  }
  if (Object.hasOwn(patch, 'importedTranscript')) {
    if (!boundedString(patch.importedTranscript, 50000)) throw patchError(invalidValue('importedTranscript', patch.importedTranscript, 'string(0..50000)'));
    if (current.importedTranscript !== undefined && current.importedTranscript !== patch.importedTranscript) throw patchError(`importedTranscript é imutável: recebido ${describeReceived(patch.importedTranscript)}, diferente do atual.`);
    next.importedTranscript = patch.importedTranscript;
  }
  if (Object.hasOwn(patch, 'origin')) {
    if (!validateOrigin(patch.origin)) throw patchError(invalidValue('origin', patch.origin, `{session: string(1..${MAX_PATH}), engine: ${ORIGIN_ENGINES.join('|')}}`));
    if (current.origin !== undefined && !sameValue(current.origin, patch.origin)) throw patchError(`origin é imutável: recebido ${describeReceived(patch.origin)}, diferente do atual.`);
    next.origin = {session: patch.origin.session, engine: patch.origin.engine};
  }
  if (Object.hasOwn(patch, 'handoff')) {
    if (!validateHandoff(patch.handoff)) throw patchError(invalidValue('handoff', patch.handoff, `{kind: ${HANDOFF_KINDS.join('|')}, bytes: integer(0..${MAX_HANDOFF_BYTES}), createdAt: number(0..)}`));
    if (current.handoff !== undefined && !sameValue(current.handoff, patch.handoff)) throw patchError(`handoff é imutável: recebido ${describeReceived(patch.handoff)}, diferente do atual.`);
    next.handoff = {kind: patch.handoff.kind, bytes: patch.handoff.bytes, createdAt: patch.handoff.createdAt};
  }
  /* #4: uma gravação sem `messages` também migra o descritor antigo. */
  if (!Object.hasOwn(patch, 'messages') && Array.isArray(next.messages)) next.messages = attachments.storeMessages(next.messages, {runtime, descriptor: file});
  if (!validDescriptor(next, managedUuid(file), current.engine)) throw patchError(`patch produziria um descritor inválido: campos ${describeReceived(patch)}.`);
  writeDescriptorAtomic(file, next);
  /* O descritor carrega o turno (#119); o sidecar, apagado depois, só repete
     o gravado. Sem `messages` no patch, a fala aceita continua no sidecar. */
  const pending = Object.hasOwn(patch, 'messages') ? null : pendingMessagesOf(file);
  clearTurnMetadata(file);
  if (pending) writeTurnMetadata(file, {pendingMessages: pending});
  return next;
}

/**
 * Grava/atualiza uma marca de turno recusado (#551) no topo do descritor.
 * @param {any} file @param {Record<string, any>} mark @param {{runtime?: any}} [options]
 * @returns {any} o descritor atualizado, ou null sem conversa
 * @example appendTurnMark(file, {turnKey: 'u1', text: '…', state: 'pending', at: 1}, {runtime});
 */
function appendTurnMark(file, mark, {runtime} = {}) {
  const current = readNativeConversation(file, {runtime});
  if (!current) return null;
  return updateNativeConversation(file, {turnMarks: upsertTurnMark(current.turnMarks, mark)}, {runtime});
}

/* ---------- classificação/metadados ---------- */

/* 'claude'/'opencode' só para descritor válido; qualquer outra coisa é 'pi'. Um arquivo
   de nome gerenciado que existe e não valida LANÇA (nunca vira Pi calado);
   ausente não é descritor e cai no fallback Pi. */
/** @param {any} file @param {{runtime?: any}} [options] */ function conversationEngine(file, {runtime} = {}) {
  const uuid = managedUuid(file);
  if (!uuid) return ENGINE_PI;
  const base = typeof runtime === 'string' && runtime ? runtime : '';
  if (base && !insideConversations(file, base)) return ENGINE_PI;
  const native = readNativeConversation(file, {runtime: base});
  if (native) return native.engine;
  if (fs.existsSync(file)) throw corruptError(file);
  return ENGINE_PI;
}

/* Só o nome do arquivo Pi (`pi-<digits>.jsonl`); nunca abre o JSONL nativo. */
function startedFromPiPath(file) {
  const match = /^pi-(\d+)\.jsonl$/.exec(path.basename(typeof file === 'string' ? file : ''));
  if (!match) return 0;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : 0;
}

/** @param {any} file @param {{runtime?: any}} [options] */ function conversationMetadata(file, {runtime} = {}) {
  const engine = conversationEngine(file, {runtime});
  if (NATIVE_ENGINES.includes(engine)) {
    const descriptor = readNativeConversation(file, {runtime});
    return {
      engine,
      id: descriptor.id,
      started: descriptor.started,
      preview: descriptor.preview,
      nativeSessionId: descriptor.nativeSessionId,
      nativeEstablished: descriptor.nativeEstablished,
      courseId: descriptor.courseId,
      model: descriptor.model ?? null,
      effort: descriptor.effort ?? null,
      pinnedExecutable: descriptor.pinnedExecutable ?? null,
      delivery: descriptor.delivery ? {id: descriptor.delivery.id, status: descriptor.delivery.status} : null,
      origin: descriptor.origin ? {session: descriptor.origin.session, engine: descriptor.origin.engine} : null,
      handoff: descriptor.handoff ? {kind: descriptor.handoff.kind, bytes: descriptor.handoff.bytes, createdAt: descriptor.handoff.createdAt} : null,
      messageCount: Array.isArray(descriptor.messages) ? descriptor.messages.length : 0
    };
  }
  return {
    engine: ENGINE_PI,
    id: null,
    started: startedFromPiPath(file),
    preview: '',
    nativeSessionId: null,
    nativeEstablished: false,
    courseId: null,
    model: null,
    effort: null,
    pinnedExecutable: null,
    delivery: null,
    origin: null,
    handoff: null,
    messageCount: 0
  };
}

/* Recuperação de abertura: qualquer entrega em voo (transmitting/accepted)
   vira `uncertain` — pode ter chegado e NUNCA é reenviada sozinha. Estados
   terminais (settled/refused) e conversas sem entrega ficam como estão.
   Se o app morreu antes da gravação do turno (#119), o arquivo pequeno é
   levado para o descritor nesta abertura, uma vez só; a leitura comum nunca o leva. */
/** @param {any} file @param {{runtime?: any}} [options] */ function recoverNativeConversation(file, {runtime} = {}) {
  const current = readNativeConversation(file, {runtime});
  if (!current) {
    if (managedUuid(file) && fs.existsSync(file)) throw corruptError(file);
    return null;
  }
  const uncertain = ['transmitting', 'accepted'].includes(current.delivery?.status);
  const messages = pendingMessagesForRecovery(file, current.messages);
  const recorded = messages === null && pendingMessagesOf(file) !== null; /* #904: já gravada entra na fold com as mensagens; sem isso o ramo que a preserva a reescreve e ela duplica. */
  const recordedTerminal = recorded ? recordedTerminalDelivery(file) : null;
  /* Motor fora da vista (#888): mesma projeção em memória, sem escrever. */
  if (!engineVisible(managedEngine(file) || current.engine)) return {...current, ...(messages ? {messages} : {}), ...((uncertain && !recordedTerminal) ? {delivery: {id: current.delivery.id, status: 'uncertain'}} : {})};
  if (uncertain || messages || recorded) {
    return updateNativeConversation(file, {
      ...((uncertain && !recordedTerminal) ? {delivery: {id: current.delivery.id, status: 'uncertain'}} : (recordedTerminal ? {delivery: recordedTerminal} : {})),
      ...((messages || (recorded && current.messages)) ? {messages: messages || current.messages} : {}),
    }, {runtime});
  }
  if (turnMetadataExists(file)) return updateNativeConversation(file, {}, {runtime});
  return current;
}

module.exports = {
  SCHEMA_VERSION,
  ENGINE_CLAUDE,
  ENGINE_PI,
  ENGINE_OPENCODE,
  NATIVE_ENGINES,
  CONVERSATIONS_DIR,
  CORRUPT_DESCRIPTOR_CODE,
  DELIVERY_STATUSES,
  MAX_MESSAGES_BYTES,
  TURN_METADATA_SUFFIX,
  boundMessages,
  createNativeConversation,
  readNativeConversation,
  updateNativeConversation,
  appendTurnMark,
  writeTurnMetadata,
  conversationEngine,
  conversationMetadata,
  recoverNativeConversation,
  descriptorPath,
  removeNativeConversation: attachments.removeConversation
};
