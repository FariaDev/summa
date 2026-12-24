// @ts-check
// Os três exemplos que se mexe em Recursos: a dúvida entre as linhas, o livro por trechos e o cartão do Caderno.
import {$, $$, anima, diaDaqui, levaFoco, numero, texto} from './dom.js';

/** Dúvida entre as linhas: um trecho marcado por vez. */
function ligaTrechos() {
  const caixa = $('#trechos'), marcas = $$('.trecho', caixa), respostas = $$('.resp', caixa);
  for (const b of marcas) b.addEventListener('click', () => {
    for (const x of marcas) x.setAttribute('aria-pressed', String(x === b));
    respostas.forEach((r, k) => { const on = k === Number(b.dataset.d); r.classList.toggle('on', on); r.setAttribute('aria-hidden', String(!on)); });
  });
}

/** Livro: um trecho por vez, e a pergunta no meio segura a página até a pessoa responder. */
function ligaLivro() {
  const PERGUNTA = 3, livro = $('#livro'), trechos = $$('.tx', livro), barras = $$('.tre b', livro);
  const revelar = $('#revelar'), opcoes = $$('.opc button', livro);
  let lidos = 1, resposta = '';
  const mostra = () => {
    const travado = lidos === PERGUNTA && !resposta;
    trechos.forEach((p, k) => { p.classList.toggle('lido', k < lidos); if (k < lidos) p.removeAttribute('aria-hidden'); else p.setAttribute('aria-hidden', 'true'); });
    barras.forEach((b, k) => b.classList.toggle('on', k < lidos));
    $('.opc', livro).classList.toggle('on', travado);
    $('.fb', livro).classList.toggle('on', lidos >= PERGUNTA && Boolean(resposta));
    for (const b of opcoes) b.disabled = !travado;
    revelar.disabled = travado;
    revelar.textContent = texto(lidos < trechos.length ? 'reveal' : 'again');
  };
  revelar.addEventListener('click', (/** @type {Event} */ e) => {
    if (lidos < trechos.length) lidos++; else { lidos = 1; resposta = ''; }
    mostra();
    if (revelar.disabled) levaFoco(e, opcoes[0]);
  });
  for (const b of opcoes) b.addEventListener('click', (/** @type {Event} */ e) => {
    resposta = b.dataset.r;
    $('#veredito').textContent = texto(resposta === 'dobra' ? 'right' : 'doubles');
    mostra();
    levaFoco(e, revelar);
  });
}

/** Caderno: arrastar os vetores troca a questão; a resposta varre a área e só então abre as notas. */
function ligaCaderno() {
  const svg = $('#det'), rodada = $('#rodada'), mostrar = $('#mostrar'), notas = $$('.notas button', rodada);
  /** @type {Record<string, number[]>} */
  const inteiro = {u: [1, 2], v: [3, 1]};
  /** @type {Record<string, number[]>} */
  const mao = {u: [1, 2], v: [3, 1]}; // onde a ponta está desenhada; o inteiro mais perto vale na conta
  let varre = 0, puxando = '', paraArea = () => {}, paraMao = () => {};
  const em = (/** @type {number[]} */ [x, y]) => [60 + 34 * x, 215 - 34 * y];
  const cabe = (/** @type {number[]} */ [x, y]) => [Math.max(0, Math.min(6, x)), Math.max(0, Math.min(3, y))];

  const desenha = () => {
    const {u, v} = mao, ate = v.map((c) => c * varre), soma = [u[0] + ate[0], u[1] + ate[1]];
    $('#det-area').setAttribute('d', `M${[[0, 0], u, soma, ate].map((p) => em(p).map((c) => c.toFixed(1)).join(' ')).join('L')}Z`);
    for (const q of ['u', 'v']) {
      const [x, y] = em(mao[q]);
      $(`[data-reta=${q}]`, svg).setAttribute('d', `M60 215L${x.toFixed(1)} ${y.toFixed(1)}`);
      for (const c of $$(`[data-alca=${q}] circle`, svg)) { c.setAttribute('cx', x.toFixed(1)); c.setAttribute('cy', y.toFixed(1)); }
    }
  };
  const questao = () => {
    const {u, v} = inteiro, det = u[0] * v[1] - u[1] * v[0];
    for (const q of ['u', 'v']) {
      const par = `(${inteiro[q].join(', ')})`;
      for (const el of $$(`[data-v=${q}]`)) el.textContent = par;
      const alca = $(`[data-alca=${q}]`, svg);
      alca.setAttribute('aria-valuenow', String(inteiro[q][0]));
      alca.setAttribute('aria-valuetext', par);
    }
    $('#conta').textContent = `${u[0]} · ${v[1]} − ${u[1]} · ${v[0]} = ${numero(det, 0)}`;
    $('#legenda').textContent = det ? texto('area', {n: Math.abs(det)}) : texto('line');
  };
  const daNota = (/** @type {HTMLElement|null} */ nota) => {
    for (const b of notas) { b.setAttribute('aria-pressed', String(b === nota)); b.classList.toggle('apaga', Boolean(nota) && b !== nota); }
    $('#volta').hidden = !nota;
    if (nota) $('#volta-dia').textContent = nota.dataset.dias === '1' ? texto('backTomorrow') : texto('backOn', {d: diaDaqui(Number(nota.dataset.dias))});
  };
  const abre = (/** @type {boolean} */ on) => {
    paraArea();
    rodada.classList.toggle('on', on);
    $('.antes', rodada).setAttribute('aria-hidden', String(on));
    $('.depois', rodada).setAttribute('aria-hidden', String(!on));
    mostrar.disabled = on;
    for (const b of notas) b.disabled = !on;
    daNota(null);
    varre = 0;
    desenha();
    if (on) paraArea = anima(620, (k) => { varre = k; desenha(); });
  };
  const move = (/** @type {string} */ q, /** @type {number[]} */ para) => {
    if (!(para[0] || para[1]) || para.join() === inteiro[q].join()) return;
    inteiro[q] = para;
    questao();
    abre(false);
  };

  for (const alca of $$('[data-alca]', svg)) {
    const q = alca.dataset.alca;
    alca.addEventListener('pointerdown', (/** @type {PointerEvent} */ e) => {
      if (e.button) return;
      e.preventDefault();
      alca.focus({preventScroll: true});
      alca.setPointerCapture(e.pointerId);
      paraMao();
      puxando = q;
    });
    alca.addEventListener('pointermove', (/** @type {PointerEvent} */ e) => {
      if (puxando !== q) return;
      const r = svg.getBoundingClientRect();
      mao[q] = cabe([(((e.clientX - r.left) / r.width) * 476 - 60) / 34, (215 - ((e.clientY - r.top) / r.height) * 230) / 34]);
      move(q, mao[q].map(Math.round));
      desenha();
    });
    for (const fim of ['pointerup', 'pointercancel']) alca.addEventListener(fim, () => {
      if (puxando !== q) return;
      puxando = '';
      const de = mao[q], ate = inteiro[q];
      paraMao = anima(160, (k) => { mao[q] = de.map((c, i) => c + (ate[i] - c) * k); desenha(); });
    });
    alca.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => {
      const d = /** @type {Record<string, number[]>} */ ({ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1]})[e.key];
      if (!d) return;
      e.preventDefault();
      paraMao();
      move(q, cabe([inteiro[q][0] + d[0], inteiro[q][1] + d[1]]));
      mao[q] = [...inteiro[q]];
      desenha();
    });
  }
  for (const b of notas) {
    $('span', b).textContent = b.dataset.dias === '1' ? texto('tomorrow') : texto('inDays', {n: b.dataset.dias});
    b.addEventListener('click', () => daNota(b));
  }
  mostrar.addEventListener('click', (/** @type {Event} */ e) => { abre(true); levaFoco(e, notas[0]); });
  $('#refazer').addEventListener('click', (/** @type {Event} */ e) => { abre(false); levaFoco(e, mostrar); });
  questao();
  desenha();
}

/** Liga os exemplos de Recursos. */
export function ligaRecursos() {
  ligaTrechos();
  ligaLivro();
  ligaCaderno();
}
