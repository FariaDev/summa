// @ts-check
/* Utilitários de UUID das sessões do tutor.
   Depois do merge 0e387ff6 (`conversa-loja-fiel`), a loja do tutor passou a
   ser `estado.json` + `conversations/opencode-<uuid>.json` (fiel 1.5.3), e
   `lerLojaTutor`/`normalizarLojaTutor` — inclusive o caminho de escrita em
   `tutor-sessoes.json` via `casca_estudo_gravar` — ficaram sem chamadas
   (`apoio-shim.mjs`/`shim-boot.mjs` só os importavam). Removidos como
   escrita morta; restam `ehUuidTutor` e `uuidDeterministicoDe`, usados
   pelos shims e por teste. */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** @param {unknown} valor @returns {boolean} */
export function ehUuidTutor(valor) {
  return typeof valor === 'string' && UUID_RE.test(valor);
}

/** @param {string} texto @param {number} semente @returns {number} */
function hash32(texto, semente) {
  let hash = (0x811c9dc5 ^ semente) >>> 0;
  for (let i = 0; i < texto.length; i += 1) {
    hash ^= texto.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * UUID determinístico (formato v4) para entradas antigas sem `registroId`.
 * @param {string} texto @returns {string}
 */
export function uuidDeterministicoDe(texto) {
  const base = String(texto || '');
  const hex = [0x9e3779b9, 0x85ebca6b, 0xc2b2ae35, 0x27d4eb2f]
    .map((semente) => hash32(base, semente).toString(16).padStart(8, '0')).join('').split('');
  hex[12] = '4';
  hex[16] = '8';
  return `${hex.slice(0, 8).join('')}-${hex.slice(8, 12).join('')}-${hex.slice(12, 16).join('')}-${hex.slice(16, 20).join('')}-${hex.slice(20, 32).join('')}`;
}
