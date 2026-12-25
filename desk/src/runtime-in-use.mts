// @ts-check
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

const {atomicWrite} = createRequire(import.meta.url)('../json-file.cjs');

/* Zip ou clone que nunca salvou a config guarda os estudos em `desk/.runtime`, e
   nada fora da pasta diz isso. A anotação fica à parte do `config.json`: lá, uma
   segunda cópia ou a pasta mudada de lugar abriria os estudos errados. Só a
   Summa 2 a lê (`runtime_anotado`, em `migracao.rs`), e só sem `config.json`. */

/**
 * Anota a pasta de estudos em uso ao lado do `config.json`.
 * @param {{configDir:string,runtime:string}} input
 * @returns {boolean} se o arquivo mudou
 * @example noteRuntimeInUse({configDir:'/home/ana/.config/Mesa de Estudos',runtime:'/home/ana/summa/desk/.runtime'})
 */
export function noteRuntimeInUse({configDir, runtime}: {configDir: string, runtime: string}): boolean {
  const file = path.join(configDir, 'runtime-em-uso.json');
  const text = JSON.stringify({runtimePath: path.resolve(runtime)}) + '\n';
  try { if (fs.readFileSync(file, 'utf8') === text) return false; } catch { /* ausente: grava */ }
  fs.mkdirSync(configDir, {recursive: true});
  atomicWrite(file, text);
  return true;
}
