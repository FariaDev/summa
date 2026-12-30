// @ts-check
import {S, toast} from '../state.mjs';
import {mountModelPickerSurface} from '../model-picker-surface.mjs';
import {modelRecentsSnapshot, modelFavoritesSnapshot, modelListChange} from '../model-picker-ui.mjs';
import {confirmPaidModel} from '../study/free-models-loader.mjs';
import {message} from '../i18n.mjs';

/* O nome do modelo abaixo da caixa da conversa à parte: abre o mesmo seletor do
   tutor e troca o modelo SÓ desta conversa (`sidechat-set-model`). Ela nasce com
   o modelo da principal. Não há esforço: o motor não troca o nível aqui. O
   popover mora dentro do painel, porque na janela solta só o painel aparece. */

/**
 * Monta a linha do modelo. `paint` repinta do estado; `open` abre a lista (o
 * aviso do limite do grátis chama).
 * @param {{state: {id: string, model: string, engine: string, busy: boolean, uncertain: boolean}, api: () => any, changed?: () => void}} deps
 * @returns {{el: HTMLElement, paint: () => void, open: () => boolean, close: () => void}}
 * @example const model = createSidechatModel({state, api: () => window.desk}); composer.append(model.el);
 */
export function createSidechatModel({state, api, changed}) {
  let busy = false;
  const engineOf = () => state.engine || S.engine;
  const catalog = () => (Array.isArray(S.modelCatalog) ? S.modelCatalog : []);
  const facts = () => ({
    catalog: catalog(), model: state.model, effort: '', engine: engineOf(), online: true,
    disabled: busy || !state.id || state.busy || state.uncertain,
  });
  /** @param {'recents' | 'favorites'} list @param {import('../model-picker-view.mjs').ModelPickerApi} picker */
  const share = (list, picker) => {
    const before = list === 'recents' ? modelRecentsSnapshot() : modelFavoritesSnapshot();
    const after = list === 'recents' ? picker.recentsSnapshot() : picker.favoritesSnapshot();
    const detail = modelListChange(list, engineOf(), before, after);
    if (detail) window.dispatchEvent(new CustomEvent('desk-model-list', {detail}));
  };
  const surface = mountModelPickerSurface({
    signal: new AbortController().signal,
    ids: {chipId: 'sidechat-model-indicator', idPrefix: 'sidechat-', containerClassName: 'sidechat-model'},
    variant: 'footer', effort: false, offlineRepaint: true,
    getState: facts,
    onPick: apply,
    recentsSync: {
      load: (picker) => { picker.loadRecents(modelRecentsSnapshot()); picker.loadFavorites(modelFavoritesSnapshot()); },
      saveRecents: (picker) => share('recents', picker),
      saveFavorites: (picker) => share('favorites', picker),
    },
  });

  function paint() {
    if (S.legacySession || !catalog().length) { surface.esconder(); return; }
    surface.mostrar(facts());
  }

  /** @param {{provider: string, id: string, zenPaid?: boolean}} pick */
  async function apply({provider, id, zenPaid}) {
    /* A resposta vale só para a conversa que pediu: trocar de sessão no meio
       não grava o modelo na conversa nova (#623). */
    const session = state.id;
    if (!session || busy) return;
    if (typeof api()?.sidechatSetModel !== 'function') { toast(message('sidechat.err.bridge')); return; }
    if (zenPaid && !(await confirmPaidModel())) return;
    if (state.id !== session) return;
    busy = true;
    paint();
    try {
      const payload = await api().sidechatSetModel({id: session, model: {provider, id}});
      if (state.id === session) { state.model = String(payload?.model || `${provider}/${id}`); changed?.(); }
    } catch (error) {
      if (state.id === session) toast(/** @type {Error} */ (error).message);
    } finally {
      busy = false;
      paint();
    }
  }

  function open() {
    paint();
    if (surface.el.hidden) return false;
    surface.abrir(true, {foco: true});
    return true;
  }

  return {el: surface.el, paint, open, close: () => surface.abrir(false)};
}
