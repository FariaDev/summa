// @ts-check

/**
 * Grava um roteiro duas vezes, confere determinismo e limites (§6.2) e escolhe
 * até 6 quadros-chave para a folha da ferramenta `ver_peca`.
 * @param {Function} gravar
 * @param {(arvore: any) => {niveis: number, largura: number}} medirArvore
 * @param {Record<string, string>} textos
 * @param {(key: string, args?: Record<string, any>) => string} mensagem
 * @example inspecionar(gravar, palco.medirArvore, textos, mensagem).analisar(def, {alvo: '23'})
 */
export function inspecionar(gravar, medirArvore, textos, mensagem) {
  const LIMITE = {nota: 110, celulas: 11, largura: 10, niveis: 6, pilha: 7, item: 24, passos: 120};
  const serializar = valor => JSON.stringify(valor, (_key, item) =>
    typeof item === 'bigint' ? `bigint:${item}` : typeof item === 'string' ? `string:${item}` : item);

  function quadrosChave(rec) {
    const n = rec.frames.length;
    const fins = [...new Set(rec.marcos.map((_m, j) => (rec.marcos[j + 1]?.t ?? n) - 1).filter(i => i >= 0))];
    const espalha = (lista, k) => (k <= 1
      ? [lista[0]]
      : [...new Set(Array.from({length: k}, (_, j) => lista[Math.round(j * (lista.length - 1) / (k - 1))]))]);
    if (fins.length < 3) return espalha([...Array(n).keys()], Math.min(4, n));
    return fins.length <= 6 ? fins : espalha(fins, 6);
  }

  function analisar(def, entradas, primeira = null) {
    const a = primeira || gravar(def, entradas, {permitirLinhaFora: true});
    const b = gravar(def, entradas, {permitirLinhaFora: true});
    const fr = a.frames;
    /** @type {{codigo: string, texto: string, encontrado: number | null, limite: number | null, passos: number[], bloqueante: boolean}[]} */
    const avisos = [];
    const passos = fn => fr.flatMap((f, i) => (fn(f, i) ? [i] : []));
    const maior = fn => Math.max(0, ...fr.flatMap(fn));
    const adicionar = (codigo, texto, encontrado, limite, lista, bloqueante = false) => {
      if (lista.length) avisos.push({codigo, texto, encontrado, limite, passos: lista, bloqueante});
    };

    if (serializar(a) !== serializar(b)) {
      avisos.push({codigo: 'naoDeterminista', texto: textos.naoDeterminista, encontrado: null, limite: null, passos: [], bloqueante: true});
    }
    adicionar('semNota', textos.avisoSemNota, null, null, passos(f => !f.nota.trim()));
    const maxNota = maior(f => [f.nota.length]);
    adicionar('notaLonga', mensagem('avisoNotaLonga', {encontrado: maxNota, limite: LIMITE.nota}), maxNota, LIMITE.nota, passos(f => f.nota.length > LIMITE.nota));
    const fora = passos(f => !(Number.isInteger(f.linha) && f.linha >= 1 && f.linha <= def.codigo.length));
    if (fora.length) {
      avisos.push({codigo: 'linhaFora', texto: mensagem('avisoLinhaFora', {encontrado: fr[fora[0]].linha, limite: def.codigo.length}), encontrado: fr[fora[0]].linha, limite: def.codigo.length, passos: fora, bloqueante: true});
    }
    const framesJson = fr.map(serializar);
    adicionar('passoIgual', textos.avisoPassoIgual, null, null, passos((_f, i) => i > 0 && framesJson[i] === framesJson[i - 1]));

    const vetores = f => f.est.filter(e => e.tipo === 'vetor');
    const arvores = f => f.est.filter(e => e.tipo === 'arvore');
    const maxCelulas = maior(f => vetores(f).map(e => e.valores.length));
    adicionar('vetorGrande', mensagem('avisoVetor', {encontrado: maxCelulas, limite: LIMITE.celulas}), maxCelulas, LIMITE.celulas, passos(f => vetores(f).some(e => e.valores.length > LIMITE.celulas)));
    const maxNiveis = maior(f => arvores(f).map(e => medirArvore(e).niveis));
    adicionar('arvoreNiveis', mensagem('avisoArvoreNiveis', {encontrado: maxNiveis, limite: LIMITE.niveis}), maxNiveis, LIMITE.niveis, passos(f => arvores(f).some(e => medirArvore(e).niveis > LIMITE.niveis)));
    const maxLargura = maior(f => arvores(f).map(e => medirArvore(e).largura));
    adicionar('arvoreLargura', mensagem('avisoArvoreLargura', {encontrado: maxLargura, limite: LIMITE.largura}), maxLargura, LIMITE.largura, passos(f => arvores(f).some(e => medirArvore(e).largura > LIMITE.largura)));
    const maxPilha = maior(f => (f.pilha ? [f.pilha.itens.length] : []));
    adicionar('pilhaGrande', mensagem('avisoPilha', {encontrado: maxPilha, limite: LIMITE.pilha}), maxPilha, LIMITE.pilha, passos(f => Boolean(f.pilha && f.pilha.itens.length > LIMITE.pilha)));
    const maxItem = maior(f => (f.pilha ? f.pilha.itens.map(t => t.length) : []));
    adicionar('itemPilhaLongo', mensagem('avisoItemPilha', {encontrado: maxItem, limite: LIMITE.item}), maxItem, LIMITE.item, passos(f => Boolean(f.pilha && f.pilha.itens.some(t => t.length > LIMITE.item))));
    if (fr.length > LIMITE.passos) {
      avisos.push({codigo: 'muitosPassos', texto: mensagem('avisoPassos', {encontrado: fr.length, limite: LIMITE.passos}), encontrado: fr.length, limite: LIMITE.passos, passos: [], bloqueante: false});
    }

    const marcoDe = idx => [...a.marcos].reverse().find(m => m.t <= idx)?.label || '';
    const indices = quadrosChave(a);
    const quadros = indices.map(idx => ({
      passo: idx + 1,
      linha: fr[idx].linha,
      marco: a.marcos.length > 1 ? marcoDe(idx) : '',
      nota: fr[idx].nota,
    }));
    return {passos: fr.length, avisos, indices, quadros, rec: a};
  }

  function pintarFolha(root, def, resultado, palco) {
    const doc = root.ownerDocument;
    const criar = (tag, cls, text) => {
      const node = doc.createElement(tag);
      if (cls) node.className = cls;
      if (text !== undefined) node.textContent = text;
      return node;
    };
    const {rec, indices, quadros, passos} = resultado;
    const sheet = criar('section', 'qr qr-sheet');
    const head = criar('header', 'qr-head');
    head.append(criar('h1', '', def.titulo), criar('small', '', `${def.arquivo} · ${mensagem('folhaPassos', {total: passos})}`));
    const grid = criar('div', indices.length === 1 ? 'qr-sheet-grid uma' : 'qr-sheet-grid');
    indices.forEach((idx, pos) => {
      const frame = rec.frames[idx];
      const info = quadros[pos];
      const fig = criar('figure', 'qr-quadro');
      const hasStage = Boolean(rec.topo.length);
      const hasStack = Boolean(rec.maxPilha || frame.pilha);
      if (hasStage) {
        const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'qr-stage');
        svg.setAttribute('viewBox', `0 0 ${rec.W} ${rec.H}`);
        for (let camada = 0; camada < 3; camada++) {
          const g = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
          g.dataset.camada = String(camada);
          svg.append(g);
        }
        palco.syncStage(svg, palco.itensDoPasso(frame, rec));
        fig.append(svg);
      }
      if (hasStack) {
        const stack = criar('div', 'qr-pilha');
        const items = frame.pilha?.itens || [];
        stack.append(criar('strong', '', frame.pilha?.nome || textos.pilhaTitulo));
        [...items].reverse().forEach((text, n) => stack.append(criar('div', n ? 'qr-chamada' : 'qr-chamada topo', text)));
        if (!items.length) stack.append(criar('span', '', textos.vazia));
        fig.append(stack);
      }
      if (!hasStage && !hasStack) {
        const box = criar('div', 'qr-quadro-texto');
        const codeLine = def.codigo[frame.linha - 1] || '';
        box.append(criar('code', '', `${frame.linha}: ${codeLine.trim()}`));
        if (frame.nota) box.append(criar('p', '', frame.nota));
        fig.append(box);
      }
      const legenda = info.marco
        ? `${mensagem('folhaPasso', {passo: info.passo})} · ${info.marco}`
        : mensagem('folhaPasso', {passo: info.passo});
      fig.append(criar('figcaption', 'qr-quadro-legenda', legenda));
      grid.append(fig);
    });
    sheet.append(head, grid);
    root.replaceChildren(sheet);
  }

  return {LIMITE, quadrosChave, analisar, pintarFolha};
}
