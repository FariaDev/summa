// @ts-check
/* Followup R12: openXournal sem alvo configurado e fora do macOS rejeita com
   o pathMissing fiel (err.capture.pathMissing) — o menu só aparece nesses
   casos com xournalPath, mas o método existe e o chamador toasta o erro. */
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = globalThis;
globalThis.location = {search: '', href: 'tauri://localhost/casca.html'};
Object.defineProperty(globalThis, 'navigator', {value: {platform: 'Win32'}, configurable: true});
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando) => {
    if (comando === 'casca_config') return {dir: '/tmp/casca-r12f-win', estadoJson: null, platform: 'win32'};
    if (comando === 'casca_config_ler') return {existe: true, config: {xournalPath: ''}, vault_existe: false};
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

test('openXournal sem alvo fora do macOS rejeita com o pathMissing fiel', async () => {
  await assert.rejects(() => desk.openXournal(), (/** @type {Error} */ e) => {
    assert.match(e.message, /err\.capture\.pathMissing/);
    return true;
  });
});
