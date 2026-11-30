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
  'O roteiro roda de forma síncrona e determinística, com Math.random e Date fixos. Erros, divergência entre gravações, linhas fora do código ou mais de 400 passos impedem a publicação. Use ver_peca para inspecionar avisos, quadros-chave e testar outras entradas sem publicar.',
  'Para facilitar a leitura: até 120 passos, notas de até 110 caracteres, vetor de até 11 células, árvore de até 6 níveis e 10 nós lado a lado, pilha de até 7 chamadas com 24 caracteres por item.',
  'A peça abre no Quadro da Livre ou aparece no chat da matéria. Para revisar no lugar, use o pecaId retornado e envie a peça completa. Não anuncie nem repita a peça, ela já está na tela.',
  'Quando a mensagem do aluno traz [Peça na Mesa: <pecaId> · passo N], ele perguntou sobre aquele passo; as linhas seguintes são o que ele viu. Para apontar um passo na resposta, escreva [passo N](mesa-peca:<pecaId>?passo=N): o link vira um botão que abre a peça naquele passo. Num “E se…”, responda com ver_peca e entradas novas, sem revisar a peça do aluno.',
].join('\n');

export const VIEW_PIECE_FIELDS = {
  pecaId: {type: 'string', min: 1, max: 68, optional: true, description: 'ID retornado por criar_peca, para inspecionar uma peça já publicada.'},
  peca: {type: 'object', optional: true, fields: {
    kit: PIECE_FIELDS.kit,
    titulo: PIECE_FIELDS.titulo,
    arquivo: PIECE_FIELDS.arquivo,
    linguagem: PIECE_FIELDS.linguagem,
    codigo: PIECE_FIELDS.codigo,
    entradas: PIECE_FIELDS.entradas,
    roteiro: PIECE_FIELDS.roteiro,
  }, description: 'Definição completa da peça para inspecionar antes de publicar (envie pecaId ou peca).'},
  entradas: {type: 'record', max: 16, items: {type: 'string', max: 512}, optional: true, description: 'Entradas diferentes das da peça (ex.: {alvo: "40"}), para responder um “E se…” sem alterar o quadro do aluno.'},
  tema: {type: 'enum', values: ['claro', 'escuro'], optional: true, description: 'Tema da folha de quadros-chave (padrão claro).'},
  largura: {type: 'number', min: 280, max: 1200, optional: true, description: 'Largura da folha em pixels (padrão 800).'},
};

export const VIEW_PIECE_DESCRIPTION = [
  'Inspeciona uma peça do Quadro sem publicar nem alterar o estado do aluno.',
  'Grava duas vezes na janela escondida, compara determinismo, verifica os limites de leitura e devolve passos, avisos (valor encontrado, limite e passos) e um PNG com até 6 quadros-chave.',
  'Passe pecaId (de criar_peca) ou peca (definição completa). Passe entradas diferentes para testar um “E se…”.',
].join('\n');

/** Resume índices 0-based em faixas legíveis 1-based (ex.: "passo 43 a 49 (7)").
 * @param {number[]} lista
 * @example formatarPassosAviso([0, 1, 2]) // 'passo 1 a 3 (3)'
 */
export function formatarPassosAviso(lista) {
  if (!Array.isArray(lista) || !lista.length) return '';
  const ordenados = [...new Set(lista.filter(n => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b);
  if (!ordenados.length) return '';
  const faixas = [];
  let ini = ordenados[0], fim = ordenados[0];
  for (let i = 1; i < ordenados.length; i++) {
    if (ordenados[i] === fim + 1) fim = ordenados[i];
    else { faixas.push(ini === fim ? `${ini + 1}` : `${ini + 1} a ${fim + 1}`); ini = fim = ordenados[i]; }
  }
  faixas.push(ini === fim ? `${ini + 1}` : `${ini + 1} a ${fim + 1}`);
  return ordenados.length === 1 ? `passo ${faixas[0]}` : `passo ${faixas.join(', ')} (${ordenados.length})`;
}

/** Texto compartilhado pelos dois motores após publicação.
 * @param {{title: string, id: string, version: number}} result
 * @example piecePublishedText({title: 'Busca', id: 'act-abc', version: 1})
 */
export function piecePublishedText({title, id, version}) {
  return `Peça “${title}” mostrada na conversa (${id} v${version}). O aluno já a vê: não a anuncie nem a repita. Para revisar, chame criar_peca com pecaId "${id}".`;
}

/** Texto compartilhado pelos dois motores após inspeção com `ver_peca`.
 * @param {{passos: number, avisos?: {texto: string, passos?: number[], bloqueante?: boolean}[], quadros?: {passo: number, marco?: string}[], bloqueante?: boolean}} result
 * @example pieceViewText({passos: 12, avisos: [], quadros: [{passo: 1}]})
 */
export function pieceViewText({passos, avisos = [], quadros = [], bloqueante = false}) {
  const quadrosResumo = quadros.length
    ? ` · ${quadros.length} quadros-chave (${quadros.map(q => q.marco ? `#${q.passo} ${q.marco}` : `#${q.passo}`).join(', ')})`
    : '';
  const linhas = [`${passos} passos${quadrosResumo}.`];
  if (!avisos.length) {
    linhas.push('Sem avisos.');
    return linhas.join('\n');
  }
  linhas.push(bloqueante ? `Avisos (${avisos.length}, bloqueante):` : `Avisos (${avisos.length}):`);
  for (const aviso of avisos) {
    const trecho = formatarPassosAviso(aviso.passos || []);
    const selo = aviso.bloqueante ? '[bloqueante] ' : '';
    linhas.push(`- ${selo}${aviso.texto}${trecho ? ` · ${trecho}` : ''}`);
  }
  return linhas.join('\n');
}

/** Indica quando uma inspeção `ver_peca` voltou com avisos (ícone de alerta em `--danger-text`).
 * @param {any} step
 * @returns {boolean}
 * @example hasPieceViewWarning({toolName: 'ver_peca', status: 'done', resultText: '12 passos.\nAvisos (1):'}) // true
 */
export function hasPieceViewWarning(step) {
  const raw = String(step?.toolName || '').trim();
  const match = /^mcp__mesa__(.+)$/.exec(raw) || /^mesa_(.+)$/.exec(raw);
  const id = match ? match[1] : raw;
  if (id !== 'ver_peca' || step?.status === 'running') return false;
  if (step.status === 'error') return true;
  const text = String(step.resultText ?? step.output ?? step.text ?? '');
  return /^Avisos \(\d+/m.test(text);
}
