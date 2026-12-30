// @ts-check
import {parseMessage} from './i18n.mjs';
import {t} from './ui-text.mjs';
import {onOfflineChange} from './offline-state.mjs';

/* Aviso de sem internet, na linha acima da caixa de mensagem. Quem diz que
   faltou rede é o pedido ao tutor que falhou por conexão: `navigator.onLine`
   erra, e um modelo local responde sem internet. O aviso só informa; enviar
   continua livre. Sai quando o tutor responde, quando a rede volta ou quando a
   pessoa troca de modelo. */

/**
 * @param {() => void} changed chamado quando o aviso muda
 * @example const notice = createConnectionNotice(() => {}); notice.failed('…');
 */
export function createConnectionNotice(changed) {
  let down = false, dismissed = false;
  let gate = () => true;
  const visible = () => down && !dismissed && gate();
  return {
    /** Onde o aviso pode aparecer. @param {() => boolean} rule */
    allowWhen(rule) { gate = rule; },
    /**
     * Um turno falhou. Só a falha de conexão liga o aviso.
     * @param {unknown} message frase marcada do catálogo
     * @returns {boolean} se o aviso está à vista, e outro repetiria o mesmo
     */
    failed(message) {
      if (parseMessage(String(message ?? ''))?.key !== 'opencode.event.network') return false;
      down = true;
      changed();
      return visible();
    },
    /** O tutor respondeu ou a rede voltou: a próxima queda avisa de novo. */
    restored() {
      if (!down) return;
      down = dismissed = false;
      changed();
    },
    /** @returns {import('./context-notice.mjs').Notice[]} */
    notices() {
      if (!visible()) return [];
      return [{id: 'offline', text: t('context.offline'), actions: [
        {text: t('context.offline.dismiss'), run: () => { dismissed = true; changed(); }},
      ]}];
    },
  };
}

export const connectionNotice = createConnectionNotice(() => window.dispatchEvent(new Event('desk-context-notice')));
onOfflineChange((offline) => { if (!offline) connectionNotice.restored(); });
