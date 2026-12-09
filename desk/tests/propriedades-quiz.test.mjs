/* Propriedades do normalizador do quiz de Livros (#534/#540). O modelo devolve
   JSON com marcador em `label`, texto em `text`, blocos repetidos e índice
   numérico como resposta; a propriedade exige que a saída seja um cartão
   válido ou um `QuizDoModeloError`, nunca um cartão pela metade. Os exemplos
   reais vivem em `livros-quiz-resposta.test.mjs`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {propriedade, fc} from './support/propriedade.mjs';

const require = createRequire(import.meta.url);
const {parseQuiz} = require('../src/livros/secao-quiz.cjs');
const {QuizDoModeloError} = await import('../src/livros/quiz-resposta.mts');

const MAX_QUESTION = 400;
const MAX_OPTION = 400;
const LETRAS = 'ABCDEFGHIJ'.split('');
const visivel = fc.string({unit: 'grapheme', minLength: 1, maxLength: 25})
  .filter((value) => value.trim() === value);
const visiveis = fc.array(visivel, {minLength: 2, maxLength: 5})
  .filter((lista) => new Set(lista.map((value) => value.toLocaleLowerCase())).size === lista.length);

/** @param {any} card */
function cartaoValido(card) {
  if (!card || !Array.isArray(card.options) || card.options.length < 2 || card.options.length > 10) return false;
  if (typeof card.question !== 'string' || !card.question.trim() || card.question.length > MAX_QUESTION) return false;
  const labels = card.options.map((option) => option.label);
  if (labels.some((label) => typeof label !== 'string' || !label.trim() || label.length > MAX_OPTION)) return false;
  if (new Set(labels.map((label) => label.toLocaleLowerCase())).size !== labels.length) return false;
  const values = card.options.map((option) => option.value);
  return Array.isArray(card.correctValues) && card.correctValues.length === 1
    && values.includes(card.correctValues[0]) && card.multiSelect === false;
}

/** @param {string[]} textos @param {number} index @param {string} lista */
function quizComTextos(textos, index, lista = 'options') {
  return {
    question: 'Pergunta?',
    [lista]: textos.map((texto, i) => ({label: LETRAS[i], text: texto})),
    correctAnswer: LETRAS[index % textos.length],
  };
}

test('label marcador não esconde o texto que o aluno lê (#540)', async () => {
  const caso = fc.tuple(visiveis, fc.nat({max: 4})).map(([textos, index]) => quizComTextos(textos, index));
  await propriedade('texto da alternativa vem de text', caso, (raw) => {
    const card = parseQuiz(raw);
    const textos = raw.options.map((option) => option.text);
    return card.options.every((option, index) => option.label === textos[index])
      && card.correctValues[0] === textos[raw.options.findIndex((option) => option.label === raw.correctAnswer)];
  }, {numRuns: 80});
});

test('a mesma regra vale para choices e alternatives em mapa', async () => {
  const caso = fc.tuple(visiveis, fc.nat({max: 4})).map(([textos, index]) => {
    if (index % 2 === 0) return {question: 'Pergunta?', choices: textos.map((texto, i) => ({label: LETRAS[i], text: texto})), correctAnswer: LETRAS[index % textos.length]};
    return {question: 'Pergunta?', alternatives: Object.fromEntries(textos.map((texto, i) => [LETRAS[i], texto])), correct: LETRAS[index % textos.length]};
  });
  await propriedade('choices e alternatives mostram o texto', caso, (raw) => {
    /* Texto de alternativa que é outra letra incluído (#572): a chave do mapa
       é o marcador e vence o texto. */
    const card = parseQuiz(raw);
    const textos = raw.choices ? raw.choices.map((option) => option.text) : Object.values(raw.alternatives);
    return card.options.every((option, index) => option.label === textos[index])
      && card.correctValues[0] === textos[LETRAS.indexOf(raw.correctAnswer ?? raw.correct)];
  }, {numRuns: 60});
});

test('#572: alternativa em mapa cujo texto é outra letra', () => {
  const card = parseQuiz({question: 'Pergunta?', alternatives: {A: '!', B: 'A'}, correct: 'B'});
  assert.equal(card.options[1].label, 'A');
  assert.equal(card.correctValues[0], 'A');
});

test('bloco JSON idêntico repetido é o mesmo quiz, não dois', async () => {
  const caso = fc.tuple(visiveis, fc.nat({max: 4})).map(([textos, index]) => JSON.stringify(quizComTextos(textos, index)));
  await propriedade('bloco repetido é deduplicado', caso, (json) => {
    const card = parseQuiz(`\`\`\`json\n${json}\n\`\`\`\n\`\`\`json\n${json}\n\`\`\``);
    return cartaoValido(card);
  });
});

test('dois quizzes diferentes na mesma resposta são recusados', async () => {
  const textos = fc.tuple(visiveis, visiveis).filter(([a, b]) => JSON.stringify(a) !== JSON.stringify(b));
  const caso = textos.map(([a, b]) => {
    const primeiro = {...quizComTextos(a, 1), question: 'Pergunta A?'};
    const segundo = {...quizComTextos(b, 0), question: 'Pergunta B?'};
    return `\`\`\`json\n${JSON.stringify(primeiro)}\n\`\`\`\n\`\`\`json\n${JSON.stringify(segundo)}\n\`\`\``;
  });
  await propriedade('dois quizzes = formato', caso, (texto) => {
    try {
      parseQuiz(texto);
      return false;
    } catch (error) {
      return error instanceof QuizDoModeloError && error.code === 'formato';
    }
  });
});

test('resposta numérica não é adivinhada como índice da alternativa (#540)', async () => {
  const caso = fc.tuple(visiveis, fc.integer({min: 0, max: 9})).map(([textos, numero]) => ({
    question: 'Pergunta?',
    options: textos.map((texto, i) => ({label: LETRAS[i], text: `(${texto})`})),
    correctAnswer: numero,
  }));
  await propriedade('número não vira índice', caso, (raw) => {
    try {
      parseQuiz(raw);
      return false;
    } catch (error) {
      return error instanceof QuizDoModeloError;
    }
  });
});

test('qualquer valor do modelo vira cartão válido ou falha do quiz, nunca outro erro', async () => {
  const quizValido = fc.tuple(visiveis, fc.nat({max: 4})).map(([textos, index]) => quizComTextos(textos, index));
  await propriedade('saída do modelo é válida ou falha', fc.oneof(fc.jsonValue({maxDepth: 3}), quizValido), (raw) => {
    try {
      return cartaoValido(parseQuiz(raw));
    } catch (error) {
      return error instanceof QuizDoModeloError && ['formato', 'grande', 'multiSelect'].includes(error.code);
    }
  }, {numRuns: 80});
});

test('alternativa gêmea da outra sob dobra nunca vira cartão válido (#658/#661)', async () => {
  /* Só texto longo entra: símbolo curto (≤3 grafemas) compara exato e a
     caixa é o significado — `x`/`X` são alternativas legítimas. */
  const segmentador = new Intl.Segmenter('und', {granularity: 'grapheme'});
  const contarGrafemas = (value) => [...segmentador.segment(value)].length;
  const comCaixa = visivel.filter((value) => contarGrafemas(value) > 3
    && value.toLocaleLowerCase() !== value.toLocaleUpperCase());
  const caso = fc.tuple(comCaixa, fc.nat({max: 3})).map(([base, forma]) => {
    const gemea = base.toLocaleLowerCase() === base ? base.toLocaleUpperCase() : base.toLocaleLowerCase();
    const textos = [base, gemea];
    if (forma % 2 === 0) return quizComTextos(textos, 1);
    return {
      question: 'Pergunta?',
      options: textos.map((textoDaOpcao, i) => ({label: LETRAS[i], text: textoDaOpcao, value: `v${i}`})),
      correctAnswer: 'v1',
    };
  });
  await propriedade('gêmea sob dobra é recusada', caso, (raw) => {
    try {
      return cartaoValido(parseQuiz(raw));
    } catch (error) {
      return error instanceof QuizDoModeloError && error.code === 'formato';
    }
  }, {numRuns: 80});
});

test('parseQuiz embala erro inesperado (que não é QuizDoModeloError) como formato', () => {
  const raw = {};
  Object.defineProperty(raw, 'question', {get() { throw new TypeError('boom de propósito'); }});
  assert.throws(
    () => parseQuiz(raw),
    (error) => error instanceof QuizDoModeloError && error.code === 'formato' && /boom de propósito/.test(error.message),
  );
});
