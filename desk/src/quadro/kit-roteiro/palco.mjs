// @ts-check

/**
 * Mede e pinta estruturas em três camadas SVG, mantendo a identidade dos itens.
 * @example palco().syncStage(svg, itens)
 */
export function palco() {
  const EST = {W: 480, pad: 12, cel: 40, celH: 34, gap: 4, nomeW: 28, ptrRow: 20, dx: 44, dy: 54, r: 16};
  const COR_PONTEIRO = ['var(--plot-1)', 'var(--plot-2)', 'var(--plot-5)', 'var(--plot-3)'];
  const em = (x, y) => ({transform: `translate(${x}px, ${y}px)`});

  function layoutArvore(e) {
    const filhos = new Map(e.nos.map(n => [`${n.pai}:${n.lado}`, n]));
    const filho = (id, lado) => filhos.get(`${id}:${lado}`);
    const pos = {};
    let i = 0, prof = 0;
    const visita = (n, d) => {
      if (!n) return;
      visita(filho(n.id, 'esq'), d + 1);
      pos[n.id] = {i: i++, d}; prof = Math.max(prof, d);
      visita(filho(n.id, 'dir'), d + 1);
    };
    visita(e.nos.find((n) => !n.pai), 0);
    return {pos, n: i, prof};
  }
  const MEDIR = {
    vetor: (e) => ({w: EST.nomeW + e.valores.length * (EST.cel + EST.gap), h: EST.celH + 22 + Object.keys(e.cores).length * EST.ptrRow}),
    arvore(e) {
      const L = layoutArvore(e);
      return {w: L.n * EST.dx, h: e.nos.length ? 2 * EST.r + L.prof * EST.dy : 0, niveis: e.nos.length ? L.prof + 1 : 0, largura: L.n};
    },
  };
  function medidas(frames) {
    const alt = [], larg = [];
    let maxPilha = 0;
    for (const f of frames) {
      f.est.forEach((e, j) => { const m = MEDIR[e.tipo](e); alt[j] = Math.max(alt[j] || 0, m.h); larg[j] = Math.max(larg[j] || 0, m.w); });
      if (f.pilha) maxPilha = Math.max(maxPilha, f.pilha.itens.length);
    }
    const topo = [], layout = fixarLayouts(frames);
    layout.forEach((L, i) => {
      larg[i] = Math.max(larg[i] || 0, L.n * EST.dx);
      alt[i] = Math.max(alt[i] || 0, 2 * EST.r + L.prof * EST.dy);
    });
    let y = EST.pad;
    alt.forEach((h) => { topo.push(y); y += h + 2 * EST.pad; });
    return {topo, layout, W: Math.max(EST.W, ...larg.map((w) => w + 2 * EST.pad)), H: Math.max(y - EST.pad, 2 * EST.pad), maxPilha};
  }
  /* Layout da árvore fixo para a gravação inteira, tirado da união dos nós de
     todos os passos: inserir um nó não empurra os outros (rodada 3: com o
     layout por passo a árvore inteira escorregava a cada inserção). */
  function fixarLayouts(frames) {
    const unioes = [];
    for (const f of frames) f.est.forEach((e, j) => {
      if (e.tipo !== 'arvore') return;
      const u = unioes[j] = unioes[j] || new Map();
      e.nos.forEach((n) => u.set(n.id, n));
    });
    return unioes.map((u) => u && layoutArvore({nos: [...u.values()]}));
  }
  function itensVetor(e, top, W, out, chave) {
    const {cel, celH, gap, nomeW, ptrRow} = EST, passo = cel + gap;
    const x0 = (W - (nomeW + e.valores.length * passo - gap)) / 2 + nomeW;
    out.push({k: `${chave}:nome`, camada: 2, tag: 'text', cls: 'est-nome', a: {x: x0 - 10, y: top + celH / 2 + 4.5, 'text-anchor': 'end'}, t: e.nome});
    e.valores.forEach((v, i) => {
      const m = e.marcas[i] || '', fora = e.faixa && (i < e.faixa[0] || i > e.faixa[1]) && m !== 'achado';
      const s = {...em(x0 + i * passo, top), opacity: fora ? .35 : 1};
      out.push({k: `${chave}:c${i}`, camada: 1, tag: 'rect', cls: `est-cel ${m}`, a: {width: cel, height: celH, rx: 4}, s});
      out.push({k: `${chave}:v${i}`, camada: 2, tag: 'text', cls: `est-val ${m}`, a: {x: cel / 2, y: celH / 2 + 4.5, 'text-anchor': 'middle'}, s, t: String(v)});
      out.push({k: `${chave}:i${i}`, camada: 2, tag: 'text', cls: 'est-idx', a: {x: x0 + i * passo + cel / 2, y: top + celH + 14, 'text-anchor': 'middle'}, t: String(i)});
    });
    const fila = {};
    for (const [nome, i] of Object.entries(e.ponteiros)) {
      if (!Number.isInteger(i) || i < 0 || i >= e.valores.length) continue;   // hi = −1 não aponta para célula nenhuma
      const row = fila[i] = (fila[i] ?? -1) + 1;
      const s = {...em(x0 + i * passo + cel / 2, top + celH + 22 + row * ptrRow), fill: COR_PONTEIRO[e.cores[nome]]};
      out.push({k: `${chave}:pa:${nome}`, camada: 2, tag: 'path', cls: 'est-ptr', a: {d: 'M0 0l-4.5 6h9z'}, s});
      out.push({k: `${chave}:pt:${nome}`, camada: 2, tag: 'text', cls: 'est-ptr-t', a: {y: 17, 'text-anchor': 'middle'}, s, t: nome});
    }
  }
  /* O nó novo nasce na posição do pai e desce até o lugar dele, com a aresta
     crescendo junto (`de` é o estilo inicial, só na criação). O anel do nó
     atual é um item só, então ele percorre a descida em vez de piscar. */
  function itensArvore(e, top, W, out, chave, L) {
    const {dx, dy, r} = EST, porId = new Map(e.nos.map((n) => [n.id, n]));
    const x0 = (W - L.n * dx) / 2 + dx / 2;
    const xy = (id) => [x0 + L.pos[id].i * dx, top + r + L.pos[id].d * dy];
    const aceso = (n) => n && ['caminho', 'atual'].includes(n.estado);
    for (const no of e.nos) {
      const [x, y] = xy(no.id), pai = no.pai && porId.get(no.pai);
      const [px, py] = pai ? xy(pai.id) : [x, y], de = pai ? em(px, py) : null;
      if (pai) {
        /* A aresta para nas bordas dos círculos, não nos centros: o fill do
           nó "caminho" é translúcido no escuro (`--mesa-hover` =
           `rgb(255 255 255/.05)`), então a linha centro a centro aparecia
           através do círculo, por cima dos dígitos (rodada 4, letra L). */
        const dist = Math.hypot(x - px, y - py) || 1;
        const [sx, sy] = [px + (x - px) / dist * r, py + (y - py) / dist * r];
        const [ex, ey] = [x - (x - px) / dist * r, y - (y - py) / dist * r];
        out.push({k: `${chave}:e:${no.id}`, camada: 0, tag: 'path', cls: `est-aresta${aceso(pai) && (aceso(no) || no.estado === 'novo') ? ' caminho' : ''}`, s: {d: `path("M${sx} ${sy}L${ex} ${ey}")`}, de: {d: `path("M${sx} ${sy}L${sx} ${sy}")`}});
      }
      out.push({k: `${chave}:n:${no.id}`, camada: 1, tag: 'circle', cls: `est-no ${no.estado}`, a: {r}, s: em(x, y), de});
      out.push({k: `${chave}:t:${no.id}`, camada: 2, tag: 'text', cls: `est-no-t ${no.estado}`, a: {y: 4.5, 'text-anchor': 'middle'}, s: em(x, y), de, t: String(no.v)});
    }
    const atual = e.nos.find((n) => n.estado === 'atual');
    if (atual) out.push({k: `${chave}:cursor`, camada: 2, tag: 'circle', cls: 'est-cursor', a: {r: r + 5}, s: em(...xy(atual.id))});
  }
  const ITENS = {vetor: itensVetor, arvore: itensArvore};
  function itensDoPasso(f, rec) {
    const out = [];
    f.est.forEach((e, j) => ITENS[e.tipo](e, rec.topo[j], rec.W, out, j, rec.layout[j]));
    return out;
  }

  /* Reconciliação por chave: o elemento que já existe só muda de atributo, então
     a transição CSS anda (ponteiro desliza, nó acende); camadas fixas evitam
     reordenar nós no DOM. */
  function syncStage(svg, itens) {
    const camadas = svg.querySelectorAll('[data-camada]');
    const anima = !svg.ownerDocument.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const vivos = new Map([...svg.querySelectorAll('[data-k]')].map((el) => [el.dataset.k, el]));
    for (const it of itens) {
      let el = vivos.get(it.k);
      if (el) vivos.delete(it.k);
      else {
        el = svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg', it.tag); el.dataset.k = it.k; camadas[it.camada].appendChild(el);
        if (it.de && anima) {
          el.setAttribute('class', it.cls);
          for (const [n, v] of Object.entries(it.a || {})) el.setAttribute(n, v);
          for (const [n, v] of Object.entries(it.de)) el.style.setProperty(n, v);
          el.getBoundingClientRect();
        }
      }
      el.setAttribute('class', it.cls);
      for (const [n, v] of Object.entries(it.a || {})) el.setAttribute(n, v);
      for (const [n, v] of Object.entries(it.s || {})) el.style.setProperty(n, v);
      if (it.t != null && el.textContent !== it.t) el.textContent = it.t;
    }
    vivos.forEach((el) => el.remove());
  }
  return {medidas, medirArvore: MEDIR.arvore, itensDoPasso, syncStage};
}
