// @ts-check
/* O módulo da Busca só carrega no primeiro ⌘K. O que a pessoa digita nesse meio
   tempo entra na busca, e não na caixa do tutor. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createPaletteLoader, mountPalette} from '../casca-real/src/palette-boot.mjs';

function montar() {
  /** @type {((event: any) => void)[]} */
  const ouvintes = [];
  const abertas = /** @type {string[]} */ ([]);
  const avisos = /** @type {string[]} */ ([]);
  /** @type {(module: any) => void} */ let chegar = () => {};
  /** @type {(error: Error) => void} */ let falhar = () => {};
  const loader = createPaletteLoader({
    importModule: () => new Promise((ok, erro) => { chegar = ok; falhar = erro; }),
    options: {},
  });
  mountPalette({
    loader,
    window: /** @type {any} */ ({addEventListener: (/** @type {string} */ _, /** @type {any} */ f) => ouvintes.push(f)}),
    document: /** @type {any} */ ({querySelector: () => null}),
    toast: (texto) => avisos.push(texto),
  });
  const tecla = (/** @type {string} */ key, mais = {}) => {
    const event = {key, preso: false, preventDefault() { this.preso = true; }, stopPropagation() {}, ...mais};
    ouvintes[0](event);
    return event.preso;
  };
  const modulo = {initCommandPalette() {}, openCommandPalette: (/** @type {string} */ texto) => { abertas.push(texto); return true; }, closeCommandPalette() {}};
  return {tecla, abertas, avisos, chegar: () => chegar(modulo), falhar: () => falhar(Error('sem módulo')), assentar: () => new Promise((ok) => setTimeout(ok, 5))};
}

test('as letras digitadas antes de a Busca abrir entram nela', async () => {
  const m = montar();
  assert.equal(m.tecla('k', {ctrlKey: true}), true);
  await m.assentar();
  for (const letra of 'derx') assert.equal(m.tecla(letra), true, 'a letra não vai à caixa do tutor');
  assert.equal(m.tecla('Backspace'), true);
  assert.equal(m.tecla('Enter'), true, 'Enter não envia a mensagem do tutor');
  m.chegar();
  await m.assentar();
  assert.deepEqual(m.abertas, ['der']);
  assert.equal(m.tecla('a'), false, 'aberta, a Busca recebe as teclas sozinha');
});

test('se a Busca não abre, o teclado volta ao normal', async () => {
  const m = montar();
  m.tecla('k', {ctrlKey: true});
  await m.assentar();
  m.falhar();
  await m.assentar();
  assert.deepEqual(m.avisos, ['sem módulo']);
  assert.equal(m.tecla('a'), false);
});
