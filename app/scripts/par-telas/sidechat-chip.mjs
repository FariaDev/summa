// @ts-check
/* Tela: chat lateral anexado da B.11 fatia 8 — chip OpenCode no cabeçalho de
   ~400 px com a flag sempre-no-topo ligada na semente, pino ainda oculto
   (o pino e a janela solta mesa-sidechat ficam para o runner de duas janelas).
   Mesmo estado sem B.7 da fatia 5 (mesa-limpa + semRevisao + estudo/sidechat/
   lateral). Escopo: #sidechat. */
import {escopoId} from '../par-estrutural.mjs';
import {OPCOES_SIDECHAT_CHIP, abrirLateralFiel, validarSidechatChip} from './sidechat-apoio.mjs';

export default {
  id: 'sidechat-chip',
  nome: 'Chat lateral anexado (B.11 f8): chip OpenCode no cabeçalho, sem pino (anexado)',
  estado: 'mesa-limpa',
  opcoesEstado: OPCOES_SIDECHAT_CHIP,
  escopo: escopoId('sidechat'),
  fiel: async ({cdp, aguardar}) => {
    await abrirLateralFiel(cdp);
    await aguardar(800);
  },
  porte: {
    ops: [
      'activate', 'click', '0.9294', '0.1258', 'wait', '2000',
    ],
  },
  validar: validarSidechatChip,
};
