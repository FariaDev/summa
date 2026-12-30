// @ts-check
/* O servidor MCP `mesa` como o Rust o põe na pasta da casca: só o `mesa-mcp.mjs`
   e o que ele importa, sem mais nada do repositório por perto. Que o Rust copia
   os mesmos arquivos é o teste `o_mcp_copiado_leva_tudo_que_importa`. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const FONTE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src-tauri/src');

/** @param {string} destino @param {string} [nome] */
export function copiarMcp(destino, nome = 'mesa-mcp.mjs') {
  if (fs.existsSync(path.join(destino, nome))) return;
  const codigo = fs.readFileSync(path.join(FONTE, nome), 'utf8');
  fs.writeFileSync(path.join(destino, nome), codigo);
  for (const [, importado] of codigo.matchAll(/^(?:import|export|\}) .*?from '\.\/([^']+)'/gm)) copiarMcp(destino, importado);
}
