// @ts-check
/* Tela 3: painel Backup (#mesa-backup-panel) na aba Backup (cabeçalho,
   campos, status) — recaptura sem semente B.7 (item 2 do plano-14): mesmo
   estado das abas Restaurar/Prévia/Compartilhar, caderno-vazio + backupPrevia
   (mesa-backup.json/config locais, plano vazio, sem review/agenda/Caderno 1/
   Simulado B.7, study-stats vazio congelado), com destino e lista de versões
   no destino sintético compartilhado. O porte pós-corte Git não tem os
   controles de Git; a fiel 1.5.3 ainda emite o checkbox "Versionar no Git". */
import {clicarSeletorFiel, escopoId} from '../par-estrutural.mjs';
import {
  OPCOES_BACKUP_PREVIA, PRECISA_DESTINO_BACKUP, SNAPSHOT_RECENTE_BACKUP, validarBackupBase,
} from './backup-apoio.mjs';
import {congelarDataFiel} from './tutor-apoio.mjs';

export default {
  id: 'backup',
  nome: 'Backup (#mesa-backup-panel): aba Backup com destino, campos e última versão da semente',
  estado: 'caderno-vazio',
  opcoesEstado: OPCOES_BACKUP_PREVIA,
  precisaDestinoBackup: PRECISA_DESTINO_BACKUP,
  escopo: escopoId('mesa-backup-panel'),
  /* Isenção única do comparador estrutural (Duet 19/12 09:2x): o corte Git
     do Lucas (18/12; PARIDADE.md item 2 / RESULTADO-CORTE-GIT-BACKUP.md)
     removeu do porte só o rótulo "Versionar no Git" e o checkbox
     #mesa-bkp-git; a fiel 1.5.3 ainda os emite. Nada mais é isento. */
  isencaoComparadorFiel: [
    {tag: 'label', texto: 'Versionar no Git'},
    {tag: 'input', id: 'mesa-bkp-git'},
  ],
  fiel: async ({cdp, aguardar}) => {
    /* `formatWhen` usa `new Date()` (desk/src/backup-panel.mjs:63); congela
       a data da fiel no mesmo instante do relógio de prova do porte. */
    await congelarDataFiel(cdp);
    await clicarSeletorFiel(cdp, '#study-menu .nav-trigger');
    await cdp.esperar('menu Estudar aberto',
      `document.querySelector('#study-menu')?.classList.contains('open') === true`, 5000);
    const clicou = await cdp.avaliar(`(() => {
      const b = [...document.querySelectorAll('#study-menu .nav-pop button')]
        .find((el) => (el.textContent || '').trim() === 'Backup' && !!(el.offsetWidth || el.offsetHeight));
      if (!b) return false;
      b.click();
      return true;
    })()`);
    if (!clicou) {
      throw new Error('tela backup: item Backup do menu Estudar (recebido: ausente; esperado botão visível "Backup" em #study-menu .nav-pop)');
    }
    await cdp.esperar('painel Backup aberto',
      `document.querySelector('#mesa-backup-panel')?.open === true`, 15000);
    await cdp.esperar('destino do Backup carregado', `(() => {
      const dest = document.querySelector('#mesa-bkp-dest');
      return !!dest && (dest.value || '').length > 0;
    })()`, 15000);
    await cdp.esperar('última versão do Backup carregada', `(() => {
      const p = document.querySelector('#mesa-backup-panel');
      return !!p && (p.textContent || '').includes(${JSON.stringify(SNAPSHOT_RECENTE_BACKUP)})
        && !!p.querySelector('#mesa-bkp-intervalo');
    })()`, 15000);
    await clicarSeletorFiel(cdp, '.mesa-bkp-head h2');
    await aguardar(800);
  },
  porte: {
    ops: [
      'activate', 'click', '0.7745', '0.0771', 'wait', '1500',
      'click', '0.6873', '0.2857', 'wait', '1800',
      'click', '0.50', '0.162', 'wait', '1000',
    ],
  },
  validar: validarBackupBase,
};
