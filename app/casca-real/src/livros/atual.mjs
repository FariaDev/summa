// @ts-check
/** O livro em destaque na estante: o último lido; sem data guardada, o mais adiantado.
 * @template {{lidoEm?: number, progresso: number}} L
 * @param {L[]} livros @returns {L|undefined}
 * @example livroAtual([{progresso: .9, lidoEm: 1}, {progresso: .1, lidoEm: 2}])?.progresso // .1
 */
export function livroAtual(livros){
 return [...livros].sort((a,b)=>(b.lidoEm||0)-(a.lidoEm||0)||b.progresso-a.progresso)[0];
}
