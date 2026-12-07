// @ts-check
/* Modelo e esforço do adaptador OpenCode (#57/#528): a escolha salva é
   conferida contra o catálogo, aplicada ao servidor e lembrada entre turnos.
   O adaptador expõe `initializeControls`/`setControls` no protótipo; as
   operações ficam aqui para o arquivo dele continuar abaixo do teto de 500
   linhas. */

import delivery from './opencode-delivery.cjs';
import {message} from '../i18n.mjs';

const {failure} = delivery;

/**
 * Depois do catálogo: mantém a escolha que existe; quando ela sumiu de um
 * catálogo assentado, a sessão usa o padrão do servidor, a tela recebe esse
 * padrão (não o modelo que sumiu) e a conversa aberta avisa uma vez (#528).
 * @param {Record<string, any>} adapter
 * @returns {Promise<void>}
 * @example await settleModelChoice(adapter);
 */
async function settleModelChoice(adapter) {
  if (!adapter.controls.notice()) {
    adapter.controls.selection = adapter.controls.resolve();
    return;
  }
  const fallback = adapter.options.resume ? await adapter.controls.defaultSelection() : null;
  adapter.controls.selection = adapter.controls.resolve(fallback);
  if (adapter.options.resume) adapter.emitEvent('warning', {code: 'OPENCODE_MODEL_UNAVAILABLE', message: message('opencode.controls.savedUnavailable')});
}

/**
 * Aplica a escolha atual ao servidor; devolve se havia um modelo para aplicar.
 * @param {Record<string, any>} adapter
 * @returns {Promise<boolean>}
 * @example await applyModel(adapter);
 */
async function applyModel(adapter) {
  const ref = adapter.controls.ref();
  if (!ref) return false;
  await switchModel(adapter, ref);
  adapter.modelApplied = true;
  return true;
}

/**
 * @param {Record<string, any>} adapter
 * @param {import('./opencode-catalog.cjs').ModelRef} ref
 * @returns {Promise<void>}
 */
async function switchModel(adapter, ref) {
  const response = await adapter.http().request('POST', adapter.route('/model'), {body: {model: ref}});
  if (!response.ok) throw failure('err.opencode.modelRefused', {status: response.status, model: `${ref.providerID}/${ref.id}`}, {notSent: true, status: response.status});
}

/**
 * Já ligado, com catálogo e a escolha aplicada: não passa de novo pelo
 * acquire (que relê a chave). No meio do bind o catálogo pode existir antes
 * do ses_: aí espera o bind. Catálogo que assentou depois da abertura da
 * sessão aplica a escolha salva antes do primeiro turno (#528).
 * @param {Record<string, any>} adapter
 * @returns {Promise<Record<string, any>>}
 */
async function initializeControls(adapter) {
  const settled = adapter.modelApplied || !adapter.controls.selection.model;
  if (adapter.client && adapter.lease && !adapter.binding && adapter.controls.catalog.length && settled) return adapter.controls.snapshot();
  await adapter.connect();
  await adapter.controls.load();
  await settleModelChoice(adapter);
  if (!adapter.modelApplied) await applyModel(adapter);
  return adapter.controls.snapshot();
}

/**
 * Confere a escolha nova contra o catálogo, aplica e persiste só depois do
 * servidor aceitar.
 * @param {Record<string, any>} adapter
 * @param {unknown} selection
 * @param {any} [options]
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
  settings?.persistSelection?.({model: compiled.model, effort: compiled.effort});
  return adapter.controls.snapshot();
}

export {initializeControls, setControls, settleModelChoice, applyModel};
