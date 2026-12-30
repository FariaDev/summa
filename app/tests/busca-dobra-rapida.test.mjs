// @ts-check
/* Equivalência estrita da dobra rápida (`busca-texto-caminhos.mjs` e
   `chat-search.mjs`) contra as implementações originais da 1.5.3: acentos,
   emojis, ligaduras, turco (İ/ı), hangul, marcas combinantes soltas, pares
   substitutos partidos, grego (Σ final), toda a faixa BMP e texto aleatório. */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {criarBuscaTextoCaminhos} from '../casca-real/busca-texto-caminhos.mjs';
import {nucleos} from '../casca-real/nucleos-casca.mjs';
import {fold as chatFold, foldText as chatFoldText, createChatSearchSource} from '../casca-real/src/chat/chat-search.mjs';
import {foldSearch} from '../casca-real/src/model-picker.mjs';

const MARK = /[\u0300-\u036f]/g;
const SPACE = /\s/;

/** Implementação original exata de `busca-texto-caminhos.mjs#foldText`. */
function refBuscaFoldText(source) {
  const input = String(source ?? '');
  const map = [];
  let folded = '';
  let index = 0;
  for (const ch of input) {
    const piece = ch.normalize('NFD').replace(MARK, '').toLowerCase().normalize('NFD').replace(MARK, '');
    for (let i = 0; i < piece.length; i++) {
      folded += piece[i];
      map.push(index);
    }
    index += ch.length;
  }
  return {folded, map};
}

/** Implementação original exata de `chat-search.mjs#fold`. */
function refChatFold(source) {
  return foldSearch(String(source ?? '')).replace(/\s+/g, ' ');
}

/** Implementação original exata de `chat-search.mjs#foldText`. */
function refChatFoldText(source) {
  const input = String(source ?? '');
  let folded = '';
  const map = [];
  let index = 0;
  let lastSpace = false;
  for (const ch of input) {
    const piece = SPACE.test(ch) ? ' ' : foldSearch(ch);
    if (piece === ' ') {
      if (!lastSpace) {
        folded += ' ';
        map.push({start: index, end: index + ch.length});
        lastSpace = true;
      }
      index += ch.length;
      continue;
    }
    for (let i = 0; i < piece.length; i++) {
      folded += piece[i];
      map.push({start: index, end: index + ch.length});
    }
    if (piece) lastSpace = false;
    index += ch.length;
  }
  return {folded, map};
}

/** Implementação original exata de `busca-texto-caminhos.mjs#findMatches`. */
function refFindMatches(caminhos, source, needle, limit) {
  const input = String(source ?? '');
  if (!input || !needle) return [];
  const {folded, map} = refBuscaFoldText(input);
  const out = [];
  let at = 0;
  while ((at = folded.indexOf(needle, at)) !== -1) {
    const start = map[at];
    if (start == null) break;
    let end = at + needle.length < map.length ? map[at + needle.length] : input.length;
    if (end <= start) end = start + ((input.codePointAt(start) || 0) > 0xffff ? 2 : 1);
    if (end > input.length) end = input.length;
    out.push({
      index: start,
      snippet: caminhos.snippetOf(input, start, end),
      startHit: at === 0,
      wordHit: at === 0 || !/[a-z0-9]/.test(folded[at - 1] || ''),
    });
    if (out.length >= limit) break;
    at += Math.max(1, needle.length);
  }
  return out;
}

const sha1Hex = (t) => crypto.createHash('sha1').update(String(t)).digest('hex');
const caminhos = criarBuscaTextoCaminhos({invoke: async () => null, nucleos, sha1Hex});

const CASOS_ESPECIAIS = [
  '',
  ' ',
  '   \t\n\r  ',
  'ASCII simples 123',
  'MAIUSCULAS E minusculas 0123456789',
  'Ação, coração, fórmula, Cálculo I, integração, àáâãäåçèéêëìíîïñòóôõöùúûüýÿ',
  'ÀÁÂÃÄÅÇÈÉÊËÌÍÎÏÑÒÓÔÕÖÙÚÛÜÝŸ',
  // NFD decomposto
  'A\u0301c\u0327a\u0303o e\u0302 o\u0301 u\u0308',
  // Turco (İ U+0130, ı U+0131, I, i)
  'İstanbul İZMİR ıspanak IĞDIR i̇stanbul',
  // Ligaduras e formas especiais
  'ﬁ ﬂ ﬀ ﬃ ﬄ æ Æ œ Œ ß ẞ ĳ Ĳ Ǆ ǅ ǆ ǉ ǌ ﬆ',
  // Hangul (sílabas precompostas + Jamo)
  '한글 수학 미적분 가나다라 힣 \u1100\u1161',
  // Emojis (BMP, pares substitutos, modificador de tom, ZWJ, bandeira)
  '📐 ∑ ∫ 😀 😃👍🏽 👨‍👩‍👧‍👦 🇧🇷 1️⃣ texto com 🎉 emoji!',
  // Marcas combinantes soltas (dentro e fora de U+0300..U+036F)
  '\u0301\u0308\u0327',
  'a\u0301\u0302\u0308 b \u0300 \u036f \u0483 \u0591 \u20d0 c',
  ' \u0301  \u0308 ',
  // Pares substitutos partidos (lone high, lone low, invertido, encadeado)
  '\uD800',
  '\uDC00',
  '\uDC00\uD800',
  'abc\uD800def\uDC00ghi',
  '\uD83D\uD83D\uDE00\uDC00',
  'A\uD800\u0301B\uDC00C',
  // Grego (incluindo Σ final, acentos politônicos)
  'ΑΣ ΟΣ ΣΙΓΜΑ ΐ ΰ ᾂ ᾣ Ω',
  // Espaços Unicode (NBSP, BOM, em-space, line separator)
  '\u00A0teste\u2003com\u2028espacos\uFEFFfim\u3000',
  // Mistura de tudo com ASCII longo nos intervalos
  'Texto ASCII longo antes de İstanbul e 한글 e 😀 e \uD800 e ﬁ e A\u0301 e fim ASCII.',
];

/** PRNG determinístico (mulberry32) para fuzzing reprodutível. */
function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('busca-texto: equivalência exata de fold e foldText nos casos especiais e em todo o BMP', () => {
  for (const texto of CASOS_ESPECIAIS) {
    const esperado = refBuscaFoldText(texto);
    assert.deepEqual(caminhos.foldText(texto), esperado, `foldText divergiu em ${JSON.stringify(texto)}`);
    assert.equal(caminhos.fold(texto), esperado.folded, `fold divergiu em ${JSON.stringify(texto)}`);
  }
  // Varre todos os 65.536 code units BMP (inclui lone surrogates, Hangul, turco, marcas, ligaduras, CJK)
  for (let cp = 0; cp <= 0xffff; cp++) {
    const ch = String.fromCharCode(cp);
    const esperado = refBuscaFoldText(ch);
    assert.equal(caminhos.fold(ch), esperado.folded, `fold divergiu em U+${cp.toString(16)}`);
    assert.deepEqual(caminhos.foldText(ch), esperado, `foldText divergiu em U+${cp.toString(16)}`);
  }
});

test('busca-texto: equivalência em 500 strings aleatórias mistas e findMatches com e sem prefolded', () => {
  const rand = prng(20261229);
  const pool = [
    ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 \t\n.,;:+-=()',
    ...'áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇİıßẞæœﬁﬂΣΩΐ',
    ...'가한글힣',
    '\u0300', '\u0301', '\u0307', '\u0308', '\u0327', '\u036f', '\u0483', '\u20d0',
    '\uD800', '\uDBFF', '\uDC00', '\uDFFF',
    '😀', '📐', '👍🏽', '🇧🇷', '𝐀', '𐐀',
  ];
  for (let s = 0; s < 500; s++) {
    const len = Math.floor(rand() * 120);
    let texto = '';
    for (let k = 0; k < len; k++) texto += pool[Math.floor(rand() * pool.length)];
    const esperado = refBuscaFoldText(texto);
    assert.equal(caminhos.fold(texto), esperado.folded, `fold aleatório #${s}`);
    assert.deepEqual(caminhos.foldText(texto), esperado, `foldText aleatório #${s}`);

    // Testa findMatches com um trecho real do texto dobrado (quando há >= 2 chars)
    if (esperado.folded.length >= 2) {
      const start = Math.floor(rand() * (esperado.folded.length - 1));
      const needle = esperado.folded.slice(start, start + Math.min(4, esperado.folded.length - start));
      if (needle) {
        const refHits = refFindMatches(caminhos, texto, needle, 5);
        assert.deepEqual(caminhos.findMatches(texto, needle, 5), refHits, `findMatches aleatório #${s}`);
        assert.deepEqual(caminhos.findMatches(texto, needle, 5, esperado.folded), refHits, `findMatches prefolded #${s}`);
      }
    }
    // Testa miss (sem construir mapa)
    assert.deepEqual(caminhos.findMatches(texto, '__inexistente_42__', 5), []);
  }
});

test('chat-search: equivalência exata de fold e foldText em casos especiais, BMP e texto aleatório', () => {
  for (const texto of CASOS_ESPECIAIS) {
    assert.equal(chatFold(texto), refChatFold(texto), `chat fold divergiu em ${JSON.stringify(texto)}`);
    assert.deepEqual(chatFoldText(texto), refChatFoldText(texto), `chat foldText divergiu em ${JSON.stringify(texto)}`);
  }
  for (let cp = 0; cp <= 0xffff; cp++) {
    const ch = String.fromCharCode(cp);
    assert.equal(chatFold(ch), refChatFold(ch), `chat fold BMP U+${cp.toString(16)}`);
    assert.deepEqual(chatFoldText(ch), refChatFoldText(ch), `chat foldText BMP U+${cp.toString(16)}`);
  }
  const rand = prng(987654321);
  const pool = [
    ...'abcXYZ 012\t\n', ...'áéíóúçÃÕİıßﬁﬂΣΩ', '한', '😀', '\u0301', '\u0307', '\u0591', '\uD800', '\uDC00', '\u00A0', '\u2003',
  ];
  for (let s = 0; s < 400; s++) {
    const len = Math.floor(rand() * 80);
    let texto = '';
    for (let k = 0; k < len; k++) texto += pool[Math.floor(rand() * pool.length)];
    assert.equal(chatFold(texto), refChatFold(texto), `chat fold aleatório #${s}`);
    assert.deepEqual(chatFoldText(texto), refChatFoldText(texto), `chat foldText aleatório #${s}`);
  }
});

test('chat-search: createChatSearchSource.list não reordena DOM repetidamente a cada tecla', () => {
  let comparacoes = 0;
  const src = createChatSearchSource();
  const itens = Array.from({length: 200}, (_, i) => ({
    text: `Mensagem ${i}`,
    el: /** @type {any} */ ({
      isConnected: true,
      _pos: i,
      compareDocumentPosition(outro) { comparacoes += 1; return this._pos < outro._pos ? 4 : 2; },
    }),
  }));
  src.set(itens);
  const primeira = src.list();
  assert.equal(primeira.length, 200);
  const aposPrimeira = comparacoes;
  for (let k = 0; k < 5; k++) {
    const lista = src.list();
    assert.equal(lista.length, 200);
  }
  assert.equal(comparacoes, aposPrimeira, 'buscas seguintes sem mudança de ordem não chamam compareDocumentPosition');

  // Inserir elemento fora de ordem (âncora) dispara reordenação
  const meio = /** @type {any} */ ({
    isConnected: true,
    _pos: 50.5,
    compareDocumentPosition(outro) { comparacoes += 1; return this._pos < outro._pos ? 4 : 2; },
  });
  src.add({text: 'No meio', el: meio});
  const reordenada = src.list();
  assert.equal(reordenada.length, 201);
  assert.equal(reordenada[51].el, meio);
});

test('busca-texto: findMatches usa prefolded sem montar mapa em documento sem acerto', () => {
  // Se prefolded não contém a consulta, findMatches devolve [] sem ler o texto original
  assert.deepEqual(caminhos.findMatches('texto com acentuação', 'acentuacao', 5, 'outro texto sem o termo'), []);
  // Quando prefolded bate, o mapa é montado só nesse documento e recorta o trecho original certo
  const original = 'Cálculo de integração por partes';
  const hits = caminhos.findMatches(original, 'integracao', 5, caminhos.fold(original));
  assert.equal(hits.length, 1);
  assert.equal(hits[0].index, original.indexOf('integração'));
  assert.match(hits[0].snippet, /integração/);
});

