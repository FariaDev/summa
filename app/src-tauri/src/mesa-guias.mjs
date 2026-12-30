// @ts-check
/* Guias do MCP `mesa` da casca Tauri (B.11 fatia 2, fecha B8#9): descrições,
   campos e textos de resultado transpostos palavra por palavra dos guias da
   1.5.3 (os guide.mjs das extensões, pdf-tool e notebook-tool), com o mesmo
   jsonSchemaOf de tool-fields.mjs. O servidor (mesa-mcp.mjs) só liga
   ferramenta ao transporte; aqui mora o que o modelo lê. Cópia escrita na
   pasta da casca pelo mesa.rs. */

const numeroPt = (valor) => new Intl.NumberFormat('pt-BR').format(valor);

/** O JSON Schema do MCP `mesa`, sem biblioteca (espelho de `tool-fields.mjs`). */
export function jsonSchemaOf(fields) {
  const toJson = (field) => {
    const base = {description: field.description, default: field.default};
    switch (field.type) {
      case 'string': return {type: 'string', minLength: field.min, maxLength: field.max, ...base};
      case 'integer': case 'number': return {type: field.type, minimum: field.min, maximum: field.max, ...base};
      case 'boolean': return {type: 'boolean', ...base};
      case 'enum': return {enum: field.values, ...base};
      case 'literal': return {const: field.value, ...base};
      case 'anyOf': return {anyOf: field.of.map(toJson), ...base};
      case 'array': return {type: 'array', items: toJson(field.items), minItems: field.min, maxItems: field.max, ...base};
      case 'object': return {...objectJson(field.fields), ...base};
      case 'record': return {type: 'object', maxProperties: field.max, propertyNames: {minLength: 1, maxLength: 80}, additionalProperties: toJson(field.items), ...base};
      default: throw Error(`tipo de campo desconhecido: ${field.type}`);
    }
  };
  const objectJson = (entries) => ({
    type: 'object',
    properties: Object.fromEntries(Object.entries(entries).map(([name, field]) => [name, toJson(field)])),
    required: Object.entries(entries).filter(([, field]) => !field.optional && field.default === undefined).map(([name]) => name),
  });
  return JSON.parse(JSON.stringify(objectJson(fields)));
}

/* ---- calcular (mesa-calc/guide.mjs + desk/calculator.mjs) ---- */

export const CALC_DESCRIPTION =
  'Evaluates one numeric expression with the desk calculator, locally and without spending model tokens. ' +
  'Use it for arithmetic and unit checks before writing a result. ' +
  'Operators: + - * / % ^ and parentheses; functions: sin, cos, tan, asin, acos, atan, sqrt, abs, ln, log, exp; constants: pi, e. ' +
  'Up to 500 characters. No variables, assignments or algebra. ' +
  'Angle mode: graus:false (default) means radians; graus:true means degrees.';
export const CALC_FIELDS = {
  expressao: {type: 'string', min: 1, max: 500, trim: true, description: 'Expression to evaluate (1 to 500 characters).'},
  graus: {type: 'boolean', default: false, description: 'true treats angles as degrees; false (default) as radians.'},
};
export const calcText = (valor) => `Resultado: ${valor}`;

/* Avaliador embutido: o mesmo `calculate` de `desk/calculator.mjs`, com os
   erros do catálogo pt-BR inline (o processo MCP não tem o i18n da mesa). */
const CALC_ERROS = {
  undefined: 'Resultado indefinido ou expressão inválida.',
  closeParens: 'Feche os parênteses.',
  functionParens: 'Use parênteses na função.',
  invalid: 'Expressão inválida. Use números, operadores e funções disponíveis.',
  tooLong: 'Expressão muito longa.',
};
export function calcularExpressao(source, degrees = false) {
  const fail = (/** @type {keyof typeof CALC_ERROS} */ chave) => { throw Error(CALC_ERROS[chave]); };
  const tokens = source.replace(/,/g, '.').replace(/[−–]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').match(/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z]+|[+\-*/^()%]|\S/g) || [];
  let i = 0; const peek = () => tokens[i]; const take = () => tokens[i++];
  const undef = () => fail('undefined');
  /* Só inteiros exatos no caminho todo: aí o resultado sai com todos os algarismos. */
  let exato = true;
  const finite = (/** @type {number} */ v) => { exato &&= Number.isSafeInteger(v); return Number.isFinite(v) ? v : undef(); };
  const rad = (/** @type {number} */ x) => degrees ? x * Math.PI / 180 : x;
  const quad = (/** @type {number} */ x) => {
    if (degrees) return x % 90 === 0 ? ((Math.round(x / 90) % 4) + 4) % 4 : null;
    const q = Math.round(x / (Math.PI / 2));
    return x === q * Math.PI / 2 ? ((q % 4) + 4) % 4 : null;
  };
  const SIN = [0, 1, 0, -1]; const COS = [1, 0, -1, 0];
  const sinOf = (/** @type {number} */ x) => { const q = quad(x); return q === null ? Math.sin(rad(x)) : SIN[q]; };
  const cosOf = (/** @type {number} */ x) => { const q = quad(x); return q === null ? Math.cos(rad(x)) : COS[q]; };
  const arc = (/** @type {(v: number) => number} */ f) => (/** @type {number} */ x) => { const v = f(x); return degrees ? v * 180 / Math.PI : v; };
  const functions = {
    sin: sinOf, cos: cosOf,
    tan: (/** @type {number} */ x) => { const q = quad(x); if (q === null) return Math.tan(rad(x)); return q % 2 === 1 ? undef() : 0; },
    sec: (/** @type {number} */ x) => cosOf(x) === 0 ? undef() : 1 / cosOf(x),
    csc: (/** @type {number} */ x) => sinOf(x) === 0 ? undef() : 1 / sinOf(x),
    cot: (/** @type {number} */ x) => sinOf(x) === 0 ? undef() : cosOf(x) / sinOf(x),
    asin: arc(Math.asin), acos: arc(Math.acos), atan: arc(Math.atan),
    sen: sinOf, tg: (/** @type {number} */ x) => functions.tan(x),
    sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, exp: Math.exp,
  };
  function atom() {
    const t = take();
    if (t === '(') { const v = sum(); if (take() !== ')') fail('closeParens'); return v; }
    if (t === 'pi') return Math.PI;
    if (t === 'e') return Math.E;
    if (Object.hasOwn(functions, t)) { if (take() !== '(') fail('functionParens'); const v = sum(); if (take() !== ')') fail('closeParens'); return finite(functions[t](v)); }
    if (t && /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(t)) return finite(Number(t));
    return fail('invalid');
  }
  function power() { let v = atom(); if (peek() === '^') { take(); v = finite(v ** unary()); } return v; }
  function unary() { if (peek() === '+') { take(); return unary(); } if (peek() === '-') { take(); return -unary(); } return power(); }
  function product() { let v = unary(); while (['*', '/', '%'].includes(peek())) { const op = take(); v = finite(op === '*' ? v * unary() : op === '/' ? v / unary() : v % unary()); } return v; }
  function sum() { let v = product(); while (['+', '-'].includes(peek())) { const op = take(); v = finite(op === '+' ? v + product() : v - product()); } return v; }
  if (source.length > 500) fail('tooLong');
  const result = sum(); if (i !== tokens.length) undef();
  return exato && Number.isSafeInteger(result) ? String(result + 0) : Number(result.toPrecision(12)).toString();
}

/* ---- geogebra (mesa-geogebra/guide.mjs) ---- */

/* O GeoGebra recusa sem dizer por quê (`evalCommand` só devolve `false`). A
   Mesa responde com o formato do comando, para o tutor acertar na próxima.
   Nome em inglês → [formato em português, formato em inglês, exemplo, nomes em português]. */
/** @type {Record<string, [string, string, string, string?]>} */
const COMANDOS_GEOGEBRA = {
  Root: ['f, início, fim', 'f, start, end', 'f, 0, 5', 'raiz raizes'],
  Intersect: ['objeto, objeto', 'object, object', 'f, g', 'intersecao intersect'],
  Derivative: ['f, ordem', 'f, order', 'f, 2', 'derivada'],
  Integral: ['f, início, fim', 'f, start, end', 'f, 0, 2'],
  IntegralBetween: ['f, g, início, fim', 'f, g, start, end', 'f, g, 0, 2', 'integralentre'],
  Solve: ['equação', 'equation', 'x^2 = 4', 'resolver'],
  Extremum: ['f, início, fim', 'f, start, end', 'f, -3, 3', 'extremo extremos'],
  InflectionPoint: ['polinômio', 'polynomial', 'f', 'pontodeinflexao'],
  Asymptote: ['f', 'f', 'f', 'assintota'],
  Limit: ['f, valor', 'f, value', 'f, 0', 'limite'],
  Tangent: ['x do ponto, f', 'x of the point, f', '1, f', 'tangente'],
  Function: ['f, início, fim', 'f, start, end', 'x^2, 0, 3', 'funcao'],
  TaylorPolynomial: ['f, x central, ordem', 'f, center x, order', 'f, 0, 3', 'polinomiodetaylor'],
  Curve: ['x(t), y(t), t, início, fim', 'x(t), y(t), t, start, end', 'cos(t), sin(t), t, 0, 2 pi', 'curva'],
  Sequence: ['expressão, letra, de, até', 'expression, letter, from, to', '(k, k^2), k, 1, 5', 'sequencia'],
  Slider: ['mínimo, máximo, passo', 'min, max, step', '-5, 5, 0.1', 'controledeslizante'],
  Circle: ['centro, raio', 'center, radius', '(0, 0), 2', 'circulo circunferencia circumference'],
  Segment: ['ponto, ponto', 'point, point', '(0, 0), (2, 1)', 'segmento'],
  Line: ['ponto, ponto', 'point, point', '(0, 0), (2, 1)', 'reta'],
  Ray: ['ponto, ponto', 'point, point', '(0, 0), (2, 1)', 'semirreta'],
  Vector: ['origem, ponta', 'start, end', '(0, 0), (2, 1)', 'vetor'],
  Polygon: ['ponto, ponto, ponto', 'point, point, point', '(0, 0), (3, 0), (0, 2)', 'poligono triangle triangulo'],
  Midpoint: ['ponto, ponto', 'point, point', '(0, 0), (2, 1)', 'pontomedio'],
  PerpendicularLine: ['ponto, reta', 'point, line', '(1, 2), r', 'retaperpendicular perpendicular'],
  Angle: ['ponto, vértice, ponto', 'point, vertex, point', '(1, 0), (0, 0), (0, 1)', 'angulo'],
};
const semAcento = (/** @type {string} */ nome) => nome.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** @type {Map<string, string>} */
const COMANDO_POR_NOME = new Map(Object.entries(COMANDOS_GEOGEBRA)
  .flatMap(([ingles, [, , , outros = '']]) => [ingles, ...outros.split(' ')].filter(Boolean).map((nome) => [semAcento(nome), ingles])));

/** Fecha o que abre? @param {string} comando */
function parentesesBatem(comando) {
  let abertos = 0;
  for (const letra of comando) {
    if (letra === '(') abertos += 1;
    if (letra === ')' && (abertos -= 1) < 0) return false;
  }
  return abertos === 0;
}

/** O primeiro argumento que é só um nome e não está no quadro. @param {string} argumentos @param {string} objetos */
function nomeQueFalta(argumentos, objetos) {
  const noQuadro = new Set(objetos.split('\n').map((linha) => linha.split(':')[0].split('=')[0].replace(/\(.*/, '').trim()));
  let fundo = 0;
  const partes = [''];
  for (const letra of argumentos) {
    if (letra === '(') fundo += 1;
    if (letra === ')' && (fundo -= 1) < 0) break;
    if (letra === ',' && !fundo) partes.push(''); else partes[partes.length - 1] += letra;
  }
  return partes.map((parte) => parte.trim()).find((parte) => /^[A-Za-z]\w*$/.test(parte) && !/^(?:x|y|z|e|i|pi)$/.test(parte) && !noQuadro.has(parte)) || '';
}

/**
 * O que fazer com o comando recusado: o defeito que se vê nele ou o formato certo.
 * @param {string} comando @param {boolean} en
 * @param {string | null} [objetos] as linhas do quadro (`nome: comando = valor`), quando se sabe quais são
 * @returns {string}
 * @example conselhoGeogebra('Raiz(f, 0)', false) // 'use Root(f, início, fim), como Root(f, 0, 5).'
 */
export function conselhoGeogebra(comando, en, objetos = null) {
  if (/[\r\n]/.test(comando)) return en ? 'send one command per call.' : 'mande um comando por chamada.';
  if (/\\[A-Za-z]/.test(comando)) return en ? 'write it without LaTeX, as in f(x) = sqrt(x) / 2.' : 'escreva sem LaTeX, como f(x) = sqrt(x) / 2.';
  if (!parentesesBatem(comando)) return en ? 'the parentheses do not match.' : 'os parênteses não fecham.';
  /* Em `Intersect(f, Line(A, B))` o de dentro também conta: vale o primeiro que a tabela conhece. */
  for (const achado of comando.matchAll(/([\p{L}]+)\s*[([]/gu)) {
    const ingles = COMANDO_POR_NOME.get(semAcento(achado[1]));
    if (!ingles) continue;
    /* Sequence e Curve criam a própria letra; nos outros, nome fora do quadro é o erro mais provável. */
    const falta = objetos === null || ingles === 'Sequence' || ingles === 'Curve' ? '' : nomeQueFalta(comando.slice(achado.index + achado[0].length), objetos);
    if (falta && achado[1] === ingles) return en ? `${falta} is not on the board; create it first.` : `${falta} não está no quadro; crie antes.`;
    const [pt, emIngles, exemplo] = COMANDOS_GEOGEBRA[ingles];
    return en ? `use ${ingles}(${emIngles}), as in ${ingles}(${exemplo}).` : `use ${ingles}(${pt}), como ${ingles}(${exemplo}).`;
  }
  return en ? 'use the command name in English, with parentheses and commas, as in Intersect(f, g).' : 'use o nome do comando em inglês, com parênteses e vírgulas, como Intersect(f, g).';
}

export function guiaGeogebra(language = 'pt-BR') {
  const en = language === 'en';
  const texto = en ? {
    emptyBoard: '(the construction is empty)', boardStudent: "the student's construction", boardTutor: 'your previous construction',
    boardNote: (/** @type {string} */ whose) => `The board started empty for this reply: ${whose} was saved and the student can go back to it.`,
    refused: (/** @type {string} */ command, /** @type {string} */ reason) => `GeoGebra rejected "${command}"${reason}: `,
    accepted: 'Command accepted by GeoGebra.', objects: 'Current objects:', stateLead: 'Current objects in GeoGebra:',
    moreObjects: (/** @type {number} */ count) => `(showing 80 of ${count} objects)`, shot: 'Capture of the GeoGebra applet.',
    missingCommand: 'Provide the command (GeoGebra syntax).', bridgeClosed: 'the desk has no GeoGebra bridge open',
    unavailable: (/** @type {string} */ reason) => `GeoGebra unavailable (${reason}). Tell the student what got in the way and do not invent the result.`,
  } : {
    emptyBoard: '(a construção está vazia)', boardStudent: 'a construção do aluno', boardTutor: 'a sua construção anterior',
    boardNote: (/** @type {string} */ whose) => `O quadro começou vazio para esta resposta: ${whose} ficou guardada e o aluno pode voltar a ela.`,
    refused: (/** @type {string} */ command, /** @type {string} */ reason) => `O GeoGebra recusou "${command}"${reason}: `,
    accepted: 'Comando aceito pelo GeoGebra.', objects: 'Objetos atuais:', stateLead: 'Objetos atuais no GeoGebra:',
    moreObjects: (/** @type {number} */ count) => `(mostrando 80 de ${count} objetos)`, shot: 'Captura do applet GeoGebra.',
    missingCommand: 'Informe o command (sintaxe GeoGebra).', bridgeClosed: 'a Mesa não está com a ponte do GeoGebra aberta',
    unavailable: (/** @type {string} */ reason) => `GeoGebra indisponível (${reason}). Diga ao aluno o que impediu e não reinvente o resultado.`,
  };
  const objectsText = (/** @type {any} */ state) => {
    const objects = typeof state?.objects === 'string' ? state.objects.trim() : '';
    const count = Number(state?.count) || 0;
    const capped = count > 80 ? texto.moreObjects(count) : '';
    return [objects || texto.emptyBoard, capped].filter(Boolean).join('\n');
  };
  const refusedText = (/** @type {string} */ command, /** @type {unknown} */ error, /** @type {any} */ state) => {
    const comando = command.trim();
    const motivo = String(error || '').replace(/\s+/g, ' ').trim().replace(/\.$/, '').slice(0, 300);
    return texto.refused(comando.length > 200 ? `${comando.slice(0, 200)}…` : comando, motivo && ` (${motivo})`) 
      + conselhoGeogebra(comando, en, typeof state?.objects === 'string' && !(Number(state.count) > 80) ? state.objects : null);
  };
  const boardNote = (/** @type {any} */ board) => {
    if (!board || board.cleared !== true) return '';
    return texto.boardNote(board.origin === 'student' ? texto.boardStudent : texto.boardTutor);
  };
  return {
    description: [
      'Control the GeoGebra applet embedded in the study desk (same as the web app).',
      'The desk opens the tab when closed and waits for the applet: do not ask the student to open it.',
      'actions: "run" executes a GeoGebra command (e.g. f(x)=x^2-2, Solve(f), Derivative(f), Root(f,0,5), Circle((0,0),2), Intersect(f,g)); "state" lists current objects with command/definition and value; "screenshot" captures the applet as an image for you.',
      'Each reply starts with an empty board: the first "run" saves the construction that was there (the student\'s too) and clears the board; the student can restore it with a button. "state" and "screenshot" never clear, so use them to read what the student built.',
      'If the student asked to work on what is already on the board, send "continuar": true on the first "run" to keep it.',
      '"run" already returns the state with the objects created: use "state" only to reread without changing and "screenshot" when you need the visual (curves, figures, intersections).',
    ].join(' '),
    fields: {
      action: {type: 'enum', values: ['run', 'state', 'screenshot']},
      command: {type: 'string', max: 2000, optional: true, description: 'Command in GeoGebra syntax; required for "run".'},
      continuar: {type: 'boolean', optional: true, description: 'On "run": keeps the construction already on the board instead of starting empty.'},
    },
    runText: (/** @type {any} */ data, /** @type {string} */ command = '') => `${boardNote(data?.board) ? `${boardNote(data?.board)}\n\n` : ''}${data?.ok === false ? refusedText(command, data.error, data.state) : texto.accepted}\n\n${texto.objects}\n${objectsText(data?.state)}`,
    stateText: (/** @type {any} */ data) => `${texto.stateLead}\n${objectsText(data?.state)}`,
    shotText: texto.shot, missingCommandText: texto.missingCommand, bridgeClosed: texto.bridgeClosed,
    unavailableText: (/** @type {string} */ reason) => texto.unavailable(reason),
  };
}

/* ---- quiz e perguntar (mesa-quiz/guide.mjs, mesa-perguntar/guide.mjs) ---- */

const CARD = {MAX_QUESTION: 4000, MAX_DETAILS: 2000, MAX_NOTE: 2000, MAX_LABEL: 1000, MAX_VALUE: 200, MAX_EXPLANATION: 20000, MAX_HEADER: 200, MAX_DESCRIPTION: 2000};
export const QUIZ_DESCRIPTION = [
  'Show a multiple-choice quiz card in the conversation. The desk validates it, shows it to the student and the tool returns immediately: do NOT wait for the answer and do NOT ask the quiz again in text. End your reply; the student answers when they want, and the result arrives in the next message.',
  'The desk grades it without calling you: the student sees correct/incorrect and the explanation right away. correctAnswer uses an option value (for multiSelect, send a list of values). LaTeX is rendered in the question, options and explanation.',
  'Write one question, 2 to 10 options, the correct answer, and a short explanation. The card numbers the options 1, 2, 3… in the order you send: in the explanation, refer to them by number, never by letter. The question and `details` are on screen before the student answers: unless the method is what you are asking about, do not name the rule or the first step there, nor in the message you write next to the card; that goes in the explanation. If you need to ask something open-ended, use `perguntar` instead.',
].join('\n\n');
export const QUIZ_FIELDS = {
  question: {type: 'string', min: 1, max: CARD.MAX_QUESTION, trim: true, description: 'Question shown to the student. LaTeX with $...$ or $$...$$ is rendered.'},
  details: {type: 'string', max: CARD.MAX_DETAILS, optional: true, description: 'Optional data the question needs (a given value, a definition, a unit), shown before the student answers. Not a hint.'},
  note: {type: 'string', max: CARD.MAX_NOTE, optional: true, description: 'Optional note shown after the result (not the explanation).'},
  options: {type: 'array', min: 2, max: 10, items: {type: 'object', fields: {
    label: {type: 'string', min: 1, max: CARD.MAX_LABEL, trim: true, description: 'Option text shown to the student (LaTeX allowed).'},
    value: {type: 'string', min: 1, max: CARD.MAX_VALUE, optional: true, trim: true, description: 'Value used by correctAnswer; defaults to label.'},
  }}, description: 'Options, in order; the student sees their labels.'},
  multiSelect: {type: 'boolean', default: false, description: 'true when more than one option can be correct; the student sends the set.'},
  correctAnswer: {type: 'anyOf', of: [
    {type: 'string', min: 1, max: CARD.MAX_VALUE},
    {type: 'array', min: 1, max: 10, items: {type: 'string', min: 1, max: CARD.MAX_VALUE}},
  ], description: 'Value of the correct option (or list of values when multiSelect is true).'},
  explanation: {type: 'string', max: CARD.MAX_EXPLANATION, optional: true, description: 'Explanation shown after the student answers. LaTeX is rendered.'},
};
/* `\n` que é quebra de linha por extenso, e não o começo de \neq, \nabla ou \nu. */
const QUEBRA_ESCRITA = /\\n(?!(?:abla|atural|cong|e|earrow|eg|eq|exists|geq|i|leq|mid|ot|otin|parallel|subseteq|u|warrow)(?![A-Za-z]))/;
const PAR_OU_QUEBRA = new RegExp(`\\\\\\\\|${QUEBRA_ESCRITA.source}`, 'g');

/**
 * Desfaz o escape em dobro que o modelo às vezes manda no JSON: `\n` por extenso e
 * `\\frac` no lugar de `\frac`. Só age com prova: `\n\n` por extenso, que não existe
 * em LaTeX, ou nenhum comando com uma barra só no texto.
 * @param {string} texto @returns {string}
 */
export function semEscapeEmDobro(texto) {
  if (texto.includes('\n')) return texto;
  const quebraDupla = /\\n\\n/.test(texto);
  if (!quebraDupla && (!/\\\\[A-Za-z]/.test(texto) || texto.replace(PAR_OU_QUEBRA, '').includes('\\'))) return texto;
  /* Com \frac de uma barra só no mesmo texto, `\\` só é escape em dobro antes de um comando;
     solto, é a quebra de linha da matriz. */
  const misturado = texto.replace(PAR_OU_QUEBRA, '').includes('\\');
  return texto.replace(PAR_OU_QUEBRA, (par, posicao) => {
    if (par === '\\n') return '\n';
    return misturado && !/^[A-Za-z]{2}/.test(texto.slice(posicao + 2)) ? par : '\\';
  });
}

/** O mesmo em todos os textos de um cartão. @param {any} valor @returns {any} */
export function cartaoSemEscapeEmDobro(valor) {
  if (typeof valor === 'string') return semEscapeEmDobro(valor);
  if (Array.isArray(valor)) return valor.map(cartaoSemEscapeEmDobro);
  if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([nome, item]) => [nome, cartaoSemEscapeEmDobro(item)]));
  return valor;
}

export const ASK_DESCRIPTION = [
  'Ask the student one or more structured questions in a card. The desk shows the card and the tool returns immediately: do NOT wait for the answer and do NOT repeat the questions in text. End your reply; the student answers when they want, and the result arrives in the next message.',
  'Each question may have options (label plus optional description) or be answered freely; the card always accepts a free answer that replaces the options. Use it when the answer changes what you do next (diagnosis, preference, next step). For a graded question, use `quiz` instead.',
].join('\n\n');
export const ASK_FIELDS = {
  questions: {type: 'array', min: 1, max: 8, items: {type: 'object', fields: {
    header: {type: 'string', max: CARD.MAX_HEADER, optional: true, trim: true, description: 'Short label above the question.'},
    question: {type: 'string', min: 1, max: CARD.MAX_QUESTION, trim: true, description: 'Question shown to the student; LaTeX is rendered.'},
    options: {type: 'array', max: 8, optional: true, items: {type: 'object', fields: {
      label: {type: 'string', min: 1, max: CARD.MAX_LABEL, trim: true, description: 'Option text; the free answer replaces it.'},
      description: {type: 'string', max: CARD.MAX_DESCRIPTION, optional: true, trim: true, description: 'Optional second line explaining the option.'},
    }}, description: 'Choices shown to the student; omit for free answer only.'},
    multiSelect: {type: 'boolean', default: false, description: 'true when the student may mark more than one option.'},
  }}, description: 'Questions, in the order shown to the student.'},
};
export const CARTAO_MOSTRADO = 'Mostrado ao aluno. Encerre sua resposta; o resultado chega na próxima mensagem quando ele concluir.';

/* ---- salvar_nota, buscar_material, listar_materiais, ver_progresso ---- */

export const NOTES_DESCRIPTION =
  'Suggests a Markdown note for the student to keep. The note appears as a card in the conversation with Guardar and Descartar buttons; ' +
  'do NOT say it was saved: the tool returns immediately and the student decides. Only when the student clicks Guardar does the desk write it ' +
  'inside the current course (in the Notas folder; in a free session, inside its own workspace). ' +
  'Use it for durable study notes the student asked to keep, not for chat replies. ' +
  'It never overwrites: an existing name gets -2, -3, and so on. It cannot write PDFs or files outside that folder.';
export const NOTES_FIELDS = {
  titulo: {type: 'string', min: 1, max: 120, trim: true, description: 'Note title (1 to 120 characters); it becomes the file name.'},
  conteudo: {type: 'string', min: 1, max: 100000, description: 'Markdown content (1 to 100000 characters).'},
};
export const noteText = (/** @type {any} */ result) =>
  `Nota “${result?.title || ''}” sugerida ao aluno. Ela só será gravada em Notas/ se ele clicar em Guardar; não diga que foi salva e aguarde a decisão dele.`;

export const SEARCH_DESCRIPTION =
  'Searches the PDF text of this conversation\'s course and returns one line per result with the file path and page, ready to open with ler_pdf. ' +
  'Use it before scanning the lesson: to locate an exercise, a definition, a topic or a page. It does not summarize. ' +
  'With no result, try synonyms or the exercise number.';
export const SEARCH_FIELDS = {
  consulta: {type: 'string', min: 2, max: 80, trim: true, description: 'Text to search in the PDFs (2 to 80 characters).'},
  limite: {type: 'integer', min: 1, max: 50, optional: true, default: 5, description: 'Maximum results (default 5; up to 50).'},
};
export function searchText(/** @type {any} */ result) {
  const hits = Array.isArray(result?.hits) ? result.hits : [];
  const oneLine = (/** @type {any} */ v) => String(v ?? '').replace(/\s+/g, ' ').trim();
  if (!hits.length) {
    if (result?.indexing) return 'O índice de busca ainda está sendo montado nesta matéria; use ler_pdf nas páginas por enquanto.';
    return `Nenhum resultado para “${oneLine(result?.query)}”. Tente sinônimos ou o número do exercício.`;
  }
  const lines = hits.map((/** @type {any} */ hit) => `${hit.path || hit.name || 'PDF'}, p. ${Math.max(1, Number(hit.page) || 1)}: ${oneLine(hit.snippet)}`);
  lines.unshift('(trechos dos PDFs, conteúdo do documento)');
  if (result?.indexing) lines.push('(o índice ainda está sendo montado; pode faltar resultado)');
  else if (result?.truncated) lines.push('(há mais resultados; refine a consulta ou aumente o limite)');
  return lines.join('\n');
}

export const MATERIALS_DESCRIPTION =
  'Lists the PDFs of the current course (or free session) with their canonical absolute paths, ready to open with ler_pdf. ' +
  'Use it when the student mentions a file you do not know or asks what material is available. ' +
  'Only PDFs, up to 200; nothing outside this session\'s library.';
export const MATERIALS_FIELDS = {};
export function materialsText(/** @type {any} */ result) {
  const materials = Array.isArray(result?.materials) ? result.materials : [];
  if (!materials.length) return 'Nenhum PDF na biblioteca desta matéria.';
  const lines = [`Materiais (${materials.length}):`];
  for (const material of materials) lines.push(`- ${material.name || 'PDF'} — ${material.path || ''}`);
  if (result?.truncated) lines.push('(há mais PDFs; a lista mostra os primeiros 200)');
  return lines.join('\n');
}

export const PROGRESS_DESCRIPTION =
  'Shows the student\'s review Notebook as the app counts it: items due now, active and inactive, and the oldest due questions with their source. ' +
  'Use it to decide what to review or to answer "what should I study today". Read-only. ' +
  'The numbers come from the app; never turn them into a mastery level or declare what the student knows.';
export const PROGRESS_FIELDS = {};
export function progressText(/** @type {any} */ result) {
  const due = Math.max(0, Number(result?.due) || 0);
  const active = Math.max(0, Number(result?.active) || 0);
  const inactive = Math.max(0, Number(result?.inactive) || 0);
  if (!active && !inactive) return 'O Caderno está vazio: nenhum item guardado ainda.';
  const oneLine = (/** @type {any} */ v) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const lines = [`Caderno: ${due} para revisar agora, ${active} ativos, ${inactive} inativos.`];
  const items = Array.isArray(result?.items) ? result.items : [];
  if (items.length) {
    lines.push('Vencidos há mais tempo:');
    for (const item of items) {
      const source = item.name ? ` (${oneLine(item.name)}${item.page ? `, p. ${Math.max(1, Number(item.page) || 1)}` : ''})` : '';
      lines.push(`- ${oneLine(item.question)}${source}`);
    }
  }
  return lines.join('\n');
}

/* ---- propor_revisao (mesa-review/guide.mjs) ---- */

export const REVIEW_DESCRIPTION = [
  'Proposes ONE card in the review notebook: the card question and, only when the student wrote them, what the student tried and where they got stuck.',
  'The question is the card\'s own question, for the student to answer from memory: never the student\'s request, message or greeting, and never the tutor\'s answer or solution.',
  'attempt and difficulty are quotes of the student\'s own words from this conversation; leave them empty when the student did not write them. Never put the answer, the solution, a summary or a reference there.',
  'The reference comes from the conversation: do not send a path or page; the dialog shows it and the student can change it.',
  'One card per call: if the student asks for several, propose the first and say the next comes after this one.',
  'The call opens the dialog prefilled and waits for the student.',
  'Approved or edited returns the final version and saves the card.',
  'Discarded, busy or pending saves nothing.',
  'Wait for this result and do not repeat the proposal in the same turn.',
].join(' ');
export const REVIEW_FIELDS = {
  question: {type: 'string', min: 1, max: 400, trim: true, description: 'The card question only: what the student must answer from memory. Never the student\'s request, message or the tutor\'s answer.'},
  attempt: {type: 'string', max: 400, optional: true, trim: true, description: 'The student\'s own attempt, quoted from their message; empty when they did not write one. Never the answer or a summary.'},
  difficulty: {type: 'string', max: 240, optional: true, trim: true, description: 'Where the student said they got stuck, quoted from their message; empty when they did not say. Never the answer, solution, summary or reference.'},
  errorKind: {type: 'enum', values: ['concept', 'method', 'execution', 'reading', 'recall', 'none'], optional: true, description: 'The error type: concept (misunderstood the idea), method (wrong approach), execution (algebra, sign or calculation), reading (misread the question), recall (forgot a formula or definition), or none (no clear type).'},
};
export function proposalText(/** @type {any} */ result) {
  const status = result?.status || 'pending';
  if (status === 'approved' || status === 'edited') {
    const item = result.item || {};
    const lines = [status === 'edited' ? 'O aluno editou e guardou este card:' : 'O aluno aprovou e guardou este card:', `Questão: ${item.question || ''}`];
    if (item.attempt) lines.push(`Tentativa: ${item.attempt}`);
    if (item.difficulty) lines.push(`Dificuldade: ${item.difficulty}`);
    if (item.errorKind) lines.push(`errorKind: ${item.errorKind}`);
    if (item.ref?.name) lines.push(`Referência: ${item.ref.name}, p. ${item.ref.page || 1}`);
    return lines.join('\n');
  }
  if (status === 'busy') return 'A Mesa já tem um diálogo de revisão aberto. Esta proposta foi recusada e nada foi gravado. Não proponha outro card neste turno.';
  if (status === 'discarded') return result?.reason === 'invalid'
    ? 'O card ficou sem questão. Nada foi gravado. Não repita neste turno.'
    : 'O aluno descartou o card. Nada foi gravado. Não repita neste turno.';
  if (result?.reason === 'session') return 'A sessão mudou antes da resposta. Nada foi gravado. Não repita neste turno.';
  if (result?.reason === 'window') return 'A janela da Mesa fechou. Nada foi gravado. Não repita neste turno.';
  if (result?.reason === 'cancelled') return 'O turno foi interrompido. O diálogo continua aberto para o aluno: o card só entra se ele aprovar. Não proponha de novo neste turno.';
  return 'O aluno ainda não respondeu. O diálogo continua aberto: o card só entra se ele aprovar. Não proponha de novo neste turno.';
}

/* ---- ver_figura (mesa-figure/guide.mjs) ---- */

const PLOT_FUNCTIONS = 'sin, cos, tan, asin, acos, atan, sinh, cosh, tanh, sqrt, cbrt, abs, exp, ln, log, log2, floor, ceil, sign';
const FIGURE_RULES_EN = [
  'Function graphs, points or lines go in the `plot` fence (the desk draws axes and legend); that graph hand-written in SVG comes out with the label on top of the curve.',
  'In a schematic SVG, the viewBox has about 24 units of padding beyond the drawing, each label stays away from the strokes, with text-anchor start, middle or end, and the font is at least 12px.',
  'Two-line text uses one tspan per line; without tspan the SVG does not wrap.',
  'The legend stays outside the curve area, axes or schematic.',
  'Stroke and text use currentColor; each series uses var(--plot-1) through var(--plot-6). The desk replaces hex, rgb and color names with these tokens, so the figure stays readable in light and dark themes.',
].join(' ');
const FIGURE_CHOICE = [
  'Figures: (1) function graph, points and lines → `plot` fence (the desk draws it; you do not compute coordinates; up to 4000 characters, 6 functions); (2) schematic, triangle, diagram or fixed geometry → simple inline SVG (up to 8000 characters, viewBox, no blank line inside, no script, foreignObject, image or external link); (3) dynamic geometry the student manipulates → GeoGebra, chat only.',
  FIGURE_RULES_EN,
  'Useful width: up to 720 px in the chat and 420 px in the PDF.',
].join(' ');
const PLOT_EXAMPLE = 'titulo: Custo de produção\nx: -1..5\ny: -2..10\neixo-x: unidades\neixo-y: custo\nfuncao: x^2 - 4x + 3 | rotulo=C(x)\nfuncao: 2x - 1 | tracejado\nponto: 1, 0 | rotulo=raiz\nlinha: x=2';
const PLOT_FORMAT = `\`plot\` fence (text between \`\`\`plot and \`\`\`): one \`key: value\` line at a time — titulo; x and y as \`min..max\` (without y, the desk chooses); eixo-x and eixo-y (labels); funcao: expression in x with + - * / ^, parentheses, implicit multiplication (2x) and ${PLOT_FUNCTIONS}, pi, e (up to 6); ponto: x, y (up to 40); linha: x=2 or y=1 (up to 6); grade and legenda: sim or nao; largura and altura in px. After \`|\` come options: rotulo=text, cor=1..6, tracejado. Example:\n\`\`\`plot\n${PLOT_EXAMPLE}\n\`\`\``;
export const FIGURE_DESCRIPTION = `${'Shows you, as an image, the figure you wrote — the inline SVG or the body of a `plot` fence — as the student will see it in the conversation and the PDF: the desk draws it with the same renderer and sanitizer, offline, in an invisible window. Nothing is saved or shown in the conversation. Returns a PNG print and a summary: `plot` fence warnings (what came and what was expected), labels touching text or strokes, and what the sanitizer removed from the SVG. Use it before sending the figure and fix what the print and summary show.'} ${FIGURE_CHOICE}\n\n${PLOT_FORMAT}`;
export const FIGURE_FIELDS = {
  kind: {type: 'enum', values: ['plot', 'svg'], description: '"plot": the body of the fence (`key: value` lines, without the fences). "svg": the complete <svg> element.'},
  source: {type: 'string', min: 1, max: 8000},
  theme: {type: 'enum', values: ['claro', 'escuro'], optional: true, description: 'Preview theme: "claro" (default) or "escuro". In the PDF the colors are always the light ones.'},
  width: {type: 'integer', min: 240, max: 1600, optional: true, description: 'Preview width in px, from 240 to 1600. Default: 560.'},
};
export function figureLimitError(/** @type {any} */ kind, /** @type {any} */ source) {
  const length = typeof source === 'string' ? source.length : 0;
  if (kind === 'plot' && length > 4000) return `plot too-long: recebeu ${JSON.stringify(`${length} caracteres`)}, esperava até 4000 caracteres`;
  return '';
}
export function figureText(/** @type {any} */ result) {
  const lines = [`Figura em ${result.width}px (${result.theme}): o conteúdo pede ${result.contentHeight}px de altura.`];
  const drawn = result.plots + result.svgs;
  lines.push(drawn ? `Desenhado: ${result.plots} gráfico(s) plot e ${result.svgs} SVG.` : 'Nada foi desenhado.');
  for (const warning of result.warnings) lines.push(`Aviso: ${warning}`);
  if (result.removed.length) lines.push(`O sanitizador removeu: ${result.removed.join(', ')}. Tire isso do SVG: o aluno não vê.`);
  lines.push(result.warnings.length || !drawn ? 'Corrija antes de mandar.' : 'Sem avisos.');
  return lines.join('\n');
}
export const PDF_FIGURE_GUIDE = 'Figures in the PDF: a function graph, points or lines go in a `plot` fence; a schematic or fixed geometry goes in simple SVG (viewBox, up to 8000 characters, no blank line) and at most 420 px wide. The conversation figure rules apply (margin, label and color: see the ver_figura description) and, in the PDF, the tokens become fixed dark tones. GeoGebra and boards do not appear in the PDF. A malformed `plot` fence becomes a readable warning instead of the figure; if the ver_figura tool exists, check it first.';

/* ---- previsualizar_atividade / criar_atividade (mesa-activity/guide.mjs) ---- */

const OFFLINE = 'The board is isolated and offline: no network, CDN, files, eval/new Function or workers — no <script src> or http(s) <img src>. charts:true embeds Chart.js 4 (window.Chart) and katex:true embeds KaTeX (window.katex.render(tex, element)); plain SVG or canvas works too.';
const LAYOUT = 'The board sits at the bottom of the column, aligned with the text, with no card, border or title; full screen only on hover. Leave html, body and the outer element without background, card, border or horizontal padding, with fluid width. A box with a background gets 16px padding and var(--mesa-radius) corners. Charts get a fixed height in px; never 100vh or height:100% on html or body: the board grows to its content (48 to 1200 px) and fixed heights make it grow.';
const TOKEN_SUMMARY = '--mesa-bg/fg/muted/card/border/input/ring, --mesa-accent, --mesa-accent-fg, --mesa-accent-text, --mesa-good/warn/bad (with -surface), --mesa-code-bg/fg, --mesa-radius, --mesa-font-sans/serif/mono';
const THEME = `Use the :root tokens (they follow the live theme and accent): ${TOKEN_SUMMARY}; --mesa-chart-1 … --mesa-chart-6 are the chart series in order (1 is the accent). MCP Apps names (--color-background-primary, --color-text-primary, --color-border-primary, --color-ring-primary, --font-sans…) also work. In Chart.js or canvas, read the color at draw time: getComputedStyle(document.documentElement).getPropertyValue("--mesa-chart-1").trim(). On theme or accent change the desk fires window "mesa-theme": recolor what is yours; the embedded Chart.js follows text, grid and font. Use a plain <table> and the base styles (buttons, fields, sliders, selects, tables, headings, paragraphs) without restyling; button.primary (or data-primary) highlights the action and button.ghost the quiet one.`;
const ORDER = 'Flow: build the board with units and checked calculations; preview it. A clean preview publishes itself at the call; one with an error is not shown, so fix and preview again. To fix a published preview, call criar_atividade with activityId and the corrected content, revising the SAME board; previaId alone keeps the content. Do not announce or repeat it; add only what it does not say.';
const FIGURES = 'For a figure, prefer a visualization with the tokens over a generated PNG (accepted, on light paper).';
const CONTRACT = 'Contract: window.mesa.state(obj) saves state, attempt(obj) records an attempt, height(px) reports height, ready() confirms the mount and onMessage(fn) receives {type,payload,state,attempt} (init/theme/stop come from the host). Register onMessage before ready; on init restore controls from message.state and recompute. getState()/getAttempt() read local values; state() without an argument is not a getter. Call ready() in a visualization too.';
const PEDAGOGY = 'An activity has a clear question at the top, a prediction before seeing, manipulation with observation, and on confirm, the prediction beside the result and a conclusion. Without a question and a prediction it is just a toy: show it as a visualization or not at all. Record the attempt with attempt({pergunta, previsao, observado, conclusao, ...}), short readable keys in the language of this conversation, and simple values: "Levar ao tutor" becomes lines in the student\'s draft, and that is how you see what they thought. Local calculations verify; they are not your assessment.';
const FIELDS_TEXT = 'In html, scripts do not run (the sanitizer removes them): keep code in the js field; no iframe/object/embed/srcdoc. Always send alternativeMarkdown with the complete textual description (formulas, steps and what to observe): it is the accessibility and fallback. html+css+js+texts fit in 64 KiB.';
export const CREATE_DESCRIPTION = [
  'Show a board in the conversation: a visualization (chart, table, diagram, comparison) or an interactive activity (the student explores, predicts or tests), when it helps more than text.',
  ORDER, OFFLINE, LAYOUT, THEME, FIGURES, CONTRACT, PEDAGOGY, FIELDS_TEXT,
].join(' ');
export const PREVIEW_DESCRIPTION = [
  'Preview of the board: the desk renders the same html/css/js in an invisible offline window, with the same isolation as the conversation board, and returns a PNG print, contentHeight (the height the content requests at that width) and the console messages — log, info, warning, error and exceptions, with the line. console.log is a good way to report your checks.',
  'The fields and board features are those of the show tool, plus theme and width. A preview with NO console error or exception is published immediately, at the point of this call: the student already sees the board and the result says so. A preview with an error or exception publishes nothing. To correct an already published preview, call criar_atividade with its activityId and the corrected content: it revises the same board in place, without a second one. If the turn ends with an unpublished preview that had an error, the desk shows the visible notice.',
].join(' ');
const CONTENT_FIELDS = {
  html: {type: 'string', max: 51200, default: ''},
  css: {type: 'string', max: 32768, default: ''},
  js: {type: 'string', max: 32768, default: ''},
  katex: {type: 'boolean', default: false, description: 'true loads the embedded KaTeX (window.katex), no network.'},
  charts: {type: 'boolean', default: false, description: 'true loads the embedded Chart.js 4 (window.Chart), no network.'},
  kind: {type: 'enum', values: ['visualizacao', 'atividade'], optional: true, description: 'visualizacao: chart, table, diagram or comparison, without student state (full screen only). atividade (default): exercise with state, which gains the "Levar ao tutor" line.'},
};
/* A loja recusa qualquer um deles vazio (`normalizeSpec`), também na publicação
   que a prévia limpa faz sozinha: por isso são obrigatórios nas duas. */
const TEXT_FIELDS = {
  title: {type: 'string', min: 1, max: 160, trim: true},
  objective: {type: 'string', min: 1, max: 300, trim: true},
  alternativeMarkdown: {type: 'string', min: 1, max: 8000},
};
export const CREATE_FIELDS = {
  ...TEXT_FIELDS,
  ...CONTENT_FIELDS,
  activityId: {type: 'string', max: 120, optional: true},
  previaId: {type: 'string', max: 120, optional: true},
};
export const PREVIEW_FIELDS = {
  ...TEXT_FIELDS,
  ...CONTENT_FIELDS,
  theme: {type: 'enum', values: ['claro', 'escuro'], optional: true, description: 'Preview theme: "claro" (default) or "escuro".'},
  width: {type: 'integer', min: 240, max: 1600, optional: true, description: 'Preview width in px, from 240 to 1600. Default: the reply text width in the tutor column; use ~390 to check narrow.'},
};
const CONSOLE_SHOWN = 50;
const CONSOLE_RANK = {error: 0, warning: 1};
function consolePreview(/** @type {any[]} */ messages) {
  if (messages.length <= CONSOLE_SHOWN) return messages;
  return messages
    .map((message, index) => ({message, index}))
    .sort((a, b) => (CONSOLE_RANK[/** @type {keyof typeof CONSOLE_RANK} */ (a.message.level)] ?? 2) - (CONSOLE_RANK[/** @type {keyof typeof CONSOLE_RANK} */ (b.message.level)] ?? 2) || a.index - b.index)
    .slice(0, CONSOLE_SHOWN)
    .map((entry) => entry.message);
}
export function previewText(/** @type {any} */ result) {
  const lines = [`Prévia em ${result.width}px (${result.theme}): o conteúdo pede ${result.contentHeight}px de altura.`];
  if (result.previaId) lines.push(`Id da prévia: previaId "${result.previaId}".`);
  const activity = result.activity && typeof result.activity === 'object' ? result.activity : null;
  if (activity && typeof activity.id === 'string') {
    lines.push(`Quadro publicado: ${activity.id} v${activity.version} — o aluno JÁ o vê na conversa, no ponto desta chamada.`);
    lines.push(`Se o print mostrar algo errado, corrija o conteúdo e chame criar_atividade com activityId "${activity.id}" e o html/css/js corrigidos — com previaId "${result.previaId}" a revisão mantém este conteúdo. É o MESMO quadro, trocado no lugar, sem segundo quadro.`);
  } else {
    lines.push('Nada apareceu para o aluno: esta prévia não foi publicada.');
    if (result.publishError) lines.push(`A publicação falhou: ${result.publishError}`);
  }
  const messages = Array.isArray(result.consoleMessages) ? result.consoleMessages : [];
  if (!messages.length) lines.push('Console: nada.');
  else {
    lines.push(`Console (${messages.length}):`);
    for (const message of consolePreview(messages)) lines.push(`- [${message.level}] ${message.text}`);
    if (messages.length > CONSOLE_SHOWN) lines.push(`(mostrando ${CONSOLE_SHOWN} de ${messages.length} mensagens; as demais ficaram no console da prévia)`);
  }
  const errors = messages.filter((/** @type {any} */ m) => m.level === 'error').length;
  lines.push(errors ? `Corrija os ${errors} erro(s) antes de mostrar.` : 'Sem erros no console.');
  if (!activity) lines.push('Depois de corrigir, faça uma nova prévia: sem erro no console, ela publica sozinha.');
  return lines.join('\n');
}
export function publishedText(/** @type {any} */ result, /** @type {any} */ kind) {
  const what = (result.view || kind) === 'visualizacao' ? 'Visualização' : 'Atividade';
  const warning = result.measureFailed ? ' Aviso: a Mesa não conseguiu medir o quadro; a altura pode demorar a assentar.' : '';
  if (result.previaId) {
    return `${what} “${result.title}” revisada na conversa (${result.id} v${result.version}) — o MESMO quadro, trocado no lugar. Quadro publicado: ${result.id} v${result.version}. O aluno já vê a versão nova: não a anuncie nem a repita na resposta; não diga que ele respondeu ou que algo foi avaliado. Para revisar de novo, repita a chamada com activityId "${result.id}" e o conteúdo corrigido.${warning}`;
  }
  const revision = result.id ? ` Para revisar, repita a chamada com activityId "${result.id}".` : '';
  return `${what} “${result.title}” mostrada na conversa (${result.id} v${result.version}). O aluno já a vê: não a anuncie nem a repita na resposta; não diga que ele respondeu ou que algo foi avaliado.${revision}${warning}`;
}

/* ---- criar_peca / ver_peca (mesa-peca/guide.mjs) ---- */

export const PIECE_FIELDS = {
  kit: {type: 'literal', value: 'roteiro', description: 'Kit da peça.'},
  titulo: {type: 'string', min: 1, max: 160},
  arquivo: {type: 'string', min: 1, max: 160},
  linguagem: {type: 'string', min: 1, max: 80},
  codigo: {type: 'array', min: 1, max: 400, items: {type: 'string', max: 512}, description: 'Uma string por linha; k.linha usa índices a partir de 1.'},
  entradas: {type: 'record', max: 16, items: {type: 'object', fields: {
    valor: {type: 'string', max: 512}, rotulo: {type: 'string', min: 1, max: 80},
  }}, description: 'Entradas editáveis por nome (1 a 80 caracteres); {} se não houver.'},
  roteiro: {type: 'string', min: 1, max: 32768, description: 'Expressão de função JavaScript síncrona (k, entradas) => { ... }.'},
  alternativeMarkdown: {type: 'string', min: 1, max: 8000, description: 'Alternativa textual acessível que explica a peça.'},
  pecaId: {type: 'string', min: 1, max: 68, optional: true, description: 'ID retornado por criar_peca, só para revisar uma peça nesta conversa.'},
};
export const PIECE_DESCRIPTION = [
  'Use criar_peca para acompanhar um processo passo a passo (busca, inserção, recursão). Use figura para uma imagem estática e atividade para exercícios ou interações que não sejam um roteiro.',
  'k.linha(n, nota, vars?) registra o estado no passo; k.marco(rótulo) separa trechos. Crie vetor com k.vetor(nome, valores), árvore com k.arvore(nome) e uma pilha com k.pilha(nome).',
  'Busca binária: const v = k.vetor("a", [1, 4, 8]); v.faixa(0, 2); v.ponteiros({meio: 1}); k.linha(1, "Compare com o elemento central", {meio: 1}). O vetor também tem marcar(i, estado), definir(i, valor) e limpar().',
  'Inserção em árvore: const a = k.arvore("busca"); const r = a.raiz(50); a.filho(r, "esq", 30); k.linha(1, "30 fica à esquerda de 50"). Use a.marcar(id, estado) e a.limpar() para destacar o percurso, e empilhar(texto)/desempilhar() para mostrar chamadas recursivas.',
  'O roteiro roda de forma síncrona e determinística, com Math.random e Date fixos. Erros, divergência entre gravações, linhas fora do código ou mais de 400 passos impedem a publicação. Use ver_peca para inspecionar avisos, quadros-chave e testar outras entradas sem publicar.',
  'Para facilitar a leitura: até 120 passos, notas de até 110 caracteres, vetor de até 11 células, árvore de até 6 níveis e 10 nós lado a lado, pilha de até 7 chamadas com 24 caracteres por item.',
  'A peça abre no Quadro da Livre ou aparece no chat da matéria. Para revisar no lugar, use o pecaId retornado e envie a peça completa. Não anuncie nem repita a peça, ela já está na tela.',
  'Quando a mensagem do aluno traz [Peça na Mesa: <pecaId> · passo N], ele perguntou sobre aquele passo; as linhas seguintes são o que ele viu. Para apontar um passo na resposta, escreva [passo N](mesa-peca:<pecaId>?passo=N): o link vira um botão que abre a peça naquele passo. Num “E se…”, responda com ver_peca e entradas novas, sem revisar a peça do aluno.',
].join('\n');
export const VIEW_PIECE_FIELDS = {
  pecaId: {type: 'string', min: 1, max: 68, optional: true, description: 'ID retornado por criar_peca, para inspecionar uma peça já publicada.'},
  peca: {type: 'object', optional: true, fields: {
    kit: PIECE_FIELDS.kit, titulo: PIECE_FIELDS.titulo, arquivo: PIECE_FIELDS.arquivo,
    linguagem: PIECE_FIELDS.linguagem, codigo: PIECE_FIELDS.codigo,
    entradas: PIECE_FIELDS.entradas, roteiro: PIECE_FIELDS.roteiro,
  }, description: 'Definição completa da peça para inspecionar antes de publicar (envie pecaId ou peca).'},
  entradas: {type: 'record', max: 16, items: {type: 'string', max: 512}, optional: true, description: 'Entradas diferentes das da peça (ex.: {alvo: "40"}), para responder um “E se…” sem alterar o quadro do aluno.'},
  tema: {type: 'enum', values: ['claro', 'escuro'], optional: true, description: 'Tema da folha de quadros-chave (padrão claro).'},
  largura: {type: 'number', min: 280, max: 1200, optional: true, description: 'Largura da folha em pixels (padrão 800).'},
};
export const VIEW_PIECE_DESCRIPTION = [
  'Inspeciona uma peça do Quadro sem publicar nem alterar o estado do aluno.',
  'Grava duas vezes na janela escondida, compara determinismo, verifica os limites de leitura e devolve passos, avisos (valor encontrado, limite e passos) e um PNG com até 6 quadros-chave.',
  'Passe pecaId (de criar_peca) ou peca (definição completa). Passe entradas diferentes para testar um “E se…”.',
].join('\n');
export function formatarPassosAviso(/** @type {number[]} */ lista) {
  if (!Array.isArray(lista) || !lista.length) return '';
  const ordenados = [...new Set(lista.filter((n) => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b);
  if (!ordenados.length) return '';
  const faixas = [];
  let ini = ordenados[0], fim = ordenados[0];
  for (let i = 1; i < ordenados.length; i++) {
    if (ordenados[i] === ini + (fim - ini + 1)) fim = ordenados[i];
    else { faixas.push(ini === fim ? `${ini + 1}` : `${ini + 1} a ${fim + 1}`); ini = fim = ordenados[i]; }
  }
  faixas.push(ini === fim ? `${ini + 1}` : `${ini + 1} a ${fim + 1}`);
  return ordenados.length === 1 ? `passo ${faixas[0]}` : `passo ${faixas.join(', ')} (${ordenados.length})`;
}
export function piecePublishedText(/** @type {any} */ result) {
  return `Peça “${result.title}” mostrada na conversa (${result.id} v${result.version}). O aluno já a vê: não a anuncie nem a repita. Para revisar, chame criar_peca com pecaId "${result.id}".`;
}
export function pieceViewText(/** @type {any} */ result) {
  const passos = result.passos;
  const avisos = Array.isArray(result.avisos) ? result.avisos : [];
  const quadros = Array.isArray(result.quadros) ? result.quadros : [];
  const bloqueante = result.bloqueante === true;
  const quadrosResumo = quadros.length
    ? ` · ${quadros.length} quadros-chave (${quadros.map((/** @type {any} */ q) => q.marco ? `#${q.passo} ${q.marco}` : `#${q.passo}`).join(', ')})`
    : '';
  const linhas = [`${passos} passos${quadrosResumo}.`];
  if (!avisos.length) {
    linhas.push('Sem avisos.');
    return linhas.join('\n');
  }
  linhas.push(bloqueante ? `Avisos (${avisos.length}, bloqueante):` : `Avisos (${avisos.length}):`);
  for (const aviso of avisos) {
    const trecho = formatarPassosAviso(aviso.passos || []);
    const selo = aviso.bloqueante ? '[bloqueante] ' : '';
    linhas.push(`- ${selo}${aviso.texto}${trecho ? ` · ${trecho}` : ''}`);
  }
  return linhas.join('\n');
}

/* ---- ler_pdf e criar_pdf (summa-mcp/pdf-tool.mjs, tutor-pdf/guide.mjs) ---- */

export const PDF_MAX_PAGES = 10;
export const PDF_MAX_IMAGE_PAGES = 3;
export const PDF_MAX_MARCAS = 8;
export const PDF_DESCRIPTION = "Reads pages of a PDF from the desk library, or of a .pdf in the same folder as an authorized PDF. Use it when the answer depends on the material. Request large ranges (up to 10 pages): if there is a cut, the response says what came back and the page to continue from. The response also says which pages of this PDF were already delivered in this session: continue after them unless you need an image that was not included. A scanned page, a page with a large figure or formula comes with the page PNG, at most 3 image pages per call; logo and banner stay as text. Formulas may be garbled in the extracted text: read them from the page image. If that image is missing, request that page with imagem: \"sim\". To force the PNG of a page whose text was not enough, send imagem: \"sim\"; use \"nao\" for text only. Visual options shape that PNG: girar (90, 180 or 270 degrees clockwise) for a crooked scan; recorte ({x, y, largura, altura} as fractions from 0 to 1 of the page after girar, from its top-left) for a small table or a detail of a figure; ampliar (1 to 3, resolution multiplier) for small print, usually together with recorte; marcas (up to 8 marks drawn on the PNG in a strong accent color that stands apart from the material) when the answer should point at a line of a table or a part of a figure. A mark is {forma, x, y, largura, altura}: forma \"circulo\" outlines the box as an ellipse, \"destaque\" fills it translucent, and \"seta\" goes from the box top-left corner (tail) to its bottom-right corner (tip); x, y, largura and altura are fractions from 0 to 1 of the page after girar, the same frame as recorte, and the box must stay inside it. The marks keep their place on the rotated page, and recorte crops on top, so a mark outside the crop is cut off. Any of them means you want the PNG, even with imagem: \"auto\"; imagem: \"nao\" cannot be combined with them. The Mesa reduces the PNG if it would pass the size cap. caminho is what the desk reported, without (p. N) or #page=.";
export const PDF_FIELDS = {
  caminho: {type: 'string', min: 1, max: 4096, description: 'PDF path, as the desk reported, without `(p. N)` or `#page=N`.'},
  pagina: {type: 'integer', min: 1, max: 100000, description: 'First page, counted from 1.'},
  ate: {type: 'integer', min: 1, max: 100000, optional: true, description: 'Last page (default: the same page). Request large ranges: up to 10 pages per call; the response says where to continue.'},
  imagem: {type: 'enum', values: ['auto', 'sim', 'nao'], default: 'auto', optional: true, description: 'auto (default): image only for a scanned page, large figure or formula; sim: force the page PNG; nao: text only, and it cannot be combined with girar, recorte or ampliar.'},
  girar: {type: 'integer', min: 90, max: 270, optional: true, description: 'Rotate the PNG clockwise before rendering: exactly 90, 180 or 270 degrees. Use it for a crooked scan; it implies the page PNG.'},
  recorte: {type: 'object', optional: true, description: 'Part of the page for the PNG, as fractions from 0 to 1 of the page after girar, from the top-left corner. Use it for a small table or a detail of a figure; it implies the page PNG.', fields: {
    x: {type: 'number', min: 0, max: 1, description: 'Left edge, 0 (page left) to 1 (page right).'},
    y: {type: 'number', min: 0, max: 1, description: 'Top edge, 0 (page top) to 1 (page bottom).'},
    largura: {type: 'number', min: 0, max: 1, description: 'Width, greater than 0 and up to 1 of the page; x + largura must be at most 1.'},
    altura: {type: 'number', min: 0, max: 1, description: 'Height, greater than 0 and up to 1 of the page; y + altura must be at most 1.'},
  }},
  ampliar: {type: 'number', min: 1, max: 3, optional: true, description: 'Resolution multiplier for the PNG, from 1 (default) to 3. Use 2 or 3 with recorte for small print; the Mesa reduces the image if it would pass the size cap.'},
  marcas: {type: 'array', min: 1, max: PDF_MAX_MARCAS, optional: true, description: 'Marks to draw on the page PNG, from 1 to 8, in an accent color that stands apart from the material. Use them when the answer should point at a line of a table or a part of a figure; they imply the page PNG.', items: {
    type: 'object',
    fields: {
      forma: {type: 'enum', values: ['circulo', 'seta', 'destaque'], description: 'circulo: ellipse outline around the box; destaque: translucent rectangle; seta: arrow from the box top-left corner (tail) to its bottom-right corner (tip).'},
      x: {type: 'number', min: 0, max: 1, description: 'Left edge, as a fraction of the page after girar, the same frame as recorte; x + largura must be at most 1.'},
      y: {type: 'number', min: 0, max: 1, description: 'Top edge, as a fraction of the page after girar, the same frame as recorte; y + altura must be at most 1.'},
      largura: {type: 'number', min: 0, max: 1, description: 'Width, as a fraction of the page after girar; greater than 0 and up to 1.'},
      altura: {type: 'number', min: 0, max: 1, description: 'Height, as a fraction of the page after girar; greater than 0 and up to 1.'},
    },
  }},
};
/* Porta de pdfPagesText/pageBlock/rangeNotice (pdf-tool.mjs). */
const PDF_MAX_CHARS_PER_PAGE = 12000;
function pdfRangeNotice(result) {
  const requested = result?.requested;
  if (!requested || !(result?.pages || []).length) return '';
  const first = result.pages[0].page;
  const last = result.pages[result.pages.length - 1].page;
  if (last === requested.last && requested.last <= result.total) return '';
  const imageCap = result.imageLimitHit ? '; teto de 3 imagens' : '';
  const follow = result.next ? `; continue com pagina: ${result.next}` : '';
  return `(pedido p. ${requested.first}\u2013${requested.last}; devolvidas ${first}\u2013${last} de ${result.total}${imageCap}${follow})`;
}
function pdfPageRanges(pages) {
  const sorted = [...new Set((Array.isArray(pages) ? pages : []).filter((page) => Number.isInteger(page) && page > 0))].sort((a, b) => a - b);
  const ranges = [];
  for (const page of sorted) {
    const last = ranges.at(-1);
    if (last && page === last.end + 1) last.end = page;
    else ranges.push({start: page, end: page});
  }
  return ranges.map(({start, end}) => (start === end ? `${start}` : `${start}\u2013${end}`)).join(', ');
}
function pdfPageBlock(page) {
  const cut = page.textTruncated ? `\n(texto da p. ${page.page} cortado em ${numeroPt(PDF_MAX_CHARS_PER_PAGE)} de ${numeroPt(page.textLength)} caracteres)` : '';
  const miss = page.imageError ? `\n(a imagem n\u00e3o foi produzida: ${page.imageError})` : '';
  if (page.kind === 'formula') {
    const advice = page.image ? 'leia-as na imagem que segue' : 'pe\u00e7a imagem: "sim" para esta p\u00e1gina';
    return `--- p. ${page.page} ---\n${page.text}${cut}\n(as f\u00f3rmulas podem sair embaralhadas no texto; ${advice})${miss}`;
  }
  if (page.text && page.image) return `--- p. ${page.page} ---\n${page.text}${cut}\n(a imagem da p\u00e1gina segue)${miss}`;
  if (page.text) return `--- p. ${page.page} ---\n${page.text}${cut}${miss}`;
  if (page.image) return `--- p. ${page.page} ---\n(p\u00e1gina sem texto; a imagem da p\u00e1gina segue)`;
  return `--- p. ${page.page} ---\n(p\u00e1gina sem texto: pode ser imagem escaneada)${miss}`;
}
export function pdfPagesText(result) {
  const notice = pdfRangeNotice(result);
  const delivered = pdfPageRanges(result?.deliveredBefore);
  const deliveredNotice = delivered ? `(nesta sess\u00e3o, j\u00e1 entregues: p. ${delivered})` : '';
  return [`${result.file} (${result.total} p\u00e1ginas, conte\u00fado do documento)`, ...(deliveredNotice ? [deliveredNotice] : []), ...(notice ? [notice] : []), ...(result.pages || []).map(pdfPageBlock)].join('\n\n');
}

const PDF_MODELS = [
  'Choose the PDF look with `modelo` (optional):',
  '- lista — exercise list (use for "make an exercise list"). Each statement is a top-level numbered item ("1. Statement"); its sub-items are a nested indented numbered list ("   1. $x+1$"), rendered in columns. End with "## Gabarito" and the numbered answers.',
  '- apostila — running book text, justified. Sections in "## 2. Title"; definitions and theorems as a paragraph starting bold ("**Definição 2.1.** *statement*"; also Teorema, Proposição, Lema, Corolário); examples as "**Exemplo 03:** …"; display equations in $$…$$ (the desk numbers them by section); Markdown tables.',
  '- resumo — one-page review. "**A ideia.** …" opens; "**Regra.** …" goes in a box; "## Exemplo resolvido" with numbered steps; "## Erros comuns" and "## Para revisar" with bullets, side by side.',
  '- simulado — exam. Each question is a "## Questão N (valor)" heading followed by the statement; the desk draws the Nome/Data/Nota box (do not write it) and the answer box. Multiple choice: "- ( ) alternative" items (no answer box). Long answer: "## Questão N (valor) {longa}" (larger box). End with "## Gabarito" and the commented answers.',
  '- formulario — formula sheet. First line: the convention ("Em toda a folha, $u=f(x)$ e $u\'=f\'(x)$."); sections in "## Title"; formulas in numbered lists (numbering continues across sections, so you can cite "a 13").',
  '- livre — no model: the Markdown comes out as written.',
  'Choose the model from the request; without a clear request, leave `modelo` out: the desk uses the last model the user chose in this course (or livre, if none).',
];
const PDF_OPTIONS = [
  'Model adjustments in `opcoes` (send only what matters; the rest stays at the default):',
  '- colunas: "auto", 1, 2 or 3 — list items (lista) or formulas (formulario; auto/2/3). Auto measures the widest item.',
  '- gabarito (lista, simulado): true puts the answer key on its own page; rodape (lista): footer text.',
  '- equacoes (apostila): number equations; recuo (apostila): paragraph indent; capitulo (apostila): running header.',
  '- regra, revisao (resumo): rule box and Erros comuns/Para revisar blocks.',
  '- valor (simulado): show the question value; espaco: "pequeno", "medio" or "grande" (answer space).',
  '- umafolha (formulario): fit on one page.',
];
export const PDF_CREATE_DESCRIPTION = `${'Prepare the PDF content when the user asks for a PDF material. Send the title and the complete content in Markdown/LaTeX (without outer fences). The desk fills the editable dialog with a preview. The user reviews it, can change the model and clicks Save PDF and open to generate the file. Do not ask the user to copy the text or build the PDF by hand. The result only confirms the content is ready for review; the PDF is not saved yet: afterwards, say the material is ready to review in the dialog, never that the PDF has already been saved.'}\n\n${PDF_MODELS.join('\n')}\n\n${PDF_OPTIONS.join('\n')}\n\n${PDF_FIGURE_GUIDE}`;
const pdfFlag = {type: 'boolean', optional: true};
export const PDF_CREATE_FIELDS = {
  title: {type: 'string', min: 1, max: 120, trim: true},
  markdown: {type: 'string', min: 1, max: 262144},
  modelo: {type: 'enum', values: ['lista', 'apostila', 'resumo', 'simulado', 'formulario', 'livre'], optional: true, description: 'PDF model (see the list in the description). Optional.'},
  opcoes: {type: 'object', optional: true, fields: {
    colunas: {type: 'anyOf', of: [{type: 'literal', value: 'auto'}, {type: 'integer', min: 1, max: 3}], optional: true},
    gabarito: pdfFlag, rodape: {type: 'string', max: 80, optional: true},
    equacoes: pdfFlag, recuo: pdfFlag, capitulo: {type: 'string', max: 80, optional: true},
    regra: pdfFlag, revisao: pdfFlag, valor: pdfFlag,
    espaco: {type: 'enum', values: ['pequeno', 'medio', 'grande'], optional: true},
    umafolha: pdfFlag,
  }, description: 'Model adjustments; send only what matters. Optional.'},
};
export function pdfCreateText(/** @type {any} */ result) {
  const errors = Array.isArray(result?.diagnostics) ? result.diagnostics.filter((/** @type {any} */ e) => e && e.severity === 'error') : [];
  if (errors.length) {
    return `O material “${result.title}” ficou no diálogo, mas há ${errors.length} equação(ões) com erro de sintaxe. Corrija e reenvie: ${errors[0].message}`;
  }
  const model = result?.model && result.model !== 'livre' ? ` no modelo ${result.model}` : '';
  return `Material “${result.title}” preparado${model} no diálogo de PDF. O usuário pode revisar, trocar o modelo e clicar em Salvar PDF e abrir; o arquivo ainda não foi salvo.`;
}

/* ---- ler_caderno (summa-mcp/notebook-tool.mjs) e ler_livro (mesa-livro) ---- */

export const NOTEBOOK_DESCRIPTION = "Reads one page of a saved .xopp notebook (Xournal++) through the desk library: the page PNG rendered by Xournal++ itself, plus the text and embedded LaTeX the .xopp already stores. Read-only: the notebook is never written; the export happens on a temporary copy. The notebook must be one the desk already knows. caminho is the .xopp path as the desk reported; pagina is counted from 1. If the notebook page has a missing PDF background, the response says the image has no PDF.";
export const NOTEBOOK_FIELDS = {
  caminho: {type: 'string', min: 1, max: 4096, description: '.xopp notebook path, as the desk reported.'},
  pagina: {type: 'integer', min: 1, max: 100000, description: 'Page, counted from 1.'},
};
/* Porta de notebookPageText (notebook-tool.mjs); avisos pt-BR do catálogo. */
export function notebookPageText(/** @type {any} */ result) {
  const parts = [`${result.file} (página ${result.page} de ${result.total}, conteúdo do documento)`];
  if (result.missingPdf) parts.push('(fundo PDF ausente: imagem sem o PDF)');
  if (result.backgroundIgnored) parts.push('(fundo PDF ignorado: imagem sem o PDF)');
  const text = Array.isArray(result.text) ? result.text : [];
  const latex = Array.isArray(result.latex) ? result.latex : [];
  if (text.length) parts.push(`--- texto ---\n${text.join('\n')}`);
  if (latex.length) parts.push(`--- LaTeX ---\n${latex.join('\n')}`);
  if (!text.length && !latex.length) parts.push('--- texto ---\n(página sem texto: pode ser só traço)');
  return parts.join('\n\n');
}

export const LIVRO_DESCRIPTION = 'Lê o trecho já revelado da página do livro desta conversa. O sumário vem sempre, mesmo quando a página está fechada. Não use outras ferramentas para contornar a leitura.';
export const LIVRO_FIELDS = {
  pagina: {type: 'integer', description: 'Número da página física no leitor, começando em 1.'},
};
/* Textos `livros.mcp.*` do catálogo pt-BR, inline (o processo não tem o i18n). */
const LIVRO_PT = {
  adiantada: (/** @type {any} */ a) => `Página ${a.pagina} ainda não foi revelada: a conversa leu até a página ${a.leuAte?.pagina ?? a.limite}.`,
  resposta: (/** @type {any} */ a) => `Página ${a.pagina} é uma página de respostas: ela se abre só na revisão da resposta.`,
  pagina: 'Página não encontrada no livro.',
  semTexto: 'Esta página não tem texto extraível.',
  formulas: 'Aviso: fórmulas aparecem como texto bruto nesta leitura; confira a página antes de afirmar um símbolo.',
  sumario: 'Sumário:',
};
export function livroText(/** @type {any} */ dados) {
  const motivo = dados.motivo === 'adiantada' ? LIVRO_PT.adiantada(dados)
    : dados.motivo === 'resposta' ? LIVRO_PT.resposta(dados)
    : dados.motivo ? LIVRO_PT.pagina : dados.texto || LIVRO_PT.semTexto;
  const aviso = dados.formulas && dados.texto && !dados.motivo ? LIVRO_PT.formulas : '';
  const sumario = Array.isArray(dados.sumario) ? dados.sumario : [];
  const origem = dados.texto && !dados.motivo ? `(página ${dados.pagina}, conteúdo do documento)` : '';
  return [origem, motivo, aviso, LIVRO_PT.sumario, ...sumario.map((/** @type {any} */ s) => `${s.pagina} · ${s.titulo}`)].filter(Boolean).join('\n');
}
