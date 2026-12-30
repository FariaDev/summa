// @ts-check
/* #664/#684: o `init` entrega uma vez o aviso da config ilegível, com os
   campos do `boot-ipc-host.mts:80`, que o `main.mjs`/`first-run.mjs` leem. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';

/** @param {string} sufixo @param {any} aviso */
async function iniciar(sufixo, aviso) {
  let guardado = aviso;
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = {search: '', href: 'tauri://localhost/casca.html'};
  globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando) => {
      if (comando === 'casca_config') {
        return {dir: `/tmp/casca-aviso-${sufixo}`, medir: false, pdf: null, estadoJson: '{"courseId":"curso-b1"}'};
      }
      if (comando === 'casca_config_aviso') { const entregue = guardado; guardado = null; return entregue; }
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_curso_notas_listar' || comando === 'casca_curso_pdfs_listar') return [];
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?aviso-${sufixo}`);
  return {desk: globalThis.window.desk};
}

test('init leva o aviso da config ilegível uma vez', async () => {
  const {desk} = await iniciar('recuperada', {file: 'config.json.corrompido-2026-12-21', recovered: true});
  const primeiro = await desk.init();
  assert.equal(primeiro.corruptConfigBackup, 'config.json.corrompido-2026-12-21');
  assert.equal(primeiro.corruptConfigRecovered, true);
  assert.equal('corruptConfigBackup' in await desk.init(), false);
});

test('aviso sem recuperação não leva corruptConfigRecovered', async () => {
  const {desk} = await iniciar('sem-recuperar', {file: 'config.json.corrompido-2026-12-21', recovered: false});
  const dados = await desk.init();
  assert.equal(dados.corruptConfigBackup, 'config.json.corrompido-2026-12-21');
  assert.equal('corruptConfigRecovered' in dados, false);
});
