// @ts-check
/* Tela: Host OpenCode — Configurações → Pastas e programas com o painel de
   provedores (#cfg-opencode-providers) do serve fake: os curados ChatGPT/OpenAI
   e Grok/xAI (desk/src/opencode-providers-state.mjs:19-21) com o status do fake
   default (sem conexões: "Não conectado", :96), lista role=list
   (desk/src/opencode-providers.mjs:403) e "Entrar com uma conta" (:393,397).
   Estado travado `opencode-host` (sem B.7). Escopo: o painel
   #cfg-opencode-providers (desk/index.html:604,634).
   Aba "Pastas e programas": 6ª da navegação (materias, leitores, abas, mesa,
   avisos, pastas — core/settingsview.bend:39-40); ⌘, abre Configurações
   (gesto de leitores.mjs) e a fração (0.10, 0.5486) é o centro da 6ª aba na
   janela 1100×700 (a 2ª aba medida em leitores.mjs é 0.1305, 0.3086; cada
   linha tem 40 px + 2 px de vão sobre a barra de título de ~32 px). */
import {ESTADO_OPENCODE_HOST} from '../semente-estado-travado.mjs';
import {escopoId} from '../par-estrutural.mjs';
import {OPCOES_OPENCODE_HOST, abrirProvedoresFiel, validarProvedores} from './opencode-apoio.mjs';

export default {
  id: 'opencode-provedores',
  nome: 'Host OpenCode — Configurações › Pastas e programas com a lista de provedores (#cfg-opencode-providers) do fake',
  estado: ESTADO_OPENCODE_HOST,
  opcoesEstado: OPCOES_OPENCODE_HOST,
  escopo: escopoId('cfg-opencode-providers'),
  fiel: async ({cdp, aguardar}) => {
    await abrirProvedoresFiel(cdp, aguardar);
  },
  porte: {
    ops: [
      'activate', 'cmd', '43', 'wait', '1800',
      'click', '0.10', '0.5486', 'wait', '2000',
      'wait', '2000',
    ],
  },
  validar: validarProvedores,
};
