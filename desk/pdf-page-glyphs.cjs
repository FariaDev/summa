// @ts-check
'use strict';

const MATH_EXTENSION_FONT = /^(?:CMEX|LMMATHEXTENSION)\d*$/;
const MATH_FONTS = [
  /^(?:CMMIB?|CMSY|CMBSY|MSAM|MSBM|EUFM|EUSM|RSFS)\d*$/,
  /^LMMATH(?:(?:ITALIC|SYMBOLS)\d*)?$/,
  /^(?:LATINMODERNMATH|STIX[A-Z0-9]*MATH|CAMBRIAMATH|XITSMATH|TEXGYRE[A-Z]+MATH|SYMBOL(?:MT)?|MTEXTRA)$/,
];
const MATH_CHAR = /\p{Math}|(?=\p{Script=Greek})\p{L}/u;
const OT1_SPACING_ACCENTS = '´`ˆ˜¨ˇ˘˙˚˝';
const OT1_COMBINING_ACCENTS = '\u0301\u0300\u0302\u0303\u0308\u030c\u0306\u0307\u030a\u030b';
const OT1_ACCENT_PAIR = new RegExp(`([${OT1_SPACING_ACCENTS}])(\\p{L})|(\\p{L})¸`, 'gu');

/**
 * Junta os trechos de uma página em linhas: `hasEOL` é a quebra que o pdf.js viu.
 * @param {Array<{str?: string, hasEOL?: boolean}>} items
 * @returns {string}
 * @example pageText([{str: '´area'}]) // 'área'
 */
function pageText(items) {
  const text = items.map((item) => `${item.str || ''}${item.hasEOL ? '\n' : ''}`).join('');
  const composed = text.replace(OT1_ACCENT_PAIR, (pair, accent, letter, cedillaBase) => {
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
  return MATH_FONTS.some((font) => font.test(family)) ? 'math' : '';
}

/**
 * Conta glifos pelo nome PDF da fonte (não a família genérica de styles) ou
 * por Unicode; se o mesmo glifo atender aos dois critérios, conta uma vez.
 * @param {Array<{str?: string, fontName?: string}>} items
 * @param {{has: (id: string) => boolean, get: (id: string) => {name?: string}}} [fonts] commonObjs, depois de getOperatorList()
 * @returns {{mathGlyphs: number, cmexGlyphs: number}}
 * @example mathGlyphCounts([{str: 'α≤2'}]) // {mathGlyphs: 2, cmexGlyphs: 0}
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
      if (kind || ((char.codePointAt(0) ?? 0) > 127 && MATH_CHAR.test(char))) mathGlyphs += 1;
    }
  }
  return {mathGlyphs, cmexGlyphs};
}

module.exports = {pageText, mathGlyphCounts};
