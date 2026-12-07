// @ts-check
/* Modelo e esforço do adaptador OpenCode (#57/#528): a escolha salva é
   aplicada como está; só a recusa comprovada do motor a troca pelo padrão do
   servidor. O adaptador expõe `initializeControls`/`setControls` no protótipo;
   as operações ficam aqui para o arquivo dele continuar abaixo do teto de 500
   linhas. */

import delivery from './opencode-delivery.cjs';
import {message} from '../i18n.mjs';

const {failure} = delivery;

/**
 * O motor recusou o modelo? O 2.4.5 aceita qualquer ref em
 * `POST /api/session/:id/model` e falha no turno com `provider.no-route`
 * (`Model unavailable: …`); um servidor que valida na escrita devolve
 * `model_not_found`. Os dois são recusa de modelo (#528).
 * @param {unknown} value
 * @returns {boolean}
 */
function isModelRefusal(value) {
  if (typeof value === 'string') return /provider[._ -]?no-route|model[._ -]?(?:not[._ -]?found|unavailable)|model_not_found/i.test(value);
  if (!value || typeof value !== 'object') return false;
  const source = /** @type {Record<string, any>} */ (value);
  if (source.modelRefusal === true) return true;
  const body = source.response && typeof source.response === 'object' ? String(source.response.body || '') : '';
  return isModelRefusal(`${source.type || source.code || ''} ${source.message || ''} ${body}`);
}

/**
 * Aplica a escolha atual ao servidor; se o motor recusar o modelo, cai no
 * padrão do servidor e avisa (#528).
 * @param {Record<string, any>} adapter
 * @returns {Promise<boolean>}
 * @example await applyModel(adapter);
 */
async function applyModel(adapter) {
  const ref = adapter.controls.ref();
  if (!ref) return false;
  try {
    await switchModel(adapter, ref);
    adapter.modelApplied = true;
    return true;
  } catch (error) {
    if (!isModelRefusal(error)) throw error;
    await recoverModelChoice(adapter);
    return false;
  }
}

/**
 * Recusa comprovada: a escolha ativa vira o padrão do servidor, a sessão
 * existente recebe esse padrão e a conversa aberta avisa uma vez.
 * @param {Record<string, any>} adapter
 * @returns {Promise<void>}
 * @example await recoverModelChoice(adapter);
 */
async function recoverModelChoice(adapter) {
  if (adapter.modelRecovered) return;
  adapter.modelRecovered = true;
  const saved = adapter.controls.selection.model;
  const fallback = await adapter.controls.defaultSelection();
  adapter.controls.selection = adapter.controls.resolve({refused: true, fallback});
  adapter.modelApplied = false;
  const ref = adapter.controls.ref();
  if (ref && adapter.sessionId && adapter.client) {
    try {
      await switchModel(adapter, ref);
      adapter.modelApplied = true;
    } catch { /* sem padrão aplicável: o próximo turno usa o padrão do servidor */ }
  }
  if (saved && adapter.controls.notice(true)) {
    const view = adapter.controls.view();
    adapter.emitEvent('warning', {code: 'OPENCODE_MODEL_UNAVAILABLE', message: message('opencode.controls.savedUnavailable'), model: view.model, thinkingLevel: view.thinkingLevel});
  }
}

/**
 * @param {Record<string, any>} adapter
 * @param {import('./opencode-catalog.cjs').ModelRef} ref
 * @returns {Promise<void>}
 */
async function switchModel(adapter, ref) {
  const response = await adapter.http().request('POST', adapter.route('/model'), {body: {model: ref}});
  if (response.ok) return;
  const error = failure('err.opencode.modelRefused', {status: response.status, model: `${ref.providerID}/${ref.id}`}, {notSent: true, status: response.status});
  error.modelRefusal = isModelRefusal({type: response.payload?.error?.type, message: response.text, status: response.status});
  throw error;
}

/**
 * Já ligado: não passa de novo pelo acquire (que relê a chave). A leitura do
 * catálogo é só para o seletor e acontece fora do `connect`; não espera a
 * lista ficar completa (#528).
 * @param {Record<string, any>} adapter
 * @returns {Promise<Record<string, any>>}
 */
async function initializeControls(adapter) {
  await adapter.connect();
  const deadline = Date.now() + adapter.controls.catalogTimeoutMs;
  await adapter.controls.load({deadline});
  /* Vazio não é lista definitiva: uma segunda leitura imediata pega o catálogo
     que acabou de assentar, sem espera e sem servir para decidir o modelo. */
  if (!adapter.controls.catalog.length) await adapter.controls.load({deadline});
  if (!adapter.modelApplied) await applyModel(adapter);
  return adapter.controls.snapshot();
}

/**
 * Confere a escolha nova contra o catálogo, aplica e persiste só depois do
 * servidor aceitar.
 * @param {Record<string, any>} adapter
 * @param {unknown} selection
 * @param {any} [settings]
 * @returns {Promise<Record<string, any>>}
 */
async function setControls(adapter, selection, settings) {
  if (adapter.busy) throw failure('opencode.svc.waitTurn', {}, {notSent: true});
  await adapter.connect();
  await adapter.controls.load();
  const compiled = adapter.controls.compile(selection);
  if (compiled.ref) await switchModel(adapter, compiled.ref);
  adapter.controls.selection = {model: compiled.model, effort: compiled.effort};
  adapter.modelApplied = true;
  adapter.modelRecovered = false;
  settings?.persistSelection?.({model: compiled.model, effort: compiled.effort});
  return adapter.controls.snapshot();
}

export {initializeControls, setControls, applyModel, recoverModelChoice, isModelRefusal};
