// @ts-check
/* Fakes nomeados do GGB-01: a página do applet e o DOM mínimo do quadro,
   para o teste do kind `geogebra-shot` exercitar o shim-boot e o
   `ggb-quadro` reais sem GUI. Os dataURLs são sintéticos e distintos por
   caminho (vista inteira x canvas) para o teste dizer qual deles vazou. */

export const VISTA_DATA_URL = 'data:image/png;base64,VISTA-GGB01';
export const CANVAS_DATA_URL = 'data:image/png;base64,CANVAS-GGB01';

/** A página do applet: responde estado/resumo/comando/captura pela ponte. */
export class PaginaGgbShotFake {
  constructor() {
    /** @type {string[]} */
    this.comandos = [];
  }
  /** @param {Record<string, any>} mensagem @returns {Record<string, any> | null} */
  atender(mensagem) {
    if (mensagem.origem !== 'summa-ggb-pai') return null;
    this.comandos.push(mensagem.comando);
    const responder = (/** @type {any} */ resultado) => ({
      origem: 'summa-ggb', tipo: 'summa-ggb-resposta', id: mensagem.id, ok: true, resultado,
    });
    switch (mensagem.comando) {
      case 'estado': return responder({pronto: true});
      case 'resumo': return responder({objects: [], count: 0});
      case 'comando': return responder(true);
      case 'captura': return responder({dataUrl: CANVAS_DATA_URL});
      default: return responder(null);
    }
  }
}

/** O documento e a janela mínimos para o iframe do quadro nascer em Node. */
export class QuadroGgbShotFake {
  constructor() {
    this.pagina = new PaginaGgbShotFake();
    /** @type {Set<(evento: any) => void>} */
    this.ouvintesMensagem = new Set();
    /** @type {((evento: any) => void) | null} */
    this.handlerLoad = null;
    this.retangulo = {x: 600, y: 120, width: 1192, height: 763};
    this.conteudo = {
      /** @param {Record<string, any>} mensagem */
      postMessage: (mensagem) => {
        const resposta = this.pagina.atender(mensagem);
        if (resposta) this.difundirMensagem(resposta);
      },
    };
    const self = this;
    this.iframe = {
      id: '', title: '', src: '', style: {}, contentWindow: self.conteudo,
      /** @param {string} _tipo @param {(evento: any) => void} fn */
      addEventListener: (_tipo, fn) => { self.handlerLoad = fn; },
      getBoundingClientRect: () => ({...self.retangulo, top: self.retangulo.y, left: self.retangulo.x}),
    };
    this.documento = {
      /** @param {string} tag */
      createElement: (tag) => tag === 'iframe' ? self.iframe : {
        style: {}, children: [],
        setAttribute: () => {}, addEventListener: () => {},
        appendChild: () => {}, remove: () => {},
      },
      addEventListener: () => {},
      querySelectorAll: () => [],
      getElementById: () => null,
      body: {appendChild: () => {}, classList: {add: () => {}, remove: () => {}}},
      documentElement: {
        appendChild: () => {},
        classList: {add: () => {}, remove: () => {}},
        style: {setProperty: () => {}},
      },
      querySelector: () => null,
    };
  }
  /** @param {any} dados */
  difundirMensagem(dados) {
    for (const fn of this.ouvintesMensagem) fn({data: dados, source: this.conteudo, origin: 'mesa-ggb://app'});
  }
  /** Instala documento/janela fake nos globais que o quadro lê. */
  instalar() {
    globalThis.document = this.documento;
    globalThis.innerHeight = this.retangulo.height;
    globalThis.addEventListener = (/** @type {string} */ tipo, /** @type {(evento: any) => void} */ fn) => {
      if (tipo === 'message') this.ouvintesMensagem.add(fn);
    };
  }
  /** Dispara o load do documento e o aviso de pronto da página. */
  carregarEPronto() {
    this.handlerLoad?.({});
    this.difundirMensagem({origem: 'summa-ggb', tipo: 'summa-ggb-pronto'});
  }
}
