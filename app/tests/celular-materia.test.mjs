// @ts-check
/* O que o app conta ao celular: só o nome e a cor da matéria aberta, e só com a recepção ligada. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {instalarDeskFake, instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

registrarGanchoNodeModules();
const doc = instalarDomRenderer();
const g = /** @type {any} */ (globalThis);
/** @type {Map<string, Function[]>} */ const ouvintes = new Map();
g.window.addEventListener = (/** @type {string} */ n, /** @type {Function} */ fn) => ouvintes.set(n, [...(ouvintes.get(n) || []), fn]);
/** @type {any[]} */ const contado = [];
const LIGADO = {state: 'waiting', seen: true, candidates: [], address: '', url: 'http://x', qr: {size: 1, rows: ['1']}};
instalarDeskFake({
  phoneStart: async () => LIGADO, phoneStop: async () => ({...LIGADO, state: 'stopped', qr: null}), onPhoneEvent() {},
  phoneSubject: async (/** @type {any} */ m) => { contado.push(m); },
});
const {S} = await import('../casca-real/src/state.mjs');
const {initPhonePhoto} = await import('../casca-real/src/phone/phone-photo.mjs');
const assentar = async () => { for (let i = 0; i < 10; i++) await new Promise((ok) => setImmediate(ok)); };
const abrir = async (/** @type {string} */ id) => { S.currentCourseId = id; for (const fn of ouvintes.get('desk-courses-painted') || []) fn(); await assentar(); };
const clicar = async (/** @type {string} */ id) => { /** @type {any} */ (doc.querySelector(id)).onclick(); await assentar(); };

test('o celular sabe o nome e a cor da matéria aberta, e nada antes de ligar ou depois de Parar', async () => {
  S.appConfig = /** @type {any} */ ({courses: [{id: 'c', name: 'Cálculo I', folder: '/segredo', exam: '2027-01-10'}, {id: 'f', name: 'Física', color: '#ffff00'}, {id: 'mesa-free', name: 'Livre', kind: 'free'}]});
  S.currentAccent = 'subject';
  initPhonePhoto('desk-language');
  await abrir('c');
  assert.deepEqual(contado, []);
  await clicar('#phone-restart');
  await abrir('c');
  await abrir('f');
  await abrir('mesa-free');
  assert.deepEqual(contado, [
    {name: 'Cálculo I', figure: 'calc', light: '', dark: '', fill: ''},
    {name: 'Física', figure: 'fis', light: '#8e8e05', dark: '#b5b511', fill: '#68680a'},
    null,
  ]);
  await clicar('#phone-stop');
  await abrir('c');
  assert.equal(contado.length, 3);
  S.currentAccent = 'graphite';
  await clicar('#phone-restart');
  assert.deepEqual(contado.at(-1), {name: 'Cálculo I', figure: '', light: '', dark: '', fill: ''});
  await clicar('#phone-stop');
});
