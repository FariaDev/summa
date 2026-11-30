// @ts-check

/**
 * Liga controles e estado do aluno à gravação, sem executar o roteiro ao buscar um passo.
 * @param {HTMLElement} root
 * @param {any} def
 * @param {{gravar: Function, palco: ReturnType<typeof import('./palco.mjs').palco>, inspecionar?: ReturnType<typeof import('./inspecionar.mjs').inspecionar>, pergunta: ReturnType<typeof import('./pergunta.mjs').pergunta>, clampStep: Function, textos: Record<string, string>, mensagem: Function, mesa: any, jsonSize: typeof import('../../activity-messages.mjs').jsonSize, maxStateBytes: number}} kit
 * @example transporte(root, def, kit)
 */
export function transporte(root, def, {gravar, palco, inspecionar, pergunta, clampStep, textos, mensagem, mesa, jsonSize, maxStateBytes}) {
  const recordingJson = recording => JSON.stringify(recording, (_key, value) =>
    typeof value === 'bigint' ? `bigint:${value}` : typeof value === 'string' ? `string:${value}` : value);
  /** @param {string} name @returns {Element} */
  const r = name => {
    const node = root.querySelector(`[data-r="${name}"]`);
    if (!node) throw new Error(`data-r: received null; expected ${name}`);
    return node;
  };
  const doc = root.ownerDocument;
  const el = (tag, cls, text) => {
    const node = doc.createElement(tag);
    node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const entries = Object.entries(def.entradas);
  const ini = Object.fromEntries(entries.map(([n, e]) => [n, e.valor]));
  const stage = /** @type {SVGSVGElement} */ (r('stage'));
  const scrub = /** @type {HTMLElement} */ (r('scrub'));
  const inputs = /** @type {HTMLElement} */ (r('entradas'));
  const apply = r('fork');
  const stack = /** @type {HTMLElement} */ (r('pilha'));
  const prev = /** @type {HTMLButtonElement} */ (r('prev'));
  const next = /** @type {HTMLButtonElement} */ (r('next'));
  const read = r('read'), note = r('nota'), vars = r('vars'), play = r('play'), ask = r('ask');
  const fields = entries.map(([name, e]) => {
    const label = el('label', 'qr-entrada', e.rotulo), input = el('input', '');
    input.maxLength = 512;
    input.spellcheck = false;
    label.append(input);
    inputs.insertBefore(label, apply);
    return [name, input];
  });
  inputs.hidden = !fields.length;
  r('titulo').textContent = def.titulo;
  r('arquivo').textContent = `${def.arquivo} · ${def.linguagem}`;
  stage.setAttribute('aria-label', mensagem('visual', {titulo: def.titulo}));
  const linhas = def.codigo.map((text, i) => {
    const row = el('div', 'qr-linha');
    row.append(el('span', 'qr-num', String(i + 1)), el('span', '', text));
    r('code').append(row);
    return row;
  });
  let rec, i = 0, timer = 0, entradas = ini, init = false, edited = false;
  /** @type {HTMLElement | null} */
  let active = null;
  const ultimo = () => rec.frames.length - 1;
  const limitar = n => Number.isSafeInteger(n) ? clampStep(n < 0, Math.max(n, 0), rec.frames.length) : 0;
  const parar = () => { clearInterval(timer); timer = 0; };
  const salvar = () => { edited = true; mesa.state({passo: i, entradas}); };
  const preencher = () => fields.forEach(([name, input]) => { input.value = entradas[name]; });

  function pintarPilha(pilha) {
    stack.hidden = !rec.maxPilha && !pilha;
    if (stack.hidden) return;
    stack.style.minHeight = `${20 + rec.maxPilha * 29}px`;
    const items = pilha?.itens || [];
    stack.replaceChildren(el('strong', '', pilha?.nome || textos.pilhaTitulo));
    [...items].reverse().forEach((text, n) => stack.append(el('div', n ? 'qr-chamada' : 'qr-chamada topo', text)));
    if (!items.length) stack.append(el('span', '', textos.vazia));
  }
  function pintarVars(frame) {
    const prior = rec.frames[i - 1]?.vars;
    const textoVar = value => String(value ?? '—');
    vars.replaceChildren(...Object.entries(frame.vars).map(([name, value]) => {
      const text = textoVar(value);
      const changed = prior && Object.hasOwn(prior, name) && textoVar(prior[name]) !== text;
      const row = el('div', changed ? 'qr-var mudou' : 'qr-var');
      row.append(el('span', '', name), el('b', '', text));
      return row;
    }));
  }
  function pintar() {
    const frame = rec.frames[i], step = {passo: i + 1, total: rec.frames.length};
    active?.removeAttribute('aria-current');
    const row = linhas[frame.linha - 1];
    row.setAttribute('aria-current', 'step');
    active = row;
    palco.syncStage(stage, palco.itensDoPasso(frame, rec));
    pintarPilha(frame.pilha);
    pintarVars(frame);
    note.textContent = frame.nota;
    read.textContent = mensagem('leitura', step);
    scrub.setAttribute('aria-valuenow', String(i + 1));
    scrub.setAttribute('aria-valuetext', mensagem('passo', step));
    scrub.style.setProperty('--qr-progresso', `${ultimo() ? i / ultimo() * 100 : 0}%`);
    play.textContent = timer ? textos.pausar : textos.rodar;
    ask.toggleAttribute('hidden', Boolean(timer));
    prev.disabled = i === 0;
    next.disabled = i === ultimo();
  }
  function atualizarGravacao(nextRec, values, step) {
    rec = nextRec;
    entradas = values;
    i = limitar(step);
    stage.setAttribute('viewBox', `0 0 ${rec.W} ${rec.H}`);
    /* Largura natural do desenho (texto em 1:1); o Quadro ampliado sobe a
       escala pelo `--qr-escala` do roteiro.css (#327). */
    stage.style.maxWidth = `calc(${rec.W}px * var(--qr-escala, 1))`;
    inputs.style.maxWidth = stage.style.maxWidth;
    stage.toggleAttribute('hidden', !rec.topo.length);
    scrub.replaceChildren(...rec.marcos.map(({t, label}, j) => {
      const mark = el('span', 'qr-marco');
      mark.title = label;
      mark.style.flexGrow = String((rec.marcos[j + 1]?.t ?? rec.frames.length) - t);
      return mark;
    }), el('span', 'qr-pino'));
    scrub.setAttribute('aria-valuemax', String(rec.frames.length));
    pintar();
  }

  function seek(n, pause = true) {
    if (!rec) return;
    if (pause) parar();
    i = limitar(n);
    pintar();
    salvar();
  }
  function reproduzir() {
    if (!rec) return;
    if (timer) { parar(); pintar(); return; }
    if (!ultimo()) return;
    timer = window.setInterval(() => {
      if (i >= ultimo()) { parar(); pintar(); }
      else seek(i + 1, false);
    }, 600);
    if (i >= ultimo()) seek(0, false);
    else pintar();
  }
  function aplicarEntradas() {
    const values = Object.fromEntries(fields.map(([name, input]) => [name, input.value]));
    if (rec && fields.every(([name]) => values[name] === entradas[name])) return;
    parar();
    try {
      const nextRec = gravar(def, values);
      const bytes = jsonSize({passo: nextRec.frames.length - 1, entradas: values});
      if (bytes > maxStateBytes) throw new Error(mensagem('tamanhoEstado', {bytes, max: maxStateBytes}));
      atualizarGravacao(nextRec, values, 0);
      salvar();
    } catch (error) {
      preencher();
      if (rec) pintar();
      note.textContent = mensagem('erroEntrada', {erro: error.message});
    }
  }
  /* "Perguntar aqui" e "E se…" (#227): o chip leva o passo pintado; o ramo
     leva as entradas digitadas sem regravar a peça do aluno. */
  function perguntar(ramo) {
    if (!rec) return;
    parar();
    const digitadas = Object.fromEntries(fields.map(([name, input]) => [name, input.value]));
    mesa.ask(pergunta.montar(def, rec, i, ramo ? digitadas : entradas, ramo));
    preencher();
    pintar();
  }
  function apontar(event) {
    const {left, width} = scrub.getBoundingClientRect();
    if (rec && width > 0) seek(Math.round((event.clientX - left) / width * ultimo()));
  }
  scrub.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    scrub.setPointerCapture(event.pointerId);
    apontar(event);
  });
  scrub.addEventListener('pointermove', event => {
    if (scrub.hasPointerCapture(event.pointerId)) apontar(event);
  });
  scrub.addEventListener('keydown', event => {
    if (event.isComposing || !rec) return;
    const target = {ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: ultimo()};
    if (!Object.hasOwn(target, event.key)) return;
    event.preventDefault();
    seek(target[event.key]);
  });
  play.addEventListener('click', reproduzir);
  prev.addEventListener('click', () => seek(i - 1));
  next.addEventListener('click', () => seek(i + 1));
  apply.addEventListener('click', () => perguntar(true));
  ask.addEventListener('click', () => perguntar(false));
  inputs.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      aplicarEntradas();
    }
  });
  preencher();
  try { atualizarGravacao(gravar(def, ini), ini, 0); }
  catch (error) { note.textContent = error.message; mesa.error(error.message); }
  mesa.onMessage(({type, state, passo}) => {
    if (type === 'goto') { seek(Number(passo) - 1); return; }
    if (init || type !== 'init') return;
    init = true;
    if (!state || edited) return;
    const values = Object.fromEntries(fields.map(([name]) => {
      const value = Object.hasOwn(state.entradas ?? {}, name) ? state.entradas[name] : undefined;
      return [name, typeof value === 'string' && value.length <= 512 ? value : ini[name]];
    }));
    try {
      const sameIni = Boolean(rec) && fields.every(([name]) => values[name] === ini[name]);
      if (state.quadroReview === true) {
        if (inspecionar) {
          const reviewed = inspecionar.analisar(def, values, sameIni ? rec : null);
          if (state.quadroSheet === true) inspecionar.pintarFolha(root, def, reviewed, palco);
          mesa.state({quadroReview: {passos: reviewed.passos, avisos: reviewed.avisos, quadros: reviewed.quadros, entradas: values}, quadroReviewSteps: reviewed.passos});
          return;
        }
        const nextRec = sameIni ? rec : gravar(def, values);
        const repeated = gravar(def, values);
        if (recordingJson(nextRec) !== recordingJson(repeated)) throw new Error(textos.naoDeterminista);
        mesa.state({quadroReviewSteps: repeated.frames.length});
        return;
      }
      const nextRec = sameIni ? rec : gravar(def, values);
      atualizarGravacao(nextRec, values, state.passo);
      preencher();
    } catch (error) {
      note.textContent = mensagem('erroEntrada', {erro: error.message});
      if (state.quadroReview === true) mesa.error(error.message);
    }
  });
}
