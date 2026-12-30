// @ts-check
/* O tooltip do × das Estatísticas aparecia só num lado do par porque o ponteiro
   parava em lugares diferentes: o harness estaciona no mesmo ponto sem título
   dos dois lados antes da foto e do despejo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const harness = readFileSync(new URL('../scripts/capturar-par-estatisticas-relogio.mjs', import.meta.url), 'utf8');

test('harness estaciona o ponteiro sem título e tira o foco do × dos dois lados', () => {
  const inicioFiel = harness.indexOf('async function capturarFiel()');
  const inicioPorte = harness.indexOf('async function capturarPorte()');
  assert.ok(inicioFiel >= 0 && inicioPorte > inicioFiel, 'funções dos dois lados presentes no harness');
  const trechoFiel = harness.slice(inicioFiel, inicioPorte);
  const trechoPorte = harness.slice(inicioPorte);
  assert.ok(trechoFiel.includes('moverPonteiroSemTitulo(filho.pid)'),
    'fiel: ponteiro HID estacionado no ponto sem title antes do despejo');
  assert.ok(trechoFiel.indexOf('moverPonteiroSemTitulo(filho.pid)') < trechoFiel.indexOf('extrairFonteDespejo(fonteShim)'),
    'fiel: estacionar vem antes de despejar');
  assert.ok(trechoFiel.includes('.blur()'), 'fiel: foco tirado do × (blur) antes do despejo');
  assert.ok(trechoPorte.includes("'click', '0.273', '0.218'"),
    'porte: clique no título (sem title) após o Enter, antes da sonda quieta despejar');
  assert.ok(trechoPorte.indexOf("'click', '0.273', '0.218'") > trechoPorte.indexOf("'key', 'return'"),
    'porte: clique só depois do Enter que abre o diálogo');
  assert.ok(trechoPorte.indexOf("'click', '0.273', '0.218'") < trechoPorte.search(/estatisticas-\$\{tema\}-porte\.png/),
    'porte: clique vem antes da foto');
  assert.ok(!harness.includes("'moveabs', '800', '500'"), 'ponto absoluto fixo antigo (800,500) fora do harness');
});
