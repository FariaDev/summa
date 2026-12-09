// @ts-check
/* Modelo e esforço do adaptador OpenCode (#57/#528): a escolha salva é
   aplicada como está; só a recusa comprovada do motor NO TURNO a troca pelo
   padrão do servidor. O adaptador expõe `initializeControls`/`setControls` no
   protótipo; as operações ficam aqui para o arquivo dele continuar abaixo do
   teto de 500 linhas. */

import delivery from './opencode-delivery.cjs';
import events from './opencode-events.cjs';
import {message} from '../i18n.mjs';

const {failure} = delivery;
const {isModelRefusal} = events;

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
 * @param {string} refusedKey
 * @param {string} refusedRunId
 * @param {number} epoch
 * @param {number} deliveryEpoch
 * @returns {Promise<void>}
 */
/**
 * O aviso da recusa com a seleção ativa do momento. O serviço o usa para
 * atualizar a marca do turno e gravar a seleção no descritor (#551/#651).
 * @param {Record<string, any>} adapter
 * @param {boolean} applied
 * @param {string} refusedTurn
 * @param {string} refusedKey
 * @param {string} refusedRunId runId do turno recusado, capturado na recusa
 * @returns {void}
 */
function emitRecoveryWarning(adapter, applied, refusedTurn, refusedKey, refusedRunId) {
  if (!adapter.controls.notice(true, true)) return;
  const view = adapter.controls.view();
  adapter.emitEvent('warning', {
    code: 'OPENCODE_MODEL_UNAVAILABLE',
    /* O turno DONO do aviso (§657 re-checagem): o carimbo do emitEvent é o
       run corrente, que um envio novo já trocou — com ele, o chat carimba
       a marca no turno errado. O payload sobrescreve o carimbo. */
    ...(refusedRunId ? {runId: refusedRunId} : {}),
    message: message(applied ? 'opencode.controls.savedUnavailableRetry' : 'opencode.controls.savedUnavailablePick'),
    /* Identidade do turno recusado (#551): o chat prende a marca no diário
       desse turno e o serviço a grava no descritor logo depois. `turnKey` é
       o id do servidor (ou o uuid local, quando ele não veio). */
    turnId: refusedTurn,
    turnKey: refusedKey,
    applied,
    model: view.model,
    thinkingLevel: view.thinkingLevel,
    /* Seleção ativa explícita (#651): o serviço a grava no descritor pela
       mesma fronteira da escolha do aluno; sem padrão aplicado ela é a
       salva, que é o modelo da sessão (#652). */
    selection: {model: adapter.controls.selection.model, effort: adapter.controls.selection.effort},
  });
}

async function recoverSelection(adapter, saved, refusedTurn, refusedKey, refusedRunId, epoch, deliveryEpoch) {
  const savedSelection = {model: saved, effort: adapter.controls.selection.effort || null};
  const fallback = await adapter.controls.defaultSelection();
  if (!sameRefusal(adapter, saved, refusedTurn, epoch, deliveryEpoch)) return;
  let applied = false;
  /* O padrão igual ao recusado não é saída: o servidor já o negou (#528). */
  if (fallback?.model && fallback.model !== saved) {
    adapter.controls.selection = adapter.controls.resolve({refused: true, fallback, applied: true, saved: savedSelection});
    applied = await applyFallback(adapter);
    if (!sameRefusal(adapter, fallback.model, refusedTurn, epoch, deliveryEpoch)) {
      /* O padrão já está na sessão: mesmo com envio novo ou troca do aluno
         no meio do POST, a seleção aplicada é a ativa do momento e precisa
         chegar ao serviço — senão o descritor volta ao recusado enquanto a
         sessão está no padrão (§657). A troca do aluno, se houve, grava a
         dela logo depois, pela espera que ela faz da recuperação. */
      if (applied) emitRecoveryWarning(adapter, true, refusedTurn, refusedKey, refusedRunId);
      return;
    }
  }
  if (!applied) {
    /* Sem padrão aplicado, a sessão continua com o modelo recusado: o 2.4.6
       recusa `POST /model` com `null` (medido) e a recusa não recria a
       sessão. A escolha ativa continua sendo a salva — o chip não mente
       "automático" — e o próximo turno tenta o padrão de novo (#652). */
    adapter.controls.selection = adapter.controls.resolve({refused: true, fallback, applied: false, saved: savedSelection});
  }
  emitRecoveryWarning(adapter, applied, refusedTurn, refusedKey, refusedRunId);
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
  const refusedKey = String(adapter.runId || refusedTurn || '');
  const refusedRunId = String(adapter.runId || '');
  const saved = String(adapter.turn?.model || adapter.lastTurnModel || '');
  if (!saved || !refusedTurn || adapter.recoveryTurn === refusedTurn) return;
  adapter.recoveryTurn = refusedTurn;
  const recovery = recoverSelection(adapter, saved, refusedTurn, refusedKey, refusedRunId, adapter.selectionEpoch, adapter.deliveryEpoch);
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
