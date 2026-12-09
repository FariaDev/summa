// @ts-check
import {createModelPicker} from './model-picker-view.mjs';
import {mountModelPickerParts} from './model-picker-parts.mjs';
import {createEffortStrip, effortLevelText} from './effort-strip.mjs';
import {createModelChip, paintModelIndicator} from './model-chip.mjs';
import {shortModelName} from './model-picker.mjs';
import {effortLevelsFor, modelPair} from './model-select.mjs';
import {currentLanguage, t, text} from './ui-text.mjs';
import {onOfflineChange} from './offline-state.mjs';

/* A superfície única do seletor de modelo (#718): chip + popover com a fiação
   de abrir/fechar por clique, seta para baixo, Esc, clique fora e saída do
   foco. O Livros e o aviso do chat lateral montam por aqui (só ids, estado e
   callbacks mudam); o chat principal mantém o singleton do composer sobre o
   `#model-pop` estático e consome `wireModelChipToggle` para o clique e o
   teclado do indicador, porque o popover dele é orquestrado junto com os
   outros cinco do cabeçalho (`tutor-header.mjs`).
   Pintar o chip é decisão única: com modelo escolhido o nível é o do estado
   (ou o padrão automático); sem modelo, o padrão. O lateral não tem faixa de
   esforço e o estado dele não carrega nível, então o chip sai só com o nome,
   como antes. */

/**
 * @typedef {{catalog: Array<import('./model-picker.mjs').CatalogModel>, model: string, effort: string, disabled: boolean, online: boolean, status?: string, engine?: string}} EstadoDaSuperficie estado vivo que o host manda para o chip
 * @typedef {{load: (picker: import('./model-picker-view.mjs').ModelPickerApi) => void, saveRecents: (picker: import('./model-picker-view.mjs').ModelPickerApi) => void, saveFavorites: (picker: import('./model-picker-view.mjs').ModelPickerApi) => void}} SincroniaDeRetratos espelho dos recentes/favoritos do chat (só o Livros sincroniza)
 * @typedef {{chipId: string, idPrefix: string, chipClassName?: string, containerClassName: string}} IdsDaSuperficie ids e classes da instância
 * @typedef {{el: HTMLElement, chip: HTMLButtonElement, pop: HTMLElement, picker: import('./model-picker-view.mjs').ModelPickerApi, search: HTMLInputElement, mostrar: (state: EstadoDaSuperficie, options?: {forcar?: boolean}) => void, pintarChip: (state: EstadoDaSuperficie) => void, abrir: (aberto: boolean, options?: {foco?: boolean}) => void, esconder: () => void}} SuperficieDoSeletor
 */

/**
 * Monta chip, popover, lista e (quando `effort`) a faixa de esforço de uma
 * superfície do seletor. `onPick` só entrega o par {provider, id}: quem
 * confirma a troca é o host, repintando via `mostrar` — com `recentsSync`, o
 * recente confirmado volta ao retrato do chat. `mostrar` pinta o estado; o
 * mesmo estado não repinta a lista. `esconder` some com o chip e o popover.
 * `getState` (quando dado) é relido a cada `abrir(true)`, para quem lê estado
 * vivo; sem ele, o `abrir` repinta do último `mostrar`.
 * @param {{signal: AbortSignal, ids: IdsDaSuperficie, variant?: string, effort?: boolean, engine?: string, onPick: (pick: {provider: string, id: string}) => (void | Promise<void>), onPickEffort?: (level: string) => void, getState?: () => EstadoDaSuperficie | null, recentsSync?: SincroniaDeRetratos, offlineRepaint?: boolean, hooks?: {onOpen?: () => void, onClose?: () => void}}} options
 * @returns {SuperficieDoSeletor}
 * @example
 * const superficie = mountModelPickerSurface({signal, ids: {chipId: 'livros-model-indicator', idPrefix: 'livros-', containerClassName: 'livros-tutor-escolha'}, onPick: ({provider, id}) => trocar({model: {provider, id}})});
 * superficie.mostrar({catalog, model: 'opencode/gpt-5.5', effort: 'high', disabled: false, online: true});
 */
export function mountModelPickerSurface({signal, ids, variant = 'footer', effort = true, engine = 'opencode', onPick, onPickEffort, getState, recentsSync, offlineRepaint = false, hooks = {}}) {
  const box = document.createElement('div');
  box.className = ids.containerClassName;
  box.hidden = true;
  const chip = createModelChip({id: ids.chipId, controls: `${ids.idPrefix}model-pop`, className: ids.chipClassName || ''});
  const parts = mountModelPickerParts(box, {idPrefix: ids.idPrefix, variant, effort});
  const picker = createModelPicker({root: parts.pop, idPrefix: ids.idPrefix, defaultField: false, providerHint: false});
  picker.init({
    /* O host confirma repintando a seleção; só então o pick entra nos
       recentes compartilhados, como no chat (#654). */
    pick: async ({provider, id}) => {
      await onPick({provider, id});
      if (recentsSync && picker.noteModelPicked(provider, id)) recentsSync.saveRecents(picker);
    },
    favoritesChanged: recentsSync ? () => recentsSync.saveFavorites(picker) : undefined,
  });
  const effortStrip = effort ? createEffortStrip(parts.effortStrip, {pick: (level) => onPickEffort?.(level)}) : null;
  box.prepend(chip);
  let visivel = false, /** @type {Array<import('./model-picker.mjs').CatalogModel> | null} */ ultimoCatalogo = null, ultimoModelo = '', ultimoEsforco = '', ultimoTravado = false, ultimoIdioma = '', ultimoOnline = false;
  /** @type {EstadoDaSuperficie | null} */
  let ultimoEstado = null;

  /** Pinta só o chip a partir do estado (nome curto, nível, logo, dica). @param {EstadoDaSuperficie} state */
  function pintarChip(state) {
    const pair = modelPair(state.model);
    const catalog = Array.isArray(state.catalog) ? state.catalog : [];
    const escolhido = pair ? catalog.find((item) => item.provider === pair[0] && item.id === pair[1]) : null;
    /* Sem modelo escolhido, o núcleo imprime "automático" como parte do
       modelo, curto e sem truncar (#616) — o mesmo fato do chat no
       automático. */
    const nome = escolhido ? shortModelName(text(escolhido.name || escolhido.id)) : (pair ? pair[1] : '');
    paintModelIndicator(chip, {online: !!state.online, status: state.status || '', model: nome, level: pair ? (state.effort || 'default') : 'default', provider: pair?.[0] || '', id: pair?.[1] || ''});
  }

  function abrir(aberto, {foco = false} = {}) {
    parts.pop.hidden = !aberto;
    chip.setAttribute('aria-expanded', String(aberto));
    if (!aberto) { hooks.onClose?.(); return; }
    hooks.onOpen?.();
    /* Ao abrir, o estado vivo (ou o último pintado) volta à lista antes da
       busca: retratos do chat recarregam junto quando há sincronia (#654). */
    const state = getState?.() || ultimoEstado;
    if (state) {
      recentsSync?.load(picker);
      picker.render({catalog: state.catalog, engine: state.engine || engine, selected: modelPair(state.model), effort: state.effort || 'default'});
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
  if (offlineRepaint) {
    const offOffline = onOfflineChange(() => {
      if (visivel && ultimoEstado) mostrar(ultimoEstado, {forcar: true});
    });
    signal.addEventListener('abort', offOffline, {once: true});
  }

  /**
   * Pinta o estado vivo da conversa. O mesmo estado não repinta a lista (cada
   * tecla no campo do Livros chama isto); catálogo, modelo, esforço, trava ou
   * idioma novos repintam tudo.
   * @param {EstadoDaSuperficie} state
   * @param {{forcar?: boolean}} [options] repinta mesmo sem mudança (rede voltou/caiu, reabrir pelo aviso)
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
    recentsSync?.load(picker);
    picker.render({catalog, engine: state.engine || engine, selected: pair, effort: nivel || 'default'});
    picker.setDisabled(disabled);
    pintarChip(state);
    if (effortStrip && parts.effortField) {
      const niveis = pair ? ['default', ...effortLevelsFor(catalog, model)] : [];
      const temNiveis = niveis.length > 1;
      parts.effortField.hidden = !temNiveis;
      if (temNiveis) {
        effortStrip.render({
          levels: niveis,
          value: niveis.includes(nivel) ? nivel : 'default',
          label: (level) => effortLevelText(level, state.engine || engine, t),
        });
        effortStrip.setDisabled(disabled);
      }
    }
  }

  /** Some com o chip e fecha o popover (motor sem catálogo ou sem seletor). */
  function esconder() {
    if (!visivel) return;
    visivel = false;
    box.hidden = true;
    abrir(false);
  }

  return {el: box, chip, pop: parts.pop, picker, search: parts.search, mostrar, pintarChip, abrir, esconder};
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

/**
 * O clique e o ArrowDown do indicador do chat principal (#718): clicar
 * alterna (fechar devolve o foco ao indicador), abrir por teclado joga o foco
 * no primeiro campo, abrir pelo mouse não toca no foco. Quem orquestra os
 * popovers (ancorar, medir, fechar os outros) é o `open`/`close` do host.
 * `wireModelChipToggle({chip, isOpen: () => !pop.hidden, open: () => host.open(), close: () => host.close({restoreFocus: true}), focusField})`
 * @param {{chip: HTMLElement, isOpen: () => boolean, open: () => void, close: () => void, focusField: () => void}} wiring
 */
export function wireModelChipToggle({chip, isOpen, open, close, focusField}) {
  chip.addEventListener('click', (event) => {
    if (isOpen()) { close(); return; }
    open();
    /* Aberto por teclado, o foco entra no primeiro campo; pelo mouse o foco
       fica onde está (um select focado à força ganharia anel de foco). */
    if (event.detail === 0) focusField();
  });
  chip.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown') return;
    event.preventDefault();
    if (!isOpen()) open();
    focusField();
  });
}
