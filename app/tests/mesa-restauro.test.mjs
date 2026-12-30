// @ts-check
/* Restaurar um backup com outra gravação do estado no meio, na Mesa inteira em
   memória. O caso falhava antes do conserto. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {criarMesaSimulada, criarTela} from './apoio-mesa-simulada.mjs';

test('mover a janela do chat lateral durante a restauração não desfaz o backup', async () => {
  const mesa = criarMesaSimulada();
  const janela = await mesa.abrirJanela();
  const {desk} = janela.g;
  await mesa.esperar(criarTela(mesa, janela).abrir());
  await mesa.esperar(desk.save({draft: '', theme: 'light', study: {}, pdfs: []}));
  const doBackup = {...JSON.parse(mesa.disco.estadoJson || '{}'), theme: 'dark'};
  Object.assign(mesa.extras, {
    casca_copia_config_ler: () => ({destination: '/copias'}),
    casca_copia_guardar_destino: () => '/copias',
    casca_copia_preparar: (/** @type {any} */ a) => ({planId: a.planId, snapshotId: a.versaoId, replaced: ['estado.json'], created: [], materials: []}),
    casca_copia_confirmar_restauracao: () => true,
    casca_copia_aplicar: async () => {
      mesa.disco.estadoJson = JSON.stringify(doBackup);
      await mesa.passar('resto da restauração');
      return {applied: true, restoreWarnings: []};
    },
  });
  const plano = await mesa.esperar(desk.backupRestorePreview('v1'));
  mesa.segurar('resto da restauração');
  const aplicada = desk.backupRestoreApply(plano.planId, {});
  await mesa.relogio.andar(20);
  mesa.emitir('casca-sidechat-limites', {x: 10, y: 10, width: 400, height: 500});
  const topo = desk.sidechatAlwaysOnTop(true);
  await mesa.relogio.andar(700);
  mesa.soltar('resto da restauração');
  await mesa.esperar(topo);
  const {data} = await mesa.esperar(aplicada);
  assert.equal(data.state.theme, 'dark');
  assert.equal(JSON.parse(mesa.disco.estadoJson || '{}').theme, 'dark');
});
