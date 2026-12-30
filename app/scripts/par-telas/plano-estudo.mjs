// @ts-check
/* Tela: Plano de estudo (#study-plan-menu) sobre o Caderno de revisão —
   recaptura sem semente B.7 (preset plano-congelado + recaptura: 3 tarefas
   feitas sem `· agora`, notas e prova sem B.7, 2 para hoje/4 no Caderno).
   Escopo: #study-plan-menu (gatilho + popover). */
import {escopoId} from '../par-estrutural.mjs';
import {OPCOES_PLANO_RECAPTURA, abrirCadernoFiel, abrirPlanoFiel, validarPlanoEstudo} from './plano-apoio.mjs';
import {congelarDataFiel} from './tutor-apoio.mjs';

export default {
  id: 'plano-estudo',
  nome: 'Plano de estudo (#study-plan-menu) com tarefas feitas, notas e prova sem B.7',
  estado: 'plano-congelado',
  opcoesEstado: OPCOES_PLANO_RECAPTURA,
  escopo: escopoId('study-plan-menu'),
  fiel: async ({cdp, aguardar}) => {
    /* O bloco de ofertas da prova (Montar plano/Pedir simulado/Rodada sem
       dicas) só existe quando `examOfferDays` vê a prova entre hoje e +14
       dias (1.5.3 `desk/src/study/study-plan-view.mjs:171,191-203` e
       `study-plan.mjs:241-246`); sem congelar `new Date()` a prova de +3 dias
       do instante congelado já nasce vencida no dia real da captura. */
    await congelarDataFiel(cdp);
    await abrirCadernoFiel(cdp);
    await abrirPlanoFiel(cdp);
    await aguardar(800);
  },
  porte: {
    /* Abas medidas no par congelado do Plano (janela 1100×700, barra de
       título de 32 px): Caderno em [228,0,101,43] -> centro (278,54) da
       janela; o texto "Plano" do gatilho em [561,12,36,19] -> centro (579,54). */
    ops: [
      'activate', 'click', '0.253', '0.076', 'wait', '1500', 'wait', '1500',
      'click', '0.526', '0.076', 'wait', '1800',
    ],
  },
  validar: validarPlanoEstudo,
};
