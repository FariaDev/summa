// @ts-check
/* O monograma do provedor sem logo (#640): as letras e a cor estável moram
   aqui, fora do catálogo de caminhos, para o chip do composer pintar o
   monograma na abertura enquanto os logos ainda não chegaram
   (`provider-icons-loader.mjs`). A cor vem da paleta categórica da Mesa
   (`--mesa-chart-1…6`), escolhida pelo id, sempre a mesma. */

export const MONOGRAM_SLOTS = 6;

/**
 * As letras do monograma: as iniciais das duas primeiras palavras do nome; numa
 * palavra só, a inicial e a próxima maiúscula, se houver ("OpenAI" → "OA").
 * `monogramLetters('OpenAI Codex')` → `'OC'`; `monogramLetters('opencode-go')` → `'OG'`; `monogramLetters('commandcode')` → `'C'`
 * @param {string} name nome do provedor (ou o id cru)
 * @returns {string}
 */
export function monogramLetters(name) {
  const words = String(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!words.length) return '?';
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  const [first, ...rest] = [...words[0]];
  const upper = rest.find((char) => char !== char.toLowerCase());
  return (first + (upper || '')).toUpperCase();
}

/**
 * O lugar da paleta (1 a `MONOGRAM_SLOTS`) do provedor: o mesmo id dá sempre a mesma cor.
 * `monogramSlot('xai') === monogramSlot('xai')` → `true`
 * @param {string} provider
 * @returns {number}
 */
export function monogramSlot(provider) {
  /* FNV-1a com a mistura final do murmur3: um `× 31` simples é ≡ 1 mod 6, vira a
     soma dos códigos e junta as cores dos provedores parecidos. */
  let hash = 0x811c9dc5;
  for (const char of String(provider)) hash = Math.imul(hash ^ /** @type {number} */ (char.codePointAt(0)), 0x01000193) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b) >>> 0;
  hash = (hash ^ (hash >>> 13)) >>> 0;
  return (hash % MONOGRAM_SLOTS) + 1;
}

/** @param {string} text */
const escapeText = (text) => text.replace(/[&<>\"]/g, (char) => `&#${char.charCodeAt(0)};`);

/**
 * O monograma de um provedor sem logo (ou com os logos ainda não carregados):
 * as letras do nome numa cor estável do id.
 * `monogramSpan('xai', 'xAI')` → `'<span class="provider-mono" data-slot="…" aria-hidden="true">XA</span>'`
 * @param {string} key id que escolhe a cor @param {string} name nome de onde saem as letras
 * @returns {string}
 */
export function monogramSpan(key, name) {
  return `<span class="provider-mono" data-slot="${monogramSlot(key)}" aria-hidden="true">${escapeText(monogramLetters(name))}</span>`;
}
