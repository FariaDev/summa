// @ts-check
/* Limpeza do "Relatar um problema" (#62 da 1.5.3). O relatório vai para um
   repositório público. A 1.5.3 tirava do texto o que sabia ser pessoal; aqui
   vale o contrário: só sai o que está nas listas deste arquivo. A frase do
   `desk.log` nunca é copiada, porque no porte ela traz o erro cru do tutor
   (`registrarFalhaTutor`, `livro-conversa.mjs`): dela saem só sinais que já
   são texto do próprio app. Quem prova é `tests/relato-vazamento.test.mjs`. */

const NIVEIS_RELATO = ['error', 'warn'];
const AREAS_RELATO = [
  'ambitus', 'backup', 'card', 'casca', 'chat-pdf', 'config', 'desk', 'estado', 'estudo', 'free', 'ggb', 'janela',
  'limpeza', 'migracao', 'opencode', 'phone', 'relato', 'renderer', 'rpc', 'sidechat', 'tutor', 'tutor-pdf',
];
/* Começos fixos das linhas que o porte grava, separados por `: `. */
const ORIGENS_RELATO = [
  'construção não salva', 'exercício', 'parar', 'pedido isolado', 'pergunta do livro', 'relatório não montado',
  'simulado (grade)', 'simulado (key)', 'simulado (pdf)', 'simulado (questions)', 'tutor do livro',
];
const TIPOS_DE_ERRO_RELATO = /^(?:Uncaught (?:\(in promise\) )?)?(AbortError|DOMException|EvalError|NetworkError|NotAllowedError|NotFoundError|QuotaExceededError|RangeError|ReferenceError|SecurityError|SyntaxError|TimeoutError|TypeError|URIError)(?![\w-])/;
const CODIGOS_RELATO = [
  'EACCES', 'EADDRINUSE', 'EAI_AGAIN', 'EBUSY', 'ECONNREFUSED', 'ECONNRESET', 'EEXIST', 'EHOSTUNREACH', 'EIO', 'EISDIR',
  'EMFILE', 'ENETUNREACH', 'ENOENT', 'ENOSPC', 'ENOTDIR', 'ENOTEMPTY', 'ENOTFOUND', 'EPERM', 'EPIPE', 'EROFS', 'ETIMEDOUT',
  'FreeTierError', 'FreeUsageLimitError',
];

const PROVEDORES_RELATO = [
  'anthropic', 'azure', 'deepseek', 'github-copilot', 'google', 'groq', 'mistral', 'moonshotai', 'openai', 'opencode',
  'opencode-go', 'openrouter', 'xai', 'zai',
];
/* Os pedaços que nomes públicos de modelo usam. Provedor próprio e modelo com
   qualquer outra palavra (o nome da empresa, da pessoa) não saem. */
const PALAVRAS_DE_MODELO = new Set([
  'air', 'alpha', 'anthropic', 'beam', 'beta', 'big', 'chat', 'claude', 'code', 'codex', 'coder', 'crouton', 'deepseek', 'exp', 'fast',
  'flash', 'flint', 'free', 'gemini', 'gemma', 'glm', 'google', 'gpt', 'grok', 'haiku', 'high', 'kimi', 'large', 'latest', 'lightning',
  'lite', 'llama', 'low', 'max', 'medium', 'meta', 'mimo', 'mini', 'minimax', 'mistral', 'mistralai', 'moonshotai', 'nano', 'nemotron',
  'nvidia', 'o', 'openai', 'opus', 'oss', 'pickle', 'plus', 'preview', 'pro', 'pulse', 'qwen', 'reasoner', 'reasoning', 'small', 'sonnet',
  'super', 'thinking', 'turbo', 'ultra', 'vision', 'vl',
]);
const NUMERO_DE_MODELO = /^(?:[a-z]?\d{1,3}[a-z]?|20\d{6})$/;

/** Só o número, e só quando o texto começa por ele. @param {unknown} valor @returns {string} */
export function versaoDoRelato(valor) {
  return /^(?:opencode )?v?(\d{1,5}(?:\.\d{1,6}){1,4})(?![\w.])/i.exec(String(valor ?? '').trim())?.[1] || '';
}

/** @param {unknown} valor @param {readonly string[]} lista @param {string} reserva @returns {string} */
export function daListaDoRelato(valor, lista, reserva) {
  return typeof valor === 'string' && lista.includes(valor) ? valor : reserva;
}

/**
 * O modelo em uso, se o nome é público.
 * @param {unknown} valor `provedor/modelo`
 * @returns {string}
 * @example modeloDoRelato('opencode/big-pickle') // 'opencode/big-pickle'
 */
export function modeloDoRelato(valor) {
  const texto = typeof valor === 'string' ? valor.trim() : '';
  if (!texto) return '(sem modelo escolhido)';
  const corte = texto.indexOf('/');
  const provedor = texto.slice(0, corte);
  if (corte < 1 || !PROVEDORES_RELATO.includes(provedor)) return '(modelo de provedor próprio)';
  const id = texto.slice(corte + 1);
  const partes = id.split(/[._:/-]/);
  const conhecida = (/** @type {string} */ parte) => PALAVRAS_DE_MODELO.has(parte.replace(/\d{1,2}$/, ''));
  const publico = id.length <= 80 && partes.some(conhecida)
    && partes.every((parte) => conhecida(parte) || NUMERO_DE_MODELO.test(parte));
  return publico ? texto : `${provedor}/(modelo fora da lista pública)`;
}

/** @typedef {{chave: string, pedacos: string[], texto: string, peso: number}} FraseDoRelato */

/**
 * As frases do catálogo que servem para reconhecer uma linha do log. O que
 * entra no relatório é a frase do app, com `…` no lugar de cada valor.
 * @param {Record<string, string>} catalogo
 * @returns {FraseDoRelato[]} da mais específica para a menos
 */
export function frasesDoRelato(catalogo) {
  const frases = [];
  for (const [chave, bruto] of Object.entries(catalogo)) {
    const pedacos = String(bruto).split(/\{\w+(?::\w+)?\}/);
    if (pedacos[0].trim().length < 12 || !pedacos[0].trim().includes(' ') || /[`\n\r]/.test(bruto) || bruto.length > 240) continue;
    frases.push({chave, pedacos, texto: pedacos.join('…'), peso: pedacos.join('').length});
  }
  return frases.sort((a, b) => b.peso - a.peso);
}

/** @param {string} texto @param {string[]} pedacos */
function comecaComPedacos(texto, pedacos) {
  if (!texto.startsWith(pedacos[0])) return false;
  let em = pedacos[0].length;
  for (const pedaco of pedacos.slice(1)) {
    const achado = texto.indexOf(pedaco, em);
    if (achado < 0) return false;
    em = achado + pedaco.length;
  }
  return true;
}

/**
 * Os sinais públicos de uma mensagem do log.
 * @param {string} mensagem @param {{frases: FraseDoRelato[], comandos: readonly string[]}} listas
 * @returns {string[]}
 */
function sinaisDaMensagem(mensagem, {frases, comandos}) {
  const sinais = [];
  let resto = mensagem.trim().replace(/^Error: /, '');
  for (let i = 0; i < 4; i += 1) {
    const corte = resto.indexOf(': ');
    const parte = corte < 0 ? resto : resto.slice(0, corte);
    if (!ORIGENS_RELATO.includes(parte) && !comandos.includes(parte)) break;
    sinais.push(parte);
    resto = corte < 0 ? '' : resto.slice(corte + 2);
  }
  const marcada = resto.startsWith('\uE000') ? resto.slice(1).split('\uE001', 1)[0] : '';
  const frase = marcada
    ? frases.find((item) => item.chave === marcada)
    : frases.find((item) => comecaComPedacos(resto, item.pedacos));
  if (frase) sinais.push(frase.texto);
  const tipo = TIPOS_DE_ERRO_RELATO.exec(resto)?.[1];
  if (tipo) sinais.push(tipo);
  const http = /\b(?:HTTP|status)(?: code)?[ :=]{1,3}([1-5]\d\d)\b/i.exec(resto)?.[1];
  if (http) sinais.push(`HTTP ${http}`);
  const sistema = /\bos error (\d{1,5})\b/.exec(resto)?.[1];
  if (sistema) sinais.push(`os error ${sistema}`);
  const palavras = new Set(resto.match(/[A-Za-z_]+/g) || []);
  sinais.push(...CODIGOS_RELATO.filter((codigo) => palavras.has(codigo)).slice(0, 3));
  return sinais;
}

/** @param {string} bruto @returns {{ts: string, nivel: string, area: string, mensagem: string} | null} */
function entradaDoLog(bruto) {
  let lida = null;
  try { lida = JSON.parse(bruto); } catch { /* linha antiga, em texto: vale como erro */ }
  if (!lida || typeof lida !== 'object') return {ts: '', nivel: 'error', area: '-', mensagem: bruto};
  const nivel = daListaDoRelato(lida.level, NIVEIS_RELATO, '');
  if (!nivel) return null;
  const ts = typeof lida.ts === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(lida.ts) ? lida.ts : '';
  return {ts, nivel, area: daListaDoRelato(lida.area, AREAS_RELATO, 'outra'), mensagem: typeof lida.msg === 'string' ? lida.msg : ''};
}

/**
 * Os últimos avisos e erros do `desk.log`, sem o texto deles.
 * @param {unknown} log conteúdo de `desk.log.1` + `desk.log`
 * @param {{catalogo: Record<string, string>, comandos?: unknown, limite?: number}} opcoes
 * @returns {string[]}
 */
export function linhasDoLog(log, {catalogo, comandos = [], limite = 20}) {
  const entradas = String(log ?? '').split('\n').map((linha) => linha.trim()).filter(Boolean)
    .map(entradaDoLog).filter((entrada) => entrada !== null).slice(-limite);
  if (!entradas.length) return [];
  const listas = {
    frases: frasesDoRelato(catalogo),
    comandos: (Array.isArray(comandos) ? comandos : []).filter((nome) => typeof nome === 'string' && /^[a-z][a-z0-9_]+$/.test(nome)),
  };
  return entradas.map(({ts, nivel, area, mensagem}) => {
    const sinais = sinaisDaMensagem(mensagem.slice(0, 4000), listas);
    return [ts, nivel, `[${area}]`, sinais.join(' · ') || '(texto omitido)'].filter(Boolean).join(' ');
  });
}
