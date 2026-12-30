// @ts-check
/* As Configurações ocupam uma aba (redesenho, fatia 4), mas quem as preenche, lê
   e salva ainda fala com um `<dialog>`: `open`, `showModal`, `close`,
   `returnValue` e os eventos `toggle`, `cancel` e `close`. Aqui a seção da folha
   ganha essa mesma cara, sem o modal: não prende o foco nem trava atalhos. */

/**
 * @param {HTMLElement} section
 * @param {{show: () => void, hide: () => void}} stage põe e tira a aba da folha
 * @returns {{requestClose: () => Promise<boolean>}} `false` quando a pessoa preferiu continuar editando
 * @example const settings = mountSettingsSurface(document.querySelector('#settings-dialog'), {show, hide});
 */
export function mountSettingsSurface(section, {show, hide}) {
  const surface = /** @type {HTMLElement & {returnValue: string, showModal: () => void, close: (value?: string) => void}} */ (section);
  /** @type {((closed: boolean) => void)|null} */
  let waiting = null;
  const settle = (/** @type {boolean} */ closed) => {
    waiting?.(closed);
    waiting = null;
  };
  Object.defineProperty(surface, 'open', {configurable: true, get: () => surface.hasAttribute('open')});
  surface.returnValue = '';
  surface.showModal = () => {
    surface.setAttribute('open', '');
    show();
    surface.dispatchEvent(new Event('toggle'));
  };
  surface.close = (value) => {
    if (!surface.hasAttribute('open')) return;
    if (value !== undefined) surface.returnValue = value;
    surface.removeAttribute('open');
    surface.dispatchEvent(new Event('close'));
    if (waiting) settle(true);
    else hide();
  };
  return {
    requestClose() {
      if (!surface.hasAttribute('open')) return Promise.resolve(true);
      settle(false);
      const answer = new Promise((resolve) => {
        waiting = resolve;
      });
      /* Com mudança pendente, o `settings.mjs` segura o evento e pergunta; se a
         resposta for descartar, ele chama `close`. */
      if (surface.dispatchEvent(new Event('cancel', {cancelable: true}))) surface.close('cancel');
      return /** @type {Promise<boolean>} */ (answer);
    },
  };
}
