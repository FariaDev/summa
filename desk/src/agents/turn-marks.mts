// @ts-check
/* Marcas de turno recusado (#551): ficam no TOPO do descritor, fora de
   `messages`, para o validador antigo (c781453) continuar lendo a conversa —
   ele ignora campos desconhecidos. A chave é o `uuid` da pergunta; a posição no
   histórico vem dessa identidade, nunca do índice. Texto marcado do catálogo
   é traduzido na hora de pintar/exportar. */

const MAX_TURN_MARKS = 200;
const MAX_TURN_KEY = 200;
const MAX_TURN_TEXT = 400;
const STATES = Object.freeze(['pending', 'fallback', 'pick']);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Só marcas completas entram: chave, texto curto, estado conhecido e instante.
 * Entrada malformada é descartada sem invalidar o descritor; a última marca da
 * mesma chave vence (o aviso atrasado atualiza a anterior).
 * @param value
 * @returns
 * @example sanitizeTurnMarks([{turnKey: 'u1', text: 'Modelo indisponível.', state: 'pending', at: 1}])
 */
export function sanitizeTurnMarks(value) {
  const out = new Array();
  for (const raw of Array.isArray(value) ? value : []) {
    if (!isObject(raw)) continue;
    const turnKey = typeof raw.turnKey === 'string' ? raw.turnKey.trim() : '';
    const text = typeof raw.text === 'string' ? raw.text.trim() : '';
    const at = Number(raw.at);
    if (!turnKey || turnKey.length > MAX_TURN_KEY || !text || text.length > MAX_TURN_TEXT) continue;
    if (!Number.isFinite(at) || at <= 0) continue;
    const state = STATES.includes(String(raw.state)) ? raw.state : 'pending';
    const mark = {turnKey, text, state, at};
    const index = out.findIndex((entry) => entry.turnKey === turnKey);
    if (index >= 0) out[index] = mark;
    else if (out.length < MAX_TURN_MARKS) out.push(mark);
  }
  return out;
}

/**
 * Grava/atualiza uma marca. O `at` da recusa original não anda quando o aviso
 * atrasado chega: a marca continua no mesmo ponto do turno.
 * @param current
 * @param mark
 * @returns
 * @example upsertTurnMark([], {turnKey: 'u1', text: 'Modelo indisponível.', state: 'pending', at: 10})
 */
export function upsertTurnMark(current, mark) {
  const list = sanitizeTurnMarks(current);
  const before = list.find((item) => item.turnKey === mark.turnKey);
  const kept = before && before.at > 0 ? {...mark, at: before.at} : mark;
  return sanitizeTurnMarks([...list, kept]);
}

/**
 * As chaves de uma pergunta: `uuid` local e `serverId` (`msg_…`), quando há.
 * @param message
 * @returns
 * @example turnMarkKeysOf({role:'user', uuid:'u1', serverId:'msg_1'}) // ['u1','msg_1']
 */
export function turnMarkKeysOf(message) {
  return message?.role === 'user' ? [message.uuid, message.serverId].filter((key) => typeof key === 'string' && key) : [];
}

/**
 * O casamento de uma marca com uma pergunta: `uuid` local OU `serverId`
 * (`msg_…`). Fonte única do diário e da exportação.
 * @param message
 * @param byKey
 * @returns `{mark, keys}` ou null
 * @example matchTurnMark({role:'user', serverId:'msg_1'}, byKey)
 */
export function matchTurnMark(message, byKey) {
  const keys = turnMarkKeysOf(message);
  for (const key of keys) {
    const mark = byKey.get(key);
    if (mark) return {mark, keys};
  }
  return null;
}

/**
 * Injeta cada marca depois da pergunta dona (`uuid`/`serverId`) para o diário
 * reconstruir o turno certo. Marca sem pergunta correspondente não é adivinhada.
 * @param messages
 * @param marks
 * @returns
 * @example injectTurnMarks([{role:'user', uuid:'u1', content:[]}], [{turnKey:'u1',…}])
 */
export function injectTurnMarks(messages, marks) {
  const byKey = new Map(sanitizeTurnMarks(marks).map((mark) => [mark.turnKey, mark]));
  const out = new Array();
  for (const message of Array.isArray(messages) ? messages : []) {
    out.push(message);
    const found = matchTurnMark(message, byKey);
    if (!found) continue;
    out.push({role: 'assistant', content: [], timestamp: found.mark.at, turnMark: {...found.mark}});
    for (const key of found.keys) byKey.delete(key);
  }
  return out;
}

/**
 * O serviço grava a marca só enquanto a ponte está viva e há descritor.
 * @param options `{event, state, stopped?, persist?, onError?}`
 * @returns `true` quando a marca entrou
 * @example saveTurnMark({event: {turnKey: 'u1', message: '…'}, state: 'pending', persist});
 */
export function saveTurnMark(options) {
  const event = options?.event || {};
  const state = options?.state || 'pending';
  const stopped = options?.stopped === true;
  const persist = options?.persist;
  const onError = options?.onError;
  if (stopped || typeof persist !== 'function') return false;
  const turnKey = String(event.turnKey || event.turnId || '');
  const text = String(event.message || '').trim();
  if (!turnKey || !text) return false;
  try {
    persist({turnKey, text, state, at: Number(event.at) || Date.now()});
    return true;
  } catch (error) {
    if (typeof onError === 'function') onError(error);
    return false;
  }
}

/**
 * Descarta marcas cujo `turnKey` não casa com nenhuma pergunta gravada. Sem
 * chave nas mensagens (descritor regravado por app antigo), preserva: não dá
 * para provar que a marca ficou órfã.
 * @param marks
 * @param messages
 * @returns
 * @example pruneTurnMarks(marks, messages)
 */
export function pruneTurnMarks(marks, messages) {
  const clean = sanitizeTurnMarks(marks);
  const users = (Array.isArray(messages) ? messages : []).filter((message) => message?.role === 'user');
  if (!users.length) return clean;
  const keys = new Set();
  for (const user of users) for (const key of [user.uuid, user.serverId]) if (typeof key === 'string' && key) keys.add(key);
  if (!keys.size) return clean;
  return clean.filter((mark) => keys.has(mark.turnKey));
}

