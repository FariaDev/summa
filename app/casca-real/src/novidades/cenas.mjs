// @ts-check
/* As cenas da experiência: um palco com o app desenhado em miniatura e o gesto
   que ele faz. `html()` já é o quadro final; `vai()` conta como se chega nele. */
import {icon} from '../../icons.mjs';
import {t, currentLanguage, formatNumber} from '../ui-text.mjs';
import {reducedMotion} from '../settings/accessibility-preferences.mjs';
import {subjectFigure} from '../subject.mjs';
import {MODOS} from '../livros/cheia.mjs';
import {exemplos} from './exemplos.mjs';
import {tracos} from './mao.mjs';
import {anima, caixaEm, endireita, risca, surge} from './movimento.mjs';
import {recorteEmBarras} from './roteiro.mjs';

/** @typedef {(ms: number) => Promise<void>} Espera rejeita quando a cena sai da tela */
/** @typedef {{materia: string, classe?: string, html: () => string, pronta?: (cena: HTMLElement) => void, vai: (cena: HTMLElement, espera: Espera) => Promise<unknown>}} Cena */

const FOTOS = {
  'pt-BR': {foto: new URL('./foto-pt.jpg', import.meta.url).href, clara: new URL('./clara-pt.jpg', import.meta.url).href},
  en: {foto: new URL('./foto-en.jpg', import.meta.url).href, clara: new URL('./clara-en.jpg', import.meta.url).href},
};
const fotos = () => FOTOS[currentLanguage() === 'en' ? 'en' : 'pt-BR'];
const ex = () => exemplos(currentLanguage());

const um = (/** @type {string} */ seletor, /** @type {Element} */ em) => /** @type {HTMLElement} */ (em.querySelector(seletor));
const todos = (/** @type {string} */ seletor, /** @type {Element} */ em) => /** @type {HTMLElement[]} */ ([...em.querySelectorAll(seletor)]);
const mostra = (/** @type {HTMLElement[]} */ els, /** @type {boolean} */ sim) => { for (const el of els) el.style.visibility = sim ? '' : 'hidden'; };
const figura = (/** @type {string} */ id) => subjectFigure({figure: id})?.outerHTML ?? '';
const aperta = async (/** @type {HTMLElement} */ botao, /** @type {Espera} */ espera, ms = 130) => {
  botao.classList.add('n-aperta');
  await espera(ms);
  botao.classList.remove('n-aperta');
};

/* ---------- peças do app ---------- */

const caixa = (faixa = '', ligado = false) => `<div class="n-caixa"><div class="n-faixa">${faixa}</div><span>${t('composer.hint.online')}</span>`
  + `<div class="n-acoes"><span class="n-clipe${ligado ? ' n-ligado' : ''}">${icon('plus')}</span><span class="n-conferir">${icon('scan')}${t('check.short')}</span><span class="n-enviar">${icon('arrowUp')}</span></div></div>`;
const conversa = () => `<div class="n-conversa"><p class="n-eu">${ex().pergunta}</p><p>${ex().resposta}</p></div>`;
const abas = (/** @type {string} */ atual) => `<div class="n-abas">${['review', 'all', 'errors', 'notes'].map((id) => (id === atual ? `<b>${t(`notebook.${id}`)}</b>` : `<span>${t(`notebook.${id}`)}</span>`)).join('')}</div>`;
const SECANTE = '<p class="n-eq"><i>m</i> = [ <i>f</i>(<i>a</i> + <i>h</i>) − <i>f</i>(<i>a</i>) ] ÷ <i>h</i></p>';
const PRODUTO = '<p class="n-eq">(<i>fg</i>)′ = <i>f</i> ′<i>g</i> + <i>fg</i>′</p>';
const GRAFICO = '<svg viewBox="0 0 240 118" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M18 104H226M26 112V10" opacity=".6"/><path d="M26 98C90 96 140 74 196 12" stroke-width="2"/><path d="M70 106L206 18"/><path d="M62 104L214 38" stroke-dasharray="4 4"/><g fill="currentColor" stroke="none"><circle cx="108" cy="82" r="3.4"/><circle cx="169" cy="42" r="3.4"/></g></svg>';

/* ---------- refeita por dentro ---------- */

const folhaDaAula = () => `<h3>${ex().doc.titulo}</h3><p>${ex().doc.texto}</p>${PRODUTO}`;
const listaDaAula = () => `<h3>${ex().doc.lista}</h3><p>1. <i>f</i>(<i>x</i>) = 3<i>x</i><sup>4</sup> − 2<i>x</i></p><p>2. <i>g</i>(<i>x</i>) = <i>e</i><sup><i>x</i></sup> cos <i>x</i></p><p>3. <i>h</i>(<i>x</i>) = ln(<i>x</i><sup>2</sup> + 1)</p>`;
/* A janela da 1.5.3: abas no alto, dois PDFs de borda a borda e o tutor em caixas. */
const antiga = () => `<div class="n-antiga"><div class="n-antiga-abas"><b>${ex().materias[0]}</b><span>${icon('book')}${t('tabs.review')}</span><span>${icon('graph')}GeoGebra</span><span>${icon('bookshelf')}${t('tabs.livros')}</span></div>`
  + `<div class="n-antiga-pdf"><small>${t('tabs.panel.statement')}</small><div class="n-pagina">${folhaDaAula()}</div></div>`
  + `<div class="n-antiga-pdf"><small>${t('tabs.panel.formula')}</small><div class="n-pagina">${listaDaAula()}</div></div>`
  + `<div class="n-antiga-tutor">${conversa()}<div class="n-antiga-caixa"><span>${t('composer.hint.online')}</span><i>${icon('paperclip')}${icon('arrowUp')}</i></div></div></div>`;
const nova = () => `<div class="n-nova"><div class="n-lateral">${[['search', 'nav.search'], ['book', 'tabs.review'], ['bookshelf', 'tabs.livros']].map(([desenho, chave]) => `<span>${icon(desenho)}${t(chave)}</span>`).join('')}`
  + `<small>${t('chrome.courses')}</small>${['calc', 'fis', 'alg'].map((id, i) => `<span class="${i ? '' : 'n-atual'}">${figura(id)}${ex().materias[i]}</span>`).join('')}</div>`
  + `<div class="n-nova-folha n-pagina">${folhaDaAula()}</div><div class="n-nova-tutor">${conversa()}${caixa()}</div></div>`;
const QUADROS = Array.from({length: 25}, (_, i) => i / 24);

/* ---------- livro ---------- */

const leitor = () => {
  const l = ex().livro;
  return `<div class="n-leitor"><div class="n-leitor-barra">${icon('close')}<b>${l.titulo}</b><span class="n-trilha">${'<u class="n-lido"></u>'.repeat(5)}<u></u><u></u></span>`
    + `<span class="n-leitor-fim">${icon('chevronLeft')}<span class="n-numero"></span>${icon('chevronRight')}<span class="n-modo"></span>${icon('chevronDown')}</span></div><div class="n-modos">`
    + `<div class="n-margem"><div class="n-pagina"><h3>4 ${l.titulo}</h3><p>${l.abre}</p><p>${l.define}</p><div class="n-fio">${SECANTE}</div><div class="n-borrado" data-revelar="${t('livros.revelar')}"><p>${l.encolhe}</p></div></div><div class="n-ao-lado">${conversa()}</div></div>`
    + `<div class="n-aberto"><div class="n-pagina">${GRAFICO}<p>${l.figura}</p><h4>4.1 ${l.secante}</h4><p>${l.define}</p>${SECANTE}</div><div class="n-pagina"><p>${l.encolhe}</p><h4>4.2 ${l.instante}</h4><p class="n-fio">${l.derivada}</p><p class="n-eq"><i>f</i> ′(<i>a</i>) = lim <i>m</i>${l.com}<i>h</i> → 0</p></div></div>`
    + `<div class="n-trecho"><div class="n-pagina"><p class="n-ja">${l.define}</p><div class="n-ja">${SECANTE}</div><p class="n-fio">${l.encolhe}</p></div></div></div></div>`;
};

/**
 * Troca o modo de leitura no palco e no seletor ao lado.
 * @param {HTMLElement} cena @param {number} qual a posição em `MODOS` @param {number} [ms]
 */
export function mostrarModo(cena, qual, ms = 0) {
  const vistas = todos('.n-modos>div', cena);
  vistas.forEach((vista, i) => { vista.style.visibility = i === qual ? 'visible' : 'hidden'; });
  um('.n-modo', cena).textContent = t(`livros.cheia.${MODOS[qual]}`);
  um('.n-numero', cena).textContent = qual === 1 ? '2, 3 / 5' : '1 / 5';
  if (ms) surge(vistas[qual], ms);
  for (const botao of document.querySelectorAll('#news [data-modo]')) botao.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (botao).dataset.modo === String(qual)));
}
/** A escolha à mão para a demonstração. @param {HTMLElement} cena @param {number} qual */
export function escolherModo(cena, qual) {
  um('.n-leitor', cena).style.clipPath = '';
  um('.n-tecla', cena).hidden = true;
  mostrarModo(cena, qual, 200);
}

/* ---------- foto ---------- */

/** Os cantos da folha na foto torta e onde eles caem na folha reta. @type {import('./movimento.mjs').Canto[]} */
const CANTOS = [[60, 42.7], [197.3, 61.3], [210.7, 280], [33.3, 266.7]];
/** @type {import('./movimento.mjs').Canto[]} */
const RETOS = [[0, 7], [240, 7], [240, 312], [0, 312]];

/* ---------- caderno ---------- */

const listaDeErros = () => {
  const {erros} = ex();
  return `${abas('errors')}<div class="n-cabeca"><h3>${t('review.errors.count', {count: erros.length})}</h3><span class="n-pilula">${t('review.errors.train')}</span></div>`
    + `<div class="n-erros">${['concept', 'method', 'execution'].map((tipo) => {
      const deste = erros.filter((erro) => erro[0] === tipo);
      return `<h4>${t(`review.kind.${tipo}`)}<span>${deste.length}</span></h4>${deste.map(([, questao, fonte]) => `<div class="n-item"><span>${questao}</span><em>${fonte}</em></div>`).join('')}`;
    }).join('')}</div>`;
};
const pilha = (/** @type {string} */ nome, /** @type {number} */ qual) => {
  const deste = ex().cartoes.filter((cartao) => cartao[0] === qual);
  return `<div class="n-pilha">${deste.map(([, questao], i) => `<div class="n-cartao" style="transform:translate(${i * 3 - 4}px,${4 - i * 3}px)">${questao}</div>`).join('')}<p><b>${nome}</b><br>${t('news.cards', {count: deste.length})}</p></div>`;
};

/* ---------- conferir ---------- */

const mao = (/** @type {string} */ texto, /** @type {number} */ x, /** @type {number} */ y) => `<g class="n-mao">${tracos(texto.replace('sen', ex().confere.sen), x, y, 33)}</g>`;

/** @type {Record<string, Cena>} */
export const CENAS = {
  refeita: {
    materia: 'calc',
    html: () => `${antiga()}<div class="n-frente"></div>${nova()}`,
    /* Sem movimento, fica o visual novo inteiro. */
    pronta(cena) { um('.n-frente', cena).hidden = true; },
    async vai(cena, espera) {
      const parte = um('.n-nova', cena), frente = um('.n-frente', cena);
      frente.hidden = false;
      parte.style.clipPath = frente.style.clipPath = recorteEmBarras(0);
      await espera(1500);
      parte.style.clipPath = frente.style.clipPath = '';
      const quadros = QUADROS.map((quanto) => ({clipPath: recorteEmBarras(quanto)}));
      anima(frente, quadros, 1500, {easing: 'linear'});
      await anima(parte, quadros, 1500, {easing: 'linear', delay: 260});
    },
  },
  cheia: {
    materia: 'calc',
    html: () => `<div class="n-atras"><div class="n-atras-lado">${icon('search')}${icon('book')}${icon('bookshelf')}${figura('calc')}</div><div class="n-atras-tutor"></div></div>${leitor()}<div class="n-tecla" hidden>F</div>`,
    pronta(cena) { mostrarModo(cena, 0); },
    async vai(cena, espera) {
      const pagina = um('.n-leitor', cena), tecla = um('.n-tecla', cena);
      const menor = cena.offsetWidth < 500 ? 'inset(16px 12px 16px 56px round 12px)' : 'inset(16px 186px 16px 64px round 12px)';
      mostrarModo(cena, 0);
      pagina.style.clipPath = menor;
      tecla.hidden = false;
      surge(tecla);
      await espera(800);
      await anima(tecla, [{transform: 'none'}, {transform: 'scale(.88)'}, {transform: 'none'}], 220);
      pagina.style.clipPath = '';
      anima(tecla, [{opacity: 1}, {opacity: 0}], 200).then(() => { tecla.hidden = true; });
      await anima(pagina, [{clipPath: menor}, {clipPath: 'inset(0px 0px 0px 0px round 0px)'}], 480);
      for (const modo of [1, 2, 0]) { await espera(2300); mostrarModo(cena, modo, 200); }
    },
  },
  foto: {
    materia: 'calc', classe: 'n-foto',
    html: () => `<div class="n-fone"><b>${t('phone.page.review.corners')}</b><div class="n-mesa"><img class="n-torta" src="${fotos().foto}" alt=""><div class="n-corte"><img src="${fotos().foto}" alt=""></div><img class="n-limpa" src="${fotos().clara}" alt="">`
      + `<svg class="n-quadro" viewBox="0 0 240 320"><path d="M0 0H240V320H0ZM${CANTOS.map((canto) => canto.join(' ')).join('L')}Z"/>${CANTOS.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9"/>`).join('')}</svg></div>`
      + `<small>${t('phone.page.review.cornersFound')}</small><span class="n-fone-botao">${t('phone.page.review.done')}</span></div>`
      + `<div class="n-tutor"><p class="n-eu">${ex().folha}</p><p>${ex().mande}</p>${caixa(`<img src="${fotos().clara}" alt="">`, true)}</div>`,
    pronta(cena) {
      um('.n-quadro', cena).style.display = um('.n-torta', cena).style.display = 'none';
      mostra([um('.n-limpa', cena)], true);
      um('.n-limpa', cena).style.visibility = 'visible';
      um('.n-fone>b', cena).textContent = t('phone.page.title');
      um('small', cena).textContent = t('phone.page.sent', {n: 1, total: 1});
      um('.n-fone-botao', cena).textContent = t('phone.page.more');
      um('.n-faixa', cena).classList.add('n-cheia');
    },
    async vai(cena, espera) {
      const botao = um('.n-fone-botao', cena), corte = um('.n-corte', cena), torta = um('.n-torta', cena), limpa = um('.n-limpa', cena);
      const legenda = um('small', cena), titulo = um('.n-fone>b', cena), faixa = um('.n-faixa', cena);
      await espera(1300);
      await aperta(botao, espera);
      um('.n-quadro', cena).style.display = 'none';
      corte.style.visibility = 'visible';
      torta.style.opacity = '0';
      anima(torta, [{opacity: 1}, {opacity: 0}], 250);
      titulo.textContent = t('phone.page.review.title');
      legenda.textContent = '';
      await endireita(corte, CANTOS, RETOS, 520);
      limpa.style.visibility = 'visible';
      await surge(limpa, 350);
      corte.style.visibility = 'hidden';
      legenda.textContent = t('phone.page.review.clean');
      botao.textContent = t('phone.page.review.send');
      await espera(1100);
      await aperta(botao, espera);
      /* Como no app: a foto só aparece na caixa de mensagem. */
      faixa.classList.add('n-cheia');
      surge(um('img', faixa));
      titulo.textContent = t('phone.page.title');
      legenda.textContent = t('phone.page.sent', {n: 1, total: 1});
      botao.textContent = t('phone.page.more');
    },
  },
  erros: {
    materia: 'fis',
    html: () => `<div class="n-caderno">${listaDeErros()}</div>`,
    async vai(cena, espera) {
      /* Primeiro na ordem em que foram errados, com o "Errei"; depois cada um vai para o seu tipo. */
      const lista = um('.n-erros', cena), itens = todos('.n-item', lista), titulos = todos('h4', lista), treinar = um('.n-pilula', cena);
      const fontes = itens.map((item) => um('em', item)), nomes = fontes.map((fonte) => fonte.textContent), topo = caixaEm(lista, cena).y;
      const {erros} = ex(), ordem = ['concept', 'method', 'execution'].flatMap((tipo) => erros.flatMap((erro, i) => (erro[0] === tipo ? [i] : [])));
      const desvios = itens.map((item, i) => topo + 10 + ordem[i] * 44 - caixaEm(item, cena).y);
      for (const el of [...titulos, treinar]) el.style.opacity = '0';
      itens.forEach((item, i) => {
        item.style.transform = `translateY(${desvios[i]}px)`;
        fontes[i].textContent = t('review.result.missed');
        fontes[i].className = 'n-errei';
        surge(item.firstElementChild, 220, 0, ordem[i] * 110);
        surge(fontes[i], 220, 0, ordem[i] * 110 + 90);
      });
      await espera(1900);
      await Promise.all(itens.map((item, i) => {
        item.style.transform = '';
        return anima(item, [{transform: `translateY(${desvios[i]}px)`}, {transform: 'none'}], 520, {delay: i * 35});
      }));
      titulos.forEach((titulo, i) => { titulo.style.opacity = ''; surge(titulo, 220, 0, i * 70); });
      fontes.forEach((fonte, i) => { fonte.textContent = nomes[i]; fonte.className = ''; surge(fonte, 220); });
      await espera(450);
      treinar.style.opacity = '';
      surge(treinar, 220);
    },
  },
  anki: {
    materia: 'alg',
    html: () => `<div class="n-caderno">${abas('all')}<div class="n-anki"><div>${ex().cartoes.map(([, questao]) => `<div class="n-item"><span>${questao}</span></div>`).join('')}<span class="n-exportar">${t('review.anki.export')}</span></div>`
      + `<div class="n-pilhas">${ex().baralhos.map(pilha).join('')}</div></div></div><div class="n-aviso">${t('review.anki.saved', {count: ex().cartoes.length})}</div>`,
    async vai(cena, espera) {
      const aviso = um('.n-aviso', cena), pilhas = todos('.n-pilha', cena), exportar = um('.n-exportar', cena);
      aviso.style.opacity = '0';
      mostra(pilhas, false);
      await espera(1100);
      await aperta(exportar, espera, 180);
      mostra(pilhas, true);
      for (const cada of pilhas) surge(cada);
      await espera(250);
      aviso.style.opacity = '';
      anima(aviso, [{opacity: 0, transform: 'translate(-50%,8px)'}, {opacity: 1, transform: 'translate(-50%,0)'}], 200);
    },
  },
  conferir: {
    materia: 'calc', classe: 'n-conta',
    html: () => `<div class="n-xournal"><div class="n-xournal-barra">${ex().confere.arquivo}</div><svg class="n-papel" viewBox="0 0 322 372">${Array.from({length: 8}, (_, i) => `<path class="n-pauta" d="M0 ${52 + 42 * i}H322"/>`).join('')}`
      + `${mao('2)  g(x) = e^x cos x', 14, 47)}${mao('u = e^x', 52, 131)}${mao("u' = e^x", 190, 131)}${mao('v = cos x', 52, 173)}<g data-vez="a">${mao("v' = sen x", 190, 173)}</g>`
      + `<g data-vez="b"><path class="n-risco" pathLength="1" d="M186 165C216 162 276 163 306 161"/></g><g data-vez="c">${mao("v' = − sen x", 172, 215)}</g><g data-vez="d">${mao("g'(x) = e^x (cos x", 52, 299)}${mao('− sen x)', 164, 341)}</g></svg></div>`
      + `<div class="n-tutor"><p class="n-eu">${ex().confere.pede}</p><p class="n-resposta">${ex().confere.olha}</p>${caixa()}</div>`,
    async vai(cena, espera) {
      const da = (/** @type {string} */ vez) => /** @type {SVGPathElement[]} */ ([...cena.querySelectorAll(`[data-vez=${vez}] path`)]);
      const pede = um('.n-eu', cena), resposta = um('.n-resposta', cena), conferir = um('.n-conferir', cena);
      const escreve = async (/** @type {string} */ vez, /** @type {number} */ ms) => { for (const traco of da(vez)) traco.style.visibility = ''; await risca(da(vez), ms); };
      for (const vez of 'abcd') for (const traco of da(vez)) traco.style.visibility = 'hidden';
      mostra([pede, resposta], false);
      await espera(500);
      await escreve('a', 1000);
      await espera(450);
      await aperta(conferir, espera, 260);
      mostra([pede], true);
      surge(pede);
      await espera(900);
      mostra([resposta], true);
      await surge(resposta, 200, 4);
      await espera(1300);
      await escreve('b', 220);
      await escreve('c', 850);
      await espera(200);
      await escreve('d', 1700);
    },
  },
};

const PAROU = Symbol('parou');
/** @type {{parou: boolean}|null} */
let vez = null;

/** Para a cena que estiver correndo. */
export function pararCena() {
  if (vez) vez.parou = true;
  vez = null;
}

/** Monta a cena no palco e a conta do começo. @param {HTMLElement} palco @param {string} id */
export function montarCena(palco, id) {
  pararCena();
  const {html, pronta, vai, classe = ''} = CENAS[id], cena = um('.n-cena', palco);
  cena.className = `n-cena ${classe}`;
  cena.innerHTML = html();
  ajustarCena(palco);
  if (reducedMotion()) { pronta?.(cena); return; }
  const minha = vez = {parou: false};
  /** @type {Espera} */
  const espera = (ms) => new Promise((segue, para) => { setTimeout(() => (minha.parou || !cena.isConnected ? para(PAROU) : segue()), ms); });
  vai(cena, espera).catch((motivo) => { if (motivo !== PAROU) throw motivo; });
}

const ESTREITA = 820;
/** A cena tem tamanho próprio e é escalada até caber; as que são uma janela enchem o palco.
 * @param {HTMLElement} palco */
export function ajustarCena(palco) {
  const cena = um('.n-cena', palco), estreita = (/** @type {HTMLElement} */ (palco.closest('#news'))).clientWidth <= ESTREITA;
  if (!palco.clientWidth || !palco.clientHeight) return;
  if (cena.classList.contains('n-foto') || cena.classList.contains('n-conta')) {
    cena.style.width = cena.style.height = '';
    cena.style.setProperty('--escala', String(Math.min(palco.clientWidth / cena.offsetWidth, palco.clientHeight / cena.offsetHeight, 1.45) * 0.96));
    return;
  }
  const escala = Math.min(palco.clientWidth / (estreita ? 460 : 640), 1.6);
  cena.style.width = `${palco.clientWidth / escala}px`;
  cena.style.height = `${palco.clientHeight / escala}px`;
  cena.style.setProperty('--escala', String(escala));
}

/** As medidas que melhoraram: a comparação em destaque, os valores embaixo, com a barra antiga e a nova no mesmo eixo.
 * @param {ReturnType<typeof import('./roteiro.mjs').ganhos>} lista @returns {string} */
export function medidasHtml(lista) {
  const valor = (/** @type {number} */ n, /** @type {string} */ unidade) => `${formatNumber(n, {maximumFractionDigits: n < 100 ? 1 : 0})} ${unidade}`;
  return lista.length ? `<dl class="n-medidas">${lista.map(({id, antes, agora, unidade, parte, forma, quanto}) => `<div><dt>${t(`news.gain.${id}.${forma}`, {n: formatNumber(quanto)})}</dt>`
    + `<dd><i aria-hidden="true"><u style="width:${(parte * 100).toFixed(1)}%"></u></i>${t(`news.gain.${id}.before`, {now: valor(agora, unidade), before: valor(antes, unidade)})}</dd></div>`).join('')}</dl>` : '';
}
