// @ts-check
// A demonstração do topo: trocar de matéria, riscar a folha, conferir a conta e conversar.
import {$, $$, anima, calmo, levaFoco, numero, texto} from './dom.js';
import {ESTREITA, LARGA, curva, g, inclinacao, naTela} from './curva.js';
import {pinta} from './pinta.js';
import {visivel} from './estados.js';

/** @typedef {import('./curva.js').Materia} Materia */
/** @typedef {import('./estados.js').Momento} Momento */

const PENSA_MS = 850, LEITURA_MS = 650;

/** Liga a demonstração. */
export function ligaDemo() {
  const hero = $('#topo'), palco = $('#demo'), conversa = $('#conv'), livres = $('#livres');
  const papel = $('#papel'), folha = $('#ris'), campo = $('#pergunta'), confere = $('#conferir');
  const inicio = () => ({fase: 0, pensa: false, scan: false, leu: false, livres: 0});
  /** @type {Momento & {reta: boolean}} */
  let s = {mat: 'calc', aba: 'lista', reta: false, ...inicio()};
  /** @type {number[]} */
  let esperas = [];
  let paraCurva = () => {}, marca = '';

  const muda = (/** @type {Partial<typeof s>} */ novo) => {
    s = {...s, ...novo};
    const v = {...visivel(s), reta: s.reta};
    pinta(palco, v);
    papel.classList.toggle('ok', v.corr);
    confere.classList.toggle('on', s.fase === 1 && !s.pensa);
    for (const b of $$('.abas button', palco)) b.setAttribute('aria-pressed', String(b.dataset.vai === s.aba));
    acompanha();
  };
  // A conversa segue a última mensagem; sem isto, a resposta final ficava atrás da caixa de texto.
  const acompanha = () => {
    const agora = [s.mat, s.fase, s.pensa, s.leu, s.livres].join();
    if (agora === marca) return;
    const primeira = !marca;
    marca = agora;
    if (primeira) return;
    const topo = s.fase || s.livres || s.leu ? conversa.scrollHeight : 0;
    conversa.scrollTo({top: topo, behavior: calmo() ? 'auto' : 'smooth'});
  };
  const depois = (/** @type {number} */ ms, /** @type {() => void} */ f) => { esperas.push(window.setTimeout(f, ms)); };
  const recomeca = (/** @type {Partial<typeof s>} */ novo = {}) => {
    esperas.forEach(clearTimeout);
    esperas = [];
    riscos.forEach((r) => r.remove());
    riscos = [];
    livres.replaceChildren();
    campo.value = '';
    desfaz.disabled = true;
    muda({...inicio(), ...novo});
  };
  const vaiPara = (/** @type {number} */ fase) => { muda({fase, pensa: true}); depois(PENSA_MS, () => muda({pensa: false})); };

  // Matérias: a cor, a curva do topo e todo o conteúdo mudam juntos.
  const trocaMateria = (/** @type {Materia} */ mat) => {
    if (mat === s.mat) return;
    const de = s.mat;
    hero.dataset.mat = mat;
    for (const b of $$('.mt', palco)) b.setAttribute('aria-pressed', String(b.dataset.mt === mat));
    recomeca({mat, aba: 'lista'});
    paraCurva();
    paraCurva = anima(520, (k) => {
      for (const [sel, medidas] of /** @type {const} */ ([['.cur.g', LARGA], ['.cur.p', ESTREITA]])) {
        const {barras, linha} = curva(medidas, mat, de, k);
        $(`${sel} .bar`).setAttribute('d', barras);
        $(`${sel} .lin`).setAttribute('d', linha);
      }
    });
  };

  // Folha: a tinta da pessoa fica por cima da conta.
  /** @type {SVGPathElement[]} */
  let riscos = [];
  let cor = 0, riscando = false;
  const desfaz = $('#desfaz');
  const ponto = (/** @type {PointerEvent} */ e) => {
    const r = folha.getBoundingClientRect();
    return `${(((e.clientX - r.left) / r.width) * 322).toFixed(1)} ${(((e.clientY - r.top) / r.height) * 384).toFixed(1)}`;
  };
  folha.addEventListener('pointerdown', (/** @type {PointerEvent} */ e) => {
    if (e.pointerType === 'touch' || e.button) return; // o dedo rola a página
    e.preventDefault();
    folha.setPointerCapture(e.pointerId);
    const traco = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    traco.setAttribute('class', `c${cor}`);
    traco.setAttribute('d', `M${ponto(e)}l.1 0`);
    folha.append(traco);
    riscos.push(traco);
    riscando = true;
    desfaz.disabled = false;
  });
  folha.addEventListener('pointermove', (/** @type {PointerEvent} */ e) => {
    const traco = riscos.at(-1);
    if (riscando && traco) traco.setAttribute('d', `${traco.getAttribute('d')}L${ponto(e)}`);
  });
  for (const fim of ['pointerup', 'pointercancel']) folha.addEventListener(fim, () => { riscando = false; });
  desfaz.addEventListener('click', () => { riscos.pop()?.remove(); desfaz.disabled = !riscos.length; });
  for (const b of $$('[data-cor]', palco)) b.addEventListener('click', () => {
    cor = Number(b.dataset.cor);
    for (const x of $$('[data-cor]', palco)) x.setAttribute('aria-pressed', String(x === b));
  });

  // Conversa.
  const FAZ = /** @type {Record<string, () => void>} */ ({responde: () => vaiPara(1), pede: () => vaiPara(3), recomeca: () => recomeca()});
  palco.addEventListener('click', (/** @type {MouseEvent} */ e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest('button');
    if (!b) return;
    if (b.dataset.mt) trocaMateria(/** @type {Materia} */ (b.dataset.mt));
    if (b.dataset.vai) muda({aba: b.dataset.vai});
    if (b.dataset.faz) { FAZ[b.dataset.faz](); levaFoco(e, confere); }
  });
  confere.addEventListener('click', () => {
    if (s.scan || s.pensa) return;
    muda({scan: true});
    depois(LEITURA_MS, () => { muda({scan: false, leu: riscos.length > 0}); vaiPara(s.fase === 1 || s.fase === 2 ? 2 : 0); });
  });
  const manda = () => {
    const t = campo.value.trim();
    if (!t || s.pensa) return;
    const bolha = document.createElement('span'), resposta = document.createElement('p');
    bolha.className = 'bolha';
    bolha.textContent = t;
    resposta.textContent = texto('free');
    livres.append(bolha, resposta);
    campo.value = '';
    muda({livres: s.livres + 1});
  };
  campo.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); manda(); } });
  $('#enviar').addEventListener('click', manda);

  // Os três gráficos que se mexe.
  const poe = (/** @type {string} */ chave, /** @type {string} */ valor) => { for (const el of $$(`[data-t="${chave}"]`, palco)) el.textContent = valor; };
  const tangente = () => {
    const x = Number($('#gx').value), m = inclinacao(x), meia = 1.1 / Math.hypot(1, m * 0.69);
    const [px, py] = naTela(x, g(x));
    const [a, b] = [-meia, meia].map((d) => naTela(x + d, g(x) + d * m).map((v) => v.toFixed(1)).join(' '));
    $('#tan').setAttribute('d', `M${a}L${b}`);
    $('#tan-p').setAttribute('cx', String(px));
    $('#tan-p').setAttribute('cy', String(py));
    poe('gx', numero(x));
    poe('gi', numero(m));
  };
  const pendulo = () => {
    const L = Number($('#gl').value), T = 2 * Math.PI * Math.sqrt(L / 9.8), y = 60 + 45 * L;
    $('#pend').style.animationDuration = `${T.toFixed(2)}s`;
    $('#pend .tr').setAttribute('d', `M210 16V${y}`);
    $('#pend .bola').setAttribute('cy', String(y));
    poe('gl', numero(L));
    poe('gT', numero(T));
  };
  const vetores = () => {
    const k = Number($('#gk').value), em = (/** @type {number} */ x, /** @type {number} */ y) => `${70 + 58 * x} ${262 - 27 * y}`;
    $('#g-area').setAttribute('d', `M${em(0, 0)}L${em(1, 2)}L${em(4, 2 + k)}L${em(3, k)}Z`);
    $('#g-v').setAttribute('d', `M${em(0, 0)}L${em(3, k)}`);
    poe('gk', numero(k, 0));
    poe('gdet', numero(k - 6, 0));
    muda({reta: k === 6});
  };
  for (const [sel, f] of /** @type {const} */ ([['#gx', tangente], ['#gl', pendulo], ['#gk', vetores]])) { $(sel).addEventListener('input', f); f(); }
}
