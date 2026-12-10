/* Os catálogos de idioma da interface (#41): `desk/src/locales/pt-BR.json` e `en.json`
   têm as mesmas chaves e os mesmos argumentos, e toda chave que o código usa
   existe neles. O catálogo é a única fonte das frases, então uma chave que falta
   num idioma só aparece em campo, na troca de idioma. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {placeholderNames} from '../src/i18n.mjs';
import ptBR from '../src/locales/pt-BR.json' with {type: 'json'};
import en from '../src/locales/en.json' with {type: 'json'};

const deskDir = path.resolve(import.meta.dirname, '..');
const coreDir = path.resolve(deskDir, '..', 'core');
const read = (file) => fs.readFileSync(file, 'utf8');
const filesIn = (dir, extension) => fs.readdirSync(dir).filter((name) => name.endsWith(extension)).map((name) => path.join(dir, name));
/** Os scripts de `src/` e das pastas dentro dela (`src/agents`, `src/study-data`…), `.mjs` e `.cjs`. */
const sourceScripts = (dir) => fs.readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return entry.name === 'generated' ? [] : sourceScripts(full);
  return /\.(mjs|cjs|mts)$/.test(entry.name) ? [full] : [];
});

/** `a.b.one` e `a.b.other` são as formas de plural de `a.b`. */
const baseKey = (key) => key.replace(/\.(one|other)$/, '');
const uniqueNames = (phrase) => [...new Set(placeholderNames(phrase))].sort();

test('os dois catálogos têm as mesmas chaves, sem frase vazia', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(ptBR).sort(), 'chaves de en.json e pt-BR.json devem ser as mesmas');
  for (const [language, catalog] of [['pt-BR', ptBR], ['en', en]]) {
    for (const [key, phrase] of Object.entries(catalog)) {
      assert.equal(typeof phrase, 'string', `${language}: "${key}" deveria ser texto, veio ${JSON.stringify(phrase)}`);
      assert.ok(phrase.trim().length > 0, `${language}: "${key}" está vazia`);
    }
  }
});

test('cada chave leva os mesmos argumentos nos dois idiomas', () => {
  for (const key of Object.keys(ptBR)) {
    assert.deepEqual(uniqueNames(en[key] ?? ''), uniqueNames(ptBR[key]), `"${key}": argumentos de en.json e pt-BR.json devem ser os mesmos`);
  }
});

test('o plural tem as duas formas em cada idioma', () => {
  for (const catalog of [ptBR, en]) {
    for (const key of Object.keys(catalog)) {
      const base = baseKey(key);
      if (base === key) continue;
      assert.ok(`${base}.one` in catalog && `${base}.other` in catalog, `"${base}" precisa de .one e .other`);
    }
  }
});

test('o catálogo não mistura os idiomas no mesmo texto de produto', () => {
  const portugueseWordInEnglish = /\b(Configurações|Matérias|Salvar|Cancelar|Escolher|Aparência|Pasta)\b/;
  for (const [key, phrase] of Object.entries(en)) {
    assert.ok(!portugueseWordInEnglish.test(phrase), `en: "${key}" tem palavra em português: ${JSON.stringify(phrase)}`);
  }
});

/* ---- toda chave usada no código existe ---- */

/** Chaves e nomes de argumento dos `M.msg*("chave", "nome", valor, …)` dos núcleos. */
function bendMessages() {
  const found = [];
  for (const file of filesIn(coreDir, '.bend')) {
    const source = read(file);
    for (const match of source.matchAll(/\bM\.msg([1234]?)\("([^"]+)"((?:,\s*"[^"]+",\s*[^,()]+(?:\((?:[^()]|\([^()]*\))*\))?)*)/g)) {
      const names = [...match[3].matchAll(/,\s*"([^"]+)"\s*,/g)].map((m) => m[1]);
      found.push({file: path.basename(file), key: match[2], names, arity: Number(match[1] || 0)});
    }
  }
  return found;
}

/* O HTML estático: o index.html e a marcação que saiu dele para caber no teto (#64). */
const staticMarkup = () => [path.join(deskDir, 'index.html'), path.join(deskDir, 'src', 'setup', 'setup-markup.mjs')].map(read).join('\n');

function htmlKeys() {
  const html = staticMarkup();
  const keys = [...html.matchAll(/data-i18n(?:-html)?="([^"]+)"/g)].map((m) => m[1]);
  for (const attr of html.matchAll(/data-i18n-attr="([^"]+)"/g)) {
    for (const pair of attr[1].split(';')) keys.push(pair.split('=')[1].trim());
  }
  return keys;
}

const scriptFiles = () => [...sourceScripts(path.join(deskDir, 'src')).filter((f) => !f.endsWith('i18n.mjs')), ...filesIn(deskDir, '.cjs'), ...filesIn(deskDir, '.mjs')];

function scriptKeys() {
  const keys = [];
  const files = scriptFiles();
  /* t('chave'), message('chave') e os apelidos que os módulos usam para fugir de variável local. */
  const call = /(?:\bt|\bmessage|languageHost\.t|\buiT|\buiMessage|\btranslate)\((?:'([a-zA-Z0-9_]+\.[a-zA-Z0-9_.]+)'|`([a-zA-Z0-9_]+\.[a-zA-Z0-9_.]+)`)/g;
  for (const file of files) {
    for (const match of read(file).matchAll(call)) keys.push(match[1] ?? match[2]);
  }
  return keys;
}

const exists = (key) => key in ptBR || `${key}.other` in ptBR;

test('toda chave dos núcleos Bend existe no catálogo, com os argumentos certos', () => {
  const messages = bendMessages();
  assert.ok(messages.length > 40, `esperava dezenas de mensagens nos núcleos, achei ${messages.length}`);
  for (const {file, key, names} of messages) {
    assert.ok(exists(key), `${file}: chave "${key}" não está em pt-BR.json`);
    const phrase = ptBR[key] ?? ptBR[`${key}.other`];
    assert.deepEqual([...new Set(names)].sort(), uniqueNames(phrase), `${file}: "${key}" passa os argumentos [${names}] e a frase pede [${uniqueNames(phrase)}]`);
  }
});

test('toda chave do index.html e dos scripts existe no catálogo', () => {
  for (const key of htmlKeys()) assert.ok(exists(key), `index.html: chave "${key}" não está em pt-BR.json`);
  const keys = scriptKeys();
  assert.ok(keys.length > 20, `esperava dezenas de chaves nos scripts, achei ${keys.length}`);
  for (const key of keys) assert.ok(exists(key), `scripts: chave "${key}" não está em pt-BR.json`);
});

/* Nomes dos argumentos de um objeto literal a partir de `from`: `[]` sem
   segundo argumento, `null` quando o segundo argumento não é objeto literal
   conferível (variável, spread, chave computada). Valor aninhado (outro
   `message()`) é saltado pelo balanceamento de chaves. */
function literalArgNames(text, from) {
  let i = from;
  const skipWs = () => { while (i < text.length && /\s/.test(text[i])) i++; };
  skipWs();
  if (text[i] !== ',') return [];
  i++; skipWs();
  if (text[i] !== '{') return null;
  i++; skipWs();
  if (text[i] === '.' || text[i] === '[') return null;
  const names = [];
  let depth = 1;
  let expectName = true;
  while (i < text.length && depth > 0) {
    const char = text[i];
    if (depth === 1 && expectName && (char === "'" || char === '"')) {
      /* Nome citado ({'pagina': x}) conta como nome (#650): sem isto o
         argumento some da conferência (falso negativo) — e um valor citado
         logo depois da vírgula não vira nome falso. */
      let name = '';
      i++;
      while (i < text.length && text[i] !== char) { if (text[i] === '\\') i++; if (i < text.length) name += text[i++]; }
      i++;
      let end = i;
      while (end < text.length && /\s/.test(text[end])) end++;
      if (text[end] === ':') { names.push(name); i = end + 1; expectName = false; }
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      i++;
      while (i < text.length && text[i] !== char) { if (text[i] === '\\') i++; i++; }
      i++;
      continue;
    }
    if (char === '{') { depth++; i++; continue; }
    if (char === '}') { depth--; i++; continue; }
    if (depth === 1 && expectName) {
      const name = /^[A-Za-z_$][\w$]*/.exec(text.slice(i));
      if (name) {
        let end = i + name[0].length;
        while (end < text.length && /\s/.test(text[end])) end++;
        if (text[end] === ':' || text[end] === ',' || text[end] === '}') names.push(name[0]);
        i = end;
        expectName = false;
        continue;
      }
      if (char === ',') expectName = true;
      i++;
      continue;
    }
    if (depth === 1 && char === ',') expectName = true;
    i++;
  }
  return names;
}

/** Chamadas literais `message('chave', {...})`/`t('chave', {...})` dos scripts. */
function scriptMessageCalls() {
  const calls = [];
  const nonLiteral = [];
  const call = /(?:\bt|\bmessage|languageHost\.t|\buiT|\buiMessage|\btranslate)\(\s*(?:'([a-zA-Z0-9_]+\.[a-zA-Z0-9_.]+)'|`([a-zA-Z0-9_]+\.[a-zA-Z0-9_.]+)`)/g;
  for (const file of scriptFiles()) {
    const text = read(file);
    for (const match of text.matchAll(call)) {
      const label = `${path.relative(deskDir, file)}: "${match[1] ?? match[2]}"`;
      const names = literalArgNames(text, match.index + match[0].length);
      if (names === null) nonLiteral.push(label);
      else calls.push({label, key: match[1] ?? match[2], names});
    }
  }
  return {calls, nonLiteral};
}

/* Argumentos que as frases da chave pedem, somando as formas de plural. */
const catalogueNames = (key) => [...new Set([key, `${key}.one`, `${key}.other`].flatMap((candidate) => uniqueNames(ptBR[candidate] ?? '')))].sort();

/* #649: os `message()`/`t()` em JS passam os mesmos argumentos que a frase pede
   nos dois idiomas (a paridade acima já iguala en e pt-BR chave a chave, então
   conferir pt-BR cobre os dois). `count` a mais só vale com formas .one/.other:
   ele escolhe a forma no plural mesmo quando a frase não interpola {count}. */
test('message()/t() em JS passam os argumentos que o catálogo pede', () => {
  const {calls, nonLiteral} = scriptMessageCalls();
  assert.ok(calls.length > 20, `esperava dezenas de chamadas literais, achei ${calls.length}`);
  assert.deepEqual(nonLiteral, [], 'message()/t() com chave literal e argumentos não literais não são conferíveis: passe um objeto literal');
  for (const {label, key, names} of calls) {
    const expected = catalogueNames(key);
    const passed = [...new Set(names)].sort();
    const missing = expected.filter((name) => !passed.includes(name));
    assert.deepEqual(missing, [], `${label} não passa [${missing}] que a frase pede [${expected}]`);
    const allowed = new Set(expected);
    if (`${key}.one` in ptBR || `${key}.other` in ptBR) allowed.add('count');
    const extra = passed.filter((name) => !allowed.has(name));
    assert.deepEqual(extra, [], `${label} passa argumento(s) sem placeholder: [${extra}]`);
  }
});

function localeUses(sources) {
  const literals = new Set();
  const families = new Set();
  for (const [, quote, quoted, attr] of sources.matchAll(/(["'])([\w.-]+)\1|=([\w.-]+)(?=[";])/g)) literals.add(quote ? quoted : attr);
  for (const [, prefix] of sources.matchAll(/["'`]([\w.-]+\.)(?=\$\{|["'`]\s*[+,)])/g)) families.add(prefix);
  return (key) => {
    if (literals.has(key)) return true;
    for (let end = key.lastIndexOf('.'); end > 0; end = key.lastIndexOf('.', end - 1)) {
      if (families.has(key.slice(0, end + 1))) return true;
    }
    return false;
  };
}

test('a busca de usos aceita template, prefixo concatenado e chave de atributo', () => {
  const used = localeUses([
    't(`review.explain.${score}`)',
    "uiT('stats.weekday.' + day)",
    "t('stats.month.', month)",
    'data-i18n-attr="title=setup.aria;aria-label=setup.short"',
    "t('keys.action.new-course')",
  ].join('\n'));
  for (const key of ['review.explain.growth', 'stats.weekday.short.sun', 'stats.month.jan', 'setup.aria', 'setup.short', 'keys.action.new-course']) {
    assert.ok(used(key), key);
  }
  for (const key of ['review.explanations.growth', 'stats.weekday', 'stats.year.old', 'setup.missing']) {
    assert.ok(!used(key), key);
  }
});

test('toda chave do catálogo é usada em algum lugar', () => {
  const sources = [
    ...filesIn(coreDir, '.bend'),
    ...sourceScripts(path.join(deskDir, 'src')),
    path.join(deskDir, 'index.html'),
    ...filesIn(deskDir, '.cjs'),
    ...filesIn(deskDir, '.mjs'),
  ].map(read).join('\n');
  const used = localeUses(sources);
  const unused = Object.keys(ptBR).filter((key) => !used(key) && !used(baseKey(key)));
  assert.deepEqual(unused, [], 'chaves do catálogo sem uso: apague-as ou ligue-as a uma tela');
});

test('data-i18n-html só leva marcação inline conhecida, igual nos dois idiomas', () => {
  const html = staticMarkup();
  const keys = [...html.matchAll(/data-i18n-html="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(keys.length > 20, `esperava dezenas de chaves com marcação, achei ${keys.length}`);
  const tags = (phrase) => [...phrase.matchAll(/<\/?([a-z0-9]+)[^>]*>/gi)].map((m) => m[0]);
  for (const key of keys) {
    for (const catalog of [ptBR, en]) {
      const unknown = tags(catalog[key]).filter((tag) => !/^<\/?(strong|kbd|code|em)>$/.test(tag));
      assert.deepEqual(unknown, [], `"${key}" usa marcação fora de strong/kbd/code/em`);
    }
    assert.deepEqual(tags(en[key]).sort(), tags(ptBR[key]).sort(), `"${key}" tem marcação diferente em inglês e português`);
  }
});

/* #577 (revisão): a marca de modelo trocado manda enviar de novo, e a falha
   genérica do provedor não interpola o texto cru do provedor na frase. */
test('modelo trocado manda enviar de novo e a falha genérica não leva texto cru (#577)', () => {
  assert.match(ptBR['opencode.controls.savedUnavailableRetry'], /Envie de novo/, 'pt-BR manda enviar de novo');
  assert.match(en['opencode.controls.savedUnavailableRetry'], /Send again/, 'en manda enviar de novo');
  assert.equal(ptBR['opencode.event.providerFailed'].includes('{reason}'), false, 'pt-BR: providerFailed sem interpolação de texto cru');
  assert.equal(en['opencode.event.providerFailed'].includes('{reason}'), false, 'en: providerFailed sem interpolação de texto cru');
  assert.match(ptBR['opencode.event.providerFailed'], /Envie de novo/, 'pt-BR: o fallback diz o que fazer');
  assert.match(en['opencode.event.providerFailed'], /Send again/, 'en: o fallback diz o que fazer');
});

/* #650: o arnês confere também chamada em crase literal e nome de argumento
   citado ({'pagina': x}); valor citado não vira nome falso. */
test('literalArgNames lê nome citado e não confunde valor citado (#650)', () => {
  assert.deepEqual(literalArgNames(", {'pagina': x, total: 1}", 0), ['pagina', 'total']);
  assert.deepEqual(literalArgNames(', {a: "pagina", b: 2}', 0), ['a', 'b']);
  assert.deepEqual(literalArgNames(', {"pagina": x}', 0), ['pagina']);
});

/* #650: chave dinâmica de template não entra na conferência de placeholders;
   o inventário fica fechado (arquivo novo com chamada dinâmica força revisão
   aqui) e as famílias citadas na issue têm as chaves montáveis nos dois
   catálogos. t(variável) genérico segue fora — quem repassa a chave é
   conferido na chamada literal do chamador quando há uma. */
test('chamadas dinâmicas de template: inventário fechado e famílias citadas (#650)', () => {
  const dynamic = /(?:\bt|\bmessage|\buiT|\buiMessage)\(`[^`]*\$\{/;
  const found = scriptFiles().filter((file) => dynamic.test(read(file))).map((file) => path.relative(deskDir, file).split(path.sep).join('/')).sort();
  assert.deepEqual(found, [
    'desk-menu.cjs', 'no-hints-host.cjs', 'phone-page.cjs',
    'src/command-palette.mjs', 'src/composer/mentions.mjs', 'src/context-dock.mjs',
    'src/effort-strip.mjs', 'src/installer-switch.mjs', 'src/main.mjs',
    'src/setup/setup-options.mjs', 'src/setup/setup-view.mjs', 'src/study/exam-prompts.mjs',
    'src/study/no-hints-round.mjs', 'src/study/study-search.mjs', 'src/study/study-stats-text.mjs',
    'src/study/study-stats.mjs',
  ], 'arquivos com t()/message() de template dinâmico mudaram: revise as famílias abaixo');
  const fromDesk = (rel) => read(path.join(deskDir, rel));
  const suffixes = (rel, fn) => [...fromDesk(rel).matchAll(new RegExp(`\\b${fn}\\('([A-Za-z]+)'`, 'g'))].map((m) => m[1]);
  const readyBase = /const READY_KEY = '([^']+)'/.exec(fromDesk('phone-page.cjs'))?.[1];
  assert.ok(readyBase, 'READY_KEY de phone-page.cjs deveria ser literal colhível');
  const families = [
    ...[...new Set([...suffixes('no-hints-host.cjs', 'error'), ...suffixes('src/study/no-hints-round.mjs', 'msg')])].map((s) => `exam.round.${s}`),
    `${readyBase}.one`, `${readyBase}.other`,
    ...['quit', 'undo', 'redo', 'cut', 'copy', 'paste', 'selectAll', 'reload', 'togglefullscreen'].map((role) => `menu.role.${role}`),
  ];
  for (const catalog of [ptBR, en]) {
    for (const key of families) assert.ok(key in catalog, `família dinâmica: "${key}" deveria existir no catálogo`);
  }
});

/* A recusa do canal lateral sem `error` (#688): a frase mora no catálogo
   (`sidechat.err.refused`) nos dois idiomas. O literal em português solto no
   código aparecia cru na interface em inglês. */
test('a recusa do lateral sem erro vem do catálogo, sem literal solto (#688)', () => {
  assert.equal(en['sidechat.err.refused'], 'The side chat refused the message.');
  assert.equal(ptBR['sidechat.err.refused'], 'O chat lateral recusou a mensagem.');
  const sidechatSource = read(path.join(deskDir, 'src', 'sidechat', 'sidechat.mjs'));
  assert.ok(!sidechatSource.includes("toast(result.error||'"), 'o fallback da recusa não pode ser literal: use uiMessage(sidechat.err.refused)');
  assert.ok(sidechatSource.includes("uiMessage('sidechat.err.refused')"), 'os caminhos de recusa usam a chave do catálogo');
});
