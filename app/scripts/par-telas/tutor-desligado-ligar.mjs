// @ts-check
/* Tela: Tutor real desligado (#chat) depois do gesto de Ligar — o clique em
   #connect chama connect() (tutor-state.mjs:25-36), que recusa com "O OpenCode
   não está instalado." (err.opencode.notFound) e pinta #tutor-state em erro
   com os 3 botões (instalar, log, configurações do tutor), sem #connect.
   Mesma semente mesa-limpa + OPCOES_TUTOR_DESLIGADO + ambiente desligado;
   connect rejeita antes de gravar estado em disco. */
import {clicarSeletorFiel, escopoId} from '../par-estrutural.mjs';
import {
  AMBIENTE_DESLIGADO_FIEL, AMBIENTE_DESLIGADO_PORTE, FRACAO_CONECTAR, OPCOES_TUTOR_DESLIGADO,
  congelarDataFiel, esperarDesligadoFiel, esperarErroOpenCodeFiel,
} from './tutor-apoio.mjs';
import {validarErroOpenCodeAusente} from './tutor-validar.mjs';

export default {
  id: 'tutor-desligado-ligar',
  nome: 'Tutor real desligado (#chat) após Ligar (#connect): erro do OpenCode ausente com 3 botões',
  estado: 'mesa-limpa',
  opcoesEstado: OPCOES_TUTOR_DESLIGADO,
  ambienteFiel: AMBIENTE_DESLIGADO_FIEL,
  ambientePorte: AMBIENTE_DESLIGADO_PORTE,
  escopo: escopoId('chat'),
  fiel: async ({cdp, aguardar}) => {
    await congelarDataFiel(cdp);
    await esperarDesligadoFiel(cdp);
    await clicarSeletorFiel(cdp, '#connect');
    await esperarErroOpenCodeFiel(cdp);
    await cdp.avaliar(`(() => {
      const ativo = document.activeElement;
      if (ativo && ativo.closest && ativo.closest('#tutor-state')) ativo.blur();
      return true;
    })()`);
    await aguardar(100);
  },
  porte: {
    /* Centro de #connect no estado desligado: (0.8361, 0.4705) na janela
       1190×763 (medição/convenção em tutor-apoio.mjs). */
    ops: ['activate', 'click', FRACAO_CONECTAR.x, FRACAO_CONECTAR.y, 'wait', '1500'],
  },
  validar: validarErroOpenCodeAusente,
};
