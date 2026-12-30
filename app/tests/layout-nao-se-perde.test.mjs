// @ts-check
/* A arrumação da janela não se perde: mudanças seguidas viram uma gravação com
   o último estado, e fechar a janela grava o que ainda estava na espera. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createLayoutSaver} from '../casca-real/src/layout-save.mjs';

const assentar = async () => { for (let i = 0; i < 10; i++) await new Promise((ok) => setImmediate(ok)); };

/** @param {import('node:test').TestContext} t */
function cena(t) {
  t.mock.timers.enable({apis: ['setTimeout']});
  /** @type {any} */
  const c = {tela: 'um PDF', disco: '', gravacoes: 0, erros: [], falhar: false, segurar: false, soltar: () => {}};
  /** @type {any} */
  let aoFechar = null;
  const desk = {
    save: async (/** @type {string} */ foto) => {
      if (c.segurar) await new Promise((ok) => { c.soltar = ok; });
      if (c.falhar) throw Error('disco cheio');
      c.disco = foto; c.gravacoes++;
    },
    onSaveFlush: (/** @type {Function} */ fn) => { aoFechar = fn; },
  };
  c.saver = createLayoutSaver({state: {saveTimer: 0}, desk, snapshot: () => c.tela, onError: (e) => c.erros.push(e.message)});
  c.mudar = (/** @type {string} */ tela) => { c.tela = tela; c.saver.save(); };
  c.fechar = () => aoFechar();
  c.passar = async (/** @type {number} */ ms) => { t.mock.timers.tick(ms); await assentar(); };
  return c;
}

test('mudanças seguidas gravam uma vez só, com o último estado', async (t) => {
  const c = cena(t);
  c.mudar('dois PDFs');
  await c.passar(200);
  c.mudar('três PDFs');
  await c.passar(200);
  assert.equal(c.gravacoes, 0);
  await c.passar(1000);
  assert.deepEqual([c.disco, c.gravacoes], ['três PDFs', 1]);
});

test('fechar a janela antes do fim da espera grava o que estava pendente', async (t) => {
  const c = cena(t);
  c.mudar('GeoGebra aberto');
  await c.fechar();
  assert.equal(c.disco, 'GeoGebra aberto');
  await c.passar(1000);
  assert.equal(c.gravacoes, 1, 'a espera cancelada não grava de novo');
});

test('fechar durante uma gravação espera ela terminar', async (t) => {
  const c = cena(t);
  c.segurar = true;
  c.mudar('dois PDFs');
  await c.passar(1000);
  let fechou = false;
  const fim = c.fechar().then(() => { fechou = true; });
  await assentar();
  assert.equal(fechou, false);
  c.soltar();
  await fim;
  assert.equal(c.disco, 'dois PDFs');
});

test('gravação imediata não espera', async (t) => {
  const c = cena(t);
  c.tela = 'tema escuro';
  c.saver.save(true);
  await assentar();
  assert.equal(c.disco, 'tema escuro');
});

test('falha na gravação é avisada e a mudança seguinte grava', async (t) => {
  const c = cena(t);
  c.falhar = true;
  c.mudar('dois PDFs');
  await c.passar(1000);
  assert.deepEqual(c.erros, ['disco cheio']);
  c.falhar = false;
  c.mudar('três PDFs');
  await c.passar(1000);
  assert.equal(c.disco, 'três PDFs');
});
