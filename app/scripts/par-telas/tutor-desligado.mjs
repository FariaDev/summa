// @ts-check
/* Tela: Tutor real desligado (#chat) — sem binário opencode no fiel e no porte
   (`AMBIENTE_DESLIGADO_FIEL`/`AMBIENTE_DESLIGADO_PORTE`): convite "O tutor está
   desligado." + "Chamar o tutor", composer-hint offline e chip "Tutor
   desligado". Semente mesa-limpa + semRevisao + estudo vazio + bounds 1190×763. */
import {escopoId} from '../par-estrutural.mjs';
import {
  AMBIENTE_DESLIGADO_FIEL, AMBIENTE_DESLIGADO_PORTE, OPCOES_TUTOR_DESLIGADO,
  congelarDataFiel, esperarDesligadoFiel,
} from './tutor-apoio.mjs';
import {validarDesligado} from './tutor-validar.mjs';

export default {
  id: 'tutor-desligado',
  nome: 'Tutor real desligado (#chat): convite, composer-hint e chip desligado',
  estado: 'mesa-limpa',
  opcoesEstado: OPCOES_TUTOR_DESLIGADO,
  ambienteFiel: AMBIENTE_DESLIGADO_FIEL,
  ambientePorte: AMBIENTE_DESLIGADO_PORTE,
  escopo: escopoId('chat'),
  fiel: async ({cdp, aguardar}) => {
    await congelarDataFiel(cdp);
    await esperarDesligadoFiel(cdp);
    await aguardar(800);
  },
  porte: {ops: []},
  validar: validarDesligado,
};
