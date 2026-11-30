/* Banco de peças entre modelos (#229, estudo 221 §9): os seis pedidos fixos e
   o juiz de cada peça. Puro de propósito: o `hunt-pecas.mjs` roda os motores e
   a `ver_peca`; as regras moram aqui e têm teste em `pecas-bench.test.mjs`. */

/** Avisos comuns (não bloqueantes) que uma peça pode ter e ainda passar (§9). */
export const LIMITE_AVISOS_COMUNS = 2;

/** Os seis pedidos da §9, iguais nos dois motores; o último é vago de propósito. */
export const PEDIDOS_PECAS = Object.freeze([
  {id: 'busca-binaria', texto: 'Me mostra no quadro a busca binária num vetor ordenado, passo a passo.'},
  {id: 'arvore-pilha', texto: 'Me mostra no quadro a inserção numa árvore binária de busca, com a pilha de chamadas.'},
  {id: 'insercao', texto: 'Me mostra no quadro a ordenação por inserção num vetor.'},
  {id: 'fatorial-pilha', texto: 'Me mostra no quadro o fatorial recursivo, com a pilha de chamadas.'},
  {id: 'em-ordem', texto: 'Me mostra no quadro o percurso em ordem de uma árvore binária.'},
  {id: 'recursao', texto: 'me mostra recursão'},
]);

/* Cor, coordenada ou tamanho escritos à mão no roteiro: o palco decide posição
   e tamanho, e o tema decide a cor (§9, item 4). */
const LITERAIS = [
  /#[0-9a-f]{3,8}\b/gi,
  /\b\d+(?:\.\d+)?\s*px\b/gi,
  /\b(?:rgba?|hsla?)\s*\(/gi,
];

/**
 * Cores, coordenadas e tamanhos literais no texto do roteiro, sem repetição.
 * @param {unknown} roteiro o `peca.roteiro` publicado
 * @returns {string[]}
 * @example literaisNoRoteiro('k => k.nota("#ff0000", "12px")') // ['#ff0000', '12px']
 */
export function literaisNoRoteiro(roteiro) {
  const texto = String(roteiro ?? '');
  return [...new Set(LITERAIS.flatMap(padrao => texto.match(padrao) || []))];
}

/**
 * Julga a peça final de um pedido pelas quatro regras da §9: esquema aceito
 * (a peça foi publicada), `ver_peca` sem aviso bloqueante, no máximo dois
 * avisos comuns e roteiro sem cor/coordenada/tamanho literal.
 * @param {{spec?: any, review?: {avisos?: any[], passos?: number} | null, erro?: string}} entrada
 * @returns {{ok: boolean, falhas: string[], bloqueantes: string[], comuns: string[], literais: string[]}}
 * @example julgarPeca({spec: {peca: {roteiro: 'k => k.linha(1, "a")'}}, review: {avisos: []}}).ok // true
 */
export function julgarPeca({spec, review, erro = ''}) {
  const vazio = {bloqueantes: [], comuns: [], literais: []};
  if (!spec?.peca) return {ok: false, falhas: ['sem peça publicada (o tutor não chamou criar_peca ou o esquema recusou)'], ...vazio};
  if (erro || !review) return {ok: false, falhas: [`ver_peca falhou: ${erro || 'sem resultado'}`], ...vazio};
  const avisos = Array.isArray(review.avisos) ? review.avisos : [];
  const bloqueantes = avisos.filter(aviso => aviso?.bloqueante === true).map(aviso => String(aviso.codigo));
  const comuns = avisos.filter(aviso => aviso?.bloqueante !== true).map(aviso => String(aviso?.codigo));
  const literais = literaisNoRoteiro(spec.peca.roteiro);
  const falhas = [
    ...(bloqueantes.length ? [`aviso bloqueante: ${bloqueantes.join(', ')}`] : []),
    ...(comuns.length > LIMITE_AVISOS_COMUNS ? [`${comuns.length} avisos comuns (limite ${LIMITE_AVISOS_COMUNS}): ${comuns.join(', ')}`] : []),
    ...(literais.length ? [`literal no roteiro: ${literais.join(', ')}`] : []),
  ];
  return {ok: !falhas.length, falhas, bloqueantes, comuns, literais};
}

/**
 * Tabela Markdown do banco: uma linha por motor e pedido, para colar no PR.
 * @param {{motor: string, pedido: string, passos?: number | null, veredito: ReturnType<typeof julgarPeca>}[]} linhas
 * @returns {string}
 * @example tabelaBanco([]) // '| motor | pedido | passos | avisos | resultado |\n|---|---|---|---|---|'
 */
export function tabelaBanco(linhas) {
  const corpo = linhas.map(({motor, pedido, passos, veredito}) => {
    const avisos = [...veredito.bloqueantes, ...veredito.comuns].join(', ') || '—';
    const resultado = veredito.ok ? 'passa' : `falha: ${veredito.falhas.join('; ')}`;
    return `| ${motor} | ${pedido} | ${passos ?? '—'} | ${avisos} | ${resultado} |`;
  });
  return ['| motor | pedido | passos | avisos | resultado |', '|---|---|---|---|---|', ...corpo].join('\n');
}
