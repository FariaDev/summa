// @ts-check
/* O backup automático nasce com o app (`main.cjs:286-289` da 1.5.3), sem
   depender de alguém abrir o painel, e a restauração interrompida fica com
   o host, antes da primeira leitura do estado (`boot-host.mts:69-72`). */
import assert from 'node:assert/strict';
import {test} from 'node:test';

/** @type {string[]} */
const comandos = [];
/** @type {Array<{fn: Function, ms: number}>} */
const intervalos = [];

globalThis.window = /** @type {any} */ (globalThis);
/** @type {any} */ (globalThis).location = {search: '', href: 'tauri://localhost/casca.html'};
/** @type {any} */ (globalThis).__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando) => {
    comandos.push(comando);
    if (comando === 'casca_config') return {dir: '/sintetico/casca', estadoJson: null, pdf: null, medir: false, tutorFake: false, tutorBinario: ''};
    if (comando === 'casca_copia_config_ler') return {destination: '/sintetico/copias', keep: 10, auto: false};
    if (comando === 'casca_copia_recuperar') return [];
    return null;
  },
};

test('boot arma o backup automático de 60 s sem ninguém abrir o painel e não recupera restauração pela página', async () => {
  const setIntervalReal = globalThis.setInterval;
  /** @type {any} */ (globalThis).setInterval = (/** @type {Function} */ fn, /** @type {number} */ ms) => {
    intervalos.push({fn, ms});
    return {unref() {}};
  };
  try {
    await import('../casca-real/shim-boot.mjs');
    await new Promise((resolver) => setTimeout(resolver, 200));
  } finally {
    globalThis.setInterval = setIntervalReal;
  }
  const minuto = intervalos.filter((item) => item.ms === 60000);
  assert.equal(minuto.length, 1, 'um único tique de 60 s, armado no boot');
  comandos.length = 0;
  minuto[0].fn();
  await new Promise((resolver) => setTimeout(resolver, 50));
  assert.ok(comandos.includes('casca_copia_config_ler'), 'o tique consulta os ajustes do backup');

  await /** @type {any} */ (globalThis).desk.backupList().catch(() => {});
  assert.ok(!comandos.includes('casca_copia_recuperar'), 'abrir o painel não desfaz nada: quem recupera é o host, no boot');
});
