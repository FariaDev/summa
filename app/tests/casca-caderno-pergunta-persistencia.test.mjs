// @ts-check
/* Regressão (fix-caderno-pergunta, revisada 20/12 após bbc25a7a): o shim
   clássico roda antes de `nucleos-casca.mjs` publicar `globalThis.__summaB7`
   (ESM do renderer). Quando DOMContentLoaded/casca-estudo-ciclo chegam antes,
   nada pode ser descartado nem cacheado vazio:
   - o ciclo de estudo enfileira show/freeze/atividade e reexecuta em ordem na
     publicação (`meta.lifecycle` e `meta.frozen:false` não se perdem);
   - obterEstudoB7/obterHostRevisao/obterLivrosB7/obterMedidorPrevia/
     obterCartaoB7 só cacheiam depois da prontidão e reconstroem uma vez;
   - o Caderno grava/reabre a pergunta, a Revisão propõe/aprova, livrosListar
     não descarta livros e o rebuild direto se recupera depois.
   O mock não cria timer real (setInterval/clearInterval guardados) e
   document.querySelector devolve null (varreduraTopo do sidechat). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {daTela} from './apoio-conversa-na-tela.mjs';

let sequenciaBoot = 0;
const LIVRO_ID = 'a'.repeat(64);
const LIVRO_TITULO = 'Livro sintetico da corrida';

const aguardar = (/** @type {number} */ ms = 0) => new Promise((resolver) => setTimeout(resolver, ms));

async function assentar() {
  for (let i = 0; i < 5; i += 1) await aguardar(0);
}

/** @param {() => boolean} condicao @param {string} rotulo @param {number} [limite] */
async function esperar(condicao, rotulo, limite = 4000) {
  const inicio = Date.now();
  while (!condicao()) {
    if (Date.now() - inicio > limite) throw new Error(`tempo esgotado esperando ${rotulo}`);
    await aguardar(10);
  }
}

function indiceSintetico() {
  return {
    versao: ajudantes.VERSAO_INDICE,
    titulo: LIVRO_TITULO,
    paginas: 2,
    capitulos: 1,
    origemSumario: 'titulos',
    operacoes: [],
    semTexto: [],
    paginasRespostas: [],
    secoes: [{titulo: 'Capitulo 1', pagina: 1, nivel: 1}],
    blocos: [
      {pagina: 1, passo: 1, tipo: 'texto', texto: 'conteudo sintetico do livro', caixa: [56, 652, 480, 64]},
      {pagina: 2, passo: 1, tipo: 'texto', texto: 'mais conteudo sintetico', caixa: [56, 652, 480, 64]},
    ],
  };
}

/**
 * @param {string} raiz @param {string} courseId
 * @param {{tutorFake?: boolean, comLivro?: boolean, reviewSemeado?: any[]}} [opcoes]
 */
function montarAmbienteShim(raiz, courseId, opcoes = {}) {
  const estudoDir = path.join(raiz, 'estudo');
  mkdirSync(estudoDir, {recursive: true});
  const estado = {
    courseId,
    theme: 'light',
    courses: [{id: courseId, name: 'Curso Sintetico Orion', path: raiz}],
    pdfs: [],
  };
  writeFileSync(path.join(raiz, 'estado.json'), JSON.stringify(estado, null, 2));
  if (Array.isArray(opcoes.reviewSemeado) && !existsSync(path.join(estudoDir, 'review.json'))) {
    writeFileSync(path.join(estudoDir, 'review.json'), JSON.stringify({[courseId]: opcoes.reviewSemeado}, null, 1));
  }

  const globais = ['window', 'document', 'location', '__TAURI__', '__TAURI_INTERNALS__', '__summaB7', 'setInterval', 'clearInterval'];
  const salvos = new Map(globais.map((nome) => [nome, Object.getOwnPropertyDescriptor(globalThis, nome)]));
  delete globalThis.__summaB7;

  /** @type {Map<string, Function[]>} */
  const ouvintesDoc = new Map();
  /** @type {Map<string, Function[]>} */
  const ouvintesTauri = new Map();
  /** @type {Map<string, any>} */
  const respostasMesa = new Map();
  /** @type {string[]} */
  const gravacoesStats = [];
  /** @type {Array<{fn: Function, ms: number | undefined, limpo: boolean}>} */
  const intervalos = [];

  globalThis.window = globalThis;
  globalThis.location = /** @type {any} */ ({
    search: '?tema=claro&lang=pt-BR',
    href: 'tauri://localhost/casca.html?tema=claro&lang=pt-BR',
  });
  globalThis.document = /** @type {any} */ ({
    visibilityState: 'visible',
    hidden: false,
    readyState: 'loading',
    title: '',
    addEventListener(/** @type {string} */ tipo, /** @type {Function} */ fn) {
      const lista = ouvintesDoc.get(tipo) || [];
      lista.push(fn);
      ouvintesDoc.set(tipo, lista);
    },
    removeEventListener() {},
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
    documentElement: {dataset: {}, style: {}},
  });
  globalThis.__TAURI__ = /** @type {any} */ ({
    event: {
      listen: async (/** @type {string} */ canal, /** @type {Function} */ fn) => {
        const lista = ouvintesTauri.get(canal) || [];
        lista.push(fn);
        ouvintesTauri.set(canal, lista);
        return () => {};
      },
    },
  });
  /* Timers do shim (varreduraTopo 1 s, batimentoEstudo 15 s) sem disparo
     real: CI lento/Windows não pode ver a varredura chamar querySelector
     nem deixar timers para trás. */
  globalThis.setInterval = (/** @type {Function} */ fn, /** @type {number | undefined} */ ms) => {
    const registro = {fn, ms, limpo: false};
    intervalos.push(registro);
    return {unref() { return this; }, registro};
  };
  globalThis.clearInterval = (/** @type {any} */ id) => {
    if (id?.registro) id.registro.limpo = true;
  };

  const indiceB64 = Buffer.from(JSON.stringify(indiceSintetico()), 'utf8').toString('base64');
  globalThis.__TAURI_INTERNALS__ = /** @type {any} */ ({
    metadata: {currentWindow: {label: 'principal'}},
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_estudo_ler') {
        try { return readFileSync(path.join(estudoDir, String(args.nome)), 'utf8'); } catch { return null; }
      }
      if (comando === 'casca_estudo_gravar') {
        const texto = String(args.texto ?? '');
        writeFileSync(path.join(estudoDir, String(args.nome)), texto);
        if (args.nome === 'study-stats.json') gravacoesStats.push(texto);
        return null;
      }
      if (comando === 'casca_estudo_quarentenar') return null;
      if (comando === 'casca_livros_listar') return opcoes.comLivro === true ? [LIVRO_ID] : [];
      if (comando === 'casca_livro_ler') {
        if (opcoes.comLivro === true && args.id === LIVRO_ID && args.nome === 'indice.json') return indiceB64;
        return null;
      }
      if (comando === 'casca_livro_gravar') return null;
      if (comando === 'casca_livro_referencia_existe') return false;
      if (comando === 'casca_mesa_responder') {
        respostasMesa.set(String(args.id), args.resultado);
        return null;
      }
      if (comando === 'casca_config') {
        return {
          dir: raiz,
          configJson: JSON.stringify({courses: [{id: courseId, name: 'Curso Sintetico Orion', path: raiz}]}),
          estadoJson: readFileSync(path.join(raiz, 'estado.json'), 'utf8'),
          pdf: null,
          medir: false,
          tutorFake: opcoes.tutorFake === true,
          tutorReal: false,
          tutorBinario: '',
          debug: false,
          atualizadorCheck: false,
        };
      }
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_relogio_prova') return null;
      if (comando === 'config_inicial') return {debug: false, cascaReal: true};
      if (comando === 'casca_tutor_http') return {status: 200, payload: []};
      if (comando === 'casca_tutor_subir') return '';
      if (comando === 'casca_estudo_ocioso') return 0;
      if (comando === 'casca_listar_pdfs') return [];
      if (comando === 'casca_cadernos_limpar') return {ran: false, removed: [], kept: []};
      return undefined;
    },
  });

  const desfazer = () => {
    for (const [nome, descritor] of salvos) {
      if (descritor) Object.defineProperty(globalThis, nome, descritor);
      else delete globalThis[nome];
    }
  };

  /** @param {string} nome */
  const lerArquivo = (nome) => {
    try { return JSON.parse(readFileSync(path.join(estudoDir, nome), 'utf8')); } catch { return null; }
  };

  return {
    estudoDir, ouvintesDoc, ouvintesTauri, respostasMesa, gravacoesStats, intervalos, desfazer, lerArquivo,
    async importarShim() {
      sequenciaBoot += 1;
      await import(`../casca-real/shim-boot.mjs?caderno-pergunta-${sequenciaBoot}`);
    },
    /** @param {string} tipo */
    dispararDoc(tipo) {
      for (const fn of ouvintesDoc.get(tipo) || []) fn();
    },
    /** @param {string} canal @param {any} payload */
    dispararTauri(canal, payload) {
      for (const fn of ouvintesTauri.get(canal) || []) fn({payload});
    },
    publicarNucleosB7() {
      globalThis.__summaB7 = {nucleos, ajudantes};
    },
    lerStats() { return lerArquivo('study-stats.json'); },
  };
}

test('Caderno: salvar pergunta com DCL antes de __summaB7 e reabrir (boot 2) recarrega init().review e studyReviewToday', async () => {
  const raiz = mkdtempSync(path.join(tmpdir(), 'caderno-pergunta-dcl-'));
  const courseId = 'curso-b1';
  const question = 'Questao sintetica: quanto e 2 + 2?';
  const boot1 = montarAmbienteShim(raiz, courseId);
  /** @type {ReturnType<typeof montarAmbienteShim> | null} */
  let boot2 = null;
  try {
    await boot1.importarShim();
    assert.equal(globalThis.__summaB7, undefined, 'shim clássico roda antes do módulo do renderer');
    boot1.dispararDoc('DOMContentLoaded');
    await assentar();
    assert.equal(boot1.lerStats(), null, 'show enfileirado não grava antes de __summaB7');

    boot1.publicarNucleosB7();
    await globalThis.window.desk.init();
    const salvos = await globalThis.window.desk.reviewSave({
      courseId, mode: 'add', item: {question, attempt: '4', difficulty: 'media', errorKind: ''},
    });
    assert.equal(salvos.length, 1, 'reviewSave devolve 1 item salvo');
    assert.equal(salvos[0].question, question);
    const disco = boot1.lerArquivo('review.json');
    assert.equal(disco[courseId]?.length, 1, 'estudo/review.json persiste o item');
    assert.equal(disco[courseId][0].question, question);
    const hoje1 = await globalThis.window.desk.studyReviewToday();
    assert.equal(hoje1.all.length, 1, 'studyReviewToday enxerga o item salvo no boot 1');
    assert.equal(hoje1.all[0].question, question);

    boot1.desfazer();
    boot2 = montarAmbienteShim(raiz, courseId);
    await boot2.importarShim();
    boot2.dispararDoc('DOMContentLoaded');
    await assentar();
    boot2.publicarNucleosB7();
    const init2 = await globalThis.window.desk.init();
    assert.equal(init2.review?.length, 1, 'init().review recarrega a pergunta salva');
    assert.equal(init2.review[0].question, question);
    const hoje2 = await globalThis.window.desk.studyReviewToday();
    assert.equal(hoje2.all.length, 1, 'studyReviewToday recarrega a pergunta salva ao reabrir');
    assert.equal(hoje2.all[0].question, question);
  } finally {
    if (boot2) boot2.desfazer();
    else boot1.desfazer();
    rmSync(raiz, {recursive: true, force: true});
  }
});

test('Revisao: host chamado antes de __summaB7 não perde nucleoRevisao e propõe/aprova depois', async () => {
  const raiz = mkdtempSync(path.join(tmpdir(), 'caderno-pergunta-revisao-'));
  const courseId = 'curso-revisao';
  const question = 'Quanto e 7 x 8?';
  const ambiente = montarAmbienteShim(raiz, courseId, {tutorFake: true});
  try {
    await ambiente.importarShim();
    const antes = await globalThis.window.desk.reviewProposalRespond({id: 'pedido-antes', status: 'rejected'});
    assert.deepEqual(antes, {ok: false, stale: true}, 'host nasce sem proposta antes dos núcleos');

    ambiente.publicarNucleosB7();
    await globalThis.window.desk.init();
    /** @type {any[]} */
    const propostas = [];
    globalThis.window.desk.onReviewProposal((/** @type {any} */ carga) => { propostas.push(carga); });
    await globalThis.window.desk.settings({}).catch(() => null);
    assert.ok((ambiente.ouvintesTauri.get('casca-mesa-pedido') || []).length > 0, 'escuta casca-mesa-pedido registrada');

    ambiente.dispararTauri('casca-mesa-pedido', await daTela(globalThis.window.desk, {
      id: 'pedido-revisao-corrida', kind: 'review-proposal',
      question, attempt: '', difficulty: '',
    }));
    await esperar(() => propostas.length === 1, 'diálogo de revisão aberto');
    const carga = propostas[0];
    assert.equal(carga.question, question, 'nucleoRevisao.fitQuestion aplicou a proposta');
    const respostaBruta = await globalThis.window.desk.reviewProposalRespond({
      id: carga.id, status: 'approved',
      item: {question, attempt: '', difficulty: '', ref: {name: 'sintetico.pdf', page: 1}},
    });
    assert.equal(respostaBruta.ok, true, 'aprovar grava pelo host reconstruído');
    assert.ok(Array.isArray(respostaBruta.items) && respostaBruta.items.some((/** @type {any} */ item) => item.question === question));
    await esperar(() => ambiente.respostasMesa.has('pedido-revisao-corrida'), 'resposta casca_mesa_responder');
    const resposta = ambiente.respostasMesa.get('pedido-revisao-corrida');
    assert.equal(resposta.proposed, true);
    assert.equal(resposta.status, 'approved');
    assert.equal(resposta.saved, true);
    const disco = ambiente.lerArquivo('review.json');
    assert.equal(disco[courseId]?.length, 1);
    assert.equal(disco[courseId][0].question, question);
  } finally {
    ambiente.desfazer();
    rmSync(raiz, {recursive: true, force: true});
  }
});

test('livrosListar: chamado antes de __summaB7 não descarta o livro para sempre', async () => {
  const raiz = mkdtempSync(path.join(tmpdir(), 'caderno-pergunta-livros-'));
  const courseId = 'curso-livros';
  const ambiente = montarAmbienteShim(raiz, courseId, {comLivro: true});
  try {
    await ambiente.importarShim();
    const antes = await globalThis.window.desk.livrosListar();
    assert.equal(antes.livros.length, 0, 'antes dos núcleos o resumo do livro falha e não entra na estante');
    ambiente.publicarNucleosB7();
    const depois = await globalThis.window.desk.livrosListar();
    assert.equal(depois.livros.length, 1, 'obterLivrosB7 reconstrói depois da publicação');
    assert.equal(depois.livros[0].id, LIVRO_ID);
    assert.equal(depois.livros[0].titulo, LIVRO_TITULO);
    assert.equal(depois.livros[0].paginas, 2);
    assert.equal(depois.livros[0].noCaderno, 0);
    const terceira = await globalThis.window.desk.livrosListar();
    assert.equal(terceira.livros.length, 1);
  } finally {
    ambiente.desfazer();
    rmSync(raiz, {recursive: true, force: true});
  }
});

test('Cronometro: show de DOMContentLoaded e casca-estudo-ciclo antes de __summaB7 faz replay único (meta.lifecycle/frozen:false)', async () => {
  const raiz = mkdtempSync(path.join(tmpdir(), 'caderno-pergunta-ciclo-'));
  const courseId = 'curso-sintetico';
  const ambiente = montarAmbienteShim(raiz, courseId);
  try {
    await ambiente.importarShim();
    await aguardar();
    assert.equal(globalThis.__summaB7, undefined);
    ambiente.dispararDoc('DOMContentLoaded');
    ambiente.dispararTauri('casca-estudo-ciclo', {kind: 'show'});
    await assentar();
    assert.equal(ambiente.lerStats(), null, 'fila aguarda __summaB7 sem gravar nem envenenar');
    assert.equal(ambiente.gravacoesStats.length, 0);

    ambiente.publicarNucleosB7();
    await esperar(() => ambiente.lerStats() !== null, 'study-stats.json do replay');
    const stats = ambiente.lerStats();
    assert.equal(stats.meta.lifecycle?.kind, 'show', 'show do boot reexecutado na publicação');
    assert.equal(stats.meta.frozen, false, 'show grava meta.frozen:false como a fiel');
    assert.equal(stats.meta.seen.length, 1, 'show chegando por dois caminhos grava uma vez');

    ambiente.dispararTauri('casca-estudo-ciclo', {kind: 'show'});
    await assentar();
    assert.equal(ambiente.gravacoesStats.length, 1, 'show repetido depois não duplica gravação');
    assert.equal(ambiente.lerStats().meta.seen.length, 1);
    const hoje = await globalThis.window.desk.studyReviewToday();
    assert.deepEqual(hoje.all, [], 'estudoB7 nasce com os núcleos reais depois do replay');
  } finally {
    ambiente.desfazer();
    rmSync(raiz, {recursive: true, force: true});
  }
});

test('Cronometro: show e freeze enfileirados antes de __summaB7 fazem replay na ordem, sem loop nem duplicação', async () => {
  const raiz = mkdtempSync(path.join(tmpdir(), 'caderno-pergunta-ciclo-ordem-'));
  const courseId = 'curso-sintetico';
  const ambiente = montarAmbienteShim(raiz, courseId);
  try {
    await ambiente.importarShim();
    await aguardar();
    ambiente.dispararDoc('DOMContentLoaded');
    ambiente.dispararTauri('casca-estudo-ciclo', {kind: 'freeze'});
    await assentar();
    assert.equal(ambiente.lerStats(), null, 'nada grava antes de __summaB7');

    ambiente.publicarNucleosB7();
    await esperar(() => ambiente.gravacoesStats.length >= 2, 'dois eventos do ciclo no replay');
    const escritas = ambiente.gravacoesStats.map((texto) => JSON.parse(texto));
    assert.equal(escritas[0].meta.lifecycle?.kind, 'show');
    assert.equal(escritas[0].meta.frozen, false);
    assert.equal(escritas[1].meta.lifecycle?.kind, 'freeze');
    assert.equal(escritas[1].meta.frozen, true);
    assert.equal(escritas[1].meta.seen.length, 2, 'cada evento enfileirado entra uma vez, em ordem');
    await assentar();
    assert.equal(ambiente.gravacoesStats.length, 2, 'zero loop: o replay não reenfileira nem repete');
    const hoje = await globalThis.window.desk.studyReviewToday();
    assert.deepEqual(hoje.all, [], 'estudoB7 nasce com os núcleos reais depois do replay');
  } finally {
    ambiente.desfazer();
    rmSync(raiz, {recursive: true, force: true});
  }
});

test('Rebuild direto: init/studyReviewToday/livrosListar antes de __summaB7 se recuperam depois da publicação', async () => {
  const raiz = mkdtempSync(path.join(tmpdir(), 'caderno-pergunta-rebuild-'));
  const courseId = 'curso-b1';
  const question = 'Questao semeada: qual a integral de 2x?';
  const ambiente = montarAmbienteShim(raiz, courseId, {
    comLivro: true,
    reviewSemeado: [{question, attempt: 'x^2', difficulty: 'media', ref: {name: '', page: 1, path: ''}, errorKind: 'none'}],
  });
  try {
    await ambiente.importarShim();
    const initAntes = await globalThis.window.desk.init();
    assert.equal(initAntes.review?.length || 0, 0, 'init antes dos núcleos não carrega a pergunta semeada');
    let rejeitouAntes = false;
    try { await globalThis.window.desk.studyReviewToday(); } catch { rejeitouAntes = true; }
    assert.equal(rejeitouAntes, true, 'studyReviewToday antes dos núcleos rejeita');
    const livrosAntes = await globalThis.window.desk.livrosListar();
    assert.equal(livrosAntes.livros.length, 0, 'livrosListar antes dos núcleos não traz o livro');

    ambiente.publicarNucleosB7();
    const livrosDepois = await globalThis.window.desk.livrosListar();
    assert.equal(livrosDepois.livros.length, 1, 'obterLivrosB7 reconstrói depois da publicação');
    assert.equal(livrosDepois.livros[0].titulo, LIVRO_TITULO);
    const initDepois = await globalThis.window.desk.init();
    assert.equal(initDepois.review?.length, 1, 'obterEstudoB7 reconstrói e init carrega a pergunta semeada');
    assert.equal(initDepois.review[0].question, question);
    const hojeDepois = await globalThis.window.desk.studyReviewToday();
    assert.equal(hojeDepois.all.length, 1);
    assert.equal(hojeDepois.all[0].question, question);
  } finally {
    ambiente.desfazer();
    rmSync(raiz, {recursive: true, force: true});
  }
});
