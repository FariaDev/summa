// @ts-check

/**
 * Monta o "Perguntar aqui" (#227): o instante pintado do roteiro como linhas de
 * texto que o host mostra em "Vai com a mensagem" e manda ao tutor.
 * Fábrica autocontida: o documento da peça a serializa com `toString()`.
 * @param {(chave: string, valores?: Record<string, unknown>) => string} mensagem
 * @param {(pintado: number, total: number) => number} askStep lei 3 do `quadroview.bend`
 * @example pergunta(mensagem, core.askStep).montar(def, rec, 3, {alvo: '23'}, false)
 */
export function pergunta(mensagem, askStep) {
  const texto = value => String(value ?? '—');
  /* O host aceita até 12 linhas de uma linha só com 600 caracteres (#227):
     nota com quebra vira uma linha e entrada longa encurta aqui, em vez de o
     chip sumir; espaços dentro da linha ficam como o aluno os vê. */
  const curto = value => {
    const uma = String(value).replace(/\s*[\r\n]+\s*/g, ' ');
    if (!uma.trim()) return '—';
    return uma.length > 600 ? `${uma.slice(0, 599)}…` : uma;
  };
  const pares = values => Object.entries(values).map(([name, value]) => `${name} = ${texto(value)}`).join(' · ');
  function resumoVetor(e) {
    const partes = [`${e.nome} = [${e.valores.map(texto).join(', ')}]`];
    if (e.faixa) partes.push(mensagem('perguntaFaixa', {lo: e.faixa[0], hi: e.faixa[1]}));
    for (const [nome, i] of Object.entries(e.ponteiros)) partes.push(`${nome} = ${i}`);
    for (const [i, estado] of Object.entries(e.marcas)) partes.push(mensagem('perguntaMarca', {estado, i}));
    return partes.join(' · ');
  }
  function resumoArvore(e) {
    const filho = (id, lado) => e.nos.find(n => n.pai === id && n.lado === lado);
    const escrever = no => {
      if (!no) return '·';
      const esq = filho(no.id, 'esq'), dir = filho(no.id, 'dir');
      return esq || dir ? `${texto(no.v)}(${escrever(esq)}, ${escrever(dir)})` : texto(no.v);
    };
    const raiz = e.nos.find(n => !n.pai);
    if (!raiz) return `${e.nome} = ${mensagem('vazia')}`;
    const atual = e.nos.find(n => n.estado === 'atual');
    const desenho = `${e.nome} = ${escrever(raiz)}`;
    return atual ? `${desenho} · ${mensagem('perguntaAtual', {valor: texto(atual.v)})}` : desenho;
  }
  function linhaPilha(pilha) {
    if (!pilha) return [];
    const itens = [...pilha.itens].reverse().join(' · ');
    return [[mensagem('perguntaPilha'), itens ? mensagem('perguntaTopo', {itens}) : mensagem('vazia')]];
  }
  /**
   * @param {any} def @param {any} rec @param {number} pintado índice do passo na tela
   * @param {Record<string, string>} entradas @param {boolean} ramo
   */
  function montar(def, rec, pintado, entradas, ramo) {
    const total = rec.frames.length, i = askStep(pintado, total), frame = rec.frames[i];
    const passo = {passo: i + 1, total, linha: frame.linha};
    const antes = [
      [mensagem('perguntaLinha'), `${frame.linha}: ${String(def.codigo[frame.linha - 1] ?? '').trim()}`],
      [mensagem('perguntaVariaveis'), pares(frame.vars) || '—'],
      ...linhaPilha(frame.pilha),
    ];
    const depois = [
      ...(Object.keys(entradas).length ? [[mensagem('perguntaEntrada'), pares(entradas)]] : []),
      [mensagem('perguntaPasso'), mensagem('perguntaPassoNota', {...passo, nota: frame.nota})],
      ...(ramo ? [[mensagem('perguntaRamo'), mensagem('perguntaRamoNota')]] : []),
    ];
    const est = frame.est.slice(0, 12 - antes.length - depois.length)
      .map(e => e.tipo === 'vetor' ? [mensagem('perguntaVetor'), resumoVetor(e)] : [mensagem('perguntaArvore'), resumoArvore(e)]);
    const linhas = [...antes, ...est, ...depois].map(([nome, valor]) => [nome, curto(valor)]);
    return {rotulo: mensagem(ramo ? 'perguntaRotuloRamo' : 'perguntaRotulo', passo), linhas, passo: i + 1, ramo};
  }
  return {montar};
}
