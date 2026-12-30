// @ts-check
/* Materialização por proximidade das mensagens do tutor (Opção A, 19/12):
   - gate de motor reaproveitado de pre-mono-shim: em win32 (WebView2 =
     Chromium, mesmo motor da fiel) nenhum <style>, observer ou listener
     entra e `#messages>.message:not(:last-child)` segue com
     content-visibility:auto;contain-intrinsic-size:auto 160px;
   - em darwin/linux (WebKit) o <style> entra uma vez (idempotente) com a
     regra exata `#messages>.message:not(:last-child).shim-msg-materializada
     {content-visibility:visible}` — nunca
     desliga content-visibility:auto globalmente;
   - proximidade de 150% do viewport (reaproveitando
     FATOR_PROXIMIDADE_MODELOS = 1.5 de modelos-rolagem-shim.mjs):
     article:nth-of-type(1) em y=-67 dentro de viewport height=731 entra;
     mensagens muito além de 150% ficam sem a classe (e ao rolar para bem
     além, a classe é removida para preservar o ganho da #67). */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

import * as msgs from '../casca-real/mensagens-rolagem-shim.mjs';
import {FATOR_PROXIMIDADE_MODELOS} from '../casca-real/modelos-rolagem-shim.mjs';
import {resolverPlataforma} from '../casca-real/config-shim.mjs';

const ler = (/** @type {string} */ rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

/** Cria nó de mensagem falso com rect mutável e classList real em memória. */
function criarNoMensagem(/** @type {{left: number, top: number, width: number, height: number}} */ rect, classesIniciais = ['message']) {
  const classes = new Set(classesIniciais);
  let atual = {...rect};
  return {
    get rect() { return atual; },
    set rect(novo) { atual = {...novo}; },
    classList: {
      contains: (/** @type {string} */ c) => classes.has(c),
      add: (/** @type {string} */ c) => { classes.add(c); },
      remove: (/** @type {string} */ c) => { classes.delete(c); },
    },
    getBoundingClientRect: () => ({
      left: atual.left,
      top: atual.top,
      width: atual.width,
      height: atual.height,
      right: atual.left + atual.width,
      bottom: atual.top + atual.height,
    }),
    classes,
  };
}

/** Cria ambiente DOM/window falso com MutationObserver e rastreio de listeners. */
function criarAmbienteFalso({
  larguraViewport = 390,
  alturaViewport = 731,
  rectMessages = {left: 0, top: 0, width: 390, height: 731},
  rectChat = null,
  mensagens = [],
} = {}) {
  /** @type {any[]} */
  const estilos = [];
  /** @type {Array<{alvo: any, opcoes: any, desconectado: boolean, cb: Function}>} */
  const observadores = [];
  /** @type {Array<{alvo: string, tipo: string, ativo: boolean, cb: Function}>} */
  const ouvintes = [];
  let rafs = 0;

  class ObservadorFalso {
    /** @param {Function} cb */
    constructor(cb) {
      this.cb = cb;
      this.alvo = null;
      this.opcoes = null;
      this.desconectado = false;
      observadores.push(this);
    }
    /** @param {any} alvo @param {any} opcoes */
    observe(alvo, opcoes) { this.alvo = alvo; this.opcoes = opcoes; }
    disconnect() { this.desconectado = true; }
  }

  const registrarOuvinte = (/** @type {string} */ alvo, /** @type {string} */ tipo, /** @type {Function} */ cb) => {
    ouvintes.push({alvo, tipo, ativo: true, cb});
  };
  const removerOuvinte = (/** @type {string} */ alvo, /** @type {string} */ tipo, /** @type {Function} */ cb) => {
    for (const item of ouvintes) {
      if (item.alvo === alvo && item.tipo === tipo && item.cb === cb) item.ativo = false;
    }
  };

  /** @type {any} */
  const lista = {
    id: 'messages',
    children: mensagens,
    get lastElementChild() { return mensagens.length ? mensagens[mensagens.length - 1] : null; },
    getBoundingClientRect: () => ({
      left: rectMessages.left,
      top: rectMessages.top,
      width: rectMessages.width,
      height: rectMessages.height,
      right: rectMessages.left + rectMessages.width,
      bottom: rectMessages.top + rectMessages.height,
    }),
    querySelectorAll: (/** @type {string} */ sel) => {
      if (sel === ':scope > .message:not(:last-child)') {
        return mensagens.slice(0, Math.max(0, mensagens.length - 1)).filter((m) => m.classList.contains('message'));
      }
      return [];
    },
    addEventListener: (/** @type {string} */ tipo, /** @type {Function} */ cb) => registrarOuvinte('#messages', tipo, cb),
    removeEventListener: (/** @type {string} */ tipo, /** @type {Function} */ cb) => removerOuvinte('#messages', tipo, cb),
  };

  const chat = rectChat ? {
    id: 'chat',
    getBoundingClientRect: () => ({
      left: rectChat.left,
      top: rectChat.top,
      width: rectChat.width,
      height: rectChat.height,
      right: rectChat.left + rectChat.width,
      bottom: rectChat.top + rectChat.height,
    }),
    addEventListener: (/** @type {string} */ tipo, /** @type {Function} */ cb) => registrarOuvinte('#chat', tipo, cb),
    removeEventListener: (/** @type {string} */ tipo, /** @type {Function} */ cb) => removerOuvinte('#chat', tipo, cb),
  } : null;

  const janela = {
    innerWidth: larguraViewport,
    innerHeight: alturaViewport,
    MutationObserver: ObservadorFalso,
    addEventListener: (/** @type {string} */ tipo, /** @type {Function} */ cb) => registrarOuvinte('window', tipo, cb),
    removeEventListener: (/** @type {string} */ tipo, /** @type {Function} */ cb) => removerOuvinte('window', tipo, cb),
    requestAnimationFrame: (/** @type {Function} */ cb) => { rafs += 1; cb(); return rafs; },
    cancelAnimationFrame: () => {},
  };

  const doc = {
    head: {appendChild: (/** @type {any} */ el) => { estilos.push(el); }},
    documentElement: {tagName: 'HTML', clientWidth: larguraViewport, clientHeight: alturaViewport},
    defaultView: janela,
    createElement: (/** @type {string} */ tag) => {
      if (tag !== 'style') throw new Error(`tag=${JSON.stringify(tag)}; esperado 'style'`);
      return {tagName: 'STYLE', id: '', textContent: ''};
    },
    getElementById: (/** @type {string} */ id) => estilos.find((el) => el.id === id) || (id === 'messages' ? lista : id === 'chat' ? chat : null),
    querySelector: (/** @type {string} */ sel) => {
      if (sel === '#messages') return lista;
      if (sel === '#chat') return chat;
      return null;
    },
  };

  return {doc, janela, lista, chat, estilos, observadores, ouvintes};
}

test('gate de motor: win32 não insere <style>, observer nem listener; CSS vendorizado mantém auto', () => {
  const cssVendor = ler('../casca-real/src/tutor/tutor-chat.css');
  assert.ok(
    cssVendor.includes('#messages>.message:not(:last-child){content-visibility:auto;contain-intrinsic-size:auto 160px}'),
    'tutor-chat.css:155 mantém a virtualização auto intacta',
  );
  assert.equal(msgs.FATOR_PROXIMIDADE_MENSAGENS, FATOR_PROXIMIDADE_MODELOS, 'reaproveita FATOR_PROXIMIDADE_MODELOS = 1.5');
  assert.equal(msgs.FATOR_PROXIMIDADE_MENSAGENS, 1.5, 'margem de proximidade é 150%');

  const win = criarAmbienteFalso({
    mensagens: [
      criarNoMensagem({left: 0, top: -67, width: 390, height: 160}),
      criarNoMensagem({left: 0, top: 200, width: 390, height: 160}),
    ],
  });
  const eventosWin = [];
  assert.equal(msgs.aplicarCorrecoesMensagensRolagem(win.doc, 'win32', (/** @type {string} */ m) => eventosWin.push(m)), false);
  assert.equal(msgs.aplicarCorrecoesMensagensRolagem(win.doc, resolverPlataforma('windows', 'MacIntel')), false);
  assert.equal(win.estilos.length, 0, 'win32: nenhum <style> inserido');
  assert.equal(win.observadores.length, 0, 'win32: nenhum MutationObserver instalado');
  assert.equal(win.ouvintes.length, 0, 'win32: nenhum listener de scroll/resize instalado');
  assert.deepEqual(eventosWin, [], 'win32: não registra aplicação');
  assert.equal(win.doc.querySelector('#messages').children[0].classes.has(msgs.CLASSE_MENSAGEM_MATERIALIZADA), false,
    'win32: nenhuma classe aplicada nas mensagens');
  assert.throws(() => msgs.aplicarCorrecoesMensagensRolagem(win.doc, ''), /plataforma=.*esperado/,
    'gate recusa plataforma vazia nomeado');
});

test('darwin e linux: regra exata sem desligar content-visibility:auto globalmente; idempotente', () => {
  const regraEsperada = '#messages>.message:not(:last-child).shim-msg-materializada{content-visibility:visible}';
  assert.equal(msgs.REGRA_CSS_MENSAGENS_MATERIALIZADAS, regraEsperada);
  // Regressão 19/12: `none` apagava a altura lembrada e a conversa pulava 279px.
  assert.ok(!msgs.REGRA_CSS_MENSAGENS_MATERIALIZADAS.includes('contain-intrinsic-size'),
    'a classe preserva o `contain-intrinsic-size:auto 160px` da folha');
  for (const plataforma of ['darwin', 'linux']) {
    const env = criarAmbienteFalso({
      mensagens: [
        criarNoMensagem({left: 0, top: -67, width: 390, height: 160}),
        criarNoMensagem({left: 0, top: 200, width: 390, height: 160}),
      ],
    });
    const eventos = [];
    const aplicou = msgs.aplicarCorrecoesMensagensRolagem(env.doc, plataforma, (/** @type {string} */ m) => eventos.push(m));
    assert.equal(aplicou, true, `${plataforma}: aplica`);
    assert.equal(env.estilos.length, 1, `${plataforma}: um <style> inserido`);
    const estilo = env.doc.getElementById('shim-mensagens-rolagem');
    assert.ok(estilo, `${plataforma}: style com id próprio`);
    assert.equal(estilo.textContent, regraEsperada, `${plataforma}: regra CSS exata`);
    assert.ok(!estilo.textContent.includes('#messages>.message:not(:last-child){'),
      `${plataforma}: não sobrescreve a regra base global content-visibility:auto`);
    assert.ok(!estilo.textContent.includes('.message{content-visibility:visible'),
      `${plataforma}: não desliga content-visibility:auto globalmente`);
    assert.deepEqual(eventos, ['mensagensRolagemEstilo'], `${plataforma}: registra uma vez`);
    // Idempotência: segunda chamada não duplica style, observer nem listeners.
    msgs.aplicarCorrecoesMensagensRolagem(env.doc, plataforma);
    assert.equal(env.estilos.length, 1, `${plataforma}: style idempotente`);
    assert.equal(env.observadores.length, 1, `${plataforma}: observer idempotente`);
    assert.equal(env.ouvintes.filter((o) => o.ativo).length, 3, `${plataforma}: scroll+resize+arrasto idempotentes`);
    env.doc.__shimMensagensRolagemCiclo.desconectar();
  }
});

test('proximidade 150%×731: article:nth-of-type(1) em y=-67 materializa; além de 150% fica auto; última fica fora', () => {
  // Viewport height = 731 -> margemY = 1.5 * 731 = 1096.5px.
  // Faixa de entrada: topo < 731 + 1096.5 (1827.5) e base > -1096.5.
  const msg1ForaCima = criarNoMensagem({left: 0, top: -67, width: 390, height: 160});
  const msg2MuitoAcima = criarNoMensagem({left: 0, top: -1400, width: 390, height: 160});
  const msg3BordaDentro = criarNoMensagem({left: 0, top: 1827, width: 390, height: 160});
  const msg4BordaFora = criarNoMensagem({left: 0, top: 1828, width: 390, height: 160});
  const msg5MuitoAbaixo = criarNoMensagem({left: 0, top: 3200, width: 390, height: 160});
  const msgUltima = criarNoMensagem({left: 0, top: 500, width: 390, height: 120});
  for (const plataforma of ['darwin', 'linux']) {
    const m1 = criarNoMensagem(msg1ForaCima.rect);
    const m2 = criarNoMensagem(msg2MuitoAcima.rect);
    const m3 = criarNoMensagem(msg3BordaDentro.rect);
    const m4 = criarNoMensagem(msg4BordaFora.rect);
    const m5 = criarNoMensagem(msg5MuitoAbaixo.rect);
    const mUlt = criarNoMensagem(msgUltima.rect);
    const env = criarAmbienteFalso({
      larguraViewport: 390,
      alturaViewport: 731,
      rectMessages: {left: 0, top: 0, width: 390, height: 731},
      mensagens: [m2, m1, m3, m4, m5, mUlt],
    });
    msgs.aplicarCorrecoesMensagensRolagem(env.doc, plataforma);
    assert.equal(m1.classes.has(msgs.CLASSE_MENSAGEM_MATERIALIZADA), true,
      `${plataforma}: article:nth-of-type(1) em y=-67 está dentro de 150%×731`);
    assert.equal(m2.classes.has(msgs.CLASSE_MENSAGEM_MATERIALIZADA), false,
      `${plataforma}: mensagem em y=-1400 (base=-1240 < -1096.5) fica sem a classe`);
    assert.equal(m3.classes.has(msgs.CLASSE_MENSAGEM_MATERIALIZADA), true,
      `${plataforma}: mensagem em y=1827 (< 1827.5) entra na margem de 150%`);
    assert.equal(m4.classes.has(msgs.CLASSE_MENSAGEM_MATERIALIZADA), false,
      `${plataforma}: mensagem em y=1828 (>= 1827.5) fica fora da margem de 150%`);
    assert.equal(m5.classes.has(msgs.CLASSE_MENSAGEM_MATERIALIZADA), false,
      `${plataforma}: mensagem em y=3200 (muito além de 150%) fica sem a classe`);
    assert.equal(mUlt.classes.has(msgs.CLASSE_MENSAGEM_MATERIALIZADA), false,
      `${plataforma}: :last-child fica fora (streaming)`);
    env.doc.__shimMensagensRolagemCiclo.desconectar();
  }
});

test('reavaliação em scroll/resize/mutação e limpeza completa no desconectar', () => {
  const m1 = criarNoMensagem({left: 0, top: -67, width: 390, height: 160});
  const m2 = criarNoMensagem({left: 0, top: 2400, width: 390, height: 160});
  const mUlt = criarNoMensagem({left: 0, top: 2600, width: 390, height: 160});
  const env = criarAmbienteFalso({
    larguraViewport: 390,
    alturaViewport: 731,
    rectMessages: {left: 0, top: 0, width: 390, height: 731},
    rectChat: {left: 0, top: 0, width: 390, height: 731},
    mensagens: [m1, m2, mUlt],
  });
  msgs.aplicarCorrecoesMensagensRolagem(env.doc, 'darwin');
  assert.equal(m1.classes.has(msgs.CLASSE_MENSAGEM_MATERIALIZADA), true);
  assert.equal(m2.classes.has(msgs.CLASSE_MENSAGEM_MATERIALIZADA), false);
  assert.equal(env.observadores.length, 1);
  assert.equal(env.observadores[0].alvo, env.lista, 'MutationObserver observa #messages');
  assert.deepEqual(env.observadores[0].opcoes, {childList: true}, 'observa childList sem loop em class');
  // Listeners: scroll em #messages, scroll em #chat, resize e arrasto do divisor em window.
  assert.equal(env.ouvintes.filter((o) => o.ativo).length, 4);

  // Simula rolagem: m1 vai muito além de 150% + histerese (-1600), m2 entra no viewport (200).
  m1.rect = {left: 0, top: -1600, width: 390, height: 160};
  m2.rect = {left: 0, top: 200, width: 390, height: 160};
  const onScroll = env.ouvintes.find((o) => o.alvo === '#messages' && o.tipo === 'scroll');
  assert.ok(onScroll);
  onScroll.cb();
  assert.equal(m1.classes.has(msgs.CLASSE_MENSAGEM_MATERIALIZADA), false, 'm1 afastada perde a classe (volta a auto)');
  assert.equal(m2.classes.has(msgs.CLASSE_MENSAGEM_MATERIALIZADA), true, 'm2 aproximada recebe a classe');

  // Nova mensagem adicionada: a antiga mUlt deixa de ser :last-child e entra.
  mUlt.rect = {left: 0, top: 400, width: 390, height: 160};
  const mNova = criarNoMensagem({left: 0, top: 580, width: 390, height: 120});
  env.lista.children.push(mNova);
  env.observadores[0].cb();
  assert.equal(mUlt.classes.has(msgs.CLASSE_MENSAGEM_MATERIALIZADA), true, 'ex-last-child dentro de 150% ganha a classe');
  assert.equal(mNova.classes.has(msgs.CLASSE_MENSAGEM_MATERIALIZADA), false, 'nova last-child fica sem a classe');

  // Desconectar remove observer e todos os listeners.
  env.doc.__shimMensagensRolagemCiclo.desconectar();
  assert.equal(env.observadores[0].desconectado, true, 'observer desconectado');
  assert.equal(env.ouvintes.filter((o) => o.ativo).length, 0, 'todos os listeners removidos');
  assert.equal(env.doc.__shimMensagensRolagemCiclo, null, 'estado limpo para possível reinstalação');
});

test('calcularMaterializacaoMensagens corrige desbloqueio visível, ignora auto lembrado fora da vista e mantém histerese', () => {
  const caixaLista = {esq: 0, topo: 0, largura: 390, altura: 731};
  const viewport = {largura: 390, altura: 731};
  // Msg 0 fora da vista com 420px (contain-intrinsic-size: auto lembrado) NÃO desloca as seguintes.
  // Msg 1 visível no viewport sem nossa classe mede 360px (+200px além da reserva de 160px).
  // Msg 2 em topo=1900 na conta pré-lote estava em 1700 (< 1827.5).
  const res = msgs.calcularMaterializacaoMensagens([
    {esq: 0, topo: -2000, largura: 390, altura: 420, materializada: false},
    {esq: 0, topo: 100, largura: 390, altura: 360, materializada: false},
    {esq: 0, topo: 1900, largura: 390, altura: 160, materializada: false},
    {esq: 0, topo: -1150, largura: 390, altura: 52, materializada: true},
    {esq: 0, topo: -1500, largura: 390, altura: 160, materializada: true},
  ], caixaLista, viewport);
  assert.deepEqual(res.adicionar, [1, 2], 'correção de 200px traz msg 2 para dentro de 150%, sem deriva por msg 0 fora da vista');
  assert.deepEqual(res.remover, [4], 'msg 3 fica protegida pela histerese de 160px; msg 4 sai para auto');

  // Se apenas msg 0 fora da vista tem altura lembrada > 160px, msg 2 em topo=1900 fica FORA.
  const semDeriva = msgs.calcularMaterializacaoMensagens([
    {esq: 0, topo: -2000, largura: 390, altura: 420, materializada: false},
    {esq: 0, topo: 1900, largura: 390, altura: 160, materializada: false},
  ], caixaLista, viewport);
  assert.deepEqual(semDeriva.adicionar, [], 'altura auto lembrada fora da vista não gera deriva cumulativa');
});

test('fiação: shim-boot, gerar-shim-casca e casca.html incluem o helper sem desligar content-visibility globalmente', () => {
  const shim = ler('../casca-real/shim-boot.mjs');
  const gerador = ler('../scripts/gerar-shim-casca.mjs');
  const casca = ler('../casca.html');
  assert.ok(shim.includes("from './mensagens-rolagem-shim.mjs'"), 'shim-boot importa mensagens-rolagem-shim.mjs');
  assert.ok(
    shim.includes("aplicarCorrecoesMensagensRolagem(typeof document === 'undefined' ? null : document, plataformaAtual(), registrarReal)"),
    'shim-boot liga no boot com plataformaAtual()',
  );
  assert.ok(gerador.includes("'mensagens-rolagem-shim.mjs'"), 'gerador embute mensagens-rolagem-shim.mjs');
  assert.ok(casca.includes('function aplicarCorrecoesMensagensRolagem(') && casca.includes('shim-mensagens-rolagem'),
    'casca.html embute o helper e o id do style');
  assert.ok(!casca.includes('#messages>.message:not(:last-child){content-visibility:visible'),
    'casca.html não desliga content-visibility:auto globalmente');
});

/* Lista com altura de verdade: fora da vista a mensagem ocupa 160px, ou a
   última altura vista montada, como o `contain-intrinsic-size:auto` faz. */
function listaComAlturas(/** @type {number[]} */ reais, alturaVista = 400) {
  let topo = 0;
  /** @type {any[]} */
  const filhos = [];
  const altura = (/** @type {any} */ el) => (el === filhos.at(-1) || el.classes.has(msgs.CLASSE_MENSAGEM_MATERIALIZADA)
    ? el.real : el.lembrada ?? 160);
  const total = () => filhos.reduce((soma, el) => soma + altura(el), 0);
  /** @type {any} */
  const lista = {
    clientWidth: 390, clientHeight: alturaVista, children: filhos,
    get lastElementChild() { return filhos.at(-1); },
    get scrollHeight() { return total(); },
    get scrollTop() { return topo; },
    set scrollTop(novo) { topo = Math.max(0, Math.min(novo, total() - alturaVista)); },
    getBoundingClientRect: () => ({left: 0, top: 0, width: 390, height: alturaVista}),
  };
  for (const real of reais) {
    /** @type {any} */
    const el = criarNoMensagem({left: 0, top: 0, width: 390, height: 0});
    el.real = real;
    el.casca = false;
    el.hasAttribute = () => el.casca;
    el.getBoundingClientRect = () => {
      const y = filhos.slice(0, filhos.indexOf(el)).reduce((soma, outro) => soma + altura(outro), 0) - topo;
      return {left: 0, top: y, width: 390, height: altura(el), bottom: y + altura(el)};
    };
    filhos.push(el);
  }
  /* Um quadro pintado: guarda a altura real das montadas e tira a classe. */
  const pintar = () => { for (const el of filhos) if (el.classes.delete(msgs.CLASSE_MENSAGEM_MATERIALIZADA)) el.lembrada = el.real; };
  const documento = {querySelector: (/** @type {string} */ s) => (s === '#messages' ? lista : null)};
  return {lista, filhos, documento, pintar};
}

test('com a conversa parada, as alturas reais ficam conhecidas sem mover o que está na tela', () => {
  const {lista, filhos, documento, pintar} = listaComAlturas(Array.from({length: 40}, (_v, i) => (i % 2 ? 420 : 66)));
  lista.scrollTop = 3000;
  const lida = filhos.find((el) => el.getBoundingClientRect().top >= 0);
  const antes = lida.getBoundingClientRect().top;
  let lotes = 0;
  while (msgs.aquecerAlturasDasMensagens(documento) > 0) {
    lotes += 1;
    assert.ok(Math.abs(lida.getBoundingClientRect().top - antes) <= 0.5, `lote ${lotes}: a leitura andou`);
    pintar();
  }
  assert.equal(lotes, Math.ceil(39 / msgs.LOTE_AQUECIMENTO));
  for (const el of filhos.slice(0, -1)) assert.equal(el.lembrada, el.real);
});

test('quem está no fim da conversa continua no fim, e a casca do histórico longo fica de fora', () => {
  const {lista, filhos, documento, pintar} = listaComAlturas(Array.from({length: 30}, () => 300));
  filhos[3].casca = true;
  lista.scrollTop = 1e9;
  while (msgs.aquecerAlturasDasMensagens(documento) > 0) {
    assert.equal(lista.scrollHeight - lista.scrollTop - lista.clientHeight, 0);
    pintar();
  }
  assert.equal(filhos[3].lembrada, undefined);
  assert.equal(filhos[4].lembrada, 300);
  lista.clientWidth = 500;
  assert.equal(msgs.aquecerAlturasDasMensagens(documento), msgs.LOTE_AQUECIMENTO, 'largura nova pede alturas novas');
});

test('mensagem antiga que ganha a altura real no meio da rolagem não empurra a leitura', () => {
  const {lista, filhos, documento} = listaComAlturas(Array.from({length: 60}, () => 420));
  lista.scrollTop = 4000;
  const lida = filhos.find((el) => el.getBoundingClientRect().top >= 0);
  const antes = lida.getBoundingClientRect().top;
  const {adicionadas} = msgs.materializarMensagensProximas(documento, {innerWidth: 390, innerHeight: 400});
  assert.ok(adicionadas > 3);
  assert.ok(filhos.indexOf(lida) > 0 && filhos.slice(0, filhos.indexOf(lida)).some((el) => el.classes.has(msgs.CLASSE_MENSAGEM_MATERIALIZADA)));
  assert.ok(Math.abs(lida.getBoundingClientRect().top - antes) <= 0.5, 'a leitura andou');
});
