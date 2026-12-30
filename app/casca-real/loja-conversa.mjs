// @ts-check
/* Loja da conversa principal em disco como a fiel 1.5.3
   (`src/agents/conversations.cjs`): espelho puro de `readNativeConversation`,
   `createNativeConversation` e `updateNativeConversation` para o descritor
   nativo `conversations/opencode-<uuid>.json`, com I/O pelos comandos
   `casca_conversa_ler`/`casca_conversa_gravar` (Rust grava atômico, JSON
   válido, teto 13 MiB e nome fechado; aqui o texto é `JSON.stringify` sem
   newline, como `writeJsonAtomic`/`createNativeConversation`). */
import {ehUuidConversa, nomeDescritorNativo} from './conversa-lateral.mjs';
import {MAX_FERRAMENTA, MAX_IMAGEM_BYTES, MAX_IMAGEM_CHARS, MAX_MODELO, MAX_PARTES, MAX_TEXTO} from './leitor-mensagens.mjs';
import {prepararPatchComAnexos, removerConversaNativa} from './anexos-conversa.mjs';
export {removerConversaNativa};
import {atualizarMarcaTurno, normalizarMarcasTurno, podarMarcasTurno} from './marcas-turno.mjs';
import {
  TURNO_LADO_MAX_ENTREGA_ID, entregaLadoValida, turnosLadoValidos, lerLadoTurno,
  patchDoTurno, limparLadoTurno, mensagensPendentesDoLado, mensagensPendentesParaRecuperacao,
  entregaTerminalGravada, escreverMetadadosTurnoNaVez,
} from './turno-sidecar.mjs';
import {naFilaDaConversa} from './fila-conversa.mjs';
const LOJA_CONVERSA_SCHEMA = 1;
const LOJA_CONVERSA_MAX_BYTES = 13 * 1024 * 1024;
const LOJA_CONVERSA_NOME_RE = /^(opencode|claude)-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/;
const LOJA_CONVERSA_SESSAO_RE = /^ses[A-Za-z0-9_-]{1,80}$/;
const LOJA_CONVERSA_MAX_CURSO = 400;
const LOJA_CONVERSA_MAX_PREVIA = 4000;
const LOJA_CONVERSA_MAX_MODELO = 400;
const LOJA_CONVERSA_MAX_ESFORCO = 24;
const LOJA_CONVERSA_MAX_CAMINHO = 4096;
export const LOJA_CONVERSA_MAX_TURNOS = 200;
const LOJA_CONVERSA_MAX_IMPORTADO = 50000;
const LOJA_CONVERSA_MAX_MENSAGENS = 5000;
const LOJA_CONVERSA_MAX_BYTES_MENSAGENS = 12 * 1024 * 1024;
const LOJA_CONVERSA_MAX_ARGUMENTOS = 262144;
const LOJA_CONVERSA_MAX_ANEXO_FONTE = 2000;
const LOJA_CONVERSA_MAX_ANEXO = /^[0-9a-f]{64}\.[a-z0-9]{1,8}$/;
const LOJA_CONVERSA_MAX_HANDOFF = 10 * 1024 * 1024;
const LOJA_CONVERSA_CORRUPTO = 'CLAUDE_DESCRIPTOR_INVALID';
/** Contador monotônico por descritor gravado neste processo: permite que caches
 *  de metadados (`loja-sessoes.mjs`) invalidem na hora mesmo se duas gravações
 *  caírem no mesmo milissegundo com o mesmo tamanho de arquivo.
 * @type {Map<string, number>} */
const versaoEscritaPorNome = new Map();
let contadorEscritaConversa = 0;

/** @param {string} nome @returns {number} */
export function versaoEscritaConversa(nome) {
  return versaoEscritaPorNome.get(String(nome || '')) || 0;
}

/** @param {string} nome */
function registrarEscritaConversa(nome) {
  contadorEscritaConversa += 1;
  versaoEscritaPorNome.set(nome, contadorEscritaConversa);
}

/** @param {unknown} valor @returns {boolean} */
function lcObjeto(valor) {
  return !!valor && typeof valor === 'object' && !Array.isArray(valor);
}

/** `corruptError` fiel (`conversations.cjs:84-88`): mensagem e `code` do descritor inválido. */
function erroDescritorInvalido(/** @type {string} */ nome) {
  const erro = /** @type {Error & {code?: string}} */ (Error(`Descritor de sessão inválido: ${nome}`));
  erro.code = LOJA_CONVERSA_CORRUPTO;
  return erro;
}

/** @param {unknown} valor @param {number} max @returns {boolean} */
function lcTextoAte(valor, max) {
  return typeof valor === 'string' && valor.length <= max;
}

/** @param {unknown} valor @returns {number} bytes UTF-8 */
function lcBytes(valor) {
  return new TextEncoder().encode(typeof valor === 'string' ? valor : JSON.stringify(valor)).length;
}

/** @param {unknown} valor @returns {string} JSON canônico (ordem de chaves não conta) */
function lcCanonico(valor) {
  if (Array.isArray(valor)) return `[${valor.map(lcCanonico).join(',')}]`;
  if (lcObjeto(valor)) {
    const objeto = /** @type {Record<string, unknown>} */ (valor);
    return `{${Object.keys(objeto).sort().map((chave) => `${JSON.stringify(chave)}:${lcCanonico(objeto[chave])}`).join(',')}}`;
  }
  return JSON.stringify(valor) ?? 'null';
}

/** @param {unknown} parte @returns {boolean} espelho de `validatePart` fiel */
function lcParteValida(parte) {
  if (!lcObjeto(parte)) return false;
  const bloco = /** @type {Record<string, any>} */ (parte);
  if (bloco.type === 'text') return typeof bloco.text === 'string' && bloco.text.length <= MAX_TEXTO;
  if (bloco.type === 'thinking') return typeof bloco.thinking === 'string' && bloco.thinking.length <= MAX_TEXTO;
  if (bloco.type === 'image') return lcParteImagemValida(bloco);
  if (bloco.type === 'toolCall') {
    if (bloco.id !== undefined && !lcTextoAte(bloco.id, MAX_FERRAMENTA)) return false;
    if (bloco.name !== undefined && !lcTextoAte(bloco.name, MAX_FERRAMENTA)) return false;
    if (bloco.arguments !== undefined) {
      try { if (JSON.stringify(bloco.arguments).length > LOJA_CONVERSA_MAX_ARGUMENTOS) return false; }
      catch { return false; }
    }
    return bloco.argumentsTruncated === undefined || bloco.argumentsTruncated === true;
  }
  if (bloco.type === 'toolResult') {
    if (bloco.toolCallId !== undefined && !lcTextoAte(bloco.toolCallId, MAX_FERRAMENTA)) return false;
    if (bloco.text !== undefined && !lcTextoAte(bloco.text, MAX_TEXTO)) return false;
    return bloco.isError === undefined || typeof bloco.isError === 'boolean';
  }
  return false;
}

/** @param {Record<string, any>} parte @returns {boolean} */
function lcParteImagemValida(parte) {
  if (parte.attachment !== undefined) {
    if (!lcTextoAte(parte.attachment, 100) || !LOJA_CONVERSA_MAX_ANEXO.test(parte.attachment)) return false;
    if (parte.data !== undefined) return false;
    if (!Number.isInteger(parte.bytes) || parte.bytes <= 0 || parte.bytes > MAX_IMAGEM_BYTES) return false;
  } else if (!lcTextoAte(parte.data, MAX_IMAGEM_CHARS) || !parte.data) {
    return false;
  }
  if (typeof parte.mimeType !== 'string' || parte.mimeType.length > 100) return false;
  return parte.source === undefined || lcTextoAte(parte.source, LOJA_CONVERSA_MAX_ANEXO_FONTE);
}

/** @param {unknown} mensagem @returns {boolean} espelho de `validateMessage` fiel */
function lcMensagemValida(mensagem) {
  if (!lcObjeto(mensagem)) return false;
  const m = /** @type {Record<string, any>} */ (mensagem);
  if (m.role !== 'user' && m.role !== 'assistant' && m.role !== 'toolResult') return false;
  if (!Array.isArray(m.content) || m.content.length > MAX_PARTES) return false;
  if (m.timestamp !== undefined && !(Number.isFinite(m.timestamp) && m.timestamp > 0)) return false;
  if ((m.model !== undefined && !lcTextoAte(m.model, MAX_MODELO))
    || (m.modelName !== undefined && !lcTextoAte(m.modelName, MAX_MODELO))) return false;
  if (m.toolCallId !== undefined && !lcTextoAte(m.toolCallId, MAX_FERRAMENTA)) return false;
  if (m.isError !== undefined && typeof m.isError !== 'boolean') return false;
  return m.content.every(lcParteValida);
}

/** @param {unknown} mensagens @param {number} bytesDescritor @returns {boolean} */
function lcMensagensValidas(mensagens, bytesDescritor = Infinity) {
  if (!Array.isArray(mensagens) || mensagens.length > LOJA_CONVERSA_MAX_MENSAGENS) return false;
  if (mensagens.length && bytesDescritor * 6 > LOJA_CONVERSA_MAX_BYTES_MENSAGENS
    && lcBytes(mensagens) > LOJA_CONVERSA_MAX_BYTES_MENSAGENS) return false;
  return mensagens.every(lcMensagemValida);
}

/** @param {unknown} origem @returns {boolean} leitura de descritor existente (inclui linhagem pi antiga) */
function lcOrigemLegivel(origem) {
  return lcObjeto(origem)
    && lcTextoAte(/** @type {any} */ (origem).session, LOJA_CONVERSA_MAX_CAMINHO)
    && /** @type {any} */ (origem).session.length > 0
    && ['pi', 'claude', 'opencode'].includes(/** @type {any} */ (origem).engine);
}

/** @param {unknown} origem @returns {boolean} origem nova: Pi antigo (.jsonl) cortado 18/12 não entra */
function lcOrigemNovaValida(origem) {
  return lcOrigemLegivel(origem) && /** @type {any} */ (origem).engine !== 'pi';
}

/** @param {unknown} handoff @returns {boolean} */
function lcHandoffValido(handoff) {
  if (!lcObjeto(handoff)) return false;
  const h = /** @type {Record<string, any>} */ (handoff);
  return ['digest', 'none'].includes(h.kind)
    && Number.isInteger(h.bytes) && h.bytes >= 0 && h.bytes <= LOJA_CONVERSA_MAX_HANDOFF
    && Number.isFinite(h.createdAt) && h.createdAt >= 0;
}

/** @param {unknown} valor @returns {boolean} */
function lcIdNativoValido(valor, motor) {
  if (motor === 'opencode') return valor === null || (typeof valor === 'string' && LOJA_CONVERSA_SESSAO_RE.test(valor));
  return ehUuidConversa(valor);
}

/**
 * Nome gerenciado `opencode-<uuid>.json` (ou `claude-<uuid>.json`) a partir
 * do nome completo ou do UUID da conversa principal (que é opencode).
 * @param {unknown} idOuNome
 * @returns {string}
 */
export function nomeDeConversaNativa(idOuNome) {
  if (typeof idOuNome === 'string' && LOJA_CONVERSA_NOME_RE.test(idOuNome)) return idOuNome;
  if (typeof idOuNome === 'string' && /[\\/]/.test(idOuNome)) {
    const base = idOuNome.replace(/\\/g, '/').split('/').pop() || '';
    if (LOJA_CONVERSA_NOME_RE.test(base)) return base;
  }
  if (ehUuidConversa(idOuNome)) return nomeDescritorNativo(/** @type {string} */ (idOuNome), 'opencode');
  throw Error(`conversa nativa: recebido ${JSON.stringify(idOuNome)}; esperado UUID ou (opencode|claude)-<uuid>.json.`);
}

/**
 * Valida o descritor como `validDescriptor`/`readNativeConversation` fiéis.
 * @param {unknown} raw
 * @param {string} nome
 * @param {number} [bytesDescritor]
 * @returns {boolean}
 */
export function validarConversaNativa(raw, nome, bytesDescritor = Infinity) {
  const casa = LOJA_CONVERSA_NOME_RE.exec(String(nome || ''));
  if (!casa || !lcObjeto(raw)) return false;
  const [, motor, uuid] = casa;
  const d = /** @type {Record<string, any>} */ (raw);
  if (d.schemaVersion !== LOJA_CONVERSA_SCHEMA || d.engine !== motor) return false;
  if (!ehUuidConversa(d.id) || d.id.toLowerCase() !== uuid.toLowerCase()) return false;
  if (!lcIdNativoValido(d.nativeSessionId, motor)) return false;
  if (typeof d.nativeEstablished !== 'boolean') return false;
  if (!lcTextoAte(d.courseId, LOJA_CONVERSA_MAX_CURSO)) return false;
  if (!Number.isFinite(d.started) || d.started < 0) return false;
  if (!lcTextoAte(d.preview, LOJA_CONVERSA_MAX_PREVIA)) return false;
  if (d.model !== undefined && !lcTextoAte(d.model, LOJA_CONVERSA_MAX_MODELO)) return false;
  if (d.effort !== undefined && !lcTextoAte(d.effort, LOJA_CONVERSA_MAX_ESFORCO)) return false;
  if (d.pinnedExecutable !== undefined && !lcTextoAte(d.pinnedExecutable, LOJA_CONVERSA_MAX_CAMINHO)) return false;
  if (d.delivery !== undefined && !entregaLadoValida(d.delivery)) return false;
  if (d.nativeTurns !== undefined && !turnosLadoValidos(d.nativeTurns)) return false;
  if (d.messages !== undefined && !lcMensagensValidas(d.messages, bytesDescritor)) return false;
  if (d.importedTranscript !== undefined && !lcTextoAte(d.importedTranscript, LOJA_CONVERSA_MAX_IMPORTADO)) return false;
  if (d.importedPrefixLength !== undefined
    && (!Number.isInteger(d.importedPrefixLength) || d.importedPrefixLength < 0 || d.importedPrefixLength > LOJA_CONVERSA_MAX_MENSAGENS)) return false;
  if (d.origin !== undefined && !lcOrigemLegivel(d.origin)) return false;
  if (d.handoff !== undefined && !lcHandoffValido(d.handoff)) return false;
  return true;
}

/**
 * `readNativeConversation` puro: texto + nome gerenciado → registro ou null.
 * @param {unknown} texto
 * @param {string} nome
 * @returns {Record<string, any> | null}
 */
export function analisarConversaNativa(texto, nome) {
  if (typeof texto !== 'string' || !texto) return null;
  const bytes = lcBytes(texto);
  if (bytes > LOJA_CONVERSA_MAX_BYTES) return null;
  /** @type {any} */
  let raw;
  try { raw = JSON.parse(texto); } catch { return null; }
  if (!validarConversaNativa(raw, nome, bytes)) return null;
  const marcas = normalizarMarcasTurno(raw.turnMarks);
  if (marcas.length) raw.turnMarks = marcas;
  else delete raw.turnMarks;
  return raw;
}

/**
 * `createNativeConversation` puro: campos e ordem da fiel, `nativeSessionId`
 * `null` para opencode, `model`/`effort`/carry no fim quando presentes.
 * @param {{id?: string, engine?: string, courseId?: string, model?: string, effort?: string,
 *   started?: number, preview?: string, importedTranscript?: string,
 *   origin?: {session: string, engine: string}, handoff?: {kind: string, bytes: number, createdAt: number}}} [opcoes]
 * @returns {Record<string, any>}
 */
export function criarConversaNativa(opcoes = {}) {
  const engine = opcoes.engine ?? 'opencode';
  if (engine !== 'opencode' && engine !== 'claude') {
    throw Error(`conversa nativa: recebido engine ${JSON.stringify(engine)}; esperado "opencode" ou "claude".`);
  }
  const id = opcoes.id ?? globalThis.crypto.randomUUID();
  if (!ehUuidConversa(id)) {
    throw Error(`conversa nativa: recebido id ${JSON.stringify(id)}; esperado UUID em minúsculas.`);
  }
  const effort = opcoes.effort;
  if (effort !== undefined && !lcTextoAte(effort, LOJA_CONVERSA_MAX_ESFORCO)) {
    throw Error(`conversa nativa: recebido effort ${JSON.stringify(effort)}; esperado string(0..${LOJA_CONVERSA_MAX_ESFORCO}).`);
  }
  const importedTranscript = opcoes.importedTranscript;
  if (importedTranscript !== undefined && !lcTextoAte(importedTranscript, LOJA_CONVERSA_MAX_IMPORTADO)) {
    throw Error(`conversa nativa: recebido importedTranscript ${JSON.stringify(importedTranscript)}; esperado string(0..${LOJA_CONVERSA_MAX_IMPORTADO}).`);
  }
  if (opcoes.origin !== undefined && !lcOrigemNovaValida(opcoes.origin)) {
    throw Error(`conversa nativa: recebido origin ${JSON.stringify(opcoes.origin)}; esperado {session: string(1..${LOJA_CONVERSA_MAX_CAMINHO}), engine: claude|opencode}.`);
  }
  if (opcoes.handoff !== undefined && !lcHandoffValido(opcoes.handoff)) {
    throw Error(`conversa nativa: recebido handoff ${JSON.stringify(opcoes.handoff)}; esperado {kind: digest|none, bytes: integer(0..${LOJA_CONVERSA_MAX_HANDOFF}), createdAt: number(0..)}.`);
  }
  const started = Number.isFinite(opcoes.started) && /** @type {number} */ (opcoes.started) >= 0
    ? /** @type {number} */ (opcoes.started) : Date.now();
  const descritor = {
    schemaVersion: LOJA_CONVERSA_SCHEMA,
    engine,
    id,
    nativeSessionId: engine === 'opencode' ? null : globalThis.crypto.randomUUID(),
    nativeEstablished: false,
    courseId: typeof opcoes.courseId === 'string' ? opcoes.courseId.slice(0, LOJA_CONVERSA_MAX_CURSO) : '',
    started,
    preview: typeof opcoes.preview === 'string' ? opcoes.preview.slice(0, LOJA_CONVERSA_MAX_PREVIA) : '',
  };
  if (typeof opcoes.model === 'string' && opcoes.model) descritor.model = opcoes.model.slice(0, LOJA_CONVERSA_MAX_MODELO);
  if (effort !== undefined) descritor.effort = effort;
  if (importedTranscript !== undefined) descritor.importedTranscript = importedTranscript;
  if (opcoes.origin !== undefined) descritor.origin = {session: opcoes.origin.session, engine: opcoes.origin.engine};
  if (opcoes.handoff !== undefined) {
    descritor.handoff = {kind: opcoes.handoff.kind, bytes: opcoes.handoff.bytes, createdAt: opcoes.handoff.createdAt};
  }
  return descritor;
}

/** @param {unknown} conteudo @param {string} campo @param {string} esperado */
function lcErroPatch(conteudo, campo, esperado) {
  return Error(`patch da conversa nativa inválido: recebido ${campo}=${JSON.stringify(conteudo)}; esperado ${esperado}.`);
}

/** @param {unknown} mensagens @returns {Record<string, any>[]} */
function lcLimitarMensagens(mensagens) {
  let lista = Array.isArray(mensagens) ? mensagens.slice(-LOJA_CONVERSA_MAX_MENSAGENS) : [];
  while (lista.length > 1 && lcBytes(lista) > LOJA_CONVERSA_MAX_BYTES_MENSAGENS) lista = lista.slice(1);
  return lista;
}

/**
 * `updateNativeConversation` puro (mesmos campos permitidos, `null` remove
 * opcionais, `nativeSessionId` imutável depois do primeiro `ses_`; chaves
 * desconhecidas são ignoradas). Lança com recebido/esperado em patch inválido.
 * @param {Record<string, any>} atual
 * @param {unknown} patch
 * @returns {Record<string, any>}
 */
export function aplicarPatchConversa(atual, patch) {
  if (!lcObjeto(patch)) throw Error(`patch da conversa nativa: recebido ${JSON.stringify(patch)}; esperado objeto.`);
  const p = /** @type {Record<string, any>} */ (patch);
  const next = {...atual};
  if (Object.hasOwn(p, 'nativeSessionId')) {
    const pedido = p.nativeSessionId;
    if (!lcIdNativoValido(pedido, next.engine)) {
      throw lcErroPatch(pedido, 'nativeSessionId', next.engine === 'opencode' ? '"ses_…"' : 'uuid');
    }
    if (next.nativeSessionId === null) next.nativeSessionId = pedido;
    else if (next.nativeSessionId !== pedido) {
      throw Error(`nativeSessionId é imutável: recebido ${JSON.stringify(pedido)}, diferente do atual ${JSON.stringify(next.nativeSessionId)}; comece outra sessão para usar outra identidade nativa.`);
    }
  }
  if (Object.hasOwn(p, 'nativeEstablished')) {
    if (typeof p.nativeEstablished !== 'boolean') throw lcErroPatch(p.nativeEstablished, 'nativeEstablished', 'boolean');
    next.nativeEstablished = p.nativeEstablished;
  }
  if (Object.hasOwn(p, 'courseId')) {
    if (!lcTextoAte(p.courseId, LOJA_CONVERSA_MAX_CURSO)) throw lcErroPatch(p.courseId, 'courseId', `string(0..${LOJA_CONVERSA_MAX_CURSO})`);
    next.courseId = p.courseId;
  }
  if (Object.hasOwn(p, 'started')) {
    if (!Number.isFinite(p.started) || p.started < 0) throw lcErroPatch(p.started, 'started', 'number(0..)');
    next.started = p.started;
  }
  if (Object.hasOwn(p, 'preview')) {
    if (!lcTextoAte(p.preview, LOJA_CONVERSA_MAX_PREVIA)) throw lcErroPatch(p.preview, 'preview', `string(0..${LOJA_CONVERSA_MAX_PREVIA})`);
    next.preview = p.preview;
  }
  if (Object.hasOwn(p, 'model')) {
    if (p.model === null) delete next.model;
    else if (!lcTextoAte(p.model, LOJA_CONVERSA_MAX_MODELO)) throw lcErroPatch(p.model, 'model', `string(0..${LOJA_CONVERSA_MAX_MODELO})|null`);
    else next.model = p.model;
  }
  if (Object.hasOwn(p, 'effort')) {
    if (p.effort === null) delete next.effort;
    else if (!lcTextoAte(p.effort, LOJA_CONVERSA_MAX_ESFORCO)) throw lcErroPatch(p.effort, 'effort', `string(0..${LOJA_CONVERSA_MAX_ESFORCO})|null`);
    else next.effort = p.effort;
  }
  if (Object.hasOwn(p, 'pinnedExecutable')) {
    if (p.pinnedExecutable === null) delete next.pinnedExecutable;
    else if (!lcTextoAte(p.pinnedExecutable, LOJA_CONVERSA_MAX_CAMINHO)) throw lcErroPatch(p.pinnedExecutable, 'pinnedExecutable', `string(0..${LOJA_CONVERSA_MAX_CAMINHO})|null`);
    else next.pinnedExecutable = p.pinnedExecutable;
  }
  if (Object.hasOwn(p, 'delivery')) {
    if (p.delivery === null) delete next.delivery;
    else if (!entregaLadoValida(p.delivery)) throw lcErroPatch(p.delivery, 'delivery', `{id: string(1..${TURNO_LADO_MAX_ENTREGA_ID}), status}|null`);
    else next.delivery = {id: p.delivery.id, status: p.delivery.status};
  }
  if (Object.hasOwn(p, 'nativeTurns')) {
    if (p.nativeTurns === null) delete next.nativeTurns;
    else if (!turnosLadoValidos(p.nativeTurns)) throw lcErroPatch(p.nativeTurns, 'nativeTurns', 'array de {user, messageId}|null');
    else next.nativeTurns = p.nativeTurns.map((/** @type {any} */ turno) => ({user: turno.user, messageId: turno.messageId}));
  }
  if (Object.hasOwn(p, 'importedPrefixLength')) {
    if (!Number.isInteger(p.importedPrefixLength) || p.importedPrefixLength < 0 || p.importedPrefixLength > LOJA_CONVERSA_MAX_MENSAGENS) {
      throw lcErroPatch(p.importedPrefixLength, 'importedPrefixLength', `integer(0..${LOJA_CONVERSA_MAX_MENSAGENS})`);
    }
    next.importedPrefixLength = p.importedPrefixLength;
  }
  if (Object.hasOwn(p, 'messages')) {
    if (p.messages === null) {
      delete next.messages;
      if (next.importedPrefixLength !== undefined) next.importedPrefixLength = 0;
    } else if (!Array.isArray(p.messages)) {
      throw lcErroPatch(p.messages, 'messages', 'array|null');
    } else {
      if (!p.messages.every(lcMensagemValida)) throw lcErroPatch(p.messages, 'messages', 'array de mensagens válidas|null');
      const mensagens = lcLimitarMensagens(p.messages);
      if (next.importedPrefixLength !== undefined) next.importedPrefixLength = Math.max(0, Math.min(mensagens.length, next.importedPrefixLength - (p.messages.length - mensagens.length)));
      if (mensagens.length) next.messages = mensagens;
      else delete next.messages;
    }
  }
  if (Object.hasOwn(p, 'turnMarks') || Object.hasOwn(p, 'messages')) {
    const origem = Object.hasOwn(p, 'turnMarks') ? p.turnMarks : next.turnMarks;
    const marcas = Object.hasOwn(p, 'messages') ? podarMarcasTurno(origem, next.messages) : normalizarMarcasTurno(origem);
    if (marcas.length) next.turnMarks = marcas;
    else delete next.turnMarks;
  }
  if (Object.hasOwn(p, 'importedTranscript')) {
    if (!lcTextoAte(p.importedTranscript, LOJA_CONVERSA_MAX_IMPORTADO)) throw lcErroPatch(p.importedTranscript, 'importedTranscript', `string(0..${LOJA_CONVERSA_MAX_IMPORTADO})`);
    if (atual.importedTranscript !== undefined && atual.importedTranscript !== p.importedTranscript) {
      throw Error(`importedTranscript é imutável: recebido ${JSON.stringify(p.importedTranscript)}, diferente do atual.`);
    }
    next.importedTranscript = p.importedTranscript;
  }
  if (Object.hasOwn(p, 'origin')) {
    if (!lcOrigemNovaValida(p.origin)) throw lcErroPatch(p.origin, 'origin', `{session: string(1..${LOJA_CONVERSA_MAX_CAMINHO}), engine: claude|opencode}`);
    if (atual.origin !== undefined && lcCanonico(atual.origin) !== lcCanonico(p.origin)) {
      throw Error(`origin é imutável: recebido ${JSON.stringify(p.origin)}, diferente do atual.`);
    }
    next.origin = {session: p.origin.session, engine: p.origin.engine};
  }
  if (Object.hasOwn(p, 'handoff')) {
    if (!lcHandoffValido(p.handoff)) throw lcErroPatch(p.handoff, 'handoff', `{kind: digest|none, bytes: integer(0..${LOJA_CONVERSA_MAX_HANDOFF}), createdAt: number(0..)}`);
    if (atual.handoff !== undefined && lcCanonico(atual.handoff) !== lcCanonico(p.handoff)) {
      throw Error(`handoff é imutável: recebido ${JSON.stringify(p.handoff)}, diferente do atual.`);
    }
    next.handoff = {kind: p.handoff.kind, bytes: p.handoff.bytes, createdAt: p.handoff.createdAt};
  }
  const nome = nomeDeConversaNativa(`${next.engine}-${next.id}.json`);
  if (!validarConversaNativa(next, nome)) {
    throw Error(`patch produziria um descritor inválido: campos ${JSON.stringify(Object.keys(p))}.`);
  }
  return next;
}

/**
 * `readNativeConversation` sobre `casca_conversa_ler`: ausente/corrompido → null.
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @param {unknown} idOuNome
 * @returns {Promise<Record<string, any> | null>}
 */
export async function lerConversaNativa(invoke, idOuNome) {
  let nome;
  try { nome = nomeDeConversaNativa(idOuNome); } catch { return null; }
  let texto;
  try { texto = await invoke('casca_conversa_ler', {nome}); } catch { return null; }
  const lido = analisarConversaNativa(texto, nome);
  if (!lido) return null;
  const patch = patchDoTurno(await lerLadoTurno(invoke, nome));
  return patch ? {...lido, ...patch} : lido;
}

/**
 * O arquivo existe (mesmo corrompido)? Evita a criação sobrescrever um
 * descritor existente, como o link exclusivo da fiel.
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @param {unknown} idOuNome
 * @returns {Promise<boolean>}
 */
export async function existeConversaNativa(invoke, idOuNome) {
  let nome;
  try { nome = nomeDeConversaNativa(idOuNome); } catch { return false; }
  try {
    const texto = await invoke('casca_conversa_ler', {nome});
    return texto !== null && texto !== undefined;
  } catch { return false; }
}

/**
 * Grava o descritor validado em `conversations/<engine>-<uuid>.json`
 * (`JSON.stringify` sem newline) e devolve a resposta do Rust (caminho).
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @param {Record<string, any>} descritor
 * @returns {Promise<string>}
 */
export async function gravarConversaNativa(invoke, descritor) {
  if (!lcObjeto(descritor)) throw Error(`conversa nativa: recebido descritor ${JSON.stringify(descritor)}; esperado objeto.`);
  const nome = nomeDeConversaNativa(`${String(descritor.engine)}-${String(descritor.id)}.json`);
  const texto = JSON.stringify(descritor);
  if (!validarConversaNativa(descritor, nome, lcBytes(texto))) {
    throw Error(`conversa nativa: recebido descritor com campos ${JSON.stringify(Object.keys(descritor))}; esperado descritor válido de ${nome}.`);
  }
  const retorno = await invoke('casca_conversa_gravar', {nome, texto});
  registrarEscritaConversa(nome);
  return retorno;
}

/**
 * `updateNativeConversation` sobre `casca_conversa_ler`/`casca_conversa_gravar`:
 * ausente → null; corrompido → erro; patch inválido → erro antes de gravar.
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @param {unknown} idOuNome
 * @param {Record<string, unknown>} patch
 * @returns {Promise<Record<string, any> | null>}
 */
export async function atualizarConversaNativa(invoke, idOuNome, patch) {
  if (!lcObjeto(patch)) throw Error(`patch da conversa nativa: recebido ${JSON.stringify(patch)}; esperado objeto.`);
  let nome;
  try { nome = nomeDeConversaNativa(idOuNome); } catch { return null; }
  return await naFilaDaConversa(nome, () => atualizarConversaNaVez(invoke, nome, patch));
}

/** `updateNativeConversation` para quem já está na fila da conversa.
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @param {string} nome @param {Record<string, unknown>} patch
 * @returns {Promise<Record<string, any> | null>} */
export async function atualizarConversaNaVez(invoke, nome, patch) {
  let texto;
  try { texto = await invoke('casca_conversa_ler', {nome}); } catch { return null; }
  if (texto === null || texto === undefined) return null;
  const atual = analisarConversaNativa(texto, nome);
  if (!atual) throw erroDescritorInvalido(nome);
  const lado = await lerLadoTurno(invoke, nome);
  const patchTurno = patchDoTurno(lado);
  const preparo = await prepararPatchComAnexos(invoke, nome, patchTurno ? {...atual, ...patchTurno} : atual, patch, lcMensagemValida);
  const next = aplicarPatchConversa(preparo.base, preparo.patch);
  await gravarConversaNativa(invoke, next);
  const pendentes = Object.hasOwn(patch, 'messages') ? null : mensagensPendentesDoLado(lado);
  await limparLadoTurno(invoke, nome);
  if (pendentes) await escreverMetadadosTurnoNaVez(invoke, nome, {pendingMessages: pendentes});
  return next;
}

export async function acrescentarMarcaTurno(invoke, idOuNome, marca) {
  let nome;
  try { nome = nomeDeConversaNativa(idOuNome); } catch { return null; }
  return await naFilaDaConversa(nome, async () => {
    const atual = await lerConversaNativa(invoke, nome);
    if (!atual) return null;
    return await atualizarConversaNaVez(invoke, nome, {turnMarks: atualizarMarcaTurno(atual.turnMarks, marca)});
  });
}

export async function recuperarConversaNativa(invoke, idOuNome) {
  let nome;
  try { nome = nomeDeConversaNativa(idOuNome); } catch { return null; }
  return await naFilaDaConversa(nome, () => recuperarConversaNaVez(invoke, nome));
}

/**
 * A conversa até a pergunta em curso, inclusive a que ainda está só no sidecar:
 * a base de quem assume o turno. Só lê.
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @param {string} nome @param {string} idFala o `uuid` da pergunta
 * @returns {Promise<Record<string, any>[] | null>} `null` se a pergunta não está lá
 */
export function mensagensAteAPergunta(invoke, nome, idFala) {
  return naFilaDaConversa(nome, async () => {
    let bruto;
    try { bruto = analisarConversaNativa(await invoke('casca_conversa_ler', {nome}), nome); } catch { return null; }
    if (!bruto) return null;
    const mensagens = mensagensPendentesParaRecuperacao(await lerLadoTurno(invoke, nome), bruto.messages, bruto.delivery) || bruto.messages || [];
    const at = mensagens.findLastIndex((/** @type {any} */ m) => m?.uuid === idFala);
    return at < 0 ? null : mensagens.slice(0, at + 1);
  });
}

/** @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @param {string} nome @returns {Promise<Record<string, any> | null>} */
async function recuperarConversaNaVez(invoke, nome) {
  let texto;
  try { texto = await invoke('casca_conversa_ler', {nome}); } catch { return null; }
  if (texto === null || texto === undefined) return null;
  const bruto = analisarConversaNativa(texto, nome);
  if (!bruto) throw erroDescritorInvalido(nome);
  const lado = await lerLadoTurno(invoke, nome);
  const patchTurno = patchDoTurno(lado);
  const atual = patchTurno ? {...bruto, ...patchTurno} : bruto;
  const status = atual.delivery?.status;
  const incerta = status === 'transmitting' || status === 'accepted';
  const pendencias = mensagensPendentesParaRecuperacao(lado, bruto.messages, bruto.delivery);
  const gravadas = pendencias === null ? mensagensPendentesDoLado(lado) : null;
  const terminal = gravadas ? entregaTerminalGravada(bruto) : null;
  if (incerta || pendencias || gravadas) {
    return await atualizarConversaNaVez(invoke, nome, {
      ...((incerta && !terminal) ? {delivery: {id: atual.delivery.id, status: 'uncertain'}} : (terminal ? {delivery: terminal} : {})),
      ...((pendencias || (gravadas && bruto.messages)) ? {messages: pendencias || bruto.messages} : {}),
    });
  }
  if (lado !== null) return await atualizarConversaNaVez(invoke, nome, {});
  return atual;
}
