// @ts-check
import {createModelPicker} from '../model-picker-view.mjs';
import {mountModelPickerParts} from '../model-picker-parts.mjs';
import {createEffortStrip, effortLevelText} from '../effort-strip.mjs';
import {createModelChip, paintModelIndicator} from '../model-chip.mjs';
import {shortModelName} from '../model-picker.mjs';
import {effortLevelsFor, modelPair} from '../model-select.mjs';
import {currentLanguage, t, text} from '../ui-text.mjs';
import {onOfflineChange} from '../offline-state.mjs';
import {modelRecentsSnapshot, modelFavoritesSnapshot, loadModelRecents, loadModelFavorites} from '../model-picker-ui.mjs';

/* O chip de modelo e esforço no rodapé do campo do Livros (#548): a mesma
   marca do composer e o mesmo popover, com a lista, a busca e a faixa de
   esforço do componente do chat (`model-picker-view.mjs`). A escolha não é
   guardada aqui: `pick` e `pickEffort` entregam a troca ao host, que a grava no
   descritor do livro (#521). A variação é `variant: 'footer'`: o popover abre
   acima do campo, sem o campo de padrão e sem a dica de outro provedor. */

/** @typedef {{catalog: Array<import('../model-picker.mjs').CatalogModel>, model: string, effort: string, disabled: boolean, online: boolean}} EstadoDaEscolha estado vivo que o host manda para o chip */

/**
 * Monta o chip e o popover do tutor do livro; `pick` e `pickEffort` recebem a
 * troca e chamam o host. `mostrar` pinta o estado; `esconder` some com o chip e
 * o popover (sem catálogo, ou motor sem seletor). Recentes e favoritos são os
 * do chat (#654): esta instância lê o retrato do seletor do composer ao pintar
 * e devolve pick/estrela para ele, persistindo pelo `guardar` do host.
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
  const box = document.createElement('div');
  box.className = 'livros-tutor-escolha';
  box.hidden = true;
  const chip = createModelChip({id: 'livros-model-indicator', controls: 'livros-model-pop', className: 'livros-tutor-modelo'});
  const parts = mountModelPickerParts(box, {idPrefix: 'livros-', variant: 'footer'});
  const picker = createModelPicker({root: parts.pop, idPrefix: 'livros-', defaultField: false, providerHint: false});
  /* Sem o popover do chat na página, os retratos seriam de uma instância
     descartável: sincronizar apagaria os recentes guardados. */
  const temSeletorDoChat = () => typeof document !== 'undefined' && !!document.querySelector('#model-pop');
  const sincronizarRecentes = () => { if (temSeletorDoChat()) { loadModelRecents(picker.recentsSnapshot()); guardar?.(); } };
  const sincronizarFavoritos = () => { if (temSeletorDoChat()) { loadModelFavorites(picker.favoritesSnapshot()); guardar?.(); } };
  const carregarRetratos = () => {
    if (!temSeletorDoChat()) return;
    picker.loadRecents(modelRecentsSnapshot());
    picker.loadFavorites(modelFavoritesSnapshot());
  };
  picker.init({
    /* O host confirma repintando a seleção; só então o pick entra nos
       recentes compartilhados, como no chat (#654). */
    pick: async ({provider, id}) => {
      await pick({provider, id});
      if (picker.noteModelPicked(provider, id)) sincronizarRecentes();
    },
    favoritesChanged: sincronizarFavoritos,
  });
  const effort = createEffortStrip(parts.effortStrip, {pick: pickEffort});
  box.prepend(chip);
  let visivel = false, /** @type {Array<import('../model-picker.mjs').CatalogModel> | null} */ ultimoCatalogo = null, ultimoModelo = '', ultimoEsforco = '', ultimoTravado = false, ultimoIdioma = '', ultimoOnline = false;
  /** @type {EstadoDaEscolha | null} */
  let ultimoEstado = null;

  function abrir(aberto, {foco = false} = {}) {
    parts.pop.hidden = !aberto;
    chip.setAttribute('aria-expanded', String(aberto));
    if (!aberto) return;
    /* Ao abrir, os retratos do chat podem ter mudado desde a última pintura
       (pick/favorito no composer): recarrega e repinta antes da busca (#654). */
    if (ultimoEstado) {
      carregarRetratos();
      picker.render({catalog: ultimoEstado.catalog, engine: 'opencode', selected: modelPair(ultimoEstado.model), effort: ultimoEstado.effort || 'default'});
    }
    picker.resetSearch();
    if (foco) parts.search.focus();
  }

  chip.addEventListener('click', (event) => abrir(parts.pop.hidden, {foco: event.detail === 0}));
  chip.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown') return;
    event.preventDefault();
    abrir(true, {foco: true});
  }, {signal});
  wirePopoverDismiss({chip, pop: parts.pop, signal, close: () => abrir(false), focusChip: () => chip.focus()});
  const offOffline = onOfflineChange(() => {
    if (visivel && ultimoEstado) mostrar(ultimoEstado, {forcar: true});
  });
  signal.addEventListener('abort', offOffline, {once: true});

  /**
   * Pinta o estado vivo da conversa. O mesmo estado não repinta a lista (cada
   * tecla no campo chama isto); catálogo, modelo, esforço, trava ou idioma
   * novos repintam tudo.
   * @param {EstadoDaEscolha} state
   * @param {{forcar?: boolean}} [options] repinta mesmo sem mudança (rede voltou/caiu)
   */
  function mostrar(state, {forcar = false} = {}) {
    const {catalog, model, effort: nivel, disabled, online} = state;
    const idioma = currentLanguage();
    if (!forcar && visivel && catalog === ultimoCatalogo && model === ultimoModelo && nivel === ultimoEsforco && disabled === ultimoTravado && idioma === ultimoIdioma && online === ultimoOnline) return;
    ultimoEstado = state;
    visivel = true;
    box.hidden = false;
    ultimoCatalogo = catalog;
    ultimoModelo = model;
    ultimoEsforco = nivel;
    ultimoTravado = disabled;
    ultimoIdioma = idioma;
    ultimoOnline = online;
    const pair = modelPair(model);
    carregarRetratos();
    picker.render({catalog, engine: 'opencode', selected: pair, effort: nivel || 'default'});
    picker.setDisabled(disabled);
    const escolhido = pair ? catalog.find((item) => item.provider === pair[0] && item.id === pair[1]) : null;
    /* Sem modelo escolhido, o host passa o mesmo fato do chat no automático
       (`state.mjs#setTutorChoice('', 'default')`): o núcleo imprime
       "automático" como parte do modelo, curto e sem truncar (#616). */
    const nome = escolhido ? shortModelName(text(escolhido.name || escolhido.id)) : (pair ? pair[1] : '');
    paintModelIndicator(chip, {online: !!online, status: '', model: nome, level: pair ? (nivel || 'default') : 'default', provider: pair?.[0] || '', id: pair?.[1] || ''});
    const niveis = pair ? ['default', ...effortLevelsFor(catalog, model)] : [];
    const temNiveis = niveis.length > 1;
    if (parts.effortField) parts.effortField.hidden = !temNiveis;
    if (temNiveis) {
      effort.render({
        levels: niveis,
        value: niveis.includes(nivel) ? nivel : 'default',
        label: (level) => effortLevelText(level, 'opencode', t),
      });
      effort.setDisabled(disabled);
    }
  }

  /** Some com o chip e fecha o popover (motor sem catálogo ou sem seletor). */
  function esconder() {
    if (!visivel) return;
    visivel = false;
    box.hidden = true;
    abrir(false);
  }

  return {box, mostrar, esconder};
}

/**
 * Fecha o popover por Esc, clique fora ou saída do foco. O guard do Esc é o
 * mesmo do leitor (`leitor.mjs`): `defaultPrevented` e um `dialog[open]` por
 * cima (Configurações) vencem, para o Esc do diálogo não fechar o seletor.
 * `doc` é injetável no teste; os três listeners saem juntos no `signal.abort`.
 * @param {{chip: HTMLElement, pop: HTMLElement, signal: AbortSignal, close: () => void, focusChip?: () => void, doc?: Document}} wiring
 */
export function wirePopoverDismiss({chip, pop, signal, close, focusChip = () => {}, doc = document}) {
  doc.addEventListener('pointerdown', (event) => {
    if (pop.hidden || !(event.target instanceof Node)) return;
    if (pop.contains(event.target) || chip.contains(event.target)) return;
    close();
  }, {signal});
  doc.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
    if (doc.querySelector('dialog[open]') || pop.hidden) return;
    event.preventDefault();
    const dentro = pop.contains(doc.activeElement);
    close();
    if (dentro) focusChip();
  }, {signal});
  pop.addEventListener('focusout', (event) => {
    const next = event.relatedTarget;
    if (pop.hidden || !(next instanceof Element)) return;
    if (pop.contains(next) || next === chip) return;
    close();
  }, {signal});
}
