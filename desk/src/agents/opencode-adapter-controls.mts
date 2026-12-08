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
 * A escolha continua sendo a mesma e o turno recusado ainda é o último? Um
 * envio novo, uma escolha do aluno ou um bind novo invalidam a troca atrasada.
 * @param {Record<string, any>} adapter
 * @param {string} model
 * @param {string} turn
 * @param {number} epoch
 * @param {number} deliveryEpoch
 * @returns {boolean}
 */
function sameRefusal(adapter, model, turn, epoch, deliveryEpoch) {
  return adapter.selectionEpoch === epoch
    && adapter.deliveryEpoch === deliveryEpoch
    && String(adapter.controls.selection.model || '') === model
    && (adapter.turn?.id || adapter.lastTurnId || '') === turn;
}

/**
 * A troca em si, depois dos fatos capturados. Cada `await` é seguido por
 * `sameRefusal`: um aviso atrasado não pisa na escolha do aluno nem em outro
 * turno (#528).
 * @param {Record<string, any>} adapter
 * @param {string} saved
 * @param {string} refusedTurn
 * @param {number} epoch
 * @param {number} deliveryEpoch
 * @returns {Promise<void>}
 */
async function recoverSelection(adapter, saved, refusedTurn, epoch, deliveryEpoch) {
  const fallback = await adapter.controls.defaultSelection();
  if (!sameRefusal(adapter, saved, refusedTurn, epoch, deliveryEpoch)) return;
  let applied = false;
  if (fallback?.model) {
    adapter.controls.selection = adapter.controls.resolve({refused: true, fallback});
    applied = await applyFallback(adapter);
    if (!sameRefusal(adapter, fallback.model, refusedTurn, epoch, deliveryEpoch)) return;
  }
  if (!applied) {
    adapter.controls.selection = {model: null, effort: null};
    adapter.modelApplied = false;
  }
  if (!adapter.controls.notice(true, true)) return;
  const view = adapter.controls.view();
  adapter.emitEvent('warning', {
    code: 'OPENCODE_MODEL_UNAVAILABLE',
    message: message(applied ? 'opencode.controls.savedUnavailableRetry' : 'opencode.controls.savedUnavailablePick', applied ? {model: saved} : {}),
    ...(applied ? {model: view.model, thinkingLevel: view.thinkingLevel} : {}),
    turn: refusedTurn,
  });
}

/**
 * Recusa comprovada no turno: a escolha ativa vira o padrão do servidor, a
 * sessão existente recebe esse padrão e a conversa avisa uma vez. Sem padrão,
 * a escolha fica vazia e o aviso não promete um modelo (#528). O modelo
 * recusado é o que o turno usou, não a seleção de agora: o aluno pode ter
 * escolhido outro antes do aviso chegar.
 * @param {Record<string, any>} adapter
 * @returns {Promise<void>}
 * @example await recoverModelChoice(adapter);
 */
async function recoverModelChoice(adapter) {
  const refusedTurn = adapter.turn?.id || adapter.lastTurnId || '';
  const saved = String(adapter.turn?.model || adapter.lastTurnModel || '');
  if (!saved || !refusedTurn || adapter.recoveryTurn === refusedTurn) return;
  adapter.recoveryTurn = refusedTurn;
  const recovery = recoverSelection(adapter, saved, refusedTurn, adapter.selectionEpoch, adapter.deliveryEpoch);
  adapter.modelRecovery = recovery;
  try {
    await recovery;
  } catch (error) {
    adapter.log('opencode', `modelo padrão não aplicado: ${error?.message || error}`);
  } finally {
    if (adapter.modelRecovery === recovery) adapter.modelRecovery = null;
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
  if (refresh || adapter.controls.catalog.length === 0) {
    const deadline = Date.now() + adapter.controls.catalogTimeoutMs;
    await adapter.controls.load({deadline});
    /* Vazio não é lista definitiva: uma segunda leitura imediata pega o
       catálogo que acabou de assentar, sem esperar e sem decidir o modelo. */
    if (!adapter.controls.catalog.length) await adapter.controls.load({deadline});
  }
  if (!adapter.modelApplied && adapter.controls.selection.model) await applyModel(adapter);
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
  /* A escolha do aluno conta antes de qualquer espera: a troca atrasada lê a
     época depois do `default` e desiste se ela mudou (#528). */
  adapter.selectionEpoch += 1;
  await adapter.connect();
  if (adapter.modelRecovery) await adapter.modelRecovery.catch(() => {});
  const seen = adapter.controls.catalog;
  if (!(seen.length > 0 && adapter.modelApplied)) await adapter.controls.load();
  const compiled = adapter.controls.compile(selection, seen.length > 0 ? seen : adapter.controls.catalog);
  if (compiled.ref) await switchModel(adapter, compiled.ref);
  adapter.controls.selection = {model: compiled.model, effort: compiled.effort};
  adapter.modelApplied = true;
  settings?.persistSelection?.({model: compiled.model, effort: compiled.effort});
  return adapter.controls.snapshot();
}

export {initializeControls, setControls, applyModel, recoverModelChoice, isModelRefusal};
