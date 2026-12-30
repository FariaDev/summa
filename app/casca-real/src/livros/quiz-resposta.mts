/* Resposta do modelo para a pergunta do quiz de Livros (#534). O modelo às
   vezes devolve as alternativas com a letra em `label` e o texto em `text`
   (ou `title`, `content`, `description`), troca `options` por
   `choices`/`alternatives` e cerca o JSON com markdown. O parser aceita essas
   variações, mas nunca entrega alternativa sem texto: é melhor recusar a
   pergunta do que mostrar só A–D e gravar um cartão vazio no Caderno.

   `value` é a chave da resposta certa, nunca o texto que o aluno lê. Quando o
   label é só a letra, o texto precisa vir de `text`/`title`/`content` (ou de
   uma `description` que não seja metadado).

   Alternativa gêmea sob a dobra Unicode (NFC + caixa baixa) — no texto
   visível ou no valor — é o mesmo defeito de texto repetido (#658/#661): a
   certa voltaria arbitrária entre duas opções iguais para o aluno. Símbolo
   curto (≤3 grafemas) é exceção: `ΔH`/`δh` e `mL`/`ML` são alternativas
   legítimas e a chave única (rótulo, valor e certa) compara exata (revisão
   da #668).

   Puro, sem DOM, disco ou IPC: `secao-quiz.cjs` chama esta função antes de
   `normalizeQuiz`, que continua sendo a única validação dos limites. */

import {invalidValue} from '../error-detail.mjs';
import {chaveDoRotuloDaAlternativa} from '../cards/input.mjs';
import quizcardCore from '../generated/quizcard.core.js';

const LISTAS = ['options', 'choices', 'alternatives', 'opcoes', 'alternativas'];
const TEXTOS = ['text', 'title', 'content'];
const PERGUNTAS = ['question', 'prompt', 'questionText', 'pergunta', 'enunciado'];
const RESPOSTAS = ['correctAnswer', 'correct_answer', 'correctOption', 'correct_option', 'answer', 'correct', 'solution', 'resposta'];
const CAIXAS = ['quiz', 'card'];
const METADADO = /^(?:op[çc][ãa]o|option|choice|alternativa|alternative)\s+[A-Za-z0-9]$/i;

/** Erro da resposta do modelo; o `code` vira o `tipo` da falha na tela. */
export class QuizDoModeloError extends Error {
  code: string;

  /** @param {string} message @param {'formato'|'grande'|'multiSelect'} code */
  constructor(message, code = 'formato') {
    super(message);
    this.name = 'QuizDoModeloError';
    this.code = code;
  }
}

/** @param {unknown} value @returns {string} */
function texto(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/** @param {string} label @param {unknown} value @param {string} expected */
function falhar(label, value, expected) {
  throw new QuizDoModeloError(invalidValue(label, value, expected));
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

const PREFIXO_RE = /^([A-Za-z]|\d{1,2})[).:\-–—]\s+/;

/** Prefixo "B." / "B)" do texto da alternativa. @param {string} value @returns {string} */
function marcadorDePrefixo(value) {
  const found = PREFIXO_RE.exec(value);
  return found ? found[1].toUpperCase() : '';
}

/** Texto da alternativa sem o prefixo de letra (#662): a tela prefixa o índice
 *  da opção, então "A. três" viraria "1. A. três". @param {string} value @returns {string} */
function textoSemPrefixo(value) {
  return value.replace(PREFIXO_RE, '');
}

/** @param {string} value @returns {boolean} */
function ehMetadado(value) {
  return Boolean(marcadorDeRotulo(value) || METADADO.test(value));
}

/**
 * Primeiro texto visível de verdade. `value` fica de fora (é a chave da
 * resposta) e `description` só conta se não for metadado. Uma letra sozinha é
 * alternativa legítima, então `text`/`title`/`content` valem de qualquer
 * tamanho não vazio.
 * @param {any} raw
 * @param {number} index
 * @returns {string}
 */
function textoVisivel(raw, index) {
  if (Object.hasOwn(raw, 'text') && !texto(raw.text)) {
    falhar(`options[${index}].text`, raw.text, 'texto da alternativa não vazio');
  }
  for (const key of TEXTOS) {
    const value = texto(raw[key]);
    if (value) return value;
  }
  const description = texto(raw.description);
  return description && !ehMetadado(description) ? description : '';
}

/** @param {unknown} value @returns {string[]} */
function recortes(value) {
  const raw = String(value ?? '').trim().replace(/^\uFEFF/, '');
  const parts = [raw];
  for (const match of raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) parts.push(match[1]);
  const start = raw.indexOf('{'), end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) parts.push(raw.slice(start, end + 1));
  return parts;
}

/** @param {unknown} value @returns {unknown[]} */
function candidatosJson(value) {
  const found: unknown[] = [];
  const seen = new Set<string>();
  for (const part of recortes(value)) {
    try {
      const parsed = JSON.parse(part.trim()), key = JSON.stringify(parsed);
      if (!seen.has(key)) {
        seen.add(key);
        found.push(parsed);
      }
    } catch { /* tenta o próximo recorte */ }
  }
  return found;
}

/** @param {any} value @returns {boolean} */
function pareceQuiz(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const raw = desembrulhar(value);
  return Boolean(primeiroTexto(raw, PERGUNTAS) && listaDeOpcoes(raw));
}

/**
 * Extrai o único objeto JSON da resposta, aceitando cerca de código e texto em
 * volta. Dois JSONs de pergunta (o exemplo do prompt ecoado junto da resposta)
 * são recusados: o primeiro seria o exemplo, não a resposta.
 * @param {unknown} value
 * @returns {unknown}
 * @example extrairObjeto('```json\n{"question":"2+2?"}\n```')
 */
export function extrairObjeto(value) {
  const found = candidatosJson(value), quizzes = found.filter(pareceQuiz);
  if (quizzes.length > 1) {
    falhar('quiz', `objetos(${quizzes.length})`, 'um único JSON de pergunta; não repita o exemplo do prompt');
  }
  if (quizzes.length === 1) return quizzes[0];
  if (found.length === 1) return found[0];
  return falhar('quiz', String(value ?? ''), 'JSON {question, options, correctAnswer}');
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
 * Texto e marcadores de uma alternativa. `label` é identificador quando há
 * outro campo de texto; sem outro campo, ele mesmo é o texto (uma letra é
 * alternativa legítima: "A" de vitamina, "e", "I", "x"). `letter` — a chave do
 * mapa ou o campo explícito — vence o marcador derivado de `label`, porque sem
 * outro campo `label` é o próprio texto, e o texto "A" não pode esconder a
 * chave B (#572). O prefixo ("B.") é derivado uma vez do texto visível; quando
 * há marcador explícito, só ele vale, para o texto de uma alternativa não
 * sequestrar a resposta certa. Quando o marcador VEM do prefixo, o prefixo
 * sai do texto (#662): a tela prefixa o índice e "A. três" viraria duplicado.
 * @param {unknown} item
 * @param {number} index
 * @param {boolean} comPrefixo os textos vêm numerados (`numeradas`)
 * @returns {{texto: string, valor: string, marcador: string}}
 */
function lerAlternativa(item, index, comPrefixo) {
  if (typeof item === 'string') {
    const rawTexto = texto(item);
    const marcador = comPrefixo ? marcadorDePrefixo(rawTexto) : '';
    return {texto: marcador ? textoSemPrefixo(rawTexto) : rawTexto, valor: '', marcador};
  }
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    falhar(`options[${index}]`, item, 'texto ou objeto {label, text} da alternativa');
  }
  const raw = /** @type {any} */ (item);
  const label = texto(raw.label);
  const labelMarker = marcadorDeRotulo(label);
  const letterMarker = marcadorDeRotulo(raw.letter) || marcadorDeChave(raw.letter);
  const visible = textoVisivel(raw, index) || label;
  const explicitValue = texto(raw.value);
  const prefixMarker = comPrefixo ? marcadorDePrefixo(visible) : '';
  const marcador = letterMarker || labelMarker || prefixMarker;
  const textoFinal = !letterMarker && !labelMarker && prefixMarker ? textoSemPrefixo(visible) : visible;
  return {texto: textoFinal, valor: explicitValue, marcador};
}

/** Os prefixos são a numeração da lista (A, B, C… ou 1, 2, 3…)? Em "f: R → R" ou
 * "v: 10 m/s" a letra é da matemática e fica no texto. @param {string[]} textos */
function numeradas(textos) {
  const marcas = textos.map(marcadorDePrefixo);
  return marcas.every((_marca, index) => marcas.includes(String.fromCharCode(65 + index))) || marcas.every((_marca, index) => marcas.includes(String(index + 1)));
}

/** @param {any[]} options @returns {Array<{texto:string,valor:string,marcador:string}>} */
function lerAlternativas(options) {
  const crus = options.map((item, index) => lerAlternativa(item, index, false));
  return numeradas(crus.map((option) => option.texto)) ? options.map((item, index) => lerAlternativa(item, index, true)) : crus;
}

/** @param {{texto:string,valor:string}} option @returns {string} */
function valorDaOpcao(option) {
  return option.valor || option.texto;
}

/** Lista no formato do núcleo Bend (`Con`/`Nil`), que atravessa o artefato.
 * @param {string[]} values @returns {any} */
function listaBend(values) {
  let list: any = {$: 'Nil'};
  for (let index = values.length - 1; index >= 0; index--) {
    list = {$: 'Con', head: values[index], tail: list};
  }
  return list;
}

/** @param {Array<{texto:string,valor:string,marcador:string}>} options @param {string} answer */
function unicaPor(options, match, answer) {
  const found = options.filter(match);
  if (found.length > 1) falhar('correctAnswer', answer, 'uma única alternativa com esse texto, valor ou marcador');
  return found[0];
}

/** @param {unknown} raw @param {Array<{texto:string,valor:string,marcador:string}>} options @returns {string} */
function respostaCerta(raw, options) {
  const value = RESPOSTAS.map((key) => raw[key]).find((item) => item !== undefined && item !== null);
  const alvo = value && typeof value === 'object' && !Array.isArray(value)
    ? primeiroTexto(value, ['label', 'text', 'value', 'answer']) || value
    : value;
  const answer = texto(alvo) || (typeof alvo === 'number' ? String(alvo) : '');
  if (!answer) falhar('correctAnswer', value, 'o texto, o valor ou o marcador de uma das opções');
  /* Marcador antes do valor (#660): quando a resposta tem forma de letra,
     ela nomeia a alternativa pela letra — mesmo que outra opção tenha o
     `value` igual a essa letra. Saída contraditória (letra B e value B em
     opções distintas) se resolve pela letra, como já valia contra o texto. */
  const marker = marcadorDeRotulo(answer);
  const byMarker = marker && unicaPor(options, (option) => option.marcador === marker, answer);
  if (byMarker) return valorDaOpcao(byMarker);
  const byValue = unicaPor(options, (option) => option.valor === answer, answer);
  if (byValue) return byValue.valor;
  const exact = unicaPor(options, (option) => option.texto === answer, answer);
  if (exact) return valorDaOpcao(exact);
  const pelaChave = chaveDoRotuloDaAlternativa(answer);
  const byText = unicaPor(options, (option) => chaveDoRotuloDaAlternativa(option.texto) === pelaChave, answer);
  if (byText) return valorDaOpcao(byText);
  /* A resposta repetiu a alternativa com a numeração que saiu do texto. */
  const numerada = marcadorDePrefixo(answer);
  const byPrefix = numerada && unicaPor(options, (option) => option.marcador === numerada && option.texto === textoSemPrefixo(answer), answer);
  if (byPrefix) return valorDaOpcao(byPrefix);
  /* Sem correspondência, o núcleo recusa: a resposta certa precisa estar
     entre as alternativas. */
  return answer;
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
  if (raw.multiSelect === true) throw new QuizDoModeloError('quiz: single answer required', 'multiSelect');
  const options = lerAlternativas(list);
  const correctAnswer = respostaCerta(raw, options);
  const valores = options.map(valorDaOpcao);
  const rotulosChave = options.map((option) => chaveDoRotuloDaAlternativa(option.texto));
  const valoresChave = valores.map(chaveDoRotuloDaAlternativa);
  if (!quizcardCore.cartaoValidoComRotulos(listaBend(rotulosChave), listaBend(valoresChave), chaveDoRotuloDaAlternativa(correctAnswer))) {
    falhar('quiz', valores, 'alternativas não vazias e distintas, com a resposta certa entre elas');
  }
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
