// @ts-check
'use strict';

/* Motor do chat lateral: um canal por chat, com o MESMO transporte do motor
 * principal e ZERO fallback escondido (#721 etapa 2: só OpenCode).
 *
 * - OpenCode: o mesmo `opencode serve` da principal, com descritor e pasta
 *   próprios.
 *
 * O canal só nasce quando o manager pede (envio/aborto/aquecer); abrir/ler não
 * inicia processo. `warm` sobe o processo sem mensagem. Fechar não apaga nada:
 * sessão/descritor continuam recuperáveis. */

const {message} = require('./src/i18n.mjs');
const {invalidValue} = require('./src/error-detail.mjs');
const conversations = require('./src/agents/conversations.cjs');
const {selectionFromChange} = require('./src/agents/opencode-controls.cjs');

/**
 * O canal lateral sobre o serviço nativo do OpenCode.
 * @param {{engine: 'opencode', id: string, service: InstanceType<typeof import('./src/agents/service.cjs').NativeService>,
 *   onEvent: (event: object) => void,
 *   log: (scope: string, line: string) => void}} options
 * @example nativeSideChannel({engine: 'opencode', id: 'sc-1', service, onEvent, log})
 */
function nativeSideChannel({engine, id, service, onEvent, log}) {
  let closed = false;
  service.on('event', (event) => {
    if (!closed) onEvent?.(event);
  });
  let warming = null;
  return {
    engine,
    async warm() {
      if (closed || service.uncertain === true) return;
      if (!warming) {
        warming = service.request('initialize_controls').catch((error) => {
          warming = null;
          throw error;
        });
      }
      await warming;
    },
    /** @param {{text?: any, images?: any}} options */
    async prompt({text, images}) {
      const result = await service.request('prompt', {message: text, ...(Array.isArray(images) && images.length ? {images} : {})});
      return {accepted: true, result};
    },
    async abort() {
      return service.request('abort');
    },
    respond(data) {
      return service.respond(data);
    },
    close() {
      closed = true;
      try {
        service.stop();
      } catch (error) {
        log?.('sidechat', `${id}: falha ao encerrar o ${engine} (${error?.message || error})`);
      }
    },
    isBusy() {
      return service.isRunning();
    },
    isUncertain() {
      return service.uncertain === true;
    },
    messages() {
      /* #653: com as marcas de turno recusado injetadas, como o `get_messages`
         do tutor principal; sem o método (serviço antigo/fake), a lista crua. */
      const list = typeof service.markedMessages === 'function' ? service.markedMessages() : service.messages;
      return Array.isArray(list) ? list : [];
    },
  };
}

/**
 * Canal OpenCode de um chat lateral (#74): descritor nativo próprio no mesmo
 * `opencode serve` da principal. `connect` vem do host do tutor OpenCode, que
 * é o dono do servidor, e devolve o serviço já ligado ao adaptador.
 * @param {{id: string, descriptor: string, runtime: string,
 *   connect: (request: {descriptor: string, record: object, id?: string}) => InstanceType<typeof import('./src/agents/service.cjs').NativeService>,
 *   onEvent: (event: object) => void, log: (scope: string, line: string) => void}} options
 * @example createOpenCodeSideEngine({id, descriptor: descriptor.nativePath, runtime, connect: openCodeTutor.connectSide, onEvent, log})
 */
function createOpenCodeSideEngine({id, descriptor, runtime, connect, onEvent, log} = /** @type {any} */ ({})) {
  if (typeof connect !== 'function') throw Error(invalidValue('connect', connect, 'function (serviço OpenCode do chat lateral)'));
  conversations.recoverNativeConversation(descriptor, {runtime});
  const record = conversations.readNativeConversation(descriptor, {runtime});
  if (!record) throw Error(message('err.sidechat.recordMissing'));
  const service = connect({descriptor, record, id});
  const channel = nativeSideChannel({engine: 'opencode', id, service, onEvent, log});
  /* A troca de modelo do LATERAL (#144) e do tutor do livro (#521): a mesma
     seleção `provider/id` do tutor (`selectionFromChange`), aplicada ao
     serviço deste chat. O patch pode trazer só o modelo, só o esforço, ou os
     dois; o descritor grava o que o motor confirmou pelo `onSelection`. */
  channel.setSelection = async (change) => {
    const controls = await service.request('get_controls');
    const selection = selectionFromChange(controls.selection || {model: null, effort: null}, change);
    await service.request('set_controls', {selection});
    return selection;
  };
  channel.setModel = async (model) => channel.setSelection({model});
  return channel;
}

module.exports = {createOpenCodeSideEngine};
