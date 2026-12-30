// @ts-check
/* Tela: Backup → aba Compartilhar (#mesa-backup-panel, seção Compartilhar):
   matéria ativa, pasta de exportação, "Incluir sessões no pacote" e os botões
   "Exportar matéria…"/"Importar arquivo…" com a prévia de importação oculta.
   A ação em si (confirmação/pickers nativos e escrita do pacote fora do
   runtime) não cabe neste runner de gesto único + hash travado — ver
   RESULTADO-CADERNO-RECAPTURA.md. Mesmo estado dos irmãos: caderno-vazio (sem
   semente B.7) + backupPrevia. Escopo: #mesa-backup-panel. */
import {escopoId} from '../par-estrutural.mjs';
import {
  OPCOES_BACKUP_PREVIA, PRECISA_DESTINO_BACKUP, abrirBackupNaAbaCompartilharFiel, validarBackupCompartilhar,
} from './backup-apoio.mjs';

export default {
  id: 'backup-compartilhar',
  nome: 'Backup → Compartilhar: matéria ativa, pasta de exportação, exportar/importar',
  estado: 'caderno-vazio',
  opcoesEstado: OPCOES_BACKUP_PREVIA,
  precisaDestinoBackup: PRECISA_DESTINO_BACKUP,
  escopo: escopoId('mesa-backup-panel'),
  fiel: async ({cdp, aguardar}) => {
    await abrirBackupNaAbaCompartilharFiel(cdp);
    await aguardar(800);
  },
  porte: {
    /* Abre Estudar → Backup e clica a aba Compartilhar do diálogo. Geometria
       derivada do desenho medido em
       capturas-recaptura-isolada/fiel-backup-claro-estrutura.json (diálogo
       720, nav 148×30, barra de título 32 px, viewport 1100×668): no porte a
       seção Git foi cortada (label 24 + gap 12) e o status da semente
       backupPrevia tem 2 linhas (+18) → conteúdo 393, diálogo 532, topo 100,
       nav em 170; centro de Compartilhar (284, 249) = (0.2582, 0.3557).
       Se o WebKit medir outro retângulo, ajustar só porte.ops. */
    ops: [
      'activate', 'click', '0.7745', '0.0771', 'wait', '1500',
      'click', '0.6873', '0.2857', 'wait', '1800',
      'click', '0.2582', '0.3557', 'wait', '1800',
    ],
  },
  validar: validarBackupCompartilhar,
};
