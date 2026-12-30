// @ts-check
/* Restaurar um backup com a conversa à parte solta respondendo: derrubar o
   servidor cortaria a resposta, então a restauração espera ela terminar. As
   duas janelas são o shim real, sobre o mesmo disco e o mesmo tutor falsos. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {criarMesaSimulada, criarPainelLateral, criarTela} from './apoio-mesa-simulada.mjs';

test('restaurar espera a resposta em curso da conversa à parte solta', async () => {
  const mesa = criarMesaSimulada();
  const principal = await mesa.abrirJanela();
  await mesa.esperar(criarTela(mesa, principal).abrir());
  await mesa.esperar(criarPainelLateral(mesa, principal).abrir());
  await mesa.esperar(principal.gestos.soltar());
  await mesa.relogio.andar(5);
  const janela = await mesa.abrirSolta();
  await mesa.esperar(criarTela(mesa, janela).abrir());
  const solto = criarPainelLateral(mesa, janela);
  await mesa.esperar(solto.abrir());
  await mesa.esperar(solto.perguntar('o que é um limite?'));
  const vez = mesa.tutor.ocupadas()[0];
  const inicio = mesa.tutor.pedaco(vez);
  await mesa.assentar();

  let aplicadas = 0;
  Object.assign(mesa.extras, {
    casca_copia_config_ler: () => ({destination: '/copias'}),
    casca_copia_guardar_destino: () => '/copias',
    casca_copia_preparar: (/** @type {any} */ a) => ({planId: a.planId, snapshotId: a.versaoId, replaced: [], created: [], materials: []}),
    casca_copia_confirmar_restauracao: () => true,
    casca_copia_aplicar: () => { aplicadas += 1; return {applied: true, restoreWarnings: []}; },
  });
  /** @type {boolean[]} */
  const avisos = [];
  principal.g.addEventListener('desk-restauro-espera', (/** @type {any} */ e) => { avisos.push(e.detail.esperando); });
  const {desk} = principal.g;
  const plano = await mesa.esperar(desk.backupRestorePreview('v1'));
  let fim = false;
  const aplicada = desk.backupRestoreApply(plano.planId, {}).finally(() => { fim = true; });
  aplicada.catch(() => {});
  await mesa.relogio.andar(5000);
  assert.equal(fim, false, 'a restauração espera');
  assert.equal(aplicadas, 0, 'nada é restaurado com a resposta em curso');
  assert.deepEqual(avisos, [true], 'a tela é avisada da espera uma vez');
  assert.ok(solto.texto()[1].startsWith(inicio));

  mesa.tutor.terminar(vez);
  await mesa.esperar(aplicada);
  assert.equal(aplicadas, 1);
  assert.deepEqual(avisos, [true, false]);
});
