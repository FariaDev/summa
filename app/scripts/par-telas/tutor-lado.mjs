// @ts-check
/* Tela: Tutor real com um turno liquidado/streaming no chat lateral (#sidechat)
   — lateral anexado aberto pelo alternador, conversa entregue da semente com a
   resposta `resposta-markdown.md` (KaTeX/código), chip OpenCode e composer do
   lateral. Semente mesa-limpa + semRevisao + estudo + sidechat + lateral,
   bounds 1190×763, sem semente B.7. */
import {escopoId} from '../par-estrutural.mjs';
import {OPCOES_TUTOR_LADO, congelarDataFiel} from './tutor-apoio.mjs';
import {validarLado} from './tutor-validar.mjs';
import {abrirLateralFiel} from './sidechat-apoio.mjs';

export default {
  id: 'tutor-lado',
  nome: 'Tutor real com turno liquidado/streaming no chat lateral (#sidechat): resposta markdown KaTeX/código',
  estado: 'mesa-limpa',
  opcoesEstado: OPCOES_TUTOR_LADO,
  escopo: escopoId('sidechat'),
  fiel: async ({cdp, aguardar}) => {
    await congelarDataFiel(cdp);
    await abrirLateralFiel(cdp);
    await cdp.esperar('resposta markdown no lateral', `(() => {
      const mensagens = document.querySelector('#sidechat-messages');
      return !!mensagens && (mensagens.textContent || '').includes('Limite de uma função');
    })()`, 20000);
    await aguardar(800);
  },
  porte: {
    /* Alternador #sidechat-toggle medido em [1092,50,28,28] na viewport de
       1190×731; janela 1190×763 com barra de título de 32 px → centro em
       (1106, 96) da janela. */
    ops: [
      'activate', 'click', '0.9294', '0.1258', 'wait', '2000',
    ],
  },
  validar: validarLado,
};
