// @ts-check
import {jsonSchemaOf,zodShape} from '../tool-fields.mjs';
import {LIVRO_DESCRIPTION,LIVRO_FIELDS,livroText} from './guide.mjs';

/** @param {string} text @returns {import('../summa-mcp/protocol.mjs').ToolResult} */
const content=text=>({content:[{type:'text',text}]});

/**
 * Cria a ferramenta no servidor MCP embutido do Claude.
 * @param {(args:any)=>Promise<any>} ler @param {string} [language]
 * @example await claudeLivroTool(ler,'pt-BR');
 */
export async function claudeLivroTool(ler,language){
 const [{tool},{z}]=await Promise.all([import('@anthropic-ai/claude-agent-sdk'),import('zod')]);
 return tool('ler_livro',LIVRO_DESCRIPTION,zodShape(z,LIVRO_FIELDS),async args=>({content:[{type:'text',text:livroText(await ler(args),language)}]}),
  {annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},alwaysLoad:true});
}

/**
 * Cria a mesma ferramenta no MCP externo do OpenCode.
 * @param {{url:string,token:string}} grant @param {string} [language]
 * @returns {import('../summa-mcp/protocol.mjs').McpTool}
 * @example livroBridgeTool(grant,'pt-BR');
 */
export function livroBridgeTool(grant,language){
 return {name:'ler_livro',description:LIVRO_DESCRIPTION,inputSchema:jsonSchemaOf(LIVRO_FIELDS),async call(args){
  const res=await fetch(grant.url.replace(/\/activity$/,'/book-page'),{method:'POST',headers:{'content-type':'application/json','x-mesa-token':grant.token},
   body:JSON.stringify({pagina:args.pagina}),signal:AbortSignal.timeout(30000)});
  const data=await res.json();
  return res.ok?content(livroText(data,language)):{...content(String(data.error||res.status)),isError:true};
 }};
}
