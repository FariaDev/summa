// @ts-check

export const PIECE_FIELDS = {
  kit: {type: 'literal', value: 'roteiro', description: 'Kit da peça.'},
  titulo: {type: 'string', min: 1, max: 160},
  arquivo: {type: 'string', min: 1, max: 160},
  linguagem: {type: 'string', min: 1, max: 80},
  codigo: {type: 'array', min: 1, max: 400, items: {type: 'string', max: 512}, description: 'Uma string por linha; k.linha usa índices a partir de 1.'},
  entradas: {type: 'record', max: 16, items: {type: 'object', fields: {
    valor: {type: 'string', max: 512}, rotulo: {type: 'string', min: 1, max: 80},
  }}, description: 'Entradas editáveis por nome (1 a 80 caracteres); {} se não houver.'},
  roteiro: {type: 'string', min: 1, max: 32768, description: 'Expressão de função JavaScript síncrona (k, entradas) => { ... }.'},
  alternativeMarkdown: {type: 'string', min: 1, max: 8000, description: 'Alternativa textual acessível que explica a peça.'},
  pecaId: {type: 'string', min: 1, max: 68, optional: true, description: 'ID retornado por criar_peca, só para revisar uma peça nesta conversa.'},
};

export const PIECE_DESCRIPTION = [
  'Use criar_peca para acompanhar um processo passo a passo (busca, inserção, recursão). Use figura para uma imagem estática e atividade para exercícios ou interações que não sejam um roteiro.',
  'k.linha(n, nota, vars?) registra o estado no passo; k.marco(rótulo) separa trechos. Crie vetor com k.vetor(nome, valores), árvore com k.arvore(nome) e uma pilha com k.pilha(nome).',
  'Busca binária: const v = k.vetor("a", [1, 4, 8]); v.faixa(0, 2); v.ponteiros({meio: 1}); k.linha(1, "Compare com o elemento central", {meio: 1}). O vetor também tem marcar(i, estado), definir(i, valor) e limpar().',
  'Inserção em árvore: const a = k.arvore("busca"); const r = a.raiz(50); a.filho(r, "esq", 30); k.linha(1, "30 fica à esquerda de 50"). Use a.marcar(id, estado) e a.limpar() para destacar o percurso, e empilhar(texto)/desempilhar() para mostrar chamadas recursivas.',
  'O roteiro roda de forma síncrona e determinística, com Math.random e Date fixos. Erros, divergência entre gravações, linhas fora do código ou mais de 400 passos impedem a publicação. Se houver aviso, corrija o roteiro e republique; ver_peca será a ferramenta de inspeção sem publicar quando estiver disponível.',
  'Para facilitar a leitura: até 120 passos, notas de até 110 caracteres, vetor de até 11 células, árvore de até 6 níveis e 10 nós lado a lado, pilha de até 7 chamadas com 24 caracteres por item.',
  'A peça abre no Quadro da Livre ou aparece no chat da matéria. Para revisar no lugar, use o pecaId retornado e envie a peça completa. Não anuncie nem repita a peça, ela já está na tela.',
].join('\n');

/** Texto compartilhado pelos dois motores após publicação.
 * @param {{title: string, id: string, version: number}} result
 * @example piecePublishedText({title: 'Busca', id: 'act-abc', version: 1})
 */
export function piecePublishedText({title, id, version}) {
  return `Peça “${title}” mostrada na conversa (${id} v${version}). O aluno já a vê: não a anuncie nem a repita. Para revisar, chame criar_peca com pecaId "${id}".`;
}
