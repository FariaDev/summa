// @ts-check
/* Tela: Backup → Restaurar → Prévia da restauração (.mesa-bkp-preview) aberta
   no snapshot mais recente do destino sintético (lista, resumo, materiais da
   versão com "Usar as cópias restauradas", detalhes e "Restaurar agora").
   Mesmo estado nos dois lados: caderno-vazio (sem semente B.7) + backupPrevia. */
import {escopoId} from '../par-estrutural.mjs';
import {
  OPCOES_BACKUP_PREVIA, PRECISA_DESTINO_BACKUP, abrirBackupNaAbaRestaurarFiel,
  abrirPreviaRestauracaoFiel, validarBackupPrevia,
} from './backup-apoio.mjs';

export default {
  id: 'backup-previa',
  nome: 'Backup → Restaurar → Prévia da restauração (.mesa-bkp-preview, com materiais e "Usar as cópias restauradas")',
  estado: 'caderno-vazio',
  opcoesEstado: OPCOES_BACKUP_PREVIA,
  precisaDestinoBackup: PRECISA_DESTINO_BACKUP,
  escopo: escopoId('mesa-backup-panel'),
  fiel: async ({cdp, aguardar}) => {
    await abrirBackupNaAbaRestaurarFiel(cdp);
    await abrirPreviaRestauracaoFiel(cdp);
    await aguardar(800);
  },
  porte: {
    /* Abre Estudar → Backup, clica a aba Restaurar (recalibrada para o
       diálogo do porte depois do corte Git: conteúdo 393, diálogo 532, topo
       100 na janela 1100×700, nav em 170; centro de Restaurar em
       (0.2582, 0.3100)) e depois Prévia na lista. Se o WebKit medir outro
       retângulo, ajustar só porte.ops. */
    ops: [
      'activate', 'click', '0.7745', '0.0771', 'wait', '1500',
      'click', '0.6873', '0.2857', 'wait', '1800',
      'click', '0.2582', '0.3100', 'wait', '1800',
      'click', '0.7675', '0.5532', 'wait', '1800',
    ],
  },
  validar: validarBackupPrevia,
};
