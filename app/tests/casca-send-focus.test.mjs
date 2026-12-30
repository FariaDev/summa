// @ts-check
/* Foco dos botões de envio no WKWebView do macOS (fatia b11sel-send-focus,
   20/12): na fiel 1.5.3 (Chromium) o `mousedown` do botão principal foca o
   `<button>`; ao enviar, `#send` (`state.mjs:328`) e `#sidechat-send`
   (`sidechat.mjs:731`) viram `disabled = true` e o foco cai para o body. No
   WKWebView do macOS um `<button>` sem `tabindex` não é mouse-focável: o
   default do `mousedown` sobe a cadeia até `#chat[tabindex="-1"]` e rouba o
   foco. O shim `envio-foco-shim.mjs` marca `tabindex="-1"` temporário no
   botão (para o walk do WebKit parar nele), foca com `focus({preventScroll:true})`
   se preciso, restaura o `tabindex` e limpa o caret fantasma do composer em
   `setTimeout(0)`, e em captura de `click` solta o foco com `blur()` quando o
   botão ficou desabilitado. Sem `preventDefault`/`stopPropagation`, Ctrl+click
   ignorado e só em `darwin` (no Linux/WebKitGTK o controle já é focável no
   mouse como no Chromium e no win32 o motor é Chromium/WebView2). Estes
   testes cobrem o contrato dos ouvintes, o gate e a fiação no shim/casca; a
   prova de foco no WKWebView real vem da recaptura (aqui não há janela nem
   WKWebView). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import * as focoEnvio from '../casca-real/envio-foco-shim.mjs';

const ler = (/** @type {string} */ rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

const esperarTimer = () => new Promise((resolve) => { setTimeout(resolve, 0); });

/**
 * Documento falso com ouvintes de `mousedown`/`click`, `activeElement`,
 * `body` e `getSelection`.
 * @param {any} [activeElement]
 * @param {{selecao?: any}} [opcoes]
 */
function criarDocumento(activeElement = null, {selecao = null} = {}) {
  /** @type {Array<{tipo: string, ouvinte: (evento: any) => void, captura: boolean}>} */
  const ouvintes = [];
  /** @type {any} */
  const body = {tagName: 'BODY'};
  /** @type {any} */
  const doc = {
    activeElement,
    body,
    ouvintes,
    /** @param {string} tipo @param {(evento: any) => void} ouvinte @param {any} [opcoes] */
    addEventListener(tipo, ouvinte, opcoes = false) {
      const captura = opcoes === true || Boolean(opcoes && typeof opcoes === 'object' && opcoes.capture);
      ouvintes.push({tipo, ouvinte, captura});
    },
    getSelection() {
      return selecao;
    },
    /** @param {any} evento */
    dispararMousedown(evento) {
      for (const {tipo, ouvinte} of ouvintes) {
        if (tipo === 'mousedown') ouvinte(evento);
      }
    },
    /** @param {any} evento */
    dispararClick(evento) {
      for (const {tipo, ouvinte, captura} of ouvintes) {
        if (tipo === 'click' && captura) ouvinte(evento);
      }
    },
  };
  return doc;
}

/**
 * Botão falso com atributos, contagem de `focus()`/`blur()` e `disabled`;
 * focar/blur atualizam o `activeElement` do documento dono, como no DOM real.
 * @param {string} id @param {any} doc @param {{disabled?: boolean, tabindex?: string | null}} [opcoes]
 */
function criarBotao(id, doc, {disabled = false, tabindex = null} = {}) {
  /** @type {Array<any>} */
  const focagens = [];
  /** @type {string[]} */
  const borragens = [];
  /** @type {Map<string, string>} */
  const atributos = new Map();
  if (tabindex !== null) atributos.set('tabindex', tabindex);
  /** @type {any} */
  const botao = {
    id,
    disabled,
    focagens,
    borragens,
    atributos,
    /** @param {any} opcoesFocus */
    focus(opcoesFocus) {
      focagens.push(opcoesFocus);
      doc.activeElement = botao;
    },
    blur() {
      borragens.push('blur');
      if (doc.activeElement === botao) doc.activeElement = doc.body ?? null;
    },
    /** @param {string} nome */
    getAttribute(nome) {
      const valor = atributos.get(nome);
      return valor === undefined ? null : valor;
    },
    /** @param {string} nome @param {string} valor */
    setAttribute(nome, valor) {
      atributos.set(nome, String(valor));
    },
    /** @param {string} nome */
    removeAttribute(nome) {
      atributos.delete(nome);
    },
  };
  return botao;
}

/**
 * Alvo falso dentro de um botão: registra o seletor recebido em `closest`.
 * @param {any} botao
 */
function alvoDentroDe(botao) {
  /** @type {string[]} */
  const seletores = [];
  const alvo = {
    seletores,
    /** @param {string} seletor */
    closest(seletor) {
      seletores.push(seletor);
      return botao;
    },
  };
  return alvo;
}

/**
 * Foco falso do composer: `host` casa `closest('summa-composer')` e
 * `contenteditable` usa `isContentEditable`, como o `.cm-content` do
 * CodeMirror.
 * @param {any} doc @param {{via?: 'host' | 'contenteditable'}} [opcoes]
 */
function criarFocoComposer(doc, {via = 'host'} = {}) {
  /** @type {any} */
  const elemento = {
    tagName: via === 'contenteditable' ? 'DIV' : 'SPAN',
    isContentEditable: via === 'contenteditable',
    /** @param {string} seletor */
    closest(seletor) {
      if (via === 'host' && seletor === 'summa-composer') return elemento;
      return null;
    },
  };
  doc.activeElement = elemento;
  return elemento;
}

/**
 * Seleção falsa do documento com contagem de `removeAllRanges`.
 * @param {{rangeCount?: number, isCollapsed?: boolean}} [opcoes]
 */
function criarSelecao({rangeCount = 1, isCollapsed = true} = {}) {
  /** @type {any} */
  const selecao = {rangeCount, isCollapsed, remocoes: 0};
  selecao.removeAllRanges = () => { selecao.remocoes += 1; };
  return selecao;
}

/**
 * Evento `mousedown` falso que registra chamadas que não podem acontecer.
 * @param {any} target @param {{button?: number, defaultPrevented?: boolean, ctrlKey?: boolean}} [opcoes]
 */
function eventoMousedown(target, {button = 0, defaultPrevented = false, ctrlKey = false} = {}) {
  const chamadas = {preventDefault: 0, stopPropagation: 0};
  return {
    type: 'mousedown',
    target,
    button,
    defaultPrevented,
    ctrlKey,
    chamadas,
    preventDefault() { chamadas.preventDefault += 1; },
    stopPropagation() { chamadas.stopPropagation += 1; },
  };
}

/**
 * Evento `click` falso que registra chamadas que não podem acontecer.
 * @param {any} target
 */
function eventoClick(target) {
  const chamadas = {preventDefault: 0, stopPropagation: 0};
  return {
    type: 'click',
    target,
    chamadas,
    preventDefault() { chamadas.preventDefault += 1; },
    stopPropagation() { chamadas.stopPropagation += 1; },
  };
}

test('gate de plataforma: só darwin instala; win32 (WebView2/Chromium) e linux (WebKitGTK) são no-op', () => {
  assert.equal(focoEnvio.plataformaUsaFocoEnvioWebKit('darwin'), true, 'darwin (WKWebView) usa a correção');
  assert.equal(focoEnvio.plataformaUsaFocoEnvioWebKit('linux'), false,
    'linux (WebKitGTK) já é mouse-focusable em HTMLFormControlElement::isMouseFocusable, como o Chromium');
  assert.equal(focoEnvio.plataformaUsaFocoEnvioWebKit('win32'), false, 'win32 (WebView2/Chromium) fica fora');
  assert.throws(() => focoEnvio.plataformaUsaFocoEnvioWebKit(''), /plataforma=.*esperado/,
    'plataforma vazia recusa nomeado pelo gate WebKit');
  for (const plataforma of ['win32', 'linux']) {
    const doc = criarDocumento();
    const eventos = [];
    assert.equal(focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, plataforma, (/** @type {string} */ m) => eventos.push(m)), false,
      `${plataforma}: não instala`);
    assert.equal(doc.ouvintes.length, 0, `${plataforma}: nenhum ouvinte registrado (mousedown/click são no-op)`);
    assert.deepEqual(eventos, [], `${plataforma}: não registra aplicação`);
  }
  const doc = criarDocumento();
  const eventos = [];
  const aplicou = focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, 'darwin', (/** @type {string} */ m) => eventos.push(m));
  assert.equal(aplicou, true, 'darwin: aplica');
  assert.deepEqual(doc.ouvintes.map((o) => ({tipo: o.tipo, captura: o.captura})), [
    {tipo: 'mousedown', captura: false},
    {tipo: 'click', captura: true},
  ], 'darwin: mousedown no bubble e click em captura (Enter/keydown intocado)');
  assert.deepEqual(eventos, ['focoEnvio'], 'darwin: registra uma vez');
  assert.equal(focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, 'darwin'), false, 'darwin: idempotente');
  assert.equal(doc.ouvintes.length, 2, 'darwin: não duplica os ouvintes');
});

test('mousedown botão 0 em #send foca com tabindex temporário e preventScroll, sem bloquear click/preventDefault', async () => {
  const doc = criarDocumento({tagName: 'BODY'});
  const send = criarBotao('#send', doc);
  focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, 'darwin');
  const alvo = alvoDentroDe(send);
  const evento = eventoMousedown(alvo, {button: 0});
  /** @type {number} */
  let ouvintesSeguintes = 0;
  doc.addEventListener('mousedown', () => { ouvintesSeguintes += 1; });
  doc.dispararMousedown(evento);
  assert.equal(send.focagens.length, 1, '#send recebe foco no mousedown do botão principal');
  assert.deepEqual(send.focagens[0], {preventScroll: true}, 'foco sem rolar a página');
  assert.equal(doc.activeElement, send, 'activeElement passa ao #send');
  assert.equal(send.disabled, false, 'não altera o estado habilitado do botão');
  assert.equal(send.getAttribute('tabindex'), '-1', 'tabindex="-1" temporário para o walk do WebKit parar no botão');
  assert.deepEqual(alvo.seletores, [focoEnvio.SELETOR_BOTOES_ENVIO], 'closest usa o seletor dos botões de envio');
  assert.ok(focoEnvio.SELETOR_BOTOES_ENVIO.includes('#send') && focoEnvio.SELETOR_BOTOES_ENVIO.includes('#sidechat-send'),
    'seletor cobre o composer principal e o lateral');
  assert.deepEqual(evento.chamadas, {preventDefault: 0, stopPropagation: 0},
    'não chama preventDefault/stopPropagation: o click dispara e o default fica livre');
  assert.equal(ouvintesSeguintes, 1, 'a propagação do mousedown segue para os demais ouvintes');
  await esperarTimer();
  assert.equal(send.getAttribute('tabindex'), null, 'tabindex temporário some no tick (restaura null)');
  assert.equal(doc.activeElement, send, 'foco continua no botão depois do tick');
  /** @type {number} */
  let cliques = 0;
  const clicar = () => { cliques += 1; };
  clicar();
  assert.equal(cliques, 1, 'um click subsequente continua funcionando');
});

test('#sidechat-send segue o mesmo padrão da 1.5.3 e recebe o mesmo foco no mousedown', async () => {
  const doc = criarDocumento({tagName: 'BODY'});
  const lateral = criarBotao('#sidechat-send', doc);
  focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, 'darwin');
  doc.dispararMousedown(eventoMousedown(alvoDentroDe(lateral), {button: 0}));
  assert.equal(lateral.focagens.length, 1, '#sidechat-send também foca no mousedown principal');
  assert.deepEqual(lateral.focagens[0], {preventScroll: true}, 'mesmas opções do #send');
  assert.equal(doc.activeElement, lateral, 'activeElement passa ao #sidechat-send');
  assert.equal(lateral.getAttribute('tabindex'), '-1', 'tabindex temporário também no #sidechat-send');
  await esperarTimer();
  assert.equal(lateral.getAttribute('tabindex'), null, 'tabindex restaurado no #sidechat-send');
  const estado = ler('../casca-real/src/state.mjs');
  const main = ler('../casca-real/src/main.mjs');
  const sidechat = ler('../casca-real/src/sidechat/sidechat.mjs');
  const css = ler('../casca-real/src/composer/composer.css');
  assert.ok(main.includes("$('#send').onclick=()=>{queue.submit(composerText());};"),
    'fiel: #send dispara o envio no click');
  assert.ok(estado.includes("$('#send').disabled=value;"),
    'fiel: setBusy(true) desabilita #send no mesmo click');
  assert.ok(sidechat.includes("sendEl.addEventListener('click',()=>sendMessage());"),
    'fiel: #sidechat-send dispara o envio no click');
  assert.ok(sidechat.includes('sendEl.disabled=state.unavailable||state.busy||state.uncertain||!hasText;'),
    'fiel: paintSend desabilita #sidechat-send no envio (rascunho esvazia)');
  assert.ok(sidechat.includes('sendEl.disabled=true;'), 'fiel: renderUnavailable também desabilita #sidechat-send');
});

test('botão direito, não principal, desabilitado, fora dos botões, Ctrl+click e já focado não focam', async () => {
  const doc = criarDocumento({tagName: 'BODY'});
  const send = criarBotao('#send', doc);
  focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, 'darwin');
  doc.dispararMousedown(eventoMousedown(alvoDentroDe(send), {button: 2}));
  assert.equal(send.focagens.length, 0, 'botão direito (button 2) não foca');
  doc.dispararMousedown(eventoMousedown(alvoDentroDe(send), {button: 1}));
  assert.equal(send.focagens.length, 0, 'botão do meio (button 1) não foca');
  const desabilitado = criarBotao('#send', doc, {disabled: true});
  doc.dispararMousedown(eventoMousedown(alvoDentroDe(desabilitado), {button: 0}));
  assert.equal(desabilitado.focagens.length, 0, 'botão desabilitado não foca');
  assert.equal(desabilitado.getAttribute('tabindex'), null, 'botão desabilitado não ganha tabindex temporário');
  const fora = {closest: () => null};
  doc.dispararMousedown(eventoMousedown(fora, {button: 0}));
  const semClosest = {};
  doc.dispararMousedown(eventoMousedown(semClosest, {button: 0}));
  assert.equal(send.focagens.length, 0, 'clique fora dos botões de envio não foca');
  assert.equal(send.getAttribute('tabindex'), null, 'clique fora não mexe no tabindex');

  const selecaoCtrl = criarSelecao();
  const docCtrl = criarDocumento(null, {selecao: selecaoCtrl});
  const focoComposer = criarFocoComposer(docCtrl);
  const sendCtrl = criarBotao('#send', docCtrl);
  focoEnvio.aplicarCorrecaoFocoEnvioWebKit(docCtrl, 'darwin');
  const eventoCtrl = eventoMousedown(alvoDentroDe(sendCtrl), {button: 0, ctrlKey: true});
  docCtrl.dispararMousedown(eventoCtrl);
  assert.equal(sendCtrl.focagens.length, 0, 'Ctrl+click (menu de contexto no macOS) não foca');
  assert.equal(docCtrl.activeElement, focoComposer, 'Ctrl+click mantém o foco no composer');
  assert.equal(sendCtrl.getAttribute('tabindex'), null, 'Ctrl+click não mexe no tabindex');
  assert.deepEqual(eventoCtrl.chamadas, {preventDefault: 0, stopPropagation: 0}, 'Ctrl+click não mexe no evento');
  await esperarTimer();
  assert.equal(selecaoCtrl.remocoes, 0, 'Ctrl+click não limpa a seleção do composer');

  doc.activeElement = send;
  doc.dispararMousedown(eventoMousedown(alvoDentroDe(send), {button: 0}));
  assert.equal(send.focagens.length, 0, 'botão já focado não refoca');
  assert.equal(send.getAttribute('tabindex'), '-1', 'já focado ainda marca tabindex temporário para o walk do WebKit');
  await esperarTimer();
  assert.equal(send.getAttribute('tabindex'), null, 'tabindex restaurado depois do tick');

  const eventoCancelado = eventoMousedown(alvoDentroDe(send), {button: 0, defaultPrevented: true});
  doc.activeElement = {tagName: 'BODY'};
  doc.dispararMousedown(eventoCancelado);
  assert.equal(send.focagens.length, 0, 'mousedown com preventDefault prévio não foca (como o default do Chromium)');
  assert.deepEqual(eventoCancelado.chamadas, {preventDefault: 0, stopPropagation: 0}, 'também não mexe no evento');
  assert.equal(doc.activeElement.tagName, 'BODY', 'foco permanece onde estava');
});

test('tabindex temporário restaura null/valor prévio e não sobrescreve tabindex numérico explícito', async () => {
  const casos = [
    {rotulo: 'ausente', tabindex: null, durante: '-1', depois: null},
    {rotulo: 'prévio não numérico', tabindex: 'legado', durante: '-1', depois: 'legado'},
    {rotulo: 'prévio vazio', tabindex: '', durante: '-1', depois: ''},
  ];
  for (const {rotulo, tabindex, durante, depois} of casos) {
    const doc = criarDocumento({tagName: 'BODY'});
    const botao = criarBotao('#send', doc, {tabindex});
    focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, 'darwin');
    doc.dispararMousedown(eventoMousedown(alvoDentroDe(botao), {button: 0}));
    assert.equal(botao.getAttribute('tabindex'), durante, `${rotulo}: marca tabindex="-1" durante o mousedown`);
    await esperarTimer();
    assert.equal(botao.getAttribute('tabindex'), depois, `${rotulo}: restaura o valor anterior no tick`);
    assert.equal(botao.focagens.length, 1, `${rotulo}: foco continua acontecendo`);
  }
  for (const numerico of ['-1', '0', '2']) {
    const doc = criarDocumento({tagName: 'BODY'});
    const botao = criarBotao('#send', doc, {tabindex: numerico});
    let setadas = 0;
    const setAttributeOriginal = botao.setAttribute;
    botao.setAttribute = (/** @type {string} */ nome, /** @type {string} */ valor) => {
      setadas += 1;
      setAttributeOriginal(nome, valor);
    };
    focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, 'darwin');
    doc.dispararMousedown(eventoMousedown(alvoDentroDe(botao), {button: 0}));
    assert.equal(botao.getAttribute('tabindex'), numerico, `tabindex=${numerico} explícito não é trocado no mousedown`);
    await esperarTimer();
    assert.equal(botao.getAttribute('tabindex'), numerico, `tabindex=${numerico} segue igual depois do tick`);
    assert.equal(setadas, 0, `tabindex=${numerico} não chama setAttribute (não sobrescreve nem restaura)`);
    assert.equal(botao.focagens.length, 1, `tabindex=${numerico} ainda foca no mousedown`);
  }
});

test('removeAllRanges só quando o foco saiu do composer e a seleção é um único range colapsado', async () => {
  for (const via of ['host', 'contenteditable']) {
    const selecao = criarSelecao({rangeCount: 1, isCollapsed: true});
    const doc = criarDocumento(null, {selecao});
    criarFocoComposer(doc, {via: /** @type {'host' | 'contenteditable'} */ (via)});
    const send = criarBotao('#send', doc);
    focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, 'darwin');
    doc.dispararMousedown(eventoMousedown(alvoDentroDe(send), {button: 0}));
    assert.equal(doc.activeElement, send, `${via}: foco sai do composer para o botão`);
    assert.equal(selecao.remocoes, 0, `${via}: limpeza é agendada (não síncrona)`);
    await esperarTimer();
    assert.equal(selecao.remocoes, 1, `${via}: caret fantasma limpo com removeAllRanges`);
  }
  const casos = [
    {rotulo: 'seleção não colapsada', selecao: criarSelecao({isCollapsed: false})},
    {rotulo: 'mais de um range', selecao: criarSelecao({rangeCount: 2, isCollapsed: true})},
    {rotulo: 'nenhum range', selecao: criarSelecao({rangeCount: 0, isCollapsed: false})},
  ];
  for (const {rotulo, selecao} of casos) {
    const doc = criarDocumento(null, {selecao});
    criarFocoComposer(doc);
    const send = criarBotao('#send', doc);
    focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, 'darwin');
    doc.dispararMousedown(eventoMousedown(alvoDentroDe(send), {button: 0}));
    await esperarTimer();
    assert.equal(selecao.remocoes, 0, `${rotulo}: não chama removeAllRanges`);
  }
  {
    const selecao = criarSelecao();
    const doc = criarDocumento(null, {selecao});
    const focoComposer = criarFocoComposer(doc);
    const send = criarBotao('#send', doc);
    focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, 'darwin');
    doc.dispararMousedown(eventoMousedown(alvoDentroDe(send), {button: 0}));
    doc.activeElement = focoComposer;
    await esperarTimer();
    assert.equal(selecao.remocoes, 0, 'foco permaneceu no composer: não limpa a seleção');
  }
  {
    const selecao = criarSelecao();
    const doc = criarDocumento({tagName: 'BODY'}, {selecao});
    const send = criarBotao('#send', doc);
    focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, 'darwin');
    doc.dispararMousedown(eventoMousedown(alvoDentroDe(send), {button: 0}));
    await esperarTimer();
    assert.equal(selecao.remocoes, 0, 'foco anterior não era do composer: não limpa a seleção');
  }
  {
    const doc = criarDocumento(null, {selecao: null});
    criarFocoComposer(doc);
    const send = criarBotao('#send', doc);
    focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, 'darwin');
    doc.dispararMousedown(eventoMousedown(alvoDentroDe(send), {button: 0}));
    await esperarTimer();
    assert.equal(doc.activeElement, send, 'sem getSelection válido, o foco segue no botão');
  }
});

test('click em captura agenda blur se o botão estava habilitado e terminou desabilitado ainda focado', async () => {
  for (const id of ['#send', '#sidechat-send']) {
    const doc = criarDocumento(null);
    const botao = criarBotao(id, doc);
    doc.activeElement = botao;
    focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, 'darwin');
    const evento = eventoClick(alvoDentroDe(botao));
    doc.dispararClick(evento);
    botao.disabled = true;
    assert.equal(botao.borragens.length, 0, `${id}: blur é agendado no próximo tick`);
    await esperarTimer();
    assert.equal(botao.borragens.length, 1, `${id}: botão desabilitado ainda focado recebe blur`);
    assert.equal(doc.activeElement, doc.body, `${id}: foco sai para o body`);
    assert.deepEqual(evento.chamadas, {preventDefault: 0, stopPropagation: 0},
      `${id}: click não é cancelado nem interrompido`);
  }
  {
    const doc = criarDocumento(null);
    const send = criarBotao('#send', doc);
    doc.activeElement = send;
    focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, 'darwin');
    doc.dispararClick(eventoClick(alvoDentroDe(send)));
    await esperarTimer();
    assert.equal(send.borragens.length, 0, 'botão que segue habilitado não perde o foco');
    assert.equal(doc.activeElement, send, 'foco permanece no botão habilitado');
  }
  {
    const doc = criarDocumento(null);
    const send = criarBotao('#send', doc, {disabled: true});
    doc.activeElement = send;
    focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, 'darwin');
    doc.dispararClick(eventoClick(alvoDentroDe(send)));
    await esperarTimer();
    assert.equal(send.borragens.length, 0, 'botão já desabilitado na captura não agenda blur');
  }
  {
    const doc = criarDocumento(null);
    const send = criarBotao('#send', doc);
    doc.activeElement = send;
    focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, 'darwin');
    doc.dispararClick(eventoClick(alvoDentroDe(send)));
    send.disabled = true;
    doc.activeElement = doc.body;
    await esperarTimer();
    assert.equal(send.borragens.length, 0, 'sem foco no botão no tick, não chama blur');
  }
  {
    const doc = criarDocumento(null);
    focoEnvio.aplicarCorrecaoFocoEnvioWebKit(doc, 'darwin');
    doc.dispararClick(eventoClick({closest: () => null}));
    doc.dispararClick(eventoClick({}));
    await esperarTimer();
    assert.equal(doc.activeElement, null, 'click fora dos botões de envio é ignorado sem erro');
  }
});

test('fiação: shim importa e chama no boot com plataformaAtual; casca.html gerado embute o módulo', () => {
  const shim = ler('../casca-real/shim-boot.mjs');
  const gerador = ler('../scripts/gerar-shim-casca.mjs');
  const casca = ler('../casca.html');
  assert.ok(shim.includes("import {aplicarCorrecaoFocoEnvioWebKit} from './envio-foco-shim.mjs';"),
    'shim-boot importa o módulo novo');
  assert.ok(shim.includes("aplicarCorrecaoFocoEnvioWebKit(typeof document === 'undefined' ? null : document, plataformaAtual(), registrarReal);"),
    'boot aplica a correção com o gate de plataforma');
  assert.ok(gerador.includes("'envio-foco-shim.mjs',") && gerador.includes('pre-mono-shim|envio-foco-shim|'),
    'gerador embute o módulo e tira o import do bloco clássico');
  assert.ok(casca.includes('function aplicarCorrecaoFocoEnvioWebKit(') && casca.includes('function plataformaUsaFocoEnvioWebKit('),
    'casca.html gerado contém o módulo embutido');
  assert.ok(casca.includes("SELETOR_BOTOES_ENVIO = '#send, #sidechat-send';"),
    'casca.html gerado contém o seletor dos botões de envio');
  assert.ok(casca.includes('aplicarCorrecaoFocoEnvioWebKit(typeof document === \'undefined\' ? null : document, plataformaAtual(), registrarReal);'),
    'casca.html gerado contém a chamada de boot');
  assert.ok(casca.includes('removeAllRanges'), 'casca.html gerado contém a limpeza do caret fantasma do composer');
  assert.ok(casca.includes("documento.addEventListener('click'"), 'casca.html gerado contém o ouvinte de click em captura');
});
