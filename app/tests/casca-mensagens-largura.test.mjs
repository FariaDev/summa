// @ts-check
/* Largura útil das listas de mensagens do tutor sob a barra clássica `thin`
   (fiel 1.5.3 × porte WebKit): com `:where(*){scrollbar-width:thin}`
   (desk/style.css:226; atual casca-real/style.css:225-226) o Chromium da fiel
   reserva 11px em `#messages` (390 - padding 24 - article 355;
   desk/src/tutor/tutor-chat.css:110,150) e em `#sidechat-messages`
   (399 - padding 24 - article 364; desk/src/support-sidechat.css:55), enquanto
   a WKWebView reserva 13px e o texto fica 2px mais estreito (355x353 e
   364x362). Mesmo padrão de `ajustarLarguraCorpoBackup` (`shim-boot.mjs`):
   - gate `plataformaUsaCorrecoesWebKit`: `win32` não lê layout, não escreve
     inline e não liga observador;
   - só a barra MEDIDA decide: `excesso = (offsetWidth - clientWidth - bordas)
     - 11`, com o 11 nomeado em `RESERVA_BARRA_FIEL_153`;
   - só age com transbordo real e excesso > 0; `paddingRight` final =
     padding-direito da folha (estilo computado sem o inline do shim) - excesso,
     mínimo 0; barra sobreposta (0), barra <= 11 ou sem transbordo: inline vazio;
   - `body.chat-scroll` e `@media(max-height:700px)` põem `#messages` com
     `overflow:visible` e `#chat` como rolador (desk/src/conversations-dividers.css:94-95,123-124;
     desk/src/state.mjs:156-175): mede-se o rolador real (`#chat`);
   - `body.chat-full` tem `scrollbar-gutter:stable both-edges`
     (desk/src/readers.css:439): não age e limpa o inline;
   - custo: sem observar `subtree` das mensagens; ResizeObserver e mudança de
     classe/filhos diretos, coalescidos em no máximo uma leitura por quadro
     (`requestAnimationFrame`). A resposta em streaming faz o último filho
     direto crescer, o ResizeObserver dele dispara e o ajuste passa a valer
     quando o conteúdo passa a transbordar. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

import * as largura from '../casca-real/mensagens-largura-shim.mjs';
import {plataformaUsaCorrecoesWebKit} from '../casca-real/pre-mono-shim.mjs';

const ler = (/** @type {string} */ rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

/** Cria um elemento de lista falso com métricas e leituras de layout contadas. */
function criarLista({
  id = 'messages',
  sheetPadding = '12px',
  overflowY = 'auto',
  offsetWidth = 390,
  clientWidth = 377,
  scrollHeight = 700,
  clientHeight = 500,
  borderLeft = '0px',
  borderRight = '0px',
  chat = null,
  filhos = [],
} = {}) {
  const lidas = {scrollHeight: 0, clientHeight: 0, offsetWidth: 0, clientWidth: 0};
  const escritas = {paddingRight: 0};
  let paddingRightAtual = '';
  const estilo = {};
  Object.defineProperty(estilo, 'paddingRight', {
    get() { return paddingRightAtual; },
    set(v) { escritas.paddingRight += 1; paddingRightAtual = v; },
  });
  const el = {
    id,
    style: estilo,
    _sheetPadding: sheetPadding,
    _overflowY: overflowY,
    _offsetWidth: offsetWidth,
    _clientWidth: clientWidth,
    _scrollHeight: scrollHeight,
    _clientHeight: clientHeight,
    _borderLeft: borderLeft,
    _borderRight: borderRight,
    children: filhos,
    lidas,
    escritas,
    closest(sel) { return sel === '#chat' ? chat : null; },
  };
  Object.defineProperty(el, 'offsetWidth', {
    get() { lidas.offsetWidth += 1; return el._offsetWidth; },
    set(v) { el._offsetWidth = v; },
  });
  Object.defineProperty(el, 'clientWidth', {
    get() { lidas.clientWidth += 1; return el._clientWidth; },
    set(v) { el._clientWidth = v; },
  });
  Object.defineProperty(el, 'scrollHeight', {
    get() { lidas.scrollHeight += 1; return el._scrollHeight; },
    set(v) { el._scrollHeight = v; },
  });
  Object.defineProperty(el, 'clientHeight', {
    get() { lidas.clientHeight += 1; return el._clientHeight; },
    set(v) { el._clientHeight = v; },
  });
  return el;
}

/** Cria ambiente DOM/janela falso com observadores e rAF em fila (um quadro). */
function criarAmbiente({listas = {}, classesCorpo = []} = {}) {
  const eventos = [];
  /** @type {any[]} */
  const mutacoes = [];
  /** @type {any[]} */
  const resizes = [];
  const contadores = {rafs: 0, estiloLidas: 0};
  /** @type {Array<{id: number, cb: Function}>} */
  let filaQuadros = [];
  /** @type {Map<string, Set<Function>>} */
  const ouvintesJanela = new Map();
  const classes = new Set(classesCorpo);

  class MutationObserverFalso {
    constructor(/** @type {Function} */ cb) {
      this.cb = cb;
      this.alvo = null;
      this.opcoes = null;
      this.desconectado = false;
      mutacoes.push(this);
    }
    observe(/** @type {any} */ alvo, /** @type {any} */ opcoes) { this.alvo = alvo; this.opcoes = opcoes; }
    disconnect() { this.desconectado = true; }
  }
  class ResizeObserverFalso {
    constructor(/** @type {Function} */ cb) {
      this.cb = cb;
      this.alvos = new Set();
      this.desconectado = false;
      resizes.push(this);
    }
    observe(/** @type {any} */ alvo) { this.alvos.add(alvo); }
    unobserve(/** @type {any} */ alvo) { this.alvos.delete(alvo); }
    disconnect() { this.desconectado = true; this.alvos.clear(); }
  }

  const body = {
    classList: {
      contains: (/** @type {string} */ c) => classes.has(c),
      add: (/** @type {string} */ c) => { classes.add(c); },
      remove: (/** @type {string} */ c) => { classes.delete(c); },
      toggle: (/** @type {string} */ c, /** @type {boolean} */ forcar) => {
        if (forcar === undefined) { if (classes.has(c)) { classes.delete(c); return false; } classes.add(c); return true; }
        if (forcar) { classes.add(c); return true; }
        classes.delete(c); return false;
      },
    },
  };
  const mapa = new Map(Object.entries(listas));
  const janela = {
    getComputedStyle(/** @type {any} */ el) {
      contadores.estiloLidas += 1;
      return {
        get paddingRight() { return el.style.paddingRight || el._sheetPadding; },
        overflowY: el._overflowY,
        borderLeftWidth: el._borderLeft,
        borderRightWidth: el._borderRight,
      };
    },
    MutationObserver: MutationObserverFalso,
    ResizeObserver: ResizeObserverFalso,
    requestAnimationFrame(/** @type {Function} */ cb) {
      contadores.rafs += 1;
      const id = contadores.rafs;
      filaQuadros.push({id, cb});
      return id;
    },
    cancelAnimationFrame(/** @type {number} */ id) {
      filaQuadros = filaQuadros.filter((q) => q.id !== id);
    },
    addEventListener(/** @type {string} */ tipo, /** @type {Function} */ cb) {
      if (!ouvintesJanela.has(tipo)) ouvintesJanela.set(tipo, new Set());
      ouvintesJanela.get(tipo)?.add(cb);
    },
    removeEventListener(/** @type {string} */ tipo, /** @type {Function} */ cb) {
      ouvintesJanela.get(tipo)?.delete(cb);
    },
  };
  const doc = {
    body,
    defaultView: janela,
    querySelector(/** @type {string} */ sel) { return mapa.get(sel) || null; },
    getElementById(/** @type {string} */ id) { return mapa.get(`#${id}`) || null; },
  };
  return {
    doc,
    janela,
    body,
    classes,
    contadores,
    mutacoes,
    resizes,
    eventos,
    adicionarLista(/** @type {string} */ sel, /** @type {any} */ el) { mapa.set(sel, el); },
    ouvintes(/** @type {string} */ tipo) { return [...(ouvintesJanela.get(tipo) || [])]; },
    disparar(/** @type {string} */ tipo) {
      for (const cb of [...(ouvintesJanela.get(tipo) || [])]) cb({type: tipo});
    },
    zerarContadores() {
      contadores.estiloLidas = 0;
      contadores.rafs = 0;
      for (const lista of mapa.values()) {
        if (lista?.lidas) for (const chave of Object.keys(lista.lidas)) lista.lidas[chave] = 0;
        if (lista?.escritas) for (const chave of Object.keys(lista.escritas)) lista.escritas[chave] = 0;
      }
    },
    rodarQuadros() {
      const pendentes = filaQuadros.splice(0);
      for (const {cb} of pendentes) cb();
    },
    observerLista(/** @type {any} */ alvo, /** @type {string} */ tipo) {
      return mutacoes.find((m) => m.alvo === alvo && (tipo === 'attrs' ? m.opcoes?.attributes : m.opcoes?.childList));
    },
  };
}

test('constante nomeada cita a medida da fiel 1.5.3 (11px) e 13px devolve 355/364', () => {
  assert.equal(largura.RESERVA_BARRA_FIEL_153, 11, 'referência medida da barra thin no Chromium da fiel');
  const env = criarAmbiente({
    listas: {
      '#messages': criarLista({id: 'messages', offsetWidth: 390, clientWidth: 377, scrollHeight: 700, clientHeight: 500}),
      '#sidechat-messages': criarLista({id: 'sidechat-messages', offsetWidth: 399, clientWidth: 386, scrollHeight: 700, clientHeight: 500}),
    },
  });
  const mensagens = /** @type {any} */ (env.doc.querySelector('#messages'));
  const lateral = /** @type {any} */ (env.doc.querySelector('#sidechat-messages'));
  assert.equal(largura.ajustarLarguraMensagens(mensagens, 'darwin', env.doc), '10px', 'darwin: #messages 13→11');
  assert.equal(largura.ajustarLarguraMensagens(lateral, 'darwin', env.doc), '10px', 'darwin: #sidechat-messages 13→11');
  assert.equal(mensagens.style.paddingRight, '10px');
  assert.equal(lateral.style.paddingRight, '10px');
  // 390 - 12 (esquerdo da folha) - 10 (direito ajustado) - 13 (barra WebKit) = 355, caixa de texto da fiel.
  assert.equal(390 - 12 - 10 - 13, 355, 'largura de conteúdo de #messages volta à fiel (355)');
  assert.equal(399 - 12 - 10 - 13, 364, 'largura de conteúdo de #sidechat-messages volta à fiel (364)');

  // A borda entra na conta do respiro: offsetWidth - clientWidth - bordas = barra.
  const comBorda = criarAmbiente({
    listas: {'#messages': criarLista({offsetWidth: 392, clientWidth: 377, borderLeft: '1px', borderRight: '1px'})},
  });
  const listaBorda = /** @type {any} */ (comBorda.doc.querySelector('#messages'));
  assert.equal(largura.ajustarLarguraMensagens(listaBorda, 'darwin', comBorda.doc), '10px',
    'bordas de 1+1px descontadas: (392-377-2)-11 = 2px de excesso');
});

test('barra sobreposta (0): inline vazio mesmo com transbordo', () => {
  const env = criarAmbiente({
    listas: {'#messages': criarLista({offsetWidth: 390, clientWidth: 390, scrollHeight: 700, clientHeight: 500})},
  });
  const lista = /** @type {any} */ (env.doc.querySelector('#messages'));
  assert.equal(largura.ajustarLarguraMensagens(lista, 'darwin', env.doc), '');
  assert.equal(lista.style.paddingRight, '', 'overlay: padding da folha permanece');
});

test('linux: RESERVA_BARRA_FIEL_LINUX = 10 garante a calha da barra clássica (overlay 0 → 22px)', () => {
  assert.equal(largura.RESERVA_BARRA_FIEL_LINUX, 10, 'barra clássica da fiel Linux (Adwaita 2.44/2.46)');
  const casos = [
    ['overlay (barra 0)', 0, '22px', 'folha 12 + reserva 10 - 0'],
    ['barra 13', 13, '9px', 'folha 12 + reserva 10 - 13'],
    ['barra 21', 21, '1px', 'folha 12 + reserva 10 - 21'],
    ['barra 10 (igual à fiel)', 10, '', 'folha 12 + reserva 10 - 10 = padding da folha'],
  ];
  for (const [nome, barra, esperado, conta] of casos) {
    const env = criarAmbiente({
      listas: {'#messages': criarLista({
        id: 'messages', sheetPadding: '12px', offsetWidth: 390, clientWidth: 390 - barra, scrollHeight: 700, clientHeight: 500,
      })},
    });
    const lista = /** @type {any} */ (env.doc.querySelector('#messages'));
    assert.equal(largura.ajustarLarguraMensagens(lista, 'linux', env.doc), esperado, `${nome}: ${conta}`);
    assert.equal(lista.style.paddingRight, esperado, `${nome}: inline`);
  }
  // Estado SEM overflow: o shim Linux não reserva os 10px (largura da fiel sem a reserva: 390 − 24 = 366).
  const semTransbordo = criarAmbiente({
    listas: {'#messages': criarLista({
      id: 'messages', sheetPadding: '12px', offsetWidth: 390, clientWidth: 390, scrollHeight: 366, clientHeight: 403,
    })},
  });
  const listaSem = /** @type {any} */ (semTransbordo.doc.querySelector('#messages'));
  listaSem.style.paddingRight = '22px';
  assert.equal(largura.ajustarLarguraMensagens(listaSem, 'linux', semTransbordo.doc), '',
    'sem transbordo o cálculo Linux não age');
  assert.equal(listaSem.style.paddingRight, '', 'sem transbordo o inline é limpo (padding da folha permanece)');
  assert.equal(
    largura.calcularPaddingLarguraMensagensLinux({transborda: false, larguraBarraPx: 0, paddingFolhaPx: 12}),
    '', 'sem transbordo não age (puro)',
  );
  assert.equal(
    largura.calcularPaddingLarguraMensagensLinux({transborda: true, larguraBarraPx: 0, paddingFolhaPx: 12}),
    '22px',
    'overlay 0 reserva 10px à direita',
  );
  assert.equal(
    largura.calcularPaddingLarguraMensagensLinux({transborda: true, larguraBarraPx: 13, paddingFolhaPx: 12}),
    '9px',
    'barra clássica maior que 10 desconta o excesso',
  );
  assert.equal(
    largura.calcularPaddingLarguraMensagensLinux({transborda: true, larguraBarraPx: Number.NaN, paddingFolhaPx: 12}),
    '',
    'largura de barra não finita não age',
  );
  assert.equal(
    largura.calcularPaddingLarguraMensagensLinux({transborda: true, larguraBarraPx: 0, paddingFolhaPx: Number.POSITIVE_INFINITY}),
    '',
    'padding da folha não finito não age',
  );
});

test('medirLarguraMensagensSemRolagem: estado sem overflow devolve 390 − 24 = 366 e barra 0', () => {
  const el = {
    style: {paddingRight: ''},
    children: [],
    clientWidth: 390,
    offsetWidth: 390,
    scrollHeight: 403,
    clientHeight: 403,
    getBoundingClientRect: () => ({x: 800, y: 84, width: 390, height: 403}),
  };
  const doc = {
    querySelector: (/** @type {string} */ sel) => (sel === '#messages' ? el : null),
    defaultView: {
      getComputedStyle: () => ({
        paddingLeft: '12px', paddingRight: '12px', borderLeftWidth: '0px', borderRightWidth: '0px',
      }),
    },
  };
  const medida = largura.medirLarguraMensagensSemRolagem(doc, '#messages');
  assert.equal(medida.transborda, false);
  assert.equal(medida.barra, 0, 'fiel sem rolagem e WebKitGTK overlay: barra 0');
  assert.equal(medida.larguraUtil, 366, '390 − 12 − 12 = 366, sem a reserva de 10px');
  assert.equal(medida.clientWidth, 390);
  assert.equal(medida.offsetWidth, 390);
  assert.equal(medida.paddingLeft, 12);
  assert.equal(medida.paddingRight, 12);
  assert.equal(medida.inlinePaddingRight, '', 'o shim não deixa inline sem transbordo');
  assert.deepEqual(medida.rect, [800, 84, 390, 403]);
  assert.equal(medida.filhos, 0);

  const comTransbordo = largura.medirLarguraMensagensSemRolagem({
    ...doc,
    querySelector: () => ({...el, scrollHeight: 563}),
  });
  assert.equal(comTransbordo.transborda, true, 'scrollHeight 563 > clientHeight 403');

  const vazio = largura.medirLarguraMensagensSemRolagem({querySelector: () => null, defaultView: doc.defaultView});
  assert.equal(vazio.transborda, false);
  assert.equal(vazio.larguraUtil, null);
  assert.equal(vazio.barra, null);
});

test('barra de 11px (igual à fiel): excesso 0 não age e inline fica vazio', () => {
  const env = criarAmbiente({
    listas: {'#messages': criarLista({offsetWidth: 390, clientWidth: 379, scrollHeight: 700, clientHeight: 500})},
  });
  const lista = /** @type {any} */ (env.doc.querySelector('#messages'));
  assert.equal(largura.ajustarLarguraMensagens(lista, 'darwin', env.doc), '');
  assert.equal(lista.style.paddingRight, '');
  assert.equal(
    largura.calcularPaddingLarguraMensagens({transborda: true, larguraBarraPx: 11, paddingFolhaPx: 12}),
    '',
    'excesso = 11 - 11 = 0 não é > 0',
  );
});

test('sem transbordo: inline vazio mesmo com barra 13px', () => {
  const env = criarAmbiente({
    listas: {'#messages': criarLista({offsetWidth: 390, clientWidth: 377, scrollHeight: 500, clientHeight: 500})},
  });
  const lista = /** @type {any} */ (env.doc.querySelector('#messages'));
  lista.style.paddingRight = '10px';
  assert.equal(largura.ajustarLarguraMensagens(lista, 'darwin', env.doc), '');
  assert.equal(lista.style.paddingRight, '', 'sem transbordo limpa o inline');
});

test('repetição sem acúmulo: três chamadas com excesso 2px mantêm 10px', () => {
  const env = criarAmbiente({
    listas: {'#messages': criarLista({offsetWidth: 390, clientWidth: 377, scrollHeight: 700, clientHeight: 500})},
  });
  const lista = /** @type {any} */ (env.doc.querySelector('#messages'));
  for (let i = 0; i < 3; i++) {
    assert.equal(largura.ajustarLarguraMensagens(lista, 'darwin', env.doc), '10px', `chamada ${i + 1}`);
    assert.equal(lista.style.paddingRight, '10px', `chamada ${i + 1}: leu a folha sem o inline do shim`);
  }
});

test('volta ao vazio: overlay/sem transbordo limpam o inline e o excesso volta a aplicar', () => {
  const env = criarAmbiente({
    listas: {'#messages': criarLista({offsetWidth: 390, clientWidth: 377, scrollHeight: 700, clientHeight: 500})},
  });
  const lista = /** @type {any} */ (env.doc.querySelector('#messages'));
  assert.equal(largura.ajustarLarguraMensagens(lista, 'darwin', env.doc), '10px');
  lista._offsetWidth = 390;
  lista._clientWidth = 390;
  assert.equal(largura.ajustarLarguraMensagens(lista, 'darwin', env.doc), '');
  assert.equal(lista.style.paddingRight, '', 'overlay limpa inline');
  lista._offsetWidth = 390;
  lista._clientWidth = 377;
  assert.equal(largura.ajustarLarguraMensagens(lista, 'darwin', env.doc), '10px');
  lista._scrollHeight = 500;
  assert.equal(largura.ajustarLarguraMensagens(lista, 'darwin', env.doc), '');
  assert.equal(lista.style.paddingRight, '', 'sem transbordo limpa inline');
});

test('padding da folha diferente de 12 é lido do estilo computado e respeita mínimo 0', () => {
  for (const [sheetPadding, esperado] of [['16px', '14px'], ['8px', '6px'], ['1px', '0px']]) {
    const env = criarAmbiente({
      listas: {'#messages': criarLista({sheetPadding, offsetWidth: 390, clientWidth: 377, scrollHeight: 700, clientHeight: 500})},
    });
    const lista = /** @type {any} */ (env.doc.querySelector('#messages'));
    assert.equal(largura.ajustarLarguraMensagens(lista, 'darwin', env.doc), esperado,
      `folha ${sheetPadding} - excesso 2px = ${esperado}`);
  }
});

test('chat-scroll e janela baixa: mede o rolador real (#chat) e repõe #messages', () => {
  for (const cenario of [
    {nome: 'body.chat-scroll', classesCorpo: ['chat-scroll'], overflowY: 'visible'},
    {nome: 'body.chat-scroll mesmo sem overflow computado', classesCorpo: ['chat-scroll'], overflowY: 'auto'},
    {nome: 'janela baixa (max-height:700px)', classesCorpo: [], overflowY: 'visible'},
  ]) {
    const chat = criarLista({
      id: 'chat',
      overflowY: 'auto',
      offsetWidth: 390,
      clientWidth: 377,
      scrollHeight: 900,
      clientHeight: 500,
    });
    const mensagens = criarLista({
      id: 'messages',
      overflowY: cenario.overflowY,
      offsetWidth: 390,
      clientWidth: 390,
      scrollHeight: 900,
      clientHeight: 900,
      chat,
    });
    const env = criarAmbiente({classesCorpo: cenario.classesCorpo, listas: {'#messages': mensagens}});
    assert.equal(largura.ajustarLarguraMensagens(mensagens, 'darwin', env.doc), '10px', cenario.nome);
    assert.equal(mensagens.style.paddingRight, '10px', `${cenario.nome}: devolve o excesso medido em #chat`);
    assert.ok(chat.lidas.scrollHeight > 0 && chat.lidas.offsetWidth > 0, `${cenario.nome}: rolador real medido`);
  }
  const css = ler('../casca-real/src/conversations-dividers.css');
  assert.ok(css.includes('#messages{flex:1 0 auto;min-height:0;overflow:visible;contain:none}'), 'desk/src/conversations-dividers.css:95,124 fiel');
  assert.ok(css.includes('body.chat-scroll #chat{overflow-y:auto;overflow-x:hidden}'), 'desk/src/conversations-dividers.css:123 fiel');
});

test('chat-full: calha dos dois lados (scrollbar-gutter both-edges) não age e limpa inline', () => {
  const env = criarAmbiente({
    classesCorpo: ['chat-full'],
    listas: {'#messages': criarLista({offsetWidth: 390, clientWidth: 377, scrollHeight: 700, clientHeight: 500})},
  });
  const lista = /** @type {any} */ (env.doc.querySelector('#messages'));
  assert.equal(largura.ajustarLarguraMensagens(lista, 'darwin', env.doc), '', 'chat-full não aplica desconto');
  assert.equal(lista.style.paddingRight, '');
  lista.style.paddingRight = '10px';
  assert.equal(largura.ajustarLarguraMensagens(lista, 'darwin', env.doc), '', 'chat-full limpa inline anterior');
  assert.equal(lista.style.paddingRight, '', 'chat-full: inline vazio para a calha simétrica valer');
  assert.ok(ler('../casca-real/src/readers.css').includes('body.chat-full #messages{scrollbar-gutter:stable both-edges}'),
    'desk/src/readers.css:439 fiel');
});

test('win32: nada é ligado, nenhum layout é lido e o padding não é escrito', () => {
  const env = criarAmbiente({
    listas: {'#messages': criarLista({offsetWidth: 390, clientWidth: 377, scrollHeight: 700, clientHeight: 500})},
  });
  const lista = /** @type {any} */ (env.doc.querySelector('#messages'));
  env.zerarContadores();
  assert.equal(largura.ajustarLarguraMensagens(lista, 'win32', env.doc), '');
  assert.equal(env.contadores.estiloLidas, 0, 'win32 não lê estilo');
  assert.equal(lista.lidas.scrollHeight + lista.lidas.offsetWidth + lista.lidas.clientWidth + lista.lidas.clientHeight, 0,
    'win32 não lê layout');
  assert.equal(lista.style.paddingRight, '');
  assert.equal(largura.aplicarAjusteLarguraMensagens(env.doc, 'win32', (/** @type {string} */ m) => env.eventos.push(m)), false);
  assert.equal(env.mutacoes.length, 0, 'win32 não cria MutationObserver');
  assert.equal(env.resizes.length, 0, 'win32 não cria ResizeObserver');
  assert.equal(env.contadores.rafs, 0, 'win32 não agenda quadro');
  assert.deepEqual(env.eventos, [], 'win32 não registra mensagensLargura');
  assert.equal(plataformaUsaCorrecoesWebKit('win32'), false);
});

test('rajada de mutações no mesmo quadro = uma única leitura por quadro, sem observar subtree', () => {
  const env = criarAmbiente({
    listas: {'#messages': criarLista({offsetWidth: 390, clientWidth: 377, scrollHeight: 700, clientHeight: 500})},
  });
  const lista = /** @type {any} */ (env.doc.querySelector('#messages'));
  const eventos = [];
  assert.equal(largura.aplicarAjusteLarguraMensagens(env.doc, 'darwin', (/** @type {string} */ m) => eventos.push(m)), true);
  assert.equal(lista.style.paddingRight, '10px', 'ajuste inicial no boot');
  assert.equal(largura.aplicarAjusteLarguraMensagens(env.doc, 'darwin', (/** @type {string} */ m) => eventos.push(m)), true,
    'idempotente');
  assert.deepEqual(eventos, ['mensagensLargura'], 'registra uma vez');
  assert.ok(env.mutacoes.every((m) => !m.opcoes?.subtree), 'nenhum MutationObserver observa subtree (streaming)');
  const obsLista = env.observerLista(lista, 'childList');
  assert.ok(obsLista, 'MutationObserver de filhos diretos em #messages');
  assert.equal(obsLista.opcoes.childList, true);
  assert.equal(obsLista.opcoes.subtree, undefined);
  const obsCorpo = env.observerLista(env.body, 'attrs');
  assert.ok(obsCorpo, 'MutationObserver de classe em body (chat-scroll/chat-full)');
  assert.ok(obsCorpo.opcoes.attributeFilter.includes('class'));
  assert.ok(env.resizes.some((r) => r.alvos.has(lista)), 'ResizeObserver observa a lista');
  assert.equal(env.mutacoes.filter((m) => m.alvo === lista).length, 1, 'um observer direto por lista');

  env.zerarContadores();
  for (let i = 0; i < 25; i++) obsLista.cb();
  for (let i = 0; i < 5; i++) env.resizes[0].cb([]);
  for (let i = 0; i < 3; i++) obsCorpo.cb();
  assert.equal(env.contadores.rafs, 1, 'rajada inteira agenda um único quadro');
  assert.equal(env.contadores.estiloLidas, 0, 'nenhuma leitura durante as mutações');
  assert.equal(lista.lidas.scrollHeight, 0, 'nenhuma leitura de layout durante as mutações');

  lista._scrollHeight = 1200;
  env.rodarQuadros();
  assert.equal(env.contadores.rafs, 1, 'quadro executado não agenda outro');
  assert.equal(env.contadores.estiloLidas, 1, 'uma leitura de estilo no quadro');
  assert.equal(lista.lidas.scrollHeight, 1, 'uma leitura de layout no quadro');
  assert.equal(lista.style.paddingRight, '10px');

  for (let i = 0; i < 10; i++) obsLista.cb();
  assert.equal(env.contadores.rafs, 2, 'nova rajada agenda só o quadro seguinte');
  env.rodarQuadros();
  assert.equal(env.contadores.estiloLidas, 2);
  assert.equal(lista.lidas.scrollHeight, 2);
});

test('passou a transbordar: resposta cresceu (ResizeObserver do filho direto) aplica no quadro seguinte', () => {
  const mensagem = {classList: {contains: () => false}};
  const env = criarAmbiente({
    listas: {'#messages': criarLista({offsetWidth: 390, clientWidth: 377, scrollHeight: 500, clientHeight: 500, filhos: [mensagem]})},
  });
  const lista = /** @type {any} */ (env.doc.querySelector('#messages'));
  assert.equal(largura.aplicarAjusteLarguraMensagens(env.doc, 'darwin', () => {}), true);
  assert.equal(lista.style.paddingRight, '', 'antes de transbordar: inline vazio');
  const resize = env.resizes.find((r) => r.alvos.has(lista));
  assert.ok(resize, 'ResizeObserver da lista ligado');
  assert.ok(resize.alvos.has(mensagem), 'ResizeObserver observa o filho direto (resposta em streaming)');
  const obsLista = env.observerLista(lista, 'childList');
  assert.ok(obsLista && obsLista.opcoes.childList === true && obsLista.opcoes.subtree === undefined,
    'filhos diretos sem subtree');

  env.zerarContadores();
  lista._scrollHeight = 900;
  resize.cb([{target: mensagem}]);
  assert.equal(env.contadores.rafs, 1, 'crescimento do filho agenda um quadro');
  assert.equal(lista.lidas.scrollHeight, 0, 'callback do ResizeObserver não lê layout');
  env.rodarQuadros();
  assert.equal(lista.lidas.scrollHeight, 1, 'leitura única no quadro');
  assert.equal(lista.style.paddingRight, '10px', 'passou a transbordar: aplica o desconto');

  const nova = {classList: {contains: () => false}};
  lista.children.push(nova);
  env.zerarContadores();
  obsLista.cb([{addedNodes: [nova]}]);
  assert.equal(env.contadores.rafs, 1, 'filho direto novo agenda um quadro');
  assert.ok(resize.alvos.has(nova), 'filho direto novo passa a ser observado pelo ResizeObserver');
  assert.equal(lista.lidas.scrollHeight, 0, 'mutação de filhos diretos não lê layout');
  env.rodarQuadros();
  assert.equal(lista.lidas.scrollHeight, 1);
});

test('repetição sem acúmulo com cache: chamadas repetidas não escrevem paddingRight depois da primeira', () => {
  const env = criarAmbiente({
    listas: {'#messages': criarLista({offsetWidth: 390, clientWidth: 377, scrollHeight: 700, clientHeight: 500})},
  });
  const lista = /** @type {any} */ (env.doc.querySelector('#messages'));
  assert.equal(largura.ajustarLarguraMensagens(lista, 'darwin', env.doc), '10px');
  assert.ok(lista.escritas.paddingRight > 0, 'primeira chamada grava o inline');
  env.zerarContadores();
  for (let i = 0; i < 5; i++) {
    assert.equal(largura.ajustarLarguraMensagens(lista, 'darwin', env.doc), '10px', `repetição ${i + 1}`);
  }
  assert.equal(lista.escritas.paddingRight, 0, '0 escritas em paddingRight nas repetições com cache válido');
  assert.equal(lista.style.paddingRight, '10px', 'sem acúmulo de desconto');
});

test('streaming: N leituras seguidas depois da primeira fazem 0 escritas em paddingRight', () => {
  const mensagem = {classList: {contains: () => false}};
  const env = criarAmbiente({
    listas: {'#messages': criarLista({offsetWidth: 390, clientWidth: 377, scrollHeight: 700, clientHeight: 500, filhos: [mensagem]})},
  });
  const lista = /** @type {any} */ (env.doc.querySelector('#messages'));
  assert.equal(largura.aplicarAjusteLarguraMensagens(env.doc, 'darwin', () => {}), true);
  assert.equal(lista.style.paddingRight, '10px', 'primeira leitura aplica o ajuste');
  assert.ok(lista.escritas.paddingRight > 0, 'primeira escrita registrada');
  const resize = env.resizes.find((r) => r.alvos.has(lista));
  const obsLista = env.observerLista(lista, 'childList');
  assert.ok(resize && obsLista, 'ResizeObserver e observer de filhos diretos ligados');
  env.zerarContadores();
  for (let i = 0; i < 30; i++) {
    lista._scrollHeight = 900 + i;
    resize.cb([]);
    if (i % 3 === 0) obsLista.cb([{type: 'childList'}]);
    env.rodarQuadros();
  }
  assert.equal(lista.escritas.paddingRight, 0, '0 escritas em paddingRight nas N leituras seguintes');
  assert.equal(lista.style.paddingRight, '10px', 'largura preservada durante o streaming');
  assert.equal(lista.lidas.scrollHeight, 30, 'uma leitura de layout por quadro');
});

test('invalidação por classe (body e lista): só relê a folha nova depois do evento', () => {
  const env = criarAmbiente({
    listas: {'#messages': criarLista({sheetPadding: '12px', offsetWidth: 390, clientWidth: 377, scrollHeight: 700, clientHeight: 500})},
  });
  const lista = /** @type {any} */ (env.doc.querySelector('#messages'));
  assert.equal(largura.aplicarAjusteLarguraMensagens(env.doc, 'darwin', () => {}), true);
  assert.equal(lista.style.paddingRight, '10px');
  const resize = env.resizes.find((r) => r.alvos.has(lista));
  const obsLista = env.observerLista(lista, 'childList');
  const obsCorpo = env.observerLista(env.body, 'attrs');
  assert.ok(resize && obsLista && obsCorpo);
  env.zerarContadores();
  lista._sheetPadding = '16px';
  resize.cb([]);
  env.rodarQuadros();
  assert.equal(lista.style.paddingRight, '10px', 'sem evento de invalidação usa o valor guardado');
  assert.equal(lista.escritas.paddingRight, 0, 'sem invalidação, 0 escritas');
  env.classes.add('dense');
  obsCorpo.cb([{type: 'attributes', attributeName: 'class'}]);
  env.rodarQuadros();
  assert.equal(lista.style.paddingRight, '14px', 'classe do body relê a folha nova (16-2)');
  env.zerarContadores();
  lista._sheetPadding = '9px';
  resize.cb([]);
  env.rodarQuadros();
  assert.equal(lista.style.paddingRight, '14px', 'classe da lista ainda não invalidou');
  assert.equal(lista.escritas.paddingRight, 0);
  obsLista.cb([{type: 'attributes', attributeName: 'class'}]);
  env.rodarQuadros();
  assert.equal(lista.style.paddingRight, '7px', 'classe da lista relê a folha nova (9-2)');
  for (const obs of env.mutacoes) {
    if (obs.opcoes?.attributeFilter) {
      assert.deepEqual(obs.opcoes.attributeFilter, ['class'], 'só classe é observada em atributos (nenhum atributo muda --space-5/--pad na 1.5.3)');
    }
  }
});

test('invalidação por resize da janela: só relê a folha nova depois do resize', () => {
  const env = criarAmbiente({
    listas: {'#messages': criarLista({sheetPadding: '12px', offsetWidth: 390, clientWidth: 377, scrollHeight: 700, clientHeight: 500})},
  });
  const lista = /** @type {any} */ (env.doc.querySelector('#messages'));
  assert.equal(largura.aplicarAjusteLarguraMensagens(env.doc, 'darwin', () => {}), true);
  assert.equal(lista.style.paddingRight, '10px');
  assert.equal(env.ouvintes('resize').length, 1, 'um listener de resize da janela');
  const resize = env.resizes.find((r) => r.alvos.has(lista));
  assert.ok(resize);
  env.zerarContadores();
  lista._sheetPadding = '18px';
  resize.cb([]);
  env.rodarQuadros();
  assert.equal(lista.style.paddingRight, '10px', 'ResizeObserver de streaming não invalida o padding da folha');
  assert.equal(lista.escritas.paddingRight, 0);
  env.disparar('resize');
  env.rodarQuadros();
  assert.equal(lista.style.paddingRight, '16px', 'resize da janela invalida e relê a folha nova (18-2)');
  assert.ok(lista.escritas.paddingRight > 0);
});

test('chat-full e a volta: entra limpando o inline, não relê dentro e relê a folha nova ao sair', () => {
  const env = criarAmbiente({
    listas: {'#messages': criarLista({sheetPadding: '12px', offsetWidth: 390, clientWidth: 377, scrollHeight: 700, clientHeight: 500})},
  });
  const lista = /** @type {any} */ (env.doc.querySelector('#messages'));
  assert.equal(largura.aplicarAjusteLarguraMensagens(env.doc, 'darwin', () => {}), true);
  assert.equal(lista.style.paddingRight, '10px');
  const resize = env.resizes.find((r) => r.alvos.has(lista));
  const obsCorpo = env.observerLista(env.body, 'attrs');
  assert.ok(resize && obsCorpo);
  env.zerarContadores();
  lista._sheetPadding = '16px';
  resize.cb([]);
  env.rodarQuadros();
  assert.equal(lista.style.paddingRight, '10px', 'cache válido antes do chat-full');
  assert.equal(lista.escritas.paddingRight, 0, 'sem invalidação não escreve');
  env.zerarContadores();
  env.classes.add('chat-full');
  obsCorpo.cb([{type: 'attributes', attributeName: 'class'}]);
  env.rodarQuadros();
  assert.equal(lista.style.paddingRight, '', 'entrar em chat-full limpa o inline');
  assert.ok(lista.escritas.paddingRight >= 1, 'limpeza ao entrar');
  env.zerarContadores();
  lista._sheetPadding = '20px';
  resize.cb([]);
  env.rodarQuadros();
  assert.equal(lista.style.paddingRight, '', 'chat-full não aplica desconto');
  assert.equal(lista.escritas.paddingRight, 0, 'dentro do chat-full não escreve');
  assert.equal(env.contadores.estiloLidas, 0, 'dentro do chat-full não lê estilo');
  env.classes.delete('chat-full');
  obsCorpo.cb([{type: 'attributes', attributeName: 'class'}]);
  env.rodarQuadros();
  assert.equal(lista.style.paddingRight, '18px', 'volta do chat-full relê a folha nova (20-2)');
});

test('fiação: shim-boot só liga, gerador embute o módulo e casca.html regenerado carrega', () => {
  const shim = ler('../casca-real/shim-boot.mjs');
  const gerador = ler('../scripts/gerar-shim-casca.mjs');
  const casca = ler('../casca.html');
  const modulo = ler('../casca-real/mensagens-largura-shim.mjs');
  assert.ok(shim.includes("from './mensagens-largura-shim.mjs'"), 'shim-boot importa o módulo novo');
  assert.ok(
    shim.includes('aplicarAjusteLarguraMensagens(typeof document === \'undefined\' ? null : document, plataformaAtual(), registrarReal);'),
    'shim-boot liga no boot com plataformaAtual() e registrarReal',
  );
  assert.ok(gerador.includes("'mensagens-largura-shim.mjs'"), 'gerador embute mensagens-largura-shim.mjs');
  assert.ok(casca.includes('function aplicarAjusteLarguraMensagens('), 'casca.html regenerado contém o módulo');
  assert.ok(casca.includes('const RESERVA_BARRA_FIEL_153 = 11;'), 'constante nomeada embutida em casca.html');
  assert.ok(casca.includes('const RESERVA_BARRA_FIEL_LINUX = 10;'), 'constante Linux embutida em casca.html');
  assert.ok(casca.includes('function calcularPaddingLarguraMensagensLinux('), 'cálculo Linux embutido em casca.html');
  assert.ok(!/\b12\b/.test(modulo), 'o módulo não fixa o padding da folha (12) no código');
  assert.ok(modulo.includes('RESERVA_BARRA_FIEL_153'), 'a referência 11 da fiel é uma constante nomeada');
  assert.ok(modulo.includes('RESERVA_BARRA_FIEL_LINUX'), 'a referência Linux (10) é uma constante nomeada');
  assert.ok(modulo.includes("plataforma === 'linux'"), 'o cálculo Linux só é escolhido na plataforma linux');
  const tutor = ler('../casca-real/src/tutor/tutor-chat.css');
  const lateral = ler('../casca-real/src/support-sidechat.css');
  assert.ok(tutor.includes('#messages{position:relative;flex:1;overflow:auto;padding:var(--space-4) var(--space-5);min-height:84px;contain:size}'),
    'desk/src/tutor/tutor-chat.css:110 fiel');
  assert.ok(/#sidechat-messages\{flex:1;min-height:0;overflow:auto;/.test(lateral),
    'a lista da conversa à parte rola');
  assert.ok(ler('../casca-real/style.css').includes(':where(*){scrollbar-width:thin}'), 'desk/style.css:226 fiel');
});
