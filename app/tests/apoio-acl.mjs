// @ts-check
/* As capabilities do app lidas do disco, para o `invoke` falso recusar o que o
   Tauri recusaria. */
import {readFileSync, readdirSync} from 'node:fs';

export const LATERAL = 'mesa-sidechat';
const PASTAS = ['capabilities', 'capabilities-prova'].map((nome) => new URL(`../src-tauri/${nome}/`, import.meta.url));

/** `allow-casca-config` → `casca_config`; permissão de plugin → `''`. @param {string} permissao */
export const comandoDaPermissao = (permissao) => (/^allow-[a-z0-9-]+$/.test(permissao) ? permissao.slice(6).replaceAll('-', '_') : '');

/** Os comandos do app que a janela pode chamar num build de prova. @param {string} janela @returns {Set<string>} */
export function permissoesDe(janela) {
  return new Set(PASTAS.flatMap((pasta) => readdirSync(pasta).flatMap((arquivo) => {
    const {windows, permissions} = JSON.parse(readFileSync(new URL(arquivo, pasta), 'utf8'));
    return windows.includes(janela) ? permissions.map(comandoDaPermissao).filter(Boolean) : [];
  })));
}
