// @ts-check
/* Tela: Tutor real com um turno liquidado/streaming na mesa (#chat) — a
   conversa principal semeada já tem o turno sintético (pergunta + resposta
   `resposta-markdown.md`: título, KaTeX inline/bloco, lista, código inline e
   cercado) que `showHistory` desenha no boot/connect; chip ligado e composer
   vazio. Semente mesa-limpa + semRevisao + estudo + sidechat + historico,
   bounds 1190×763, sem semente B.7. */
import {escopoId} from '../par-estrutural.mjs';
import {OPCOES_TUTOR_MESA, congelarDataFiel, esperarMensagensMesaFiel} from './tutor-apoio.mjs';
import {validarMesa} from './tutor-validar.mjs';

export default {
  id: 'tutor-mesa',
  nome: 'Tutor real com turno liquidado/streaming na mesa (#chat): resposta markdown KaTeX/código',
  estado: 'mesa-limpa',
  opcoesEstado: OPCOES_TUTOR_MESA,
  escopo: escopoId('chat'),
  fiel: async ({cdp, aguardar}) => {
    await congelarDataFiel(cdp);
    await esperarMensagensMesaFiel(cdp);
    await aguardar(800);
  },
  porte: {ops: []},
  validar: validarMesa,
};
