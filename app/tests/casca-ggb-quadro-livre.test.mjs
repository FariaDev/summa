// @ts-check
/* Quadro da sessão Livre e leitores abertos como a fiel:
   - `free-save-material` (`desk/free-host.cjs:75-76`): `focusFreeMaterial`
     (`free-session-host.cjs:184-192`) põe o material no primeiro leitor e
     limpa `quadro[free:<id>].open`; `persist()` (`persistFreeSession`,
     `:135-156`) refaz o quadro com `restoreFreeQuadro` (`:95-103`):
     materiais disponíveis + peças da conversa em ordem reversa +
     `restoreQuadro`.
   - `free-open-pdf` (`free-host.cjs:46-47`): o mesmo `focusFreeMaterial` +
     `persist()`.
   - `focusFreeMaterial` mantém no máximo dois leitores (`current.slice(0,2)`,
     `:188`): com 3+ abertos, o terceiro some. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';

const ID_LIVRE = 'mesa-free';
const RAIZ_S1 = '/sintetico/free/s1/materials';

/** Material sintético com a forma do registro livre. */
function materialLivre(/** @type {string} */ id, /** @type {string} */ nome, /** @type {string} */ sha) {
  return {
    id, name: nome, path: `${RAIZ_S1}/${nome}`, kind: 'generated', bytes: 10,
    sha256: sha.repeat(64), addedAt: '2026-01-01T00:00:00.000Z',
  };
}

/** Leitor de pdf sintético na forma do layout por sessão. */
function leitorLivre(/** @type {string} */ nome, /** @type {number} */ page) {
  return {
    path: `${RAIZ_S1}/${nome}`, page, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0,
    invert: false, minimized: false,
  };
}

/** Atividades sintéticas: peças em ordem cronológica, uma sem peça, outra de outra conversa. */
function atividadesLivre() {
  const base = {version: 1, generation: 1, courseId: ID_LIVRE, toolCallId: 'call', scopeRef: 'esc', createdAt: 1};
  return {
    items: [
      {...base, id: 'act-velha', hash: 'h1', conversationId: 'free-session:s1', pieceCallId: 'call-velha'},
      {...base, id: 'act-nova', hash: 'h2', conversationId: 'free-session:s1', pieceCallId: 'call-nova'},
      {...base, id: 'act-nova', version: 2, hash: 'h3', conversationId: 'free-session:s1', pieceCallId: 'call-nova'},
      {...base, id: 'act-sem-peca', hash: 'h4', conversationId: 'free-session:s1'},
      {...base, id: 'act-outra', hash: 'h5', conversationId: 'free-session:s2', pieceCallId: 'call-outra'},
    ],
    states: {}, previews: [], generations: {},
  };
}

/** Estado inicial da Livre com 3 leitores abertos, 3 materiais (um sumiu) e peça aberta. */
function estadoLivreComTresLeitores() {
  return {
    courseId: ID_LIVRE,
    activeCourseId: ID_LIVRE,
    free: {
      activeId: 's1',
      sessions: {
        s1: {
          nativePath: 'free-session:s1', engine: 'opencode', draft: '',
          pdfs: [leitorLivre('antigo1.pdf', 1), leitorLivre('antigo2.pdf', 2), leitorLivre('antigo3.pdf', 3)],
          pdfRotations: {}, study: {title: '', xopp: ''}, referenceVisible: true,
          chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
        },
      },
      workspaces: {
        s1: {
          version: 2, id: 's1', title: 'Sessão s1', draft: '', nativePath: 'free-session:s1',
          materials: [
            materialLivre('m_antigo1', 'antigo1.pdf', 'a'),
            materialLivre('m_antigo2', 'antigo2.pdf', 'b'),
            materialLivre('m_sumiu', 'sumiu.pdf', 'c'),
          ],
          promotion: null, rev: 0,
          createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    },
    quadro: {'free:s1': {tabs: [], open: 'act-velha'}},
  };
}

/**
 * Sobe o shim real com invoke fake e estudo em memória; os materiais
 * existentes no `stat` são os antigos disponíveis, o Aula.pdf gerado e o
 * Importado.pdf copiado.
 * @param {{sufixo: string, estadoInicial: Record<string, any>, pdfEscolhido?: string | null}} opcoes
 */
async function subirCasca({sufixo, estadoInicial, pdfEscolhido = null}) {
  let estadoJson = JSON.stringify(estadoInicial);
  const estudio = new Map();
  const lojaAtividades = criarLojaAtividadesFake();
  lojaAtividades.semearPlano(atividadesLivre());
  const existentes = new Set([
    `${RAIZ_S1}/antigo1.pdf`, `${RAIZ_S1}/antigo2.pdf`, `${RAIZ_S1}/Aula.pdf`,
    `${RAIZ_S1}/Importado.pdf`, `${RAIZ_S1}/Solto.pdf`,
  ]);
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_config') {
        return {dir: '/sintetico', platform: 'darwin', estadoJson, medir: false, pdf: null, livre: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false};
      }
      if (comando === 'casca_config_ler') return {existe: true, config: {courses: []}, vault_existe: false};
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_gravar_estado') { estadoJson = args.estadoJson; return null; }
      if (comando === 'casca_material_gerar_pdf') {
        return {ok: true, pdfBase64: Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64'), modelo: null, opcoes: null};
      }
      if (comando === 'casca_free_material_gravar') {
        return {
          path: `/sintetico/free/${args.sessaoId}/materials/${args.nome}`,
          bytes: Buffer.from(String(args.base64 || ''), 'base64').length,
        };
      }
      if (comando === 'casca_escolher') return pdfEscolhido ? {caminho: pdfEscolhido} : null;
      if (comando === 'casca_pdf_soltado_validar') {
        return {name: String(args.caminho).split('/').at(-1), path: args.caminho};
      }
      if (comando === 'ler_pdf') return Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64');
      if (comando === 'casca_stat_simples') {
        return existentes.has(args.caminho) ? {tamanho: 10, mtimeMs: 0, ehArquivo: true} : null;
      }
      if (comando === 'casca_ggb_cache_ler') return '';
      if (comando === 'casca_ggb_cache_gravar') return null;
      if (comando === 'casca_ggb_cache_apagar') return null;
      if (comando === 'casca_ggb_guardados_ler') return [];
      if (comando === 'casca_ggb_guardados_gravar') return null;
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_estudo_ler') return estudio.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudio.set(args.nome, args.texto); return null; }
      if (comando && comando.startsWith('casca_atividade_loja_')) return lojaAtividades.invoke(comando, args);
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      if (comando === 'casca_listar_pdfs') return [];
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?ggb-quadro-livre-${sufixo}`);
  const desk = globalThis.window.desk;
  return {desk, estadoAtual: () => JSON.parse(estadoJson)};
}

const TABS_ESPERADAS = ['m_antigo1', 'm_antigo2', 'materials/Aula.pdf', 'act-nova', 'act-velha'];

test('Livre: aoMaterialLivreGerado limpa open, refaz quadro com materiais/atividades e mantém as outras abas', async () => {
  const {desk, estadoAtual} = await subirCasca({sufixo: 'material-gerado', estadoInicial: estadoLivreComTresLeitores()});
  const inicial = await desk.init();
  assert.deepEqual(inicial.state.quadro['free:s1'], {tabs: ['m_antigo1', 'm_antigo2', 'act-nova', 'act-velha'], open: 'act-velha'},
    'a hidratação restaura o quadro com materiais disponíveis e peças');

  const salvoMaterial = await desk.freeSaveMaterial({title: 'Aula', markdown: '# Óptica'});
  assert.equal(salvoMaterial.saved, true);
  const novo = leitorLivre('Aula.pdf', 1);
  const segundo = leitorLivre('antigo2.pdf', 2);
  const estado = estadoAtual();
  assert.deepEqual(estado.free.sessions.s1.pdfs, [novo, segundo, leitorLivre('antigo3.pdf', 3), leitorLivre('antigo1.pdf', 1)],
    'o material gerado entra no primeiro leitor, e o que estava ali continua numa aba');
  assert.deepEqual(estado.quadro['free:s1'], {tabs: TABS_ESPERADAS, open: 'materials/Aula.pdf'},
    'persistFreeSession refaz o quadro com os materiais disponíveis e as atividades, e o open limpo deixa o leitor novo abrir (free-host.cjs:75-76)');
  assert.equal(salvoMaterial.data.workspace.quadroOpen, 'materials/Aula.pdf',
    'o workspace devolve a peça aberta do quadro refeito');
  assert.equal(estado.free.sessions.s1.quadroOpen, 'materials/Aula.pdf');
});

test('Livre: freeOpenPdf mantém as outras abas, limpa open e refaz o quadro com atividades', async () => {
  const {desk, estadoAtual} = await subirCasca({
    sufixo: 'open-pdf', estadoInicial: estadoLivreComTresLeitores(), pdfEscolhido: '/origem/Importado.pdf',
  });
  await desk.init();
  const aberto = await desk.freeOpenPdf();
  assert.match(aberto.workspace.materials[2].path, /Importado\.pdf$/);
  const importado = aberto.workspace.materials.find((/** @type {any} */ item) => item.path.endsWith('/Importado.pdf'));
  assert.ok(importado, 'o PDF importado entrou no workspace');
  const estado = estadoAtual();
  assert.deepEqual(estado.free.sessions.s1.pdfs, [leitorLivre('Importado.pdf', 1), leitorLivre('antigo2.pdf', 2), leitorLivre('antigo3.pdf', 3), leitorLivre('antigo1.pdf', 1)],
    'freeOpenPdf entra no primeiro leitor e as outras abas ficam');
  assert.deepEqual(estado.quadro['free:s1'], {
    tabs: ['m_antigo1', 'm_antigo2', importado.id, 'act-nova', 'act-velha'], open: importado.id,
  }, 'freeOpenPdf limpa o open anterior e refaz o quadro com materiais disponíveis e atividades (free-host.cjs:46-47)');
  assert.equal(aberto.workspace.quadroOpen, importado.id);
  assert.equal(estado.free.sessions.s1.quadroOpen, importado.id);
});

test('Livre: openDroppedPDF no segundo leitor mantém as outras abas e refaz o quadro sem limpar o open', async () => {
  const {desk, estadoAtual} = await subirCasca({sufixo: 'soltado', estadoInicial: estadoLivreComTresLeitores()});
  await desk.init();
  const solto = await desk.openDroppedPDF({name: 'Solto.pdf', caminhoTauri: '/origem/Solto.pdf'}, 1);
  const importado = solto.data.workspace.materials.find((/** @type {any} */ item) => item.path.endsWith('/Solto.pdf'));
  assert.ok(importado, 'o PDF solto entrou nos materiais da sessão');
  const estado = estadoAtual();
  assert.deepEqual(estado.free.sessions.s1.pdfs, [leitorLivre('antigo1.pdf', 1), leitorLivre('Solto.pdf', 1), leitorLivre('antigo3.pdf', 3), leitorLivre('antigo2.pdf', 2)],
    'soltar no segundo leitor troca só ele (pdf-host.cjs:59), e o que estava ali continua numa aba');
  assert.deepEqual(estado.quadro['free:s1'], {
    tabs: ['m_antigo1', 'm_antigo2', importado.id, 'act-nova', 'act-velha'], open: 'act-velha',
  }, 'soltar no índice 1 não limpa a peça aberta e refaz o quadro com materiais disponíveis e atividades');
  assert.equal(solto.data.workspace.quadroOpen, 'act-velha');
  assert.equal(estado.free.sessions.s1.quadroOpen, 'act-velha');
});

test('Livre: a sessão com PDF gerado volta inteira ao reabrir o app', async () => {
  const {desk, estadoAtual} = await subirCasca({sufixo: 'gerado-antes', estadoInicial: estadoLivreComTresLeitores()});
  await desk.init();
  assert.equal((await desk.freeSaveMaterial({title: 'Aula', markdown: '# Óptica'})).saved, true);
  const gravado = estadoAtual();
  for (const tipo of ['generated', 'pdf']) {
    const estado = structuredClone(gravado);
    estado.free.workspaces.s1.materials.find((/** @type {any} */ item) => item.name === 'Aula.pdf').kind = tipo;
    const outra = await subirCasca({sufixo: `gerado-depois-${tipo}`, estadoInicial: estado});
    const inicial = await outra.desk.init();
    assert.equal(inicial.workspace?.sessionId, 's1', tipo);
    assert.ok(inicial.workspace.materials.some((/** @type {any} */ item) => item.name === 'Aula.pdf'), tipo);
  }
  assert.equal(gravado.free.workspaces.s1.materials.at(-1).kind, 'generated');
});
