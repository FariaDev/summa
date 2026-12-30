// @ts-check
/* O instalador só leva o atualizador quando a chave PÚBLICA de verdade está em
   `tauri.updater.conf.json`. Imprime `1` ou `0`; a chave privada nunca entra no
   CI (a assinatura é local, `assinar-atualizador.mjs`). */

import {readFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export function chavePublicaDeVerdade(pubkey) {
  const texto = Buffer.from(String(pubkey ?? ''), 'base64').toString('utf8');
  return /minisign public key/.test(texto) && !texto.includes('SUBSTITUIR');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arquivo = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'src-tauri/tauri.updater.conf.json');
  console.log(chavePublicaDeVerdade(JSON.parse(readFileSync(arquivo, 'utf8')).plugins.updater.pubkey) ? '1' : '0');
}
