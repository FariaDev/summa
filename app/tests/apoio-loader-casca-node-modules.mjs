import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const H = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const NODE_MODULES = path.join(H, 'node_modules');

export async function resolve(recurso, contexto, proximo) {
  if (recurso.includes('node_modules/') && contexto.parentURL && contexto.parentURL.includes('/casca-real/')) {
    const resto = recurso.slice(recurso.indexOf('node_modules/') + 'node_modules/'.length);
    return {url: pathToFileURL(path.join(NODE_MODULES, resto)).href, shortCircuit: true};
  }
  return proximo(recurso, contexto);
}
