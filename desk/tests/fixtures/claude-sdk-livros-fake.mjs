import fs from 'node:fs';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {query as baseQuery} from './claude-sdk-fake.mjs';
export {getSessionMessages} from './claude-sdk-fake.mjs';

export function query(args){
 const base=baseQuery(args);
 let client,resultados;
 const out=(async function*(){
  for await(const original of base){
   if(original.type==='stream_event')continue;
   if(original.type!=='assistant'||!args.options.mcpServers?.mesa){yield original;continue;}
   if(!resultados){
    const [a,b]=InMemoryTransport.createLinkedPair();
    client=new Client({name:'synthetic-book-tutor',version:'1'});
    await args.options.mcpServers.mesa.instance.connect(b);await client.connect(a);
    resultados=[];
    for(const pagina of [6,7]){
     const resposta=await client.callTool({name:'ler_livro',arguments:{pagina}});
     resultados.push(resposta.content.map(part=>part.text).join('\n'));
    }
    fs.writeFileSync(process.env.FAKE_LIVROS_RESULT,JSON.stringify(resultados));
   }
   const text='A página 6 apresenta o algoritmo passo a passo.\n\n'+resultados[1].split('\n')[0]+'\n\n[Referência](https://example.com/arrays)';
   yield {...original,message:{...original.message,content:[{type:'text',text}]}};
  }
 })();
 for(const name of ['initializationResult','supportedModels','supportedCommands','getSessionMessages','setPermissionMode','setModel','applyFlagSettings','interrupt','close','stop'])
  if(typeof base[name]==='function')out[name]=(...values)=>{if(name==='close'||name==='stop')void client?.close();return base[name](...values);};
 return out;
}
