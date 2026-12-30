// @ts-check
import {mountModelPickerSurface} from '../model-picker-surface.mjs';
import {modelRecentsSnapshot, modelFavoritesSnapshot, loadModelRecents, loadModelFavorites} from '../model-picker-ui.mjs';

/* O chip de modelo e esforço no rodapé do campo do Livros (#548): desde a
   #718 é um adaptador fino da superfície única (`model-picker-surface.mjs`),
   que concentra chip, popover, clique/tecla e o `wirePopoverDismiss`. Aqui
   ficam só os fatos do Livros: a escolha não é guardada aqui — `pick` e
   `pickEffort` entregam a troca ao host, que a grava no descritor do livro
   (#521) — e os recentes/favoritos são os do chat (#654): esta instância lê
   o retrato do seletor do composer ao pintar e devolve pick/estrela para
   ele, persistindo pelo `guardar` do host. A variação é `variant: 'footer'`:
   o popover abre acima do campo, sem o campo de padrão e sem a dica de
   outro provedor. */

/** @typedef {{catalog: Array<import('../model-picker.mjs').CatalogModel>, model: string, effort: string, disabled: boolean, online: boolean}} EstadoDaEscolha estado vivo que o host manda para o chip */

/**
 * Monta o chip e o popover do tutor do livro; `pick` e `pickEffort` recebem a
 * troca e chamam o host. `mostrar` pinta o estado; `esconder` some com o chip e
 * o popover (sem catálogo, ou motor sem seletor).
 * @param {{signal: AbortSignal, pick: (pick: {provider: string, id: string}) => (void | Promise<void>), pickEffort: (level: string) => void, guardar?: () => void}} wiring
 * @returns {{box: HTMLElement, mostrar: (state: EstadoDaEscolha) => void, esconder: () => void}}
 * @example
 * const escolha = montarEscolhaDoLivro({
 *   signal,
 *   pick: ({provider, id}) => trocar({model: {provider, id}}),
 *   pickEffort: (level) => trocar({level}),
 * });
 * escolha.mostrar({catalog, model: 'opencode/gpt-5.5', effort: 'high', disabled: false, online: true});
 */
export function montarEscolhaDoLivro({signal, pick, pickEffort, guardar}) {
  /* Sem o popover do chat na página, os retratos seriam de uma instância
     descartável: sincronizar apagaria os recentes guardados. */
  const temSeletorDoChat = () => typeof document !== 'undefined' && !!document.querySelector('#model-pop');
  const superficie = mountModelPickerSurface({
    signal,
    ids: {chipId: 'livros-model-indicator', idPrefix: 'livros-', chipClassName: 'livros-tutor-modelo', containerClassName: 'livros-tutor-escolha'},
    variant: 'footer',
    effort: true,
    onPick: pick,
    onPickEffort: pickEffort,
    offlineRepaint: true,
    recentsSync: {
      load: (picker) => {
        if (!temSeletorDoChat()) return;
        picker.loadRecents(modelRecentsSnapshot());
        picker.loadFavorites(modelFavoritesSnapshot());
      },
      saveRecents: (picker) => {
        if (!temSeletorDoChat()) return;
        loadModelRecents(picker.recentsSnapshot());
        guardar?.();
      },
      saveFavorites: (picker) => {
        if (!temSeletorDoChat()) return;
        loadModelFavorites(picker.favoritesSnapshot());
        guardar?.();
      },
    },
  });
  return {box: superficie.el, mostrar: superficie.mostrar, esconder: superficie.esconder};
}
