// @ts-check
/* Núcleos Bend gerados + ajudantes puros do renderer, publicados para o shim
   embutido (Etapa B.7). O renderer real importa estes mesmos arquivos; aqui
   eles só ganham um endereço global (`globalThis.__summaB7`) para o script
   clássico embutido em casca.html reusar o MESMO código que o host Electron
   reusava (`desk/src/generated/*.core.js`), em vez de reescrever a agenda, as
   anotações ou as estatísticas. Publicar não muda o renderer: são módulos
   puros, sem efeito colateral além desta atribuição. */
import reviewscheduleCore from './src/generated/reviewschedule.core.js';
import treinoCore from './src/generated/treino.core.js';
import errorkindCore from './src/generated/errorkind.core.js';
import studystatsCore from './src/generated/studystats.core.js';
import studyannotationsCore from './src/generated/studyannotations.core.js';
import reviewCore from './src/generated/review.core.js';
import livrosCore from './src/generated/livros.core.js';
import studysearchCore from './src/generated/studysearch.core.js';
import rodadasemdicasCore from './src/generated/rodadasemdicas.core.js';
import temposimuladoCore from './src/generated/temposimulado.core.js';
import quizcardCore from './src/generated/quizcard.core.js';
/* B.11 fatia 19: o núcleo dos workspaces da aba Livre (mesma publicação). */
import freeworkspacesCore from './src/generated/freeworkspaces.core.js';
import notesuggestionCore from './src/generated/notesuggestion.core.js';
import tutornotesCore from './src/generated/tutornotes.core.js';
import undoviewCore from './src/generated/undoview.core.js';
import activityviewCore from './src/generated/activityview.core.js';
import {ajustarBlocos, indiceCorrigido, remapearPonto} from './src/livros/blocos-ajustes.mjs';
import {VERSAO_INDICE} from './src/livros/indice-versao.mjs';
import {eSecaoSemProva, abreCapitulo, derivarSecoes} from './src/livros/secao-capitulo.mjs';
import {blocoDeMencoes} from './mencoes-tutor.mjs';
import {findRefs} from './src/chat/ref-find.mjs';
import {localDoLivro, turnoDoLivro, falaDoLivro} from './src/livros/tutor-contexto.mjs';
import {normalizarRespostaDoQuiz, extrairObjeto, QuizDoModeloError} from './src/livros/quiz-resposta.mts';
import {pontoExibido, blocosPorPagina, trilha, paginaDoQuiz, ateFimDaTela} from './src/livros/leitura-dados.mjs';
import {montarIndice} from './src/livros/indice-livro.mjs';
import {rasterizarPagina} from './src/livros/indice-canvas.mjs';
import {loadPdfjs, pdfjsDataUrls, sharedPdfWorker} from './src/pdf/pdfjs-loader.mjs';
import {normalizeQuiz, normalizeAsk, normalizeQuizAnswer, normalizeAskAnswer, dobrarTextoDaAlternativa, chaveDoRotuloDaAlternativa} from './src/cards/input.mjs';
import {publicCard, resultText, correctIndicesOf} from './src/cards/result.mjs';
import {displayUserText} from './text.mjs';
import {documentThemeCss} from './src/activity-view.mjs';
import {text as textoBend} from './src/ui-text.mjs';
/* B.11 fatia 11 (#60): os ajudantes puros da figura para o executor da mesa
   desenhar a cerca `plot` e compor os avisos sem reescrever o renderer.
   O `markup` do chat NÃO entra aqui: `src/markdown.mjs` importa o
   DOMPurify/marked por caminho que só o vite resolve (o `figura-publicar`
   do renderer o publica à parte em `__summaFigura`). */
import {plotFigure} from './src/figures/plot-figure.mjs';
import {figureMarkdown, blankLineWarning, stackedTextWarning, removedNames} from './src/figures/figure-markup.mjs';
import {overlapReport} from './src/figures/svg-overlap.mjs';

/** @type {any} */
const nucleos = {
  reviewschedule: reviewscheduleCore,
  treino: treinoCore,
  errorkind: errorkindCore,
  studystats: studystatsCore,
  studyannotations: studyannotationsCore,
  review: reviewCore,
  livros: livrosCore,
  studysearch: studysearchCore,
  rodadasemdicas: rodadasemdicasCore,
  temposimulado: temposimuladoCore,
  quizcard: quizcardCore,
  notesuggestion: notesuggestionCore,
  tutornotes: tutornotesCore,
  undoview: undoviewCore,
  activityview: activityviewCore,
  freeworkspaces: freeworkspacesCore,
};

/* Indexador de importação (B.11 fatia 3): o mesmo `montarIndice` que a
   1.5.3 roda na janela oculta (`indice-render.mjs`), aqui no documento da
   casca — pdf.js e canvas da própria página, sem janela extra. */
async function indexarLivro(bytes, progresso, {formulas = false} = {}) {
  const pdfjs = await loadPdfjs();
  const loading = pdfjs.getDocument({
    data: new Uint8Array(bytes), ...pdfjsDataUrls(document.baseURI), cMapPacked: true,
    isEvalSupported: false, disableFontFace: true, disableWorkerRendering: true, verbosity: 0, worker: sharedPdfWorker(pdfjs),
  });
  try {
    const doc = await loading.promise;
    return await montarIndice(doc, {rasterizar: rasterizarPagina, progresso, formulas});
  } finally {
    await loading.destroy();
  }
}

/** "Mandar ao tutor" da janela solta, feito na principal: o que o
 *  `sendSidechatMessageToMain` da 1.5.3 faz com o texto da resposta.
 *  @param {string} texto @returns {Promise<boolean>} */
async function mandarAoTutor(texto) {
  const [{insertMainDraft}, {t}, {message}, {toast}] = await Promise.all([
    import('./src/chat/chat-quote.mjs'), import('./src/ui-text.mjs'), import('./src/i18n.mjs'), import('./src/state.mjs'),
  ]);
  if (!insertMainDraft(texto, t('sidechat.toMainSource'))) return false;
  toast(message('sidechat.toMainDone'));
  return true;
}

/** Mostra no painel da principal o lateral lido do disco, com o rascunho
 *  local mais novo. @param {any} carga */
async function mostrarLateralSalvo(carga) {
  const {openSavedSidechat} = await import('./src/sidechat/sidechat-loader.mjs');
  await openSavedSidechat(carga);
}

/** Os PDFs abertos nos leitores, como o `currentRefs` do chat lateral.
 *  @returns {Promise<Array<{path: string, page: number}>>} */
async function pdfsAbertos() {
  const {S} = await import('./src/state.mjs');
  return (S.panels || []).filter((/** @type {any} */ painel) => painel.path && !painel.failReason)
    .map((/** @type {any} */ painel) => ({path: painel.path, page: painel.page || 1}));
}

/** @param {string} idioma */
async function trocarIdiomaDaPagina(idioma) {
  const {setUiLanguage} = await import('./src/ui-text.mjs');
  await setUiLanguage(idioma);
}

/** @param {string} texto já no idioma da tela */
async function mostrarAviso(texto) {
  const {toast} = await import('./src/state.mjs');
  toast(texto);
}

/** @type {any} */
const ajudantes = {
  blocoDeMencoes,
  findRefs,
  mostrarAviso,
  trocarIdiomaDaPagina,
  pdfsAbertos,
  mostrarLateralSalvo,
  mandarAoTutor,
  ajustarBlocos,
  indiceCorrigido,
  remapearPonto,
  VERSAO_INDICE,
  eSecaoSemProva,
  abreCapitulo,
  derivarSecoes,
  localDoLivro,
  turnoDoLivro,
  falaDoLivro,
  normalizarRespostaDoQuiz,
  extrairObjeto,
  QuizDoModeloError,
  pontoExibido,
  blocosPorPagina,
  trilha,
  paginaDoQuiz,
  ateFimDaTela,
  normalizeQuiz,
  normalizeAsk,
  normalizeQuizAnswer,
  normalizeAskAnswer,
  dobrarTextoDaAlternativa,
  chaveDoRotuloDaAlternativa,
  publicCard,
  falaVisivel: displayUserText,
  resultText,
  correctIndicesOf,
  documentThemeCss,
  textoBend,
  indexarLivro,
  plotFigure,
  figureMarkdown,
  blankLineWarning,
  stackedTextWarning,
  removedNames,
  overlapReport,
};

globalThis.__summaB7 = {nucleos, ajudantes};

export {nucleos, ajudantes};
