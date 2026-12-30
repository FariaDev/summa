// @ts-check
/* Altura do campo de texto onde o motor não tem `field-sizing: content`: o
   WebKitGTK do Ubuntu e do Debian LTS. Sem isto o campo fica em uma linha e o
   texto do Plano, com `overflow: hidden`, some. No Mac e no Windows não liga. */

/**
 * Faz o campo acompanhar o texto; o teto continua sendo o `max-height` do CSS.
 * @param {HTMLTextAreaElement} field
 * @param {{supported?: boolean, Observer?: typeof ResizeObserver}} [env] trocado nos testes
 * @returns {void}
 * @example growField(textarea)
 */
export function growField(field, {supported = globalThis.CSS?.supports?.('field-sizing', 'content') === true, Observer = globalThis.ResizeObserver} = {}) {
  if (supported) return;
  const fit = () => {
    field.style.height = 'auto';
    /* Fora da tela a altura é zero: quem cuida é o observador, ao aparecer. */
    field.style.height = field.scrollHeight ? `${field.scrollHeight + field.offsetHeight - field.clientHeight}px` : '';
  };
  field.addEventListener('input', fit);
  /* Limpar o campo ou devolver um rascunho pelo código não dispara `input`. */
  const value = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value');
  if (value?.get && value.set) {
    const {get, set} = value;
    Object.defineProperty(field, 'value', {
      configurable: true,
      get() { return get.call(field); },
      set(text) { set.call(field, text); fit(); },
    });
  }
  /* Só a largura refaz a conta: a altura é o próprio resultado dela. */
  let width = 0;
  if (Observer) new Observer(() => {
    if (field.clientWidth === width) return;
    width = field.clientWidth;
    fit();
  }).observe(field);
}
