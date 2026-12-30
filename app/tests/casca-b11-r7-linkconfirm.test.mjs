// @ts-check
/* R7 (revisão geral B.11, #81): o clique de link externo do applet do
   GeoGebra passa pelo diálogo de confirmação da Mesa e só abre no
   navegador do sistema com o "Abrir". Cadeia provada com as peças reais:
   a guarda na página do applet (`public/ggb.html`, em VM como o teste da
   ponte B.4), a ponte pai↔página (`ggb-shim.mjs`), o host do shim
   (`link-confirm-shim.mjs`, espelho do `link-confirm-host.cjs` fiel), o
   diálogo copiado (`casca-real/src/link-confirm.mjs`) e a fiação real do
   `shim-boot.mjs` (importado com invoke fake no padrão do R10, iframe
   fake com nome). Não-https nem chega ao diálogo, como no `guardPage`
   fiel: http/file/javascript não pedem confirmação e não abrem nada. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {criarConfirmacaoDeLink, ehLinkExternoHttps} from '../casca-real/link-confirm-shim.mjs';
import {GGB_ORIGEM_PAGINA, criarPonteQuadro} from '../casca-real/ggb-shim.mjs';
import {confirmOpenLink} from '../casca-real/src/link-confirm.mjs';

/** Espera as microtarefas assentarem (resposta do diálogo → responder → abrir). */
const descarregarMicrotarefas = () => new Promise((resolver) => setImmediate(resolver));

/** O `<dialog>` da Mesa fake: o `close` entra na fila, como no navegador. */
class FakeDialogLink {
  constructor() {
    this.open = false;
    this.returnValue = '';
    /** @type {Array<(evento: any) => void>} */
    this.ouvintesClose = [];
    this.filaDeClose = 0;
    /** @type {Map<string, {textContent: string, title: string}>} */
    this.campos = new Map();
  }

  /** @param {string} seletor */
  querySelector(seletor) {
    if (!this.campos.has(seletor)) this.campos.set(seletor, {textContent: '', title: ''});
    return this.campos.get(seletor);
  }

  /** @param {string} tipo @param {(evento: any) => void} ouvinte */
  addEventListener(tipo, ouvinte) {
    if (tipo === 'close' && !this.ouvintesClose.includes(ouvinte)) this.ouvintesClose.push(ouvinte);
  }

  showModal() { this.open = true; }
  /** @param {string} valor valor do botão (`ok`/`cancel`) */
  close(valor) { this.open = false; this.returnValue = valor; this.filaDeClose += 1; }
  runQueuedClose() {
    while (this.filaDeClose > 0) {
      this.filaDeClose -= 1;
      for (const ouvinte of this.ouvintesClose) ouvinte({currentTarget: this});
    }
  }
}

/** O disparo do host fake: guarda cada pergunta e entrega (ou não) ao ouvinte. */
class FakeDisparadorDeLink {
  constructor() {
    /** @type {Array<{canal: string, id: string, url: string}>} */
    this.perguntas = [];
    this.entregar = true;
    /** @type {((dado: {id: string, url: string}) => void) | null} */
    this.ateOuvinte = null;
  }

  /** @param {string} canal @param {{id: string, url: string}} dado @returns {boolean} */
  disparar(canal, dado) {
    this.perguntas.push({canal, id: dado.id, url: dado.url});
    if (this.entregar && this.ateOuvinte) this.ateOuvinte(dado);
    return this.entregar;
  }
}

/** O `openExternal` fake nomeado: só regista o que foi aberto. */
class FakeAbridorDeLink {
  constructor() {
    /** @type {string[]} */
    this.abertos = [];
  }

  /** @param {string} url */
  async abrir(url) { this.abertos.push(url); }
}

/**
 * O ouvinte do renderer como o `main.mjs` copiado (linhas 641-647):
 * pergunta ao diálogo real e responde pelo host, em qualquer desfecho.
 * @param {FakeDisparadorDeLink} disparador @param {(carga: any) => any} responder
 * @param {FakeDialogLink} dialog @param {FakeDocumentoComDialog} documento
 */
function ligarOuvinteDoRenderer(disparador, responder, dialog, documento) {
  disparador.ateOuvinte = (dado) => {
    const id = typeof dado?.id === 'string' ? dado.id : '';
    const url = typeof dado?.url === 'string' ? dado.url : '';
    if (!id || !url) return;
    const answer = (/** @type {boolean} */ ok) => responder({id, ok});
    Promise.resolve().then(() => documento.comDialogo(dialog, () => confirmOpenLink(url))).then(answer).catch(() => answer(false));
  };
}

/** O `document` mínimo do diálogo: `getElementById('link-dialog')` e mais nada. */
class FakeDocumentoComDialog {
  /** @param {FakeDialogLink} dialog */
  comDialogo(dialog, executar) {
    const anterior = /** @type {any} */ (globalThis).document;
    /** @type {any} */ (globalThis).document = {getElementById: (/** @type {string} */ id) => (id === 'link-dialog' ? dialog : null)};
    try {
      return executar();
    } finally {
      /** @type {any} */ (globalThis).document = anterior;
    }
  }
}

test('R7: só https: é link externo que pede confirmação (o isExternalLink fiel)', () => {
  assert.equal(ehLinkExternoHttps('https://exemplo.com/ajuda'), true);
  assert.equal(ehLinkExternoHttps('https://exemplo.com:8443/x?y=1'), true);
  for (const url of ['http://exemplo.com/', 'file:///etc/passwd', 'javascript:alert(1)', 'mesa-ggb://app/ggb.html', 'mailto:a@b.com', 'não é url', '']) {
    assert.equal(ehLinkExternoHttps(url), false, url);
  }
});

test('R7: não-https nunca chega ao renderer nem fica pendente', async () => {
  const disparador = new FakeDisparadorDeLink();
  const host = criarConfirmacaoDeLink({disparar: (canal, dado) => disparador.disparar(canal, dado), novoId: () => 'pedido-1'});
  for (const url of ['http://exemplo.com/', 'file:///etc/passwd', 'javascript:alert(1)']) {
    assert.equal(await host.confirmar(url), false, url);
  }
  assert.deepEqual(disparador.perguntas, [], 'nenhum pedido foi ao diálogo');
  assert.equal(host.pendentes.size, 0);
});

test('R7: sem ouvinte (janela sumiu), o pedido fecha como não na hora', async () => {
  const disparador = new FakeDisparadorDeLink();
  disparador.entregar = false;
  const host = criarConfirmacaoDeLink({disparar: (canal, dado) => disparador.disparar(canal, dado), novoId: () => 'pedido-1'});
  assert.equal(await host.confirmar('https://exemplo.com/ajuda'), false);
  assert.equal(host.pendentes.size, 0, 'sem janela não fica pedido pendurado');
});

/** Monta a cadeia real ponte → host → diálogo → abridor, como o boot monta. */
function montarCadeia() {
  const disparador = new FakeDisparadorDeLink();
  const dialog = new FakeDialogLink();
  const documento = new FakeDocumentoComDialog();
  const abridor = new FakeAbridorDeLink();
  const host = criarConfirmacaoDeLink({disparar: (canal, dado) => disparador.disparar(canal, dado), novoId: () => 'pedido-r7'});
  ligarOuvinteDoRenderer(disparador, (carga) => host.responder(carga), dialog, documento);
  const ponte = criarPonteQuadro({
    enviar: () => {},
    aoLinkDoAplet: (url) => {
      void host.confirmar(url).then((ok) => { if (ok === true) return abridor.abrir(url); return undefined; });
    },
  });
  return {ponte, host, disparador, dialog, abridor};
}

test('R7: https do applet mostra o destino no diálogo e só abre com o Abrir', async () => {
  const {ponte, disparador, dialog, abridor} = montarCadeia();
  const url = 'https://exemplo.com/ver?caso=1';
  assert.equal(ponte.receber({origem: GGB_ORIGEM_PAGINA, tipo: 'summa-ggb-link-externo', url}), true);
  await descarregarMicrotarefas();
  assert.deepEqual(disparador.perguntas, [{canal: 'onLinkConfirm', id: 'pedido-r7', url}]);
  assert.equal(dialog.open, true, 'o diálogo da Mesa abriu');
  assert.equal(dialog.querySelector('#link-host').textContent, 'exemplo.com', 'o domínio de destino aparece');
  assert.equal(dialog.querySelector('#link-path').title, url, 'o endereço inteiro fica no hover');
  assert.deepEqual(abridor.abertos, [], 'nada abre antes da resposta');
  dialog.close('ok');
  dialog.runQueuedClose();
  await descarregarMicrotarefas();
  await descarregarMicrotarefas();
  assert.deepEqual(abridor.abertos, [url], 'só o Abrir manda para o navegador');
});

test('R7: Cancelar (e Esc) não abrem nada; resposta velha é stale', async () => {
  const {ponte, host, dialog, abridor} = montarCadeia();
  ponte.receber({origem: GGB_ORIGEM_PAGINA, tipo: 'summa-ggb-link-externo', url: 'https://exemplo.com/a'});
  await descarregarMicrotarefas();
  dialog.close('cancel');
  dialog.runQueuedClose();
  await descarregarMicrotarefas();
  await descarregarMicrotarefas();
  assert.deepEqual(abridor.abertos, [], 'o "Cancelar" mantém o navegador fechado');
  assert.deepEqual(host.responder({id: 'pedido-r7', ok: true}), {ok: false, stale: true}, 'responder de novo não reabre');
  assert.deepEqual(host.responder({id: 'inexistente', ok: true}), {ok: false, stale: true});
  assert.equal(host.pendentes.size, 0);
});

test('R7: janela fechando cancela o pedido pendente como não', async () => {
  const disparador = new FakeDisparadorDeLink();
  const host = criarConfirmacaoDeLink({disparar: (canal, dado) => disparador.disparar(canal, dado), novoId: () => 'pedido-r7'});
  const pendente = host.confirmar('https://exemplo.com/a');
  host.cancelarTudo();
  assert.equal(await pendente, false);
  assert.equal(host.pendentes.size, 0);
});

test('R7: a ponte ignora mensagem de outra origem e url não-texto', () => {
  const {ponte, disparador} = montarCadeia();
  assert.equal(ponte.receber({origem: 'outra-pagina', tipo: 'summa-ggb-link-externo', url: 'https://exemplo.com/'}), false);
  assert.equal(ponte.receber({origem: GGB_ORIGEM_PAGINA, tipo: 'summa-ggb-link-externo', url: 42}), true, 'mensagem da ponte, sem pedido');
  assert.deepEqual(disparador.perguntas, [], 'nada foi perguntado ao diálogo');
});

/* ---- A guarda na página do applet, executada em VM (o bloco da ponte) ---- */

/** O documento fake da página do applet: só o clique capturado importa aqui. */
class FakeDocumentoDoAplet {
  constructor() {
    this.referrer = 'tauri://localhost/casca.html';
    /** @type {Array<{tipo: string, fn: (evento: any) => void, captura: any}>} */
    this.ouvintes = [];
  }

  /** @param {string} tipo @param {(evento: any) => void} fn @param {any} captura */
  addEventListener(tipo, fn, captura) { this.ouvintes.push({tipo, fn, captura}); }
}

/** Monta a VM da ponte do `ggb.html`: janela e documento falsos com nome. */
function montarPaginaDoAplet() {
  const html = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'ggb.html'), 'utf8');
  const inicio = html.indexOf('/* Ponte B.4');
  const fim = html.indexOf('</script>', inicio);
  assert.ok(inicio > 0 && fim > inicio, 'o bloco da ponte existe no ggb.html');
  const bloco = html.slice(html.lastIndexOf('<script>', inicio) + '<script>'.length, fim);
  /** @type {any[]} */
  const postadas = [];
  /** @type {string[]} */
  const alvosPostados = [];
  const documento = new FakeDocumentoDoAplet();
  const janelaFalsa = {
    __ggbReady: false,
    parent: {postMessage: (/** @type {any} */ msg, /** @type {string} */ alvo) => { postadas.push(msg); alvosPostados.push(alvo); }},
    addEventListener: () => {},
  };
  const contexto = vm.createContext({
    window: janelaFalsa,
    document: documento,
    location: {href: 'https://www.geogebra.org/classic?lang=pt'},
    URL, console,
    setInterval: () => 0, clearInterval: () => {},
    setTimeout, clearTimeout,
  });
  vm.runInContext(bloco, contexto);
  const clique = documento.ouvintes.find((o) => o.tipo === 'click');
  assert.ok(clique, 'a guarda registrou o clique no documento');
  return {janelaFalsa, postadas, alvosPostados, clique};
}

/** A âncora fake do clique: `closest('a[href]')` devolve a si mesma. */
class FakeAncoraDoClique {
  /** @param {string} href */
  constructor(href) { this.href = href; }
  /** @param {string} seletor */
  closest(seletor) { return seletor === 'a[href]' ? this : null; }
}

test('R7 ggb.html: window.open de https pede confirmação ao pai e nunca abre janela', () => {
  const {janelaFalsa, postadas, alvosPostados} = montarPaginaDoAplet();
  assert.equal(typeof janelaFalsa.open, 'function', 'a guarda trocou o window.open');
  assert.equal(janelaFalsa.open('https://exemplo.com/ajuda'), null);
  const pedido = postadas.at(-1);
  assert.equal(JSON.stringify({origem: pedido.origem, tipo: pedido.tipo, url: pedido.url}),
    JSON.stringify({origem: 'summa-ggb', tipo: 'summa-ggb-link-externo', url: 'https://exemplo.com/ajuda'}), 'mensagem da ponte com o endereço certo (outro realm do vm)');
  assert.equal(janelaFalsa.open('/guia'), null);
  assert.equal(postadas.at(-1).url, 'https://www.geogebra.org/guia', 'relativo resolve contra a página do applet');
  assert.ok(alvosPostados.every((alvo) => alvo === 'tauri://localhost'), 'a ponte posta só na origem explícita do pai');
});

test('R7 ggb.html: window.open não-https é negado sem pedir nada', () => {
  const {janelaFalsa, postadas} = montarPaginaDoAplet();
  for (const url of ['http://exemplo.com/', 'javascript:alert(1)', 'file:///etc/passwd']) {
    assert.equal(janelaFalsa.open(url), null, url);
  }
  assert.equal(janelaFalsa.open(), null, 'sem endereço também nega');
  assert.deepEqual(postadas.filter((m) => m.tipo === 'summa-ggb-link-externo'), [], 'nada chegou ao pai');
});

test('R7 ggb.html: clique https é interceptado; fragmento e javascript passam', () => {
  const {postadas, clique} = montarPaginaDoAplet();
  assert.equal(clique.captura, true, 'a guarda ouve na captura, antes do padrão');
  const clicar = (/** @type {any} */ alvo) => {
    const evento = {target: alvo, impedido: false, preventDefault() { this.impedido = true; }};
    clique.fn(evento);
    return evento;
  };
  const externo = clicar(new FakeAncoraDoClique('https://exemplo.com/ver'));
  assert.equal(externo.impedido, true, 'a navegação do iframe foi negada');
  assert.equal(postadas.at(-1).url, 'https://exemplo.com/ver');
  const antes = postadas.length;
  const fragmento = clicar(new FakeAncoraDoClique('https://www.geogebra.org/classic?lang=pt#secao'));
  assert.equal(fragmento.impedido, false, 'o próprio documento com #trecho passa');
  const script = clicar(new FakeAncoraDoClique('javascript:acaoInterna()'));
  assert.equal(script.impedido, false, 'esquema sem documento segue da página, como na fiel');
  assert.equal(postadas.length, antes, 'fragmento e javascript não pedem confirmação');
  const http = clicar(new FakeAncoraDoClique('http://exemplo.com/'));
  assert.equal(http.impedido, true, 'outro documento http é negado');
  assert.equal(postadas.length, antes, 'http nem pede confirmação');
});

/* ---- A fiação real do shim-boot: link do applet até o host nativo ----
   Importa o boot com invoke fake (padrão R10); o iframe do GeoGebra é o
   fake com nome abaixo e a mensagem do applet entra pelo ouvinte `message`
   que o `ggb-quadro.mjs` registrou de verdade na janela. */

/** @type {Array<[string, any]>} */
const comandosR7 = [];
/** @type {Record<string, (evento: any) => void>} */
const escutasTauriR7 = {};

globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI__ = {
  event: {
    listen: async (/** @type {string} */ canal, /** @type {(evento: any) => void} */ tratar) => {
      escutasTauriR7[canal] = tratar;
      return () => {};
    },
  },
};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    comandosR7.push([comando, args]);
    if (comando === 'casca_config') {
      return {
        dir: '/tmp/casca-teste-r7', estadoJson: null, pdf: null, medir: false,
        tutorFake: false, tutorBinario: '', capturarDisponivel: true,
        atualizadorDisponivel: false, atualizadorCheck: false, rolarCasca: false,
        ggbPack: false, ggbComando: null,
      };
    }
    if (comando === 'casca_menu_atualizar') return 6;
    return undefined;
  },
};

/** O iframe fake do quadro GeoGebra: estilo em objeto e janela do filho gravada. */
class FakeQuadroIframe {
  constructor() {
    this.id = '';
    this.title = '';
    this.src = '';
    /** @type {Record<string, string>} */
    this.style = {};
    /** @type {Array<{tipo: string, fn: () => void}>} */
    this.ouvintesQuadro = [];
    /** @type {any[]} */
    this.postadasAoAplet = [];
    this.contentWindow = {postMessage: (/** @type {any} */ msg) => this.postadasAoAplet.push(msg)};
  }

  /** @param {string} tipo @param {() => void} fn */
  addEventListener(tipo, fn) { this.ouvintesQuadro.push({tipo, fn}); }
  getBoundingClientRect() { return {x: 0, y: 0, width: 800, height: 600}; }
}

/** O `document` fake da casca: cria o iframe do quadro e serve o `#link-dialog`. */
class FakeDocumentoCasca {
  /** @param {FakeDialogLink} dialog */
  constructor(dialog) {
    this.dialog = dialog;
    /** @type {FakeQuadroIframe[]} */
    this.quadrosCriados = [];
    const anexar = () => {};
    this.body = {appendChild: anexar};
    this.documentElement = {appendChild: anexar};
  }

  /** @param {string} tag */
  createElement(tag) {
    assert.equal(tag, 'iframe');
    const quadro = new FakeQuadroIframe();
    this.quadrosCriados.push(quadro);
    return quadro;
  }

  /** @param {string} id */
  getElementById(id) { return id === 'link-dialog' ? this.dialog : null; }

  querySelector() { return null; }
}

await import('../casca-real/shim-boot.mjs');
const deskR7 = globalThis.window.desk;

/** @type {Array<{tipo: string, fn: (evento: any) => void}>} */
const ouvintesJanelaR7 = [];
globalThis.addEventListener = (/** @type {string} */ tipo, /** @type {(evento: any) => void} */ fn) => {
  ouvintesJanelaR7.push({tipo, fn});
};
globalThis.removeEventListener = () => {};

const dialogR7 = new FakeDialogLink();
const documentoR7 = new FakeDocumentoCasca(dialogR7);

/** Os pedidos que chegaram ao comando Rust de confirmação e abertura. */
function pedidosR7() {
  return comandosR7.filter(([comando]) => comando === 'casca_abrir_externo').map(([, args]) => args);
}

/** Posta a mensagem do applet na janela, como a página do `ggb.html` postaria. */
async function mostrarQuadroEPostarLink(/** @type {string} */ url) {
  const anterior = /** @type {any} */ (globalThis).document;
  /** @type {any} */ (globalThis).document = documentoR7;
  try {
    await deskR7.ggbShow({visible: true, rect: {x: 0, y: 0, width: 800, height: 600}});
    const quadro = documentoR7.quadrosCriados.at(-1);
    assert.ok(quadro, 'o iframe do quadro foi criado pelo ggbShow real');
    const dado = {origem: GGB_ORIGEM_PAGINA, tipo: 'summa-ggb-link-externo', url};
    for (const ouvinte of ouvintesJanelaR7.filter((o) => o.tipo === 'message')) {
      ouvinte.fn({origin: 'mesa-ggb://app', source: quadro.contentWindow, data: dado});
    }
  } finally {
    if (anterior === undefined) delete /** @type {any} */ (globalThis).document;
    else /** @type {any} */ (globalThis).document = anterior;
  }
}

test('R7 boot: HTTPS do applet pede confirmação nativa até para destino conhecido', async () => {
  const url = 'https://opencode.ai/v2/docs/';
  await mostrarQuadroEPostarLink(url);
  await descarregarMicrotarefas();
  assert.deepEqual(pedidosR7(), [{url, applet: true}]);
  assert.equal(dialogR7.open, false, 'não abre um segundo diálogo no renderer');
});

test('R7 boot: HTTP do applet nem pede confirmação nativa', async () => {
  const pedidosAntes = pedidosR7().length;
  await mostrarQuadroEPostarLink('http://exemplo.com/sem-confirmacao');
  await descarregarMicrotarefas();
  assert.equal(pedidosR7().length, pedidosAntes);
});
