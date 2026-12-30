// @ts-check
/* Tela 7: #tutor-state com a conversa vazia (p.chat-empty "Pergunte aqui.").
   Semente mesa-limpa + semRevisao + estudo + sidechat + bounds 1190×763 (sem
   Plano · agora/Caderno 1/Simulado B.7); o tutor fake dos dois lados fica
   online e a sessão sintética não tem mensagens. Escopo: #tutor-state. */
import {escopoId} from '../par-estrutural.mjs';
import {OPCOES_TUTOR_ESTADO, congelarDataFiel, esperarEstadoVazioFiel} from './tutor-apoio.mjs';
import {validarEstadoVazioTutor} from './tutor-validar.mjs';

export default {
  id: 'tutor-state',
  nome: '#tutor-state com a conversa vazia (ligado, sem semente B.7)',
  estado: 'mesa-limpa',
  opcoesEstado: OPCOES_TUTOR_ESTADO,
  escopo: escopoId('tutor-state'),
  fiel: async ({cdp, aguardar}) => {
    await congelarDataFiel(cdp);
    await esperarEstadoVazioFiel(cdp);
    await aguardar(800);
  },
  porte: {ops: []},
  validar: validarEstadoVazioTutor,
};
