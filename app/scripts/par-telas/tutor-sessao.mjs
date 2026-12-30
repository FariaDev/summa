// @ts-check
/* Tela: Tutor real sessão/histórico (#chat) — a sessão principal tem o turno
   salvo (resposta `resposta-markdown.md`) e a lista "Sessões da matéria"
   (#conversations-pop) é aberta pelo título `#session-title`, listando duas
   sessões sintéticas (atual + anterior, started travado em −24 h). Semente
   mesa-limpa + semRevisao + estudo + sidechat + historico com `anterior`,
   bounds 1190×763, sem semente B.7. */
import {escopoId} from '../par-estrutural.mjs';
import {OPCOES_TUTOR_SESSAO, abrirSessoesFiel, congelarDataFiel} from './tutor-apoio.mjs';
import {validarSessao} from './tutor-validar.mjs';

export default {
  id: 'tutor-sessao',
  nome: 'Tutor real sessão/histórico (#chat): turno salvo e lista de sessões aberta com atual + anterior',
  estado: 'mesa-limpa',
  opcoesEstado: OPCOES_TUTOR_SESSAO,
  escopo: escopoId('chat'),
  fiel: async ({cdp, aguardar}) => {
    await congelarDataFiel(cdp);
    await abrirSessoesFiel(cdp);
    await aguardar(800);
  },
  porte: {
    /* #session-title medido em [812,52,274,24] na viewport 1190×731; janela
       1190×763 com barra de título de 32 px → centro (949, 96) = 0.7975,0.1258. */
    ops: [
      'activate', 'click', '0.7975', '0.1258', 'wait', '1500',
    ],
  },
  validar: validarSessao,
};
