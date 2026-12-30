// @ts-check
/* Sessão, GeoGebra e payload Livre no restauro espelhando a fiel:
   `applyCourse(target)` (`desk/course-state-host.cjs:148-163`) chama
   `resumeSession(saved.session, id)` (`:157`; `tutor-engine-host.cjs:149-153`):
   sessão salva de motor visível/nativo (opencode) volta; caminho ausente ou
   engine fora da vista ganha sessão nova (`newSessionPath`) sem tocar a
   antiga. No ramo Livre, `freeWorkspacePayload` (`free-session-host.cjs:174-180`)
   filtra `materials` por `availableFreeMaterials` (`:22-24`). O host GeoGebra
   (`geogebra-host.cjs:493`) tem `resetRestored`, chamado por `applyCourse`
   (`:163`) e `hydrateFreeRecord` (`free-session-host.cjs:131`), para reaplicar
   o snapshot da matéria nova na próxima abertura. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {ConversasNativasFake} from '../testes-fakes/fake-conversas.mjs';
import {criarMetodosGgbQuadro} from '../casca-real/ggb-quadro.mjs';

const CURSO = {id: 'curso-restauro', name: 'Matéria sintética restaurada', path: '/sintetico/restaurada'};
const ID_LIVRE = 'mesa-free';

/** @param {string} id @param {string} name @param {string} path @param {string} [kind] */
function materialLivre(id, name, path, kind = 'imported') {
  return {id, name, path, kind, bytes: 10, sha256: 'a'.repeat(64), addedAt: '2026-01-01T00:00:00.000Z'};
}

/**
 * Sobe o shim real com invoke fake e aplica o backup pelo
 * `desk.backupRestoreApply`.
 * @param {{sufixo: string, backup: Record<string, any>, cursos?: any[],
 *   existentes?: string[], conversas?: ConversasNativasFake, atividades?: Record<string, string>}} opcoes
 */
async function subirCascaDeRestauro({sufixo, backup, cursos = [CURSO], existentes = [], conversas = new ConversasNativasFake('/sintetico'), atividades = {}}) {
  let estadoJson = JSON.stringify({courseId: cursos[0]?.id || ID_LIVRE, draft: 'Antes do restauro'});
  const estudo = new Map();
  /** @type {string[]} */
  const gravacoesDaLojaAntiga = [];
  for (const [nome, texto] of Object.entries(atividades)) estudo.set(nome, texto);
  const existentesSet = new Set(existentes);
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (conversas.atende(comando)) return conversas.invoke(comando, args);
      if (comando === 'casca_config') {
        return {dir: '/sintetico', platform: 'darwin', estadoJson, medir: false, pdf: null, livre: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false};
      }
      if (comando === 'casca_config_ler') return {existe: true, config: {courses: cursos}, vault_existe: false};
      if (comando === 'casca_copia_config_ler') return {destination: '/sintetico/backup'};
      if (comando === 'casca_copia_preparar') {
        return {planId: args.planId, materials: [], replaced: [], created: [], external: []};
      }
      if (comando === 'casca_copia_confirmar_restauracao') return true;
      if (comando === 'casca_copia_aplicar') {
        estadoJson = JSON.stringify(backup);
        return {applied: true};
      }
      if (comando === 'casca_gravar_estado') {
        estadoJson = args.estadoJson;
        return null;
      }
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') {
        if (args.nome === 'tutor-sessoes.json') gravacoesDaLojaAntiga.push(args.texto);
        estudo.set(args.nome, args.texto);
        return null;
      }
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      if (comando === 'casca_stat_simples') {
        return existentesSet.has(args.caminho) ? {tamanho: 10, mtimeMs: 0, ehArquivo: true} : null;
      }
      if (comando === 'casca_listar_pdfs') return [];
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?restauro-sessao-fiel-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  const previa = await desk.backupRestorePreview('snap-sintetico');
  const antes = new Map(conversas.arquivos);
  const restaurado = await desk.backupRestoreApply(previa.planId);
  return {data: restaurado.data, conversas, antes, gravacoesDaLojaAntiga};
}

/** A sessão criada no restauro: caminho nativo, com descritor, ausente antes dele.
 * @param {Awaited<ReturnType<typeof subirCascaDeRestauro>>} cena */
function conferirSessaoNova({data, conversas, antes}) {
  assert.match(data.state.session, /^\/sintetico\/conversations\/opencode-[0-9a-f-]{36}\.json$/);
  assert.equal(data.session, data.state.session, 'o payload entrega a mesma sessão');
  assert.equal(antes.has(data.state.session.split('/').pop()), false, 'newSessionPath cria conversa, não reaproveita outra');
  const descritor = conversas.ler(data.state.session);
  assert.equal(descritor?.courseId, CURSO.id);
  assert.equal(descritor?.engine, 'opencode');
  for (const [nome, texto] of antes) assert.equal(conversas.arquivos.get(nome), texto, `${nome} fica intacto`);
}

test('restauro matéria: sessão salva cujo caminho não existe ganha sessão nova como newSessionPath', async () => {
  const conversas = new ConversasNativasFake('/sintetico');
  conversas.plantar({courseId: CURSO.id, started: 1});
  const sumiu = '/sintetico/sessoes/pi-sumiu.jsonl';
  const backup = {
    courseId: CURSO.id, activeCourseId: CURSO.id, session: 'sessao-do-topo',
    courseStates: {[CURSO.id]: {
      session: sumiu,
      study: {title: 'Estudo da matéria', xopp: ''},
      sessionStudies: {[sumiu]: {title: 'Estudo da sessão que sumiu', xopp: ''}},
    }},
  };
  const cena = await subirCascaDeRestauro({sufixo: 'sessao-ausente', backup, conversas});
  assert.equal(cena.data.courseId, CURSO.id);
  conferirSessaoNova(cena);
  assert.deepEqual(cena.data.state.study, {title: 'Estudo da matéria', xopp: ''},
    'o estudo usa a sessão NOVA (sessionStudies[session]||study), como o applyCourse fiel');
  assert.deepEqual(cena.gravacoesDaLojaAntiga, [], 'tutor-sessoes.json não é gravado');
});

test('restauro matéria: conversa salva com descritor opencode é retomada como resumeSession', async () => {
  const conversas = new ConversasNativasFake('/sintetico');
  const antiga = conversas.plantar({courseId: CURSO.id, started: 1});
  const valida = conversas.plantar({courseId: CURSO.id, started: 2});
  const backup = {
    courseId: CURSO.id, activeCourseId: CURSO.id, session: antiga,
    courseStates: {[CURSO.id]: {
      session: valida,
      study: {title: 'Estudo geral', xopp: ''},
      sessionStudies: {[valida]: {title: 'Estudo da sessão válida', xopp: ''}},
    }},
  };
  const {data, antes, gravacoesDaLojaAntiga} = await subirCascaDeRestauro({sufixo: 'sessao-valida', backup, conversas});
  assert.equal(data.state.session, valida, 'a sessão da matéria manda, não a do topo');
  assert.equal(data.session, valida, 'o payload entrega a sessão retomada');
  assert.deepEqual(data.state.study, {title: 'Estudo da sessão válida', xopp: ''});
  assert.deepEqual([...conversas.arquivos], [...antes], 'retomada não cria nem altera descritor');
  assert.deepEqual(gravacoesDaLojaAntiga, [], 'tutor-sessoes.json não é gravado');
});

test('restauro matéria: conversa de motor fora da vista (claude) ganha sessão nova sem apagar a antiga', async () => {
  const conversas = new ConversasNativasFake('/sintetico');
  const claude = conversas.plantar({engine: 'claude', courseId: CURSO.id, started: 1});
  const backup = {
    courseId: CURSO.id, activeCourseId: CURSO.id,
    courseStates: {[CURSO.id]: {session: claude, study: {title: '', xopp: ''}}},
  };
  const cena = await subirCascaDeRestauro({sufixo: 'sessao-claude', backup, conversas});
  conferirSessaoNova(cena);
  assert.ok(conversas.ler(claude), 'a conversa antiga não some');
  assert.deepEqual(cena.gravacoesDaLojaAntiga, [], 'tutor-sessoes.json não é gravado');
});

test('restauro Livre: payload da sessão ativa omite material inexistente como availableFreeMaterials', async () => {
  const existente = materialLivre('m1', 'Aula 1.pdf', '/sintetico/livre/s1/materials/Aula 1.pdf');
  const ausente = materialLivre('m2', 'Sumiu.pdf', '/sintetico/livre/s1/materials/Sumiu.pdf');
  const registro = {
    version: 2, id: 's1', title: 'Óptica', draft: '', nativePath: 'free-session:s1',
    materials: [existente, ausente], promotion: null, rev: 0,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const backup = {
    courseId: ID_LIVRE,
    activeCourseId: ID_LIVRE,
    theme: 'light',
    free: {
      activeId: 's1',
      sessions: {s1: {nativePath: 'free-session:s1', engine: 'opencode', pdfs: [], study: {title: '', xopp: ''}}},
      workspaces: {s1: registro},
    },
  };
  const {data} = await subirCascaDeRestauro({
    sufixo: 'livre-materiais', backup, cursos: [], existentes: [existente.path],
  });
  assert.equal(data.courseId, ID_LIVRE);
  assert.deepEqual(data.workspace.materials, [{id: 'm1', name: 'Aula 1.pdf', path: existente.path, kind: 'imported'}],
    'material inexistente fica fora do payload da Livre (freeWorkspacePayload)');
  assert.deepEqual(data.library, [{name: 'Aula 1.pdf', path: existente.path, folder: ''}],
    'a biblioteca da Livre sai dos materiais disponíveis do payload');
});

test('resetRestored do host GeoGebra reaplica o snapshot novo na próxima abertura do quadro', async () => {
  const pagina = {
    /** @type {string[]} */
    restaurados: [],
    /** @param {Record<string, any>} mensagem @returns {Record<string, any> | null} */
    atender(mensagem) {
      if (mensagem.origem !== 'summa-ggb-pai') return null;
      const responder = (/** @type {any} */ resultado) => ({
        origem: 'summa-ggb', tipo: 'summa-ggb-resposta', id: mensagem.id, ok: true, resultado,
      });
      switch (mensagem.comando) {
        case 'estado': return responder({pronto: true});
        case 'restaurar': this.restaurados.push(mensagem.argumentos.b64); return responder(true);
        case 'base64': return responder({data: 'QUJD'});
        case 'limpar': return responder(true);
        case 'resumo': return responder({objects: '[]', count: 0});
        case 'comando': return responder(true);
        default: return responder(null);
      }
    },
  };
  /** @type {((evento: any) => void) | null} */
  let ouvinteMensagem = null;
  /** @type {((evento: any) => void) | null} */
  let ouvinteLoad = null;
  const conteudoFake = {
    /** @param {Record<string, any>} mensagem */
    postMessage: (mensagem) => {
      const resposta = pagina.atender(mensagem);
      if (resposta) queueMicrotask(() => ouvinteMensagem?.({origin: 'mesa-ggb://app', data: resposta, source: conteudoFake}));
    },
  };
  const janelaFake = {
    innerHeight: 600, innerWidth: 800, location: {href: 'http://tauri.localhost/casca.html'},
    /** @param {string} tipo @param {(evento: any) => void} fn */
    addEventListener: (tipo, fn) => { if (tipo === 'message') ouvinteMensagem = fn; },
  };
  const iframeFake = {
    id: '', title: '', src: '', style: {}, contentWindow: conteudoFake,
    /** @param {string} tipo @param {(evento: any) => void} fn */
    addEventListener: (tipo, fn) => { if (tipo === 'load') ouvinteLoad = fn; },
    getBoundingClientRect: () => ({x: 0, y: 0, width: 800, height: 600, top: 0, left: 0}),
  };
  const documentoFake = {
    createElement: () => iframeFake,
    body: {appendChild: () => {}},
    documentElement: {appendChild: () => {}},
  };
  const documentAnterior = globalThis.document;
  const windowAnterior = globalThis.window;
  globalThis.document = /** @type {any} */ (documentoFake);
  globalThis.window = /** @type {any} */ (janelaFake);
  let snapshotAtual = 'QUJD';
  try {
    const metodos = criarMetodosGgbQuadro({
      registrarReal: () => {},
      disparar: () => {},
      configGgb: () => ({offline: true, comando: null}),
      snapshotPersistido: () => snapshotAtual,
      alvoSnapshot: () => ({chave: 'curso-restauro', salvar: async () => true}),
      chaveGuardadas: () => 'curso-b1', lerGuardadas: async () => [],
      gravarGuardadas: async () => {},
    });
    await metodos.ggbShow({visible: true, rect: {x: 0, y: 0, width: 800, height: 600}});
    ouvinteLoad?.({});
    ouvinteMensagem?.({origin: 'mesa-ggb://app', data: {origem: 'summa-ggb', tipo: 'summa-ggb-pronto'}, source: conteudoFake});
    await new Promise((resolver) => setTimeout(resolver, 0));
    assert.deepEqual(pagina.restaurados, ['QUJD'], 'a primeira abertura restaura o snapshot da matéria');
    await metodos.ggbShow({visible: true, rect: {x: 0, y: 0, width: 800, height: 600}});
    assert.deepEqual(pagina.restaurados, ['QUJD'], 'quadro pronto sem troca de matéria não restaura de novo');
    snapshotAtual = 'Tk9WTw==';
    /** @type {any} */ (metodos).resetRestored();
    await metodos.ggbShow({visible: true, rect: {x: 0, y: 0, width: 800, height: 600}});
    assert.deepEqual(pagina.restaurados, ['QUJD', 'Tk9WTw=='],
      'resetRestored (applyCourse/hydrateFreeRecord) reaplica o snapshot novo');
  } finally {
    globalThis.document = documentAnterior;
    globalThis.window = windowAnterior;
  }
});
