// O pedaço "o que veio" das mensagens de erro (src/error-detail.mjs, #43 fase 3).
import test from 'node:test';
import assert from 'node:assert/strict';
import {describeReceived, invalidValue, causeArg, causeText} from '../src/error-detail.mjs';
import {createI18n, message, MESSAGE_ESC as ESC, MESSAGE_MARK as MARK} from '../src/i18n.mjs';
import ptBR from '../src/locales/pt-BR.json' with {type: 'json'};
import en from '../src/locales/en.json' with {type: 'json'};

test('describeReceived mostra texto curto e esconde caminho, token e texto longo', () => {
  assert.equal(describeReceived('high'), '"high"');
  assert.equal(describeReceived('/Users/ana/Cálculo/aula.pdf'), 'string(27)');
  assert.equal(describeReceived('C:\\Users\\ana'), 'string(12)');
  assert.equal(describeReceived('a'.repeat(64)), 'string(64)');
  assert.equal(describeReceived('linha\noutra'), 'string(11)');
  assert.equal(describeReceived('text/plain'), '"text/plain"');
  assert.equal(describeReceived('~/notas'), 'string(7)');
});

test('describeReceived resume tipos sem abrir o conteúdo', () => {
  assert.equal(describeReceived(undefined), 'undefined');
  assert.equal(describeReceived(null), 'null');
  assert.equal(describeReceived(3), '3');
  assert.equal(describeReceived(false), 'false');
  assert.equal(describeReceived([1, 2, 3]), 'array(3)');
  assert.equal(describeReceived(() => {}), 'function');
  assert.equal(describeReceived({title: 'x', body: 'segredo'}), '{title, body}');
  assert.equal(describeReceived({a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8}), '{a, b, c, d, e, f, +2}');
  assert.equal(describeReceived({'/Users/ana': 1}), '{?}');
});

test('invalidValue diz campo, valor e formato esperado', () => {
  assert.equal(invalidValue('effort', 'super', 'low|medium|high'), 'effort inválido: recebido "super"; esperado low|medium|high');
});

test('causeText tira a parte pessoal do caminho e mantém o resto', () => {
  assert.equal(causeText(new Error("EACCES: permission denied, open '/Users/ana/Estudos/a.pdf'")), "EACCES: permission denied, open '…/a.pdf'");
  assert.equal(causeText(new Error("ENOENT: rename 'C:\\Users\\ana\\x.tmp' -> 'C:\\Users\\ana\\x'")), "ENOENT: rename '…/x.tmp' -> '…/x'");
  assert.equal(causeText('~/Mesa/desk.log sumiu'), '…/desk.log sumiu');
  assert.equal(causeText(new Error('zip sem desk/package.json')), 'zip sem desk/package.json');
  assert.equal(causeText(undefined), '');
});

/* #648: causa já marcada volta intacta do causeArg. Achatá-la punha a chave
   crua na tela nos dois idiomas. */
test('causeArg mantém causa marcada intacta e a frase final sai traduzida, sem chave crua nem marcas', () => {
  const marked = message('err.activity.previewTimeout', {ms: 50});
  assert.equal(causeText(new Error(marked)), marked);
  assert.equal(causeArg(new Error(marked)), marked);
  const expected = {
    'pt-BR': 'Não foi possível abrir o Xournal++ (O documento não ficou pronto em 50 ms: o quadro não mandou ready.). O caminho nas Configurações deve apontar para o executável do Xournal++; recebido fumaca.',
    en: 'Could not start Xournal++ (The document was not ready within 50 ms: the board never sent ready.). The path in Settings must point to the Xournal++ executable; received fumaca.',
  };
  for (const language of ['pt-BR', 'en']) {
    const i18n = createI18n({catalogs: {'pt-BR': ptBR, en}, language});
    const phrase = i18n.text(message('err.xournal.launchFailed', {cause: causeArg(new Error(marked)), received: 'fumaca'}));
    assert.equal(phrase, expected[language], language);
    assert.ok(!phrase.includes('err.activity.previewTimeout'), `${language}: sem chave crua`);
    assert.doesNotMatch(phrase, /[\uE000\uE001\uE002]/, `${language}: sem marcas`);
  }
});

test('causeArg mantém mensagem aninhada intacta e as duas frases aparecem', () => {
  const nested = message('review.draft.failed', {reason: message('review.error.unknownResult', {tag: 'x'})});
  assert.equal(causeArg(new Error(nested)), nested);
  const expected = {
    'pt-BR': 'Não foi possível preparar a sugestão: resultado de revisão desconhecido: x Preencha os campos para guardar.',
    en: 'Could not prepare the suggestion: unknown review result: x Fill in the fields to save.',
  };
  for (const language of ['pt-BR', 'en']) {
    const i18n = createI18n({catalogs: {'pt-BR': ptBR, en}, language});
    const phrase = i18n.text(causeArg(new Error(nested)));
    assert.equal(phrase, expected[language], language);
    assert.doesNotMatch(phrase, /[\uE000\uE001\uE002]/, `${language}: sem marcas`);
  }
});

/* #648: texto comum com o separador U+E001 continua achatado, porque o
   message() de fora recusa separador solto num argumento comum. */
test('causeArg achata texto comum (marca solta fora, separador vira espaço) e deixa o resto como veio', () => {
  assert.equal(causeArg(new Error('falha a\uE001b')), 'falha a b');
  assert.equal(causeArg(new Error(`falha${MARK}x`)), 'falhax', 'U+E000 solto em texto comum sai no achatamento');
  assert.equal(causeArg(new Error(`falha${ESC}x`)), 'falhax', 'U+E002 solto em texto comum sai no achatamento');
  assert.equal(causeArg(new Error("ENOENT: open '/Users/ana/a.pdf'")), "ENOENT: open '…/a.pdf'");
  assert.equal(causeArg(undefined), '');
});
