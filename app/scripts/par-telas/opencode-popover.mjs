// @ts-check
/* Tela: Host OpenCode — popover do modelo (#model-pop) aberto pelo clique real
   no chip (#model-indicator, detail=1: a busca não ganha anel de foco — só
   `event.detail === 0` foca, desk/src/model-picker-surface.mjs:200-202), busca
   vazia e o catálogo do serve fake (Automático + 3 modelos + a selecionada em
   Recentes). Estado travado `opencode-host` (sem B.7). Escopo: #model-pop
   (desk/index.html:204-207).
   Fração do chip na janela 1100×700 do estado travado medida na fatia
   opencode-popover-rolagem r2 (`0.9132, 0.9143`; RESULTADO-OPENCODE-POPOVER-ROLAGEM),
   a mesma do gesto real que abre o popover.
   Catálogo grande: `FAKE_OPENCODE_MANY_MODELS=80` (env já lida pelo serve fake
   em `modelsFromEnv`, testes-fakes/fake-opencode.mjs) nos dois lados, para a
   lista rolar e as linhas fora da vista entrarem no despejo como no par de
   origem (o fake default tem só 3 modelos). */
import {ESTADO_OPENCODE_HOST} from '../semente-estado-travado.mjs';
import {escopoId} from '../par-estrutural.mjs';
import {OPCOES_OPENCODE_HOST, abrirPopoverFiel, validarPopover} from './opencode-apoio.mjs';

export default {
  id: 'opencode-popover',
  nome: 'Host OpenCode — popover de modelos (#model-pop) aberto com busca vazia e o catálogo do fake',
  estado: ESTADO_OPENCODE_HOST,
  opcoesEstado: OPCOES_OPENCODE_HOST,
  ambienteFiel: {FAKE_OPENCODE_MANY_MODELS: '80'},
  ambientePorte: {FAKE_OPENCODE_MANY_MODELS: '80'},
  escopo: escopoId('model-pop'),
  fiel: async ({cdp, aguardar}) => {
    await abrirPopoverFiel(cdp, aguardar);
  },
  porte: {
    ops: [
      'activate', 'wait', '2000',
      'click', '0.9132', '0.9143', 'wait', '2000',
      'wait', '2000',
    ],
  },
  validar: (linhas, opcoes) => validarPopover(linhas, opcoes, {minOpcoes: 60, textosExtras: ['Modelo caseiro']}),
};
