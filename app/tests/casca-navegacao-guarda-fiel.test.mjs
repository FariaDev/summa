// @ts-check
/* Guarda de navegação da fiel (desk-guards-host.cjs:21-52 e chamadores):
   durante uma navegação em voo (`withHostNav`), gravações, envio ao tutor,
   anexo de PDF e outra navegação recusam com `err.busy.switch` ("Aguarde a
   troca de sessão terminar."); durante uma mutação Livre (`freeMutate`), as
   mesmas gravações e navegações recusam com `err.busy.operation` ("Aguarde a
   operação em andamento terminar."). O `save-state` fiel não tem `assertNoNav`
   (`desk-state-host.cjs:54`) e segue gravando durante a navegação; o
   `chat-attach-pdf` só tem `assertNoNav` (`boot-ipc-host.mts:98-100`). Os
   testes sobem o shim real em Node com invoke fake. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {identidadeBiblioteca} from '../casca-real/biblioteca-shim.mjs';
import {criarHostRevisao} from '../casca-real/revisao-shim.mjs';
import {gravarCartaoFake} from './apoio-cartoes.mjs';

const ID_LIVRE = 'mesa-free';
const PDF_BASE64 = Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64');
const TROCA = 'Aguarde a troca de sessão terminar.';
const OPERACAO = 'Aguarde a operação em andamento terminar.';

globalThis.__summaContarPaginasPdf = async () => 7;

function registroLivre(/** @type {string} */ id) {
  return {
    version: 2, id, title: `Sessão ${id}`, draft: '', nativePath: `free-session:${id}`,
    materials: [], promotion: null, rev: 0,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function estadoCurso(sessao = 'tutor/ses_local_1') {
  return {
    courseId: 'curso-b1', activeCourseId: 'curso-b1', session: sessao,
    draft: '', study: {title: '', xopp: ''}, pdfs: [], pdfRotations: {},
    referenceVisible: true, chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, ggbBase64: '',
    courseStates: {},
    free: {activeId: '', sessions: {}, workspaces: {}},
    quadro: {},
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

async function subirCasca({sufixo, estadoInicial, estudio = new Map(), livros = [], config = {courses: [{id: 'curso-b1', name: 'Básico', path: '/sintetico/b1'}]}}) {
  let estadoJson = JSON.stringify(estadoInicial);
  let configAtual = JSON.parse(JSON.stringify(config));
  /** @type {Map<string, string>} */
  const conversas = new Map();
  const nomeSessao = typeof estadoInicial.session === 'string' ? String(estadoInicial.session).split('/').pop() || '' : '';
  const uuidSessao = /^opencode-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/.exec(nomeSessao)?.[1];
  if (uuidSessao) {
    conversas.set(nomeSessao, JSON.stringify({
      schemaVersion: 1, engine: 'opencode', id: uuidSessao, nativeSessionId: null,
      nativeEstablished: false, courseId: String(estadoInicial.courseId || ''), started: 1700000000000, preview: '',
    }));
  }
  /** @type {Array<[string, any]>} */
  const comandos = [];
  /** @type {{comando: string, gate: Promise<void>, liberar: () => void, chegou: () => void} | null} */
  let bloqueio = null;
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = new URL('http://tauri.localhost/?lang=pt-BR');
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      comandos.push([comando, args]);
      if (bloqueio?.comando === comando) {
        const atual = bloqueio;
        atual.chegou();
        await atual.gate;
      }
      if (comando === 'casca_config') {
        return {dir: '/sintetico', platform: 'darwin', estadoJson, medir: false, pdf: null, livre: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false, systemLocale: 'pt-BR'};
      }
      if (comando === 'casca_config_ler') return {existe: true, config: JSON.parse(JSON.stringify(configAtual)), vault_existe: false};
      if (comando === 'casca_conversa_ler') return conversas.get(String(args.nome || '')) ?? null;
      if (comando === 'casca_conversa_gravar') {
        conversas.set(String(args.nome || ''), String(args.texto || ''));
        return `/sintetico/conversations/${String(args.nome || '')}`;
      }
      if (comando === 'casca_conversa_turno_ler') return null;
      if (comando === 'casca_config_gravar') { configAtual = JSON.parse(args.configJson); return {ok: true}; }
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_gravar_estado') { estadoJson = args.estadoJson; return null; }
      if (comando === 'casca_estudo_ler') return estudio.get(args.nome) ?? null;
      if (comando === 'casca_cartao_gravar') return gravarCartaoFake(estudio, args);
      if (comando === 'casca_estudo_gravar') { estudio.set(args.nome, args.texto); return null; }
      if (comando === 'casca_estudo_quarentenar') return null;
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      if (comando === 'casca_listar_pdfs') return [];
      if (comando === 'casca_curso_pdfs_listar') return [];
      if (comando === 'casca_curso_notas_listar') return [];
      if (comando === 'casca_livros_listar') return [...livros];
      if (comando === 'casca_livro_referencia_existe') return livros.includes(args.id);
      if (comando === 'casca_stat_simples') return {tamanho: 10, mtimeMs: 0, ehArquivo: true};
      if (comando === 'casca_ggb_cache_ler') return '';
      if (comando === 'casca_ggb_cache_gravar') return null;
      if (comando === 'casca_ggb_guardados_ler') return [];
      if (comando === 'casca_ggb_guardados_gravar') return null;
      if (comando === 'casca_atividade_doc_gravar') return null;
      if (comando === 'casca_pdf_soltado_validar') return {name: 'solto.pdf', path: args.caminho};
      if (comando === 'casca_chat_pdf_validar') return {name: 'Aula.pdf', path: args.caminho};
      if (comando === 'casca_chat_pdf_conceder') return {name: 'Aula.pdf', path: `${args.caminho}-real`};
      if (comando === 'casca_material_gerar_pdf') return {ok: true, pdfBase64: PDF_BASE64, modelo: 'livre', opcoes: null};
      if (comando === 'casca_free_material_gravar') {
        return {path: `/sintetico/free/${args.sessaoId}/materials/${args.nome}`, bytes: Buffer.from(String(args.base64 || ''), 'base64').length};
      }
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?navegacao-guarda-fiel-${sufixo}`);
  const desk = globalThis.window.desk;
  return {
    desk,
    comandos,
    estadoAtual: () => JSON.parse(estadoJson),
    bloquear(/** @type {string} */ comando) {
      let liberarGate = () => {};
      let chegou = () => {};
      const gate = new Promise((resolver) => { liberarGate = resolver; });
      const chegada = new Promise((resolver) => { chegou = resolver; });
      bloqueio = {comando, gate, chegou, liberar: () => { if (bloqueio?.comando === comando) bloqueio = null; liberarGate(); }};
      return {liberar: () => bloqueio?.comando === comando ? bloqueio.liberar() : liberarGate(), chegada: () => chegada};
    },
  };
}

const LAYOUT_PRESET = {
  action: 'upsert',
  preset: {name: 'Leitura', layout: {chatWidth: 390, calcHeight: 220, pdfSplit: 0.5, chatCollapsed: false, calculatorCollapsed: false, referenceVisible: true, minimized: [false, false]}},
};
const NOTA = {id: 'n1', kind: 'nota', quote: 'q', note: 'n', ref: {name: '', rel: '', path: '', page: 0}};
const ITEM_REVIEW = {question: 'Q?', attempt: '', difficulty: '', ref: {name: 'a.pdf', page: 1, path: '/sintetico/a.pdf'}};
const LIVRO_KEY = `livro:${'a'.repeat(64)}`;

function gravacoesBloqueadas(desk) {
  return [
    ['layout-presets-save', () => desk.layoutPresetsSave(LAYOUT_PRESET)],
    ['study-notes-save', () => desk.studyNotesSave({mode: 'add', item: NOTA})],
    ['study-notes-undo', () => desk.studyNotesUndo({token: 'x'})],
    ['review-save', () => desk.reviewSave({courseId: 'curso-b1', mode: 'add', item: ITEM_REVIEW})],
    ['review-undo', () => desk.reviewUndo({token: 'x', courseId: 'curso-b1'})],
    ['pdf-page-labels-save', () => desk.pdfPageLabelsSave({path: '/sintetico/prova.pdf', offset: 3})],
    ['open-dropped-pdf', () => desk.openDroppedPDF({name: 'solto.pdf', caminhoTauri: '/sintetico/solto.pdf'}, 0)],
    ['pi-prompt', () => desk.prompt({text: 'oi'})],
  ];
}

function navegacoes(desk) {
  return [
    ['new-session', () => desk.newSession({engine: 'opencode'})],
    ['open-session', () => desk.openSession('tutor/ses_local_1')],
    ['switch-course', () => desk.switchCourse('curso-b1')],
    ['library-chat-open', () => desk.libraryChatOpen(`chat-${'b'.repeat(32)}`)],
    ['study-search-open', () => desk.studySearchOpen({id: 'x'})],
    ['quadro-open-from-course', () => desk.quadroOpenFromCourse('act-fonte1')],
  ];
}

test('save-state durante navegação grava como a fiel (sem assertNoNav em desk-state-host.cjs:54)', async () => {
  const casca = await subirCasca({sufixo: 'save', estadoInicial: estadoCurso()});
  await casca.desk.init();
  const config = (await casca.desk.init()).config;
  const trava = casca.bloquear('casca_config_gravar');
  const navegando = casca.desk.saveConfig(config);
  await comPrazo(trava.chegada(), 1000, 'saveConfig bloqueado');
  const antes = casca.estadoAtual().draft;
  await comPrazo(casca.desk.save({draft: 'rascunho durante navegação'}), 1000, 'save-state');
  assert.equal(casca.estadoAtual().draft, 'rascunho durante navegação', 'save-state grava durante a navegação');
  assert.notEqual(casca.estadoAtual().draft, antes);
  trava.liberar();
  await comPrazo(navegando, 1000, 'fim da navegação');
});

test('gravações e envio durante navegação recusam com err.busy.switch', async () => {
  const casca = await subirCasca({sufixo: 'gravacoes', estadoInicial: estadoCurso()});
  const config = (await casca.desk.init()).config;
  const trava = casca.bloquear('casca_config_gravar');
  const navegando = casca.desk.saveConfig(config);
  await comPrazo(trava.chegada(), 1000, 'saveConfig bloqueado');
  try {
    for (const [nome, chamar] of gravacoesBloqueadas(casca.desk)) {
      await rejeitaCom(chamar(), TROCA, nome);
    }
    await rejeitaCom(casca.desk.attachChatPDF({name: 'Aula.pdf', caminhoTauri: '/sintetico/Aula.pdf'}), TROCA, 'chat-attach-pdf');
  } finally {
    trava.liberar();
    await comPrazo(navegando, 1000, 'fim da navegação');
  }
  assert.equal((await casca.desk.layoutPresetsSave(LAYOUT_PRESET)).presets.length, 1, 'depois da navegação grava');
  assert.equal((await casca.desk.attachChatPDF({name: 'Aula.pdf', caminhoTauri: '/sintetico/Aula.pdf'})).pages, 7, 'depois da navegação anexa');
});

test('outra navegação durante navegação recusa com err.busy.switch', async () => {
  const casca = await subirCasca({sufixo: 'nav-nav', estadoInicial: estadoCurso()});
  const config = (await casca.desk.init()).config;
  const trava = casca.bloquear('casca_config_gravar');
  const navegando = casca.desk.saveConfig(config);
  await comPrazo(trava.chegada(), 1000, 'saveConfig bloqueado');
  try {
    for (const [nome, chamar] of navegacoes(casca.desk)) {
      await rejeitaCom(chamar(), TROCA, nome);
    }
  } finally {
    trava.liberar();
    await comPrazo(navegando, 1000, 'fim da navegação');
  }
});

async function cenarioNavegacaoEmVoo({sufixo, estadoInicial, estudio, iniciar, bloqueado}) {
  const casca = await subirCasca({sufixo, estadoInicial, estudio});
  await casca.desk.init();
  const trava = casca.bloquear(bloqueado);
  const navegando = iniciar(casca.desk);
  await Promise.race([
    comPrazo(trava.chegada(), 1000, `${sufixo} bloqueado`),
    navegando.then(
      () => { throw new Error(`${sufixo}: navegação terminou sem alcançar ${bloqueado}`); },
      (erro) => { throw new Error(`${sufixo}: navegação falhou antes de ${bloqueado}: ${erro.message}`); },
    ),
  ]);
  try {
    await rejeitaCom(casca.desk.layoutPresetsSave(LAYOUT_PRESET), TROCA, `${sufixo}: gravação durante navegação`);
    await rejeitaCom(casca.desk.newSession({engine: 'opencode'}), TROCA, `${sufixo}: navegação concorrente`);
  } finally {
    trava.liberar();
    await comPrazo(navegando, 1500, `${sufixo}: fim da navegação`);
  }
}

test('switch-course em voo segura a navegação (err.busy.switch)', async () => {
  await cenarioNavegacaoEmVoo({
    sufixo: 'switch-voo', estadoInicial: estadoCurso(), bloqueado: 'casca_gravar_estado',
    iniciar: (desk) => desk.switchCourse(ID_LIVRE),
  });
});

test('new-session em voo segura a navegação (err.busy.switch)', async () => {
  await cenarioNavegacaoEmVoo({
    sufixo: 'new-voo', estadoInicial: estadoLivre(), bloqueado: 'casca_gravar_estado',
    iniciar: (desk) => desk.newSession({engine: 'opencode'}),
  });
});

test('open-session em voo segura a navegação (err.busy.switch)', async () => {
  await cenarioNavegacaoEmVoo({
    sufixo: 'open-voo', estadoInicial: estadoLivre(true), bloqueado: 'casca_gravar_estado',
    iniciar: (desk) => desk.openSession('free-session:s2'),
  });
});

test('library-chat-open em voo segura a navegação (err.busy.switch)', async () => {
  const id = (await identidadeBiblioteca(ID_LIVRE, 'free-session:s2')).id;
  await cenarioNavegacaoEmVoo({
    sufixo: 'library-voo', estadoInicial: estadoLivre(true), bloqueado: 'casca_gravar_estado',
    iniciar: (desk) => desk.libraryChatOpen(id),
  });
});

test('study-search-open em voo segura a navegação (err.busy.switch)', async () => {
  const estudio = new Map([['review.json', JSON.stringify({'curso-b1': [ITEM_REVIEW]})]]);
  const casca = await subirCasca({sufixo: 'search-voo', estadoInicial: estadoCurso(), estudio});
  await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'Q?'});
  assert.equal(busca.hits.length, 1);
  const trava = casca.bloquear('casca_listar_pdfs');
  const navegando = casca.desk.studySearchOpen({id: busca.hits[0].id});
  await comPrazo(trava.chegada(), 1000, 'study-search-open bloqueado');
  try {
    await rejeitaCom(casca.desk.layoutPresetsSave(LAYOUT_PRESET), TROCA, 'study-search-open: gravação durante navegação');
  } finally {
    trava.liberar();
    await comPrazo(navegando, 1500, 'study-search-open: fim da navegação');
  }
});

test('mutação Livre em voo recusa gravações e navegação com err.busy.operation', async () => {
  const casca = await subirCasca({sufixo: 'mutacao', estadoInicial: estadoLivre()});
  const config = (await casca.desk.init()).config;
  const trava = casca.bloquear('casca_material_gerar_pdf');
  const salvando = casca.desk.freeSaveMaterial({title: 'Aula', markdown: '# Óptica'});
  await comPrazo(trava.chegada(), 1000, 'freeSaveMaterial bloqueado');
  try {
    for (const [nome, chamar] of gravacoesBloqueadas(casca.desk)) {
      await rejeitaCom(chamar(), OPERACAO, nome);
    }
    for (const [nome, chamar] of [
      ['switch-course', () => casca.desk.switchCourse('curso-b1')],
      ['new-session', () => casca.desk.newSession({engine: 'opencode'})],
      ['open-session', () => casca.desk.openSession('free-session:s2')],
      ['library-chat-open', () => casca.desk.libraryChatOpen(`chat-${'c'.repeat(32)}`)],
      ['study-search-open', () => casca.desk.studySearchOpen({id: 'x'})],
      ['quadro-open-from-course', () => casca.desk.quadroOpenFromCourse('act-fonte1')],
      ['save-config', () => casca.desk.saveConfig(config)],
    ]) {
      await rejeitaCom(chamar(), OPERACAO, `${nome} durante mutação Livre`);
    }
  } finally {
    trava.liberar();
    await comPrazo(salvando, 1500, 'fim da mutação Livre');
  }
});

function estudioComCartaoPronto(/** @type {string} */ sessao) {
  const id = 'card-11111111-1111-1111-1111-111111111111';
  const chave = createHash('sha256').update(sessao).digest('hex').slice(0, 40);
  const cartao = {
    schemaVersion: 1, id, kind: 'quiz', session: sessao, createdAt: 1,
    question: 'Quanto é 2+2?', options: [{label: '3'}, {label: '4'}], correctValues: [2],
    state: {$: 'Card', answered: true, correct: true, dismissed: false, send: {$: 'SendState.NotSent'}, choice: '{"selected":[2]}'},
    answer: {selected: [2], text: ''},
  };
  return {
    id,
    estudio: new Map([['cards.json', JSON.stringify({sessions: {[chave]: {session: sessao, cards: [cartao]}}})]]),
  };
}

test('sendText do cartão durante navegação devolve retryable com err.busy.switch (como a fiel)', async () => {
  const sessao = '/sintetico/conversations/opencode-33333333-3333-4333-8333-333333333333.json';
  const {id, estudio} = estudioComCartaoPronto(sessao);
  const casca = await subirCasca({sufixo: 'cartao', estadoInicial: estadoCurso(sessao), estudio});
  const config = (await casca.desk.init()).config;
  const trava = casca.bloquear('casca_config_gravar');
  const navegando = casca.desk.saveConfig(config);
  await comPrazo(trava.chegada(), 1000, 'saveConfig bloqueado');
  try {
    const resultado = await comPrazo(casca.desk.cardConclude({id}), 1000, 'cardConclude');
    assert.equal(resultado.ok, false);
    assert.equal(resultado.retryable, true);
    assert.equal(resultado.error, TROCA);
  } finally {
    trava.liberar();
    await comPrazo(navegando, 1000, 'fim da navegação');
  }
});

test('proposta de revisão durante navegação é recusada como sessão mudada (scopeIsCurrent fiel)', async () => {
  let emNavegacao = true;
  const gravados = [];
  const host = criarHostRevisao({
    escopoAtual: () => ({cursoId: 'curso-b1', conversaId: 'sessao-1', geracao: 1}),
    emNavegacao: () => emNavegacao,
    livre: () => false,
    normalizarItem: (/** @type {any} */ bruto) => bruto,
    salvarItem: async (_escopo, /** @type {any} */ item) => { gravados.push(item); return [item]; },
    nucleoRevisao: nucleos.review,
    registrarReal: () => {},
    timeoutMs: 30,
  });
  host.aoPropor(() => {});
  await assert.rejects(
    host.propor({question: 'Quanto é 2+2?', attempt: '', difficulty: ''}),
    /A sessão mudou; a proposta de revisão não foi gravada\./,
  );
  emNavegacao = false;
  /* O prazo do host é um timer `unref()`: sem um timer ref'd no teste, o
     processo Node 22 do CI encerra o loop antes dos 30 ms e cancela o teste. */
  let prazoTeste = 0;
  const resultado = await Promise.race([
    host.propor({question: 'Quanto é 2+2?', attempt: '', difficulty: ''}),
    new Promise((resolver) => { prazoTeste = setTimeout(() => resolver(null), 200); }),
  ]);
  clearTimeout(prazoTeste);
  assert.equal(resultado?.status, 'pending', 'fora da navegação a proposta abre e só espera o prazo');
  host.cancelarTudo('session');
  assert.equal(gravados.length, 0);
});

test('chat-attach-pdf e review-save do livro não são barrados pela mutação Livre (como a fiel)', async () => {
  /* O livro precisa existir no Livros: `review-save` fiel confere
     `bookReferenceExists` antes das guardas (`study-records-host.cjs:117`). */
  const casca = await subirCasca({sufixo: 'excecoes', estadoInicial: estadoLivre(), livros: [LIVRO_KEY.slice(6)]});
  await casca.desk.init();
  const trava = casca.bloquear('casca_material_gerar_pdf');
  const salvando = casca.desk.freeSaveMaterial({title: 'Aula', markdown: '# Óptica'});
  await comPrazo(trava.chegada(), 1000, 'freeSaveMaterial bloqueado');
  try {
    const anexado = await comPrazo(casca.desk.attachChatPDF({name: 'Aula.pdf', caminhoTauri: '/sintetico/Aula.pdf'}), 1000, 'attachChatPDF');
    assert.equal(anexado.pages, 7, 'chat-attach-pdf só tem assertNoNav (boot-ipc-host.mts:98-100)');
    const itemLivro = {question: 'Q livro?', attempt: '', difficulty: '', ref: {name: 'Livro', page: 1, path: LIVRO_KEY}};
    const salvo = await comPrazo(casca.desk.reviewSave({mode: 'add', courseId: LIVRO_KEY, item: itemLivro}), 1000, 'review-save livro');
    assert.equal(Array.isArray(salvo), true, 'review-save do livro pula assertNoFreeMutation (study-records-host.cjs:119-120)');
    const desfeito = await comPrazo(casca.desk.reviewUndo({token: 'x', courseId: LIVRO_KEY}), 1000, 'review-undo livro');
    assert.equal(desfeito.ok, false, 'review-undo do livro pula assertNoFreeMutation e só passa por assertNoNav');
  } finally {
    trava.liberar();
    await comPrazo(salvando, 1500, 'fim da mutação Livre');
  }
});
