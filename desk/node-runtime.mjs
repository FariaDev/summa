// @ts-check
import {readFileSync} from 'node:fs';

export const minimumNode=JSON.parse(readFileSync(new URL('./package.json',import.meta.url),'utf8')).engines.node.slice(2);

/**
 * Confere a versão do Node contra o piso de engines.node.
 * @param {string} [version]
 * @returns {boolean}
 * @example nodeMeetsMinimum('22.17.0') // false
 */
export function nodeMeetsMinimum(version=process.versions.node){
 const current=version.split('.').map(Number),minimum=minimumNode.split('.').map(Number);
 for(const [index,part] of minimum.entries()){
  if(current[index]!==part)return current[index]>part;
 }
 return true;
}
