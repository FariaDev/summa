// @ts-check
'use strict';

/* Marca local do turno recusado por modelo indisponível (#551). O servidor
   do OpenCode não grava a recusa; a linha curta viaja como parte `turnMark`
   no descritor e o `historyTurns` a reconstrói como passo de erro. Fica fora
   de `service.cjs` para ele continuar abaixo do teto de linhas. */

/**
 * Grava a marca do aviso no descritor, uma vez por turno.
 * @param {{messages: Array<Record<string, any>>, event: {turnId?: unknown, message?: unknown, model?: unknown}, save: () => void}} options
 * @returns {boolean} `true` quando a marca entrou
 * @example rememberTurnMark({messages, event: {turnId: 'u1', message: '…'}, save: () => service.flush()});
 */
function rememberTurnMark({messages, event, save}) {
  const turnId = typeof event.turnId === 'string' ? event.turnId : '';
  const text = typeof event.message === 'string' ? event.message.trim() : '';
  if (!turnId || !text) return false;
  const known = messages.some((message) => Array.isArray(message?.content) && message.content.some((part) => part?.type === 'turnMark' && part.turnId === turnId));
  if (known) return false;
  messages.push({role: 'assistant', content: [{type: 'turnMark', text, state: event.model ? 'fallback' : 'pick', turnId}], timestamp: Date.now()});
  save();
  return true;
}

module.exports = {rememberTurnMark};
