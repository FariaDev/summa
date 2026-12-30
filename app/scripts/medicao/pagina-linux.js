/* Observador das cenas do `linux.mjs`: roda igual na 1.5.3 e no porte. Anota o
   instante de cada quadro (`requestAnimationFrame`) e, por quadro, se havia folha
   de PDF à vista sem desenho. F9 encerra e entrega em `window.__medida`. */
(() => {
  const q = (s) => document.querySelector(s);
  const quadros = [], brancos = [], gestos = [];
  const origem = performance.timeOrigin;
  const vazio = () => {
    const v = q('.pdf-viewport');
    if (!v) return 0;
    const r = v.getBoundingClientRect();
    /* Três pontos da folha: mais barato que varrer as páginas e não pesa na conta. */
    for (const f of [.1, .5, .9]) {
      const el = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height * f).find((e) => e.classList?.contains('pdf-page'));
      if (el && !el.querySelector(':scope > canvas')) return 1;
    }
    return 0;
  };
  let ligado = false, conta = 0, folha = 0;
  /* Uma olhada a cada seis quadros: o teste de acerto também custa. */
  const passo = (t) => { quadros.push(origem + t, performance.now() + origem); if (ligado && conta++ % 6 === 0) folha = vazio(); brancos.push(folha); requestAnimationFrame(passo); };
  requestAnimationFrame(passo);
  addEventListener('wheel', (e) => { ligado = true; gestos.push(origem + performance.now(), e.deltaY); }, {capture: true, passive: true});
  addEventListener('pointermove', () => { if (gestos.length < 40000) gestos.push(origem + performance.now(), 0); }, {capture: true, passive: true});
  addEventListener('keydown', (e) => {
    if (e.key !== 'F9') return;
    e.preventDefault(); e.stopImmediatePropagation();
    const folha = q('.pdf-viewport')?.getBoundingClientRect(), div = q('#divider')?.getBoundingClientRect();
    window.__medida = {quadros, brancos, gestos, extra: window.__extra || null,
      rolou: q('.pdf-viewport')?.scrollTop, paginas: document.querySelectorAll('.pdf-page').length, mensagens: document.querySelectorAll('#messages .message').length,
      chat: getComputedStyle(document.documentElement).getPropertyValue('--chat'), dpr: devicePixelRatio, janela: [innerWidth, innerHeight],
      folha: folha && [folha.x, folha.y, folha.width, folha.height], divisor: div && [div.x, div.y, div.width, div.height]};
  }, true);
})();
