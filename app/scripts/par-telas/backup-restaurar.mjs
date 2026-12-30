// @ts-check
/* Tela: Backup → aba Restaurar (#mesa-backup-panel) com a lista de versões do
   destino sintético semeado (dois snapshots válidos) e a caixa de prévia
   ainda oculta. Mesmo estado nos dois lados: caderno-vazio (sem semente B.7)
   + backupPrevia. */
import {escopoId} from '../par-estrutural.mjs';
import {
  OPCOES_BACKUP_PREVIA, PRECISA_DESTINO_BACKUP, abrirBackupNaAbaRestaurarFiel, validarBackupRestaurar,
} from './backup-apoio.mjs';

export default {
  id: 'backup-restaurar',
  nome: 'Backup → Restaurar (#mesa-backup-panel): lista de versões do destino sintético',
  estado: 'caderno-vazio',
  opcoesEstado: OPCOES_BACKUP_PREVIA,
  precisaDestinoBackup: PRECISA_DESTINO_BACKUP,
  escopo: escopoId('mesa-backup-panel'),
  fiel: async ({cdp, aguardar}) => {
    await abrirBackupNaAbaRestaurarFiel(cdp);
    await aguardar(800);
  },
  porte: {
    /* Abre Estudar → Backup e clica a aba Restaurar. A fração da aba foi
       recalibrada para o diálogo do porte depois do corte Git (label 24 +
       gap 12 removidos): conteúdo 393, diálogo 532, topo 100 na janela
       1100×700, nav em 170; centro de Restaurar (284, 217) = (0.2582, 0.3100).
       Se o WebKit medir outro retângulo, ajustar só porte.ops. */
    ops: [
      'activate', 'click', '0.7745', '0.0771', 'wait', '1500',
      'click', '0.6873', '0.2857', 'wait', '1800',
      'click', '0.2582', '0.3100', 'wait', '1800',
    ],
  },
  validar: validarBackupRestaurar,
};
