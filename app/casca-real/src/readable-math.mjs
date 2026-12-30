// @ts-check
/* Nome de sessão com LaTeX ("Como integro $x^2$?") em texto simples ("x²"), para os
   lugares que só levam texto. O nome guardado não muda. */

const SUP = /** @type {Record<string, string>} */ (Object.fromEntries([...'0123456789+-=()abcdefghijklmnoprstuvwxyz'].map((c, i) => [c, [...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ'][i]])));
const SUB = /** @type {Record<string, string>} */ (Object.fromEntries([...'0123456789+-=()aehijklmnoprstuvx'].map((c, i) => [c, [...'₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ'][i]])));
const SYMBOLS = /** @type {Record<string, string>} */ ({
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  int: '∫', iint: '∬', oint: '∮', sum: '∑', prod: '∏', infty: '∞', partial: '∂', nabla: '∇', cdot: '·', times: '×', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', to: '→', rightarrow: '→', Rightarrow: '⇒', implies: '⇒', iff: '⇔', in: '∈', notin: '∉', subset: '⊂', cup: '∪', cap: '∩', forall: '∀', exists: '∃', emptyset: '∅', ldots: '…', dots: '…', cdots: '…', circ: '°', degree: '°', prime: '′', sen: 'sen', langle: '⟨', rangle: '⟩', quad: ' ', qquad: ' ', '{': '{', '}': '}', '%': '%', '$': '$', '&': '&', '#': '#', _: '_', ',': ' ', ';': ' ', ':': ' ', '!': '', ' ': ' ', '\\': ' ',
});
const GROUP = '\\{((?:[^{}]|\\{[^{}]*\\})*)\\}';
const wrap = (/** @type {string} */ s) => (/^[\p{L}\p{N}.]*$/u.test(s) ? s : `(${s})`);

/** @param {Record<string, string>} table @param {string} mark @param {string} body */
function raised(table, mark, body) {
  const chars = [...body.trim()];
  return chars.length && chars.every((c) => c === '′' || table[c]) ? chars.map((c) => table[c] ?? c).join('') : mark + wrap(body);
}

/** @param {string} tex @returns {string} @example mathToText('\\frac{x^2}{2}') // 'x²/2' */
export function mathToText(tex) {
  let out = tex.replace(/\\(?:left|right|displaystyle|limits|big|Big)(?![a-zA-Z])/g, '');
  /* De dentro para fora: cada volta resolve um nível de chaves. */
  for (let i = 0; i < 6; i++) {
    const before = out;
    out = out
      .replace(new RegExp(`\\\\(?:text|mathrm|mathbf|mathbb|mathcal|operatorname|vec|overline|hat|bar)\\s*${GROUP}`, 'g'), '$1')
      .replace(new RegExp(`\\\\[dt]?frac\\s*${GROUP}\\s*${GROUP}`, 'g'), (_, a, b) => `${wrap(mathToText(a))}/${wrap(mathToText(b))}`)
      .replace(new RegExp(`\\\\sqrt\\s*${GROUP}`, 'g'), (_, a) => `√${wrap(mathToText(a))}`);
    if (out === before) break;
  }
  return out
    .replace(/\\([a-zA-Z]+|[^a-zA-Z])\s?/g, (all, name) => SYMBOLS[name] ?? (/^[a-zA-Z]/.test(name) ? name + (all.endsWith(' ') ? ' ' : '') : name))
    .replace(new RegExp(`\\^(?:${GROUP}|(\\S))`, 'g'), (_, group, one) => raised(SUP, '^', group ?? one))
    .replace(new RegExp(`_(?:${GROUP}|(\\S))`, 'g'), (_, group, one) => raised(SUB, '_', group ?? one))
    .replace(/(?<!\\)[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Troca cada trecho `$…$`, `$$…$$`, `\(…\)` ou `\[…\]` por texto. Preço ("R$ 5 e R$ 10")
 * fica: só conta como fórmula o que encosta nos dois cifrões, como no chat.
 * @param {string} text @returns {string}
 * @example readableMath('Como integro $x^2$?') // 'Como integro x²?'
 */
export function readableMath(text) {
  if (!/[$\\]/.test(text)) return text;
  return text
    .replace(/\$\$([^$]+)\$\$|\\\((.+?)\\\)|\\\[(.+?)\\\]/g, (_, a, b, c) => mathToText(a ?? b ?? c))
    .replace(/(?<![\p{L}\p{N}\\$])\$(?=\S)([^$]*[^$\s\\])\$(?!\d)/gu, (_, tex) => mathToText(tex))
    /* O nome guardado é cortado: a última fórmula pode não ter fechado. */
    .replace(/(?<![\p{L}\p{N}\\$])\$\$?(?=\S)([^$]*[\\^_][^$]*?)(…?)$/u, (_, tex, cut) => mathToText(tex) + cut);
}
