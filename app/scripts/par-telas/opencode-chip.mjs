// @ts-check
/* Tela: Host OpenCode — estado `connect` assentado, com o chip do composer
   (#model-indicator) no modelo grátis do serve fake ("DeepSeek V4.1 Flash
   Free") e o popover fechado. Estado travado `opencode-host` (sem semente
   B.7): matéria sem PDF, plano vazio, sem review/agenda e study-stats fresco;
   os dois lados sobem o fake no lugar do opencode real. Escopo: o próprio
   chip (#model-indicator), desk/index.html:187. */
import {ESTADO_OPENCODE_HOST} from '../semente-estado-travado.mjs';
import {escopoId} from '../par-estrutural.mjs';
import {OPCOES_OPENCODE_HOST, esperarChipFiel, validarChip} from './opencode-apoio.mjs';

export default {
  id: 'opencode-chip',
  nome: 'Host OpenCode — connect assentado com o chip (#model-indicator) no modelo do serve fake',
  estado: ESTADO_OPENCODE_HOST,
  opcoesEstado: OPCOES_OPENCODE_HOST,
  escopo: escopoId('model-indicator'),
  fiel: async ({cdp, aguardar}) => {
    await esperarChipFiel(cdp);
    await cdp.esperar('popover de modelos fechado no estado chip',
      `(() => { const pop = document.querySelector('#model-pop'); return !pop || pop.hidden; })()`, 15000);
    await aguardar(800);
  },
  porte: {
    ops: [
      'activate', 'wait', '2000', 'wait', '2000',
    ],
  },
  validar: validarChip,
};
