// @ts-check
'use strict';

const MATH_EXTENSION_FONT = /^(?:CMEX|LMMATHEXTENSION)\d*$/;
const MATH_FONTS = [
  /^(?:CMMIB?|CMSY|CMBSY|MSAM|MSBM|EUFM|EUSM|RSFS)\d*$/,
  /^LMMATH(?:(?:ITALIC|SYMBOLS)\d*)?$/,
  /^(?:LATINMODERNMATH|STIX[A-Z0-9]*MATH|CAMBRIAMATH|XITSMATH|TEXGYRE[A-Z]+MATH)$/,
];
const MIXED_SYMBOL_FONT = /^(?:SYMBOL(?:MT)?|MTEXTRA)$/;
const MATH_CHAR = /\p{Math}/u;
const GREEK_LETTER = /(?=\p{Script=Greek})\p{L}/u;
const OT1_SPACING_ACCENTS = '´`ˆ˜¨ˇ˘˙˚˝';
const OT1_COMBINING_ACCENTS = '\u0301\u0300\u0302\u0303\u0308\u030c\u0306\u0307\u030a\u030b';
const OT1_ACCENT_PAIR = new RegExp(`([${OT1_SPACING_ACCENTS}])(\\p{L})|(\\p{L})¸`, 'gu');

/** @typedef {{str?: string, hasEOL?: boolean, fontName?: string, transform?: number[], width?: number}} TextRun */

/** @param {TextRun} accent @param {TextRun} [base] */
function accentOverlapsBase(accent, base) {
  if (accent.hasEOL || !base?.str || accent.fontName !== base.fontName) return false;
  if (!accent.transform || !base.transform || !accent.width) return false;
  const [a, b, , , x, y] = accent.transform;
  const [, , , , nextX, nextY] = base.transform;
  const advance = Math.hypot(a, b);
  const dx = nextX - x;
  const dy = nextY - y;
  const along = (a * dx + b * dy) / advance;
  const rise = (b * dx - a * dy) / advance;
  if (Math.abs(rise) < advance * 0.1) return along >= 0 && along < accent.width;
  // #243: o OT1 eleva a crase isolada sobre a maiúscula, que pode começar à sua esquerda.
  return accent.str === '`' && /^\p{Lu}/u.test(base.str)
    && rise > advance * 0.1 && rise < advance * 0.5
    && along >= -advance * 0.5 && along < accent.width;
}

/**
 * Junta os trechos de uma página em linhas: `hasEOL` é a quebra que o pdf.js viu.
 * @param {TextRun[]} items
 * @returns {string}
 * @example pageText([{str: '´area'}]) // 'área'
 */
function pageText(items) {
  const overlapOffsets = new Set();
  let offset = 0;
  const text = items.map((item, index) => {
    const run = item.str || '';
    if (/[`¸]$/.test(run) && accentOverlapsBase(item, items[index + 1])) overlapOffsets.add(offset + run.length - 1);
    const chunk = item.hasEOL ? run + '\n' : run;
    offset += chunk.length;
    return chunk;
  }).join('');
  const ordered = text.replace(/¸(\p{L})/gu, (pair, base, at) => (
    overlapOffsets.has(at) && /^\p{L}$/u.test((base + '\u0327').normalize('NFC')) ? base + '¸' : pair
  ));
  const composed = ordered.replace(OT1_ACCENT_PAIR, (pair, accent, letter, cedillaBase, at) => {
    if (accent === '`' && !overlapOffsets.has(at)) return pair;
    const mark = accent ? OT1_COMBINING_ACCENTS[OT1_SPACING_ACCENTS.indexOf(accent)] : '\u0327';
    const composedLetter = ((letter || cedillaBase) + mark).normalize('NFC');
    return /^\p{L}$/u.test(composedLetter) ? composedLetter : pair;
  });
  return composed.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** @param {string} name */
function mathFontKind(name) {
  const family = name.replace(/^[A-Z]{6}\+/, '').replace(/[-,]Regular$/i, '').replace(/[\s-]/g, '').toUpperCase();
  if (MATH_EXTENSION_FONT.test(family)) return 'cmex';
  if (MIXED_SYMBOL_FONT.test(family)) return 'symbol';
  return MATH_FONTS.some((font) => font.test(family)) ? 'math' : '';
}

/** @param {string} char @param {ReturnType<typeof mathFontKind>} kind */
function isMathGlyph(char, kind) {
  if (kind === 'cmex' || kind === 'math') return true;
  if (kind === 'symbol') return MATH_CHAR.test(char) || GREEK_LETTER.test(char);
  return (char.codePointAt(0) ?? 0) > 127 && MATH_CHAR.test(char) && !GREEK_LETTER.test(char);
}

/**
 * Conta glifos pelo nome PDF da fonte (não a família genérica de styles) ou
 * por Unicode; se o mesmo glifo atender aos dois critérios, conta uma vez.
 * @param {Array<{str?: string, fontName?: string}>} items
 * @param {{has: (id: string) => boolean, get: (id: string) => {name?: string}}} [fonts] commonObjs, depois de getOperatorList()
 * @returns {{mathGlyphs: number, cmexGlyphs: number}}
 * @example mathGlyphCounts([{str: 'α≤2'}]) // {mathGlyphs: 1, cmexGlyphs: 0}
 */
function mathGlyphCounts(items, fonts) {
  const kinds = new Map();
  let mathGlyphs = 0;
  let cmexGlyphs = 0;
  for (const {str, fontName} of items) {
    if (!str) continue;
    if (!kinds.has(fontName)) {
      const name = fontName && fonts?.has(fontName) ? fonts.get(fontName)?.name : '';
      kinds.set(fontName, mathFontKind(name || ''));
    }
    const kind = kinds.get(fontName);
    for (const char of str) {
      if (!/\S/u.test(char)) continue;
      if (kind === 'cmex') cmexGlyphs += 1;
      if (isMathGlyph(char, kind)) mathGlyphs += 1;
    }
  }
  return {mathGlyphs, cmexGlyphs};
}

module.exports = {pageText, mathGlyphCounts};
