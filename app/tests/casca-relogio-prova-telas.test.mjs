// @ts-check
/* Relógio de prova nas telas que ainda usavam a hora real: chat lateral
   (`desk/sidechat-host.cjs:65-68`), Livre (`desk/free-session-host.cjs:74,157-168`,
   `desk/free-workspace-record.cjs:66`, `desk/free-promotion-host.cjs:103`),
   quadros (`desk/quadro-open-host.cjs:148,166`, `desk/activity-store.cjs:452,546`,
   `desk/ggb-board.cjs:52`) e a conversa "continua de" (`desk/session-handoff-host.cjs:248`).
   Cada módulo tem o caso com `SUMMA_NATIVO_RELOGIO_PROVA` ausente (hora real,
   entre o antes e o depois) e com o instante congelado devolvido pelo Rust. */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {INSTANTE_CONGELADO_MS} from '../scripts/semente-estado-travado.mjs';
import {ConversasNativasFake} from '../testes-fakes/fake-conversas.mjs';
import {criarEstadoLojaFiel} from './ajuda-estado-loja.mjs';
import {tratarComandoLateral} from './ajuda-loja-lateral.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';
import {normalizarSpecAtividade, sha256HexTexto} from '../casca-real/cartao-atividades-shim.mjs';

const RAIZ = '/memoria-relogio-prova-telas';
const RAIZ_WORKSPACES = path.join(RAIZ, 'runtime', 'opencode-workspaces');
const UUID_ORIGEM = '11111111-1111-4111-8111-111111111111';
const CAMINHO_ORIGEM = `${RAIZ}/conversations/opencode-${UUID_ORIGEM}.json`;
const PDF_BASE64 = Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64');
const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
]};

/** O descritor de origem da conversa "continua de" e das sessões dos testes. */
function descritorOrigem(extra = {}) {
  return {
    schemaVersion: 1, engine: 'opencode', id: UUID_ORIGEM, nativeSessionId: 'ses_origem',
    nativeEstablished: true, courseId: 'curso-b1', started: 1700000000000,
    preview: 'Conversa de origem',
    messages: [
      {role: 'user', content: [{type: 'text', text: 'Qual é o limite?'}]},
      {role: 'assistant', content: [{type: 'text', text: 'O limite é 1.'}]},
    ],
    ...extra,
  };
}

/** Planta o descritor cru (com mensagens/nativeSessionId) no fake de conversas. */
function plantarOrigem(conversas, extra = {}) {
  conversas.arquivos.set(`opencode-${UUID_ORIGEM}.json`, JSON.stringify(descritorOrigem(extra)));
}

/**
 * Sobe o shim real com invoke fake e `casca_relogio_prova` devolvendo
 * `relogioProvaMs` (null = variável ausente; número = variável presente).
 * `relogioInjetado` simula o preload do Rust que publica o instante congelado
 * em `globalThis.__SUMMA_NATIVO_RELOGIO_PROVA_MS__` (o shim lê antes do invoke).
 * @param {{sufixo: string, relogioProvaMs?: number | null, relogioInjetado?: number | null,
 *   estadoInicial?: Record<string, any> | null,
 *   tutorFake?: boolean, plantar?: (conversas: ConversasNativasFake) => void,
 *   atividades?: Record<string, any> | null, cursos?: any[], existentes?: string[]}} opcoes
 */
async function subirCasca({sufixo, relogioProvaMs = null, relogioInjetado = null, estadoInicial = null, tutorFake = false,
  plantar = null, atividades = null, cursos = [{id: 'curso-b1', name: 'Cálculo', path: `${RAIZ}/curso-b1`}],
  existentes = []}) {
  const conversas = new ConversasNativasFake(RAIZ);
  if (plantar) plantar(conversas);
  const estadoFake = criarEstadoLojaFielSeguro(estadoInicial);
  const estudo = new Map();
  const lojaAtividades = criarLojaAtividadesFake({runtime: RAIZ});
  if (atividades) lojaAtividades.semearPlano(atividades);
  const documentos = new Map();
  const ggbGuardados = new Map();
  const chamadas = [];
  /** @type {Map<string, {id: string, messages: any[]}>} */
  const servidorSessoes = new Map();
  const contador = {n: 0};

  function tutorHttpFake(/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {string | null} */ corpoTexto) {
    /** @type {any} */
    let corpo = null;
    try { corpo = corpoTexto ? JSON.parse(corpoTexto) : null; } catch { corpo = null; }
    if (metodo === 'POST' && rota === '/api/session') {
      const id = typeof corpo?.id === 'string' && corpo.id ? corpo.id : `ses_servidor_${++contador.n}`;
      if (!servidorSessoes.has(id)) servidorSessoes.set(id, {id, messages: []});
      return {status: 200, payload: {data: {id}}};
    }
    if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: MODELOS_HTTP};
    if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}}};
    if (metodo === 'GET' && (rota.startsWith('/api/integration') || rota.startsWith('/api/command'))) return {status: 200, payload: {data: []}};
    if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
    if (metodo === 'PUT' && rota.includes('/instructions/entries/')) return {status: 204, payload: null};
    const casa = /^\/api\/session\/([^/]+)(\/.*)?$/.exec(rota.split('?')[0]);
    if (casa) {
      const id = decodeURIComponent(casa[1]);
      const cauda = casa[2] || '';
      const sessao = servidorSessoes.get(id);
      if (metodo === 'GET' && cauda === '/message') return {status: 200, payload: {data: sessao?.messages || []}};
      if (!sessao) return {status: 404, payload: {_tag: 'SessionNotFound'}};
      if (metodo === 'GET' && cauda === '') return {status: 200, payload: {data: {id}}};
      if (metodo === 'POST' && cauda === '/prompt') {
        const idMensagem = String(corpo?.id || `msg_${contador.n++}`);
        sessao.messages.push({id: idMensagem, type: 'user', text: String(corpo?.text || ''), time: {created: 1700000000000}});
        return {status: 200, payload: {data: {type: 'user', id: idMensagem, sessionID: id}}};
      }
      if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
      if (metodo === 'POST' && cauda.startsWith('/interrupt')) return {status: 200, payload: {data: {interrupted: false}}};
      return {status: 404, payload: null};
    }
    return {status: 404, payload: null};
  }

  async function invokeBase(/** @type {string} */ comando, /** @type {any} */ args = {}) {
    chamadas.push({comando, args});
    const interceptado = estadoFake.interceptar(comando, args);
    if (interceptado.tratado) return interceptado.valor;
    if (comando === 'casca_config') {
      return {dir: RAIZ, platform: 'darwin', estadoJson: estadoFake.texto(), pdf: null, medir: false,
        tutorFake, tutorReal: false, tutorBinario: tutorFake ? '/fake/opencode' : '', capturarDisponivel: false};
    }
    if (comando === 'casca_config_ler') {
      return {existe: true, vault_existe: false, config: {
        vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
        courses: cursos, hiddenCourses: [], desk: {panels: {}},
      }};
    }
    if (comando === 'casca_relogio_prova') return relogioProvaMs;
    if (comando === 'casca_lado_prova') return '';
    if (comando === 'casca_storage_prova') return null;
    if (comando === 'casca_barra_modo') return 'system';
    if (comando === 'casca_aparencia_janela') return null;
    if (comando === 'casca_cadernos_limpar') return {ran: false, removed: [], kept: []};
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_retomada_ler') return null;
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_sse_abrir') return undefined;
    if (comando === 'casca_tutor_parar') return undefined;
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_tutor_pasta_conversa') return path.join(RAIZ_WORKSPACES, String(args?.id ?? ''));
    if (comando === 'casca_tutor_http') return tutorHttpFake(String(args.metodo || ''), String(args.rota || ''), args.corpo ?? null);
    if (comando === 'casca_estudo_ler') return estudo.get(String(args.nome || '')) ?? null;
    if (comando === 'casca_estudo_gravar') { estudo.set(String(args.nome || ''), String(args.texto || '')); return undefined; }
    if (comando === 'casca_estudo_quarentenar') return null;
    if (conversas.atende(comando)) return conversas.invoke(comando, args);
    if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa: estudo, base: RAIZ});
    if (comando === 'casca_legado_listar') return [];
    if (comando === 'casca_legado_ler' || comando === 'casca_legado_ler_base64') return null;
    if (comando === 'casca_listar_pdfs' || comando === 'casca_curso_pdfs_listar') return [];
    if (comando === 'casca_bookmarks_ler') return {};
    if (comando === 'casca_caminho_real') return args.caminho;
    if (comando === 'casca_xopp_canonico') return null;
    if (comando === 'casca_xopp_mtime') return null;
    if (comando === 'casca_stat_simples') {
      return existentes.includes(args.caminho) ? {tamanho: 10, mtimeMs: 0, ehArquivo: true} : null;
    }
    if (comando === 'casca_material_gerar_pdf') {
      return {ok: true, pdfBase64: PDF_BASE64, modelo: 'livre', opcoes: null};
    }
    if (comando === 'casca_free_material_gravar') {
      return {path: `${RAIZ}/free/${args.sessaoId}/materials/${args.nome}`, bytes: Buffer.from(String(args.base64 || ''), 'base64').length};
    }
    if (comando === 'casca_ggb_cache_ler') return '';
    if (comando === 'casca_ggb_cache_gravar' || comando === 'casca_ggb_cache_apagar') return null;
    if (comando === 'casca_ggb_guardados_ler') return ggbGuardados.get(String(args.chave || '')) || [];
    if (comando === 'casca_ggb_guardados_gravar') {
      ggbGuardados.set(String(args.chave || ''), JSON.parse(JSON.stringify(args.itens || [])));
      return null;
    }
    if (comando.startsWith('casca_atividade_loja_')) return lojaAtividades.invoke(comando, args);
    if (comando === 'casca_atividade_doc_gravar') {
      documentos.set(`${args.id}-v${args.versao}`, args.html);
      return null;
    }
    if (comando === 'casca_exportar_chat') return {saved: false};
    return undefined;
  }

  globalThis.window = globalThis;
  globalThis.__summaB7 = {ajudantes, nucleos};
  Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
  globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
  /** @type {Map<string, (evento: any) => void>} */
  const ouvintesTauri = new Map();
  globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(evento: any) => void} */ ouvinte) => {
    ouvintesTauri.set(canal, ouvinte);
    return () => { ouvintesTauri.delete(canal); };
  }}};
  if (relogioInjetado === null) delete globalThis.__SUMMA_NATIVO_RELOGIO_PROVA_MS__;
  else globalThis.__SUMMA_NATIVO_RELOGIO_PROVA_MS__ = relogioInjetado;
  globalThis.__TAURI_INTERNALS__ = {invoke: invokeBase};
  await import(`../casca-real/shim-boot.mjs?relogio-prova-telas-${sufixo}`);
  delete globalThis.__SUMMA_NATIVO_RELOGIO_PROVA_MS__;
  /** @param {string} canal @param {any} payload */
  const emitirTauri = (canal, payload) => {
    const ouvinte = ouvintesTauri.get(canal);
    if (!ouvinte) throw new Error(`canal ${canal} sem ouvinte Tauri registrado pelo shim`);
    ouvinte({payload});
  };
  return {desk: globalThis.window.desk, estadoFake, conversas, estudo, lojaAtividades, documentos, ggbGuardados, chamadas, servidor: servidorSessoes, emitirTauri};
}

/** `criarEstadoLojaFiel` com nome legível para o helper acima. */
function criarEstadoLojaFielSeguro(inicial) {
  return criarEstadoLojaFiel(inicial);
}

/** O intervalo [antes, depois] em que a hora real precisa cair. */
async function medirReal(/** @type {() => Promise<any>} */ operacao) {
  const antes = Date.now();
  const valor = await operacao();
  const depois = Date.now();
  return {antes, depois, valor};
}

function entre(/** @type {number} */ valor, /** @type {{antes: number, depois: number}} */ faixa, /** @type {string} */ rotulo) {
  assert.ok(Number.isFinite(valor) && valor >= faixa.antes && valor <= faixa.depois,
    `${rotulo}: recebido ${valor}; esperado entre Date.now() antes=${faixa.antes} e depois=${faixa.depois}`);
}

function isoDoInstante() {
  return new Date(INSTANTE_CONGELADO_MS).toISOString();
}

/* ---------------- Chat lateral: sidechat-shim ---------------- */

test('chat lateral com SUMMA_NATIVO_RELOGIO_PROVA congela o contexto copiado e o descritor', async () => {
  const amb = await subirCasca({
    sufixo: 'lateral-congelado',
    relogioProvaMs: INSTANTE_CONGELADO_MS,
    tutorFake: true,
    estadoInicial: {courseId: 'curso-b1', activeCourseId: 'curso-b1', session: CAMINHO_ORIGEM},
    plantar: plantarOrigem,
  });
  await amb.desk.init();
  await amb.desk.connect();
  const aberta = await amb.desk.sidechatOpen({fresh: true, refs: []});
  assert.equal(aberta.context.at, INSTANTE_CONGELADO_MS, 'context.at exibido em "Copiado em DD/MM, HH:MM" (sidechat-context.mjs:31)');
  assert.equal(aberta.createdAt, INSTANTE_CONGELADO_MS, 'createdAt do descritor lateral');
  assert.equal(aberta.updatedAt, INSTANTE_CONGELADO_MS, 'updatedAt do descritor lateral');
  const lateral = JSON.parse(String(amb.estudo.get(`sidechats/${aberta.id}.json`) || '{}'));
  assert.ok(String(lateral.context?.digest || '').includes(isoDoInstante()), 'o digest leva o ISO do instante congelado (sidechat-host.cjs:68)');
});

test('chat lateral sem SUMMA_NATIVO_RELOGIO_PROVA usa a hora real entre o antes e o depois', async () => {
  const amb = await subirCasca({
    sufixo: 'lateral-real',
    tutorFake: true,
    estadoInicial: {courseId: 'curso-b1', activeCourseId: 'curso-b1', session: CAMINHO_ORIGEM},
    plantar: plantarOrigem,
  });
  await amb.desk.init();
  await amb.desk.connect();
  const faixa = await medirReal(() => amb.desk.sidechatOpen({fresh: true, refs: []}));
  const aberta = faixa.valor;
  entre(aberta.context.at, faixa, 'context.at');
  entre(aberta.createdAt, faixa, 'createdAt');
  entre(aberta.updatedAt, faixa, 'updatedAt');
});

/* ---------------- Livre: livre-metodos / livre-materiais ---------------- */

function estadoLivreBase() {
  return {
    courseId: 'mesa-free',
    activeCourseId: 'mesa-free',
    free: {
      activeId: 's1',
      sessions: {
        s1: {
          nativePath: 'free-session:s1', engine: 'opencode', draft: '',
          pdfs: [], pdfRotations: {}, study: {title: '', xopp: ''}, referenceVisible: true,
          chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
        },
      },
      workspaces: {
        s1: {
          version: 2, id: 's1', title: 'Sessão livre', draft: '', nativePath: 'free-session:s1',
          materials: [], promotion: null, rev: 0,
          createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    },
    quadro: {'free:s1': {tabs: [], open: ''}},
  };
}

test('Livre (sessões) com SUMMA_NATIVO_RELOGIO_PROVA cria a sessão com createdAt/updatedAt congelados', async () => {
  const amb = await subirCasca({sufixo: 'livre-sessao-congelada', relogioProvaMs: INSTANTE_CONGELADO_MS,
    estadoInicial: {courseId: 'mesa-free', activeCourseId: 'mesa-free', free: {activeId: '', sessions: {}, workspaces: {}}}});
  await amb.desk.init();
  const workspaces = amb.estadoFake.estado().free.workspaces;
  const registro = Object.values(workspaces)[0];
  assert.ok(registro, 'a sessão livre ativa nasceu no boot');
  assert.equal(registro.createdAt, isoDoInstante(), 'createdAt da sessão Livre (free-workspace-record.cjs:66)');
  assert.equal(registro.updatedAt, isoDoInstante(), 'updatedAt da sessão Livre');
});

test('Livre (sessões) sem SUMMA_NATIVO_RELOGIO_PROVA cria a sessão com a hora real entre o antes e o depois', async () => {
  const amb = await subirCasca({sufixo: 'livre-sessao-real',
    estadoInicial: {courseId: 'mesa-free', activeCourseId: 'mesa-free', free: {activeId: '', sessions: {}, workspaces: {}}}});
  const faixa = await medirReal(() => amb.desk.init());
  const registro = Object.values(amb.estadoFake.estado().free.workspaces)[0];
  assert.ok(registro, 'a sessão livre ativa nasceu no boot');
  entre(Date.parse(registro.createdAt), faixa, 'createdAt da sessão Livre');
  entre(Date.parse(registro.updatedAt), faixa, 'updatedAt da sessão Livre');
});

test('Livre (materiais) com SUMMA_NATIVO_RELOGIO_PROVA congela o createdAt do material', async () => {
  const amb = await subirCasca({sufixo: 'livre-material-congelado', relogioProvaMs: INSTANTE_CONGELADO_MS,
    estadoInicial: estadoLivreBase()});
  await amb.desk.init();
  const salvo = await amb.desk.freeSaveMaterial({title: 'Aula', markdown: '# Óptica'});
  assert.equal(salvo.saved, true);
  const registro = amb.estadoFake.estado().free.workspaces.s1;
  const material = registro.materials.find((/** @type {any} */ item) => item.name === 'Aula.pdf');
  assert.ok(material, 'o material gerado entrou no workspace');
  assert.equal(material.createdAt, isoDoInstante(), 'createdAt do material gerado (free-workspace-materials.cjs)');
});

test('Livre (materiais) sem SUMMA_NATIVO_RELOGIO_PROVA usa a hora real entre o antes e o depois', async () => {
  const amb = await subirCasca({sufixo: 'livre-material-real', estadoInicial: estadoLivreBase()});
  await amb.desk.init();
  const faixa = await medirReal(() => amb.desk.freeSaveMaterial({title: 'Aula', markdown: '# Óptica'}));
  const material = amb.estadoFake.estado().free.workspaces.s1.materials.find((/** @type {any} */ item) => item.name === 'Aula.pdf');
  assert.ok(material, 'o material gerado entrou no workspace');
  entre(Date.parse(material.createdAt), faixa, 'createdAt do material');
});

/* ---------------- Quadros: cartao-atividades-shim / quadro-abrir-shim ---------------- */

function specPecaQuadro() {
  return {
    title: 'Busca binária',
    objective: 'Achar o passo da busca',
    alternativeMarkdown: 'Busca binária em lista ordenada.',
    html: '', css: '', js: '', katex: false,
    peca: {
      kit: 'roteiro', titulo: 'Busca binária', arquivo: 'busca.mjs',
      linguagem: 'JavaScript', codigo: ['const meio = 0;'], entradas: {},
      roteiro: 'passo 1: comparar o meio.',
    },
  };
}

function atividadesComPeca() {
  const spec = normalizarSpecAtividade(specPecaQuadro());
  const hash = `sha256:${sha256HexTexto(JSON.stringify(spec))}`;
  const id = 'act-relogio1';
  return {
    store: {
      items: [{
        id, version: 1, hash, conversationId: CAMINHO_ORIGEM, generation: 1, courseId: 'curso-b1',
        toolCallId: 'chamada-relogio', pieceCallId: 'chamada-relogio', scopeRef: 'escopo-relogio',
        createdAt: 1000, spec,
      }],
      states: {[`${id}@1@${hash}`]: {values: {passo: 8, entradas: {}}, attempt: null, updatedAt: 1000}},
      previews: [], generations: {},
    },
    id,
  };
}

async function abrirQuadroComRelogio(relogioProvaMs, sufixo) {
  const {store, id} = atividadesComPeca();
  const amb = await subirCasca({
    sufixo, relogioProvaMs, tutorFake: true, atividades: store,
    estadoInicial: {courseId: 'curso-b1', activeCourseId: 'curso-b1', session: CAMINHO_ORIGEM},
    plantar: plantarOrigem,
  });
  await amb.desk.init();
  const faixa = await medirReal(() => amb.desk.quadroOpenFromCourse(id, {values: {passo: 9, entradas: {}}, attempt: null}));
  const copia = amb.lojaAtividades.todosItens().find((/** @type {any} */ item) => item.toolCallId === `quadro-open:${id}`);
  assert.ok(copia, 'a cópia da peça foi publicada na Livre');
  const estadoCopia = amb.lojaAtividades.estadoItens(copia.conversationId)[`${copia.id}@${copia.version}@${copia.hash}`];
  assert.ok(estadoCopia, 'o estado pendente foi gravado na cópia');
  return {copia, estadoCopia, faixa};
}

test('quadros (cartão/atividades) com SUMMA_NATIVO_RELOGIO_PROVA congela o createdAt da cópia', async () => {
  const {copia} = await abrirQuadroComRelogio(INSTANTE_CONGELADO_MS, 'quadro-cartao-congelado');
  assert.equal(copia.createdAt, INSTANTE_CONGELADO_MS, 'createdAt da atividade publicada (activity-store.cjs:452,480)');
});

test('quadros (cartão/atividades) sem SUMMA_NATIVO_RELOGIO_PROVA usa a hora real entre o antes e o depois', async () => {
  const {copia, faixa} = await abrirQuadroComRelogio(null, 'quadro-cartao-real');
  entre(copia.createdAt, faixa, 'createdAt da atividade publicada');
});

test('quadros (abridor) com SUMMA_NATIVO_RELOGIO_PROVA congela o updatedAt do pendente', async () => {
  const {estadoCopia} = await abrirQuadroComRelogio(INSTANTE_CONGELADO_MS, 'quadro-abrir-congelado');
  assert.equal(estadoCopia.updatedAt, INSTANTE_CONGELADO_MS, 'updatedAt do estado pendente (quadro-open-host.cjs:166)');
});

test('quadros (abridor) sem SUMMA_NATIVO_RELOGIO_PROVA usa a hora real entre o antes e o depois', async () => {
  const {estadoCopia, faixa} = await abrirQuadroComRelogio(null, 'quadro-abrir-real');
  entre(estadoCopia.updatedAt, faixa, 'updatedAt do estado pendente');
});

/* ---------------- Quadro guardado do GeoGebra: ggb-quadro/ggb-shim ---------------- */

function montarQuadroFake() {
  let ouvinteMensagem = (/** @type {any} */ _evento) => {};
  let ouvinteLoad = (/** @type {any} */ _evento) => {};
  const pagina = {
    desenho: Buffer.from('[]', 'utf8').toString('base64'),
    /** @type {number | undefined} */
    epoca: undefined,
    restaurados: [],
    /** @param {Record<string, any>} mensagem @param {(resposta: Record<string, any>) => void} entregar */
    atender(mensagem, entregar) {
      if (mensagem.origem !== 'summa-ggb-pai') return;
      const responder = (/** @type {any} */ resultado) => ({
        origem: 'summa-ggb', tipo: 'summa-ggb-resposta', id: mensagem.id, ok: true, resultado,
      });
      switch (mensagem.comando) {
        case 'estado': entregar(responder({pronto: true})); return;
        case 'restaurar':
          this.restaurados.push(mensagem.argumentos.b64);
          if (typeof mensagem.argumentos.epoca === 'number') this.epoca = mensagem.argumentos.epoca;
          this.desenho = mensagem.argumentos.b64;
          entregar(responder({ok: true}));
          return;
        case 'epoca':
          this.epoca = mensagem.argumentos.epoca;
          entregar(responder({ok: true}));
          return;
        case 'base64':
          if (this.epoca === undefined) this.epoca = mensagem.argumentos?.epoca;
          entregar(responder({data: this.desenho, epoch: this.epoca}));
          return;
        case 'resumo': entregar(responder({objects: '["A"]', count: 1})); return;
        case 'limpar': entregar(responder({ok: true})); return;
        case 'comando': entregar(responder({ok: true})); return;
        default: entregar(responder(null)); return;
      }
    },
  };
  const conteudoFake = {
    /** @param {Record<string, any>} mensagem */
    postMessage: (mensagem) => pagina.atender(mensagem, (resposta) => {
      queueMicrotask(() => ouvinteMensagem({origin: 'mesa-ggb://app', data: resposta, source: conteudoFake}));
    }),
  };
  const iframeFake = {
    id: '', title: '', src: '', style: {}, contentWindow: conteudoFake,
    /** @param {string} tipo @param {(evento: any) => void} fn */
    addEventListener: (tipo, fn) => { if (tipo === 'load') ouvinteLoad = fn; },
    getBoundingClientRect: () => ({x: 0, y: 0, width: 800, height: 600, top: 0, left: 0}),
  };
  const documentAnterior = globalThis.document;
  const addEventListenerAnterior = globalThis.addEventListener;
  globalThis.document = /** @type {any} */ ({
    createElement: () => iframeFake,
    body: {appendChild: () => {}},
    documentElement: {appendChild: () => {}},
    /* Trabalho atrasado dos casos anteriores ainda consulta o DOM enquanto este falso está no ar
       (`document.querySelector is not a function`, CI 50321483414, macOS). */
    querySelector: () => null,
    querySelectorAll: () => [],
  });
  globalThis.addEventListener = /** @type {any} */ ((/** @type {string} */ tipo, /** @type {(evento: any) => void} */ fn) => {
    if (tipo === 'message') ouvinteMensagem = fn;
  });
  return {
    carregarEPronto() {
      ouvinteLoad({type: 'load'});
      ouvinteMensagem({origin: 'mesa-ggb://app', data: {origem: 'summa-ggb', tipo: 'summa-ggb-pronto'}, source: conteudoFake});
    },
    restaurarGlobais() {
      globalThis.document = documentAnterior;
      globalThis.addEventListener = addEventListenerAnterior;
    },
  };
}

async function guardarConstrucaoComRelogio(relogioProvaMs, sufixo) {
  const amb = await subirCasca({
    sufixo, relogioProvaMs,
    estadoInicial: {courseId: 'curso-b1', activeCourseId: 'curso-b1', session: CAMINHO_ORIGEM},
    plantar: plantarOrigem,
  });
  await amb.desk.init();
  const quadro = montarQuadroFake();
  try {
    await amb.desk.ggbShow({visible: true, rect: [0, 0, 800, 600]});
    quadro.carregarEPronto();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const faixa = await medirReal(() => amb.desk.ggbTutorRun({command: 'A=(1,2)'}));
    const guardadas = amb.ggbGuardados.get('curso-b1') || [];
    assert.equal(guardadas.length, 1, 'a construção do aluno foi guardada');
    return {guardada: guardadas[0], faixa};
  } finally {
    quadro.restaurarGlobais();
  }
}

test('quadro GeoGebra com SUMMA_NATIVO_RELOGIO_PROVA congela o at da construção guardada', async () => {
  const {guardada} = await guardarConstrucaoComRelogio(INSTANTE_CONGELADO_MS, 'ggb-congelado');
  assert.equal(guardada.at, INSTANTE_CONGELADO_MS, 'at da construção guardada (ggb-board.cjs:52)');
});

test('quadro GeoGebra sem SUMMA_NATIVO_RELOGIO_PROVA usa a hora real entre o antes e o depois', async () => {
  const {guardada, faixa} = await guardarConstrucaoComRelogio(null, 'ggb-real');
  entre(guardada.at, faixa, 'at da construção guardada');
});

/* ---------------- "continua de": apoio-shim ---------------- */

async function continuarConversaComRelogio(relogioProvaMs, sufixo) {
  const amb = await subirCasca({
    sufixo, relogioProvaMs, tutorFake: true,
    estadoInicial: {courseId: 'curso-b1', activeCourseId: 'curso-b1', session: CAMINHO_ORIGEM},
    plantar: plantarOrigem,
  });
  await amb.desk.init();
  await amb.desk.connect();
  const faixa = await medirReal(() => amb.desk.newSession({engine: 'opencode', carryFrom: CAMINHO_ORIGEM}));
  const nova = faixa.valor;
  const descritor = amb.conversas.ler(nova.session);
  assert.ok(descritor, 'o descritor da conversa continuada foi gravado');
  assert.equal(descritor.origin?.session, CAMINHO_ORIGEM, 'a conversa nova registra a origem (continua de)');
  assert.ok(descritor.handoff, 'a conversa continuada guarda o handoff');
  return {descritor, faixa};
}

test('"continua de" com SUMMA_NATIVO_RELOGIO_PROVA congela o started e o handoff.createdAt', async () => {
  const {descritor} = await continuarConversaComRelogio(INSTANTE_CONGELADO_MS, 'continua-congelado');
  assert.equal(descritor.started, INSTANTE_CONGELADO_MS, 'started do descritor da conversa continuada');
  assert.equal(descritor.handoff.createdAt, INSTANTE_CONGELADO_MS, 'handoff.createdAt (session-handoff-host.cjs:248)');
});

test('"continua de" sem SUMMA_NATIVO_RELOGIO_PROVA usa a hora real entre o antes e o depois', async () => {
  const {descritor, faixa} = await continuarConversaComRelogio(null, 'continua-real');
  entre(descritor.started, faixa, 'started da conversa continuada');
  entre(descritor.handoff.createdAt, faixa, 'handoff.createdAt');
});

/* ---------------- tradutorTutor (shim-boot.mjs) e preload ---------------- */

/**
 * Sobe o shim, conecta o tutor fake e dirige um passo pelo SSE real do
 * `casca-tutor-sse`, coletando os eventos emitidos a `desk.onEvent`.
 * @param {{sufixo: string, relogioProvaMs?: number | null, relogioInjetado?: number | null}} opcoes
 */
async function rodarPassoDoTradutor({sufixo, relogioProvaMs = null, relogioInjetado = null}) {
  const amb = await subirCasca({
    sufixo, relogioProvaMs, relogioInjetado, tutorFake: true,
    estadoInicial: {courseId: 'curso-b1', activeCourseId: 'curso-b1', session: CAMINHO_ORIGEM},
    plantar: plantarOrigem,
  });
  await amb.desk.init();
  await amb.desk.connect();
  /** @type {any[]} */
  const eventos = [];
  amb.desk.onEvent((evento) => eventos.push(evento));
  const antes = Date.now();
  const envio = await amb.desk.prompt({text: 'Oi'});
  amb.emitirTauri('casca-tutor-sse', {type: 'session.step.started', data: {sessionID: 'ses_origem', assistantMessageID: 'msg_a'}});
  amb.emitirTauri('casca-tutor-sse', {type: 'session.tool.called', data: {assistantMessageID: 'msg_a', id: 'call_1', name: 'buscar', input: {query: 'x'}}});
  amb.emitirTauri('casca-tutor-sse', {type: 'session.tool.success', data: {id: 'call_1', content: [{type: 'text', text: 'ok'}]}});
  amb.emitirTauri('casca-tutor-sse', {type: 'session.text.delta', data: {sessionID: 'ses_origem', assistantMessageID: 'msg_a', delta: 'Oi'}});
  amb.emitirTauri('casca-tutor-sse', {type: 'session.step.ended', data: {sessionID: 'ses_origem', assistantMessageID: 'msg_a'}});
  const depois = Date.now();
  const fimMensagem = eventos.find((e) => e.type === 'message_end');
  const peca = Array.isArray(fimMensagem?.message?.content)
    ? fimMensagem.message.content.find((parte) => parte?.type === 'toolCall')
    : null;
  return {envio, eventos, fimMensagem, peca, faixa: {antes, depois}};
}

test('tradutorTutor do shim com SUMMA_NATIVO_RELOGIO_PROVA carimba timestamp e endedAt no instante congelado', async () => {
  const {fimMensagem, peca} = await rodarPassoDoTradutor({sufixo: 'tradutor-congelado', relogioProvaMs: INSTANTE_CONGELADO_MS});
  assert.ok(fimMensagem, 'o passo pelo SSE precisa emitir message_end');
  assert.equal(fimMensagem.message.timestamp, INSTANTE_CONGELADO_MS,
    'shim-boot.mjs tradutorTutor: agora() do tradutor usa o instante congelado (tutor-fake.mjs:533)');
  assert.equal(peca?.endedAt, INSTANTE_CONGELADO_MS,
    'tutor-fake.mjs:622 peca.endedAt = agora() no instante congelado');
  /* Lado fiel equivalente: o mesmo tradutor com agora fixo em INSTANTE. */
  const {criarTradutorTutor} = await import('../casca-real/tutor-fake.mjs');
  /** @type {any[]} */
  const eventosFiel = [];
  const tradutorFiel = criarTradutorTutor({emitir: (e) => eventosFiel.push(e), conversationId: 'fiel', agora: () => INSTANTE_CONGELADO_MS});
  tradutorFiel.abrirTurno('run-fiel', '');
  tradutorFiel.receberSse('session.step.started', {assistantMessageID: 'msg_a'});
  tradutorFiel.receberSse('session.tool.called', {assistantMessageID: 'msg_a', id: 'call_1', name: 'buscar', input: {query: 'x'}});
  tradutorFiel.receberSse('session.tool.success', {id: 'call_1', content: [{type: 'text', text: 'ok'}]});
  tradutorFiel.receberSse('session.text.delta', {assistantMessageID: 'msg_a', delta: 'Oi'});
  tradutorFiel.receberSse('session.step.ended', {assistantMessageID: 'msg_a'});
  const fimFiel = eventosFiel.find((e) => e.type === 'message_end');
  const pecaFiel = fimFiel?.message?.content?.find((parte) => parte?.type === 'toolCall');
  assert.equal(fimMensagem.message.timestamp, fimFiel.message.timestamp, 'timestamp igual dos dois lados no mesmo instante');
  assert.equal(peca?.endedAt, pecaFiel?.endedAt, 'endedAt da peça igual dos dois lados no mesmo instante');
});

test('tradutorTutor sem SUMMA_NATIVO_RELOGIO_PROVA usa a hora real entre o antes e o depois', async () => {
  const {fimMensagem, peca, faixa} = await rodarPassoDoTradutor({sufixo: 'tradutor-real'});
  assert.ok(fimMensagem, 'o passo pelo SSE precisa emitir message_end');
  entre(fimMensagem.message.timestamp, faixa, 'tradutorTutor message.timestamp sem prova');
  entre(peca?.endedAt, faixa, 'tradutorTutor peca.endedAt sem prova');
});

test('preload do relógio de prova: shim lê o global injetado antes do invoke (sem env do invoke, congela)', async () => {
  const {fimMensagem, peca} = await rodarPassoDoTradutor({
    sufixo: 'tradutor-preload', relogioProvaMs: null, relogioInjetado: INSTANTE_CONGELADO_MS,
  });
  assert.ok(fimMensagem, 'o passo pelo SSE precisa emitir message_end');
  assert.equal(fimMensagem.message.timestamp, INSTANTE_CONGELADO_MS,
    'relogioProvaMs nasce do global do preload (shim-boot.mjs:228) sem depender do invoke');
  assert.equal(peca?.endedAt, INSTANTE_CONGELADO_MS);
});
