// @ts-check
import {S, toast} from './state.mjs';
import {t} from './ui-text.mjs';

/* Voltar do cartão para a página do caderno: a Summa pede e o Ambitus abre
   (`openPage` em `ambitus-shim.mjs`). Aqui ficam o botão ocupado e o aviso. */

/** Por que não abriu → a frase. Sem frase própria, "não respondeu". @type {Record<string, string>} */
const REASONS = {
  'not-launched': 'ambitus.open.notFound',
  outdated: 'ambitus.open.outdated',
  'caderno-nao-encontrado': 'ambitus.open.noNotebook',
  'pagina-nao-encontrada': 'ambitus.open.noPage',
  'nao-abriu': 'ambitus.open.failed',
  'pedido-invalido': 'ambitus.open.failed',
};

/**
 * Abre no Ambitus a página do cartão. O caderno que mudou de pasta volta com o
 * caminho novo, e o cartão passa a usá-lo.
 * @param {import('./notebook-facts.mjs').NotebookFact} item
 * @param {HTMLElement} button o cartão clicado
 * @returns {Promise<void>}
 * @example await openNotebookPage({nome: 'Limites', pagina: 2, caminho: '/c/Limites.xopp'}, button)
 */
export async function openNotebookPage(item, button) {
  if (button.getAttribute('aria-busy') === 'true') return;
  button.setAttribute('aria-busy', 'true');
  if (!S.ambitusLink) toast(t('ambitus.open.starting'));
  const {caminho, pagina, paginaId, recorte} = item;
  try {
    const result = await window.desk.ambitusOpenPage({caminho, pagina, paginaId, recorte});
    if (result?.ok) {
      item.caminho = result.caminho;
      if (!result.exata) toast(t('ambitus.open.otherPage', {page: result.pagina}));
    } else if (result?.reason !== 'replaced') {
      toast(t(REASONS[result?.reason] || 'err.ambitus.noAnswer'));
    }
  } catch {
    toast(t('err.ambitus.noAnswer'));
  } finally {
    button.removeAttribute('aria-busy');
  }
}
