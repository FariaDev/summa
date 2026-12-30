// @ts-check
/* Tela: Host OpenCode — Configurações → Pastas e programas com o painel de
   provedores (#cfg-opencode-providers) no estado "Conectado": os curados
   ChatGPT/OpenAI e Grok/xAI conectados por `connections` sintéticas semeadas
   no serve fake via `fake-seed.json`/`FAKE_OPENCODE_SEED` (sem token real;
   `type:'credential'` → `statusOf` connected em
   desk/src/opencode-providers-state.mjs:90-96,115-123 e `providerView` :216-223;
   texto "Conectado" em desk/src/locales/pt-BR.json:3300; linha conectada sem
   o botão "Entrar" em desk/src/opencode-providers.mjs:323-329). Estado travado
   `opencode-host` (sem B.7). Escopo: #cfg-opencode-providers
   (desk/index.html:604,634). */
import {ESTADO_OPENCODE_HOST} from '../semente-estado-travado.mjs';
import {escopoId} from '../par-estrutural.mjs';
import {OPCOES_OPENCODE_HOST, abrirProvedoresFiel, validarProvedoresConectado} from './opencode-apoio.mjs';

export const OPCOES_PROVEDORES_CONECTADO = Object.freeze({
  ...OPCOES_OPENCODE_HOST,
  conectados: Object.freeze(['openai', 'xai']),
});

export default {
  id: 'opencode-provedores-conectado',
  nome: 'Host OpenCode — Configurações › Pastas e programas com ChatGPT/OpenAI e Grok/xAI conectados (#cfg-opencode-providers) pela semente do fake',
  estado: ESTADO_OPENCODE_HOST,
  opcoesEstado: OPCOES_PROVEDORES_CONECTADO,
  escopo: escopoId('cfg-opencode-providers'),
  fiel: async ({cdp, aguardar}) => {
    await abrirProvedoresFiel(cdp, aguardar, {esperadoStatus: 'Conectado'});
  },
  porte: {
    ops: [
      'activate', 'cmd', '43', 'wait', '1800',
      'click', '0.10', '0.5486', 'wait', '2000',
      'wait', '2000',
    ],
  },
  validar: validarProvedoresConectado,
};
