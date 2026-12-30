// @ts-check
/* A falha de disco chega do Rust com nome de função e caminho ("gravar_atomico:
   recebido caminho …: No space left on device"). Quem usa vê uma frase só; o
   texto cru vai ao desk.log. */
import {t} from './ui-text.mjs';

const RAW = /\bgravar_atomico\b|^(?:Error: )?casca_\w+: (?:leitura|escrita|grava)/;
const FULL = /os error (?:28|112|122)\b|ENOSPC|EDQUOT|No space left/i;

/**
 * @param {unknown} value
 * @returns {string} o texto como veio, ou a frase quando ele é a falha crua do disco
 * @example diskErrorText('gravar_atomico: recebido temporário…: No space left on device (os error 28)') // t('err.disk.full')
 */
export function diskErrorText(value) {
  const text = String(value ?? '');
  if (!RAW.test(text)) return text;
  try { window.desk?.logError?.(text)?.catch?.(() => {}); } catch { /* sem log, a frase basta */ }
  return t(FULL.test(text) ? 'err.disk.full' : 'err.disk.failed');
}
