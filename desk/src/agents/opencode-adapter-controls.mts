// @ts-check
/* Modelo e esforço do adaptador OpenCode (#57/#528): a escolha salva é
   aplicada como está; só a recusa comprovada do motor NO TURNO a troca pelo
   padrão do servidor. O adaptador expõe `initializeControls`/`setControls` no
   protótipo; as operações ficam aqui para o arquivo dele continuar abaixo do
   teto de 500 linhas. */

import delivery from './opencode-delivery.cjs';
import {message} from '../i18n.mjs';

const {failure} = delivery;

/**
 * O motor recusou o modelo no turno? O 2.4.5 aceita qualquer ref em
 * `POST /api/session/:id/model` e falha no turno com `provider.no-route`
 * (`Model unavailable: …`). A escrita não valida o modelo (#528).
 * @param {unknown} value
 * @returns {boolean}
 */
function isModelRefusal(value) {
  if (typeof value === 'string') return /provider[._ -]?no-route|model[._ -]?unavailable/i.test(value);
  if (!value || typeof value !== 'object') return false;
  const source = /** @type {Record<string, any>} */ (value);
  if (source.modelRefusal === true) return true;
  const body = source.response && typeof source.response === 'object' ? String(source.response.body || '') : '';
  return isModelRefusal(`${source.type || source.code || ''} ${source.message || ''} ${body}`);
}

/**
 * Aplica a escolha atual à sessão como está. O motor só recusa no turno; a
 * escrita não decide se o modelo existe (#528).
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
 * Aplica o padrão à sessão existente. Sem sessão/cliente, o padrão vale para a
 * próxima sessão; com eles, o `POST /model` precisa aceitar.
 * @param {Record<string, any>} adapter
 * @returns {Promise<boolean>}
 */
async function applyFallback(adapter) {
  const ref = adapter.controls.ref();
  if (!ref) return false;
  if (adapter.sessionId && adapter.client) {
    try {
      await switchModel(adapter, ref);
    } catch (error) {
      adapter.log('opencode', `modelo padrão não aplicado: ${error?.message || error}`);
      return false;
    }
  }
  adapter.modelApplied = true;
  return true;
}

/**
 * Recusa comprovada no turno: a escolha ativa vira o padrão do servidor, a
 * sessão existente recebe esse padrão e a conversa avisa uma vez. Sem padrão,
 * a escolha fica vazia e o aviso não promete um modelo (#528).
 * @param {Record<string, any>} adapter
 * @returns {Promise<void>}
 * @example await recoverModelChoice(adapter);
 */
async function recoverModelChoice(adapter) {
  if (adapter.modelRecovered) return;
  adapter.modelRecovered = true;
  const saved = String(adapter.controls.selection.model || '');
  const fallback = await adapter.controls.defaultSelection();
  let applied = false;
  if (fallback?.model) {
    adapter.controls.selection = adapter.controls.resolve({refused: true, fallback});
    applied = await applyFallback(adapter);
  }
  if (!applied) {
    adapter.controls.selection = {model: null, effort: null};
    adapter.modelApplied = false;
  }
  if (!saved || !adapter.controls.notice(true, Boolean(saved))) return;
  const view = adapter.controls.view();
  adapter.emitEvent('warning', {
    code: 'OPENCODE_MODEL_UNAVAILABLE',
    message: message(applied ? 'opencode.controls.savedUnavailableRetry' : 'opencode.controls.savedUnavailablePick'),
    ...(applied ? {model: view.model, thinkingLevel: view.thinkingLevel} : {}),
    retry: applied,
    turn: adapter.turn?.id || adapter.lastTurnId || '',
  });
}

/**
 * @param {Record<string, any>} adapter
 * @param {import('./opencode-catalog.cjs').ModelRef} ref
 * @returns {Promise<void>}
 */
async function switchModel(adapter, ref) {
  const response = await adapter.http().request('POST', adapter.route('/model'), {body: {model: ref}});
  if (response.ok) return;
  throw failure('err.opencode.modelRefused', {status: response.status, model: `${ref.providerID}/${ref.id}`}, {notSent: true, status: response.status});
}

/**
 * Já ligado: não passa de novo pelo acquire (que relê a chave). O catálogo é
 * só do seletor; com a lista carregada e a escolha já aplicada, o envio não
 * relê `/api/model`. A releitura explícita é `refresh: true` (#528).
 * @param {Record<string, any>} adapter
 * @param {{refresh?: boolean}} [options]
 * @returns {Promise<Record<string, any>>}
 */
async function initializeControls(adapter, {refresh = false} = {}) {
  await adapter.connect();
  const ready = adapter.controls.catalog.length > 0 && adapter.modelApplied;
  if (refresh || !ready) {
    const deadline = Date.now() + adapter.controls.catalogTimeoutMs;
    await adapter.controls.load({deadline});
    /* Vazio não é lista definitiva: uma segunda leitura imediata pega o
       catálogo que acabou de assentar, sem esperar e sem decidir o modelo. */
    if (!adapter.controls.catalog.length) await adapter.controls.load({deadline});
  }
  if (!adapter.modelApplied) await applyModel(adapter);
  return adapter.controls.snapshot();
}

/**
 * Confere a escolha nova contra o catálogo que o aluno viu (o da última
 * leitura), aplica e persiste só depois do servidor aceitar. Não relê a lista
 * aqui: uma releitura parcial recusaria um modelo que estava no seletor (#528).
 * @param {Record<string, any>} adapter
 * @param {unknown} selection
 * @param {any} [settings]
 * @returns {Promise<Record<string, any>>}
 */
async function setControls(adapter, selection, settings) {
  if (adapter.busy) throw failure('opencode.svc.waitTurn', {}, {notSent: true});
  await adapter.connect();
  const seen = adapter.controls.catalog;
  if (!(seen.length > 0 && adapter.modelApplied)) await adapter.controls.load();
  const compiled = adapter.controls.compile(selection, seen.length > 0 ? seen : adapter.controls.catalog);
  if (compiled.ref) await switchModel(adapter, compiled.ref);
  adapter.controls.selection = {model: compiled.model, effort: compiled.effort};
  adapter.modelApplied = true;
  adapter.modelRecovered = false;
  settings?.persistSelection?.({model: compiled.model, effort: compiled.effort});
  return adapter.controls.snapshot();
}

export {initializeControls, setControls, applyModel, recoverModelChoice, isModelRefusal};
