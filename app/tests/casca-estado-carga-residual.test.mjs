// @ts-check
/* Resíduo de carga/save/restauro: o `save-state` fiel copia para
   `live.state` só os campos que o host conhece (`desk/desk-state-host.cjs:42`)
   e ignora o resto do snapshot do renderer (`courseId`, `courseName`,
   `session`, `ggbBase64`, `free`, `pdfModels`, `sidechat*`, campos
   desconhecidos). O porte mesclava o snapshot cru inteiro e deixava esses
   extras sobrescreverem o estado vivo. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';

const CURSO = 'curso-b1';
const WORKSPACE = {
  version: 2, id: 's1', title: 'Sessão livre', draft: '', nativePath: 'free-session:s1',
  materials: [], promotion: null, rev: 0,
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
};

/**
 * Sobe o shim real com invoke fake e devolve o `desk` e a última gravação.
 * @param {{sufixo: string, estado: Record<string, any>, config?: Record<string, any>, existentes?: string[]}} opcoes
 */
async function carregarCasca({sufixo, estado, config = {}, existentes = []}) {
  /** @type {any} */
  let estadoPersistido = null;
  const existentesSet = new Set(existentes);
  const dir = `/tmp/casca-estado-residual-${sufixo}`;
  /** @type {Map<string, string>} */
  const conversas = new Map();
  const nomeSessao = typeof estado.session === 'string' ? String(estado.session).split('/').pop() || '' : '';
  const uuidSessao = /^opencode-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/.exec(nomeSessao)?.[1];
  if (uuidSessao) {
    conversas.set(nomeSessao, JSON.stringify({
      schemaVersion: 1, engine: 'opencode', id: uuidSessao, nativeSessionId: null,
      nativeEstablished: false, courseId: String(estado.courseId || ''), started: 1700000000000, preview: '',
    }));
  }
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = {search: '', href: 'tauri://localhost/casca.html'};
  globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_config') {
        return {
          dir, medir: false, pdf: null, livre: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false,
          estadoJson: JSON.stringify(estado), ...config,
        };
      }
      if (comando === 'casca_conversa_ler') return conversas.get(String(args.nome || '')) ?? null;
      if (comando === 'casca_conversa_gravar') {
        conversas.set(String(args.nome || ''), String(args.texto || ''));
        return `${dir}/conversations/${String(args.nome || '')}`;
      }
      if (comando === 'casca_conversa_turno_ler') return null;
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_estudo_ler') return null;
      if (comando === 'casca_estudo_gravar') return null;
      if (comando === 'casca_estudo_quarentenar') return null;
      if (comando === 'casca_curso_notas_listar') return [];
      if (comando === 'casca_curso_pdfs_listar') return [];
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      if (comando === 'casca_stat_simples') {
        return existentesSet.has(args.caminho) ? {tamanho: 10, mtimeMs: 0, ehArquivo: true} : null;
      }
      if (comando === 'casca_gravar_estado') {
        estadoPersistido = JSON.parse(args.estadoJson);
        return null;
      }
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?estado-residual-${sufixo}`);
  const desk = globalThis.window.desk;
  const inicial = await desk.init();
  return {desk, inicial, estadoPersistido: () => estadoPersistido};
}

test('save-state ignora campos extras do snapshot e preserva os do host como a fiel', async () => {
  const estadoInicial = {
    courseId: CURSO,
    activeCourseId: CURSO,
    courseName: 'Estudo (B.1)',
    session: '/tmp/casca-estado-residual-extras/conversations/opencode-11111111-1111-4111-8111-111111111111.json',
    ggbBase64: 'R0dC',
    pdfModels: {a: {model: 'livre', options: {}}},
    free: {activeId: 's1', sessions: {s1: {pdfs: [], study: {title: '', xopp: ''}}}, workspaces: {s1: WORKSPACE}},
    sidechatDetached: false,
    sidechatBounds: {x: 10, y: 20, width: 400, height: 700},
    theme: 'light',
    draft: 'antigo',
    extraDoDisco: 'fica',
  };
  const {desk, estadoPersistido} = await carregarCasca({sufixo: 'extras', estado: estadoInicial});
  await desk.save({
    theme: 'dark',
    draft: 'novo',
    courseId: 'mesa-free',
    activeCourseId: 'mesa-free',
    courseName: 'Outra matéria',
    session: 'sessao-do-snapshot',
    ggbBase64: '',
    free: {activeId: 'outra', sessions: {}},
    pdfModels: {forjado: {model: 'livre', options: {}}},
    sidechatDetached: true,
    sidechatDetachedBounds: {x: 1, y: 2, width: 300, height: 400},
    sidechatBounds: {x: 9, y: 9, width: 300, height: 400},
    extraNovo: 'não entra',
  });
  const salvo = estadoPersistido();

  assert.equal(salvo.theme, 'dark', 'campo conhecido do save-state atualiza');
  assert.equal(salvo.draft, 'novo');
  assert.equal(salvo.courseId, CURSO, 'courseId do snapshot é ignorado (desk-state-host.cjs:42)');
  assert.equal(salvo.activeCourseId, CURSO);
  assert.equal(salvo.courseName, 'Estudo (B.1)');
  assert.equal(salvo.session, estadoInicial.session, 'session não é campo do save-state');
  assert.equal(salvo.ggbBase64, 'R0dC', 'snapshot vazio não apaga o desenho guardado pelo host');
  assert.equal(salvo.free.activeId, 's1', 'free é da loja livre, não do snapshot do renderer');
  assert.deepEqual(salvo.free.workspaces, {s1: WORKSPACE});
  assert.deepEqual(salvo.pdfModels, {a: {model: 'livre', options: {}}}, 'pdfModels do host não vem do snapshot');
  assert.equal(salvo.sidechatDetached, false, 'sidechatDetached é do host, não do save-state');
  assert.deepEqual(salvo.sidechatBounds, estadoInicial.sidechatBounds, 'limites do host preservados');
  assert.equal('sidechatDetachedBounds' in salvo, false, 'nome antigo não volta pelo snapshot');
  assert.equal(salvo.extraDoDisco, 'fica', 'campo desconhecido do disco segue intacto como o ...source fiel');
  assert.equal('extraNovo' in salvo, false, 'campo desconhecido do snapshot não é mesclado');
});

test('carga Livre: workspace.materials omite material inexistente como availableFreeMaterials', async () => {
  const existente = {
    id: 'm1', name: 'Aula.pdf', path: '/iso/Aula.pdf', kind: 'imported',
    bytes: 10, sha256: 'a'.repeat(64), addedAt: '2026-01-01T00:00:00.000Z',
  };
  const ausente = {
    id: 'm2', name: 'Sumiu.pdf', path: '/iso/Sumiu.pdf', kind: 'imported',
    bytes: 10, sha256: 'b'.repeat(64), addedAt: '2026-01-01T00:00:00.000Z',
  };
  const estado = {
    courseId: 'mesa-free',
    activeCourseId: 'mesa-free',
    free: {
      activeId: 's1',
      sessions: {s1: {nativePath: 'free-session:s1', engine: 'opencode', pdfs: [], study: {title: '', xopp: ''}}},
      workspaces: {s1: {
        version: 2, id: 's1', title: 'Óptica', draft: '', nativePath: 'free-session:s1',
        materials: [existente, ausente], promotion: null, rev: 0,
        createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      }},
    },
  };
  const {inicial} = await carregarCasca({
    sufixo: 'livre-materiais', estado, config: {livre: true}, existentes: [existente.path],
  });
  assert.deepEqual(inicial.workspace.materials, [{id: 'm1', name: 'Aula.pdf', path: existente.path, kind: 'imported'}],
    'data.workspace.materials só lista material existente (free-session-host.cjs:22-24,174-180)');
  assert.deepEqual(inicial.library, [{name: 'Aula.pdf', path: existente.path, folder: ''}],
    'a biblioteca da Livre sai do mesmo manifesto disponível');
});
