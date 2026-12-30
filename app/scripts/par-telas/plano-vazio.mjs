// @ts-check
/* Tela: Plano de estudo vazio puro (#study-plan-menu) — preset
   plano-congelado-vazio + recaptura (sem tarefas, notas nem provas; o
   convite .study-plan-empty "Escreva o que você vai estudar agora." aparece
   no lugar das tarefas). Escopo: #study-plan-menu. */
import {escopoId} from '../par-estrutural.mjs';
import {OPCOES_PLANO_RECAPTURA, abrirCadernoFiel, abrirPlanoVazioFiel, validarPlanoVazio} from './plano-apoio.mjs';

export default {
  id: 'plano-vazio',
  nome: 'Plano de estudo vazio puro (#study-plan-menu) com o convite .study-plan-empty',
  estado: 'plano-congelado-vazio',
  opcoesEstado: OPCOES_PLANO_RECAPTURA,
  escopo: escopoId('study-plan-menu'),
  fiel: async ({cdp, aguardar}) => {
    await abrirCadernoFiel(cdp);
    await abrirPlanoVazioFiel(cdp);
    await aguardar(800);
  },
  porte: {
    /* Mesmas frações medidas da tela plano-estudo (Caderno e gatilho "Plano"). */
    ops: [
      'activate', 'click', '0.253', '0.076', 'wait', '1500', 'wait', '1500',
      'click', '0.526', '0.076', 'wait', '1800',
    ],
  },
  validar: validarPlanoVazio,
};
