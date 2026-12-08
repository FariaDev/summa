// @ts-check
/* Conta do provedor a reconectar (#577): o texto cru do xAI/OpenAI fica no
   desk.log e o turno recebe a mesma marca persistente da recusa de modelo
   (#551), com o provedor do turno e o caminho que o app já oferece. Saiu do
   adaptador para ele continuar abaixo do teto; é puro além do `adapter`. */

import delivery from './opencode-delivery.cjs';
import {parseModelKey} from './opencode-catalog.cjs';
import {message} from '../i18n.mjs';

const {redactErrorDetail} = delivery;

/* Nome do provedor na frase de reconexão. Só os dois que o app já mostra na
   entrada por nome; id desconhecido aparece cru, como no seletor (#577). */
const PROVIDER_LABEL_KEYS = Object.freeze({openai: 'opencodeProviders.chatgpt', xai: 'opencodeProviders.grok'});

/**
 * A frase curta de conta a reconectar, com o provedor do turno. O texto cru do
 * provedor fica no desk.log; a tela aponta a entrada que o app já tem.
 * @param {string} [provider] id do provedor (`xai`, `openai`…)
 * @returns {string} mensagem marcada do catálogo
 * @example providerAuthMessage('xai') // marca 'opencode.event.providerAuth' com o nome Grok
 */
export function providerAuthMessage(provider) {
  const id = typeof provider === 'string' ? provider.trim() : '';
  if (!id) return message('opencode.event.providerAuthNoProvider');
  const label = PROVIDER_LABEL_KEYS[id];
  return message('opencode.event.providerAuth', {provider: label ? message(label) : id});
}

/**
 * O turno em que o provedor recusou a conta: registra o detalhe no log e manda
 * a marca para o diário. Sem chave de turno (erro fora de turno), vira o erro
 * curto da coluna, sem repetir o JSON do provedor.
 * @param {{turn?: {id?: string, model?: string}|null, lastTurnId?: string, lastTurnModel?: string,
 *   runId?: string, log: (area: string, line: string) => void,
 *   emitEvent: (type: string, payload?: Record<string, unknown>) => void,
 *   settleTurn: (end: {isError?: boolean}) => void}} adapter
 * @param {Record<string, unknown>} payload evento `error` do leitor
 * @returns {void}
 * @example handleProviderAuth(adapter, {auth: true, detail: 'invalid_grant'});
 */
export function handleProviderAuth(adapter, payload) {
  if (payload.detail) adapter.log('opencode', `erro do provedor: ${redactErrorDetail(payload.detail)}`);
  const provider = parseModelKey(adapter.turn?.model || adapter.lastTurnModel)?.provider || '';
  const turnKey = String(adapter.runId || adapter.turn?.id || adapter.lastTurnId || '');
  if (turnKey) adapter.emitEvent('provider_auth', {turnKey, at: Date.now(), message: providerAuthMessage(provider)});
  else {
    /* Sem chave de turno o erro curto segue para a coluna, mas o detalhe cru
       não: ele já foi ao desk.log acima (#577, revisão). */
    const {auth: _auth, detail: _detail, ...rest} = payload;
    adapter.emitEvent('error', {...rest, message: providerAuthMessage(provider)});
  }
  adapter.settleTurn({isError: true});
}

/**
 * Erro genérico do provedor (sem classe conhecida): o detalhe cru é só do
 * desk.log (#577, revisão) — a conversa recebe só a frase curta traduzida,
 * nunca o texto do provedor, e o turno fecha como erro.
 * @param {{log: (area: string, line: string) => void,
 *   emitEvent: (type: string, payload?: Record<string, unknown>) => void,
 *   settleTurn: (end: {isError?: boolean}) => void}} adapter
 * @param {Record<string, unknown>} payload evento `error` do leitor, com `detail` cru
 * @returns {void}
 * @example handleProviderError(adapter, {code: 'OPENCODE_TURN_FAILED', message: '…', detail: 'quota exceeded'});
 */
export function handleProviderError(adapter, payload) {
  if (payload.detail) adapter.log('opencode', `erro do provedor: ${redactErrorDetail(payload.detail)}`);
  const {detail: _detail, ...visible} = payload;
  adapter.emitEvent('error', visible);
  adapter.settleTurn({isError: true});
}

/**
 * O erro cru da compactação que falhou, só para o desk.log (#577,
 * re-revisão): a tela recebe só a frase fixa do catálogo, nunca este texto.
 * @param {{log: (area: string, line: string) => void}} adapter
 * @param {Record<string, unknown>} payload evento `compaction_failed` do leitor, com o `error` cru interno
 * @returns {void}
 * @example logCompactionFailure(adapter, {error: {message: 'insufficient credits'}});
 */
export function logCompactionFailure(adapter, payload) {
  const raw = payload?.error;
  const detail = typeof raw === 'string' ? raw : JSON.stringify(raw ?? '');
  adapter.log('opencode', `compactação falhou: ${redactErrorDetail(detail)}`);
}
