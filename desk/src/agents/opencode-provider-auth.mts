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
    const {auth: _auth, ...rest} = payload;
    adapter.emitEvent('error', {...rest, message: providerAuthMessage(provider)});
  }
  adapter.settleTurn({isError: true});
}
