// @ts-check
/* Tradução da interface (#41). Um catálogo por idioma (`desk/src/locales/*.json`),
   uma função `t(chave, args)` e um `text(s)` que traduz as mensagens que os
   núcleos Bend devolvem (`core/msg.bend`: MARK chave SEP nome SEP valor …;
   U+E002 escapa as marcas dentro de um argumento, #563). Sem DOM e sem
   Electron: o renderer e o main injetam os catálogos, e o teste usa o mesmo
   código. */

export const MESSAGE_MARK = '';
export const MESSAGE_SEP = '';
export const MESSAGE_ESC = '';
export const FALLBACK_LANGUAGE = 'pt-BR';
export const LANGUAGES = /** @type {const} */ (['pt-BR', 'en']);

/** @typedef {'pt-BR' | 'en'} Language */
/** @typedef {Record<string, string>} Catalog */
/** @typedef {Record<string, string | number>} MessageArgs */

/** @param {unknown} value */
export function isLanguage(value) {
  return value === 'pt-BR' || value === 'en';
}

/**
 * Põe o separador decimal do idioma num número escrito com ponto (a saída do avaliador da
 * calculadora); texto que não é número fica como veio.
 * `localizeDecimal('0.5', 'pt-BR')` → `'0,5'`; `localizeDecimal('1e-7', 'pt-BR')` → `'1e-7'`
 * @param {string} raw @param {Language} language
 */
export function localizeDecimal(raw, language) {
  if (!/^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(raw)) return raw;
  const parts = new Intl.NumberFormat(language).formatToParts(1.1);
  return raw.replace('.', parts.find((part) => part.type === 'decimal')?.value ?? '.');
}

/**
 * Divide o corpo de uma mensagem desfazendo o escape do `core/msg.bend` (#563):
 * U+E002 antes de U+E000, U+E001 ou U+E002 devolve o caractere literal; U+E001
 * sozinho separa as partes. Escape solto fica literal para não perder mensagem
 * antiga.
 * @param {string} body
 * @returns {string[]} partes na ordem do fio (chave, nome, valor, …).
 */
function splitEscaped(body) {
  /** @type {string[]} */
  const parts = [];
  let part = '';
  for (let i = 0; i < body.length; i++) {
    const char = body[i];
    if (char === MESSAGE_ESC) {
      const next = body[i + 1];
      if (next === MESSAGE_MARK || next === MESSAGE_SEP || next === MESSAGE_ESC) {
        part += next;
        i++;
      } else part += char;
      continue;
    }
    if (char === MESSAGE_SEP) {
      parts.push(part);
      part = '';
      continue;
    }
    part += char;
  }
  parts.push(part);
  return parts;
}

/**
 * Divide uma mensagem dos núcleos em chave e argumentos.
 * `parseMessage('a.bn3')` → `{key: 'a.b', args: {n: '3'}}`
 * Limite (#563): mensagem antiga com `U+E002 U+E002` ou `U+E002 U+E000` num
 * argumento é lida com o escape aplicado (vira U+E002 ou U+E000); não há
 * produtor real dessas sequências antes do escape.
 * @param {string} encoded
 * @returns {{key: string, args: Record<string, string>} | null} `null` se não for mensagem.
 */
export function parseMessage(encoded) {
  if (typeof encoded !== 'string' || !encoded.startsWith(MESSAGE_MARK)) return null;
  const [key, ...pairs] = splitEscaped(encoded.slice(MESSAGE_MARK.length));
  /** @type {Record<string, string>} */
  const args = {};
  for (let i = 0; i + 1 < pairs.length; i += 2) args[pairs[i]] = pairs[i + 1];
  return {key, args};
}

/** Põe U+E002 antes de U+E000, U+E001 e U+E002 para a parte não virar estrutura.
 * @param {string} text @returns {string} */
function escapePart(text) {
  return text
    .replaceAll(MESSAGE_ESC, MESSAGE_ESC + MESSAGE_ESC)
    .replaceAll(MESSAGE_MARK, MESSAGE_ESC + MESSAGE_MARK)
    .replaceAll(MESSAGE_SEP, MESSAGE_ESC + MESSAGE_SEP);
}

/**
 * Monta uma mensagem que atravessa IPC ou estado como texto e só vira frase em `text()`,
 * no idioma que a interface tiver na hora de pintar (mesmo formato do `core/msg.bend`).
 * Um argumento que é outra mensagem entra escapado: `text()` a traduz depois (#563).
 * `message('tutor.error.stopped', {code: 1})` → `'tutor.error.stoppedcode1'`
 * @param {string} key @param {MessageArgs} [args]
 */
export function message(key, args = {}) {
  if (typeof key !== 'string' || key === '' || [MESSAGE_MARK, MESSAGE_SEP, MESSAGE_ESC].some((mark) => key.includes(mark))) {
    throw new Error(`i18n: chave de mensagem deveria ser texto não vazio sem marcas, veio ${JSON.stringify(key)}`);
  }
  const pairs = Object.entries(args).flatMap(([name, value]) => {
    if ([MESSAGE_MARK, MESSAGE_SEP, MESSAGE_ESC].some((mark) => name.includes(mark))) {
      throw new Error(`i18n: nome de argumento de "${key}" deveria ser texto sem marcas, veio ${JSON.stringify(name)}`);
    }
    const text = String(value);
    if (text.includes(MESSAGE_SEP) && parseMessage(text) === null) {
      throw new Error(`i18n: argumento de "${key}" é texto comum e não pode conter o separador U+E001, veio ${JSON.stringify(args)}`);
    }
    /* Mensagem aninhada malformada (chave vazia, nome vazio ou par ímpar) não
       pode entrar como argumento: o escape a desfaria e o texto literal se
       perderia em silêncio (#650). A leitura continua tolerante em text(). */
    const nested = parseMessage(text);
    if (nested && (!nested.key || [MESSAGE_MARK, MESSAGE_SEP, MESSAGE_ESC].some((mark) => nested.key.includes(mark))
      || splitEscaped(text.slice(MESSAGE_MARK.length)).length % 2 === 0
      || Object.keys(nested.args).some((argName) => argName === ''))) {
      throw new Error(`i18n: argumento de "${key}" parece mensagem aninhada malformada (chave/nomes não vazios e pares nome+valor), veio ${JSON.stringify(text)}`);
    }
    return [name, escapePart(text)];
  });
  const encoded = [MESSAGE_MARK + key, ...pairs].join(MESSAGE_SEP);
  /* Teto de construção (#650): cada nível de aninhamento dobra os escapes, então
     sem teto aqui montar um fio profundo explode em memória antes de o teto de
     renderização (8 níveis) poder proteger. Os produtores aninham no máximo 2. */
  if (encoded.length > 8192) {
    throw new Error(`i18n: mensagem para "${key}" excedeu 8192 caracteres ao montar, veio ${encoded.length}; esperado aninhamento raso de mensagens curtas`);
  }
  return encoded;
}

/**
 * Fio de mensagem → texto comum: fora as marcas privadas, separador vira
 * espaço. Fonte única do achatamento para log e prompt (#650): os pontos que
 * achatavam à mão com regex própria (causeArg, failureDetail, oneLine)
 * chamam esta função, para um ponto novo não esquecer um caractere.
 * `flattenMessageText('ab')` → `'a b'`
 * @param {string} value
 * @returns {string}
 */
export function flattenMessageText(value) {
  return String(value).replaceAll(MESSAGE_MARK, '').replaceAll(MESSAGE_ESC, '').replaceAll(MESSAGE_SEP, ' ');
}

/** Os nomes `{nome}`, `{nome:number}` e `{nome:key}` de uma frase do catálogo, na ordem em que aparecem.
 * @param {string} phrase */
export function placeholderNames(phrase) {
  return [...phrase.matchAll(/\{(\w+)(?::(?:number|key))?\}/g)].map((m) => m[1]);
}

/**
 * @param {{catalogs: Partial<Record<Language, Catalog>>, language?: string, onMissing?: (key: string, language: Language) => void}} options
 *   `onMissing` avisa chave ausente nos dois idiomas (o teste de paridade a torna erro).
 *   Idioma desconhecido em `language` cai no padrão (o preload pode não ter mandado um).
 *   O catálogo do idioma atual pode vir de um carregador sob demanda; o do
 *   fallback só falta antes da primeira troca de idioma (#desempenho).
 */
export function createI18n({catalogs, language = FALLBACK_LANGUAGE, onMissing = () => {}}) {
  let current = /** @type {Language} */ (isLanguage(language) ? language : FALLBACK_LANGUAGE);

  /** @param {string} key */
  function phraseFor(key) {
    return catalogs[current]?.[key] ?? catalogs[FALLBACK_LANGUAGE]?.[key];
  }

  /** Plural: `chave.one` quando `count` é 1, `chave.other` nos demais; sem `count`, a chave pura.
   * @param {string} key @param {MessageArgs} args */
  function pluralKey(key, args) {
    if (args.count === undefined) return key;
    const count = Number(args.count);
    /* O CLDR põe o zero de pt-BR em "one" ("0 item"); a Mesa diz "0 itens" (#41 fase 3). */
    const category = count === 0 ? 'other' : new Intl.PluralRules(current).select(count);
    /* Uma frase sem formas (`count` só entra no texto, como em "Guardadas · {count}") fica na chave pura. */
    for (const candidate of [`${key}.${category}`, `${key}.other`]) if (phraseFor(candidate) !== undefined) return candidate;
    return key;
  }

  /* Teto de aninhamento (#649): mensagem dentro de mensagem traduz até este
     nível; acima disso a aninhada vira texto comum achatado (sem marcas).
     Os produtores aninham no máximo 2 níveis; o teto é garantia do host,
     não consequência do tamanho que o escape gera no fio. */
  const MAX_MESSAGE_DEPTH = 8;

  /** Mensagem codificada → frase no idioma atual; `null` quando não é mensagem.
   * @param {string} value @param {number} depth nível de aninhamento (topo = 1) */
  function translatedMessage(value, depth) {
    const parsed = parseMessage(value);
    if (!parsed) return null;
    if (depth > MAX_MESSAGE_DEPTH) return flattenMessage(value);
    return render(parsed.key, parsed.args, depth, false);
  }

  /** Fio → texto comum legível: fora as marcas privadas, separador vira espaço.
   * @param {string} value */
  function flattenMessage(value) {
    return flattenMessageText(value);
  }

  /** `{nome:key}` traduz o valor do argumento como outra chave do catálogo (nível de esforço,
   * tipo de aviso…); um valor que não é chave segue como veio.
   * `{nome}` sem tipo também traduz o valor quando ele é uma mensagem codificada (#558):
   * o erro do tutor entra em "Não foi possível preparar a sugestão: {reason}" e não pode
   * chegar à tela com a marca U+E000 e a chave crua.
   * @param {string} name @param {string | number} value @param {string} kind "", "number" ou "key"
   * @param {number} depth @param {boolean} strict número inválido lança só no modo estrito */
  function formatValue(name, value, kind, depth, strict) {
    const raw = String(value);
    /* Valor marcado vence o tipo (#650): um `{nome:key}` ou `{n:number}` que
       recebe outra mensagem a traduz em vez de vazar o fio cru para a tela.
       Número inválido de verdade segue o contrato: estrito lança, aninhado
       degrada achatado, nunca com marcas. */
    const nested = translatedMessage(raw, depth + 1);
    if (kind === 'key') return nested ?? phraseFor(raw) ?? raw;
    if (kind === 'number') {
      const n = Number(value);
      if (!Number.isFinite(n)) {
        if (strict) throw new Error(`i18n: argumento "${name}" deveria ser número, veio ${JSON.stringify(value)}`);
        return nested ?? flattenMessage(raw);
      }
      return new Intl.NumberFormat(current).format(n);
    }
    return nested ?? raw;
  }

  /** Traduz uma chave preenchendo os placeholders. `strict` (o t() público)
   * lança em argumento faltando ou número inválido; fora do modo estrito a
   * aninhada malformada degrada para a frase com o buraco visível (#649).
   * @param {string} key @param {MessageArgs} args @param {number} depth @param {boolean} strict */
  function render(key, args, depth, strict) {
    const resolved = pluralKey(key, args);
    const phrase = phraseFor(resolved);
    if (phrase === undefined) {
      onMissing(resolved, current);
      return resolved;
    }
    return phrase.replace(/\{(\w+)(?::(number|key))?\}/g, (whole, name, kind = '') => {
      if (!(name in args)) {
        if (strict) throw new Error(`i18n: chave "${resolved}" pede o argumento "${name}", recebeu ${JSON.stringify(Object.keys(args))}`);
        return `{${name}}`;
      }
      return formatValue(name, args[name], kind, depth, strict);
    });
  }

  /**
   * Traduz uma chave do catálogo.
   * `t('settings.title')` → `'Configurações'`; `t('items', {count: 2})` usa `items.other`.
   * @param {string} key @param {MessageArgs} [args]
   */
  function t(key, args = {}) {
    return render(key, args, 1, true);
  }

  /** Mensagem dos núcleos → texto no idioma atual; texto comum passa como veio.
   * @param {string} value */
  function text(value) {
    return translatedMessage(value, 1) ?? value;
  }

  return {
    t,
    text,
    getLanguage: () => current,
    /** @param {Language} language */
    setLanguage(language) {
      if (!isLanguage(language)) throw new Error(`i18n: idioma ${JSON.stringify(language)} desconhecido; esperado "pt-BR" ou "en"`);
      current = language;
    },
  };
}
