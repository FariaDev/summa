// @ts-check
/* Par Caderno/composer: a bandeja guardada (pending) chaveia pela sessão
   da conversa. No boot, o `pendingInit` lia com o descritor inicial da
   B.3 ANTES de o connect adotar a sessão corrente da loja
   (hoje `session`/`courseStates` + descritor): o cartão de caderno gravado pelo `traySave`
   pós-connect (caminho do descritor) nunca voltava na reabertura.
   A correção adota a sessão corrente da loja antes de ler o pending.
   O invoke do Tauri é fakeado pelo __TAURI_INTERNALS__ (harness r12). */
import test from 'node:test';
import assert from 'node:assert/strict';

const U_SESSAO = 'abababab-abab-4bab-8bab-abababababab';
const CAMINHO_SESSAO = `/tmp/casca-caderno-par/conversations/opencode-${U_SESSAO}.json`;
const ESTADO = {
  courseId: 'curso-b1', activeCourseId: 'curso-b1', session: CAMINHO_SESSAO,
  courseStates: {'curso-b1': {session: CAMINHO_SESSAO, sessions: [
    {path: CAMINHO_SESSAO, started: 1700000000000, preview: ''},
  ]}},
};
const DESCRITOR = JSON.stringify({
  schemaVersion: 1, engine: 'opencode', id: U_SESSAO, nativeSessionId: 'ses_local_1',
  nativeEstablished: true, courseId: 'curso-b1', started: 1700000000000, preview: '', messages: [],
});
const CADERNO = {caminho: '/tmp/caderno-sintetico.xopp', pagina: 2, nome: 'Caderno sintético', thumb: ''};

/** @type {string[]} sessões pedidas ao casca_pending_ler, em ordem */
const sessoesLidas = [];

globalThis.window = globalThis;
globalThis.location = {search: '', href: 'tauri://localhost/casca.html'};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    switch (comando) {
      case 'casca_config':
        return {dir: '/tmp/casca-caderno-par', estadoJson: JSON.stringify(ESTADO), platform: 'darwin', tutorFake: true};
      case 'casca_gravar_estado':
        return undefined;
      case 'casca_conversa_ler':
        return String(args?.nome || '') === `opencode-${U_SESSAO}.json` ? DESCRITOR : null;
      case 'casca_conversa_turno_ler':
        return null;
      case 'casca_estudo_ler':
        return null;
      case 'casca_pending_ler': {
        sessoesLidas.push(String(args?.sessao || ''));
        const achado = args?.sessao === CAMINHO_SESSAO;
        return {items: [], attachments: [], notebooks: achado ? [CADERNO] : []};
      }
      case 'casca_xopp_canonico':
      case 'casca_caminho_real':
        return args?.caminho;
      default:
        return undefined;
    }
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

test('pendingInit: lê a bandeja pela sessão corrente da loja e o caderno volta', async () => {
  const dados = await desk.init();
  assert.equal(sessoesLidas[0], CAMINHO_SESSAO,
    'a primeira leitura do pending usa a sessão corrente do estado (caminho do descritor), não o descritor inicial');
  assert.deepEqual(dados.pending?.notebooks, [CADERNO]);
});
