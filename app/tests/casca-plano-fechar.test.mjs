// @ts-check
/* Plano vazio: o preset `plano-congelado-vazio` nasce sem tarefas e sem notas. */
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from '../scripts/semente-estado-travado.mjs';

test('estado vazio puro: preset plano-congelado-vazio nasce sem tarefas e sem notas (sem a nota de workaround da semente B.7)', () => {
  const base = mkdtempSync(path.join(tmpdir(), 'plano-fechar-vazio-'));
  try {
    for (const lado of /** @type {const} */ (['fiel', 'porte'])) {
      const montado = montarEstadoTravado('plano-congelado-vazio', {lado, raiz: path.join(base, lado), instanteMs: INSTANTE_CONGELADO_MS});
      assert.deepEqual(
        montado.estado.studyPlan,
        {tasks: [], notes: '', exams: [], examDismissedOn: ''},
        `${lado}: plano vazio puro (o porte não repõe o plano sintético, opencode-catalogo 60ffc58b; DECISÃO B.7 nº 8)`,
      );
    }
    const fiel = montarEstadoTravado('plano-congelado-vazio', {lado: 'fiel', raiz: path.join(base, 'hash-fiel'), instanteMs: INSTANTE_CONGELADO_MS});
    const porte = montarEstadoTravado('plano-congelado-vazio', {lado: 'porte', raiz: path.join(base, 'hash-porte'), instanteMs: INSTANTE_CONGELADO_MS});
    assert.equal(fiel.hash, porte.hash, 'preset plano-congelado-vazio: mesmo hash nos dois lados');
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
});
