/* t() e text() da interface bilíngue (#41): troca de idioma, fallback para o
   português, plural, número formatado por Intl e a leitura das mensagens que os
   núcleos Bend devolvem (core/msg.bend). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createI18n, flattenMessageText, localizeDecimal, message, parseMessage, placeholderNames, MESSAGE_MARK as M, MESSAGE_SEP as S, MESSAGE_ESC as E} from '../src/i18n.mjs';
import bendMsg from '../src/generated/msg.core.js';
import ptBR from '../src/locales/pt-BR.json' with {type: 'json'};
import en from '../src/locales/en.json' with {type: 'json'};

const catalogs = {
  'pt-BR': {'a.title': 'Configurações', 'a.hello': 'Olá, {name}', 'a.size': '{n:number} páginas', 'a.only': 'só em português',
    'a.items.one': '{count} item', 'a.items.other': '{count} itens'},
  en: {'a.title': 'Settings', 'a.hello': 'Hello, {name}', 'a.size': '{n:number} pages',
    'a.items.one': '{count} item', 'a.items.other': '{count} items'},
};

test('t() segue o idioma atual e a troca vale na hora', () => {
  const i18n = createI18n({catalogs, language: 'en'});
  assert.equal(i18n.t('a.title'), 'Settings');
  i18n.setLanguage('pt-BR');
  assert.equal(i18n.t('a.title'), 'Configurações');
});

test('chave que falta em inglês cai no português; falta nos dois, devolve a chave e avisa', () => {
  const missing = [];
  const i18n = createI18n({catalogs, language: 'en', onMissing: (key, language) => missing.push([key, language])});
  assert.equal(i18n.t('a.only'), 'só em português');
  assert.equal(i18n.t('a.nope'), 'a.nope');
  assert.deepEqual(missing, [['a.nope', 'en']]);
});

test('zero usa a forma plural nos dois idiomas (regressão: pt-BR mostrava "1 item" para 0 itens)', () => {
  const i18n = createI18n({catalogs, language: 'pt-BR'});
  assert.equal(i18n.t('a.items', {count: 0}), '0 itens');
  assert.equal(i18n.t('a.items', {count: 1}), '1 item');
  i18n.setLanguage('en');
  assert.equal(i18n.t('a.items', {count: 0}), '0 items');
});

test('count sem formas .one/.other usa a chave pura (regressão: "Guardadas · {count}" mostrava a chave)', () => {
  const plain = createI18n({catalogs: {'pt-BR': {'p.kept': 'Guardadas · {count}.'}, en: {'p.kept': 'Kept · {count}.'}}});
  assert.equal(plain.t('p.kept', {count: 3}), 'Guardadas · 3.');
  assert.equal(plain.t('p.kept', {count: 1}), 'Guardadas · 1.');
});

test('argumentos, número por Intl e plural', () => {
  const i18n = createI18n({catalogs, language: 'en'});
  assert.equal(i18n.t('a.hello', {name: 'Ana'}), 'Hello, Ana');
  assert.equal(i18n.t('a.size', {n: 1234.5}), '1,234.5 pages');
  assert.equal(i18n.t('a.items', {count: 1}), '1 item');
  assert.equal(i18n.t('a.items', {count: 3}), '3 items');
  i18n.setLanguage('pt-BR');
  assert.equal(i18n.t('a.size', {n: 1234.5}), '1.234,5 páginas');
});

test('erros dizem o valor recebido e o formato esperado', () => {
  const i18n = createI18n({catalogs});
  assert.throws(() => i18n.t('a.hello'), /pede o argumento "name", recebeu \[\]/);
  assert.throws(() => i18n.t('a.size', {n: 'abc'}), /deveria ser número, veio "abc"/);
  assert.throws(() => i18n.setLanguage('fr'), /idioma "fr" desconhecido; esperado "pt-BR" ou "en"/);
});

test('text() traduz a mensagem dos núcleos e deixa texto comum passar', () => {
  const i18n = createI18n({catalogs, language: 'en'});
  assert.equal(i18n.text(`${M}a.hello${S}name${S}Ana`), 'Hello, Ana');
  assert.equal(i18n.text('Texto do aluno'), 'Texto do aluno');
  assert.equal(i18n.text(''), '');
});

test('message() monta o mesmo formato que o núcleo e o host lê de volta', () => {
  assert.equal(message('a.title'), bendMsg.msg('a.title'));
  assert.equal(message('k', {x: 1, y: 'b'}), bendMsg.msg2('k', 'x', '1', 'y', 'b'));
  assert.deepEqual(parseMessage(message('k', {x: 1})), {key: 'k', args: {x: '1'}});
  const i18n = createI18n({catalogs, language: 'en'});
  assert.equal(i18n.text(message('a.hello', {name: 'Ana'})), 'Hello, Ana');
});

/* #558: o diálogo de revisão mostrava "review.error.invalid" cru porque o `t()` punha
   a mensagem codificada do tutor como texto comum de `{reason}`. */
test('argumento simples que é mensagem codificada entra traduzido na frase', () => {
  for (const [language, catalog] of [['pt-BR', ptBR], ['en', en]]) {
    const i18n = createI18n({catalogs: {'pt-BR': ptBR, en}, language});
    const reason = message('review.error.invalid');
    assert.equal(i18n.t('review.draft.failed', {reason}), catalog['review.draft.failed'].replace('{reason}', catalog['review.error.invalid']), `${language}: a frase traz a mensagem traduzida`);
    assert.ok(!i18n.t('review.draft.failed', {reason}).includes(M), `${language}: sem a marca U+E000`);
  }
});

test('valor comum entra cru e mensagem codificada com argumentos próprios também resolve', () => {
  const i18n = createI18n({catalogs: {'pt-BR': ptBR, en}, language: 'en'});
  assert.equal(i18n.t('review.draft.failed', {reason: 'The tutor stalled.'}), 'Could not prepare the suggestion: The tutor stalled. Fill in the fields to save.');
  const reason = message('review.error.unknownResult', {tag: 'approved'});
  assert.equal(i18n.t('review.draft.failed', {reason}), 'Could not prepare the suggestion: unknown review result: approved Fill in the fields to save.');
});

/* #563: um erro codificado com argumentos próprios entra como {reason} de
   outro aviso; antes, message() recusava o separador e o aviso sumia no catch. */
test('mensagem codificada com argumentos entra como argumento de outra', () => {
  for (const [language, catalog] of [['pt-BR', ptBR], ['en', en]]) {
    const i18n = createI18n({catalogs: {'pt-BR': ptBR, en}, language});
    const nested = message('review.draft.failed', {reason: message('review.error.unknownResult', {tag: 'x'})});
    const expected = catalog['review.draft.failed'].replace('{reason}', catalog['review.error.unknownResult'].replace('{tag}', 'x'));
    assert.equal(i18n.text(nested), expected, `${language}: as duas frases aparecem`);
    assert.ok(!i18n.text(nested).includes(M) && !i18n.text(nested).includes(S) && !i18n.text(nested).includes(E), `${language}: sem marcas na tela`);
  }
});

/* #649: mensagem aninhada malformada degrada para a frase com o buraco
   visível, sem lançar — a pintura do view-host chama text() sem proteção.
   O t() de topo com argumento faltando continua lançando: é contrato. */
test('aninhada sem argumento degrada sem lançar em text() e em t(), nos dois idiomas', () => {
  const expected = {
    'pt-BR': 'Não foi possível preparar a sugestão: resultado de revisão desconhecido: {tag} Preencha os campos para guardar.',
    en: 'Could not prepare the suggestion: unknown review result: {tag} Fill in the fields to save.',
  };
  for (const language of ['pt-BR', 'en']) {
    const i18n = createI18n({catalogs: {'pt-BR': ptBR, en}, language});
    const nested = message('review.draft.failed', {reason: message('review.error.unknownResult', {})});
    assert.equal(i18n.text(nested), expected[language], `${language}: text()`);
    assert.equal(i18n.t('review.draft.failed', {reason: message('review.error.unknownResult', {})}), expected[language], `${language}: t()`);
    assert.throws(() => i18n.t('review.error.unknownResult', {}), /pede o argumento "tag"/, `${language}: t() de topo continua lançando`);
  }
});

test('mensagem de topo malformada e par ímpar degradam em text() sem lançar, nos dois idiomas', () => {
  const inner = {'pt-BR': 'resultado de revisão desconhecido: {tag}', en: 'unknown review result: {tag}'};
  const outer = {
    'pt-BR': 'Não foi possível preparar a sugestão: resultado de revisão desconhecido: {tag} Preencha os campos para guardar.',
    en: 'Could not prepare the suggestion: unknown review result: {tag} Fill in the fields to save.',
  };
  for (const language of ['pt-BR', 'en']) {
    const i18n = createI18n({catalogs: {'pt-BR': ptBR, en}, language});
    assert.equal(i18n.text(message('review.error.unknownResult', {})), inner[language], `${language}: topo malformado`);
    /* Fio à mão (#650): message() agora recusa montar aninhada malformada; a
       degradação em text() vale para o fio que chega pronto de outro
       produtor, então o teste monta o fio par-ímpar sem passar pelo guarda. */
    const escapePart = (part) => part.replaceAll(E, E + E).replaceAll(M, E + M).replaceAll(S, E + S);
    const dangling = `${M}review.draft.failed${S}reason${S}${escapePart(`${M}review.error.unknownResult${S}tag`)}`;
    assert.equal(i18n.text(dangling), outer[language], `${language}: par ímpar`);
  }
});

/* #650: tipo não apaga o aninhamento. `{nome:key}` e `{n:number}` que recebem
   outra mensagem a traduzem em vez de vazar o fio cru; o placeholder tipado
   que falta na aninhada aparece como `{n}`, não como `{n:number}`. */
test('key e number com valor marcado traduzem a mensagem, sem marcas cruas (#650)', () => {
  const custom = {'pt-BR': {'a.next': 'Próximo: {section:key}', 'a.month': 'janeiro', 'a.size': '{n:number} páginas', 'a.wrap': 'Envolto: {reason}'},
    en: {'a.next': 'Next: {section:key}', 'a.month': 'January', 'a.size': '{n:number} pages', 'a.wrap': 'Wrapped: {reason}'}};
  for (const language of ['pt-BR', 'en']) {
    const i18n = createI18n({catalogs: custom, language});
    const expectedMonth = language === 'pt-BR' ? 'janeiro' : 'January';
    assert.equal(i18n.t('a.next', {section: message('a.month')}), `${language === 'pt-BR' ? 'Próximo' : 'Next'}: ${expectedMonth}`, `${language}: key+marcada`);
    assert.equal(i18n.t('a.next', {section: 'a.month'}), `${language === 'pt-BR' ? 'Próximo' : 'Next'}: ${expectedMonth}`, `${language}: key+chave pura segue lookup`);
    const nestedNumber = i18n.text(message('a.wrap', {reason: message('a.size', {n: message('a.month')})}));
    assert.equal(nestedNumber, `${language === 'pt-BR' ? 'Envolto' : 'Wrapped'}: ${expectedMonth} ${language === 'pt-BR' ? 'páginas' : 'pages'}`, `${language}: number+marcada em text()`);
    assert.ok(!nestedNumber.includes(M) && !nestedNumber.includes(S) && !nestedNumber.includes(E), `${language}: sem marcas`);
    const missingTyped = i18n.text(message('a.size', {}));
    assert.equal(missingTyped, language === 'pt-BR' ? '{n} páginas' : '{n} pages', `${language}: tipado faltando aparece {n}`);
  }
});

/* #650 (revisão): texto com prefixo de mensagem — inclusive o U+E000 literal
   sozinho e o malformado — volta no round-trip do fio (propriedades-i18n);
   o teto de construção barra o fio profundo antes da memória. */
test('message() preserva literal com prefixo no round-trip e barra fio profundo (#650)', () => {
  for (const literal of [M, `${M}$$x${S}a`, `${M}${S}nome${S}1`, `${M}outra.chave${S}${S}1`]) {
    assert.equal(parseMessage(message('k', {a: literal}))?.args.a, literal, `round-trip de ${JSON.stringify(literal)}`);
  }
  let wire = 'base';
  assert.throws(() => {
    for (let level = 0; level < 14; level++) wire = message('review.draft.failed', {reason: wire});
  }, /excedeu 8192 caracteres/, 'teto de construção');
});

test('número inválido em mensagem aninhada degrada para o texto, sem lançar', () => {
  const custom = {'pt-BR': {'a.wrap': 'Envolto: {reason}', 'a.size': '{n:number} páginas'}, en: {'a.wrap': 'Wrapped: {reason}', 'a.size': '{n:number} pages'}};
  const i18n = createI18n({catalogs: custom, language: 'pt-BR'});
  assert.equal(i18n.text(message('a.wrap', {reason: message('a.size', {n: 'abc'})})), 'Envolto: abc páginas');
  assert.throws(() => i18n.t('a.size', {n: 'abc'}), /deveria ser número/, 't() de topo continua lançando');
});

/* #649: teto explícito de aninhamento. Até 8 níveis traduz tudo; acima
   disso a aninhada vira texto comum (sem marcas privadas, sem lançar). */
test('aninhamento até 8 traduz inteiro; acima do teto o miolo vira texto comum', () => {
  const buildDeep = (levels) => {
    let wire = message('review.error.invalid');
    for (let i = 1; i < levels; i++) wire = message('review.draft.failed', {reason: wire});
    return wire;
  };
  const nestPhrase = (catalog, wraps, center) => {
    let phrase = center;
    for (let i = 0; i < wraps; i++) phrase = catalog['review.draft.failed'].replace('{reason}', phrase);
    return phrase;
  };
  for (const [language, catalog] of [['pt-BR', ptBR], ['en', en]]) {
    const i18n = createI18n({catalogs: {'pt-BR': ptBR, en}, language});
    const atCeiling = i18n.text(buildDeep(8));
    assert.equal(atCeiling, nestPhrase(catalog, 7, catalog['review.error.invalid']), `${language}: 8 níveis traduzem tudo`);
    const aboveCeiling = i18n.text(buildDeep(9));
    assert.equal(aboveCeiling, nestPhrase(catalog, 8, 'review.error.invalid'), `${language}: 9 níveis degradam o miolo`);
    assert.ok(!aboveCeiling.includes(M) && !aboveCeiling.includes(S) && !aboveCeiling.includes(E), `${language}: sem marcas acima do teto`);
  }
});

test('message() recusa chave vazia, nome com marca e argumento com o separador', () => {
  assert.throws(() => message(''), /chave de mensagem deveria ser texto não vazio sem marcas, veio ""/);
  for (const mark of [M, S, E]) {
    assert.throws(() => message('k', {[`a${mark}b`]: 1}), /nome de argumento de "k" deveria ser texto sem marcas/, `marca U+${mark.codePointAt(0).toString(16)} no nome`);
  }
  assert.throws(() => message('k', {x: `a${S}b`}), /não pode conter o separador/);
});

test('o formato do núcleo Bend é o que o host lê', () => {
  assert.deepEqual(parseMessage(bendMsg.msg('a.title')), {key: 'a.title', args: {}});
  assert.deepEqual(parseMessage(bendMsg.msg2('k', 'x', '1', 'y', '2')), {key: 'k', args: {x: '1', y: '2'}});
  assert.equal(parseMessage('Configurações'), null);
});

test('o núcleo escapa as marcas do argumento e o host desfaz o escape (#563)', () => {
  const value = `a${M}b${S}c${E}d`;
  const encoded = bendMsg.msg1('k', 'x', value);
  assert.equal(encoded, `${M}k${S}x${S}a${E}${M}b${E}${S}c${E}${E}d`);
  assert.deepEqual(parseMessage(encoded), {key: 'k', args: {x: value}});
});

test('placeholderNames lista os nomes, com ou sem :number', () => {
  assert.deepEqual(placeholderNames('{n:number} de {total} em {n}'), ['n', 'total', 'n']);
});

/* Contrato do achatamento (#650, o mesmo do causeArg): marca solta e escape
   saem sem virar espaço; só o separador vira um. É o que o detalhe de erro
   do chat-pdf-host mostra quando o erro comum traz marcas internas. */
test('flattenMessageText: marca solta fora, separador vira espaço', () => {
  assert.equal(flattenMessageText(`a${M}b${S}c${E}d`), 'ab cd');
  assert.equal(flattenMessageText(`falha ${M}de leitura ${S}aqui`), 'falha de leitura  aqui');
  assert.equal(flattenMessageText('texto comum, sem marcas'), 'texto comum, sem marcas');
});

test('localizeDecimal põe o separador do idioma e deixa o resto como veio', () => {
  assert.equal(localizeDecimal('0.5', 'pt-BR'), '0,5');
  assert.equal(localizeDecimal('0.5', 'en'), '0.5');
  assert.equal(localizeDecimal('-12.25', 'pt-BR'), '-12,25');
  assert.equal(localizeDecimal('1.5e-7', 'pt-BR'), '1,5e-7');
  for (const raw of ['—', '', '3', 'abc', '1.2.3']) assert.equal(localizeDecimal(raw, 'pt-BR'), raw, `texto que não é decimal fica como veio: ${JSON.stringify(raw)}`);
});
