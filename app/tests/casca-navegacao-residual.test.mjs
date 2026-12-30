// @ts-check
/* Resíduo das guardas de navegação como a 1.5.3: encerramento (`live.quitting`
   em boot-host.mts:261,384 e main.cjs:287), `freeSessionId` no escopo de
   atividade, publish de peça durante navegação
   (`err.activity.sessionChangedNotPublished`), `while(freeMutation)` no
   activityMutate, `templateHash` da prévia, `bookReferenceExists` por lstat,
   `save-state` adiando o persist na mutação Livre e `sendText` com `causeArg`.
   Testes comportamentais no shim real e nas fábricas em Node, com invoke fake. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarSessoesLivres} from '../casca-real/livre-metodos.mjs';
import {criarMetodosCartaoAtividades} from '../casca-real/cartao-atividades-shim.mjs';
import {criarHostRevisao} from '../casca-real/revisao-shim.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';

const ID_LIVRE = 'mesa-free';
const PDF_BASE64 = Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64');
const TROCA = 'Aguarde a troca de sessão terminar.';
const OPERACAO = 'Aguarde a operação em andamento terminar.';
const SESSAO_MUDOU = 'A sessão mudou.';
const NAO_PUBLICADA = 'A sessão mudou; a atividade não foi publicada.';
const REABRIR = 'A sessão mudou; reabra a atividade.';
const LIVRO_SUMIU = 'O livro deste cartão não está mais no Livros. Nada foi gravado.';
const SPEC = {title: 'Contador', objective: 'Contar', alternativeMarkdown: 'some', html: '<p>1</p>', js: ''};
const SPEC_PECA = {
  title: 'Busca binária', objective: 'Achar o passo', alternativeMarkdown: 'Busca binária.',
  html: '', css: '', js: '', katex: false,
  peca: {kit: 'roteiro', titulo: 'Busca binária', arquivo: 'busca.mjs', linguagem: 'JavaScript',
    codigo: ['const meio = 0;'], entradas: {}, roteiro: 'passo 1: comparar o meio.'},
};

function estadoCurso() {
  return {
    courseId: 'curso-b1', activeCourseId: 'curso-b1', session: 'tutor/ses_local_1',
    draft: '', study: {title: '', xopp: ''}, pdfs: [], pdfRotations: {},
    referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
    courseStates: {},
    free: {activeId: '', sessions: {}, workspaces: {}},
    quadro: {},
  };
}
function registroLivre(/** @type {string} */ id) {
  return {
    version: 2, id, title: `Sessão ${id}`, draft: '', nativePath: `free-session:${id}`,
    materials: [], promotion: null, rev: 0,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  };
}
function estadoLivre(/** @type {boolean} */ comS2 = false) {
  const sessao = {
    nativePath: 'free-session:s1', engine: 'opencode', draft: '',
    pdfs: [], pdfRotations: {}, study: {title: '', xopp: ''},
    referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
  };
  /** @type {Record<string, any>} */
  const sessions = {s1: sessao};
  /** @type {Record<string, any>} */
  const workspaces = {s1: registroLivre('s1')};
  if (comS2) {
    sessions.s2 = {...sessao, nativePath: 'free-session:s2'};
    workspaces.s2 = registroLivre('s2');
  }
  return {
    courseId: ID_LIVRE, activeCourseId: ID_LIVRE, session: 'free-session:s1',
    free: {activeId: 's1', sessions, workspaces},
    quadro: {'free:s1': {tabs: [], open: ''}},
    draft: '', study: {title: '', xopp: ''}, pdfs: [], pdfRotations: {},
    referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
  };
}

/** @param {number} ms */
const pausa = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

function comPrazo(/** @type {Promise<any>} */ promessa, /** @type {number} */ ms, /** @type {string} */ rotulo) {
  promessa.catch(() => {});
  let timer;
  const limite = new Promise((_, rejeitar) => {
    timer = setTimeout(() => rejeitar(new Error(`tempo esgotado em ${rotulo}`)), ms);
  });
  return Promise.race([promessa, limite]).finally(() => clearTimeout(timer));
}

async function rejeitaCom(/** @type {Promise<any>} */ promessa, /** @type {string} */ texto, /** @type {string} */ rotulo) {
  let erro = null;
  try {
    await comPrazo(promessa, 700, rotulo);
  } catch (capturado) {
    erro = capturado;
  }
  assert.ok(erro, `${rotulo}: esperava rejeição "${texto}"`);
  assert.equal(erro.message, texto, `${rotulo}: mensagem fiel`);
}

async function subirCasca({sufixo, estadoInicial, livros = [], livrosRegulares = livros, relatorioPdf = null}) {
  let estadoJson = JSON.stringify(estadoInicial);
  let configAtual = {courses: [{id: 'curso-b1', name: 'Básico', path: '/sintetico/b1'}]};
  /** @type {Array<[string, any]>} */
  const comandos = [];
  const loja = criarLojaAtividadesFake();
  /** @type {Map<string, string>} */
  const estudoGravado = new Map();
  /** @type {Map<string, {gate: Promise<void>, liberar: () => void, chegou: () => void}>} */
  const travas = new Map();
  /** @type {Map<string, (evento: any) => void>} */
  const ouvintesTauri = new Map();
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  // @ts-ignore seam do teste: escuta dos eventos Tauri (casca-save-flush etc.)
  globalThis.__TAURI__ = {
    event: {
      listen: (/** @type {string} */ canal, /** @type {(evento: any) => void} */ cb) => {
        ouvintesTauri.set(canal, cb);
        return Promise.resolve(() => {});
      },
    },
  };
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      comandos.push([comando, args]);
      const trava = travas.get(comando);
      if (trava) {
        trava.chegou();
        await trava.gate;
      }
      if (comando === 'casca_config') {
        return {dir: '/sintetico', platform: 'darwin', estadoJson, medir: false, pdf: null, livre: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false, systemLocale: 'pt-BR'};
      }
      if (comando === 'casca_config_ler') return {existe: true, config: JSON.parse(JSON.stringify(configAtual)), vault_existe: false};
      if (comando === 'casca_config_gravar') { configAtual = JSON.parse(args.configJson); return {ok: true}; }
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_gravar_estado') { estadoJson = args.estadoJson; return null; }
      if (comando === 'casca_estudo_ler') return estudoGravado.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudoGravado.set(args.nome, args.texto); return null; }
      if (comando === 'casca_estudo_quarentenar') return null;
      if (comando && comando.startsWith('casca_atividade_loja_')) return loja.invoke(comando, args);
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      if (comando === 'casca_listar_pdfs') return [];
      if (comando === 'casca_curso_pdfs_listar') return [];
      if (comando === 'casca_curso_notas_listar') return [];
      if (comando === 'casca_livros_listar') return [...livros];
      if (comando === 'casca_livro_referencia_existe') return livrosRegulares.includes(args.id);
      if (comando === 'casca_stat_simples') return {tamanho: 10, mtimeMs: 0, ehArquivo: true};
      if (comando === 'casca_ggb_cache_ler') return '';
      if (comando === 'casca_ggb_cache_gravar') return null;
      if (comando === 'casca_ggb_guardados_ler') return [];
      if (comando === 'casca_ggb_guardados_gravar') return null;
      if (comando === 'casca_atividade_doc_gravar') return null;
      if (comando === 'casca_material_gerar_pdf') {
        return relatorioPdf ?? {ok: true, pdfBase64: PDF_BASE64, modelo: 'livre', opcoes: null, diagnosticos: []};
      }
      if (comando === 'casca_free_material_gravar') {
        return {path: `/sintetico/free/${args.sessaoId}/materials/${args.nome}`, bytes: Buffer.from(String(args.base64 || ''), 'base64').length};
      }
      if (comando === 'casca_copia_config_ler') return {};
      if (comando === 'casca_copia_recuperar') return [];
      if (comando === 'casca_copia_atividade') return 0;
      if (comando === 'casca_fechar_janela') return null;
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?navegacao-residual-${sufixo}`);
  const desk = globalThis.window.desk;
  return {
    desk,
    comandos,
    estadoAtual: () => JSON.parse(estadoJson),
    disparar(/** @type {string} */ canal, /** @type {any} */ payload = undefined) {
      const cb = ouvintesTauri.get(canal);
      assert.ok(cb, `ouvinte Tauri registrado para ${canal}`);
      cb({payload});
    },
    bloquear(/** @type {string} */ comando) {
      let liberarGate = () => {};
      let chegou = () => {};
      const gate = new Promise((resolver) => { liberarGate = resolver; });
      const chegada = new Promise((resolver) => { chegou = resolver; });
      const trava = {gate, chegou, liberar: () => { if (travas.get(comando) === trava) travas.delete(comando); liberarGate(); }};
      travas.set(comando, trava);
      return {liberar: () => trava.liberar(), chegada: () => chegada};
    },
  };
}
function capturarIntervalos() {
  const original = globalThis.setInterval;
  /** @type {Array<{fn: () => void, ms: number}>} */
  const registrados = [];
  // @ts-ignore seam do teste: os timers do shim não disparam sozinhos no Node
  globalThis.setInterval = (/** @type {() => void} */ fn, /** @type {number} */ ms) => {
    registrados.push({fn, ms});
    return {unref() { return this; }, ref() { return this; }, hasRef() { return false; }};
  };
  return {registrados, restaurar: () => { globalThis.setInterval = original; }};
}
function estudioEmMemoria() {
  const estudio = new Map();
  const loja = criarLojaAtividadesFake();
  /** @type {string[]} */
  const comandos = [];
  return {
    estudio,
    comandos,
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      comandos.push(comando);
      if (comando === 'casca_estudo_ler') return estudio.get(args.nome) ?? null;
      if (comando === 'casca_estudo_gravar') { estudio.set(args.nome, args.texto); return null; }
      if (comando === 'casca_atividade_doc_gravar') return null;
      if (comando && comando.startsWith('casca_atividade_loja_')) return loja.invoke(comando, args);
      return null;
    },
  };
}

test('live.quitting: encerramento zera escopo de atividade/prévia e pula o timer de backup (boot-host.mts:261,384; main.cjs:287)', async () => {
  const intervalos = capturarIntervalos();
  try {
    const casca = await subirCasca({sufixo: 'quitting', estadoInicial: estadoLivre()});
    await casca.desk.init();
    await comPrazo(casca.desk.backupStatus(), 1000, 'backupStatus');
    const timer = intervalos.registrados.find((t) => t.ms === 60000);
    assert.ok(timer, 'o timer de 60 s do backup automático foi registrado');
    const escopo = await comPrazo(casca.desk.activityScope(), 1000, 'activityScope antes de encerrar');
    assert.equal(typeof escopo.scopeRef, 'string');
    const pedido = {title: 'Aula', markdown: '# Óptica', revision: 'r1', requestId: 'req-antes', model: 'livre', options: {}};
    const previaAntes = await comPrazo(casca.desk.materialPreview(pedido), 1000, 'materialPreview antes de encerrar');
    assert.equal(previaAntes.requestId, 'req-antes');

    casca.disparar('casca-save-flush');
    await pausa(10);
    await rejeitaCom(casca.desk.activityScope(), SESSAO_MUDOU, 'activityScope encerrando');
    await rejeitaCom(casca.desk.activityList(), SESSAO_MUDOU, 'activityList encerrando');
    await rejeitaCom(
      casca.desk.materialPreview({...pedido, requestId: 'req-depois'}),
      SESSAO_MUDOU, 'materialPreview encerrando',
    );
    casca.comandos.length = 0;
    timer.fn();
    await pausa(30);
    assert.equal(casca.comandos.filter(([comando]) => comando === 'casca_copia_config_ler').length, 0,
      'encerrando o timer de backup não chama o automático');

    const host = criarHostRevisao({
      escopoAtual: () => ({cursoId: 'curso-b1', conversaId: 'sessao-1', geracao: 1}),
      emNavegacao: () => false,
      emEncerramento: () => true,
      livre: () => false,
      normalizarItem: (/** @type {any} */ bruto) => bruto,
      salvarItem: async (_escopo, /** @type {any} */ item) => [item],
      nucleoRevisao: nucleos.review,
      registrarReal: () => {},
      timeoutMs: 30,
    });
    host.aoPropor(() => {});
    await assert.rejects(
      host.propor({question: 'Quanto é 2+2?', attempt: '', difficulty: ''}),
      /A sessão mudou; a proposta de revisão não foi gravada\./,
      'a proposta de revisão também respeita live.quitting',
    );
  } finally {
    intervalos.restaurar();
  }
});
test('freeSessionId entra no escopo de atividade só na Livre (activityScopeIsCurrent, boot-host.mts:261)', async () => {
  let sessaoLivre = 's1';
  const mundo = estudioEmMemoria();
  const cartao = criarMetodosCartaoAtividades({
    invoke: mundo.invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: 'free-session:s1'}),
    cursoAtual: () => ({id: ID_LIVRE, name: 'Livre'}),
    freeSessionId: () => sessaoLivre,
  });
  const escopo1 = await cartao.metodos.activityScope();
  assert.equal(escopo1.freeSessionId, 's1', 'o escopo carrega freeSessionId');
  sessaoLivre = 's2';
  const escopo2 = await cartao.metodos.activityScope();
  assert.notEqual(escopo2.scopeRef, escopo1.scopeRef, 'trocar de sessão Livre muda o scopeRef');
  await rejeitaCom(
    cartao.publicarAtividadeDaPonte({scopeRef: escopo1.scopeRef, spec: SPEC, toolCallId: 'tc-livre'}),
    NAO_PUBLICADA, 'escopo Livre vencido',
  );

  let sessaoLivreCurso = 's1';
  const cartaoCurso = criarMetodosCartaoAtividades({
    invoke: estudioEmMemoria().invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: 'tutor/ses_local_1'}),
    cursoAtual: () => ({id: 'curso-b1', name: 'Básico'}),
    freeSessionId: () => sessaoLivreCurso,
  });
  const curso1 = await cartaoCurso.metodos.activityScope();
  sessaoLivreCurso = 's2';
  const curso2 = await cartaoCurso.metodos.activityScope();
  assert.equal(curso2.scopeRef, curso1.scopeRef, 'fora da Livre freeSessionId não entra na identidade');

  const casca = await subirCasca({sufixo: 'free-id', estadoInicial: estadoLivre(true)});
  await casca.desk.init();
  const boot1 = await comPrazo(casca.desk.activityScope(), 1000, 'activityScope Livre s1');
  assert.equal(boot1.courseId, ID_LIVRE);
  assert.equal(boot1.freeSessionId, 's1');
  await comPrazo(casca.desk.openSession('free-session:s2'), 1500, 'openSession s2');
  const boot2 = await comPrazo(casca.desk.activityScope(), 1000, 'activityScope Livre s2');
  assert.equal(boot2.freeSessionId, 's2');
  assert.notEqual(boot2.scopeRef, boot1.scopeRef, 'trocar a sessão Livre ativa invalida o escopo');

  let sessaoRevisao = 's1';
  const host = criarHostRevisao({
    escopoAtual: () => ({cursoId: ID_LIVRE, conversaId: 'free-session:s1', geracao: 1, freeSessionId: sessaoRevisao}),
    emNavegacao: () => false,
    emEncerramento: () => false,
    livre: () => false,
    turnosDoAluno: async () => { sessaoRevisao = 's2'; return []; },
    normalizarItem: (/** @type {any} */ bruto) => bruto,
    salvarItem: async (_escopo, /** @type {any} */ item) => [item],
    nucleoRevisao: nucleos.review,
    registrarReal: () => {},
    timeoutMs: 30,
  });
  host.aoPropor(() => {});
  const revisao = await host.propor({question: 'Quanto é 2+2?', attempt: '', difficulty: ''});
  assert.equal(revisao.reason, 'session',
    'a proposta de revisão na Livre compara freeSessionId como activityScopeIsCurrent');
});
test('publish de peça durante navegação recusa sessionChangedNotPublished; spec comum recusa busy.operation', async () => {
  const sessoes = criarSessoesLivres({
    gravarEstado: async () => {},
    aoEncerrarMutacao: () => {},
    textosOcupado: () => ({operacao: OPERACAO, troca: TROCA}),
    agoraIso: () => '2026-01-01T00:00:00.000Z',
    novoId: () => 'id-1',
    novoCaminhoNativo: async () => 'free-session:x',
    enginePadrao: () => 'opencode',
    enginesVisiveis: () => ['opencode'],
    registrarReal: () => {},
    registrarChamada: () => {},
  });
  const mundo = estudioEmMemoria();
  const cartao = criarMetodosCartaoAtividades({
    invoke: mundo.invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: 'sess-1'}),
    cursoAtual: () => ({id: 'curso-b1'}),
    emNavegacao: () => sessoes.navegacaoAtiva(),
    mutacaoAtiva: () => sessoes.mutacaoAtiva(),
    esperarMutacao: () => sessoes.esperarMutacao(),
    comMutacao: (/** @type {string} */ rotulo, /** @type {any} */ fn) => sessoes.comMutacao(rotulo, fn),
    montarCorpoPeca: (/** @type {any} */ peca) => `<div id="mesa-activity-root">${peca.titulo}</div>`,
    cssRoteiroPeca: () => '',
    idiomaAtividade: () => 'pt-BR',
    /* `checkPiece` do host fiel (`desk/activity-host.cjs:107-110`): sem ele o
       publish de peça recusa `err.activity.pieceRecording`. */
    checkPiece: async () => 1,
  });
  const escopo = await cartao.capturarEscopoAtividade();
  let soltarNav = () => {};
  const navegando = sessoes.comNavegacao(() => new Promise((resolver) => { soltarNav = resolver; }));
  await rejeitaCom(
    cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: SPEC_PECA, toolCallId: 'tc-peca-nav'}),
    NAO_PUBLICADA, 'peça durante navegação',
  );
  await rejeitaCom(
    cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: SPEC, toolCallId: 'tc-comum-nav'}),
    OPERACAO, 'spec comum durante navegação',
  );
  soltarNav();
  await comPrazo(navegando, 1000, 'fim da navegação');
  const peca = await comPrazo(
    cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: SPEC_PECA, toolCallId: 'tc-peca-fora'}),
    1000, 'peça fora da navegação',
  );
  assert.ok(peca && typeof peca.id === 'string' && peca.id, 'fora da navegação a peça publica');
  assert.equal(peca.pieceCallId, 'tc-peca-fora');
});
test('activityMutate espera toda a mutação Livre mesmo com navegação em voo (while(freeMutation), desk-guards-host.cjs:43)', async () => {
  let mutacaoAtiva = true;
  let emNav = true;
  let liberar = () => {};
  const espera = new Promise((resolver) => { liberar = resolver; });
  let esperou = false;
  const mundo = estudioEmMemoria();
  const cartao = criarMetodosCartaoAtividades({
    invoke: mundo.invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: 'sess-1'}),
    cursoAtual: () => ({id: 'curso-b1'}),
    emNavegacao: () => emNav,
    mutacaoAtiva: () => mutacaoAtiva,
    esperarMutacao: () => { esperou = true; return espera; },
    comMutacao: async (_rotulo, /** @type {any} */ fn) => {
      if (mutacaoAtiva || emNav) throw new Error(OPERACAO);
      return fn();
    },
  });
  const escopo = await cartao.capturarEscopoAtividade();
  const publicando = cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: SPEC, toolCallId: 'tc-both'});
  publicando.catch(() => {});
  await pausa(20);
  assert.equal(esperou, true, 'com mutação e navegação ativas ainda espera a mutação');
  assert.equal(mundo.comandos.includes('casca_atividade_doc_gravar'), false, 'não grava antes de terminar a mutação');
  mutacaoAtiva = false;
  liberar();
  await rejeitaCom(publicando, OPERACAO, 'depois da mutação, navegação em voo recusa busy.operation');

  /* O despertar da espera não libera enquanto a mutação continua ativa. */
  let chamadasEspera = 0;
  let liberar2 = () => {};
  const espera2 = new Promise((resolver) => { liberar2 = resolver; });
  mutacaoAtiva = true;
  emNav = false;
  const mundo2 = estudioEmMemoria();
  const cartao2 = criarMetodosCartaoAtividades({
    invoke: mundo2.invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: 'sess-1'}),
    cursoAtual: () => ({id: 'curso-b1'}),
    emNavegacao: () => emNav,
    mutacaoAtiva: () => mutacaoAtiva,
    esperarMutacao: () => {
      chamadasEspera += 1;
      return chamadasEspera === 1 ? Promise.resolve() : espera2;
    },
    comMutacao: async (_rotulo, /** @type {any} */ fn) => {
      if (mutacaoAtiva || emNav) throw new Error(OPERACAO);
      return fn();
    },
  });
  const escopo2 = await cartao2.capturarEscopoAtividade();
  const publicando2 = cartao2.publicarAtividadeDaPonte({scopeRef: escopo2.scopeRef, spec: SPEC, toolCallId: 'tc-rewaits'});
  publicando2.catch(() => {});
  await pausa(20);
  assert.ok(chamadasEspera >= 2, 're-espera enquanto a mutação continua ativa');
  mutacaoAtiva = false;
  liberar2();
  const publicado = await comPrazo(publicando2, 1000, 'publicação depois da mutação');
  assert.ok(publicado && typeof publicado.id === 'string' && publicado.id);
});
test('templateHash da prévia do material é MATERIAL_TEMPLATE_VERSION (material-pdf.cjs:121,365)', async () => {
  const {montarRelatorioMaterial} = await import('../casca-real/material-relatorio.mjs');
  const versaoFiel = 'material-2026-11-05.1';
  const relatorio = montarRelatorioMaterial({
    diagnosticos: [], transbordos: [], contagemMatematica: 0,
    modelInfo: {model: 'livre', options: {}, columns: 1, columnsAuto: false, columnsLabel: '', fit: null},
    templateHash: versaoFiel,
  });
  assert.equal(relatorio.templateHash, versaoFiel);
  const imprimir = await import('node:fs').then((fs) => fs.readFileSync(
    new URL('../casca-real/material-print.mjs', import.meta.url), 'utf8',
  ));
  assert.match(imprimir, /templateHash:\s*materialTemplateHash\(\)/, 'a página publica materialTemplateHash()');
  const casca = await subirCasca({
    sufixo: 'template-hash', estadoInicial: estadoCurso(),
    relatorioPdf: {ok: true, pdfBase64: PDF_BASE64, modelo: 'livre', opcoes: null, diagnosticos: [], ...relatorio},
  });
  await casca.desk.init();
  const ok = await comPrazo(
    casca.desk.materialPreview({title: 'Aula', markdown: '# Óptica', revision: 'r1', requestId: 'req-hash', model: 'livre', options: {}}),
    1000, 'materialPreview com templateHash',
  );
  assert.equal(ok.templateHash, versaoFiel);
});
test('review-save confere bookReferenceExists por lstat: livro em link simbólico não conta (review.cjs:150-158)', async () => {
  const id = 'a'.repeat(64);
  const chave = `livro:${id}`;
  const item = (/** @type {string} */ pergunta) => ({
    question: pergunta, attempt: '', difficulty: '', ref: {name: 'Livro', page: 1, path: chave},
  });
  const link = await subirCasca({sufixo: 'livro-link', estadoInicial: estadoCurso(), livros: [id], livrosRegulares: []});
  await link.desk.init();
  await rejeitaCom(
    link.desk.reviewSave({mode: 'add', courseId: chave, item: item('Q link?')}),
    LIVRO_SUMIU, 'add de livro que é link simbólico',
  );
  const regular = await subirCasca({sufixo: 'livro-regular', estadoInicial: estadoCurso(), livros: [id], livrosRegulares: [id]});
  await regular.desk.init();
  const salvo = await comPrazo(
    regular.desk.reviewSave({mode: 'add', courseId: chave, item: item('Q regular?')}),
    1000, 'add de livro regular',
  );
  assert.ok(Array.isArray(salvo) && salvo.some((n) => n.question === 'Q regular?'));
});
test('save-state durante mutação Livre atualiza a memória e adia o persist (course-state-host.cjs:83)', async () => {
  const casca = await subirCasca({sufixo: 'save-adiado', estadoInicial: estadoLivre()});
  await casca.desk.init();
  const trava = casca.bloquear('casca_material_gerar_pdf');
  const salvando = casca.desk.freeSaveMaterial({title: 'Aula', markdown: '# Óptica'});
  await comPrazo(trava.chegada(), 1000, 'mutação Livre bloqueada');
  try {
    const antes = casca.estadoAtual().draft;
    await comPrazo(casca.desk.save({draft: 'rascunho durante mutação'}), 500, 'save-state durante mutação Livre');
    assert.equal(casca.estadoAtual().draft, antes, 'a gravação fica adiada enquanto a mutação Livre está ativa');
  } finally {
    trava.liberar();
    await comPrazo(salvando, 1500, 'fim da mutação Livre');
  }
  assert.equal(casca.estadoAtual().draft, 'rascunho durante mutação', 'o persist adiado grava o estado mais novo');
});
test('causeArg achata a causa como error-detail.mjs fiel (caminho pessoal e marcas)', async () => {
  const {causaArg} = await import('../casca-real/erro-detalhe.mjs');
  assert.equal(
    causaArg(new Error("EACCES: permission denied, open '/Users/ana/a.pdf'")),
    "EACCES: permission denied, open '…/a.pdf'",
  );
  const marcada = '\uE000err.x\uE001cause\uE001falha';
  assert.equal(causaArg(new Error(marcada)), marcada, 'causa já marcada volta intacta');
  assert.equal(causaArg(new Error('falha a\uE001b')), 'falha a b', 'separador vira espaço');
  assert.equal(causaArg(new Error('falha\uE002x')), 'falhax', 'escape solto sai');
});
test('escopo: voltar à mesma sessão Livre e saveConfig não revivem scopeRef (activity-host.cjs:40-53,215; boot-ipc-host.mts:153; tutor-bridge-host.cjs:109-110)', async () => {
  const casca = await subirCasca({sufixo: 'escopo-volta', estadoInicial: estadoLivre(true)});
  const init = await comPrazo(casca.desk.init(), 1500, 'init');
  const config = init?.config || {courses: [{id: 'curso-b1', name: 'Básico', path: '/sintetico/b1'}]};
  const s1 = await comPrazo(casca.desk.activityScope(), 1000, 'scope s1');
  await comPrazo(casca.desk.openSession('free-session:s2'), 1500, 'open s2');
  const s2 = await comPrazo(casca.desk.activityScope(), 1000, 'scope s2');
  assert.notEqual(s2.scopeRef, s1.scopeRef, 'trocar de sessão Livre gera scopeRef novo');
  await comPrazo(casca.desk.openSession('free-session:s1'), 1500, 'open s1 de volta');
  const s1Volta = await comPrazo(casca.desk.activityScope(), 1000, 'scope s1 volta');
  assert.notEqual(s1Volta.scopeRef, s1.scopeRef, 'voltar à mesma conversa Livre não revive o scopeRef antigo (activity-host.cjs:40-46,53)');
  await rejeitaCom(
    casca.desk.activityPublishPreview({scopeRef: s1.scopeRef, previaId: 'prv-naoexiste12'}),
    REABRIR, 'scopeRef anterior à volta é recusado (activity-host.cjs:49-52)',
  );
  await comPrazo(casca.desk.saveConfig(config), 1500, 'saveConfig');
  const depoisConfig = await comPrazo(casca.desk.activityScope(), 1000, 'scope depois config');
  assert.notEqual(depoisConfig.scopeRef, s1Volta.scopeRef, 'saveConfig invalida o escopo (stopBridge fiel)');
  await rejeitaCom(
    casca.desk.activityPublishPreview({scopeRef: s1Volta.scopeRef, previaId: 'prv-naoexiste12'}),
    REABRIR, 'scopeRef anterior ao saveConfig é recusado',
  );
});
