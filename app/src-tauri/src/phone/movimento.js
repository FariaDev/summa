/* Os movimentos da página do celular: a foto que sobe ao enviar, o visto riscado
   quando a Summa confirma e a folha que se endireita. Todos passam por cima da
   tela já pronta e nenhum segura um toque. Numa sequência só o primeiro de cada
   toca, e com movimento reduzido nenhum. */
function criarMovimento({agora = () => Date.now(), calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !document.body.animate} = {}) {
  /* Menos que isto entre um e outro ainda é a mesma leva de páginas. */
  const LEVA = 30000;
  const ultimos = {};

  /** Conta o acontecimento e diz se ele abre uma leva. */
  function primeira(nome) {
    const hora = agora(), abre = !(hora - ultimos[nome] < LEVA);
    ultimos[nome] = hora;
    return abre && !calmo();
  }

  /** Uma cópia solta do que está em `tela`, no mesmo lugar, que não recebe toque. */
  function copia(tela) {
    const caixa = tela.getBoundingClientRect(), densidade = Math.min(2, devicePixelRatio || 1), solta = document.createElement('canvas');
    solta.width = Math.max(1, Math.round(caixa.width * densidade)); solta.height = Math.max(1, Math.round(caixa.height * densidade));
    solta.getContext('2d').drawImage(tela, 0, 0, solta.width, solta.height);
    solta.className = 'solta';
    solta.setAttribute('aria-hidden', 'true');
    for (const lado of ['left', 'top', 'width', 'height']) solta.style.setProperty(lado, `${caixa[lado]}px`);
    document.body.append(solta);
    return {solta, caixa};
  }

  /** A foto sai por cima. */
  function subir(tela) {
    const {solta, caixa} = copia(tela);
    solta.style.setProperty('transform-origin', 'center');
    const voo = solta.animate([{transform: 'none'}, {transform: `translateY(-${Math.round(caixa.bottom + 20)}px) scale(.7)`}], {duration: 260, easing: 'cubic-bezier(.5,0,.9,.5)', fill: 'forwards'});
    voo.onfinish = voo.oncancel = () => solta.remove();
  }

  /** `matrix3d` que leva os cantos `de` aos cantos `para`. Pontos em volta da origem do elemento. */
  function leva(de, para) {
    const A = [];
    de.forEach(([x, y], i) => { const [u, v] = para[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); });
    for (let c = 0; c < 8; c++) {
      let p = c;
      for (let l = c + 1; l < 8; l++) if (Math.abs(A[l][c]) > Math.abs(A[p][c])) p = l;
      [A[c], A[p]] = [A[p], A[c]];
      for (let l = 0; l < 8; l++) if (l !== c) { const f = A[l][c] / A[c][c]; for (let k = c; k < 9; k++) A[l][k] -= f * A[c][k]; }
    }
    const [a, b, c, d, e, f, g, h] = A.map((linha, i) => linha[8] / linha[i]);
    return `matrix3d(${[a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, 1].map((n) => +n.toFixed(9)).join(',')})`;
  }

  /**
   * A folha recortada desliza até ficar reta em `destino`; os cantos andam em linha,
   * então os quadros vão calculados. Só `transform` muda: segue liso enquanto a conta
   * da folha ocupa a página. `folha` e `fundo` são cópias de antes da troca de tela;
   * `alvo`, o resultado, só aparece quando a folha para.
   */
  function endireitar({folha, fundo, caixa, cantos, alvo}) {
    const destino = alvo.getBoundingClientRect();
    alvo.classList.add('encoberta');
    const retos = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => [destino.left - caixa.left + u * destino.width, destino.top - caixa.top + v * destino.height]);
    const quadros = [];
    for (let i = 0; i <= 16; i++) {
      const k = i / 16, e = k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2;
      quadros.push({transform: leva(cantos, cantos.map(([x, y], n) => [x + (retos[n][0] - x) * e, y + (retos[n][1] - y) * e]))});
    }
    folha.style.setProperty('clip-path', `polygon(${cantos.map(([x, y]) => `${x}px ${y}px`).join(',')})`);
    const some = fundo.animate([{opacity: 1}, {opacity: 0}], {duration: 180, fill: 'forwards'});
    some.onfinish = some.oncancel = () => fundo.remove();
    const reta = folha.animate(quadros, {duration: 320, fill: 'forwards'});
    const parar = () => { fundo.remove(); folha.remove(); alvo.classList.remove('encoberta'); };
    return {
      parar,
      /** O resultado está pronto por baixo: a folha dá lugar a ele. */
      mostrar() {
        reta.finished.then(() => { alvo.classList.remove('encoberta'); folha.animate([{opacity: 1}, {opacity: 0}], {duration: 200, easing: 'ease-out', fill: 'forwards'}).onfinish = parar; }, parar);
      },
    };
  }

  return {primeira, copia, subir, leva, endireitar};
}
