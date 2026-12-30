// @ts-check
/* Regressão 17/12 (revisao-vazia-porte): o shim clássico roda antes do
   módulo do renderer que publica `globalThis.__summaB7` (nucleos-casca).
   Se o boot do estudo cria `estudoB7` antes disso, ele guarda núcleos
   vazios e `studyReviewToday` — o caminho do porte que alimenta o
   Caderno — rejeita, deixando o Caderno vazio com os dados no disco.
   O estado `plano-congelado` vem de `montarEstadoTravado` (sem copiar
   semente) e o dia congelado tem 4 itens no Caderno, 2 para hoje. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from '../scripts/semente-estado-travado.mjs';

test('boot clássico antes do renderer: studyReviewToday devolve 4 itens / 2 para hoje no plano-congelado', async () => {
  const raiz = mkdtempSync(path.join(tmpdir(), 'revisao-vazia-porte-'));
  montarEstadoTravado('plano-congelado', {lado: 'porte', raiz});
  const estudoDir = path.join(raiz, 'estudo');
  /** @type {Map<string, Function[]>} */
  const ouvintes = new Map();
  globalThis.window = globalThis;
  delete globalThis.__summaB7;
  globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
  globalThis.document = /** @type {any} */ ({
    visibilityState: 'visible', hidden: false, readyState: 'loading',
    addEventListener(/** @type {string} */ tipo, /** @type {Function} */ fn) {
      const lista = ouvintes.get(tipo) || [];
      lista.push(fn);
      ouvintes.set(tipo, lista);
    },
  });
  globalThis.__TAURI_INTERNALS__ = {
    metadata: {currentWindow: {label: 'principal'}},
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_estudo_ler') {
        try { return readFileSync(path.join(estudoDir, args.nome), 'utf8'); } catch { return null; }
      }
      if (comando === 'casca_estudo_gravar') {
        writeFileSync(path.join(estudoDir, args.nome), args.texto);
        return null;
      }
      if (comando === 'casca_livros_listar') return [];
      if (comando === 'casca_relogio_prova') return INSTANTE_CONGELADO_MS;
      if (comando === 'casca_config') {
        return {
          dir: raiz, estadoJson: readFileSync(path.join(raiz, 'estado.json'), 'utf8'),
          pdf: null, medir: false, tutorFake: false, tutorReal: false, tutorBinario: '',
        };
      }
      if (comando === 'casca_barra_modo') return 'system';
      return undefined;
    },
  };
  try {
    await import('../casca-real/shim-boot.mjs?revisao-vazia-porte');
    assert.equal(globalThis.__summaB7, undefined, 'shim clássico roda antes do módulo do renderer');
    globalThis.__summaB7 = {nucleos, ajudantes};
    for (const fn of ouvintes.get('DOMContentLoaded') || []) fn();
    await new Promise((resolver) => setTimeout(resolver, 0));
    const hoje = await globalThis.window.desk.studyReviewToday();
    assert.equal(hoje.all.length, 4, 'todos os itens do Caderno');
    assert.equal(hoje.items.length, 2, 'itens vencendo no dia congelado');
    assert.equal(hoje.summary.total, 4);
    assert.equal(hoje.summary.due, 2);
    const stats = JSON.parse(readFileSync(path.join(estudoDir, 'study-stats.json'), 'utf8'));
    assert.equal(stats.meta.frozen, false, 'show do boot grava meta.frozen:false como a fiel');
  } finally {
    rmSync(raiz, {recursive: true, force: true});
  }
});
