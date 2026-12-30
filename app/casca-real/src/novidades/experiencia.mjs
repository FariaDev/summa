// @ts-check
/* A experiência de Novidades das versões grandes; as pequenas seguem com a
   janela do `release-notes-ui.mjs`. Ocupa a janela toda e a Mesa fica `inert`
   atrás. É um <dialog> sem `showModal`: os atalhos do app já param com
   `dialog[open]`, e os botões da janela no Windows e no Linux seguem por cima.

   O símbolo se desenha na abertura e volta no fim; nas cenas, quem diz quanto
   falta é a conta em cima do título. */
import {icon} from '../../icons.mjs';
import {S, toast} from '../state.mjs';
import {t, currentLanguage, setUiLanguage, LANGUAGE_EVENT} from '../ui-text.mjs';
import {initChoiceStrip, paintChoiceStrip} from '../settings/choice-strip.mjs';
import {reducedMotion} from '../settings/accessibility-preferences.mjs';
import {svg} from '../setup/setup-art.mjs';
import {buildScene, paintScene} from '../setup/setup-scene.mjs';
import {MODOS} from '../livros/cheia.mjs';
import {livroAtual} from '../livros/atual.mjs';
import {CENAS, ajustarCena, escolherModo, medidasHtml, montarCena, pararCena} from './cenas.mjs';
import {anima, surge} from './movimento.mjs';
import {CONFERIR, TAMBEM, TELAS, TEXTOS, VIDEO, contagem, ganhos, numeros, podeExperimentar, temCena, temVideo} from './roteiro.mjs';

/** @typedef {import('./roteiro.mjs').Caminho} Caminho */
/** @typedef {import('./roteiro.mjs').Fatos} Fatos */

/** @type {{caminho: Caminho, aqui: number, fatos: Fatos, livro: string, antes: string, aoFechar: () => void}} */
let estado = {caminho: 'novidades', aqui: 0, fatos: {materias: 0, conversas: 0, livros: 0, erros: false, cartoes: false}, livro: '', antes: '', aoFechar: () => {}};
/** @type {HTMLDialogElement|null} */
let janela = null;
/** @type {HTMLElement[]} */
let parados = [];
/** @type {ResizeObserver|null} */
let olho = null;

const um = (/** @type {string} */ seletor) => /** @type {HTMLElement} */ (/** @type {HTMLElement} */ (janela).querySelector(seletor));
const telas = () => TELAS[estado.caminho];
const tela = () => telas()[estado.aqui];
/** O foco posto pela tela não desenha o anel; o do teclado, sim. @param {HTMLElement|null} el @param {boolean} [anel] */
const focar = (el, anel = false) => el?.focus(/** @type {FocusOptions} */ ({preventScroll: true, focusVisible: anel}));

/* ---------- os números de quem abre ---------- */

/** Uma leitura que demora ou falha não segura a abertura. @template T @param {() => Promise<T>|undefined} ler @returns {Promise<T|null>} */
function comPrazo(ler) {
  return Promise.race([
    Promise.resolve().then(ler).then((valor) => valor ?? null).catch(() => null),
    new Promise((pronto) => { setTimeout(() => pronto(null), 1200); }),
  ]);
}

/** @returns {Promise<{fatos: Fatos, livro: string}>} */
async function lerFatos() {
  const [conversas, estante, caderno] = await Promise.all([
    comPrazo(() => window.desk.libraryChats?.()), comPrazo(() => window.desk.livrosListar?.()), comPrazo(() => window.desk.studyReviewToday?.()),
  ]);
  const itens = Array.isArray(caderno?.all) ? caderno.all : [], livros = Array.isArray(estante?.livros) ? estante.livros : [];
  const {errosPorTipo} = await import('../erros-resumo.mjs');
  const {getTabsCourses} = await import('../header-tabs.mjs');
  return {
    livro: String(livroAtual(livros)?.id || ''),
    fatos: {
      materias: getTabsCourses().filter((/** @type {{kind?: string}} */ materia) => materia?.kind === 'course').length,
      conversas: Array.isArray(conversas) ? conversas.length : 0, livros: livros.length,
      erros: errosPorTipo(itens).length > 0, cartoes: itens.length > 0 && S.workspace?.kind === 'course',
    },
  };
}

/* ---------- a tela ---------- */

/** @param {string} acao @param {string} rotulo @param {string} [classe] */
const botao = (acao, rotulo, classe = '') => `<button type="button" class="n-botao ${classe}" data-acao="${acao}">${rotulo}</button>`;
const botaoVideo = () => (temVideo() ? botao('video', t('news.video')) : '');
const lista = (/** @type {string[]} */ chaves) => `<ul class="n-lista">${chaves.map((chave) => `<li><b>${t(chave)}</b><p>${t(`${chave}Body`)}</p></li>`).join('')}</ul>`;
const titulo = (/** @type {string} */ texto) => `<h1 id="news-title" tabindex="-1">${texto}</h1>`;

function linhaDosNumeros() {
  const partes = numeros(estado.fatos).map(({chave, count}) => t(chave, {count}));
  return partes.length ? `<p class="n-numeros">${new Intl.ListFormat(currentLanguage(), {type: 'conjunction'}).format(partes)}</p>` : '';
}

function miolo() {
  const id = tela();
  if (id === 'abre') return `<div class="n-texto">${titulo(t('releaseNotes.summa2.title'))}<p class="n-corpo-texto">${t('releaseNotes.summa2.lead')}</p>${linhaDosNumeros()}<div class="n-botoes">${botao('avancar', t('news.see'), 'n-principal')}${botaoVideo()}</div></div>`;
  if (id === 'vale') return `<div class="n-largo">${titulo(t('releaseNotes.summa2.check'))}${lista(CONFERIR)}</div>`;
  if (id === 'fim') return `<div class="n-texto">${titulo(t('news.done').replace(/(?<=\. .*) /g, '\u00a0'))}<h2>${t('news.also')}</h2>${lista(TAMBEM)}<div class="n-botoes">${botao('fechar', t('news.goOn'), 'n-principal')}${botaoVideo()}${botao('voltar', t('news.previous'))}</div><p class="n-rever">${t('news.again')}</p></div>`;
  const [nome, texto] = TEXTOS[id];
  const modos = id === 'cheia' ? `<div class="n-escolha" role="group" aria-label="${t('livros.cheia.modo')}">${MODOS.map((modo, i) => `<button type="button" data-modo="${i}" aria-pressed="${!i}">${t(`livros.cheia.${modo}`)}</button>`).join('')}</div>` : '';
  const experimentar = estado.caminho === 'novidades' && podeExperimentar(id, estado.fatos) ? `<div class="n-botoes">${botao('experimentar', t('news.try'))}</div>` : '';
  return `<div class="n-texto">${titulo(t(nome))}<p class="n-corpo-texto">${t(texto)}</p>${modos}${id === 'refeita' ? medidasHtml(ganhos()) : ''}${experimentar}</div>`
    + `<div class="n-palco"><div class="n-cena" aria-hidden="true"></div><button type="button" class="n-repetir" data-acao="repetir" aria-label="${t('news.replay')}" title="${t('news.replay')}">${icon('rotateCcw')}</button></div>`;
}

/** Pinta a tela de agora. @param {number} [sentido] 1 avança, -1 volta, 0 sem entrada */
function pintar(sentido = 0) {
  if (!janela) return;
  pararCena();
  const id = tela(), cena = temCena(id), conta = contagem(estado.caminho, id), solta = id === 'abre' || id === 'fim';
  janela.dataset.tela = id;
  janela.dataset.subject = cena ? CENAS[id].materia : 'calc';
  um('.n-corpo').innerHTML = miolo();
  if (conta) um('.n-texto,.n-largo').insertAdjacentHTML('afterbegin', `<p class="n-conta">${t('news.count', conta)}</p>`);
  /** @type {ChildNode} */ (um('.n-pular').firstChild).textContent = t('news.skip');
  um('.n-pe [data-acao=voltar]').textContent = t('news.previous');
  um('.n-pular').hidden = id === 'fim';
  um('.n-pe').hidden = solta;
  um('.n-pe [data-acao=voltar]').hidden = !estado.aqui;
  um('.n-pe [data-acao=avancar]').textContent = estado.aqui === telas().length - 1 ? t('setup.start.go') : t('news.next');
  desenhar();
  if (cena) montarCena(um('.n-palco'), id);
  if (!sentido) return;
  [...um('.n-texto,.n-largo').children].forEach((el, i) => {
    anima(el, [{opacity: 0, transform: `translateX(${sentido * 14}px)`}, {opacity: 1, transform: 'none'}], 200, {delay: Math.min(i, 3) * 30});
  });
  if (cena) surge(um('.n-palco'));
  um('.n-dito').textContent = um('h1').textContent;
  focar(um(solta ? '.n-corpo .n-principal' : '.n-pe .n-principal'), sentido === 1 && teclado);
}

/** O desenho da primeira abertura, na medida desta tela; as cenas o escondem. */
function desenhar() {
  if (!janela) return;
  const texto = um('.n-texto,.n-largo'), beira = janela.getBoundingClientRect().left;
  paintScene(um('.n-arte'), {width: janela.clientWidth, height: janela.clientHeight, text: texto.getBoundingClientRect().right - beira + 24, step: estado.caminho === 'boasVindas' ? estado.aqui + 1 : Math.min(5, estado.aqui)});
}

/* A abertura: a caneta desenha a integral e as barras sobem embaixo dela. */
async function desenharArte() {
  if (reducedMotion() || !janela) return;
  const arte = um('.n-arte'), integral = /** @type {SVGPathElement} */ (arte.querySelector('.setup-integral')), barras = /** @type {SVGRectElement[]} */ ([...arte.querySelectorAll('.setup-scene-bar')]);
  /* O contorno é simétrico pelo centro: a média dos dois lados é o caminho da caneta. */
  const pontos = (integral.getAttribute('d') || '').split('Z')[0].match(/-?\d+\.\d+/g)?.map(Number) || [];
  const lado = Array.from({length: Math.floor(pontos.length / 6)}, (_, i) => [pontos[i * 6], pontos[i * 6 + 1]]);
  const meia = lado.slice(0, Math.floor(lado.length / 2));
  const meio = meia.map(([x, y], i) => { const [u, v] = meia[meia.length - 1 - i]; return `${((x - u) / 2).toFixed(1)} ${((y - v) / 2).toFixed(1)}`; }).filter((_, i) => i % 6 === 0);
  const mascara = svg('mask', {id: 'news-pena', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: janela.clientWidth, height: janela.clientHeight});
  const caneta = svg('path', {d: `M-41 34L${meio.join('L')}L41 -34`, pathLength: 1, fill: 'none', stroke: '#fff', 'stroke-width': 19, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-dasharray': '1 2', transform: integral.getAttribute('transform') || ''});
  const grupo = svg('g', {mask: 'url(#news-pena)'});
  mascara.append(caneta);
  integral.replaceWith(grupo);
  grupo.append(integral);
  arte.prepend(mascara);
  barras.forEach((barra, i) => {
    barra.animate([{transform: 'scaleY(0)'}, {transform: 'scaleY(1)'}], {duration: 550, delay: 120 + i * 60, easing: 'cubic-bezier(.2,0,.1,1)', fill: 'backwards'});
  });
  await caneta.animate([{strokeDashoffset: 1}, {strokeDashoffset: 0}], {duration: 1150, easing: 'cubic-bezier(.45,.05,.4,1)'}).finished.catch(() => {});
  grupo.replaceWith(integral);
  mascara.remove();
}

/* ---------- andar ---------- */

let teclado = false;

/** @param {number} passo */
function andar(passo) {
  const proxima = estado.aqui + passo;
  if (proxima < 0) return;
  if (proxima >= telas().length) { fechar(); return; }
  estado.aqui = proxima;
  pintar(passo);
}

/** Leva à função de verdade; a pílula traz de volta à mesma tela. */
async function experimentar() {
  const id = tela();
  const {selectTab, activeTabId} = await import('../header-tabs.mjs');
  estado.antes = activeTabId();
  esconder();
  mostrarPilula();
  if (id === 'erros') await selectTab('review', 'erros');
  else if (id === 'anki') { await selectTab('review', 'review'); /** @type {HTMLElement|null} */ (document.querySelector('.notebook-segment [role=tab]:nth-child(2)'))?.click(); }
  else if (id === 'cheia') { await selectTab('/livros'); (await import('../livros-estante.mjs')).abrirLivroEmTelaCheia(estado.livro); }
  else (await import('../phone/phone-photo.mjs')).openPhonePop();
}

/** @type {Record<string, () => unknown>} */
const ACOES = {
  avancar: () => andar(1),
  voltar: () => andar(-1),
  fechar: () => fechar(),
  repetir: () => montarCena(um('.n-palco'), tela()),
  experimentar: () => experimentar(),
  video: () => window.desk.openExternal(VIDEO),
};
const agir = (/** @type {string} */ acao) => { Promise.resolve().then(ACOES[acao]).catch((erro) => toast(erro?.message || String(erro))); };

/** @param {MouseEvent} evento */
function clicar(evento) {
  const alvo = /** @type {HTMLElement|null} */ (/** @type {Element} */ (evento.target).closest('button'));
  /* Enter e Espaço também chegam como clique, com `detail` zero. */
  teclado = !evento.detail;
  if (alvo?.dataset.modo) { pararCena(); escolherModo(um('.n-cena'), Number(alvo.dataset.modo)); return; }
  if (alvo?.dataset.acao) agir(alvo.dataset.acao);
}

/** @param {KeyboardEvent} evento */
function teclar(evento) {
  if (!janela || evento.defaultPrevented || evento.isComposing || evento.metaKey || evento.ctrlKey || evento.altKey) return;
  /* Um diálogo aberto por cima (um aviso do sistema da Mesa) é dono das teclas. */
  if ([...document.querySelectorAll('dialog[open]')].some((outro) => outro !== janela)) return;
  const {key} = evento;
  if (key === 'Escape') fechar();
  else if (key === 'ArrowRight' && tela() !== 'fim') { teclado = true; andar(1); }
  else if (key === 'ArrowLeft') { teclado = true; andar(-1); }
  else if (/^f$/i.test(key) && tela() === 'cheia') agir('repetir');
  else return;
  evento.preventDefault();
  evento.stopPropagation();
}

/* ---------- abrir e fechar ---------- */

/** Tudo atrás da experiência para de receber foco. @param {boolean} sim */
function parar(sim) {
  if (!sim) { for (const el of parados) el.inert = false; parados = []; return; }
  for (const filho of document.body.children) {
    const el = /** @type {HTMLElement} */ (filho);
    if (el === janela || el.id === 'toast' || el.tagName === 'DIALOG' || el.tagName === 'SCRIPT' || el.inert) continue;
    el.inert = true;
    parados.push(el);
  }
}

/* Na primeira abertura, o idioma fica no pé, no mesmo lugar das outras telas dela. */
function porIdioma() {
  um('.setup-bar').insertAdjacentHTML('afterend', '<div id="news-language" class="effort-strip setup-segmented" role="radiogroup" aria-label="Idioma / Language"></div>');
  initChoiceStrip(um('#news-language'), {values: ['pt-BR', 'en'], value: currentLanguage(), labelOf: (/** @type {string} */ valor) => (valor === 'en' ? 'English' : 'Português'),
    pick: async (/** @type {string} */ valor) => {
      try { await setUiLanguage((await window.desk.languageSet({ui: valor})).ui); } catch (erro) { toast(/** @type {Error} */ (erro)?.message || String(erro)); }
    }});
}

/** A mesma tela no outro idioma: a cena recomeça e o foco fica onde estava. */
function trocouIdioma() {
  if (!janela) return;
  pintar();
  const pilulas = janela.querySelector('#news-language');
  if (pilulas) paintChoiceStrip(/** @type {HTMLElement} */ (pilulas), currentLanguage());
}

function montar() {
  document.getElementById('news-back')?.remove();
  janela = document.createElement('dialog');
  janela.id = 'news';
  janela.dataset.caminho = estado.caminho;
  janela.setAttribute('aria-modal', 'true');
  janela.setAttribute('aria-labelledby', 'news-title');
  janela.innerHTML = `<header class="setup-bar" data-tauri-drag-region></header>`
    + `<div class="n-corpo"></div><footer class="n-pe"><button type="button" class="n-botao n-pular" data-acao="fechar">${t('news.skip')}<kbd>Esc</kbd></button>${botao('voltar', t('news.previous'))}${botao('avancar', t('news.next'), 'n-principal')}</footer><p class="n-dito" role="status"></p>`;
  if (estado.caminho === 'boasVindas') porIdioma();
  const arte = buildScene();
  arte.classList.add('n-arte');
  janela.prepend(arte);
  janela.addEventListener('click', clicar);
  window.addEventListener('keydown', teclar, true);
  window.addEventListener(LANGUAGE_EVENT, trocouIdioma);
  document.body.append(janela);
  janela.show();
  document.body.dataset.news = 'true';
  parar(true);
  olho = new ResizeObserver(() => {
    if (!janela) return;
    const palco = /** @type {HTMLElement|null} */ (janela.querySelector('.n-palco'));
    if (palco) ajustarCena(palco);
    desenhar();
  });
  olho.observe(janela);
}

/** Tira a experiência da frente, sem encerrar. */
function esconder() {
  const velha = janela;
  if (!velha) return;
  pararCena();
  olho?.disconnect();
  window.removeEventListener('keydown', teclar, true);
  window.removeEventListener(LANGUAGE_EVENT, trocouIdioma);
  delete document.body.dataset.news;
  parar(false);
  janela = null;
  /* Fecha já, para os atalhos do app voltarem; o que some aos poucos é só a imagem. */
  velha.removeAttribute('open');
  velha.inert = true;
  velha.classList.add('n-saindo');
  const fim = () => velha.remove();
  if (reducedMotion()) fim();
  else velha.animate([{opacity: 1}, {opacity: 0}], {duration: 200, easing: 'ease-out', fill: 'forwards'}).finished.then(fim, fim);
}

function fechar() {
  const {aoFechar, antes} = estado;
  esconder();
  /* Quem experimentou volta para onde tinha parado de estudar. */
  if (antes) import('../header-tabs.mjs').then(({selectTab}) => selectTab(antes)).catch(() => {});
  estado.antes = '';
  aoFechar();
}

/** "Voltar às novidades", por cima do app, até a pessoa voltar ou dispensar. */
function mostrarPilula() {
  const pilula = document.createElement('div');
  pilula.id = 'news-back';
  pilula.innerHTML = `<button type="button" data-volta>${icon('arrowLeft')}${t('news.back')}</button><button type="button" aria-label="${t('common.close')}" title="${t('common.close')}">${icon('close')}</button>`;
  pilula.addEventListener('click', (evento) => {
    const alvo = /** @type {HTMLElement|null} */ (/** @type {Element} */ (evento.target).closest('button'));
    if (!alvo) return;
    pilula.remove();
    if (!('volta' in alvo.dataset)) { estado.antes = ''; estado.aoFechar(); return; }
    const {antes} = estado;
    montar();
    pintar();
    focar(um('.n-pe .n-principal'));
    /* O app volta ao lugar por trás; se a experiência terminar aqui, já está lá. */
    if (antes) import('../header-tabs.mjs').then(({selectTab}) => { estado.antes = ''; return selectTab(antes); }).catch(() => {});
  });
  document.body.append(pilula);
}

/**
 * Abre a experiência do começo. `novidades` é de quem atualizou; `boasVindas`,
 * das três cenas da primeira abertura.
 * @param {{caminho?: Caminho, aoFechar?: () => void}} [opcoes] `aoFechar` roda uma vez, ao terminar ou pular
 * @returns {Promise<void>}
 * @example await abrirExperiencia({caminho: 'novidades'});
 */
export async function abrirExperiencia({caminho = 'novidades', aoFechar = () => {}} = {}) {
  if (janela) return;
  const {fatos, livro} = caminho === 'novidades' ? await lerFatos() : {fatos: estado.fatos, livro: ''};
  if (janela) return;
  estado = {caminho, aqui: 0, fatos, livro, antes: '', aoFechar};
  /* Se algo falhar, a Mesa não fica presa atrás de uma tela pela metade. */
  try { entrar(); } catch (erro) { esconder(); throw erro; }
}

function entrar() {
  montar();
  const arte = um('.n-arte');
  arte.style.transition = 'none';
  pintar();
  void arte.getBoundingClientRect();
  arte.style.transition = '';
  const abertura = estado.caminho === 'novidades';
  focar(um(abertura ? '.n-corpo .n-principal' : '.n-pe .n-principal'));
  if (!abertura) { surge(janela); return; }
  void desenharArte();
  [...um('.n-texto').children].forEach((el, i) => surge(el, 320, 10, 350 + i * 140));
}

export const experienciaAberta = () => !!janela;
