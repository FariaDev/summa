// @ts-check
/* `confirm`/`alert` da página continuam os nativos síncronos da webview
   (src-tauri/src/dialogo_pagina.rs). Sem isso, o init script do
   tauri-plugin-dialog os troca por Promises: `if (!confirm(...)) return` do
   `removeItem` (pdf-notes.mjs) nunca cancela e a anotação some sem painel. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const raiz = new URL('../src-tauri/', import.meta.url);
const ler = (/** @type {string} */ caminho) => readFileSync(new URL(caminho, raiz), 'utf8');

/* src/init-iife.js do tauri-plugin-dialog 2.9.0, como o Tauri injeta. */
const VERSAO_DO_PLUGIN = '2.9.0';
const INIT_DO_PLUGIN = '!function(){"use strict";async function n(n,e={},i){return window.__TAURI_INTERNALS__.invoke(n,e,i)}"function"==typeof SuppressedError&&SuppressedError,window.alert=function(e){n("plugin:dialog|message",{message:e.toString()})},window.confirm=async function(e){return"Ok"===await n("plugin:dialog|message",{message:e.toString(),buttons:"OkCancel"})}}();';

/** Página com `confirm` nativo que responde `resposta`; roda os scripts na ordem de registro.
    @param {boolean} resposta @param {string[]} scripts */
function pagina(resposta, scripts) {
  const pedidos = /** @type {string[]} */ ([]);
  const janela = {
    confirm: (/** @type {string} */ texto) => { pedidos.push(`confirm:${texto}`); return resposta; },
    alert: (/** @type {string} */ texto) => { pedidos.push(`alert:${texto}`); },
    __TAURI_INTERNALS__: {invoke: async (/** @type {string} */ cmd) => { pedidos.push(cmd); throw new Error('dialog.message not allowed'); }},
  };
  const contexto = vm.createContext({window: janela});
  for (const script of scripts) vm.runInContext(script, contexto);
  return {janela, pedidos};
}

/** O `removeItem` fiel: só apaga se `confirm` disser sim. @param {any} janela */
function removeItem(janela) {
  return janela.confirm('Remover a anotação da página 2?') ? 'removida' : 'mantida';
}

test('sem a guarda, o init do plugin faz `confirm` virar Promise e a anotação some sem painel', async () => {
  const {janela, pedidos} = pagina(false, [INIT_DO_PLUGIN]);
  const resposta = janela.confirm('Remover a anotação da página 2?');
  assert.equal(resposta ? 'removida' : 'mantida', 'removida');
  await assert.rejects(resposta, /dialog\.message not allowed/);
  assert.deepEqual(pedidos, ['plugin:dialog|message']);
});

test('com a guarda antes do plugin, `confirm` é o nativo síncrono: Cancelar mantém, OK remove', () => {
  const guarda = ler('src/dialogo-pagina.js');
  for (const [resposta, esperado] of /** @type {const} */ ([[false, 'mantida'], [true, 'removida']])) {
    const {janela, pedidos} = pagina(resposta, [guarda, INIT_DO_PLUGIN]);
    assert.equal(removeItem(janela), esperado);
    janela.alert('aviso');
    assert.deepEqual(pedidos, ['confirm:Remover a anotação da página 2?', 'alert:aviso']);
  }
});

test('lib.rs registra a guarda antes do tauri-plugin-dialog (init scripts rodam na ordem)', () => {
  const lib = ler('src/lib.rs');
  const guarda = lib.indexOf('.plugin(dialogo_pagina::init())');
  assert.ok(guarda >= 0, 'dialogo_pagina::init() não registrado');
  assert.ok(guarda < lib.indexOf('.plugin(tauri_plugin_dialog::init())'), 'guarda registrada depois do plugin de diálogo');
});

test(`o init copiado aqui é o do tauri-plugin-dialog travado (${VERSAO_DO_PLUGIN})`, () => {
  const lock = ler('Cargo.lock');
  assert.match(lock, new RegExp(`name = "tauri-plugin-dialog"\\r?\\nversion = "${VERSAO_DO_PLUGIN.replaceAll('.', '\\.')}"`),
    'tauri-plugin-dialog mudou: atualize INIT_DO_PLUGIN com o src/init-iife.js da nova versão');
});
