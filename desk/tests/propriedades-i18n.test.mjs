/* Propriedades do fio de mensagens i18n (#563/#568). O produtor canônico é o
   núcleo (`core/msg.bend` → `msg.core.js`): ele escapa U+E000, U+E001 e
   U+E002 com U+E002, então `parseMessage` tem de devolver a chave e os
   argumentos originais para qualquer string, inclusive as que têm as três
   marcas, e para mensagem dentro de mensagem. O `message()` do host segue a
   mesma regra para os valores que aceita; texto comum com U+E001 continua
   recusado, como documenta a #568. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {message, parseMessage, MESSAGE_MARK as M, MESSAGE_SEP as S, MESSAGE_ESC as E} from '../src/i18n.mjs';
import bendMsg from '../src/generated/msg.core.js';
import {propriedade, fc} from './support/propriedade.mjs';

const marca = fc.constantFrom(M, S, E);
const texto = fc.oneof(
  fc.string({unit: 'grapheme', maxLength: 20}),
  fc.array(fc.oneof(marca, fc.string({unit: 'grapheme', maxLength: 3})), {maxLength: 6}).map((partes) => partes.join('')),
);
const semMarcas = fc.string({unit: 'grapheme', maxLength: 20})
  .filter((value) => ![M, S, E].some((m) => value.includes(m)));
const chaveHost = fc.stringMatching(/^[a-z][a-z0-9.]{0,15}$/);
const nomeHost = fc.stringMatching(/^[a-z][a-z0-9]{0,7}$/);

/** Mensagem do núcleo com 0 a 4 pares nome/valor. @param {string} key @param {Array<[string, string]>} pairs */
function wireDe(key, pairs) {
  const args = pairs.flat();
  if (pairs.length === 0) return bendMsg.msg(key);
  if (pairs.length === 1) return bendMsg.msg1(key, ...args);
  if (pairs.length === 2) return bendMsg.msg2(key, ...args);
  if (pairs.length === 3) return bendMsg.msg3(key, ...args);
  return bendMsg.msg4(key, ...args);
}

test('fio do núcleo: chave e argumentos voltam iguais para qualquer string', async () => {
  const caso = fc.tuple(texto, fc.array(fc.tuple(texto, texto), {maxLength: 4}));
  await propriedade('round-trip do núcleo', caso, ([key, pairs]) => {
    const parsed = parseMessage(wireDe(key, pairs));
    return parsed !== null
      && parsed.key === key
      && JSON.stringify(parsed.args) === JSON.stringify(Object.fromEntries(pairs));
  }, {numRuns: 100});
});

test('fio do núcleo: mensagem dentro de mensagem volta nas duas camadas', async () => {
  await propriedade('round-trip aninhado do núcleo', fc.tuple(texto, texto), ([interna, externa]) => {
    const dentro = wireDe('interna', [['valor', interna]]);
    const fora = wireDe('externa', [['motivo', dentro], ['outro', externa]]);
    const parsedFora = parseMessage(fora);
    if (!parsedFora || parsedFora.args.motivo !== dentro || parsedFora.args.outro !== externa) return false;
    const parsedDentro = parseMessage(parsedFora.args.motivo);
    return parsedDentro !== null && parsedDentro.key === 'interna' && parsedDentro.args.valor === interna;
  }, {numRuns: 80});
});

test('host: chave e argumentos voltam iguais para todo valor que message() aceita', async () => {
  const valorHost = fc.oneof(
    semMarcas,
    texto.filter((value) => !value.includes(S)),
    fc.tuple(texto, texto).map(([nome, valor]) => wireDe('interna', [[nome, valor]])),
    fc.tuple(semMarcas, semMarcas).map(([a, b]) => message('interna', {a, b})),
  );
  const caso = fc.tuple(chaveHost, fc.uniqueArray(fc.tuple(nomeHost, valorHost), {maxLength: 4, selector: ([nome]) => nome}));
  await propriedade('round-trip do host', caso, ([key, pairs]) => {
    const parsed = parseMessage(message(key, Object.fromEntries(pairs)));
    return parsed !== null
      && parsed.key === key
      && JSON.stringify(parsed.args) === JSON.stringify(Object.fromEntries(pairs));
  }, {numRuns: 100});
});

test('host: texto comum com U+E001 lança o erro do separador', () => {
  assert.throws(() => message('k', {value: `a${S}b`}), /não pode conter o separador U\+E001/);
});

test('host: qualquer string ou volta inteira ou é recusada pelo separador', async () => {
  await propriedade('host total para qualquer string', fc.tuple(chaveHost, texto), ([key, value]) => {
    let encoded;
    try {
      encoded = message(key, {value});
    } catch (error) {
      return value.includes(S) && parseMessage(value) === null && /não pode conter o separador/.test(error.message);
    }
    const parsed = parseMessage(encoded);
    return parsed !== null && parsed.key === key && JSON.stringify(parsed.args) === JSON.stringify({value});
  }, {numRuns: 100});
});

test('host: mensagem simples continua idêntica byte a byte ao núcleo', async () => {
  await propriedade('mesmo fio do núcleo', fc.tuple(chaveHost, semMarcas), ([key, value]) => {
    assert.equal(message(key, {value}), bendMsg.msg1(key, 'value', value));
    return true;
  });
});

test('host: mensagem aninhada volta nas duas camadas', async () => {
  await propriedade('round-trip aninhado do host', fc.tuple(semMarcas, semMarcas), ([a, b]) => {
    const dentro = message('interna', {a, b});
    const fora = message('externa', {motivo: dentro});
    const parsedFora = parseMessage(fora);
    if (!parsedFora || parsedFora.args.motivo !== dentro) return false;
    const parsedDentro = parseMessage(parsedFora.args.motivo);
    return parsedDentro !== null && parsedDentro.key === 'interna'
      && JSON.stringify(parsedDentro.args) === JSON.stringify({a, b});
  }, {numRuns: 80});
});
