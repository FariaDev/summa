// @ts-check
/* Imagem colada de um lugar só. No Linux o WebKit avisa que a pessoa colou, mas
   entrega o evento sem a imagem: ali quem lê a área de transferência é o app. */

const onLinux = () => document.documentElement.dataset?.platform === 'linux';

/** As imagens que vieram no evento. @param {DataTransfer | null | undefined} clipboard @returns {File[]} */
export function pastedImages(clipboard) {
  return /** @type {File[]} */ ([...clipboard?.items || []]
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/')).map((item) => item.getAsFile()).filter(Boolean));
}

/**
 * O evento de colar pode ter escondido o que veio: Linux, sem arquivo e sem texto. Com uma
 * imagem na área, o WebKit de lá não mostra nem a imagem nem o texto copiado junto dela.
 * @param {DataTransfer | null | undefined} clipboard
 * @example hidesPaste(event.clipboardData) // true ao colar um print no Linux
 */
export function hidesPaste(clipboard) {
  return Boolean(clipboard) && onLinux() && ![...clipboard?.items || []].some((item) => item.kind === 'file')
    && !clipboard?.getData('text/plain') && !clipboard?.getData('text/uri-list');
}

/** O que o evento escondeu. O texto vence: copiado junto com imagem, cola como texto. @returns {Promise<{text: string, files: File[]}>} */
export async function readHiddenPaste() {
  const read = await window.desk.readClipboard().catch(() => null);
  if (read?.texto || !read?.png) return {text: read?.texto || '', files: []};
  const bytes = Uint8Array.from(atob(read.png), (char) => char.charCodeAt(0));
  return {text: '', files: [new File([bytes], 'image.png', {type: 'image/png'})]};
}
