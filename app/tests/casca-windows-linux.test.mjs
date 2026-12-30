// @ts-check
/* O que só aparece fora do Mac: AltGr, campos sem `field-sizing`, menu sem
   `popover` e o manifesto do Windows. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

import {growField} from '../casca-real/src/field-grow.mjs';
import {mountPdfNotesBoot} from '../casca-real/src/pdf/pdf-notes-loader.mjs';
import {hasMod} from '../casca-real/src/shortcut-mod.mjs';
import {openRowMenu} from '../casca-real/src/study/row-menu.mjs';

const ler = (/** @type {string} */ caminho) => readFileSync(new URL(`../${caminho}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('AltGr (Ctrl+Alt) escreve em vez de disparar atalho', () => {
  assert.equal(hasMod({ctrlKey: true}), true);
  assert.equal(hasMod({metaKey: true}), true);
  assert.equal(hasMod({ctrlKey: true, altKey: true}), false);
  assert.equal(hasMod({altKey: true}), false);
});

test('os atalhos globais da mesa ignoram AltGr e seguem valendo com Ctrl', () => {
  const linhas = ler('casca-real/src/main.mjs').split('\n').filter((linha) => /^ if\(.*(openSettings|openHelp|conferir|conferirGeogebra)\(\);return;\}$/.test(linha));
  assert.equal(linhas.length, 4, 'Configurações, Guia, Conferir e Conferir GeoGebra');
  /** @type {string[]} */
  let feitos = [];
  const marcar = (/** @type {string} */ nome) => () => feitos.push(nome);
  const tratar = new Function('hasMod', 'S', 'openSettings', 'openHelp', 'conferir', 'conferirGeogebra', 'e', linhas.join('\n'));
  const apertar = (/** @type {object} */ tecla) => {
    feitos = [];
    let consumido = false;
    tratar(hasMod, {busy: false}, marcar('configuracoes'), marcar('guia'), marcar('conferir'), marcar('geogebra'), {ctrlKey: true, ...tecla, preventDefault() { consumido = true; }});
    return [feitos.join(), consumido];
  };
  for (const [tecla, nome] of /** @type {const} */ ([
    [{key: ','}, 'configuracoes'], [{key: '/'}, 'guia'], [{key: 'C', shiftKey: true}, 'conferir'], [{key: 'G', shiftKey: true}, 'geogebra'],
  ])) {
    assert.deepEqual(apertar(tecla), [nome, true]);
    assert.deepEqual(apertar({...tecla, altKey: true}), ['', false], `AltGr com ${tecla.key}`);
  }
});

test('as anotações do PDF não abrem com AltGr+Shift+N', () => {
  /** @type {Record<string, (evento: object) => void>} */
  const ouvintes = {};
  const escutar = (/** @type {string} */ tipo, /** @type {any} */ fn) => { ouvintes[tipo] ??= fn; };
  const documento = {addEventListener: escutar, defaultView: {addEventListener: escutar}, getSelection: () => null, querySelectorAll: () => []};
  const janela = globalThis.window;
  Object.assign(globalThis, {window: {addEventListener: escutar}});
  let abertas = 0;
  try {
    mountPdfNotesBoot({document: documento}, /** @type {any} */ ({init() {}, current: () => null, open: async () => { abertas++; }}));
  } finally {
    Object.assign(globalThis, {window: janela});
  }
  const tecla = {key: 'N', ctrlKey: true, shiftKey: true, preventDefault() {}};
  ouvintes.keydown({...tecla, altKey: true});
  assert.equal(abertas, 0);
  ouvintes.keydown(tecla);
  assert.equal(abertas, 1);
});

/** Um textarea de mentira: 20 px por linha, 2 px de borda. */
class CampoFalso extends EventTarget {
  #texto = 'a\nb\nc';
  style = {height: ''};
  clientWidth = 200;
  visivel = true;
  get value() { return this.#texto; }
  set value(texto) { this.#texto = texto; }
  get scrollHeight() { return this.visivel ? 20 * this.#texto.split('\n').length : 0; }
  get offsetHeight() { return 22; }
  get clientHeight() { return 20; }
}

test('sem field-sizing, o campo cresce ao digitar, encolhe ao limpar e se acerta ao aparecer', () => {
  /** @type {() => void} */
  let mudouTamanho = () => {};
  class Observador {
    constructor(/** @type {() => void} */ fn) { mudouTamanho = fn; }
    observe() {}
  }
  const campo = new CampoFalso();
  campo.visivel = false;
  growField(/** @type {any} */ (campo), {supported: false, Observer: /** @type {any} */ (Observador)});
  campo.dispatchEvent(new Event('input'));
  assert.equal(campo.style.height, '', 'escondido, não trava em altura zero');
  campo.visivel = true;
  mudouTamanho();
  assert.equal(campo.style.height, '62px');
  campo.value = 'a\nb\nc\nd';
  assert.equal(campo.style.height, '82px', 'texto posto pelo código também conta');
  campo.value = '';
  assert.equal(campo.value, '');
  assert.equal(campo.style.height, '22px');
});

test('com field-sizing o campo fica por conta do CSS', () => {
  const campo = new CampoFalso();
  growField(/** @type {any} */ (campo), {supported: true});
  campo.dispatchEvent(new Event('input'));
  assert.equal(campo.style.height, '');
});

/** O mínimo de DOM que o menu de linha usa, sem `showPopover`. */
function montarDocumentoFalso() {
  class No extends EventTarget {
    /** @type {No[]} */ filhos = [];
    /** @type {Record<string, string>} */ atributos = {};
    style = {};
    dono = /** @type {No | null} */ (null);
    append(/** @type {No[]} */ ...nos) { for (const no of nos) { no.dono = this; this.filhos.push(no); } }
    remove() { if (this.dono) this.dono.filhos = this.dono.filhos.filter((no) => no !== this); this.dono = null; }
    setAttribute(/** @type {string} */ nome, /** @type {string} */ valor) { this.atributos[nome] = valor; }
    contains(/** @type {No | null} */ no) { for (let at = no; at; at = at.dono) if (at === this) return true; return false; }
    querySelectorAll() { return this.filhos; }
    querySelector() { return this.filhos[0] ?? null; }
    getBoundingClientRect() { return {left: 0, right: 100, top: 0, bottom: 20, width: 100, height: 60}; }
    focus() { documento.activeElement = this; }
  }
  const documento = Object.assign(new EventTarget(), {body: new No(), activeElement: /** @type {No | null} */ (null), createElement: () => new No()});
  return {documento, No};
}

test('sem popover, o menu de linha abre e fecha com Esc, clique fora e escolha', (t) => {
  const {documento, No} = montarDocumentoFalso();
  const antes = {document: globalThis.document, innerWidth: globalThis.innerWidth, innerHeight: globalThis.innerHeight};
  Object.assign(globalThis, {document: documento, innerWidth: 800, innerHeight: 600});
  t.after(() => { Object.assign(globalThis, antes); });
  const ancora = new No();
  let feitos = 0;
  const abrir = () => /** @type {any} */ (openRowMenu(/** @type {any} */ (ancora), [{label: 'Apagar', run: () => { feitos++; }}]));
  const aberto = () => documento.body.filhos.length === 1 && ancora.atributos['aria-expanded'] === 'true';

  let menu = abrir();
  assert.ok(aberto());
  menu.dispatchEvent(Object.assign(new Event('keydown', {cancelable: true}), {key: 'Escape'}));
  assert.equal(aberto(), false);
  assert.equal(documento.activeElement, ancora, 'o foco volta ao botão');

  abrir();
  documento.dispatchEvent(new Event('pointerdown'));
  assert.equal(aberto(), false);

  menu = abrir();
  menu.filhos[0].dispatchEvent(new Event('click'));
  assert.equal(aberto(), false);
  assert.equal(feitos, 1);
});

test('o manifesto do Windows aceita caminho longo sem perder os Common Controls', () => {
  const manifesto = ler('src-tauri/windows/app.manifest.xml');
  assert.match(manifesto, /<ws2:longPathAware>true<\/ws2:longPathAware>/);
  assert.match(manifesto, /name="Microsoft\.Windows\.Common-Controls"\s+version="6\.0\.0\.0"/);
});
