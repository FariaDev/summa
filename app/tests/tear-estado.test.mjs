// @ts-check
/* B.11 fatia 13 (bug ESTADO-CRU): regressão diferencial da normalização
   do layout persistido (`estado-shim.mjs`) contra o oráculo fiel —
   `oldSave`/`oldLoad` transcritos de `desk/tests/state-parity.mjs`
   (cópia de leitura /tmp/summa-nativo-ref, 1.5.3) e a tabela CANONICAL
   do mesmo arquivo (o `deskLayout`/`saveState` de
   `desk/state-adapter.cjs`). É a sonda do Apêndice 2 de
   `tauri/RESULTADO-B11-FATIA18-TEAR.md` (10/10 propriedades divergindo
   contra o merge cru) virando regressão: aqui, 0 divergências. */
import assert from 'node:assert/strict';
import {test} from 'node:test';

import {gen, property} from '@anomaly/tear/pbt';
import {propTest} from '@anomaly/tear/pbt/node';

import {normalizarLayoutAoGravar, normalizarLayoutCarregado} from '../casca-real/estado-shim.mjs';

/* === Oráculo fiel (transcrição; não editar sem conferir a fonte) === */

/** @param {number} v @param {number} lo @param {number} hi @returns {number} */
const clampFiel = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** `oldSave` de `state-parity.mjs`: o layout que o save fiel grava. */
function oldSave(current, value) {
  return {
    ...current, ...value,
    draft: typeof value.draft === 'string' ? value.draft.slice(0, 100000) : '',
    theme: ['auto', 'light', 'dark'].includes(value.theme) ? value.theme : (current.theme || 'auto'),
    referenceVisible: !!value.referenceVisible,
    chatWidth: clampFiel(Number(value.chatWidth) || 390, 300, 700),
    calcHeight: clampFiel(Number(value.calcHeight) || current.calcHeight || 220, 72, 900),
    pdfSplit: clampFiel(Number(value.pdfSplit) || current.pdfSplit || .5, .2, .8),
  };
}

/** `oldLoad` de `state-parity.mjs`: o layout que o load antigo relia. */
function oldLoad(saved, rawTheme) {
  return {
    draft: saved.draft || '',
    theme: (rawTheme === 'light' || rawTheme === 'dark') ? rawTheme : 'auto',
    referenceVisible: saved.referenceVisible !== false,
    chatWidth: saved.chatWidth || 390,
    calcHeight: saved.calcHeight || 220,
    pdfSplit: saved.pdfSplit || .5,
  };
}

/** Os seis campos de layout de um estado completo. */
function camposLayout(estado) {
  return {
    draft: estado.draft, theme: estado.theme, referenceVisible: estado.referenceVisible,
    chatWidth: estado.chatWidth, calcHeight: estado.calcHeight, pdfSplit: estado.pdfSplit,
  };
}

/** Um estado válido corrente e um snapshot completo válido (o renderer sempre traz os seis). */
const ATUAL_VALIDO = {draft: 'rascunho atual', theme: 'light', referenceVisible: true, chatWidth: 450, calcHeight: 300, pdfSplit: .4};
const SNAPSHOT_VALIDO = {draft: 'rascunho novo', theme: 'dark', referenceVisible: false, chatWidth: 500, calcHeight: 400, pdfSplit: .6};

/** Valores imundos da sonda da fatia 18, um por espécie de lixo. */
const VALORES_IMUNDOS = [
  undefined, null, NaN, Infinity, -Infinity, 0, -1, 1, 50, 71, 72, 220, 300, 390, 450, 700, 701, 900, 901, 1000,
  '450', '', 'abc', true, false, [], [450], {}, .1, .2, .5, .8, .95, 'x'.repeat(100001),
];
const CAMPOS_LAYOUT = ['draft', 'theme', 'referenceVisible', 'chatWidth', 'calcHeight', 'pdfSplit'];

test('estado: save com cada valor imundo em cada campo bate com o oldSave fiel', () => {
  for (const campo of CAMPOS_LAYOUT) {
    for (const valor of VALORES_IMUNDOS) {
      const recebido = {...SNAPSHOT_VALIDO, [campo]: valor};
      const esperado = camposLayout(oldSave(ATUAL_VALIDO, recebido));
      const obtido = normalizarLayoutAoGravar(ATUAL_VALIDO, recebido);
      assert.deepEqual(obtido, esperado, `save ${campo}=${typeof valor === 'string' && valor.length > 12 ? `string(${valor.length})` : String(valor)}`);
    }
  }
});

test('estado: os casos mínimos da sonda da fatia 18, com expectativa pinada', () => {
  const casos = [
    ['chatWidth', 701, 700], ['chatWidth', 299, 300], ['chatWidth', 0, 390], ['chatWidth', NaN, 390],
    ['chatWidth', '450', 450], ['chatWidth', null, 390], ['chatWidth', undefined, 390],
    ['calcHeight', 901, 900], ['calcHeight', 71, 72], ['calcHeight', 0, 300], ['calcHeight', NaN, 300],
    ['calcHeight', '', 300], ['calcHeight', -Infinity, 72],
    ['pdfSplit', 50, .8], ['pdfSplit', 0, .4], ['pdfSplit', NaN, .4], ['pdfSplit', .95, .8],
    ['pdfSplit', .1, .2], ['pdfSplit', undefined, .4], ['pdfSplit', Infinity, .8],
    ['draft', null, ''], ['draft', 42, ''], ['draft', undefined, ''],
    ['theme', 'roxo', 'light'], ['theme', undefined, 'light'], ['theme', 'dark', 'dark'], ['theme', 'auto', 'auto'],
    ['referenceVisible', undefined, false], ['referenceVisible', null, false],
    ['referenceVisible', 1, true], ['referenceVisible', 'x', true],
  ];
  for (const [campo, valor, esperado] of casos) {
    const recebido = {...SNAPSHOT_VALIDO, [campo]: valor};
    assert.equal(normalizarLayoutAoGravar(ATUAL_VALIDO, recebido)[campo], esperado, `${campo} pinado`);
  }
  const rascunhoLongo = normalizarLayoutAoGravar(ATUAL_VALIDO, {...SNAPSHOT_VALIDO, draft: 'y'.repeat(100001)});
  assert.equal(rascunhoLongo.draft, 'y'.repeat(100000), 'o teto de 100000 vale no save');
});

test('estado: campo omitido do recebido segue o oldSave fiel (draft/ref/chatWidth caem no fallback)', () => {
  const omitido = normalizarLayoutAoGravar(ATUAL_VALIDO, {chatWidth: 500});
  assert.equal(omitido.chatWidth, 500);
  assert.equal(omitido.draft, '', 'rascunho fora de string (omitido) cai em vazio, como o oldSave fiel');
  assert.equal(omitido.referenceVisible, false, 'refs sempre coagidas com !!, como o oldSave fiel');
  assert.equal(omitido.calcHeight, ATUAL_VALIDO.calcHeight);
  assert.equal(omitido.pdfSplit, ATUAL_VALIDO.pdfSplit);
  assert.equal(omitido.theme, ATUAL_VALIDO.theme);
  const omitidoTudo = normalizarLayoutAoGravar(ATUAL_VALIDO, {});
  assert.equal(omitidoTudo.chatWidth, 390, 'chatWidth omitido cai em 390, como o oldSave fiel');
  assert.equal(omitidoTudo.draft, '');
  assert.equal(omitidoTudo.referenceVisible, false);
  const presenteUndefined = normalizarLayoutAoGravar(ATUAL_VALIDO, {...SNAPSHOT_VALIDO, referenceVisible: undefined});
  assert.equal(presenteUndefined.referenceVisible, false, 'presente com undefined é o !!undefined fiel');
});

test('estado: tabela CANONICAL do oráculo no load (faixas, coerção, defaults)', () => {
  const canonico = [
    ['chatWidth', -5, 300], ['chatWidth', 1000, 700], ['chatWidth', Infinity, 700],
    ['chatWidth', -Infinity, 300], ['chatWidth', '450', 450],
    ['calcHeight', -1, 72], ['calcHeight', 5000, 900], ['calcHeight', Infinity, 900], ['calcHeight', '220', 220],
    ['pdfSplit', .1, .2], ['pdfSplit', .95, .8], ['pdfSplit', Infinity, .8],
    ['pdfSplit', Math.fround(.2), .2], ['pdfSplit', Math.fround(.8), .8],
    ['draft', 42, ''], ['draft', 'x'.repeat(100001), 'x'.repeat(100000)],
    ['theme', 'roxo', 'auto'], ['theme', 'light', 'light'], ['theme', undefined, 'auto'],
    ['referenceVisible', undefined, true], ['referenceVisible', 'x', true],
    ['referenceVisible', null, true], ['referenceVisible', false, false],
  ];
  for (const [campo, valor, esperado] of canonico) {
    assert.equal(normalizarLayoutCarregado({[campo]: valor})[campo], esperado, `load ${campo} canônico`);
  }
  assert.deepEqual(normalizarLayoutCarregado({}), {
    draft: '', theme: 'auto', referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: .5,
  }, 'load vazio cai nos defaults do núcleo');
  assert.deepEqual(normalizarLayoutCarregado(null), normalizarLayoutCarregado({}), 'load de lixo cai nos defaults');
});

test('estado: load dentro do domínio bate com o oldLoad fiel', () => {
  for (const salvo of [
    {...SNAPSHOT_VALIDO},
    {...SNAPSHOT_VALIDO, theme: 'auto', referenceVisible: true, chatWidth: 300, calcHeight: 72, pdfSplit: .2},
    {...SNAPSHOT_VALIDO, theme: 'light', referenceVisible: true, chatWidth: 700, calcHeight: 900, pdfSplit: .8},
    {draft: '', theme: 'dark', referenceVisible: false, chatWidth: 390, calcHeight: 220, pdfSplit: .5},
  ]) {
    assert.deepEqual(normalizarLayoutCarregado(salvo), camposLayout(oldLoad(salvo, salvo.theme)), 'load válido == oldLoad');
  }
});

const numericoGerado = gen.record({
  chatWidth: gen.int({min: -2000, max: 3000}),
  calcHeight: gen.int({min: -2000, max: 3000}),
  fracao: gen.int({min: -100, max: 200}),
  temaValido: gen.bool(),
  ref: gen.bool(),
});

propTest(
  'estado: save numérico gerado bate com o oldSave fiel nos seis campos',
  property(numericoGerado, (gerado) => {
    const recebido = {
      ...SNAPSHOT_VALIDO,
      chatWidth: gerado.chatWidth,
      calcHeight: gerado.calcHeight,
      pdfSplit: gerado.fracao / 100,
      theme: gerado.temaValido ? 'dark' : 'auto',
      referenceVisible: gerado.ref,
    };
    assert.deepEqual(
      normalizarLayoutAoGravar(ATUAL_VALIDO, recebido),
      camposLayout(oldSave(ATUAL_VALIDO, recebido)),
    );
  }),
);

const dominioGerado = gen.record({
  chatWidth: gen.int({min: 300, max: 700}),
  calcHeight: gen.int({min: 72, max: 900}),
  decimos: gen.int({min: 20, max: 80}),
  tema: gen.constantFrom('auto', 'light', 'dark'),
  ref: gen.bool(),
  rascunhoCurto: gen.bool(),
});

propTest(
  'estado: load gerado dentro do domínio bate com o oldLoad fiel',
  property(dominioGerado, (gerado) => {
    const salvo = {
      draft: gerado.rascunhoCurto ? 'texto curto' : '',
      theme: gerado.tema,
      referenceVisible: gerado.ref,
      chatWidth: gerado.chatWidth,
      calcHeight: gerado.calcHeight,
      pdfSplit: gerado.decimos / 100,
    };
    assert.deepEqual(normalizarLayoutCarregado(salvo), camposLayout(oldLoad(salvo, salvo.theme)));
  }),
);
