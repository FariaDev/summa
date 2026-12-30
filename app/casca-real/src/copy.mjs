// @ts-check
import {message} from './i18n.mjs';

/* Copiar de um lugar só. No Linux o WebKit diz que copiou mesmo quando nada
   chegou à área de transferência: ali o app copia, lê de volta e só então
   confirma. Falha vira erro com texto pronto para mostrar. */

const onLinux = () => document.documentElement.dataset?.platform === 'linux';

/** @param {{text?: string, png?: string}} data */
async function copyChecked(data) {
  const copied = await window.desk.copyToClipboard(data).catch(() => false);
  if (!copied) throw Error(message(data.png ? 'copy.failedImage' : 'copy.failed'));
}

/**
 * Copia texto; rejeita se não copiou.
 * @param {string} text @returns {Promise<void>}
 * @example await copyText('E = mc²')
 */
export async function copyText(text) {
  if (onLinux()) await copyChecked({text});
  else await navigator.clipboard.writeText(text);
}

/**
 * Copia uma imagem PNG; rejeita se não copiou.
 * @param {Blob | Promise<Blob>} png @param {Window & typeof globalThis} [view] a janela dona da imagem
 * @returns {Promise<void>}
 */
export async function copyPng(png, view = window) {
  if (!onLinux()) {
    await view.navigator.clipboard.write([new ClipboardItem({'image/png': png})]);
    return;
  }
  const bytes = new Uint8Array(await (await png).arrayBuffer());
  let binary = '';
  for (let at = 0; at < bytes.length; at += 32768) binary += String.fromCharCode(...bytes.subarray(at, at + 32768));
  await copyChecked({png: btoa(binary)});
}
