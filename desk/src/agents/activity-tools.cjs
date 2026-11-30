// @ts-check
'use strict';

/* Ferramenta de atividade no caminho Claude.
 *
 * O handler MCP NÃO recebe `toolCallId` (o `extra` do SDK não o expõe). A
 * correlação vem do hook PreToolUse do adaptador: ele gera um `callRef` opaco,
 * chama `registry.registerCall({callRef, toolCallId, conversationId,
 * generation, paramsHash})` e devolve ao CLI
 * `hookSpecificOutput.updatedInput = registry.injectRef(input, callRef)`.
 * O handler apenas repassa o campo reservado para `createActivity`; um
 * `callRef` inventado pelo modelo não resolve e a publicação é recusada.
 *
 * `callRef` não aparece no esquema que o modelo vê (M1), mas o `inputSchema`
 * do SDK precisa aceitar a chave que o hook injeta: por isso o objeto do zod
 * é `passthrough()`. O hook a substitui antes do handler; o modelo não a
 * enxerga no `tools/list` nem precisa preenchê-la.
 *
 * Uso no adaptador (integração do pai):
 *   const {createActivityServer}=require('./activity-tools.cjs');
 *   options.mcpServers={mesa:await createActivityServer(async args=>createActivity(args))};
 *   options.allowedTools=[...,ACTIVITY_TOOL_NAME];
 *   // em _preToolUse, para ACTIVITY_TOOL_NAME:
 *   const callRef=crypto.randomUUID();
 *   registry.registerCall({callRef, toolCallId:input.tool_use_id, conversationId, generation, paramsHash});
 *   return {continue:true, hookSpecificOutput:{hookEventName:'PreToolUse', permissionDecision:'allow', updatedInput:registry.injectRef(input.tool_input, callRef)}};
 */

const ACTIVITY_TOOL_NAME = 'mcp__mesa__criar_atividade';
const PIECE_TOOL_NAME = 'mcp__mesa__criar_peca';
const VIEW_PIECE_TOOL_NAME = 'mcp__mesa__ver_peca';
const PREVIEW_TOOL_NAME = 'mcp__mesa__previsualizar_atividade';

/* Texto, campos e resultado são os MESMOS da extensão do Pi (`guide.mjs`, #42):
   mudam juntos, e `tests/native-tool-parity.mjs` confere. */
const guide = require('../extensions/mesa-activity/guide.mjs');
const pieceGuide = require('../extensions/mesa-peca/guide.mjs');
const {zodShape} = require('../extensions/tool-fields.mjs');
const {toolErrorText} = require('./tool-error-text.cjs');
const {assertActivityArgsFit} = require('../../activity-bridge.cjs');
const {pickPiecePayload, pickPieceViewPayload} = require('../../activity-piece.cjs');
const ACTIVITY_TOOL_DESCRIPTION = guide.CREATE_DESCRIPTION;
const PREVIEW_TOOL_DESCRIPTION = guide.PREVIEW_DESCRIPTION;

/** Register the shared criar_peca schema and delegate publication to the host.
 * @param {(args: any, piece: true) => Promise<any>} publish
 * @param {{language?: any}} [options]
 * @example await createPieceTool(publish)
 */
async function createPieceTool(publish, {language} = {}) {
  const [{tool}, {z}] = await Promise.all([import('@anthropic-ai/claude-agent-sdk'), import('zod')]);
  return tool('criar_peca', pieceGuide.PIECE_DESCRIPTION, /** @type {any} */ (z.object(zodShape(z, pieceGuide.PIECE_FIELDS)).passthrough()), async args => {
    try {
      pickPiecePayload(args);
      return {content: [{type: 'text', text: pieceGuide.piecePublishedText(await publish(args, true))}]};
    } catch (error) {
      return {isError: true, content: [{type: 'text', text: toolErrorText(error, language, 'err.bridge.failed')}]};
    }
  }, {annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false}, alwaysLoad: true});
}

/** @param {any} createActivity @param {{language?: any}} [options] */
async function createActivityTool(createActivity, {language} = {}) {
  const [{tool}, {z}] = await Promise.all([
    import('@anthropic-ai/claude-agent-sdk'),
    import('zod'),
  ]);
  return tool('criar_atividade', ACTIVITY_TOOL_DESCRIPTION, /** @type {any} */ (z.object(zodShape(z, guide.CREATE_FIELDS)).passthrough()), async (args) => {
    try {
      assertActivityArgsFit(args);
      const result = await createActivity({...args});
      return {content: [{type: 'text', text: guide.publishedText(result, args.kind)}]};
    } catch (error) {
      return {isError: true, content: [{type: 'text', text: toolErrorText(error, language, 'err.bridge.failed')}]};
    }
  }, {annotations: {readOnlyHint: false, destructiveHint: false, openWorldHint: false}, alwaysLoad: true});
}

/* Prévia (#42): print, altura e console, nada gravado — só leitura no sentido
   do MCP. O resultado leva a imagem e o resumo em texto (o mesmo do Pi). */
/** @param {any} previewActivity @param {{language?: any}} [options] */
async function createPreviewTool(previewActivity, {language} = {}) {
  const [{tool}, {z}] = await Promise.all([
    import('@anthropic-ai/claude-agent-sdk'),
    import('zod'),
  ]);
  return tool('previsualizar_atividade', PREVIEW_TOOL_DESCRIPTION, zodShape(z, guide.PREVIEW_FIELDS), async (args) => {
    try {
      assertActivityArgsFit(args);
      const result = await previewActivity({...args});
      return {content: [
        {type: 'image', data: result.screenshot.data, mimeType: result.screenshot.mimeType},
        {type: 'text', text: guide.previewText(result)},
      ]};
    } catch (error) {
      return {isError: true, content: [{type: 'text', text: toolErrorText(error, language, 'err.bridge.previewFailed')}]};
    }
  }, {annotations: {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false}, alwaysLoad: true});
}

/** Register the shared ver_peca schema and delegate inspection to the host.
 * @param {(args: any) => Promise<any>} inspectPiece
 * @param {{language?: any}} [options]
 * @example await createPieceViewTool(inspectPiece)
 */
async function createPieceViewTool(inspectPiece, {language} = {}) {
  const [{tool}, {z}] = await Promise.all([import('@anthropic-ai/claude-agent-sdk'), import('zod')]);
  return tool('ver_peca', pieceGuide.VIEW_PIECE_DESCRIPTION, zodShape(z, pieceGuide.VIEW_PIECE_FIELDS), async args => {
    try {
      pickPieceViewPayload(args);
      const result = await inspectPiece({...args});
      /** @type {Array<{type: 'image', data: string, mimeType: string} | {type: 'text', text: string}>} */
      const content = [];
      if (result.screenshot) content.push({type: 'image', data: result.screenshot.data, mimeType: result.screenshot.mimeType});
      content.push({type: 'text', text: pieceGuide.pieceViewText(result)});
      return {content};
    } catch (error) {
      return {isError: true, content: [{type: 'text', text: toolErrorText(error, language, 'err.bridge.pieceViewFailed')}]};
    }
  }, {annotations: {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false}, alwaysLoad: true});
}

/* Wrapper de servidor único `mesa`. O root combina com o factory de PDF:
   `tools:[await createActivityTool(fn), await createTutorPdfTool(fn)]`. */
async function createActivityServer(createActivity, previewActivity = null, viewPiece = null) {
  const [{createSdkMcpServer}, activityTool] = await Promise.all([
    import('@anthropic-ai/claude-agent-sdk'),
    createActivityTool(createActivity),
  ]);
  const tools = [activityTool, await createPieceTool(createActivity)];
  if (typeof previewActivity === 'function') tools.push(await createPreviewTool(previewActivity));
  if (typeof viewPiece === 'function') tools.push(await createPieceViewTool(viewPiece));
  return createSdkMcpServer({
    name: 'mesa',
    version: '1.2.0',
    tools,
  });
}

module.exports = {ACTIVITY_TOOL_NAME, ACTIVITY_TOOL_DESCRIPTION, PIECE_TOOL_NAME, VIEW_PIECE_TOOL_NAME, PREVIEW_TOOL_NAME, PREVIEW_TOOL_DESCRIPTION, createActivityTool, createPieceTool, createPieceViewTool, createPreviewTool, createActivityServer};
