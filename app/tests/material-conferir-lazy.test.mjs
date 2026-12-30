// @ts-check
/* Regressão: `material-conferir.mjs` não pode puxar `template.mjs` nem o
   `katex.mjs` (589 KiB crus / 253 KiB min) na partida; o import só acontece
   quando o tutor realmente pede `conferirMaterial`. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const MODULO = new URL('../casca-real/material-conferir.mjs', import.meta.url).href;
const APOIO_NM = new URL('./apoio-node-modules.mjs', import.meta.url).href;

test('importar material-conferir.mjs registra o global sem carregar template.mjs nem katex.mjs, e valida sob demanda', () => {
  const roteiro = `
    import {registerHooks} from 'node:module';
    const {ligarNodeModulesDaCasca} = await import(${JSON.stringify(APOIO_NM)});
    ligarNodeModulesDaCasca();
    const carregados = [];
    registerHooks({
      resolve(specifier, context, nextResolve) {
        const r = nextResolve(specifier, context);
        if (r.url.endsWith('/materials/template.mjs') || r.url.endsWith('/katex.mjs')) {
          carregados.push(r.url);
        }
        return r;
      },
    });
    const mod = await import(${JSON.stringify(MODULO)});
    const antes = carregados.slice();
    const temGlobal = typeof globalThis.__summaConferirMaterial === 'function';
    const ok = await globalThis.__summaConferirMaterial({title: 'Resumo', markdown: '# Resumo\\n\\n$x^2$'});
    const depois = carregados.slice();
    const ruim = await mod.conferirMaterial({title: 'Erro', markdown: '$$\\\\frac{1}{$$'});
    process.stdout.write(JSON.stringify({antes, temGlobal, depois, ok, ruim}));
  `;
  const saida = execFileSync(process.execPath, ['--input-type=module', '-e', roteiro], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    encoding: 'utf8',
  });
  const r = JSON.parse(saida);
  assert.equal(r.temGlobal, true, 'globalThis.__summaConferirMaterial nasce registrado no boot');
  assert.deepEqual(r.antes, [], 'importar material-conferir.mjs não pode carregar template.mjs nem katex.mjs na partida');
  assert.ok(r.depois.some((/** @type {string} */ u) => u.endsWith('/materials/template.mjs')), 'template.mjs entra na primeira chamada');
  assert.ok(r.depois.some((/** @type {string} */ u) => u.endsWith('/katex.mjs')), 'katex.mjs entra junto na primeira chamada');
  assert.deepEqual(r.ok.blocking, []);
  assert.equal(r.ok.message, '');
  assert.match(r.ok.templateHash, /^material-/);
  assert.ok(r.ok.diagnostics.some((/** @type {any} */ d) => d.code === 'title-deduped'));
  assert.ok(r.ruim.blocking.length > 0, 'matemática inválida continua bloqueando');
  assert.ok(r.ruim.message.length > 0, 'mensagem de erro devolvida para o tutor');
});
