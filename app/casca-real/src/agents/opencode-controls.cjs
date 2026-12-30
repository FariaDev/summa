// @ts-check
'use strict';

/* Modelo e esforço de uma conversa OpenCode (#57, porte da branch
   t3/opencode-provider; medido no binário 2.0.32):

     GET  /api/model               {location, data: [{providerID, id, name, variants: [{id}], cost, limit}]}
     POST /api/session             body {…, model: {id, providerID, variant?}}
     POST /api/session/:id/model   body {model}; 204 = aplicado

   A variante do OpenCode é o ESFORÇO do modelo: só os ids que o catálogo
   lista. Sem escolha, nenhum modelo vai no corpo e o servidor usa o padrão.
   O catálogo só preenche o seletor: ele pode chegar vazio ou parcial enquanto
   os plugins de provedor assentam, então NÃO decide se a escolha salva
   existe. A escolha é aplicada como está e só cai no padrão quando o motor a
   recusa de fato no turno (#528). */

const {catalogModels, compileSelection, findModel, levelsFor, modelKey, modelRef, modelView, normalizeSelection, parseModelKey} = require('./opencode-catalog.cjs');
const modelchoice = require('../generated/modelchoice.core.js').default;
const {message} = require('../i18n.mjs');

const CATALOG_TIMEOUT_MS = 15000;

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
  /** @param {{request: () => import('./opencode-http.cjs').OpenCodeClient['request'], selection?: unknown, catalogTimeoutMs?: number}} options */
  constructor({request, selection, catalogTimeoutMs = CATALOG_TIMEOUT_MS}) {
    this.request = request;
    /** @type {Selection} */
    this.selection = normalizeSelection(selection);
    /** @type {CatalogModel[]} */
    this.catalog = [];
    this.catalogTimeoutMs = catalogTimeoutMs;
  }

  /**
   * Uma leitura do catálogo. O prazo é o real que sobra do chamador (teto de
   * 15 s por pedido), e uma lista vazia não apaga a anterior: ela só não
   * preenche o seletor. O catálogo nunca decide sozinho que um modelo sumiu.
   * @param {number} [deadline] instante-limite em ms (Date.now())
   * @returns {Promise<CatalogModel[]>}
   */
  async readCatalog(deadline = Date.now() + this.catalogTimeoutMs) {
    const remaining = deadline - Date.now();
    if (!(remaining > 0)) return [];
    try {
      const response = await this.request()('GET', '/api/model', {timeoutMs: Math.min(15000, remaining)});
      const models = response.ok ? catalogModels(response.payload) : [];
      if (models.length) this.catalog = models;
      return models;
    } catch {
      return [];
    }
  }

  /**
   * Lê o catálogo para o seletor. Não espera a lista ficar completa: cada
   * chamada relê e substitui a anterior, então uma cópia parcial não fica
   * presa no cache (#528).
   * @param {{deadline?: number}} [options]
   * @returns {Promise<CatalogModel[]>}
   */
  async load({deadline = Date.now() + this.catalogTimeoutMs} = {}) {
    return this.readCatalog(deadline);
  }

  /**
   * O modelo que o servidor usa quando não há escolha (`GET /api/model/default`).
   * Serve para a tela mostrar o que o turno usa de verdade quando o motor
   * recusa a escolha salva (#528). Fora do catálogo, ainda é o padrão do
   * servidor: nada é inventado.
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
      return key ? {model: key, effort: null} : null;
    } catch {
      return null;
    }
  }

  /**
   * O `Model.Ref` da escolha. Ele sai da chave salva mesmo que o catálogo
   * ainda não tenha chegado: o motor é quem confirma (ou recusa) o modelo.
   * A variante só entra quando o catálogo confirma que o modelo a tem; sem
   * catálogo, a escolha salva vai como veio.
   * @returns {import('./opencode-catalog.cjs').ModelRef|null}
   */
  ref() {
    const parsed = parseModelKey(this.selection.model);
    if (!parsed) return null;
    const found = findModel(this.catalog, parsed);
    if (found) return modelRef(found, this.selection.effort);
    /** @type {import('./opencode-catalog.cjs').ModelRef} */
    const ref = {id: parsed.id, providerID: parsed.provider};
    if (this.selection.effort) ref.variant = this.selection.effort;
    return ref;
  }

  /**
   * A escolha ativa depois de uma recusa comprovada do motor: sem recusa, a
   * salva continua; com recusa e padrão APLICADO à sessão, o padrão; sem
   * padrão aplicado, a salva continua — ela é o modelo da sessão (#652).
   * Catálogo não entra. `saved` é a escolha de antes da troca tentada.
   * @param {{refused?: boolean, fallback?: Selection|null, applied?: boolean, saved?: Selection}} [options]
   * @returns {Selection}
   * @example controls.resolve({refused: true, fallback: {model: 'opencode-go/deepseek-v4.1-flash', effort: null}, applied: true})
   */
  resolve({refused = false, fallback = null, applied = false, saved} = {}) {
    const from = normalizeSelection(saved ?? this.selection);
    const active = modelchoice.activeModel(refused, from.model || '', fallback?.model || '', applied);
    if (!active) return {model: null, effort: null};
    return {model: active, effort: active === from.model ? from.effort : null};
  }

  /**
   * A escolha salva precisa de aviso? Só com recusa comprovada do motor. O
   * `hasSaved` vem de ANTES da troca para o padrão: sem padrão, a seleção já
   * está vazia quando o aviso é decidido (#528).
   * @param {boolean} refused
   * @param {boolean} [hasSaved]
   * @returns {boolean}
   */
  notice(refused, hasSaved = Boolean(this.selection.model)) {
    return modelchoice.shouldNotice(refused, hasSaved);
  }

  /** O modelo para o seletor; se o catálogo ainda não chegou, a chave salva é o que a sessão usa. */
  view() {
    const found = modelView(this.catalog, this.selection.model);
    if (found) return {model: found, thinkingLevel: this.selection.effort};
    const parsed = parseModelKey(this.selection.model);
    return {
      model: parsed ? {provider: parsed.provider, id: parsed.id, name: parsed.id} : null,
      thinkingLevel: this.selection.effort,
    };
  }

  /** @returns {ControlsSnapshot} */
  snapshot() {
    const models = this.catalog.map((model) => ({...model, variants: [...model.variants]}));
    const levels = levelsFor(this.catalog, this.selection.model);
    return {models, levels, selection: {...this.selection}, modelSelection: models.length > 0, effort: models.length > 0 && levels.length > 0, autoCompaction: false};
  }

  /**
   * Confere a escolha nova contra o catálogo que o aluno viu. Variante do
   * modelo antigo que o novo não tem é reinício, não erro; modelo fora do
   * catálogo é recusa antes de qualquer escrita. O catálogo pode ser o da
   * última leitura mesmo que uma releitura parcial o tenha escondido (#528).
   * @param {unknown} wanted
   * @param {CatalogModel[]} [catalog]
   * @returns {import('./opencode-catalog.cjs').Compiled}
   */
  compile(wanted, catalog = this.catalog) {
    const selection = normalizeSelection(wanted);
    const changing = Boolean(selection.model) && selection.model !== this.selection.model;
    const compiled = compileSelection(selection, catalog);
    if (!compiled.ok && compiled.reason === 'effort_unknown' && changing) return compileSelection({model: selection.model, effort: null}, catalog);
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
