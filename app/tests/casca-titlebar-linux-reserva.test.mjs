// @ts-check
/* Barra de título no Linux (titlebar Linux, auditoria a5d4018f): a fiel
   1.5.3 no Adwaita/GNOME-fallback reserva 113 px para os botões do sistema
   (end_spacing 5 + 3×(5+24+5) + 2×3); o porte reservava 138 px (os três
   botões de 46 px do Windows) e o `title-bar.mjs` congelado regravava o
   fallback 138 a cada `sync()`. Este teste trava o comportamento por
   plataforma com o `title-bar.mjs` real:
   - Linux em overlay: 113 px no container, nos botões e no
     `--titlebar-reserve`, inclusive depois de um `resize`;
   - win32 em overlay: exatamente 138 px (3×46) e `windowControlsOverlay`
     nativo intocado;
   - darwin em system: sem overlay e sem tocar em `windowControlsOverlay`.
   Sem a correção este teste falha. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {initTitleBar} from '../casca-real/src/title-bar.mjs';

const SHIM = readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
const CASCA = readFileSync(new URL('../casca.html', import.meta.url), 'utf8');

/** Corpo de uma função do shim (fecha no `}` da coluna 0). @param {string} nome @returns {string} */
function funcao(nome) {
  const trecho = SHIM.match(new RegExp(`function ${nome}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`))?.[0];
  assert.ok(trecho, `função ${nome} não encontrada em shim-boot.mjs`);
  return trecho;
}

/** Declaração literal de uma constante do shim. @param {string} nome @returns {string} */
function constante(nome) {
  const trecho = SHIM.match(new RegExp(`const ${nome} = -?\\d+;`))?.[0];
  assert.ok(trecho, `constante ${nome} não encontrada em shim-boot.mjs`);
  return trecho;
}

/** CSS inline em mapa de declarações. @param {string} cssText @returns {Record<string, string>} */
function declaracoes(cssText) {
  return Object.fromEntries(String(cssText).split(';').filter(Boolean).map((parte) => {
    const corte = parte.indexOf(':');
    return [parte.slice(0, corte).trim(), parte.slice(corte + 1).trim()];
  }));
}

/** Elemento mínimo do DOM falso. @param {string} tag @param {{id?: string, className?: string, offsetHeight?: number}} [opcoes] */
function elemento(tag, opcoes = {}) {
  const altura = opcoes.offsetHeight ?? (tag === 'header' ? 44 : 0);
  return {
    tag, style: {}, children: [], id: opcoes.id ?? '', className: opcoes.className ?? '', type: '', title: '', textContent: '', innerHTML: '',
    get offsetHeight() { return altura; },
    get clientHeight() { return altura; },
    appendChild(filho) { this.children.push(filho); return filho; },
    prepend(filho) { this.children.unshift(filho); return filho; },
    querySelectorAll(seletor) { return seletor === 'button' ? this.children.filter((filho) => filho.tag === 'button') : []; },
    setAttribute() {},
    addEventListener() {},
    remove() {},
  };
}

/** Um seletor simples (`.classe`, `#id`) casa com o elemento? @param {any} el @param {string} seletor @returns {boolean} */
function casa(el, seletor) {
  if (seletor.startsWith('#')) return el.id === seletor.slice(1);
  if (seletor.startsWith('.')) return el.className.split(/\s+/).includes(seletor.slice(1));
  return false;
}

/**
 * Documento/janela falsos com o shim ligado pela extração das funções reais:
 * `sincronizarBarraTitulo` roda uma vez no papel que o Rust confirma em
 * `casca_barra_modo`. Tudo o que as asserções leem volta na cena. A ordem do
 * corpo espelha o DOM real: `.setup-bar` oculto antes do cabeçalho do tutor e
 * `#mini-head` (dentro do `#chat`) depois.
 * @param {{plataforma: string, modo?: 'overlay' | 'system', overlayNativo?: any, firstRun?: boolean, miniMode?: boolean, barras?: {tag: string, id?: string, className?: string, offsetHeight?: number}[]}} opcoes
 */
function montarCena({plataforma, modo = 'overlay', overlayNativo = undefined, firstRun = false, miniMode = false, barras = undefined}) {
  const propriedades = new Map();
  const classes = new Set(miniMode ? ['mini-mode'] : []);
  const body = {
    children: [],
    classList: {
      add: (nome) => classes.add(nome),
      remove: (nome) => classes.delete(nome),
      contains: (nome) => classes.has(nome),
    },
    hasAttribute: (nome) => nome === 'data-first-run' && firstRun,
    appendChild(el) { this.children.push(el); return el; },
  };
  const doc = {
    body,
    documentElement: {style: {setProperty: (nome, valor) => propriedades.set(nome, valor)}},
    createElement: (tag) => elemento(tag),
    querySelector(seletor) {
      const partes = seletor.split(',').map((parte) => parte.trim());
      return body.children.find((el) => partes.some((parte) => casa(el, parte))) ?? null;
    },
    querySelectorAll: () => [],
  };
  const barrasPadrao = [
    {tag: 'div', className: 'setup-bar', offsetHeight: 0},
    {tag: 'div', className: 'chat-head', offsetHeight: 44},
    {tag: 'div', id: 'mini-head', offsetHeight: 0},
  ];
  for (const opcoes of barras ?? barrasPadrao) body.children.push(elemento(opcoes.tag, opcoes));
  const navigator = {platform: plataforma === 'win32' ? 'Win32' : plataforma === 'linux' ? 'Linux x86_64' : 'MacIntel'};
  if (overlayNativo) navigator.windowControlsOverlay = overlayNativo;
  const ouvintes = new Map();
  const raf = [];
  const win = {
    navigator,
    innerWidth: 1280,
    addEventListener(tipo, fn) {
      const lista = ouvintes.get(tipo) ?? [];
      lista.push(fn);
      ouvintes.set(tipo, lista);
    },
    requestAnimationFrame(fn) { raf.push(fn); return raf.length; },
    matchMedia: () => ({addEventListener() {}}),
    getComputedStyle: () => ({backgroundColor: 'rgb(247, 247, 247)', color: 'rgb(31, 31, 31)'}),
  };
  win.MutationObserver = class { /** @param {any} fn */ constructor(fn) { this.fn = fn; } observe() {} };
  doc.defaultView = win;

  const corpo = `
${constante('RESERVA_OVERLAY_LINUX')}
${constante('RESERVA_OVERLAY_WIN32')}
${funcao('reservaOverlayBarra')}
${funcao('alturaBarraTitulo')}
${funcao('garantirOverlayWindowControls')}
${funcao('instalarBotoesCaption')}
${funcao('sincronizarBarraTitulo')}
const plataformaAtual = () => plataforma;
const rotulosBarraPropria = () => ({minimizar: 'Minimizar', maximizar: 'Maximizar ou restaurar', fechar: 'Fechar'});
const aplicarOverlayCaption = () => {};
const garantirBotaoMenuBarra = () => {};
const marcarArrastoBarra = () => {};
let sondagemCaption = null;
const tentarInstalarCaption = () => { instalarBotoesCaption(); };
class MutationObserver { constructor(fn) { this.fn = fn; } observe() {} }
return {sincronizarBarraTitulo, instalarBotoesCaption, garantirOverlayWindowControls, reservaOverlayBarra};
`;
  const ligar = new Function('document', 'navigator', 'window', 'invoke', 'plataforma', corpo);
  const api = ligar(doc, navigator, win, async () => undefined, plataforma);
  api.sincronizarBarraTitulo(modo);

  return {
    doc, body, win, navigator, propriedades, classes, api,
    caixa: body.children.find((el) => el.id === 'summa-caption-controls') ?? null,
    flushRaf: () => { while (raf.length) /** @type {any} */ (raf.shift())(); },
    disparar: (tipo) => { for (const fn of ouvintes.get(tipo) ?? []) fn({type: tipo}); },
  };
}

/** Liga o `title-bar.mjs` real na cena, como o renderer faz no boot. */
function ligarBarraReal(cena) {
  const desk = {
    titleBarMode: /** @type {'overlay' | 'system'} */ ('overlay'),
    titleBarOverlay: async () => ({ok: true}),
    titleBarMenu: async () => ({ok: true}),
  };
  const sync = initTitleBar({doc: cena.doc, desk, label: () => 'Menu', languageEvent: 'lang'});
  return {sync, desk};
}

test('wiring: shim e casca.html regenerada reservam por SO e não regravam 138 no Linux', () => {
  assert.match(SHIM, /const RESERVA_OVERLAY_LINUX = 113;/);
  assert.match(SHIM, /const RESERVA_OVERLAY_WIN32 = 138;/);
  assert.ok(SHIM.includes('function garantirOverlayWindowControls()'), 'o overlay mínimo do Linux está no shim');
  assert.ok(
    SHIM.includes("setProperty('--titlebar-reserve', `${reservaOverlayBarra(plataformaAtual())}px`)"),
    'a reserva sai da tabela por plataforma, não de um literal 138px',
  );
  assert.ok(!SHIM.includes("setProperty('--titlebar-reserve', '138px')"), 'o literal 138px saiu do shim');
  assert.ok(CASCA.includes('const RESERVA_OVERLAY_LINUX = 113;'), 'casca.html regenerada embute a reserva Linux');
  assert.ok(CASCA.includes('const RESERVA_OVERLAY_WIN32 = 138;'), 'casca.html regenerada embute a reserva Windows');
  assert.ok(CASCA.includes('function garantirOverlayWindowControls()'), 'casca.html regenerada embute o overlay mínimo');
  assert.ok(!CASCA.includes("setProperty('--titlebar-reserve', '138px')"), 'casca.html regenerada não regrava 138px no Linux');
});

test('Linux overlay: container e 3 botões somam 113px alinhados à direita', () => {
  const cena = montarCena({plataforma: 'linux'});
  assert.ok(cena.caixa, 'os três botões da barra própria foram instalados');
  const estilo = declaracoes(cena.caixa.style.cssText);
  assert.equal(estilo.position, 'fixed');
  assert.equal(estilo.top, '0');
  assert.equal(estilo.right, '0', 'a caixa fica alinhada à direita');
  assert.equal(estilo.display, 'flex');
  assert.equal(estilo['padding-right'], '5px', 'end_spacing de 5px da fiel');
  assert.equal(estilo.gap, '3px', 'gap de 3px entre os botões');
  assert.equal(estilo['box-sizing'], 'border-box');

  const larguras = cena.caixa.children.map((botao) => declaracoes(botao.style.cssText));
  assert.equal(larguras.length, 3);
  for (const botao of larguras) {
    assert.equal(botao.width, '34px', '24px do botão Adwaita + 5px de margem de cada lado');
    assert.equal(botao.height, '100%');
    assert.equal(botao['-webkit-app-region'], 'no-drag');
    assert.equal(botao['box-sizing'], 'border-box');
    assert.equal(botao.padding, '0');
  }
  const total = 3 * parseFloat(larguras[0].width) + 2 * parseFloat(estilo.gap) + parseFloat(estilo['padding-right']);
  assert.equal(total, 113, '3×34 + 2×3 + 5 = 113px');
  assert.equal(parseFloat(estilo.width), total, 'a largura declarada do container é a soma exata');

  assert.equal(cena.propriedades.get('--titlebar-reserve'), '113px');
  const overlay = cena.navigator.windowControlsOverlay;
  assert.equal(overlay.visible, true);
  const rect = overlay.getTitlebarAreaRect();
  assert.equal(cena.win.innerWidth - (rect.x + rect.width), 113);
  assert.equal(rect.height, 44, 'altura da faixa à vista');
});

test('Linux overlay: altura da faixa segue a prioridade do TOP_BARS e pula a faixa oculta', () => {
  const cena = montarCena({plataforma: 'linux'});
  assert.equal(
    cena.navigator.windowControlsOverlay.getTitlebarAreaRect().height,
    44,
    'o .setup-bar oculto antes do header não zera a altura da faixa',
  );

  const primeiraAbertura = montarCena({plataforma: 'linux', firstRun: true, barras: [
    {tag: 'div', className: 'setup-bar', offsetHeight: 52},
    {tag: 'div', className: 'chat-head', offsetHeight: 44},
    {tag: 'div', id: 'mini-head', offsetHeight: 0},
  ]});
  assert.equal(
    primeiraAbertura.navigator.windowControlsOverlay.getTitlebarAreaRect().height,
    52,
    'na primeira abertura vale o .setup-bar, acima do header',
  );

  const mini = montarCena({plataforma: 'linux', miniMode: true, barras: [
    {tag: 'div', className: 'setup-bar', offsetHeight: 0},
    {tag: 'div', className: 'chat-head', offsetHeight: 0},
    {tag: 'div', id: 'mini-head', offsetHeight: 40},
  ]});
  assert.equal(
    mini.navigator.windowControlsOverlay.getTitlebarAreaRect().height,
    40,
    'no modo mini vale o #mini-head, não o header oculto que vem antes',
  );

  const semMini = montarCena({plataforma: 'linux', barras: [
    {tag: 'div', className: 'setup-bar', offsetHeight: 0},
    {tag: 'div', className: 'chat-head', offsetHeight: 44},
    {tag: 'div', id: 'mini-head', offsetHeight: 40},
  ]});
  assert.equal(
    semMini.navigator.windowControlsOverlay.getTitlebarAreaRect().height,
    44,
    '#mini-head fora do mini-mode não conta',
  );

  const semFirstRun = montarCena({plataforma: 'linux', barras: [
    {tag: 'div', className: 'setup-bar', offsetHeight: 52},
    {tag: 'div', className: 'chat-head', offsetHeight: 44},
  ]});
  assert.equal(
    semFirstRun.navigator.windowControlsOverlay.getTitlebarAreaRect().height,
    44,
    '.setup-bar visível sem data-first-run não conta',
  );

  const vazio = montarCena({plataforma: 'linux', barras: [
    {tag: 'div', className: 'setup-bar', offsetHeight: 0},
    {tag: 'div', className: 'chat-head', offsetHeight: 0},
    {tag: 'div', id: 'mini-head', offsetHeight: 0},
  ]});
  assert.equal(
    vazio.navigator.windowControlsOverlay.getTitlebarAreaRect().height,
    0,
    'sem faixa visível a altura anunciada é 0',
  );
});

test('Linux overlay: o title-bar.mjs real conserva 113px no sync e após resize', () => {
  const cena = montarCena({plataforma: 'linux'});
  const {sync} = ligarBarraReal(cena);
  assert.ok(sync, 'a barra própria liga em modo overlay');
  cena.flushRaf();
  assert.equal(cena.propriedades.get('--titlebar-reserve'), '113px', 'o sync do renderer não regrava 138px');

  cena.win.innerWidth = 900;
  cena.disparar('resize');
  cena.flushRaf();
  assert.equal(cena.propriedades.get('--titlebar-reserve'), '113px', 'o resize mantém a reserva fiel');
  assert.equal(cena.navigator.windowControlsOverlay.getTitlebarAreaRect().width, 900 - 113);
});

test('sem o tutor ao lado, a faixa que encosta na direita é a tira de abas', () => {
  const barras = [{tag: 'div', className: 'chat-head', offsetHeight: 46}, {tag: 'div', id: 'tabs', offsetHeight: 52}];
  const altura = (/** @type {any} */ cena) => cena.navigator.windowControlsOverlay.getTitlebarAreaRect().height;
  const cena = montarCena({plataforma: 'linux', barras});
  assert.equal(altura(cena), 46);
  cena.classes.add('chat-collapsed');
  assert.equal(altura(cena), 52, 'tutor recolhido');
  cena.classes.delete('chat-collapsed');
  cena.win.innerWidth = 720;
  assert.equal(altura(cena), 52, 'tutor embaixo da folha');
});

test('Linux: overlay nativo visível não é sobrescrito', () => {
  const nativo = {
    visible: true,
    getTitlebarAreaRect: () => ({x: 0, y: 0, width: 1000, height: 44}),
    addEventListener() {},
    removeEventListener() {},
  };
  const cena = montarCena({plataforma: 'linux', overlayNativo: nativo});
  assert.equal(cena.navigator.windowControlsOverlay, nativo, 'o overlay real do SO manda quando visível');
});

test('win32 overlay: continua 138px (3×46) e não sobrescreve windowControlsOverlay', () => {
  const cena = montarCena({plataforma: 'win32'});
  assert.ok(cena.caixa);
  assert.equal(
    cena.caixa.style.cssText,
    'position:fixed;top:0;right:0;display:flex;z-index:9999;-webkit-app-region:no-drag;',
    'o container do Windows fica byte a byte como estava',
  );
  const cssBotaoWindows = 'width:46px;height:100%;padding:0;border:0;background:transparent;background-clip:content-box;display:grid;place-items:center;border-radius:0;box-shadow:none;cursor:pointer;-webkit-app-region:no-drag;';
  assert.deepEqual(cena.caixa.children.map((botao) => botao.style.cssText), [cssBotaoWindows, cssBotaoWindows, cssBotaoWindows]);
  assert.equal(cena.propriedades.get('--titlebar-reserve'), '138px');
  assert.equal(Object.prototype.hasOwnProperty.call(cena.navigator, 'windowControlsOverlay'), false, 'sem overlay artificial no Windows');

  const {sync} = ligarBarraReal(cena);
  assert.ok(sync);
  cena.flushRaf();
  assert.equal(cena.propriedades.get('--titlebar-reserve'), '138px');
  cena.win.innerWidth = 1000;
  cena.disparar('resize');
  cena.flushRaf();
  assert.equal(cena.propriedades.get('--titlebar-reserve'), '138px', 'o resize do Windows segue no fallback de 138px');
});

test('darwin/system: não instala overlay nem toca em windowControlsOverlay', () => {
  const cena = montarCena({plataforma: 'darwin', modo: 'system'});
  assert.equal(cena.caixa, null, 'sem botões de barra própria no macOS');
  assert.equal(cena.classes.has('custom-titlebar'), false);
  assert.equal(cena.propriedades.has('--titlebar-reserve'), false, 'nada de reserva no modo system');
  assert.equal(Object.prototype.hasOwnProperty.call(cena.navigator, 'windowControlsOverlay'), false);

  assert.equal(cena.api.garantirOverlayWindowControls(), false, 'o instalador do Linux é um no-op no macOS');
  assert.equal(Object.prototype.hasOwnProperty.call(cena.navigator, 'windowControlsOverlay'), false);

  const desk = {titleBarMode: 'system', titleBarOverlay: async () => ({ok: true}), titleBarMenu: async () => ({ok: true})};
  assert.equal(initTitleBar({doc: cena.doc, desk, label: () => 'Menu', languageEvent: 'lang'}), null);
});
