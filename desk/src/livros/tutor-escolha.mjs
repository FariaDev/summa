// @ts-check
import {createModelPicker} from '../model-picker-view.mjs';
import {mountModelPickerParts} from '../model-picker-parts.mjs';
import {createEffortStrip, effortLevelText} from '../effort-strip.mjs';
import {createModelChip, paintModelChip} from '../model-chip.mjs';
import {modelPair, shortModelName} from '../model-picker.mjs';
import {effortLevelsFor} from '../model-select.mjs';
import {currentLanguage, t, text} from '../ui-text.mjs';

/* O chip de modelo e esforço no rodapé do campo do Livros (#548): a mesma
   marca do composer e o mesmo popover, com a lista, a busca e a faixa de
   esforço do componente do chat (`model-picker-view.mjs`). A escolha não é
   guardada aqui: `pick` e `pickEffort` entregam a troca ao host, que a grava no
   descritor do livro (#521). A variação é `variant: 'footer'`: o popover abre
   acima do campo, sem o campo de padrão e sem a dica de outro provedor. */

/**
 * Monta o chip e o popover do tutor do livro; `pick` e `pickEffort` recebem a
 * troca e chamam o host. `mostrar` pinta o estado; `esconder` some com os dois
 * (sem catálogo, ou motor sem seletor).
 * `const escolha = montarEscolhaDoLivro({signal, pick: ({model}) => trocar(model), pickEffort: (level) => trocar({level})}); escolha.mostrar({catalog, model: 'opencode/gpt-5.5', effort: 'high', disabled: false})`
 * @param {{signal: AbortSignal, pick: (pick: {provider: string, id: string}) => void, pickEffort: (level: string) => void}} wiring
 * @returns {{box: HTMLElement, mostrar: (state: {catalog: Array<any>, model: string, effort: string, disabled: boolean}) => void, esconder: () => void}}
 */
export function montarEscolhaDoLivro({signal, pick, pickEffort}) {
  const box = document.createElement('div');
  box.className = 'livros-tutor-escolha';
  box.hidden = true;
  const chip = createModelChip({id: 'livros-model-indicator', controls: 'livros-model-pop', className: 'livros-tutor-modelo'});
  const parts = mountModelPickerParts(box, {idPrefix: 'livros-', variant: 'footer'});
  const picker = createModelPicker({root: parts.pop, idPrefix: 'livros-', defaultField: false, providerHint: false});
  picker.init({
    pick: ({provider, id}) => pick({provider, id}),
  });
  const effort = createEffortStrip(parts.effortStrip, {pick: pickEffort});
  box.prepend(chip);
  let visivel = false, /** @type {Array<any> | null} */ ultimoCatalogo = null, ultimoModelo = '', ultimoEsforco = '', ultimoTravado = false, ultimoIdioma = '';

  function abrir(aberto, {foco = false} = {}) {
    parts.pop.hidden = !aberto;
    chip.setAttribute('aria-expanded', String(aberto));
    if (!aberto) return;
    picker.resetSearch();
    if (foco) parts.search.focus();
  }

  chip.addEventListener('click', (event) => abrir(parts.pop.hidden, {foco: event.detail === 0}));
  document.addEventListener('pointerdown', (event) => {
    if (parts.pop.hidden || !(event.target instanceof Node)) return;
    if (parts.pop.contains(event.target) || chip.contains(event.target)) return;
    abrir(false);
  }, {signal});
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || parts.pop.hidden) return;
    event.preventDefault();
    const dentro = parts.pop.contains(document.activeElement);
    abrir(false);
    if (dentro) chip.focus();
  }, {signal});
  parts.pop.addEventListener('focusout', (event) => {
    const next = event.relatedTarget;
    if (parts.pop.hidden || !(next instanceof Element)) return;
    if (parts.pop.contains(next) || next === chip) return;
    abrir(false);
  }, {signal});

  /**
   * Pinta o estado vivo da conversa. O mesmo estado não repinta a lista (cada
   * tecla no campo chama isto); catálogo, modelo, esforço, trava ou idioma
   * novos repintam tudo.
   * @param {{catalog: Array<any>, model: string, effort: string, disabled: boolean}} state
   */
  function mostrar({catalog, model, effort: nivel, disabled}) {
    const idioma = currentLanguage();
    if (visivel && catalog === ultimoCatalogo && model === ultimoModelo && nivel === ultimoEsforco && disabled === ultimoTravado && idioma === ultimoIdioma) return;
    visivel = true;
    box.hidden = false;
    ultimoCatalogo = catalog;
    ultimoModelo = model;
    ultimoEsforco = nivel;
    ultimoTravado = disabled;
    ultimoIdioma = idioma;
    const pair = modelPair(model);
    picker.render({catalog, engine: 'opencode', selected: pair, effort: nivel || 'default'});
    picker.setDisabled(disabled);
    const escolhido = pair ? catalog.find((item) => item.provider === pair[0] && item.id === pair[1]) : null;
    const nome = escolhido ? shortModelName(text(escolhido.name || escolhido.id)) : (pair ? pair[1] : t('opencode.model.default'));
    paintModelChip(chip, {model: nome, level: pair ? (nivel || 'default') : '', provider: pair?.[0] || '', id: pair?.[1] || ''});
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
