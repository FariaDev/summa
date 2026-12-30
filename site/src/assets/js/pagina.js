// @ts-check
// O resto da página: tema, menu no celular, abas de Instalar e Conectar e o botão de baixar.
import {$, $$, calmo, texto} from './dom.js';
import {detectOs} from './os.js';

const GUARDA = 'summa-site', VERSOES = 'https://github.com/FariaDev/summa/releases/tag/';
const NOME = /** @type {Record<string, string>} */ ({mac: 'macOS', win: 'Windows', linux: 'Linux'});

/** Tema: segue o sistema até a pessoa escolher; a escolha volta pelo script do <head>. */
function ligaTema() {
  const raiz = document.documentElement, botao = $('#tema'), sistema = matchMedia('(prefers-color-scheme: dark)');
  const escuro = () => (raiz.dataset.theme ? raiz.dataset.theme === 'dark' : sistema.matches);
  const nomeia = () => botao.setAttribute('aria-label', texto(escuro() ? 'toLight' : 'toDark'));
  // A barra do navegador no celular segue o tema escolhido, como faz o script do <head>.
  const pintaBarra = () => { for (const m of $$('[name=theme-color]')) m.content = escuro() ? '#161616' : '#ffffff'; };
  botao.addEventListener('click', () => {
    raiz.dataset.theme = escuro() ? 'light' : 'dark';
    try { localStorage.setItem(GUARDA, JSON.stringify({theme: raiz.dataset.theme})); } catch { /* modo privado: vale só nesta visita */ }
    nomeia();
    pintaBarra();
  });
  sistema.addEventListener('change', nomeia);
  nomeia();
}

/** Menu das seções em tela estreita (#631): Esc e o clique fora fecham. */
function ligaMenu() {
  const botao = $('#nav-btn'), nav = $('#nav'), aberto = () => botao.getAttribute('aria-expanded') === 'true';
  const poe = (/** @type {boolean} */ on) => { botao.setAttribute('aria-expanded', String(on)); nav.classList.toggle('aberto', on); };
  botao.addEventListener('click', () => poe(!aberto()));
  nav.addEventListener('click', () => poe(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && aberto()) { poe(false); botao.focus(); } });
  document.addEventListener('click', (e) => { if (aberto() && !(/** @type {Element} */ (e.target).closest('.topo'))) poe(false); });
}

const PASSO = /** @type {Record<string, number>} */ ({ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1});

/**
 * Abas com um painel cada (padrão do WAI-ARIA): só a escolhida entra no Tab, as setas andam entre elas.
 * @param {string} secao id da seção @returns {(chave: string) => void} escolhe uma aba
 */
function ligaAbas(secao) {
  const abas = $$(`#${secao} [role=tab]`), paineis = $$(`#${secao} [role=tabpanel]`);
  const escolhe = (/** @type {string} */ chave) => {
    for (const a of abas) { const on = a.dataset.tab === chave; a.setAttribute('aria-selected', String(on)); a.tabIndex = on ? 0 : -1; }
    for (const p of paineis) p.hidden = p.dataset.tab !== chave;
  };
  for (const a of abas) {
    const painel = paineis.find((p) => p.dataset.tab === a.dataset.tab);
    a.id = `${secao}-aba-${a.dataset.tab}`;
    painel.id = `${secao}-painel-${a.dataset.tab}`;
    a.setAttribute('aria-controls', painel.id);
    painel.setAttribute('aria-labelledby', a.id);
    a.addEventListener('click', () => escolhe(a.dataset.tab));
    a.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => {
      const i = abas.indexOf(a), n = abas.length;
      const vai = e.key in PASSO ? (i + PASSO[e.key] + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
      if (vai < 0) return;
      e.preventDefault();
      escolhe(abas[vai].dataset.tab);
      abas[vai].focus();
    });
  }
  escolhe(abas[0].dataset.tab);
  return escolhe;
}

/** O endereço vai para outro aparelho pelo compartilhar do sistema ou pela área de transferência. */
async function mandaEndereco(/** @type {HTMLElement} */ rotulo) {
  const url = location.href.split('#')[0];
  if (navigator.share) {
    try { await navigator.share({title: document.title, url}); return; } catch (e) { if (/** @type {Error} */ (e).name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); rotulo.textContent = texto('linkCopied'); } catch { rotulo.textContent = texto('linkFail'); }
}

/**
 * O botão do topo baixa o instalador do sistema de quem visita e leva aos passos dele.
 * Celular e tablet não rodam a Summa: lá o botão manda o endereço para o computador.
 * @param {(sistema: string) => void} escolheSistema
 */
function ligaBaixar(escolheSistema) {
  const botao = $('#baixar'), rotulo = $('span', botao), sistema = detectOs(navigator.userAgent, navigator.maxTouchPoints);
  if (sistema === 'mobile') {
    rotulo.textContent = texto('send');
    $('use', botao).setAttribute('href', '#i-envia');
    botao.setAttribute('role', 'button');
    botao.addEventListener('click', (/** @type {Event} */ e) => { e.preventDefault(); mandaEndereco(rotulo); });
    // Link com papel de botão precisa responder ao Espaço; o Enter o link já trata.
    botao.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => { if (e.key === ' ') e.preventDefault(); });
    botao.addEventListener('keyup', (/** @type {KeyboardEvent} */ e) => { if (e.key === ' ') botao.click(); });
    return;
  }
  const baixaveis = JSON.parse($('#downloads').textContent), item = baixaveis[sistema];
  escolheSistema(sistema);
  rotulo.textContent = `${texto('downloadFor')} ${NOME[sistema]}`;
  if (!item) return; // sem instalador na Release, o botão continua levando aos passos
  botao.href = item.url;
  botao.addEventListener('click', () => $('#instalar').scrollIntoView());
  const versao = $('#versao'), nota = document.createElement('a');
  nota.href = `${VERSOES}v${item.version}`;
  nota.textContent = texto('whatsNew');
  versao.replaceChildren(`${texto('version', {v: item.version})} `, nota);
  versao.hidden = false;
}

function ligaCopia() {
  for (const b of $$('.copia')) {
    const antes = b.textContent;
    b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(b.previousElementSibling.textContent); } catch { return; /* o texto continua selecionável */ }
      b.textContent = b.dataset.copiado;
      setTimeout(() => { b.textContent = antes; }, 1800);
    });
  }
}

/**
 * No celular os leitores somem (style.css, 820px) e a citação não tem para onde levar:
 * ela sai também do Tab e deixa de ser anunciada como botão ativo.
 */
function ligaCitacoes() {
  const estreita = matchMedia('(max-width:820px)');
  const poe = () => { for (const b of $$('.conv .cit')) b.disabled = estreita.matches; };
  estreita.addEventListener('change', poe);
  poe();
}

/**
 * As barras do rodapé crescem quando o fim da página vai chegando e voltam ao tamanho de sempre
 * no fim. É só `transform`: a página não muda de altura, e o espaço para crescer está no style.css.
 */
function ligaRodape() {
  const soma = $('.soma');
  let pedido = 0;
  const desenha = () => {
    pedido = 0;
    const falta = Math.max(0, document.documentElement.scrollHeight - innerHeight - scrollY);
    // Em alturas do desenho (110 px no computador, 70 no celular): o pico fica a 0,7 do fim.
    const d = falta / soma.clientHeight, pico = 0.7, comeco = 2.3;
    const t = d < pico ? d / pico : Math.max(0, (comeco - d) / (comeco - pico));
    const escala = calmo() ? 1 : 1 + 1.2 * t * t * (3 - 2 * t);
    soma.style.setProperty('--sobe', String(escala));
  };
  const pede = () => { pedido ||= requestAnimationFrame(desenha); };
  addEventListener('scroll', pede, {passive: true});
  addEventListener('resize', pede);
  desenha();
}

/** Liga a página em volta da demonstração. */
export function ligaPagina() {
  ligaTema();
  ligaMenu();
  ligaAbas('conectar');
  ligaBaixar(ligaAbas('instalar'));
  ligaCopia();
  ligaCitacoes();
  ligaRodape();
}
