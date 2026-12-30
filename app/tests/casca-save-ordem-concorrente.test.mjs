// @ts-check
/* Com o transporte nativo de IPC por fetch (Tauri 2), chamadas concorrentes não
   têm FIFO garantido como postMessage: gravações de estado, cache GGB e
   pending.json precisam sair em fila para que uma gravação antiga nunca
   ultrapasse e sobrescreva a mais recente. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';
import {criarCacheGgb} from '../casca-real/ggb-cache.mjs';

test('desk.save concorrente serializa casca_gravar_estado sem ultrapassagem', async () => {
  let interceptar = false;
  /** @type {string[]} */
  const ordem = [];
  let emVoo = 0;
  let maxEmVoo = 0;
  /** @type {Array<() => void>} */
  const destravar = [];

  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = {search: '', href: 'tauri://localhost/casca.html'};
  globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_config') {
        return {
          dir: '/tmp/casca-ordem-concorrente', medir: false, pdf: null, livre: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false,
          estadoJson: JSON.stringify({theme: 'light', courseId: 'curso-b1', draft: 'inicial'}),
        };
      }
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler' || comando === 'casca_estudo_ler' || comando === 'casca_xopp_canonico') return null;
      if (comando === 'casca_curso_notas_listar' || comando === 'casca_curso_pdfs_listar') return [];
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_gravar_estado') {
        if (!interceptar) return null;
        emVoo += 1;
        maxEmVoo = Math.max(maxEmVoo, emVoo);
        const estado = JSON.parse(args.estadoJson);
        await new Promise((resolve) => {
          destravar.push(() => {
            ordem.push(String(estado.draft || ''));
            emVoo -= 1;
            resolve(undefined);
          });
        });
        return null;
      }
      return undefined;
    },
  };

  await import('../casca-real/shim-boot.mjs?ordem-concorrente');
  const desk = globalThis.window.desk;
  await desk.init();
  interceptar = true;

  /* Cenário 1: primeiro save já está em voo no IPC quando o segundo chega. */
  const p1 = desk.save({draft: 'primeiro'});
  for (let i = 0; i < 20 && destravar.length === 0; i += 1) {
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.equal(destravar.length, 1, 'primeiro save chegou ao IPC');

  const p2 = desk.save({draft: 'segundo'});
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(destravar.length, 1, 'segundo save aguarda o primeiro terminar antes de invocar casca_gravar_estado');
  assert.equal(maxEmVoo, 1, 'nunca há dois casca_gravar_estado em voo simultâneo');

  destravar.shift()?.();
  for (let i = 0; i < 20 && destravar.length === 0; i += 1) {
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.equal(destravar.length, 1, 'segundo save entra logo após o primeiro terminar');
  destravar.shift()?.();

  await Promise.all([p1, p2]);
  assert.deepEqual(ordem, ['primeiro', 'segundo'], 'gravações chegam ao disco na ordem exata em que foram pedidas');

  /* Cenário 2: dois saves disparados no mesmo tick nunca deixam o mais antigo vencer. */
  ordem.length = 0;
  const p3 = desk.save({draft: 'terceiro'});
  const p4 = desk.save({draft: 'quarto'});
  for (let k = 0; k < 2; k += 1) {
    for (let i = 0; i < 20 && destravar.length === 0; i += 1) {
      await new Promise((r) => setTimeout(r, 5));
    }
    assert.equal(maxEmVoo, 1, 'saves no mesmo tick seguem estritamente em fila');
    destravar.shift()?.();
  }
  await Promise.all([p3, p4]);
  assert.equal(ordem.at(-1), 'quarto', 'o estado final em disco é sempre o mais recente');
});

test('ggbCache.persist concorrente no mesmo curso respeita ordem e evita duplicata', async () => {
  /** @type {Array<[string, string]>} */
  const gravados = [];
  let emVoo = 0;
  let maxEmVoo = 0;
  const cache = criarCacheGgb({
    invoke: async (comando, args = {}) => {
      emVoo += 1;
      maxEmVoo = Math.max(maxEmVoo, emVoo);
      await new Promise((r) => setTimeout(r, comando === 'casca_ggb_cache_gravar' && args.valor === 'AAA' ? 25 : 2));
      gravados.push([comando, String(args.valor ?? '')]);
      emVoo -= 1;
      return undefined;
    },
  });

  await Promise.all([
    cache.persist('mat-1', 'AAA'),
    cache.persist('mat-1', 'AAA'),
    cache.persist('mat-1', 'BBB'),
    cache.persist('mat-1', ''),
  ]);
  assert.equal(maxEmVoo, 1, 'persistências do mesmo curso não rodam em paralelo');
  assert.deepEqual(gravados, [
    ['casca_ggb_cache_gravar', 'AAA'],
    ['casca_ggb_cache_gravar', 'BBB'],
    ['casca_ggb_cache_apagar', ''],
  ]);
});
