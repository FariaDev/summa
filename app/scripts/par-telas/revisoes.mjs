// @ts-check
/* Tela: Caderno de revisão (visão geral/hoje/revisões agendadas) —
   #review-bar + #review-view com 2 para hoje · 4 no Caderno, o cartão de hoje
   ("Para hoje", 1 de 2, Como foi?) e "Todos os itens" (Vence hoje/Próximos),
   semente sem B.7 (plano-congelado + recaptura). */
import {OPCOES_PLANO_RECAPTURA, abrirCadernoFiel, escopoRevisoes, validarRevisoes} from './plano-apoio.mjs';

export default {
  id: 'revisoes',
  nome: 'Caderno de revisão: visão geral/hoje e revisões agendadas (2 para hoje · 4 no Caderno)',
  estado: 'plano-congelado',
  opcoesEstado: OPCOES_PLANO_RECAPTURA,
  escopo: escopoRevisoes(),
  fiel: async ({cdp, aguardar}) => {
    await abrirCadernoFiel(cdp);
    await aguardar(800);
  },
  porte: {
    /* Aba Caderno em [228,0,101,43] da viewport 1100×668 -> centro (278,54)
       da janela 1100×700 com barra de título de 32 px. */
    ops: [
      'activate', 'click', '0.253', '0.076', 'wait', '1500', 'wait', '1500',
    ],
  },
  validar: validarRevisoes,
};
