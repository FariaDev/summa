// @ts-check
import {isEscaped,normalizeLineEndings,protectedScan} from './template-protect.mjs';

/* Material — tokenizador de matemática: separa texto e fórmulas fora das
   faixas de código protegidas.
   Saiu de template.mjs na #43 fase 2. */

function isCurrencyDollar(text, at) {
  /* Caixa não distingue moeda (#690-3): `r$5,00` é preço como `R$5,00`;
    sem a dobra o cifrão abria fórmula e o preço virava matemática. */
  const before = text[at - 1], beforeTwo = text[at - 2];
  const prefix = before === 'R' || before === 'r'
    || ((beforeTwo === 'U' || beforeTwo === 'u') && (before === 'S' || before === 's'));
  return prefix && /[0-9]/.test(text[at + 1] ?? '');
}

/* Separa uma fonte já normalizada em segmentos de texto e matemática, dadas
   as faixas de código protegidas. Compartilhado por `tokenizeMaterial` e
   `checkMaterialMath` (que também observa se a proteção caiu no fallback). */
function segmentMaterial(text, ranges) {
  const segments = [];
  let rangeAt = 0;
  let textStart = 0;
  let index = 0;
  const nextRangeStart = (from) => {
    while (rangeAt < ranges.length && ranges[rangeAt][1] <= from) rangeAt += 1;
    return rangeAt < ranges.length && ranges[rangeAt][0] > from ? ranges[rangeAt][0] : text.length;
  };
  const pushMath = (start, end, tex, display) => {
    if (start > textStart) segments.push({type: 'text', value: text.slice(textStart, start), start: textStart});
    segments.push({type: 'math', tex, display, start, end});
    textStart = end;
  };
  const findCloser = (needle, from, limit) => {
    for (let at = from; at < limit; at += 1) {
      if (text.startsWith(needle, at) && !isEscaped(text, at)) return at;
    }
    return -1;
  };
  while (index < text.length) {
    if (rangeAt < ranges.length && index >= ranges[rangeAt][1]) rangeAt += 1;
    if (rangeAt < ranges.length && index >= ranges[rangeAt][0]) {
      index = Math.min(ranges[rangeAt][1], text.length);
      continue;
    }
    const char = text[index];
    if (char === '`') {
      let runLength = 1;
      while (text[index + runLength] === '`') runLength += 1;
      const limit = nextRangeStart(index);
      const search = new RegExp('(?<!`)`{' + runLength + '}(?!`)', 'g');
      search.lastIndex = index + runLength;
      const found = search.exec(text.slice(0, limit));
      index = found ? found.index + runLength : Math.min(index + runLength, limit);
      continue;
    }
    if (char === '\\') {
      const next = text[index + 1];
      if (next === '[' || next === '(') {
        const closer = next === '[' ? '\\]' : '\\)';
        const limit = nextRangeStart(index);
        const end = findCloser(closer, index + 2, limit);
        if (end !== -1) {
          const tex = text.slice(index + 2, end);
          if (tex.trim()) {
            pushMath(index, end + 2, tex, next === '[');
            index = end + 2;
            continue;
          }
        }
      }
      index += 2;
      continue;
    }
    if (char === '$' && !isEscaped(text, index) && !isCurrencyDollar(text, index)) {
      if (text[index + 1] === '$') {
        const limit = nextRangeStart(index);
        const end = findCloser('$$', index + 2, limit);
        if (end !== -1) {
          const tex = text.slice(index + 2, end);
          if (tex.trim()) {
            pushMath(index, end + 2, tex, true);
            index = end + 2;
            continue;
          }
          index = end + 2;
          continue;
        }
        index += 2;
        continue;
      }
      const next = text[index + 1];
      if (next === undefined || /\s/.test(next)) {
        index += 1;
        continue;
      }
      let end = -1;
      for (let at = index + 1; at < text.length && text[at] !== '\n'; at += 1) {
        if (ranges.some(([start, stop]) => at >= start && at < stop)) break;
        if (text[at] === '\\') {
          at += 1;
          continue;
        }
        if (text[at] === '$') {
          if (!isEscaped(text, at) && at > index + 1 && !/\s/.test(text[at - 1]) && !isCurrencyDollar(text, at)) end = at;
          /* Um cifrão de moeda ou precedido de espaço interrompe a busca sem
             fechar a fórmula: não captura o preço até um cifrão mais adiante. */
          break;
        }
      }
      if (end === -1) {
        index += 1;
        continue;
      }
      pushMath(index, end + 1, text.slice(index + 1, end), false);
      index = end + 1;
      continue;
    }
    index += 1;
  }
  if (textStart < text.length || segments.length === 0) {
    segments.push({type: 'text', value: text.slice(textStart), start: textStart});
  }
  return segments;
}
/* Separa o Markdown em segmentos de texto e matemática. O texto entre
   segmentos é enviado intacto ao marked; cada segmento de matemática carrega
   `tex`, `display`, `start`/`end` (offsets no markdown) para diagnóstico.
   Nunca extrai matemática de código (cercado, indentado ou inline), de `\$`
   escapado ou de delimitador incompleto. */
function tokenizeMaterial(markdown) {
  const text = normalizeLineEndings(markdown);
  return segmentMaterial(text, protectedScan(text).ranges);
}

export {segmentMaterial,tokenizeMaterial};
