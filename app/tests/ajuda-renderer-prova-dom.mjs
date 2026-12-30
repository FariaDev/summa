// @ts-check
/* DOM mínimo + ganchos de import para exercitar módulos reais do renderer
   (`casca-real/src/**`, cópia fiel) no `node --test`, sem abrir app nem
   tocar dados reais. O renderer importa dependências por
   `../node_modules/...` (o Vite resolve em casca-real; no Node vira hook de
   resolução para o node_modules do tauri). Também instala os globais que os
   módulos leem na avaliação (document/window/navigator/localStorage) e
   devolve o documento falso para os testes inspecionarem textos montados. */
import module from 'node:module';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const NODE_MODULES = path.join(RAIZ, 'node_modules');

/** @param {string} recurso @param {any} contexto */
function destinoNodeModules(recurso, contexto) {
  if (recurso.includes('node_modules/') && contexto.parentURL && contexto.parentURL.includes('/casca-real/')) {
    const resto = recurso.slice(recurso.indexOf('node_modules/') + 'node_modules/'.length);
    return {url: pathToFileURL(path.join(NODE_MODULES, resto)).href, shortCircuit: true};
  }
  return null;
}

let ganchoRegistrado = false;
/** Registra o gancho de resolução uma vez por processo (registerHooks no Node
 * novo; loader `register` como reserva). @param {string} [urlLoader] */
export function registrarGanchoNodeModules(urlLoader) {
  if (ganchoRegistrado) return;
  ganchoRegistrado = true;
  if (typeof /** @type {any} */ (module).registerHooks === 'function') {
    /** @type {any} */ (module).registerHooks({
      resolve(recurso, contexto, proximo) {
        return destinoNodeModules(recurso, contexto) || proximo(recurso, contexto);
      },
    });
    return;
  }
  const url = urlLoader || new URL('./apoio-loader-casca-node-modules.mjs', import.meta.url).href;
  /** @type {any} */ (module).register(url);
}

/** @param {string} nome */
function camelParaKebab(nome) {
  return nome.replace(/[A-Z]/g, (letra) => `-${letra.toLowerCase()}`);
}

class NoFalso {
  /** @param {number} nodeType @param {string} nodeName */
  constructor(nodeType, nodeName) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    /** @type {NoFalso[]} */
    this.childNodes = [];
    /** @type {NoFalso | null} */
    this.parentNode = null;
    this._attrs = new Map();
    this._listeners = new Map();
    this._conectado = false;
    this._valorTexto = '';
  }
  get tagName() { return this.nodeName; }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get childElementCount() { return this.children.length; }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get firstElementChild() { return this.children[0] || null; }
  get nextSibling() { const irmaos = this.parentNode?.childNodes || []; return irmaos[irmaos.indexOf(this) + 1] || null; }
  get isConnected() { let n = this; while (n) { if (n._conectado) return true; n = n.parentNode; } return false; }
  get ownerDocument() { return globalThis.document; }
  /** @param {NoFalso} filho */
  _soltar(filho) {
    const indice = this.childNodes.indexOf(filho);
    if (indice >= 0) this.childNodes.splice(indice, 1);
    filho.parentNode = null;
  }
  /** @param {any} valor */
  _comoNo(valor) {
    if (valor instanceof NoFalso) return valor;
    const texto = new NoFalso(3, '#text');
    texto._valorTexto = String(valor);
    return texto;
  }
  /** @param {NoFalso} filho */
  _adotar(filho) {
    if (filho.nodeType === 11) {
      for (const neto of [...filho.childNodes]) this._adotar(neto);
      return;
    }
    if (filho.parentNode) filho.parentNode._soltar(filho);
    filho.parentNode = this;
    this.childNodes.push(filho);
  }
  /** @param {...any} nos */
  append(...nos) { for (const no of nos) this._adotar(this._comoNo(no)); }
  /** @param {...any} nos */
  appendChild(no) { this._adotar(this._comoNo(no)); return no; }
  /** @param {...any} nos */
  prepend(...nos) {
    for (const no of [...nos].reverse()) {
      const convertido = this._comoNo(no);
      if (convertido.parentNode) convertido.parentNode._soltar(convertido);
      convertido.parentNode = this;
      this.childNodes.unshift(convertido);
    }
  }
  /** @param {NoFalso} referencia @param {NoFalso | string} no */
  insertBefore(no, referencia) {
    const convertido = this._comoNo(no);
    const indice = referencia ? this.childNodes.indexOf(referencia) : -1;
    if (convertido.parentNode) convertido.parentNode._soltar(convertido);
    convertido.parentNode = this;
    if (indice < 0) this.childNodes.push(convertido);
    else this.childNodes.splice(indice, 0, convertido);
    return convertido;
  }
  /** @param {...any} nos */
  replaceChildren(...nos) {
    for (const filho of [...this.childNodes]) this._soltar(filho);
    this.append(...nos);
  }
  remove() { this.parentNode?._soltar(this); }
  /** @param {NoFalso | string} no */
  replaceWith(no) {
    const pai = this.parentNode;
    if (!pai) return;
    pai.insertBefore(this._comoNo(no), this);
    pai._soltar(this);
  }
  /** @param {...any} nos */
  after(...nos) {
    const irmaos = this.parentNode?.childNodes || [];
    const seguinte = irmaos[irmaos.indexOf(this) + 1] || null;
    for (const no of nos) this.parentNode?.insertBefore(no, seguinte);
  }
  /** @param {NoFalso} no */
  contains(no) {
    let atual = no;
    while (atual) { if (atual === this) return true; atual = atual.parentNode; }
    return false;
  }
  get textContent() {
    if (this.nodeType === 3) return this._valorTexto;
    let texto = '';
    for (const filho of this.childNodes) {
      if (filho.nodeType === 3) texto += filho._valorTexto;
      else if (filho.nodeType === 1 || filho.nodeType === 11) texto += filho.textContent;
    }
    return texto;
  }
  set textContent(valor) {
    if (this.nodeType === 3) { this._valorTexto = String(valor ?? ''); return; }
    for (const filho of [...this.childNodes]) this._soltar(filho);
    const texto = this._comoNo(valor ?? '');
    if (texto._valorTexto) this._adotar(texto);
  }
  get nodeValue() { return this.nodeType === 3 ? this._valorTexto : null; }
  set nodeValue(valor) { if (this.nodeType === 3) this._valorTexto = String(valor ?? ''); }
  get innerHTML() { return this._innerHTML ?? ''; }
  set innerHTML(valor) {
    this._innerHTML = String(valor ?? '');
    for (const filho of [...this.childNodes]) this._soltar(filho);
  }
  /** @param {string} nome @param {any} valor */
  setAttribute(nome, valor) {
    this._attrs.set(String(nome), String(valor));
    if (nome === 'class') this._classNameSincronizada = String(valor);
    if (nome === 'id') this._idSincronizado = String(valor);
  }
  /** @param {string} nome */
  getAttribute(nome) { return this._attrs.has(nome) ? this._attrs.get(nome) : null; }
  /** @param {string} nome */
  hasAttribute(nome) { return this._attrs.has(nome); }
  /** @param {string} nome @param {boolean} [ligado] */
  toggleAttribute(nome, ligado = !this.hasAttribute(nome)) { if (ligado) this.setAttribute(nome, ''); else this.removeAttribute(nome); return ligado; }
  /** @param {string} nome */
  removeAttribute(nome) { this._attrs.delete(nome); }
  getAttributeNames() { return [...this._attrs.keys()]; }
  get attributes() { return [...this._attrs].map(([name, value]) => ({name, value})); }
  get className() { return this._attrs.get('class') || ''; }
  set className(valor) { this.setAttribute('class', valor == null ? '' : valor); }
  get id() { return this._attrs.get('id') || ''; }
  set id(valor) { this.setAttribute('id', valor == null ? '' : valor); }
  get classList() {
    const dono = this;
    const tokens = () => dono.className.split(/\s+/).filter(Boolean);
    const gravar = (lista) => { dono.className = [...new Set(lista)].join(' '); };
    return {
      add(...nomes) { const lista = tokens(); for (const nome of nomes) if (!lista.includes(nome)) lista.push(nome); gravar(lista); },
      remove(...nomes) { gravar(tokens().filter((t) => !nomes.includes(t))); },
      contains(nome) { return tokens().includes(nome); },
      toggle(nome, forcar) {
        const tem = tokens().includes(nome);
        const quer = forcar === undefined ? !tem : !!forcar;
        const lista = tokens().filter((t) => t !== nome);
        if (quer) lista.push(nome);
        gravar(lista);
        return quer;
      },
      replace(a, b) { gravar(tokens().map((t) => (t === a ? b : t))); },
      get length() { return tokens().length; },
      item(i) { return tokens()[i] || null; },
      toString() { return dono.className; },
    };
  }
  get dataset() {
    const dono = this;
    return new Proxy({}, {
      get(_t, prop) { return prop === 'then' ? undefined : dono._attrs.get(`data-${camelParaKebab(String(prop))}`); },
      set(_t, prop, valor) { dono.setAttribute(`data-${camelParaKebab(String(prop))}`, valor); return true; },
      deleteProperty(_t, prop) { dono.removeAttribute(`data-${camelParaKebab(String(prop))}`); return true; },
      has(_t, prop) { return dono._attrs.has(`data-${camelParaKebab(String(prop))}`); },
      ownKeys() { return [...dono._attrs.keys()].filter((k) => k.startsWith('data-')).map((k) => k.slice(5).replace(/-([a-z])/g, (_m, l) => l.toUpperCase())); },
      getOwnPropertyDescriptor(_t, prop) {
        const chave = `data-${camelParaKebab(String(prop))}`;
        if (!dono._attrs.has(chave)) return undefined;
        return {enumerable: true, configurable: true, value: dono._attrs.get(chave)};
      },
    });
  }
  get style() {
    if (!this._style) {
      const mapa = new Map();
      const alvo = {
        setProperty(nome, valor) { mapa.set(String(nome), String(valor)); },
        getPropertyValue(nome) { return mapa.get(String(nome)) || ''; },
        removeProperty(nome) { const antigo = mapa.get(String(nome)) || ''; mapa.delete(String(nome)); return antigo; },
        get cssText() { return [...mapa].map(([k, v]) => `${k}:${v}`).join(';'); },
        set cssText(valor) { mapa.clear(); for (const parte of String(valor || '').split(';')) { const [k, ...v] = parte.split(':'); if (k && v.length) mapa.set(k.trim(), v.join(':').trim()); } },
      };
      this._style = new Proxy(alvo, {
        get(t, prop) { return prop in t ? t[prop] : mapa.get(camelParaKebab(String(prop))); },
        set(t, prop, valor) { if (prop in t) { t[prop] = valor; return true; } mapa.set(camelParaKebab(String(prop)), String(valor)); return true; },
      });
    }
    return this._style;
  }
  /** @param {string} nome @param {Function} fn @param {any} [opcoes] */
  addEventListener(nome, fn, opcoes) {
    const lista = this._listeners.get(nome) || [];
    lista.push({fn, once: !!(opcoes && typeof opcoes === 'object' && opcoes.once)});
    this._listeners.set(nome, lista);
  }
  /** @param {string} nome @param {Function} fn */
  removeEventListener(nome, fn) {
    this._listeners.set(nome, (this._listeners.get(nome) || []).filter((o) => o.fn !== fn));
  }
  /** @param {any} evento */
  dispatchEvent(evento) {
    const tipo = typeof evento === 'string' ? evento : evento?.type;
    for (const ouvinte of [...(this._listeners.get(tipo) || [])]) {
      if (ouvinte.once) this.removeEventListener(tipo, ouvinte.fn);
      ouvinte.fn.call(this, evento);
    }
    return true;
  }
  /** @param {string} seletor */
  matches(seletor) { return casarSeletor(this, seletor); }
  /** @param {string} seletor */
  closest(seletor) {
    let atual = this;
    while (atual) {
      if (atual.nodeType === 1 && casarSeletor(atual, seletor)) return atual;
      atual = atual.parentNode;
    }
    return null;
  }
  /** @param {string} seletor */
  querySelector(seletor) { return this.querySelectorAll(seletor)[0] || null; }
  /** @param {string} seletor @returns {NoFalso[]} */
  querySelectorAll(seletor) {
    const achados = [];
    const visitar = (no) => {
      for (const filho of no.childNodes) {
        if (filho.nodeType !== 1) continue;
        if (casarSeletor(filho, seletor)) achados.push(filho);
        visitar(filho);
      }
    };
    visitar(this);
    return achados;
  }
  getBoundingClientRect() { return {x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0}; }
  focus() {}
  blur() {}
  click() {}
  scrollIntoView() {}
  showPopover() {}
  hidePopover() {}
  insertAdjacentHTML() {}
  cloneNode() { return new NoFalso(this.nodeType, this.nodeName); }
}

/** Casamento simples de seletor composto (tag, #id, .classe, [attr], '='). @param {NoFalso} no @param {string} seletor */
function casarSeletor(no, seletor) {
  if (no.nodeType !== 1) return false;
  const partes = String(seletor).split(',').map((p) => p.trim());
  return partes.some((parte) => {
    if (!parte || /\s|>/.test(parte)) return false;
    let resto = parte;
    const tag = /^([a-zA-Z][\w-]*)/.exec(resto);
    if (tag) {
      if (no.nodeName.toLowerCase() !== tag[1].toLowerCase()) return false;
      resto = resto.slice(tag[0].length);
    }
    for (const achado of resto.matchAll(/([#.])([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/g)) {
      if (achado[1] === '#') {
        if (no.id !== achado[2]) return false;
      } else if (achado[1] === '.') {
        if (!no.classList.contains(achado[2])) return false;
      } else if (!no.hasAttribute(achado[3])) {
        return false;
      } else if (achado[4] !== undefined && no.getAttribute(achado[3]) !== achado[4]) {
        return false;
      }
    }
    return true;
  });
}

class ElementoFalso extends NoFalso {
  /** @param {string} tag @param {DocumentoFalso} dono */
  constructor(tag, dono) {
    super(1, String(tag).toUpperCase());
    this._dono = dono;
    this.content = new FragmentoFalso();
    this.hidden = false;
    this.disabled = false;
    this.checked = false;
    this.value = '';
    this.title = '';
    this.offsetWidth = 0;
    this.offsetHeight = 0;
    this.scrollHeight = 0;
    this.clientHeight = 0;
    this.scrollTop = 0;
    this.open = false;
    this._html = '';
  }
  get htmlFor() { return ''; }
  set htmlFor(_v) {}
}

class TextoFalso extends NoFalso {
  /** @param {string} texto */
  constructor(texto) { super(3, '#text'); this._valorTexto = String(texto); }
}

class FragmentoFalso extends NoFalso {
  constructor() { super(11, '#document-fragment'); }
}

class DocumentoFalso extends NoFalso {
  constructor() {
    super(9, '#document');
    this._conectado = true;
    this.readyState = 'complete';
    this.visibilityState = 'visible';
    this.hidden = false;
    /** @type {Map<string, ElementoFalso>} */
    this._porSeletor = new Map();
    /** @type {Map<string, ElementoFalso>} */
    this._porId = new Map();
    this.documentElement = new ElementoFalso('html', this);
    this.documentElement._conectado = true;
    this.head = new ElementoFalso('head', this);
    this.head._conectado = true;
    this.body = new ElementoFalso('body', this);
    this.body._conectado = true;
    this.documentElement.append(this.head, this.body);
    this.activeElement = this.body;
  }
  /** @param {string} tag */
  createElement(tag) {
    const el = new ElementoFalso(tag, this);
    el._conectado = true;
    return el;
  }
  /** @param {string} _ns @param {string} tag */
  createElementNS(_ns, tag) { return this.createElement(tag); }
  /** @param {string} texto */
  createTextNode(texto) { return new TextoFalso(texto); }
  createDocumentFragment() { return new FragmentoFalso(); }
  /** @param {string} id */
  getElementById(id) { return this._elemento(`#${id}`, id); }
  /** @param {string} id @param {string} [chave] */
  _elemento(id, chave = id) {
    const existente = this._porId.get(chave);
    if (existente) return existente;
    const el = new ElementoFalso('div', this);
    el.id = chave;
    el._conectado = true;
    this._porId.set(chave, el);
    this.body.append(el);
    return el;
  }
  /** @param {string} seletor */
  querySelector(seletor) {
    const limpo = String(seletor).trim();
    if (limpo === '#toast') return null;
    if (this._porSeletor.has(limpo)) return this._porSeletor.get(limpo) || null;
    if (/^#[\w-]+$/.test(limpo)) {
      const el = this.getElementByElementId(limpo.slice(1));
      this._porSeletor.set(limpo, el);
      return el;
    }
    const achado = this.documentElement.querySelector(limpo) || this.body.querySelector(limpo);
    if (achado) return achado;
    return null;
  }
  /** @param {string} id */
  getElementByElementId(id) {
    const el = new ElementoFalso('div', this);
    el._conectado = true;
    if (id) el.id = id;
    return el;
  }
  /** @param {string} seletor */
  querySelectorAll(seletor) { return /** @type {NoFalso[]} */ (this.documentElement.querySelectorAll(String(seletor)) || []); }
  /** @param {any} _raiz @param {number} _mostrar */
  createTreeWalker(_raiz, _mostrar) {
    /** @type {NoFalso | null} */
    let atual = null;
    const textos = [];
    const visitar = (no) => {
      for (const filho of no.childNodes) {
        if (filho.nodeType === 3) textos.push(filho);
        else if (filho.nodeType === 1) visitar(filho);
      }
    };
    visitar(this.documentElement);
    let indice = 0;
    return {
      get currentNode() { return atual; },
      nextNode() { atual = textos[indice++] || null; return atual; },
    };
  }
}

let domInstalado = false;
/** Instala os globais falsos do renderer e devolve o documento. */
export function instalarDomRenderer() {
  if (domInstalado) return /** @type {any} */ (globalThis.document);
  domInstalado = true;
  const doc = new DocumentoFalso();
  const definir = (/** @type {string} */ nome, /** @type {any} */ valor) => {
    Object.defineProperty(globalThis, nome, {value: valor, configurable: true, writable: true});
  };
  definir('document', doc);
  definir('window', globalThis);
  definir('localStorage', {
    getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {}, key: () => null, length: 0,
  });
  definir('navigator', {
    platform: 'MacIntel',
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
    language: 'pt-BR',
    languages: ['pt-BR'],
    clipboard: {writeText: async () => {}},
    maxTouchPoints: 0,
  });
  definir('location', {search: '?tema=claro', href: 'tauri://localhost/casca.html', origin: 'tauri://localhost', protocol: 'tauri:'});
  definir('NodeFilter', {SHOW_TEXT: 4, SHOW_ELEMENT: 1, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3});
  definir('Node', NoFalso);
  definir('Element', ElementoFalso);
  definir('HTMLElement', ElementoFalso);
  definir('HTMLInputElement', ElementoFalso);
  definir('HTMLTextAreaElement', ElementoFalso);
  definir('HTMLDialogElement', ElementoFalso);
  definir('HTMLCanvasElement', ElementoFalso);
  definir('CSS', {escape: (/** @type {string} */ texto) => texto});
  definir('Event', class Evento {
    /** @param {string} tipo @param {any} [inicio] */
    constructor(tipo, inicio = {}) { this.type = tipo; Object.assign(this, inicio); this.defaultPrevented = false; }
    preventDefault() { this.defaultPrevented = true; }
    stopPropagation() {}
    stopImmediatePropagation() {}
  });
  definir('CustomEvent', class EventoCustom extends /** @type {any} */ (globalThis.Event) {
    /** @param {string} tipo @param {any} [inicio] */
    constructor(tipo, inicio = {}) { super(tipo, inicio); this.detail = inicio?.detail; }
  });
  definir('KeyboardEvent', /** @type {any} */ (globalThis.Event));
  definir('MouseEvent', /** @type {any} */ (globalThis.Event));
  definir('DragEvent', /** @type {any} */ (globalThis.Event));
  definir('ClipboardEvent', /** @type {any} */ (globalThis.Event));
  definir('MutationObserver', class ObserverFalso {
    /** @param {(registros: any[]) => void} callback */
    constructor(callback) { this.callback = callback; }
    observe() {}
    disconnect() {}
    takeRecords() { return []; }
  });
  definir('ResizeObserver', class ObserverFalso {
    /** @param {(registros: any[]) => void} callback */
    constructor(callback) { this.callback = callback; }
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  definir('IntersectionObserver', class ObserverFalso {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  definir('FileReader', class LeitorArquivo {
    constructor() { this.result = null; this.onload = null; this.onerror = null; }
    /** @param {any} blob */
    readAsDataURL(blob) {
      Promise.resolve(blob?.arrayBuffer ? blob.arrayBuffer() : new ArrayBuffer(0)).then((buffer) => {
        this.result = `data:${blob?.type || 'image/png'};base64,${Buffer.from(buffer).toString('base64')}`;
        this.onload?.();
      }).catch((erro) => { this.error = erro; this.onerror?.(); });
    }
  });
  definir('createImageBitmap', async () => null);
  definir('getComputedStyle', () => ({
    getPropertyValue: () => '',
    visibility: 'visible',
    display: 'block',
  }));
  definir('requestAnimationFrame', (/** @type {(t: number) => void} */ fn) => { queueMicrotask(() => fn(0)); return 1; });
  definir('cancelAnimationFrame', () => {});
  definir('matchMedia', () => ({matches: false, addEventListener() {}, removeEventListener() {}}));
  definir('scrollTo', () => {});
  definir('alert', () => {});
  definir('confirm', () => true);
  definir('prompt', () => null);
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};
  globalThis.dispatchEvent = () => true;
  definir('innerWidth', 1100);
  definir('innerHeight', 700);
  definir('devicePixelRatio', 1);
  return doc;
}

/**
 * O DOM falso não lê HTML. Com isto, um `innerHTML` só de parágrafos sem marca
 * dentro vira nós `<p>`, o que basta para seguir o texto de uma resposta.
 */
export function lerParagrafosDoHtml() {
  const {set: gravar, get: ler} = /** @type {any} */ (Object.getOwnPropertyDescriptor(NoFalso.prototype, 'innerHTML'));
  Object.defineProperty(NoFalso.prototype, 'innerHTML', {
    configurable: true,
    get: ler,
    set(html) {
      gravar.call(this, html);
      if (!/^(<p>[^<]*<\/p>\s*)+$/.test(html)) return;
      for (const [, texto] of String(html).matchAll(/<p>([^<]*)<\/p>/g)) {
        const p = globalThis.document.createElement('p');
        p.textContent = texto;
        this.append(p);
      }
    },
  });
}

/** Instala `window.desk` fake com os métodos dados e reserva promissora para o resto. */
export function instalarDeskFake(metodos = {}) {
  const base = {
    save: async () => null,
    traySave: async () => null,
    onEvent: () => {},
    onCard: () => {},
    onMenuPalette: () => {},
    onAmbitusPage: () => {},
    onAmbitusPageThumb: () => {},
    onCaptureAvailability: () => {},
    onCaptureKey: () => {},
    opencodeStatus: async () => ({saved: false}),
    ...metodos,
  };
  globalThis.window = globalThis;
  globalThis.desk = new Proxy(base, {
    get(alvo, prop) {
      if (prop in alvo) return alvo[prop];
      if (prop === 'then') return undefined;
      return async () => undefined;
    },
    set(alvo, prop, valor) { alvo[prop] = valor; return true; },
  });
  return base;
}
