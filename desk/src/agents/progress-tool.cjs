// @ts-check
'use strict';

/* `ver_progresso` no Claude: o MESMO guia da extensão do OpenCode
   (`summa-progresso/guide.mjs`), no servidor MCP `mesa`. O host chama o serviço
   da sessão atual e devolve só o que o app conta; o modelo não declara nada. */
const PROGRESS_TOOL_NAME = 'mcp__mesa__ver_progresso';
const {toolErrorText} = require('./tool-error-text.cjs');

/**
 * @param {(args: Record<string, any>) => Promise<{due: number, active: number, inactive: number, items: Array<{question: string, name: string, page: number}>}>} viewProgress
 * @param {{language?: string}} [options]
 */
async function createProgressTool(viewProgress, {language} = {}) {
  const [{tool}, {z}, guide, fields] = await Promise.all([
    import('@anthropic-ai/claude-agent-sdk'),
    import('zod'),
    import('../extensions/summa-progresso/guide.mjs'),
    import('../extensions/tool-fields.mjs'),
  ]);
  return tool('ver_progresso', guide.PROGRESS_DESCRIPTION, fields.zodShape(z, guide.PROGRESS_FIELDS), async (args) => {
    try {
      const result = await viewProgress({...args});
      return {content: [{type: 'text', text: guide.progressText(result)}]};
    } catch (error) {
      return {isError: true, content: [{type: 'text', text: toolErrorText(error, language, 'err.progress.failed')}]};
    }
  }, {annotations: {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false}, alwaysLoad: true});
}

module.exports = {PROGRESS_TOOL_NAME, createProgressTool};
