// @ts-check
'use strict';

/* Recusa de modelo NO TURNO (#528): o adaptador troca a escolha pelo padrão e
   avisa; o serviço refaz a MESMA pergunta uma vez, pelo revert por fronteira
   do #164, para o aluno não reenviar nem ficar com a pergunta duplicada.
   Sem padrão (`retry: false`), nada é reenviado. */

/**
 * Arma o refazer quando o adaptador conseguiu aplicar o padrão ao turno.
 * @param {Record<string, any>} service
 * @returns {void}
 */
function armModelRetry(service) {
  service._modelRetryArmed = true;
  mayRetryModelTurn(service);
}

/**
 * Dispara o refazer uma única vez, quando o turno recusado já terminou e o
 * tutor está ocioso. Um envio novo do aluno desarma antes daqui.
 * @param {Record<string, any>} service
 * @returns {void}
 */
function mayRetryModelTurn(service) {
  if (!service._modelRetryArmed || service._modelRetryScheduled || service._busy() || service.uncertain) return;
  service._modelRetryArmed = false;
  service._modelRetryScheduled = true;
  queueMicrotask(() => {
    service._modelRetryScheduled = false;
    if (service._stopped || service._busy()) return;
    service.retryLastTurn().catch((error) => service.emit('event', {type: 'desk_warn', message: error?.message || String(error)}));
  });
}

export {armModelRetry, mayRetryModelTurn};
