// @ts-check
/* Tela: Tutor real desligado (#chat) depois do gesto de foco no composer — o
   primeiro foco em #composer-field chama connect() (main.mjs:629-631), que
   recusa com "O OpenCode não está instalado." (err.opencode.notFound) e pinta
   #tutor-state em erro com os 3 botões (instalar, log, configurações do
   tutor), sem #connect. Mesma semente mesa-limpa + OPCOES_TUTOR_DESLIGADO +
   ambiente desligado; connect rejeita antes de gravar estado em disco. */
import {clicarSeletorFiel, escopoId} from '../par-estrutural.mjs';
import {
  AMBIENTE_DESLIGADO_FIEL, AMBIENTE_DESLIGADO_PORTE, FRACAO_COMPOSER, OPCOES_TUTOR_DESLIGADO,
  congelarDataFiel, esperarDesligadoFiel, esperarErroOpenCodeFiel,
} from './tutor-apoio.mjs';
import {validarErroOpenCodeAusente} from './tutor-validar.mjs';

export default {
  id: 'tutor-desligado-foco',
  nome: 'Tutor real desligado (#chat) após foco no composer: erro do OpenCode ausente com 3 botões',
  estado: 'mesa-limpa',
  opcoesEstado: OPCOES_TUTOR_DESLIGADO,
  ambienteFiel: AMBIENTE_DESLIGADO_FIEL,
  ambientePorte: AMBIENTE_DESLIGADO_PORTE,
  escopo: escopoId('chat'),
  fiel: async ({cdp, aguardar}) => {
    await congelarDataFiel(cdp);
    await esperarDesligadoFiel(cdp);
    await clicarSeletorFiel(cdp, '#composer-field');
    await esperarErroOpenCodeFiel(cdp);
    await aguardar(800);
  },
  porte: {
    /* Centro de #composer-field no estado desligado: (0.8378, 0.7942) na
       janela 1190×763 (medição/convenção em tutor-apoio.mjs). */
    ops: ['activate', 'click', FRACAO_COMPOSER.x, FRACAO_COMPOSER.y, 'wait', '1500'],
  },
  validar: validarErroOpenCodeAusente,
};
