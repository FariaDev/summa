// @ts-check
/** O diálogo aberto, se houver. A cada tecla vários atalhos perguntam isso:
 *  `querySelector('dialog[open]')` varre a página inteira quando não há nenhum
 *  (~0,65 ms com 200 mensagens); a lista viva só passa pelos diálogos.
 *  @param {Document} [doc] @returns {HTMLDialogElement|null}
 *  @example if (openDialog()) return; */
export function openDialog(doc = document) {
  for (const dialog of doc.getElementsByTagName('dialog')) if (dialog.hasAttribute('open')) return dialog;
  return null;
}
