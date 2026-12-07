/* Resposta do modelo para a pergunta do quiz de Livros (#534). O modelo às
   vezes devolve as alternativas com a letra em `label` e o texto em `text`
   (ou `description`, `value`…), troca `options` por `choices`/`alternatives`
   e cerca o JSON com markdown. O parser aceita essas variações, mas nunca
   entrega alternativa sem texto: é melhor recusar a pergunta do que mostrar
   só A–D e gravar um cartão vazio no Caderno.

   Puro, sem DOM, disco ou IPC: `secao-quiz.cjs` chama esta função antes de
   `normalizeQuiz`, que continua sendo a única validação dos limites. */

import {invalidValue} from '../error-detail.mjs';

const LISTAS = ['options', 'choices', 'alternatives', 'opcoes', 'alternativas'];
const TEXTOS = ['text', 'option', 'description', 'content', 'title', 'value'];
const PERGUNTAS = ['question', 'prompt', 'questionText', 'pergunta', 'enunciado'];
const RESPOSTAS = ['correctAnswer', 'correct_answer', 'correctOption', 'correct_option', 'answer', 'correct', 'solution', 'resposta'];
const CAIXAS = ['quiz', 'card'];

/** @param {unknown} value @returns {string} */
function texto(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/** @param {string} label @param {unknown} value @param {string} expected */
function falhar(label, value, expected) {
  throw Error(invalidValue(label, value, expected));
}

/** Primeiro campo de texto preenchido. @param {any} raw @param {string[]} keys @returns {string} */
function primeiroTexto(raw, keys) {
  for (const key of keys) {
    const value = texto(raw?.[key]);
    if (value) return value;
  }
  return '';
}

/* Letra (ou "Option B") usada como identificador da alternativa. Números
   soltos ficam de fora: "4" numa questão de matemática é o texto da opção. */
/** @param {unknown} value @returns {string} */
function marcadorDeRotulo(value) {
  const found = /^(?:option|opção|opcao|alternativa)?\s*([A-Za-z]|\d{1,2}[).])\s*[).:\-–—]?$/i.exec(texto(value));
  return found ? found[1].replace(/[).]$/, '').toUpperCase() : '';
}

/** Chave de um mapa de alternativas (`{"A": "texto"}`). @param {unknown} value @returns {string} */
function marcadorDeChave(value) {
  const raw = texto(value);
  return /^[A-Za-z0-9]{1,2}$/.test(raw) ? raw.toUpperCase() : '';
}

/** Prefixo "B." / "B)" do texto da alternativa. @param {string} value @returns {string} */
function marcadorDePrefixo(value) {
  const found = /^([A-Za-z]|\d{1,2})[).:\-–—]\s+/.exec(value);
  return found ? found[1].toUpperCase() : '';
}

/**
 * Extrai o objeto JSON da resposta, aceitando cerca de código e texto em volta.
 * @param {unknown} value
 * @returns {unknown}
 * @example extrairObjeto('```json\n{"question":"2+2?"}\n```')
 */
export function extrairObjeto(value) {
  const raw = String(value ?? '').trim().replace(/^\uFEFF/, '');
  const attempts = [raw];
  for (const match of raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) attempts.push(match[1]);
  const start = raw.indexOf('{'), end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) attempts.push(raw.slice(start, end + 1));
  for (const attempt of attempts) {
    try {
      return JSON.parse(attempt.trim());
    } catch { /* tenta o próximo recorte */ }
  }
  return falhar('quiz', raw, 'JSON {question, options, correctAnswer}');
}

/** @param {any} raw @returns {any} */
function desembrulhar(raw) {
  if (typeof raw.question === 'string' || LISTAS.some((key) => raw[key] !== undefined)) return raw;
  for (const key of CAIXAS) {
    const inside = raw[key];
    if (inside && typeof inside === 'object' && !Array.isArray(inside)) return inside;
  }
  return raw;
}

/** @param {any} raw @returns {any[]|null} */
function listaDeOpcoes(raw) {
  for (const key of LISTAS) {
    const list = raw[key];
    if (Array.isArray(list)) return list;
    if (list && typeof list === 'object') {
      return Object.entries(list).map(([marker, value]) => typeof value === 'string'
        ? {label: value, letter: marker}
        : {...valorObjeto(value), letter: marker});
    }
  }
  return null;
}

/** @param {unknown} value @returns {any} */
function valorObjeto(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

/**
 * Texto e marcadores de uma alternativa. `label` com só a letra é identificador,
 * não o texto que o aluno lê: o texto precisa vir de outro campo. Um `value`
 * diferente do texto é preservado como chave da resposta certa (o contrato do
 * cartão `quiz`).
 * @param {unknown} item
 * @param {number} index
 * @returns {{texto: string, valor: string, marcador: string, rotulos: string[]}}
 */
function lerAlternativa(item, index) {
  if (typeof item === 'string') {
    const value = texto(item);
    if (!value) falhar(`options[${index}]`, item, 'texto da alternativa');
    return {texto: value, valor: '', marcador: '', rotulos: [value]};
  }
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    falhar(`options[${index}]`, item, 'texto ou objeto {label, text} da alternativa');
  }
  const raw = /** @type {any} */ (item);
  const label = texto(raw.label);
  const labelMarker = marcadorDeRotulo(label);
  const marcador = labelMarker || marcadorDeRotulo(raw.letter) || marcadorDeChave(raw.letter);
  const alternativo = primeiroTexto(raw, TEXTOS);
  const value = label && !labelMarker ? label : alternativo || texto(raw.value);
  if (!value) {
    falhar(`options[${index}]`, raw, 'texto da alternativa em label, text, description ou value (a letra sozinha não basta)');
  }
  const explicitValue = texto(raw.value);
  return {texto: value, valor: explicitValue && explicitValue !== value ? explicitValue : '',
    marcador, rotulos: [label, alternativo, explicitValue, texto(raw.letter)].filter(Boolean)};
}

/** @param {any[]} options @returns {Array<{texto:string,valor:string,marcador:string,rotulos:string[]}>} */
function lerAlternativas(options) {
  return options.map(lerAlternativa);
}

/** @param {{texto:string,valor:string}} option @returns {string} */
function valorDaOpcao(option) {
  return option.valor || option.texto;
}

/** @param {unknown} raw @param {Array<{texto:string,valor:string,marcador:string,rotulos:string[]}>} options @returns {string} */
function respostaCerta(raw, options) {
  const value = RESPOSTAS.map((key) => raw[key]).find((item) => item !== undefined && item !== null);
  const alvo = value && typeof value === 'object' && !Array.isArray(value)
    ? primeiroTexto(value, ['label', 'text', 'value', 'answer']) || value
    : value;
  const answer = texto(alvo) || (typeof alvo === 'number' ? String(alvo) : '');
  if (!answer) falhar('correctAnswer', value, 'o texto (ou a letra) de uma das opções');
  const byValue = options.find((option) => option.valor === answer);
  if (byValue) return byValue.valor;
  const exact = options.find((option) => option.texto === answer);
  if (exact) return valorDaOpcao(exact);
  const marker = marcadorDeRotulo(answer) || marcadorDePrefixo(answer);
  const byMarker = marker && options.find((option) => option.marcador === marker
    || option.rotulos.some((label) => marcadorDeRotulo(label) === marker || marcadorDePrefixo(label) === marker));
  if (byMarker) return valorDaOpcao(byMarker);
  const insensitive = options.find((option) => option.texto.toLocaleLowerCase() === answer.toLocaleLowerCase());
  if (insensitive) return valorDaOpcao(insensitive);
  const index = Number(answer);
  if (Number.isSafeInteger(index) && index >= 1 && index <= options.length) return valorDaOpcao(options[index - 1]);
  return falhar('correctAnswer', value, 'o texto (ou a letra) de uma das opções');
}

/**
 * Normaliza a resposta crua do modelo para o formato do `normalizeQuiz`.
 * @param {unknown} value texto da resposta ou objeto já lido
 * @returns {any}
 * @example normalizarRespostaDoQuiz({question: '2+2?', options: [{label: 'A', text: '3'}, {label: 'B', text: '4'}], correctAnswer: 'B'})
 * // {question: '2+2?', options: [{label: '3'}, {label: '4'}], correctAnswer: '4', …}
 */
export function normalizarRespostaDoQuiz(value) {
  const parsed = typeof value === 'string' ? extrairObjeto(value) : value;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return falhar('quiz', parsed, 'objeto {question, options, correctAnswer}');
  }
  const raw = desembrulhar(parsed);
  const question = primeiroTexto(raw, PERGUNTAS);
  if (!question) falhar('question', raw.question, 'string(1..4000)');
  const list = listaDeOpcoes(raw);
  if (!list || list.length < 2 || list.length > 10) {
    falhar('options', raw.options ?? list, 'array(2..10) de alternativas');
  }
  const options = lerAlternativas(list);
  const correctAnswer = respostaCerta(raw, options);
  return {
    ...raw,
    question,
    options: options.map((option) => ({
      label: option.texto,
      ...(option.valor ? {value: option.valor} : {}),
    })),
    correctAnswer,
    ...(typeof raw.explanation === 'string' ? {explanation: raw.explanation} : {}),
  };
}
