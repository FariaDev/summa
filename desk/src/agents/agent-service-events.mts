// @ts-check
/* Tradução dos eventos do adaptador para o vocabulário do renderer (#57).
   Saiu de `service.cjs` (#551) para ele continuar abaixo do teto; é puro e o
   serviço reexporta a função para os consumidores antigos. */

/**
 * Evento do adaptador → evento da janela, ou null quando não é de tela.
 * @param {Record<string, any>} e
 * @returns {Record<string, any>|null}
 * @example rendererEvent({type: 'turn_start', conversationId: 'c', runId: 'r'}) // {type:'agent_start',…}
 */
function rendererEvent(e) {
  const shared = {conversationId: e.conversationId, runId: e.runId};
  switch (e.type) {
    case 'turn_start': return {...shared, type: 'agent_start'};
    case 'message_start': case 'message_end': return {...shared, type: e.type, message: e.message};
    case 'message_delta': return {...shared, type: 'message_update', assistantMessageEvent: {type: e.kind === 'thinking' ? 'thinking_delta' : 'text_delta', delta: e.delta, ...(e.messageId != null ? {messageId: e.messageId} : {}), ...(e.contentIndex != null ? {contentIndex: e.contentIndex} : {})}};
    case 'tool_start': return {...shared, type: 'tool_execution_start', toolCallId: e.id, toolName: e.name, args: e.args, ...(e.pending === true ? {pending: true} : {})};
    case 'tool_end': return {...shared, type: 'tool_execution_end', toolCallId: e.id, toolName: e.name, result: e.result, isError: e.isError, ...(e.details !== undefined ? {details: e.details} : {}), ...(Array.isArray(e.images) && e.images.length ? {images: e.images} : {})};
    case 'permission_request': return {...e, ...shared, type: 'extension_ui_request', permission: true};
    case 'permission_cancelled': return {...shared, type: 'agent_request_cancelled', id: e.id};
    case 'turn_end': return {...shared, type: 'agent_settled', cancelled: !!e.cancelled, isError: !!e.isError, uncertain: !!e.uncertain};
    case 'warning': return {...shared, type: 'desk_warn', message: e.message, code: e.code, ...(e.rateLimit ? {rateLimit: e.rateLimit} : {}), ...(e.detail ? {detail: e.detail} : {}), ...(e.model ? {model: e.model} : {}), ...(e.thinkingLevel !== undefined ? {thinkingLevel: e.thinkingLevel} : {}), ...(e.turnId ? {turnId: e.turnId} : {}), ...(e.selection ? {selection: e.selection} : {}), ...(e.applied !== undefined ? {applied: e.applied} : {})};
    case 'model_refusal': case 'provider_auth': return {...shared, type: 'turn_mark', turnKey: e.turnKey, message: e.message, at: e.at};
    case 'error': return {...shared, type: 'desk_error', message: e.message, code: e.code, ...(typeof e.fatal === 'boolean' ? {fatal: e.fatal} : {}), ...(e.detail ? {detail: e.detail} : {})};
    default: return null;
  }
}

export {rendererEvent};
