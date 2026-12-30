// @ts-check
/* Tela: chat lateral anexado (B.11 fatia 5) com a conversa entregue da semente
   (pergunta/resposta sintéticas no descritor nativo), chip OpenCode no
   cabeçalho e composer. Estado mesa-limpa sem B.7: sem Plano · agora, sem
   selo do Caderno e sem Simulado B.7. Escopo: #sidechat. */
import {escopoId} from '../par-estrutural.mjs';
import {OPCOES_SIDECHAT_LATERAL, abrirLateralFiel, validarSidechatLateral} from './sidechat-apoio.mjs';

export default {
  id: 'sidechat-lateral',
  nome: 'Chat lateral anexado (B.11 f5): conversa entregue, chip OpenCode e composer',
  estado: 'mesa-limpa',
  opcoesEstado: OPCOES_SIDECHAT_LATERAL,
  escopo: escopoId('sidechat'),
  fiel: async ({cdp, aguardar}) => {
    await abrirLateralFiel(cdp);
    await aguardar(800);
  },
  porte: {
    /* Alternador #sidechat-toggle medido em [1092,50,28,28] na viewport de
       1190×731; janela 1190×763 com barra de título de 32 px → centro em
       (1106, 96) da janela. Ajustar só se o WebKit medir outro retângulo. */
    ops: [
      'activate', 'click', '0.9294', '0.1258', 'wait', '2000',
    ],
  },
  validar: validarSidechatLateral,
};
