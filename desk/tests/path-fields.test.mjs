// Caminhos das Configurações cortados pelo meio (achado 7 da rodada 3):
// sem foco o campo mostra começo…fim que cabem na largura; o valor de
// verdade (`pathFieldValue`) é o caminho completo, e uma escrita por
// programa por fora do helper vale como valor novo.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fitPathDisplay, initPathFields, isPathField, paintPathField, paintPathFields, pathFieldValue, setPathFieldValue, syncPathTitle} from '../src/settings/path-fields.mjs';

const porChar = (s) => s.length * 10;
const LONGO = '/Users/ana/uma-pasta-muito-longa-para-cortar/outra-pasta-tambem-longa/curso';

test('cabe: o caminho volta inteiro', () => {
  assert.equal(fitPathDisplay('/Users/ana/curso', porChar, 1000), '/Users/ana/curso');
  assert.equal(fitPathDisplay('', porChar, 100), '');
  assert.equal(fitPathDisplay(LONGO, porChar, 0), LONGO, 'sem largura medida, nada de cortar');
});

test('não cabe: sai o meio, ficam começo e fim, e cabe na largura', () => {
  const shown = fitPathDisplay(LONGO, porChar, 300);
  assert.ok(shown.includes('…'), `tem reticências: ${shown}`);
  assert.ok(shown.startsWith('/Users/ana/'), `começo visível: ${shown}`);
  assert.ok(/(^|[/…])curso$/.test(shown), `último segmento começa numa fronteira: ${shown}`);
  assert.ok(shown.endsWith('curso'), `fim visível: ${shown}`);
  assert.ok(porChar(shown) <= 300, `cabe na largura: ${shown}`);
  assert.ok(shown.length < LONGO.length, 'encurtou de verdade');
});

test('largura média usa primeiro o corte do diálogo de link (shortenPath)', () => {
  const shown = fitPathDisplay(LONGO, porChar, 560);
  assert.equal(shown, `${LONGO.slice(0, 36)}…${LONGO.slice(-18)}`);
});

test('pathFieldValue: com o encurtado na tela, vale o completo guardado', () => {
  const input = {dataset: {fullPath: LONGO, shownPath: '/Users/ana/um…/curso'}, value: '/Users/ana/um…/curso'};
  assert.equal(pathFieldValue(/** @type {any} */ (input)), LONGO);
});

test('pathFieldValue: escrita por programa por fora vence o guardado', () => {
  const input = {dataset: {fullPath: LONGO, shownPath: '/Users/ana/um…/curso'}, value: '/outra/pasta'};
  assert.equal(pathFieldValue(/** @type {any} */ (input)), '/outra/pasta');
});

test('pathFieldValue: sem encurtado, vale o value; campo ausente vale vazio', () => {
  assert.equal(pathFieldValue(/** @type {any} */ ({dataset: {}, value: '/x/y'})), '/x/y');
  assert.equal(pathFieldValue(null), '');
  assert.equal(pathFieldValue(undefined), '');
});

test('pathFieldValue: guardado vazio ou ausente não inventa caminho', () => {
  assert.equal(pathFieldValue(/** @type {any} */ ({dataset: {shownPath: 'x'}, value: 'x'})), '', 'encurtado sem o completo guardado vale vazio');
  assert.equal(pathFieldValue(/** @type {any} */ ({dataset: {fullPath: LONGO}, value: '/vivo'})), '/vivo', 'sem shownPath o guardado não manda');
  assert.equal(pathFieldValue(/** @type {any} */ ({dataset: {fullPath: LONGO}, value: undefined})), '', 'sem shownPath, o guardado não vale nem com o value vazio');
  assert.equal(pathFieldValue(/** @type {any} */ ({dataset: {}, value: undefined})), '');
});

test('isPathField: só os campos de caminho do diálogo, com duck-typing', () => {
  assert.equal(isPathField(null), false);
  assert.equal(isPathField(undefined), false);
  assert.equal(isPathField(/** @type {any} */ ({})), false, 'sem matches não é campo');
  assert.equal(isPathField(/** @type {any} */ ({matches: 'sim'})), false, 'matches que não é função não serve');
  let seen = '';
  const campo = {matches: (sel) => { seen = sel; return true; }};
  assert.equal(isPathField(/** @type {any} */ (campo)), true);
  assert.equal(seen, '#cfg-vault,#cfg-xournal,.cfg-path', 'o seletor é o dos três campos de caminho');
  assert.equal(isPathField(/** @type {any} */ ({matches: () => false})), false);
});

test('fitPathDisplay: largura exata não corta; um a menos já corta', () => {
  assert.equal(fitPathDisplay('/abcde', porChar, 60), '/abcde', 'medida igual à largura cabe inteiro');
  assert.equal(fitPathDisplay(LONGO, porChar, porChar(LONGO)), LONGO, 'caminho longo cabendo exato volta inteiro, sem o corte do diálogo');
  assert.equal(fitPathDisplay(LONGO, porChar, 550), `${LONGO.slice(0, 36)}…${LONGO.slice(-18)}`, 'o corte do diálogo cabendo exato é o que fica');
  assert.equal(fitPathDisplay(LONGO, porChar, -10), LONGO, 'largura negativa não corta');
});

test('fitPathDisplay: saídas exatas nas fronteiras do corte (proporção 2:1 do começo e do fim)', () => {
  assert.equal(fitPathDisplay(LONGO, porChar, 300), '/Users/ana/uma-pasta…nga/curso');
  assert.equal(fitPathDisplay(LONGO, porChar, 100), '/Users…rso');
  assert.equal(fitPathDisplay(LONGO, porChar, 50), '/Us…o');
  assert.equal(fitPathDisplay('abcdefghijklmnop', porChar, 30), 'ab…', 'sem barra, o mínimo é começo mínimo e reticência');
  assert.equal(fitPathDisplay('abcdefghijklmnop', porChar, 41), 'ab…p');
});

test('fitPathDisplay: fim longo demais mantém o corte puro, sem esticar a fronteira', () => {
  const texto = `/a/b/${'x'.repeat(40)}`;
  assert.equal(fitPathDisplay(texto, porChar, 200), '/a/b/xxxxxxxx…xxxxxx');
  assert.equal(fitPathDisplay(texto, porChar, 100), '/a/b/x…xxx');
});

test('fitPathDisplay: a fronteira de pasta vale também com barra invertida (Windows)', () => {
  const win = 'C:\\Users\\ana\\uma-pasta-muito-longa\\curso-final';
  assert.equal(fitPathDisplay(win, porChar, 250), 'C:\\Users\\ana\\…curso-final');
  assert.equal(fitPathDisplay(win, porChar, 180), 'C:\\Users\\ana…final');
  assert.equal(fitPathDisplay(win, porChar, 120), 'C:\\Users…nal');
});

test('fitPathDisplay: expansão da fronteira no limite exato da guarda (delta igual a at-10)', () => {
  const texto = `${'a'.repeat(16)}${'W'.repeat(8)}/${'b'.repeat(14)}`;
  const medida = (s) => [...s].reduce((acc, c) => acc + (c === 'W' ? 30 : 10), 0);
  assert.equal(fitPathDisplay(texto, medida, 250), `${'a'.repeat(10)}…${'b'.repeat(14)}`, 'no limite, a fronteira inteira entra e o começo cede o resto');
});

test('fitPathDisplay: segmento largo demais para a largura volta ao corte puro que cabe', () => {
  const texto = `${'a'.repeat(40)}/${'W'.repeat(5)}${'a'.repeat(15)}`;
  const medida = (s) => [...s].reduce((acc, c) => acc + (c === 'W' ? 30 : 1), 0);
  const shown = fitPathDisplay(texto, medida, 50);
  assert.equal(shown, `${'a'.repeat(32)}…${'a'.repeat(15)}`, 'a fronteira inteira não cabe: fica o corte puro');
  assert.ok(medida(shown) <= 50);
  assert.equal(fitPathDisplay(texto, medida, 48), shown, 'o corte puro cabendo exato (48) também é o que fica');
});

/* Campo falso com o mínimo que os pintores usam (duck-typing em `matches`). */
function fakeField({value = '', clientWidth = 0, ariaLabel = null} = {}) {
  const el = {
    dataset: {},
    value,
    title: '',
    clientWidth,
    selectCalls: 0,
    attrs: {},
    _aria: ariaLabel,
    _matches: true,
    _sel: '',
    matches(sel) { el._sel = sel; return el._matches; },
    getAttribute(k) { return k === 'aria-label' ? el._aria : null; },
    setAttribute(k, v) { el.attrs[k] = String(v); if (k === 'aria-label') el._aria = String(v); },
    removeAttribute(k) { delete el.attrs[k]; if (k === 'aria-label') el._aria = null; },
    select() { el.selectCalls += 1; },
  };
  return el;
}
function encurtado() {
  const field = fakeField({value: '/Users/ana/uma-pasta…nga/curso'});
  field.dataset.fullPath = LONGO;
  field.dataset.shownPath = field.value;
  return field;
}
function withGlobals(globals, run) {
  const keys = Object.keys(globals);
  const saved = keys.map((k) => [k, globalThis[k]]);
  for (const k of keys) globalThis[k] = globals[k];
  try {
    return run();
  } finally {
    for (const [k, v] of saved) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  }
}
const semDocumente = {document: undefined, window: undefined, getComputedStyle: undefined, requestAnimationFrame: undefined, cancelAnimationFrame: undefined};

test('paint sem document (testes de aplicador): só o title ganha o completo', () => {
  withGlobals(semDocumente, () => {
    const field = encurtado();
    paintPathField(/** @type {any} */ (field));
    assert.equal(field.title, LONGO);
    assert.equal(field.value, '/Users/ana/uma-pasta…nga/curso', 'sem janela real, o exibido não muda');
    const outro = fakeField({value: '/pasta/dela'});
    outro._matches = false;
    paintPathField(/** @type {any} */ (outro));
    assert.equal(outro.title, '', 'campo que não é de caminho não é tocado, mesmo com valor');
  });
});

test('setPathFieldValue e syncPathTitle: escrita nova vale na hora e o encurtado se resolve', () => {
  withGlobals(semDocumente, () => {
    const field = encurtado();
    setPathFieldValue(/** @type {any} */ (field), '/outra/pasta');
    assert.equal(field.value, '/outra/pasta');
    assert.equal(field.title, '/outra/pasta');
    assert.equal(field.dataset.fullPath, undefined);
    const resolvido = encurtado();
    syncPathTitle(/** @type {any} */ (resolvido));
    assert.equal(resolvido.value, LONGO, 'sync resolve o encurtado pelo completo guardado');
    assert.equal(pathFieldValue(/** @type {any} */ (resolvido)), LONGO);
    syncPathTitle(null);
    setPathFieldValue(null, '/x');
    setPathFieldValue(/** @type {any} */ (field), null);
    assert.equal(field.value, '', 'valor nulo vira campo vazio, nunca o texto "null"');
  });
});

function fakeCanvasDocument({ctx, activeElement = null, querySelectorAll = () => [], querySelector = () => null}) {
  const created = [];
  return {
    activeElement,
    created,
    createElement: (tag) => { created.push(tag); return {getContext: () => ctx}; },
    querySelector,
    querySelectorAll,
    addEventListener() {},
  };
}
const estiloFake = () => ({fontStyle: 'italic', fontWeight: '700', fontSize: '14px', paddingLeft: '10px', paddingRight: '5px'});

/* Este caso vem antes do de contexto bom: o `<canvas>` delas fica cacheado no
   módulo, e o medidor nulo só é exercitado enquanto o cache está vazio. */
test('paint com canvas sem contexto: a medida cai para o tamanho do texto', () => {
  const field = encurtado();
  field.clientWidth = 1000;
  const doc = fakeCanvasDocument({ctx: null});
  withGlobals({document: doc, getComputedStyle: () => ({...estiloFake(), paddingLeft: '0px', paddingRight: '0px'})}, () => {
    paintPathField(/** @type {any} */ (field));
    assert.equal(field.value, LONGO, 'sem o ctx, medir por caracteres: o caminho cabe e volta inteiro');
    assert.equal(field.title, LONGO);
  });
});

test('paint com largura medida: encurta pelo meio, guarda o completo e troca o nome acessível', () => {
  const field = fakeField({value: LONGO, clientWidth: 315, ariaLabel: 'Pasta do curso'});
  const ctx = {font: '', measureText: (s) => ({width: s.length * 10})};
  const doc = fakeCanvasDocument({ctx});
  withGlobals({document: doc, getComputedStyle: estiloFake}, () => {
    paintPathField(/** @type {any} */ (field));
    assert.equal(field.value, '/Users/ana/uma-pasta…nga/curso', '315 menos os 15 de padding = 300 de texto');
    assert.equal(field.dataset.fullPath, LONGO);
    assert.equal(field.dataset.shownPath, field.value);
    assert.equal(field.title, LONGO);
    assert.equal(field._aria, LONGO, 'a tela mostra reticências, o nome acessível é o caminho inteiro');
    assert.equal(field.dataset.origAria, 'Pasta do curso', 'o nome acessível original fica guardado');
    assert.ok(ctx.font.includes('14px'), 'a fonte do campo é a usada para medir');
    paintPathField(/** @type {any} */ (field));
    assert.equal(field.dataset.origAria, 'Pasta do curso', 'repintar não sobrescreve o nome original guardado');
    assert.deepEqual(doc.created.filter((tag) => tag === 'canvas').length, 1, 'o canvas de medida é criado uma vez e cacheado');
    setPathFieldValue(/** @type {any} */ (field), LONGO);
    assert.equal(field.value, '/Users/ana/uma-pasta…nga/curso', 'escrever pelo helper repinta já encurtado na largura atual');
    const maisLargo = fakeField({value: LONGO, clientWidth: 320});
    paintPathField(/** @type {any} */ (maisLargo));
    assert.equal(maisLargo.value, '/Users/ana/uma-pasta…nga/curso', '320 menos os 15 de padding = 305: o padding direito também desconta');
  });
});

test('paint focado mostra o inteiro: restaura, seleciona e devolve o nome acessível', () => {
  const field = encurtado();
  field.dataset.origAria = 'Pasta do curso';
  field._aria = LONGO;
  const doc = fakeCanvasDocument({ctx: {measureText: (s) => ({width: s.length * 10})}, activeElement: field});
  withGlobals({document: doc, getComputedStyle: estiloFake}, () => {
    paintPathField(/** @type {any} */ (field));
    assert.equal(field.value, LONGO);
    assert.equal(field.selectCalls, 1, 'voltando do encurtado, o valor volta selecionado');
    assert.equal(field.dataset.fullPath, undefined);
    assert.equal(field.dataset.shownPath, undefined);
    assert.equal(field._aria, 'Pasta do curso');
    assert.equal(field.dataset.origAria, undefined);
    assert.equal(field.title, LONGO);
  });
});

test('paint focado já inteiro não toca no value nem seleciona; sem aria original, o atributo sai', () => {
  const field = fakeField({value: LONGO});
  field._aria = LONGO;
  field.dataset.origAria = '';
  const doc = fakeCanvasDocument({ctx: null, activeElement: field});
  withGlobals({document: doc, getComputedStyle: estiloFake}, () => {
    paintPathField(/** @type {any} */ (field));
    assert.equal(field.value, LONGO);
    assert.equal(field.selectCalls, 0, 'recolocar o mesmo texto jogaria o cursor para o fim');
    assert.equal(field._aria, null, 'sem nome original, o atributo é removido');
    const nomeProprio = fakeField({value: LONGO, ariaLabel: 'Nome próprio'});
    doc.activeElement = nomeProprio;
    paintPathField(/** @type {any} */ (nomeProprio));
    assert.equal(nomeProprio._aria, 'Nome próprio', 'sem encurtado anterior, o nome acessível do campo não é tocado');
  });
});

test('paint sem largura (seção escondida) só ganha o title; cabendo, mostra inteiro', () => {
  const ctx = {measureText: (s) => ({width: s.length * 10})};
  const doc = fakeCanvasDocument({ctx});
  withGlobals({document: doc, getComputedStyle: estiloFake}, () => {
    const escondido = encurtado();
    paintPathField(/** @type {any} */ (escondido));
    assert.equal(escondido.title, LONGO);
    assert.equal(escondido.value, '/Users/ana/uma-pasta…nga/curso', 'largura zero: fica como está para a seção aparecer');
    const largo = fakeField({value: LONGO, clientWidth: 5000});
    paintPathField(/** @type {any} */ (largo));
    assert.equal(largo.value, LONGO, 'cabendo, o campo mostra o caminho inteiro');
    assert.equal(largo.dataset.fullPath, undefined, 'cabendo, nada fica guardado como encurtado');
  });
});

test('paintPathFields repinta os campos da raiz e tolera raiz sem a consulta', () => {
  withGlobals(semDocumente, () => {
    const um = encurtado();
    const dois = encurtado();
    let seen = '';
    paintPathFields(/** @type {any} */ ({querySelectorAll: (sel) => { seen = sel; return [um, dois]; }}));
    assert.equal(seen, '#cfg-vault,#cfg-xournal,.cfg-path');
    assert.equal(um.title, LONGO);
    assert.equal(dois.title, LONGO);
    paintPathFields(/** @type {any} */ ({}));
  });
});

test('initPathFields: foco mostra inteiro, sair encurta, digitar vale, resize repinta', () => {
  const field = fakeField({value: LONGO, clientWidth: 315});
  field.dataset.origAria = '';
  const dialog = {dataset: {}, registrations: 0, listeners: {},
    addEventListener(name, fn) { this.registrations += 1; this.listeners[name] = fn; }};
  const winListeners = {};
  let rafCb = null;
  const doc = fakeCanvasDocument({
    ctx: {measureText: (s) => ({width: s.length * 10})},
    querySelector: (sel) => (sel === '#settings-dialog' ? dialog : null),
    querySelectorAll: () => [field],
  });
  const win = {addEventListener: (name, fn) => { winListeners[name] = fn; }};
  let cancelCalls = 0;
  withGlobals({document: doc, window: win, getComputedStyle: estiloFake,
    requestAnimationFrame: (fn) => { rafCb = fn; }, cancelAnimationFrame: () => { cancelCalls += 1; }}, () => {
    paintPathField(/** @type {any} */ (field));
    assert.equal(field.value, '/Users/ana/uma-pasta…nga/curso');
    initPathFields();
    initPathFields();
    assert.equal(dialog.registrations, 3, 'segunda chamada não registra de novo');
    dialog.listeners.focusin({target: field});
    assert.equal(field.value, LONGO, 'foco: o caminho inteiro volta para editar');
    dialog.listeners.focusout({target: field});
    assert.equal(field.value, '/Users/ana/uma-pasta…nga/curso', 'sair do campo encurta de novo');
    field.value = 'digitado';
    dialog.listeners.input({target: field});
    assert.equal(field.dataset.fullPath, undefined, 'digitar apaga o guardado: vale o texto vivo');
    assert.equal(field.title, 'digitado');
    const outro = fakeField({value: '/Users/ana/uma-pasta…nga/curso'});
    outro._matches = false;
    outro.dataset.fullPath = LONGO;
    outro.dataset.shownPath = outro.value;
    dialog.listeners.focusin({target: outro});
    assert.equal(outro.value, '/Users/ana/uma-pasta…nga/curso', 'foco em campo que não é de caminho não mostra nada');
    dialog.listeners.input({target: outro});
    assert.equal(outro.dataset.fullPath, LONGO, 'digitar fora do campo de caminho não apaga o guardado dele');
    field.value = '';
    dialog.listeners.input({target: field});
    assert.equal(field.title, '', 'apagar o texto zera o title pelo caminho vivo');
    field.value = 'mudou';
    winListeners.resize();
    assert.equal(typeof rafCb, 'function', 'resize agenda uma repintura');
    assert.equal(cancelCalls, 1, 'o agendamento cancela o anterior antes de remarcar');
    const primeira = rafCb;
    winListeners.resize();
    assert.equal(cancelCalls, 2, 'segundo resize cancela a repintura pendente');
    rafCb();
    assert.equal(field.title, 'mudou', 'a repintura do resize relê o campo');
    assert.notEqual(rafCb, primeira, 'cada resize agenda a sua');
  });
});

test('initPathFields sem o diálogo no documento não lança', () => {
  const doc = fakeCanvasDocument({ctx: null, querySelector: () => null});
  withGlobals({document: doc, window: {addEventListener() {}}}, () => {
    initPathFields();
  });
});
