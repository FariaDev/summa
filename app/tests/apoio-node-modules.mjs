// @ts-check
/* O renderer importa `../node_modules/...`, que no build o alias do Vite
   resolve. Em Node a resolução é redirecionada só neste processo: o link
   `casca-real/node_modules` criado e apagado em disco derrubava testes
   paralelos que importavam o shim naquele instante (CI 49397592750, macOS). */
import {registerHooks} from 'node:module';

const RAIZ_CASCA = new URL('../casca-real/', import.meta.url).href;
const NODE_MODULES_TAURI = new URL('../node_modules/', import.meta.url).href;

/**
 * URL real do módulo que o renderer pede por `../node_modules/`, ou null
 * quando o pedido não é desse tipo.
 * @param {string} pedido @param {string|undefined} urlDoImportador
 * @returns {string|null}
 */
export function redirecionarNodeModulesDaCasca(pedido, urlDoImportador) {
  if (!urlDoImportador?.startsWith(RAIZ_CASCA) || !pedido.startsWith('.')) return null;
  const alvo = new URL(pedido, urlDoImportador).href;
  const prefixo = `${RAIZ_CASCA}node_modules/`;
  return alvo.startsWith(prefixo) ? NODE_MODULES_TAURI + alvo.slice(prefixo.length) : null;
}

/** Liga o redirecionamento no processo do teste que chama. */
export function ligarNodeModulesDaCasca() {
  registerHooks({
    resolve: (pedido, contexto, proximo) =>
      proximo(redirecionarNodeModulesDaCasca(pedido, contexto.parentURL) ?? pedido, contexto),
  });
}
