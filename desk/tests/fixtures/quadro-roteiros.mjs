import {readFileSync} from 'node:fs';
import {runInThisContext} from 'node:vm';

const exemplos = [['busca-binaria', 'BUSCA_BINARIA'], ['arvore-busca', 'ARVORE_BUSCA']];
export const roteiros = exemplos.map(([file, name]) => {
  const url = new URL(`./${file}.roteiro.js`, import.meta.url);
  return runInThisContext(`${readFileSync(url, 'utf8')}\n;${name}`, {filename: url.pathname});
});

/** Empacota uma fixture como o spec de uma atividade entregue à sandbox. */
export function specRoteiro({roteiro, ...def}) {
  return {title: def.titulo, objective: def.titulo, alternativeMarkdown: def.titulo,
    peca: {...def, kit: 'roteiro', roteiro: roteiro.toString().replace(/^roteiro\(/, 'function (')}};
}
