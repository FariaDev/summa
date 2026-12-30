// @ts-check
/* Tela: rodada sem dicas travada (B.11 fatia 10) — #exam-round pintado pelo
   boot com a fase Tentando semeada nos dois layouts, status "Sem dicas até
   você entregar", ação Gerar simulado e Sair da rodada; a linha do Contexto
   (#context-summary) repete a recusa. Estado mesa-limpa + semRevisao + estudo
   + rodada, sem Plano · agora/Caderno 1/Simulado B.7. Escopo: #exam-round. */
import {escopoId} from '../par-estrutural.mjs';
import {OPCOES_RODADA_TRAVADA, esperarRodadaTravadaFiel, validarRodadaTravada} from './sidechat-apoio.mjs';

export default {
  id: 'rodada-travada',
  nome: 'Rodada sem dicas travada (#exam-round em Tentando): recusa e saída',
  estado: 'mesa-limpa',
  opcoesEstado: OPCOES_RODADA_TRAVADA,
  escopo: escopoId('exam-round'),
  fiel: async ({cdp, aguardar}) => {
    await esperarRodadaTravadaFiel(cdp);
    await aguardar(800);
  },
  porte: {ops: []},
  validar: validarRodadaTravada,
};
