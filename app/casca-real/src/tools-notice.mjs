// @ts-check
import {t} from './ui-text.mjs';

/* Aviso de que o tutor está sem as ferramentas da Summa, na linha acima da
   caixa de mensagem. Sem ele, o tutor devolvia um HTML para salvar à mão e a
   pessoa não sabia que algo tinha falhado. Vale por conversa e fica até as
   ferramentas voltarem; cada mensagem enviada também tenta religar. */

/**
 * @param {{changed: () => void, conversation: () => string, retry: () => Promise<{ok?: boolean} | undefined>}} deps
 * @example const notice = createToolsNotice({changed: () => {}, conversation: () => 'c', retry: async () => ({ok: true})});
 */
export function createToolsNotice({changed, conversation, retry}) {
  /** @type {Set<string>} */
  const down = new Set();
  /** @type {Set<string>} */
  const trying = new Set();
  const again = async (/** @type {string} */ id) => {
    trying.add(id);
    changed();
    try {
      if ((await retry())?.ok === true) down.delete(id);
    } catch { /* o aviso continua à vista */ } finally {
      trying.delete(id);
      changed();
    }
  };
  return {
    /** @param {unknown} id conversa sem ferramentas */
    failed(id) { down.add(String(id || '')); changed(); },
    /** @param {unknown} id conversa em que elas voltaram */
    ready(id) { if (down.delete(String(id || ''))) changed(); },
    /** @returns {import('./context-notice.mjs').Notice[]} */
    notices() {
      const id = conversation();
      if (trying.has(id)) return [{id: 'tools', text: t('context.tools.trying'), actions: []}];
      if (!down.has(id)) return [];
      return [{id: 'tools', text: t('context.tools'), actions: [{text: t('context.tools.retry'), run: () => { void again(id); }}]}];
    },
  };
}
