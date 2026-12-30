// @ts-check
/* A barra própria acompanha a janela: "Restaurar" quando maximizada, botões
   apagados sem o foco, e o espaço dos botões do Mac solto em tela cheia. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {pintarEstadoDaJanela} from '../casca-real/luzes-shim.mjs';

const shim = readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const ligar = /let estadoDaJanela = [\s\S]*?\nfunction seguirEstadoDaJanela\(\) \{[\s\S]*?\n\}/.exec(shim)?.[0] ?? '';

function cena() {
  const classes = new Set();
  const traco = {d: '', setAttribute(/** @type {string} */ _n, /** @type {string} */ v) { this.d = v; }};
  const botao = {title: '', nome: '', setAttribute(/** @type {string} */ _n, /** @type {string} */ v) { this.nome = v; }, querySelector: () => traco};
  const caixa = {style: {opacity: ''}, querySelector: () => botao};
  const document = {
    body: {classList: {toggle: (/** @type {string} */ c, /** @type {boolean} */ on) => (on ? classes.add(c) : classes.delete(c))}},
    querySelector: () => caixa,
  };
  /** @type {any} */ let avisar;
  /** @type {any} */ let redimensionar;
  let atual = {janela: 'principal', maximizada: false, telaCheia: false, focada: true};
  const seguir = new Function('document', 'window', 'invoke', 'escutarEventoTauri', 'pintarEstadoDaJanela', 'rotulosBarraPropria', 'setTimeout', 'clearTimeout', `${ligar}\nseguirEstadoDaJanela();`);
  seguir(document, {addEventListener: (/** @type {string} */ _t, /** @type {any} */ fn) => { redimensionar = fn; }}, async () => atual,
    (/** @type {string} */ _c, /** @type {any} */ fn) => { avisar = fn; }, pintarEstadoDaJanela, () => ({maximizar: 'Maximizar', restaurar: 'Restaurar'}), (/** @type {any} */ fn) => fn(), () => {});
  return {classes, traco, botao, caixa, avisar: (/** @type {any} */ e) => avisar({...atual, ...e}), mudar: async (/** @type {any} */ e) => { atual = {...atual, ...e}; redimensionar(); await new Promise(setImmediate); }};
}

test('maximizar por atalho ou arraste troca o desenho e o nome do botão, e volta', async () => {
  const c = cena();
  await new Promise(setImmediate);
  const normal = c.traco.d;
  assert.equal(c.botao.nome, 'Maximizar');
  c.avisar({maximizada: true});
  assert.deepEqual([c.botao.nome, c.botao.title], ['Restaurar', 'Restaurar']);
  assert.notEqual(c.traco.d, normal);
  await c.mudar({maximizada: false});
  assert.deepEqual([c.botao.nome, c.traco.d], ['Maximizar', normal]);
});

test('sem o foco os botões se apagam; a outra janela não mexe nesta', async () => {
  const c = cena();
  await new Promise(setImmediate);
  c.avisar({focada: false});
  assert.ok(Number(c.caixa.style.opacity) < 1);
  c.avisar({focada: true});
  assert.equal(c.caixa.style.opacity, '');
  c.avisar({janela: 'sidechat', focada: false, telaCheia: true});
  assert.equal(c.caixa.style.opacity, '');
  assert.equal(c.classes.has('tela-cheia'), false);
});

test('tela cheia marca o corpo e sair desmarca', async () => {
  const c = cena();
  await new Promise(setImmediate);
  c.avisar({telaCheia: true});
  assert.ok(c.classes.has('tela-cheia'));
  c.avisar({telaCheia: false});
  assert.equal(c.classes.has('tela-cheia'), false);
});
