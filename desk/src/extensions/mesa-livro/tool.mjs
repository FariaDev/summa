// @ts-check
import {jsonSchemaOf} from '../tool-fields.mjs';
import {LIVRO_DESCRIPTION,LIVRO_FIELDS,livroText} from './guide.mjs';

/** @param {string} text @returns {import('../summa-mcp/protocol.mjs').ToolResult} */
const content=text=>({content:[{type:'text',text}]});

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
