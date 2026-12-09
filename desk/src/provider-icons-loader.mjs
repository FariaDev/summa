// @ts-check
/* Logos de provedor sob demanda (#640): o catálogo de caminhos
   (`provider-icons.mjs`, 94 KiB) só entra no primeiro uso de verdade — o
   seletor de modelo aberto ou o chip com provedor para pintar. Antes disso,
   as mesmas fachadas devolvem o monograma (`provider-monogram.mjs`), que já
   é a cara de quem não tem logo; o chip repinta com o logo quando o catálogo
   chega. Quem abre o seletor espera `load()` antes de pintar: logo cheio na
   primeira pintura, sem troca no meio. */
import {createLazyModule} from './lazy-module.mjs';
import {monogramSpan} from './provider-monogram.mjs';

/**
 * Cria a fachada dos logos de provedor.
 * @param {() => Promise<typeof import('./provider-icons.mjs')>} [importModule]
 * @returns {{load: () => Promise<typeof import('./provider-icons.mjs')>, ready: () => boolean,
 *   providerIcon: (provider: string, name?: string) => string,
 *   vendorIcon: (modelId: string, vendor: string) => string,
 *   choiceIcon: (provider: string, modelId: string, name?: string) => string}}
 * @example const icons = createProviderIconsLoader(); icons.providerIcon('xai') // monograma, até load()
 */
export function createProviderIconsLoader(importModule = () => import('./provider-icons.mjs')) {
  const lazy = createLazyModule({importModule});
  return {
    load: () => lazy.load(),
    ready: () => lazy.ready(),
    providerIcon: (provider, name = provider) => lazy.current()?.providerIcon(provider, name) ?? monogramSpan(provider, name),
    vendorIcon: (modelId, vendor) => lazy.current()?.vendorIcon(modelId, vendor) ?? monogramSpan(vendor, vendor),
    choiceIcon: (provider, modelId, name = provider) => !provider ? '' : (lazy.current()?.choiceIcon(provider, modelId, name) ?? monogramSpan(provider, name)),
  };
}

const icons = createProviderIconsLoader();

/** Carrega o catálogo de logos uma vez (94 KiB); as fachadas síncronas passam a devolver o logo.
 * @returns {Promise<typeof import('./provider-icons.mjs')>} o módulo carregado
 * @example await loadProviderIcons();
 */
export const loadProviderIcons = () => icons.load();

/** Se o catálogo de logos já chegou.
 * @returns {boolean}
 * @example providerIconsReady() // false na abertura
 */
export const providerIconsReady = () => icons.ready();

/** O logo do provedor, ou o monograma enquanto o catálogo não chega.
 * @param {string} provider id do provedor no catálogo
 * @param {string} [name] nome mostrado (o id cru, sem nome conhecido)
 * @returns {string} `providerIcon('anthropic')` → logo ou `'<span class="provider-mono" …>'`
 * @example providerIcon('anthropic')
 */
export const providerIcon = (provider, name = provider) => icons.providerIcon(provider, name);

/** O logo do fabricante de um subgrupo, ou o monograma enquanto o catálogo não chega.
 * @param {string} modelId id de um modelo dele @param {string} vendor nome do fabricante
 * @returns {string}
 * @example vendorIcon('x-ai/grok-5', 'xAI')
 */
export const vendorIcon = (modelId, vendor) => icons.vendorIcon(modelId, vendor);

/** O logo do modelo em uso para o chip, ou o monograma enquanto o catálogo não chega; `''` sem provedor.
 * @param {string} provider id do provedor no catálogo @param {string} modelId id do modelo no catálogo @param {string} [name] nome mostrado do provedor
 * @returns {string}
 * @example choiceIcon('anthropic', '')
 */
export const choiceIcon = (provider, modelId, name = provider) => icons.choiceIcon(provider, modelId, name);
