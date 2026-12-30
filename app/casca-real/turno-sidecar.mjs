// @ts-check
/* Sidecar `<descritor>.turn` da fiel 1.5.3 (`conversation-turn.cjs`): metadados do turno em
   arquivo próprio (3 MiB, pendingMessages só do aluno), fora do descritor; lê/grava por
   `casca_conversa_ler`/`gravar` com `<descritor>.turn` e remove por comando próprio. */
import {normalizarMensagensLegadas} from './leitor-mensagens.mjs';
import {naFilaDaConversa} from './fila-conversa.mjs';

export const TURNO_LADO_SUFIXO = '.turn';
export const TURNO_LADO_MAX_BYTES = 3 * 1024 * 1024;
export const TURNO_LADO_MAX_ENTREGA_ID = 200;
export const TURNO_LADO_STATUS_ENTREGA = ['transmitting', 'accepted', 'settled', 'uncertain', 'refused'];
export const TURNO_LADO_MAX_TURNOS = 200;
const TURNO_LADO_MAX_TURNO_ID = 200;
const TURNO_LADO_STATUS_TERMINAIS = ['settled', 'refused'];

const ladoObjeto = (/** @type {unknown} */ valor) => !!valor && typeof valor === 'object' && !Array.isArray(valor);
const ladoTextoAte = (/** @type {unknown} */ valor, /** @type {number} */ max) => typeof valor === 'string' && valor.length <= max;
const ladoBytes = (/** @type {unknown} */ valor) => new TextEncoder().encode(typeof valor === 'string' ? valor : JSON.stringify(valor) ?? 'null').length;

/** @param {unknown} entrega @returns {boolean} */
export function entregaLadoValida(entrega) {
  if (!ladoObjeto(entrega)) return false;
  const d = /** @type {Record<string, any>} */ (entrega);
  return ladoTextoAte(d.id, TURNO_LADO_MAX_ENTREGA_ID) && d.id.length > 0 && TURNO_LADO_STATUS_ENTREGA.includes(d.status);
}

/** @param {unknown} turnos @returns {boolean} */
export function turnosLadoValidos(turnos) {
  return Array.isArray(turnos) && turnos.length <= TURNO_LADO_MAX_TURNOS
    && turnos.every((turno) => ladoObjeto(turno)
      && ladoTextoAte(/** @type {any} */ (turno).user, TURNO_LADO_MAX_TURNO_ID)
      && ladoTextoAte(/** @type {any} */ (turno).messageId, TURNO_LADO_MAX_TURNO_ID));
}

/** @param {unknown} campo @param {unknown} valor @param {string} esperado */
function erroPatchLado(campo, valor, esperado) {
  const recebido = campo === 'patch do turno' ? JSON.stringify(valor) : `${String(campo)}=${JSON.stringify(valor)}`;
  return Error(`patch do turno inválido: recebido ${recebido}; esperado ${esperado}.`);
}

const pendentesNormalizadas = (/** @type {unknown} */ valor) => normalizarMensagensLegadas(valor).filter((mensagem) => mensagem.role === 'user');

/** @param {Record<string, any>} mensagem @returns {Record<string, any>} */
function semImagens(mensagem) {
  if (!Array.isArray(mensagem.content) || !mensagem.content.some((parte) => parte?.type === 'image')) return mensagem;
  return {...mensagem, content: mensagem.content.filter((parte) => parte?.type !== 'image')};
}

/** @param {Record<string, any>} next @returns {Record<string, any>} */
function ajustarPendentes(next) {
  if (!Array.isArray(next.pendingMessages) || !next.pendingMessages.length) {
    delete next.pendingMessages;
    return next;
  }
  if (ladoBytes(next) <= TURNO_LADO_MAX_BYTES) return next;
  let lista = next.pendingMessages.map(semImagens);
  while (lista.length > 1 && ladoBytes({...next, pendingMessages: lista}) > TURNO_LADO_MAX_BYTES) lista = lista.slice(1);
  if (ladoBytes({...next, pendingMessages: lista}) > TURNO_LADO_MAX_BYTES) lista = [];
  if (lista.length) next.pendingMessages = lista;
  else delete next.pendingMessages;
  return next;
}

/** `writeTurnMetadata` puro: delivery, nativeEstablished, nativeTurns, pendingMessages; `null` remove; inválido lança. @param {Record<string, any>} atual @param {unknown} patch @returns {Record<string, any>} */
export function aplicarPatchTurno(atual, patch) {
  if (!ladoObjeto(patch)) throw erroPatchLado('patch do turno', patch, 'object');
  const p = /** @type {Record<string, any>} */ (patch);
  const next = {...atual};
  if (Object.hasOwn(p, 'delivery')) {
    if (p.delivery === null) delete next.delivery;
    else if (!entregaLadoValida(p.delivery)) {
      throw erroPatchLado('delivery', p.delivery, `{id: string(1..${TURNO_LADO_MAX_ENTREGA_ID}), status: ${TURNO_LADO_STATUS_ENTREGA.join('|')}}|null`);
    } else next.delivery = {id: p.delivery.id, status: p.delivery.status};
  }
  if (Object.hasOwn(p, 'nativeEstablished')) {
    if (typeof p.nativeEstablished !== 'boolean') throw erroPatchLado('nativeEstablished', p.nativeEstablished, 'boolean');
    next.nativeEstablished = p.nativeEstablished;
  }
  if (Object.hasOwn(p, 'nativeTurns')) {
    if (p.nativeTurns === null) delete next.nativeTurns;
    else if (!turnosLadoValidos(p.nativeTurns)) {
      throw erroPatchLado('nativeTurns', p.nativeTurns, `array(0..${TURNO_LADO_MAX_TURNOS}) de {user: string(0..${TURNO_LADO_MAX_TURNO_ID}), messageId: string(0..${TURNO_LADO_MAX_TURNO_ID})}|null`);
    } else next.nativeTurns = p.nativeTurns.map((/** @type {any} */ turno) => ({user: turno.user, messageId: turno.messageId}));
  }
  if (Object.hasOwn(p, 'pendingMessages')) {
    if (p.pendingMessages === null) delete next.pendingMessages;
    else if (!Array.isArray(p.pendingMessages)) throw erroPatchLado('pendingMessages', p.pendingMessages, 'array|null');
    else {
      const mensagens = pendentesNormalizadas(p.pendingMessages);
      if (mensagens.length) next.pendingMessages = mensagens;
      else delete next.pendingMessages;
    }
    ajustarPendentes(next);
  }
  return next;
}

/** `turnMetadataPatch`: só delivery/nativeEstablished/nativeTurns válidos (sem pendingMessages). @param {unknown} bruto @returns {Record<string, any> | null} */
export function patchDoTurno(bruto) {
  if (!ladoObjeto(bruto)) return null;
  const raw = /** @type {Record<string, any>} */ (bruto);
  const patch = {};
  if (entregaLadoValida(raw.delivery)) patch.delivery = {id: raw.delivery.id, status: raw.delivery.status};
  if (typeof raw.nativeEstablished === 'boolean') patch.nativeEstablished = raw.nativeEstablished;
  if (turnosLadoValidos(raw.nativeTurns)) patch.nativeTurns = raw.nativeTurns.map((/** @type {any} */ t) => ({user: t.user, messageId: t.messageId}));
  return Object.keys(patch).length ? patch : null;
}

/** `pendingMessagesOf` sobre o sidecar já lido. @param {unknown} lado @returns {Record<string, any>[] | null} */
export function mensagensPendentesDoLado(lado) {
  if (!ladoObjeto(lado)) return null;
  const bruto = /** @type {Record<string, any>} */ (lado).pendingMessages;
  if (!Array.isArray(bruto) || !bruto.length) return null;
  const pendentes = pendentesNormalizadas(bruto);
  return pendentes.length ? pendentes : null;
}

/** @param {unknown} bruto @returns {{id: string, status: string} | null} */
export function entregaTerminalGravada(bruto) {
  if (!ladoObjeto(bruto)) return null;
  const entrega = /** @type {Record<string, any>} */ (bruto).delivery;
  if (!entregaLadoValida(entrega) || !TURNO_LADO_STATUS_TERMINAIS.includes(entrega.status)) return null;
  return {id: entrega.id, status: entrega.status};
}

const mensagemMostrada = (/** @type {unknown} */ m) => JSON.stringify({role: /** @type {any} */ (m)?.role, content: /** @type {any} */ (m)?.content});

/** @param {Record<string, any>[]} pendentes @param {Record<string, any>[]} atuais @param {boolean} identidade @returns {boolean} */
function conteudoPendenteConfere(pendentes, atuais, identidade) {
  if (!identidade) {
    if (pendentes.length > atuais.length) return false;
    const cauda = atuais.slice(-pendentes.length).map(mensagemMostrada);
    return pendentes.map(mensagemMostrada).every((valor, indice) => valor === cauda[indice]);
  }
  const usuarios = atuais.filter((mensagem) => mensagem?.role === 'user');
  if (pendentes.length > usuarios.length) return false;
  const ultimos = usuarios.slice(-pendentes.length);
  return pendentes.every((mensagem, indice) => mensagemMostrada(mensagem) === mensagemMostrada(ultimos[indice]));
}

/** `pendingMessagesForRecovery` puro: `[...atuais, ...pendentes]` ou null se já gravada. @param {unknown} lado @param {unknown} mensagensAtuais @param {unknown} entregaDescritor @returns {Record<string, any>[] | null} */
export function mensagensPendentesParaRecuperacao(lado, mensagensAtuais, entregaDescritor) {
  const pendentes = ladoObjeto(lado) && Array.isArray(/** @type {any} */ (lado).pendingMessages)
    ? pendentesNormalizadas(/** @type {any} */ (lado).pendingMessages) : [];
  if (!pendentes.length) return null;
  const atuais = Array.isArray(mensagensAtuais) ? mensagensAtuais : [];
  const entregaLado = ladoObjeto(lado) && entregaLadoValida(/** @type {any} */ (lado).delivery) ? /** @type {any} */ (lado).delivery : null;
  const entregaDescritorValida = entregaLadoValida(entregaDescritor) ? /** @type {Record<string, any>} */ (entregaDescritor) : null;
  const identidade = entregaLado !== null && entregaDescritorValida !== null;
  const mesmaEntrega = identidade && entregaLado.id === entregaDescritorValida.id;
  const terminal = entregaDescritorValida !== null && TURNO_LADO_STATUS_TERMINAIS.includes(entregaDescritorValida.status);
  const confere = conteudoPendenteConfere(pendentes, atuais, identidade);
  const gravada = !identidade ? confere : (!mesmaEntrega ? false : (terminal ? true : confere));
  return gravada ? null : [...atuais, ...pendentes];
}

/** Lê `<nome>.turn`; ausente/corrompido/acima de 3 MiB → null. @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke @param {string} nome @returns {Promise<Record<string, any> | null>} */
export async function lerLadoTurno(invoke, nome) {
  let texto;
  try { texto = await invoke('casca_conversa_ler', {nome: `${nome}${TURNO_LADO_SUFIXO}`}); } catch { return null; }
  if (typeof texto !== 'string' || ladoBytes(texto) > TURNO_LADO_MAX_BYTES) return null;
  try {
    const bruto = JSON.parse(texto);
    return ladoObjeto(bruto) ? bruto : null;
  } catch { return null; }
}

async function gravarLado(/** @type {(comando: string, args?: Record<string, unknown>) => Promise<any>} */ invoke, /** @type {string} */ nome, /** @type {Record<string, any>} */ next) {
  await invoke('casca_conversa_gravar', {nome: `${nome}${TURNO_LADO_SUFIXO}`, texto: JSON.stringify(next)});
  return next;
}

/** `writeTurnMetadata` no sidecar. @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke @param {string} nome @param {unknown} patch @returns {Promise<Record<string, any>>} */
export function escreverMetadadosTurno(invoke, nome, patch) {
  return naFilaDaConversa(nome, () => escreverMetadadosTurnoNaVez(invoke, nome, patch));
}

/** `writeTurnMetadata` para quem já está na fila da conversa. @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke @param {string} nome @param {unknown} patch @returns {Promise<Record<string, any>>} */
export async function escreverMetadadosTurnoNaVez(invoke, nome, patch) {
  return await gravarLado(invoke, nome, aplicarPatchTurno((await lerLadoTurno(invoke, nome)) || {}, patch));
}

/** `clearTurnMetadata`: remove o sidecar (falha silenciosa como o unlink fiel). @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke @param {string} nome @returns {Promise<void>} */
export async function limparLadoTurno(invoke, nome) {
  try { await invoke('casca_conversa_turno_remover', {nome}); } catch {}
}

/** `appendPendingMessage`: só com descritor existente, anexa a fala aceita ao `pendingMessages` do sidecar. @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke @param {string} nome @param {Record<string, any>} mensagem @returns {Promise<Record<string, any> | null>} */
export function anexarMensagemPendenteTurno(invoke, nome, mensagem) {
  return naFilaDaConversa(nome, () => anexarMensagemPendenteNaVez(invoke, nome, mensagem));
}

/** @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke @param {string} nome @param {Record<string, any>} mensagem @returns {Promise<Record<string, any> | null>} */
async function anexarMensagemPendenteNaVez(invoke, nome, mensagem) {
  let texto;
  try { texto = await invoke('casca_conversa_ler', {nome}); } catch { return null; }
  if (texto === null || texto === undefined) return null;
  const lado = await lerLadoTurno(invoke, nome);
  const atuais = lado && Array.isArray(lado.pendingMessages) ? lado.pendingMessages : [];
  return await gravarLado(invoke, nome, aplicarPatchTurno(lado || {}, {pendingMessages: [...atuais, mensagem]}));
}
