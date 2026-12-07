// @ts-check
'use strict';

/* Modelo e esforço de uma conversa OpenCode (#57, porte da branch
   t3/opencode-provider; medido no binário 2.0.32):

     GET  /api/model               {location, data: [{providerID, id, name, variants: [{id}], cost, limit}]}
     POST /api/session             body {…, model: {id, providerID, variant?}}
     POST /api/session/:id/model   body {model}; 204 = aplicado

   A variante do OpenCode é o ESFORÇO do modelo: só os ids que o catálogo
   lista. Sem escolha, nenhum modelo vai no corpo e o servidor usa o padrão.
   Catálogo vazio ou leitura falha: os caps de modelo/esforço continuam
   fechados (nada é inventado) e a próxima leitura tenta de novo. */

const {catalogModels, compileSelection, findModel, levelsFor, modelKey, modelRef, modelView, normalizeSelection, parseModelKey, reconcileSelection} = require('./opencode-catalog.cjs');
const modelchoice = require('../generated/modelchoice.core.js').default;
const {message} = require('../i18n.mjs');

/* O `/api/model` pode vir vazio ou parcial antes de os plugins de provedor
   assentarem: o próprio contrato diz que o snapshot "may precede initial
   plugin settlement". Vazio não vira cache e não prova que um modelo salvo
   sumiu; a abertura da sessão espera a lista assentar (#528). */
const CATALOG_WAIT_MS = 2000;
const CATALOG_POLL_MS = 100;
const CATALOG_STABLE_MS = 300;

/**
 * @typedef {import('./opencode-catalog.cjs').CatalogModel} CatalogModel
 * @typedef {{model: string|null, effort: string|null}} Selection
 * @typedef {{models: CatalogModel[], levels: string[], selection: Selection, modelSelection: boolean, effort: boolean, autoCompaction: false}} ControlsSnapshot
 */

/**
 * O catálogo e a escolha de uma conversa.
 * @example const controls = new OpenCodeControls({request: client.request, selection: descriptor.selection});
 */
class OpenCodeControls {
  /** @param {{request: () => import('./opencode-http.cjs').OpenCodeClient['request'], selection?: unknown,
   *   catalogWaitMs?: number, catalogPollMs?: number, catalogStableMs?: number}} options */
  constructor({request, selection, catalogWaitMs = CATALOG_WAIT_MS, catalogPollMs = CATALOG_POLL_MS, catalogStableMs = CATALOG_STABLE_MS}) {
    this.request = request;
    /** @type {Selection} */
    this.selection = normalizeSelection(selection);
    /** @type {CatalogModel[]} */
    this.catalog = [];
    this.catalogWaitMs = catalogWaitMs;
    this.catalogPollMs = catalogPollMs;
    this.catalogStableMs = catalogStableMs;
  }

  /**
   * Uma leitura do catálogo. Vazio não vira cache: a próxima leitura tenta de
   * novo, e a lista parcial nunca é tratada como definitiva (#528).
   * @returns {Promise<CatalogModel[]>}
   */
  async readCatalog() {
    try {
      const response = await this.request()('GET', '/api/model', {timeoutMs: 15000});
      const models = response.ok ? catalogModels(response.payload) : [];
      if (models.length) this.catalog = models;
      return models;
    } catch {
      return [];
    }
  }

  /**
   * O catálogo em cache; só relê quando ainda não há uma leitura não vazia.
   * @returns {Promise<CatalogModel[]>}
   */
  async load() {
    if (this.catalog.length) return this.catalog;
    return this.readCatalog();
  }

  /**
   * Lê o catálogo esperando os plugins de provedor assentarem (#528). Com um
   * modelo salvo, espera até ele aparecer ou a lista parar de mudar; sem
   * escolha, basta uma leitura. Vazio depois do prazo é "ainda não sei": a
   * escolha salva continua e o turno tenta aplicá-la de novo.
   * @param {{model?: string|null}} [options]
   * @returns {Promise<CatalogModel[]>}
   * @example await controls.loadSettled({model: 'claude-agent/claude-haiku-4-5-20251001'});
   */
  async loadSettled({model = null} = {}) {
    if (this.catalog.length) return this.catalog;
    if (!model) return this.load();
    const wanted = parseModelKey(model);
    const deadline = Date.now() + this.catalogWaitMs;
    let snapshot = [];
    let signature = '';
    let stableAt = 0;
    while (Date.now() < deadline) {
      snapshot = await this.readCatalog();
      if (findModel(snapshot, wanted)) return snapshot;
      const next = snapshot.map((entry) => modelKey(entry)).join('\n');
      if (next !== signature) { signature = next; stableAt = Date.now(); }
      else if (snapshot.length && Date.now() - stableAt >= this.catalogStableMs) return snapshot;
      await new Promise((resolve) => setTimeout(resolve, this.catalogPollMs));
    }
    return snapshot;
  }

  /**
   * O modelo que o servidor usa quando não há escolha (`GET /api/model/default`).
   * Serve para a tela mostrar o que o turno usa de verdade quando o salvo
   * sumiu do catálogo (#528). Fora do catálogo, null: nada é inventado.
   * @returns {Promise<Selection|null>}
   * @example await controls.defaultSelection() // {model: 'opencode-go/deepseek-v4.1-flash', effort: null}
   */
  async defaultSelection() {
    try {
      const response = await this.request()('GET', '/api/model/default', {timeoutMs: 15000});
      const payload = response.ok && response.payload && typeof response.payload === 'object' ? /** @type {{data?: unknown}} */ (response.payload) : null;
      const data = payload ? payload.data : null;
      const source = data && typeof data === 'object' ? /** @type {{providerID?: unknown, id?: unknown}} */ (data) : {};
      const key = modelKey({provider: source.providerID, id: source.id});
      const found = key ? modelView(this.catalog, key) : null;
      return found ? {model: `${found.provider}/${found.id}`, effort: null} : null;
    } catch {
      return null;
    }
  }

  /** O `Model.Ref` da escolha, ou null sem escolha (ou com modelo que saiu do catálogo). */
  ref() {
    const parsed = parseModelKey(this.selection.model);
    const found = parsed ? findModel(this.catalog, parsed) : null;
    return found ? modelRef(found, this.selection.effort) : null;
  }

  /** A escolha salva ainda existe? Sem escolha, sempre; catálogo vazio ainda não sabe (#528). @returns {boolean} */
  selectionAvailable() {
    return !this.selection.model || !this.catalog.length || this.ref() !== null;
  }

  /**
   * A escolha que a sessão vai usar depois de o catálogo assentar: a salva,
   * quando ela existe; senão o padrão do servidor (para a tela não continuar
   * mostrando um modelo que o turno não usa). Catálogo vazio mantém a salva:
   * ausência de lista não é prova de ausência do modelo (#528).
   * @param {Selection|null} [fallback] o padrão do servidor, quando conhecido
   * @returns {Selection}
   * @example controls.resolve({model: 'opencode-go/deepseek-v4.1-flash', effort: null})
   */
  resolve(fallback = null) {
    const saved = normalizeSelection(this.selection);
    const found = Boolean(this.ref());
    const active = modelchoice.activeModel(this.catalog.length > 0, Boolean(saved.model), found, saved.model || '', fallback?.model || '');
    if (!active) return {model: null, effort: null};
    /* Catálogo pendente devolve a escolha exatamente como veio: o esforço
       ainda não pode ser conferido sem a lista de variantes. */
    if (!this.catalog.length) return saved;
    return reconcileSelection({model: active, effort: active === saved.model ? saved.effort : null}, this.catalog);
  }

  /** A escolha salva sumiu de um catálogo que já assentou? Só aí existe aviso. @returns {boolean} */
  notice() {
    return modelchoice.shouldNotice(this.catalog.length > 0, Boolean(this.selection.model), Boolean(this.ref()));
  }

  /** @returns {{model: {provider: string, id: string, name: string}|null, thinkingLevel: string|null}} */
  view() {
    return {model: modelView(this.catalog, this.selection.model), thinkingLevel: this.selection.effort};
  }

  /** @returns {ControlsSnapshot} */
  snapshot() {
    const models = this.catalog.map((model) => ({...model, variants: [...model.variants]}));
    const levels = levelsFor(this.catalog, this.selection.model);
    return {models, levels, selection: {...this.selection}, modelSelection: models.length > 0, effort: models.length > 0 && levels.length > 0, autoCompaction: false};
  }

  /**
   * Confere a escolha nova contra o catálogo. Variante do modelo antigo que o
   * novo não tem é reinício, não erro; modelo fora do catálogo é recusa antes
   * de qualquer escrita.
   * @param {unknown} wanted
   * @returns {import('./opencode-catalog.cjs').Compiled}
   */
  compile(wanted) {
    const selection = normalizeSelection(wanted);
    const changing = Boolean(selection.model) && selection.model !== this.selection.model;
    const compiled = compileSelection(selection, this.catalog);
    if (!compiled.ok && compiled.reason === 'effort_unknown' && changing) return compileSelection({model: selection.model, effort: null}, this.catalog);
    if (compiled.ok) return compiled;
    const key = compiled.reason === 'model_unknown' || compiled.reason === 'model_invalid' ? 'opencode.controls.modelUnavailable' : 'opencode.controls.effortUnsupported';
    throw Object.assign(Error(message(key, {model: String(selection.model || ''), effort: String(selection.effort || '')})), {notSent: true, reason: compiled.reason});
  }
}

/**
 * A escolha nova a partir do pedido da janela (`pi-settings`): `{provider, id}`
 * vira a chave `provider/id`; trocar o modelo zera o esforço; `default` é sem
 * esforço. O catálogo confere depois, no `compile` do adaptador.
 * @param {Selection} current
 * @param {{model?: unknown, level?: unknown}} change
 * @returns {Selection}
 * @example selectionFromChange({model: null, effort: null}, {model: {provider: 'opencode', id: 'big-pickle'}}) // {model: 'opencode/big-pickle', effort: null}
 */
function selectionFromChange(current, change) {
  const next = {model: current.model || null, effort: current.effort || null};
  if (Object.hasOwn(change, 'model')) {
    const wanted = /** @type {{provider?: unknown, id?: unknown}} */ (change.model && typeof change.model === 'object' ? change.model : {});
    if (typeof wanted.provider !== 'string' || !wanted.provider || typeof wanted.id !== 'string' || !wanted.id) throw Object.assign(Error(message('err.model.notInTutor')), {notSent: true});
    next.model = `${wanted.provider}/${wanted.id}`;
    next.effort = null;
  }
  if (!Object.hasOwn(change, 'level')) return next;
  if (typeof change.level !== 'string' || !change.level) throw Object.assign(Error(message('err.model.effort')), {notSent: true});
  next.effort = change.level === 'default' ? null : change.level;
  return next;
}

module.exports = {OpenCodeControls, selectionFromChange};
