// @ts-check
/* Núcleo do módulo compartilhado de estado travado (pares fiel 1.5.3 × porte
   Tauri): API, sementes congeladas, hash da projeção de dados e conferência.
   Os arquivos do módulo estão listados em scripts/estado-travado/MODULO.txt;
   cada função recebe o instante por parâmetro (nunca Date.now aqui). */
import {createHash} from 'node:crypto';
import {cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {crc32, deflateSync} from 'node:zlib';
import {montarDocumentoAtividade, normalizarSpecAtividade} from '../../casca-real/cartao-atividades-shim.mjs';
import {montarCorpoPeca} from '../../casca-real/peca-shim.mjs';
import {CSS_ROTEIRO} from '../../casca-real/peca-lib-gerada.mjs';
import {documentThemeCss} from '../../casca-real/src/activity-view.mjs';
import {VERSAO_INDICE} from '../../casca-real/src/livros/indice-versao.mjs';
import {CURATED} from '../../casca-real/src/opencode-providers-state.mjs';
import reviewschedule from '../../casca-real/src/generated/reviewschedule.core.js';
import studystats from '../../casca-real/src/generated/studystats.core.js';
import {
  projetarActivitiesFiel, projetarActivitiesPorte, projetarArquivosPdf, projetarArquivosXopp,
  projetarCofreCursos, projetarCardsFiel, projetarCardsPorte, projetarChatLibraryFiel, projetarChatLibraryPorte,
  projetarConversasFiel, projetarConversasPorte, projetarEstudoFiel, projetarEstudoPorte,
  projetarExamRoundsFiel, projetarExamRoundsPorte, projetarFreeFiel, projetarFreePorte,
  PASTA_BACKUP_PORTE, projetarGgbFiel, projetarGgbPorte, projetarMesaBackup, projetarPdfsFiel, projetarPdfsPorte,
  projetarPending, projetarSidechatsFiel, projetarSidechatsPorte,
} from '../estado-travado-projecao.mjs';
export {CAMPOS_VOLATEIS_POR_PROCESSO} from '../estado-travado-projecao.mjs';
export const NOMES_ESTADO_TRAVADO = Object.freeze(['mesa-limpa', 'plano-congelado', 'plano-congelado-vazio', 'revisao-b7a', 'plano-com-prova-b11f6', 'caderno-vazio', 'livros-recaptura', 'materias-cofre', 'opencode-host']);
/* Estado travado da recaptura da aba Livros sem semente B.7 (item 8 do
   plano dos 14 abertos): plano vazio, sem review/agenda, `study-stats.json`
   vazio (freshStore) e o livro sintético coerente (PDF de 12 páginas, índice
   com as caixas alinhadas à página, leitura na página 1 passo 1, marca,
   tutor e capa). O id do livro é o sha256 do PDF, como na importação da
   1.5.3 (`livros/<sha256>/`). */
export const ESTADO_LIVROS_RECAPTURA = 'livros-recaptura';
export const TITULO_LIVRO_RECAPTURA = 'Cálculo sintético — funções e limites';
export const FRASES_LIVRO_RECAPTURA = Object.freeze([
  'Seja f uma funcao continua no intervalo fechado [a, b].',
  'O teorema garante a existencia de um ponto c tal que f(c) = 0.',
  'Considere a serie de potencias centrada na origem.',
  'A matriz A e diagonalizavel se possui n autovetores independentes.',
  'Pela regra da cadeia, a derivada da composta e o produto das derivadas.',
  'O fluxo do campo atraves da superficie fechada e igual ao divergente integrado.',
  'Uma sequencia limitada e monotona converge.',
  'O determinante muda de sinal ao trocar duas linhas.',
  'A integral definida acumula a area sob a curva.',
  'O limite da sequencia eh o numero para o qual ela converge.',
  'Uma tabela organiza os proximos elementos um a um.',
  'A soma dos angulos internos do triangulo eh pi radianos.',
]);
export const SECOES_LIVRO_RECAPTURA = Object.freeze([
  Object.freeze({titulo: 'Capítulo 1 — Funções', pagina: 1, nivel: 1}),
  Object.freeze({titulo: 'Limites e continuidade', pagina: 2, nivel: 2}),
  Object.freeze({titulo: 'Derivadas', pagina: 3, nivel: 2}),
  Object.freeze({titulo: 'Capítulo 2 — Matrizes e séries', pagina: 5, nivel: 1}),
  Object.freeze({titulo: 'Séries de potências', pagina: 6, nivel: 2}),
  Object.freeze({titulo: 'Capítulo 3 — Integrais', pagina: 9, nivel: 1}),
  Object.freeze({titulo: 'Respostas dos exercícios', pagina: 12, nivel: 1}),
]);
export const RESPOSTAS_LIVRO_RECAPTURA = Object.freeze({
  '3:3': Object.freeze({texto: '2. 9', pagina: 12}),
  '7:3': Object.freeze({texto: '2. 12', pagina: 12}),
});
export const PREFIXO_STATS_LIVRO_RECAPTURA = 'semente-livros';
/* A pasta nova no cofre (`<vaultPath>/Courses/Physics I/_state.md`) que a 1.5.3
   lista pelo `_state.md` sem cadastro no config (`desk/courses.cjs:5,25-52`); o
   rótulo padrão de `Physics I` é `Física I` (DEFAULT_LABELS). */
export const COFRE_PASTA_MATERIA = 'Physics I';
export const COFRE_ROTULO_MATERIA = 'Física I';
export const COFRE_ESTADO_MATERIA = '---\ncourse: Physics I\n---\n';
/* Pasta final determinística do cofre nas telas que o exibem/capturam
   (`materias-cofre` e `opencode-host`): o `vaultPath` é
   `<base isolada>/runtime/<esta pasta>` nos dois lados, e a base continua
   única e isolada por lado. O nome é longo (>= 18 chars) de propósito: o
   campo de caminho da 1.5.3 encurta o meio até 36+18 chars
   (`casca-real/src/settings/path-fields.mjs:53-96`; `shortenPath` em
   `link-confirm.mjs:19-22`), então o sufixo aleatório do `mkdtemp` da base
   fica sempre dentro do trecho escondido e os dois lados exibem o mesmo
   texto. */
export const COFRE_PASTA_DETERMINISTICA = 'cofre-sintetico-do-par';
/* Estado travado sem semente B.7 do Host OpenCode: matéria sem PDF/plano B.7,
   plano vazio, sem review/agenda, `study-stats.json` fresco e modelo do
   catálogo default do serve fake (`testes-fakes/fake-opencode.mjs`), que os
   dois lados sobem no lugar do opencode real. A seleção vai no descritor da
   conversa (`record.model`, desk/opencode-tutor-host.cjs:148) e os retratos
   do seletor em `modelRecents`/`modelLast` (desk/desk-state-sanitize.cjs:114,120). */
export const ESTADO_OPENCODE_HOST = 'opencode-host';
export const MODELO_OPENCODE_HOST = 'opencode/deepseek-v4.1-flash-free';
export const NOME_MODELO_OPENCODE_HOST = 'DeepSeek V4.1 Flash Free';
/* Curados (desk/src/opencode-providers-state.mjs:19-21) que a opção
   `conectados` da semente `opencode-host` conecta no painel via `connections`
   do serve fake: conexão sintética no formato de `GET /api/integration`
   (`type: 'credential'`, `id`/`label` sintéticos, `method: 'oauth'`), sem token
   nem segredo real. `statusOf` marca `credential`/`env` como connected
   (desk/src/opencode-providers-state.mjs:90-96) e `usesEnvironment` só olha
   `type: 'env'` (:100-102), então a linha fica só "Conectado". */
export const PROVEDORES_CURADOS_OPENCODE = Object.freeze(CURATED.map((spec) => spec.id));
export function conexoesOpenCodeSinteticas(ids) {
  /** @type {Record<string, Array<Record<string, string>>>} */
  const conexoes = {};
  for (const id of ids) conexoes[id] = [{type: 'credential', id: `cred_sintetica_${id}`, label: 'Conta sintética', method: 'oauth'}];
  return conexoes;
}
export const INSTANTE_CONGELADO_MS = Date.parse('2026-12-14T15:00:00.000Z');
export const CURSO_ID = 'curso-b1';
export const CURSO_ID_CONGELADO = 'curso-b1';
/** Único formato de `pdf-notes.json` vazio nos dois lados. */
export const TEXTO_PDF_NOTES_VAZIO = '{}\n';
const SEGUNDOS_TIMER = 120;
export const UUID_SESSAO_SINTETICA = '00000000-0000-4000-8000-000000000001';
/** Ids e conteúdo sintéticos da conversa lateral semeada (descritor, nativo e `.xopp`). */
export const ID_LATERAL_SINTETICO = 'sc-00000000-0000-4000-8000-000000000002';
export const UUID_CONVERSA_LATERAL_SINTETICA = '00000000-0000-4000-8000-000000000002';
/** Segunda sessão sintética (histórico do Tutor real) e os `ses_` fixos do fake. */
export const ID_SESSAO_ANTERIOR = '00000000-0000-4000-8000-000000000003';
export const SESSAO_NATIVA_HISTORICO = 'ses_historico_principal';
export const SESSAO_NATIVA_ANTERIOR = 'ses_historico_anterior';
const DIA_MS = 24 * 60 * 60 * 1000;
export const TEXTO_XOPP_SINTETICO = 'xopp sintético do estado travado\n';
export const MARCADOR_PADRAO = 'Estudo (B.1)';
const BOUNDS_PADRAO = Object.freeze({x: 40, y: 50, width: 1100, height: 700});
/** O dia local como os dois motores calculam (`localDay` fiel). */
export function diaLocalDe(segundos) {
  const off = new Date(segundos * 1000).getTimezoneOffset();
  return Number(studystats.dayNumber(Math.floor(segundos), Math.abs(off), off > 0));
}
function diaDoInstante(ms) {
  const desloc = new Date(ms).getTimezoneOffset();
  return Number(studystats.dayNumber(Math.floor(ms / 1000), Math.abs(desloc), desloc > 0));
}
/** O dia local do instante congelado (chave de hoje na loja). */
export function diaCongelado(instanteMs = INSTANTE_CONGELADO_MS) {
  return diaDoInstante(instanteMs);
}
function montarSementeRevisao(defs) {
  const reviewItens = defs.map((d) => ({question: d.question, attempt: '', difficulty: '', ref: {name: 'sintetico.pdf', page: 2, path: ''}}));
  const agendaItens = defs.map((d, i) => ({...reviewItens[i], id: createHash('sha1').update(String(reviewschedule.keySource(d.question, 'sintetico.pdf', 2, '', ''))).digest('hex').slice(0, 16),
    active: true, createdAt: 0, due: d.due, interval: 1, reps: 1, lapses: 0, lastResult: null, history: []}));
  return {reviewStore: {[CURSO_ID]: reviewItens}, scheduleStore: {version: 1, courses: {[CURSO_ID]: {items: agendaItens}}}};
}
/** Semente B7a: 4 itens com due -1/0/+1/+3 no dia local do instante dado. */
export function sementeRevisao(instanteMs = INSTANTE_CONGELADO_MS) {
  const hoje = diaLocalDe(Math.floor(instanteMs / 1000));
  const defs = [{question: 'O que o teorema garante?', due: hoje - 1}, {question: 'Qual é a derivada de x^2?', due: hoje},
    {question: 'Quando uma matriz é diagonalizável?', due: hoje + 1}, {question: 'O que é uma série convergente?', due: hoje + 3}];
  return {...montarSementeRevisao(defs), vencendoHoje: 2, hoje};
}
/** Mesa limpa: um item vencendo só daqui a `diasFuturos` dias. */
export function sementeRevisaoFutura(diasFuturos = 30, instanteMs = INSTANTE_CONGELADO_MS) {
  const hoje = diaLocalDe(Math.floor(instanteMs / 1000));
  const due = hoje + diasFuturos;
  return {...montarSementeRevisao([{question: 'O que o teorema garante?', due}]), vencendoHoje: 0, hoje, due};
}
/** Grava review.json/review-schedule.json em `dir` (cria a pasta). */
export function escreverSementeRevisao(dir, semente) {
  mkdirSync(dir, {recursive: true});
  writeFileSync(path.join(dir, 'review.json'), `${JSON.stringify(semente.reviewStore, null, 1)}\n`);
  writeFileSync(path.join(dir, 'review-schedule.json'), `${JSON.stringify(semente.scheduleStore, null, 1)}\n`);
}
/** O `studyPlan` limpo: uma tarefa só, marcada e sem texto. */
export function planoLimpo() {
  return {tasks: [{id: 'tarefa-mesa-limpa', text: '', done: true, pdf: '', page: 0}], notes: '', exams: [], examDismissedOn: ''};
}
/** Grava a revisão de mesa limpa em `dirEstudo` e devolve o plano limpo. */
export function escreverSementeMesaLimpa(dirEstudo, instanteMs = INSTANTE_CONGELADO_MS) {
  const semente = sementeRevisaoFutura(30, instanteMs);
  escreverSementeRevisao(dirEstudo, semente);
  return {plano: planoLimpo(), hoje: semente.hoje, due: semente.due};
}
function dataLocalDe(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** Plano congelado normal ou vazio, com a prova em +3 dias do instante. Tarefa sem `pdf` vai com `page: 0`,
 *  a forma que os dois apps gravam no boot (captura real 17/12; OK Duet 04:25). */
export function planoCongelado(cena = 'normal', instanteMs = INSTANTE_CONGELADO_MS) {
  if (cena === 'vazio') return {tasks: [], notes: '', exams: [], examDismissedOn: ''};
  return {tasks: [
    {id: 'tarefa-b7-1', text: 'Ler o capítulo 1 do livro sintético', done: true, pdf: '', page: 0},
    {id: 'tarefa-b7-2', text: 'Fazer o exercício 1.2 (f(3))', done: false, pdf: '', page: 0},
    {id: 'tarefa-b7-3', text: 'Revisar limites e continuidade', done: false, pdf: '', page: 0},
  ], notes: 'Plano sintético da prova B.7.', exams: [{id: 'prova-b7-1', date: dataLocalDe(instanteMs + 3 * 24 * 60 * 60 * 1000), name: 'Simulado sintético B.7'}], examDismissedOn: ''};
}
function planoComProvaB11f6(instanteMs) {
  return {tasks: [{id: 'tarefa-b11f6', text: 'Revisar derivadas', done: false, pdf: '', page: 0}], notes: '',
    exams: [{id: 'prova-b11f6', date: dataLocalDe(instanteMs + 3 * 24 * 60 * 60 * 1000), name: 'Simulado B.11f6'}], examDismissedOn: ''};
}
/** A loja `study-stats.json` congelada (objeto novo a cada chamada). O
 *  prefixo dos ids de prompt troca `semente-b7-` por outro na recaptura
 *  sem B.7 (default preserva os bytes antigos). */
/* Semente da recaptura do Plano/revisões sem B.7 (item 7 do plano-14):
   tarefas todas feitas (o gatilho fica "Plano", sem `· agora`), notas e prova
   sem B.7 (uma prova em +3 dias do instante; a cena 'vazio' nasce sem tarefas,
   notas nem provas) e revisões agendadas com due -1/0/+1/+3 (2 para hoje,
   4 no Caderno — sem `Caderno 1`). O prefixo das estatísticas congeladas
   troca `semente-b7-*` por `semente-estudo-*`. */
export const TAREFAS_PLANO_RECAPTURA = Object.freeze([
  'Ler a introdução do capítulo',
  'Fazer a lista 1 de exercícios',
  'Revisar as anotações da aula',
]);
export const NOTAS_PLANO_RECAPTURA = 'Revisar a lista 1 antes da prova.';
export const NOME_PROVA_RECAPTURA = 'Prova de cálculo';
export const PERGUNTAS_REVISAO_RECAPTURA = Object.freeze([
  Object.freeze({question: 'O que diz o teorema do valor intermediário?', dias: -1}),
  Object.freeze({question: 'Qual é a derivada de x^3?', dias: 0}),
  Object.freeze({question: 'Quando uma matriz é invertível?', dias: 1}),
  Object.freeze({question: 'O que é uma série convergente?', dias: 3}),
]);
export const PREFIXO_STATS_RECAPTURA = 'semente-estudo';
/** Plano de estudo da recaptura (sem B.7). */
export function planoEstudoRecaptura(cena = 'normal', instanteMs = INSTANTE_CONGELADO_MS) {
  if (cena === 'vazio') return {tasks: [], notes: '', exams: [], examDismissedOn: ''};
  return {tasks: TAREFAS_PLANO_RECAPTURA.map((text, i) => ({id: `tarefa-estudo-${i + 1}`, text, done: true, pdf: '', page: 0})),
    notes: NOTAS_PLANO_RECAPTURA,
    exams: [{id: 'prova-estudo-1', date: dataLocalDe(instanteMs + 3 * 24 * 60 * 60 * 1000), name: NOME_PROVA_RECAPTURA}],
    examDismissedOn: ''};
}
/** Revisões agendadas da recaptura (sem B.7): 4 itens com due -1/0/+1/+3 no dia local do instante. */
export function sementeRevisaoRecaptura(instanteMs = INSTANTE_CONGELADO_MS) {
  const hoje = diaLocalDe(Math.floor(instanteMs / 1000));
  const defs = PERGUNTAS_REVISAO_RECAPTURA.map(({question, dias}) => ({question, due: hoje + dias}));
  return {...montarSementeRevisao(defs), vencendoHoje: 2, hoje};
}
/** A loja `study-stats.json` congelada (objeto novo a cada chamada). */
export function montarStoreStatsCongelado(instanteMs = INSTANTE_CONGELADO_MS, prefixoPrompt = 'semente-b7') {
  const hoje = diaDoInstante(instanteMs);
  const activity = {};
  const segundosPorDia = [1800, 2700, 1200, 3600, 900, 2400];
  for (let i = 0; i < 6; i++) activity[String(hoje - i)] = {[CURSO_ID_CONGELADO]: {seconds: segundosPorDia[i], sessions: 1 + (i % 3)}};
  const prompts = Array.from({length: 4}, (_, i) => ({id: `${prefixoPrompt}-${i}`, day: hoje - i, courseId: CURSO_ID_CONGELADO,
    engine: 'opencode', model: 'fake-opencode', attempt: 1}));
  const timer = {running: true, idle: false, held: false, courseId: CURSO_ID_CONGELADO,
    startedAt: instanteMs - SEGUNDOS_TIMER * 1000, seconds: SEGUNDOS_TIMER, lastSession: null};
  return {version: 1, activity, prompts, usage: {}, meta: {
    createdAt: Math.floor((instanteMs - 6 * 24 * 60 * 60 * 1000) / 1000), activeAt: Math.floor(instanteMs / 1000),
    resetAt: 0, frozen: true, beats: {[CURSO_ID_CONGELADO]: 0}, timer, boot: {id: '', at: 0}, seen: [], seenStable: [],
  }};
}
export function textoStoreStatsCongelado(instanteMs = INSTANTE_CONGELADO_MS, prefixoPrompt = 'semente-b7') {
  return `${JSON.stringify(montarStoreStatsCongelado(instanteMs, prefixoPrompt), null, 1)}\n`;
}
/* A loja `study-stats.json` que os dois apps gravam no ciclo `show` do boot
   quando ainda não existe (`freshStore`, desk/src/study-data/statistics.cjs:97-110;
   `storeStatsVazio` do shim): semeada assim, o boot só a regrava com os mesmos
   campos projetados (`meta.frozen:false`, `timer` parado). */
export function montarStoreStatsVazio() {
  return {version: 1, activity: {}, prompts: [], usage: {}, meta: {
    createdAt: 0, activeAt: 0, resetAt: 0, frozen: false, beats: {},
    timer: {running: false, idle: false, held: false, courseId: '', startedAt: 0, seconds: 0, lastSession: null},
    boot: {id: '', at: 0}, seen: [], seenStable: []}};
}
export function textoStoreStatsVazio() {
  return `${JSON.stringify(montarStoreStatsVazio(), null, 1)}\n`;
}
/* Loja `study-stats.json` do estado ligado semeada já com a sessão iniciada: o
   ciclo `show` cria `freshStore` (desk/src/study-data/statistics.cjs:97-115;
   espelho `casca-real/estudo-shim.mjs:1153-1164`) e o primeiro batimento liga o
   curso no instante congelado (desk/src/study-data/services.cjs:51-58,157 →
   statistics.cjs:518-522; desk/main.cjs:195,301; porte `estudo-shim.mjs:1513-1523`).
   Semeada assim, `show` e batimento dos dois lados regravam a loja sem mudar a
   projeção travada (só `meta.frozen` muda, campo de boot). */
export function montarStoreStatsIniciadoCongelado(instanteMs = INSTANTE_CONGELADO_MS) {
  return {version: 1, activity: {}, prompts: [], usage: {}, meta: {
    createdAt: 0, activeAt: 0, resetAt: 0, frozen: true, beats: {},
    timer: {running: true, idle: false, held: false, courseId: CURSO_ID_CONGELADO, startedAt: instanteMs, seconds: 0, lastSession: null},
    boot: {id: '', at: 0}, seen: [], seenStable: []}};
}
export function textoStoreStatsIniciadoCongelado(instanteMs = INSTANTE_CONGELADO_MS) {
  return `${JSON.stringify(montarStoreStatsIniciadoCongelado(instanteMs), null, 1)}\n`;
}
function camposDoModelo(modelo) {
  if (!modelo) return null;
  const corte = modelo.indexOf('/');
  const provider = modelo.slice(0, corte);
  const id = modelo.slice(corte + 1);
  return {modelRecents: {opencode: [[provider, id]]}, modelFavorites: {}, modelDefault: null,
    modelLast: {provider, id, effort: 'default'}};
}
/** Loja `study-stats.json` do estado vazio puro: sem atividade, prompts nem
 *  uso (nenhum marcador B.7), só o cronômetro congelado (running/curso do
 *  instante) para o `show` e o batimento de 15 s do boot não mudarem a
 *  projeção travada (`meta.frozen` é campo de boot). */
export function montarStoreStatsVazioCongelado(instanteMs = INSTANTE_CONGELADO_MS) {
  return {version: 1, activity: {}, prompts: [], usage: {}, meta: {
    createdAt: Math.floor((instanteMs - 6 * 24 * 60 * 60 * 1000) / 1000), activeAt: Math.floor(instanteMs / 1000),
    resetAt: 0, frozen: true, beats: {[CURSO_ID_CONGELADO]: 0}, timer: {running: true, idle: false, held: false,
      courseId: CURSO_ID_CONGELADO, startedAt: instanteMs - SEGUNDOS_TIMER * 1000, seconds: SEGUNDOS_TIMER, lastSession: null},
    boot: {id: '', at: 0}, seen: [], seenStable: [],
  }};
}
export function textoStoreStatsVazioCongelado(instanteMs = INSTANTE_CONGELADO_MS) {
  return `${JSON.stringify(montarStoreStatsVazioCongelado(instanteMs), null, 1)}\n`;
}
function canonizar(valor) {
  if (valor === null || typeof valor !== 'object') {
    if (valor === undefined) return 'null';
    if (typeof valor === 'number' && !Number.isFinite(valor)) return 'null';
    return JSON.stringify(valor);
  }
  if (Array.isArray(valor)) return `[${valor.map((item) => canonizar(item === undefined ? null : item)).join(',')}]`;
  const chaves = Object.keys(valor).filter((chave) => valor[chave] !== undefined).sort();
  return `{${chaves.map((chave) => `${JSON.stringify(chave)}:${canonizar(valor[chave])}`).join(',')}}`;
}
/** Campos que o FIEL grava no boot (lista explícita e versionada; Duet 17/12 04:25). Saem só da comparação
 *  declarado × disco; entre os lados, depois do boot, o porte tem de gravar o mesmo valor que o fiel
 *  (`metadadoDoPar` compara). `studyStats.meta.frozen`: `recordActivity` do boot fiel grava `false`
 *  (`desk/src/study-data/statistics.cjs:359`). Projeção legado (17/12): `conversations[].delivery`,
 *  `[].messages`, `[].nativeEstablished` e `[].nativeTurns` são reescritos no boot quando há turno em
 *  voo/.turn (`desk/course-state-host.cjs:236` → `tutor-engine-host.cjs:199-202` →
 *  `src/agents/conversations.cjs:457-475`; `.turn` em `conversation-turn.cjs:30/86`); `free.workspaces[].nativePath/rev/updatedAt`
 *  são gravados no boot por `desk/src/boot-host.mts:102` → `free-boot-recovery.cjs:16/26-27` →
 *  `free-workspace-store.cjs:112-114`. `activities`, `sidechats`, `mesa-backup` e `ggb` não são
 *  gravados no boot. Nada sai por omissão. */
export const CAMPOS_DE_BOOT = Object.freeze(['studyStats.meta.frozen', 'conversations[].delivery',
  'conversations[].messages', 'conversations[].nativeEstablished', 'conversations[].nativeTurns',
  'free.workspaces[].nativePath', 'free.workspaces[].rev', 'free.workspaces[].updatedAt']);

function coletarCampo(no, partes, pos, valores) {
  if (!no || typeof no !== 'object') return;
  const parte = partes[pos], ehLista = parte.endsWith('[]'), chave = ehLista ? parte.slice(0, -2) : parte;
  if (ehLista) {
    if (Array.isArray(no[chave])) for (const item of no[chave]) {
      if (item && typeof item === 'object') pos === partes.length - 1 ? valores.push(item) : coletarCampo(item, partes, pos + 1, valores);
    }
    return;
  }
  if (pos === partes.length - 1) { valores.push(no[chave] === undefined ? null : no[chave]); delete no[chave]; return; }
  if (no[chave] && typeof no[chave] === 'object') coletarCampo(no[chave], partes, pos + 1, valores);
}

/** Separa os campos de boot da projeção: `{semBoot, valoresDeBoot}` (cópia; a projeção recebida não muda). */
export function separarCamposDeBoot(projecao) {
  const semBoot = JSON.parse(JSON.stringify(projecao));
  /** @type {Record<string, unknown>} */
  const valoresDeBoot = {};
  for (const campo of CAMPOS_DE_BOOT) {
    const valores = [];
    coletarCampo(semBoot, campo.split('.'), 0, valores);
    valoresDeBoot[campo] = campo.includes('[]') ? valores : (valores.length ? valores[0] : null);
  }
  return {semBoot, valoresDeBoot};
}

const LIVRO_RECAPTURA_PAGINAS = 12;
const LIVRO_RECAPTURA_LARGURA = 595;
const LIVRO_RECAPTURA_ALTURA = 842;
const LIVRO_RECAPTURA_LINHA_TOPO = 69;
const LIVRO_RECAPTURA_LINHA_ALTURA = 14;
const LIVRO_RECAPTURA_EXERCICIO_TOPO = 231;
const LIVRO_RECAPTURA_EXERCICIOS = Object.freeze({
  3: Object.freeze({numero: '1.2', texto: '1.2 Seja f(x) = x^2. Qual e o valor de f(3)?'}),
  7: Object.freeze({numero: '2.1', texto: '2.1 Uma tabela tem 3 linhas. Quantas celulas tem se cada linha tem 4 colunas e cada coluna tem 2 linhas?'}),
});
function linhasPaginaLivroRecaptura(pagina) {
  return Array.from({length: 4}, (_, i) => FRASES_LIVRO_RECAPTURA[(pagina * 3 + i * 5) % FRASES_LIVRO_RECAPTURA.length]);
}
function caixaFiguraLivroRecaptura(pagina) {
  return [120, 632 - (pagina % 5) * 30, 200, 90];
}
/** Índice do livro sintético coerente: caixas top-down (595×842) alinhadas
 *  às linhas do PDF (bases 80/96/112/128 e exercício 242) e à figura. */
export function indiceLivroRecaptura() {
  const blocos = [];
  for (let pagina = 1; pagina <= LIVRO_RECAPTURA_PAGINAS; pagina++) {
    const linhas = linhasPaginaLivroRecaptura(pagina);
    blocos.push({pagina, passo: 1, tipo: 'texto', texto: linhas.join(' '),
      caixa: [56, LIVRO_RECAPTURA_LINHA_TOPO, 480, 3 * 16 + LIVRO_RECAPTURA_LINHA_ALTURA],
      linhas: linhas.map((texto, i) => ({texto, caixa: [56, LIVRO_RECAPTURA_LINHA_TOPO + i * 16, 480, LIVRO_RECAPTURA_LINHA_ALTURA]}))});
    blocos.push({pagina, passo: 2, tipo: 'figura', caixa: caixaFiguraLivroRecaptura(pagina)});
    const exercicio = LIVRO_RECAPTURA_EXERCICIOS[/** @type {3 | 7} */ (/** @type {unknown} */ (pagina))];
    if (exercicio) {
      blocos.push({pagina, passo: 3, tipo: 'texto', texto: exercicio.texto,
        caixa: [56, LIVRO_RECAPTURA_EXERCICIO_TOPO, 480, LIVRO_RECAPTURA_LINHA_ALTURA],
        linhas: [{texto: exercicio.texto, caixa: [56, LIVRO_RECAPTURA_EXERCICIO_TOPO, 480, LIVRO_RECAPTURA_LINHA_ALTURA]}],
        exercicio: exercicio.numero, exercicioId: `${pagina}:3`});
    }
  }
  return {versao: VERSAO_INDICE, titulo: TITULO_LIVRO_RECAPTURA, paginas: LIVRO_RECAPTURA_PAGINAS,
    secoes: SECOES_LIVRO_RECAPTURA.map((s) => ({titulo: s.titulo, pagina: s.pagina, nivel: s.nivel})),
    capitulos: 3, blocos, semTexto: [], paginasRespostas: [12], origemSumario: 'titulos', operacoes: [],
    respostas: {'3:3': {...RESPOSTAS_LIVRO_RECAPTURA['3:3']}, '7:3': {...RESPOSTAS_LIVRO_RECAPTURA['7:3']}}};
}
export function leituraLivroRecaptura() {
  return {pagina: 1, leuAte: {pagina: 1, passo: 1}, inverter: false, largura: false, zoom: 1, texto: false, ativa: true};
}
export function marcasLivroRecaptura() {
  return {paginas: [{pagina: 1}], trechos: [{id: '11111111-2222-4333-8444-555555555555', pagina: 1, passo: 1,
    texto: linhasPaginaLivroRecaptura(1).join(' '), nota: 'Rever antes da prova'}]};
}
export function tutorLivroRecaptura() {
  return {id: '22222222-3333-4444-8555-666666666666', engine: 'opencode'};
}
function escaparPdfLiterais(texto) {
  return texto.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}
function bytesLatin1Pdf(texto) {
  return Buffer.from(texto.replace(/—/g, '\x97'), 'latin1');
}
function conteudoPaginaLivroRecaptura(pagina) {
  const linhas = linhasPaginaLivroRecaptura(pagina);
  const ops = ['BT', '/F1 16 Tf', '56 790 Td',
    `(${escaparPdfLiterais(`${TITULO_LIVRO_RECAPTURA} - página ${pagina}`)}) Tj`, '/F1 11 Tf', '0 -28 Td'];
  linhas.forEach((linha, i) => {
    ops.push(`(${escaparPdfLiterais(linha)}) Tj`);
    if (i < linhas.length - 1) ops.push('0 -16 Td');
  });
  ops.push('ET');
  const exercicio = LIVRO_RECAPTURA_EXERCICIOS[/** @type {3 | 7} */ (/** @type {unknown} */ (pagina))];
  if (exercicio) ops.push('BT', '/F1 11 Tf', '56 600 Td', `(${escaparPdfLiterais(exercicio.texto)}) Tj`, 'ET');
  const figura = caixaFiguraLivroRecaptura(pagina);
  ops.push('0.2 0.4 0.8 RG 1.5 w', `120 ${LIVRO_RECAPTURA_ALTURA - (figura[1] + figura[3])} 200 90 re S`, '56 50 m 540 50 l S');
  return `${ops.join('\n')}\n`;
}
/** PDF sintético de 12 páginas do livro da recaptura (determinístico, sem
 *  compressão: o pdf.js do leitor aceita e o sha256 fica estável). */
export function gerarPdfLivroRecaptura() {
  const objetos = [];
  const novo = (corpo) => { objetos.push(Buffer.isBuffer(corpo) ? corpo : Buffer.from(corpo)); return objetos.length; };
  novo(''); novo('');
  novo('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const filhos = [];
  for (let pagina = 1; pagina <= LIVRO_RECAPTURA_PAGINAS; pagina++) {
    const fluxoBytes = bytesLatin1Pdf(conteudoPaginaLivroRecaptura(pagina));
    const fluxo = novo(Buffer.concat([Buffer.from(`<< /Length ${fluxoBytes.length} >>\nstream\n`), fluxoBytes, Buffer.from('endstream')]));
    filhos.push(novo(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${LIVRO_RECAPTURA_LARGURA} ${LIVRO_RECAPTURA_ALTURA}] /Contents ${fluxo} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`));
  }
  objetos[0] = Buffer.from('<< /Type /Catalog /Pages 2 0 R >>');
  objetos[1] = Buffer.from(`<< /Type /Pages /Kids [${filhos.map((n) => `${n} 0 R`).join(' ')}] /Count ${LIVRO_RECAPTURA_PAGINAS} >>`);
  const partes = [Buffer.from('%PDF-1.4\n')];
  const deslocamentos = [];
  let total = partes[0].length;
  objetos.forEach((corpo, i) => {
    deslocamentos.push(total);
    const cabecalho = Buffer.from(`${i + 1} 0 obj\n`);
    const fim = Buffer.from('\nendobj\n');
    partes.push(cabecalho, corpo, fim);
    total += cabecalho.length + corpo.length + fim.length;
  });
  const xref = total;
  let cauda = `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (const deslocamento of deslocamentos) cauda += `${String(deslocamento).padStart(10, '0')} 00000 n \n`;
  cauda += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  partes.push(Buffer.from(cauda));
  return Buffer.concat(partes);
}
/** Capa sintética 240×320 em gradiente (o mesmo tamanho/aspecto da capa da
 *  estante), determinística e sem dado real. */
export function pngCapaLivroRecaptura() {
  const largura = 240, altura = 320;
  const linhas = [];
  for (let y = 0; y < altura; y++) {
    const linha = Buffer.alloc(1 + largura * 3);
    const t = y / (altura - 1);
    for (let x = 0; x < largura; x++) {
      linha[1 + x * 3] = Math.round(42 + t * (196 - 42));
      linha[2 + x * 3] = Math.round(68 + t * (132 - 68));
      linha[3 + x * 3] = Math.round(122 + t * (104 - 122));
    }
    linhas.push(linha);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largura, 0); ihdr.writeUInt32BE(altura, 4); ihdr[8] = 8; ihdr[9] = 2;
  const bloco = (tipo, dados) => {
    const tamanho = Buffer.alloc(4); tamanho.writeUInt32BE(dados.length, 0);
    const tipoEDados = Buffer.concat([Buffer.from(tipo, 'latin1'), dados]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(tipoEDados) >>> 0, 0);
    return Buffer.concat([tamanho, tipoEDados, crc]);
  };
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco('IHDR', ihdr),
    bloco('IDAT', deflateSync(Buffer.concat(linhas))), bloco('IEND', Buffer.alloc(0))]);
}
export function idLivroRecaptura() {
  return createHash('sha256').update(gerarPdfLivroRecaptura()).digest('hex');
}
function escreverLivroRecaptura(raiz) {
  const pdf = gerarPdfLivroRecaptura();
  const id = createHash('sha256').update(pdf).digest('hex');
  const livros = path.join(raiz, 'livros');
  rmSync(livros, {recursive: true, force: true});
  const pasta = path.join(livros, id);
  mkdirSync(pasta, {recursive: true});
  writeFileSync(path.join(pasta, 'livro.pdf'), pdf);
  writeFileSync(path.join(pasta, 'capa.png'), pngCapaLivroRecaptura());
  writeFileSync(path.join(pasta, 'indice.json'), `${JSON.stringify(indiceLivroRecaptura(), null, 1)}\n`);
  writeFileSync(path.join(pasta, 'leitura.json'), `${JSON.stringify(leituraLivroRecaptura(), null, 1)}\n`);
  writeFileSync(path.join(pasta, 'marcas.json'), `${JSON.stringify(marcasLivroRecaptura(), null, 1)}\n`);
  writeFileSync(path.join(pasta, 'tutor.json'), `${JSON.stringify(tutorLivroRecaptura(), null, 1)}\n`);
  return id;
}

/** sha256 hex do JSON canônico (chaves ordenadas, sem espaços, UTF-8). */
export function hashEstadoDados(projecao) {
  if (!projecao || typeof projecao !== 'object' || Array.isArray(projecao)) {
    throw new Error(`hashEstadoDados: recebido ${JSON.stringify(projecao)}; esperado objeto de projeção do estado de dados`);
  }
  return createHash('sha256').update(canonizar(projecao), 'utf8').digest('hex');
}
function lerJson(caminho) {
  if (!existsSync(caminho)) return null;
  try { return JSON.parse(readFileSync(caminho, 'utf8')); } catch { return {__ilegivel: true}; }
}
function normalizarPlano(plano) {
  if (!plano || typeof plano !== 'object' || Array.isArray(plano)) return null;
  const tasks = Array.isArray(plano.tasks) ? plano.tasks.map((t) => ({id: String(t?.id ?? ''), text: String(t?.text ?? ''),
    done: !!t?.done, pdf: String(t?.pdf ?? ''), page: Number(t?.page ?? 0)})) : [];
  const exams = Array.isArray(plano.exams) ? plano.exams.map((e) => ({id: String(e?.id ?? ''), date: String(e?.date ?? ''), name: String(e?.name ?? '')})) : [];
  return {tasks, notes: String(plano.notes ?? ''), exams, examDismissedOn: String(plano.examDismissedOn ?? '')};
}
function normalizarStats(stats) {
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return null;
  const meta = stats.meta && typeof stats.meta === 'object' ? stats.meta : {};
  const t = meta.timer && typeof meta.timer === 'object' ? meta.timer : {};
  const timer = {running: t.running ?? null, idle: t.idle ?? null, held: t.held ?? null,
    courseId: t.courseId ?? null, startedAt: t.startedAt ?? null, seconds: t.seconds ?? null, lastSession: t.lastSession ?? null};
  /* `studyStats.prompts[].id` é UUID aleatório gerado nos dois lados a cada
     aceite (`crypto.randomUUID()`: `apoio-shim.mjs:1571`; fiel
     `tutor-prompt-host.cjs:125`), então só esse campo vira marcador fixo
     quando casa com UUID; ids determinísticos da semente ficam intactos e
     `prompts` malformado não vira `[]` (hashes `cf3168ed…` e `5e225716…`
     preservados). */
  const prompts = Array.isArray(stats.prompts)
    ? stats.prompts.map((/** @type {any} */ p) => (p && typeof p === 'object' && !Array.isArray(p) && typeof p.id === 'string'
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.id)
      ? {...p, id: '<uuid>'} : p))
    : (Object.hasOwn(stats, 'prompts') ? stats.prompts : []);
  return {version: stats.version ?? null, activity: stats.activity ?? {}, prompts, usage: stats.usage ?? {},
    meta: {createdAt: meta.createdAt ?? null, resetAt: meta.resetAt ?? null, frozen: meta.frozen ?? null, timer}};
}
function sha256Texto(texto) {
  return createHash('sha256').update(texto).digest('hex');
}
function arquivosSob(raiz) {
  if (!existsSync(raiz)) return [];
  const encontrados = [];
  const pilha = [raiz];
  while (pilha.length) {
    const atual = pilha.pop();
    for (const entrada of readdirSync(atual, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(atual, entrada.name);
      if (entrada.isDirectory()) pilha.push(abs);
      else if (entrada.isFile()) encontrados.push(path.relative(raiz, abs).split(path.sep).join('/'));
    }
  }
  return encontrados.sort();
}
function digestPasta(raiz) {
  if (!existsSync(raiz) || !statSync(raiz).isDirectory()) return null;
  const arquivos = arquivosSob(raiz).map((rel) => ({caminho: rel,
    sha256: sha256Texto(readFileSync(path.join(raiz, ...rel.split('/'))).toString('base64'))}));
  /* Lista de arquivos, não projeção: hashEstadoDados recusa array (achado na captura real 17/12, livros/ do porte). */
  return createHash('sha256').update(canonizar(arquivos), 'utf8').digest('hex');
}
function lerNotas(pastaCurso) {
  const dir = pastaCurso ? path.join(pastaCurso, 'Notas') : '';
  if (!dir || !existsSync(dir)) return [];
  return arquivosSob(dir).filter((rel) => rel.endsWith('.md')).map((rel) => ({
    caminho: rel, sha256: sha256Texto(readFileSync(path.join(dir, ...rel.split('/')), 'utf8'))}));
}
function projetarFiel(raiz) {
  const desk = lerJson(path.join(raiz, 'desk.json')) || {};
  const config = lerJson(path.join(raiz, 'config.json')) || {};
  const cursoId = String(desk.courseId ?? config.courses?.[0]?.id ?? CURSO_ID);
  const plano = desk.studyPlan ?? desk.courseStates?.[cursoId]?.studyPlan ?? desk.courseStates?.[cursoId]?.state?.studyPlan ?? null;
  const pastaCurso = config.courses?.[0]?.path ? String(config.courses[0].path) : '';
  return {versao: 1, cursoId, studyPlan: normalizarPlano(plano),
    study: projetarEstudoFiel(desk, cursoId), pdfs: projetarPdfsFiel(desk, cursoId),
    review: lerJson(path.join(raiz, 'review.json')), reviewSchedule: lerJson(path.join(raiz, 'review-schedule.json')),
    pdfNotes: lerJson(path.join(raiz, 'pdf-notes.json')), studyStats: normalizarStats(lerJson(path.join(raiz, 'study-stats.json'))),
    cards: projetarCardsFiel(raiz), conversations: projetarConversasFiel(raiz),
    examRounds: projetarExamRoundsFiel(raiz), pending: projetarPending(raiz),
    chatLibrary: projetarChatLibraryFiel(raiz),
    arquivosXopp: projetarArquivosXopp(raiz), arquivosPdf: projetarArquivosPdf(raiz),
    free: projetarFreeFiel(raiz, desk), activities: projetarActivitiesFiel(raiz),
    sidechats: projetarSidechatsFiel(raiz), mesaBackup: projetarMesaBackup(raiz), ggb: projetarGgbFiel(raiz),
    cofre: projetarCofreCursos(config),
    notas: lerNotas(pastaCurso), livrosDigest: digestPasta(path.join(raiz, 'livros'))};
}
function projetarPorte(raiz) {
  const estado = lerJson(path.join(raiz, 'estado.json')) || {};
  const config = lerJson(path.join(raiz, 'config.json')) || {};
  const cursoId = String(estado.courseId ?? config.courses?.[0]?.id ?? CURSO_ID);
  const estudo = path.join(raiz, 'estudo');
  const pastaCurso = config.courses?.[0]?.path ? String(config.courses[0].path) : '';
  return {versao: 1, cursoId, studyPlan: normalizarPlano(estado.studyPlan),
    study: projetarEstudoPorte(estado), pdfs: projetarPdfsPorte(estado),
    review: lerJson(path.join(estudo, 'review.json')), reviewSchedule: lerJson(path.join(estudo, 'review-schedule.json')),
    pdfNotes: lerJson(path.join(estudo, 'pdf-notes.json')), studyStats: normalizarStats(lerJson(path.join(estudo, 'study-stats.json'))),
    cards: projetarCardsPorte(raiz), conversations: projetarConversasPorte(raiz),
    examRounds: projetarExamRoundsPorte(raiz), pending: projetarPending(raiz),
    chatLibrary: projetarChatLibraryPorte(raiz),
    arquivosXopp: projetarArquivosXopp(raiz), arquivosPdf: projetarArquivosPdf(raiz),
    free: projetarFreePorte(estado), activities: projetarActivitiesPorte(raiz),
    sidechats: projetarSidechatsPorte(raiz), mesaBackup: projetarMesaBackup(raiz, PASTA_BACKUP_PORTE), ggb: projetarGgbPorte(raiz),
    cofre: projetarCofreCursos(config),
    notas: lerNotas(pastaCurso), livrosDigest: digestPasta(path.join(raiz, 'livros'))};
}
function projetarEstado(lado, raiz) {
  return lado === 'fiel' ? projetarFiel(raiz) : projetarPorte(raiz);
}
export function exigirOpcao(condicao, mensagem) { if (!condicao) throw new Error(mensagem); }
export function rotuloDe(ms) {
  const d = new Date(ms);
  const pad2 = (n) => String(n).padStart(2, '0');
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
export function gravarJson(caminho, valor, espacos = 2) {
  mkdirSync(path.dirname(caminho), {recursive: true});
  writeFileSync(caminho, `${JSON.stringify(valor, null, espacos)}\n`);
}
function prepararPreset(nome, opcoes) {
  const instanteMs = Number.isFinite(opcoes.instanteMs) ? Number(opcoes.instanteMs) : INSTANTE_CONGELADO_MS;
  if (nome === 'mesa-limpa') {
    const estudoStats = opcoes.estudoStats ?? false;
    exigirOpcao(estudoStats === false || estudoStats === 'iniciado-congelado',
      `montarEstadoTravado: estudoStats=${JSON.stringify(estudoStats)}; esperado false ou "iniciado-congelado"`);
    return {instanteMs, plano: planoLimpo(), review: sementeRevisaoFutura(30, instanteMs), stats: estudoStats};
  }
  if (nome === 'plano-congelado' || nome === 'plano-congelado-vazio') {
    const cena = nome === 'plano-congelado-vazio' ? 'vazio' : (opcoes.cena || 'normal');
    if (opcoes.recaptura === true) {
      return {instanteMs, plano: planoEstudoRecaptura(cena, instanteMs), review: sementeRevisaoRecaptura(instanteMs),
        stats: true, statsPrefixo: PREFIXO_STATS_RECAPTURA};
    }
    return {instanteMs, plano: planoCongelado(cena, instanteMs), review: sementeRevisao(instanteMs), stats: true};
  }
  if (nome === 'revisao-b7a') return {instanteMs, plano: planoLimpo(), review: sementeRevisao(instanteMs), stats: false};
  if (nome === 'plano-com-prova-b11f6') return {instanteMs, plano: planoComProvaB11f6(instanteMs), review: null, stats: false};
  /* Estado vazio puro do Caderno (item 9, recaptura sem B.7): sem plano (tarefas,
     notas e provas vazias), sem review.json/review-schedule.json e com a loja
     de estatísticas vazia (sem atividade/prompts/uso; pdf-notes.json vazio é o
     padrão de escreverLojas). */
  if (nome === 'caderno-vazio') return {instanteMs, plano: planoCongelado('vazio', instanteMs), review: null, stats: 'vazio-congelado'};
  if (nome === 'livros-recaptura') return {instanteMs, plano: planoCongelado('vazio'), review: null, stats: true,
    statsPrefixo: PREFIXO_STATS_LIVRO_RECAPTURA, livroRecaptura: true};
  /* Lista de matérias com a pasta nova do cofre (item 3 do plano-14): sem B.7,
     plano vazio puro (o gatilho fica "Plano", sem "· agora:") e sem revisão
     (o selo do Caderno fica "0", nunca "Caderno 1"). */
  if (nome === 'materias-cofre') return {instanteMs, plano: planoCongelado('vazio', instanteMs), review: null, stats: 'vazio-congelado'};
  if (nome === 'opencode-host') {
    const modelo = opcoes.modelo === undefined ? MODELO_OPENCODE_HOST : opcoes.modelo;
    if (typeof modelo !== 'string' || !/^[^\s/]+\/\S+$/.test(modelo)) {
      throw new Error(`montarEstadoTravado: modelo=${JSON.stringify(opcoes.modelo)}; recebido inválido; esperado "provedor/id" (ex.: ${MODELO_OPENCODE_HOST})`);
    }
    let conexoesFake = null;
    if (opcoes.conectados !== undefined) {
      const ids = Array.isArray(opcoes.conectados) ? opcoes.conectados : null;
      if (!ids || ids.length === 0 || ids.some((id) => typeof id !== 'string' || !PROVEDORES_CURADOS_OPENCODE.includes(id))) {
        throw new Error(`montarEstadoTravado: conectados=${JSON.stringify(opcoes.conectados)}; recebido inválido; esperado lista não vazia de provedores curados (${PROVEDORES_CURADOS_OPENCODE.join(', ')})`);
      }
      conexoesFake = conexoesOpenCodeSinteticas(ids);
    }
    return {instanteMs, plano: planoCongelado('vazio'), review: null, stats: 'vazio-congelado', modelo, conexoesFake};
  }
  throw new Error(`montarEstadoTravado: nome=${JSON.stringify(nome)}; esperado um de ${NOMES_ESTADO_TRAVADO.join(', ')}`);
}
function copiarFixtureLivros(raiz, fixture) {
  const origem = fixture && typeof fixture.livros === 'string' ? fixture.livros : '';
  if (!origem || !existsSync(origem)) return;
  const destino = path.join(raiz, 'livros');
  if (path.resolve(origem) === path.resolve(destino)) return;
  rmSync(destino, {recursive: true, force: true});
  cpSync(origem, destino, {recursive: true});
}
function copiarFixtureNotas(pastaCurso, fixture, cursoId) {
  const origem = fixture && typeof fixture.notas === 'string' ? fixture.notas : '';
  if (!origem || !existsSync(origem)) return;
  const destino = path.join(pastaCurso, 'Notas');
  for (const dir of [path.join(origem, 'Notas'), path.join(origem, cursoId, 'Notas')]) {
    if (!existsSync(dir)) continue;
    mkdirSync(destino, {recursive: true});
    for (const nome of readdirSync(dir)) {
      if (nome.endsWith('.md')) cpSync(path.join(dir, nome), path.join(destino, nome));
    }
  }
}
function escreverConfigFiel(raiz, ctx) {
  const pastaCurso = path.resolve(raiz, ctx.pastaCurso);
  mkdirSync(path.join(pastaCurso, 'Notas'), {recursive: true});
  const curso = {id: ctx.cursoId, name: ctx.nomeCurso, path: pastaCurso, folder: pastaCurso, workspaceId: ctx.cursoId,
    ...(ctx.kindCurso ? {kind: ctx.kindCurso} : {}),
    live: {structure: [{id: 'leitura-1', label: 'Enunciado', type: 'pdf'}]}};
  gravarJson(path.join(raiz, 'config.json'), {vaultPath: ctx.vaultPath ?? raiz, courses: [curso],
    desk: {panels: {[ctx.cursoId]: [{label: 'Enunciado', toggle: 'Formulário'}]}}});
  return pastaCurso;
}
function escreverConfigPorte(raiz, ctx) {
  const pastaCurso = path.resolve(raiz, ctx.pastaCurso);
  mkdirSync(pastaCurso, {recursive: true});
  gravarJson(path.join(raiz, 'config.json'), {vaultPath: ctx.vaultPath ?? raiz, runtimePath: raiz, piPath: '', claudePath: '', xournalPath: '',
    opencodePath: ctx.opencodePath ?? '', courses: [{id: ctx.cursoId, name: ctx.nomeCurso, path: pastaCurso, color: '#graphite'}], hiddenCourses: []});
  return pastaCurso;
}
/* Semeia no cofre a pasta nova que a 1.5.3 descobre pelo `_state.md`
   (`desk/courses.cjs:5,25-52`): só `Courses/Physics I/_state.md`, sem cadastro
   no config; nunca toca cofre real (a raiz é a base isolada do roteiro). */
function escreverCofreDaMateria(vaultPath) {
  const dirCofre = path.join(vaultPath, 'Courses', COFRE_PASTA_MATERIA);
  rmSync(dirCofre, {recursive: true, force: true});
  mkdirSync(dirCofre, {recursive: true});
  writeFileSync(path.join(dirCofre, '_state.md'), COFRE_ESTADO_MATERIA);
}
function criarSessaoFiel(raiz, ctx) {
  if (typeof ctx.criarSessao === 'function') return ctx.criarSessao({runtime: raiz, courseId: ctx.cursoId, engine: 'opencode'});
  if (typeof ctx.sessao === 'string' && ctx.sessao) return ctx.sessao;
  const dir = path.join(raiz, 'conversations');
  mkdirSync(dir, {recursive: true});
  const arquivo = path.join(dir, `opencode-${UUID_SESSAO_SINTETICA}.json`);
  gravarJson(arquivo, {schemaVersion: 1, engine: 'opencode', id: UUID_SESSAO_SINTETICA, nativeSessionId: null,
    nativeEstablished: false, courseId: ctx.cursoId, started: ctx.instanteMs, preview: '',
    ...(ctx.modelo ? {model: ctx.modelo} : {})});
  return arquivo;
}
function escreverLojas(dir, ctx) {
  mkdirSync(dir, {recursive: true});
  if (ctx.review) escreverSementeRevisao(dir, ctx.review);
  if (ctx.pdfNotes) writeFileSync(path.join(dir, 'pdf-notes.json'), ctx.pdfNotes);
  if (ctx.stats === 'vazio') writeFileSync(path.join(dir, 'study-stats.json'), textoStoreStatsVazio());
  else if (ctx.stats === 'vazio-congelado') writeFileSync(path.join(dir, 'study-stats.json'), textoStoreStatsVazioCongelado(ctx.instanteMs));
  else if (ctx.stats === 'iniciado-congelado') writeFileSync(path.join(dir, 'study-stats.json'), textoStoreStatsIniciadoCongelado(ctx.instanteMs));
  else if (ctx.stats) writeFileSync(path.join(dir, 'study-stats.json'), textoStoreStatsCongelado(ctx.instanteMs, ctx.statsPrefixo));
}
/** Cena de backup sintética dos roteiros de Restaurar/Prévia: dois snapshots
 *  válidos (o mais novo manual, o anterior automático), ledger no destino e
 *  `mesa-backup.json` apontando para ele. Nenhum caminho real nem credencial;
 *  o destino fica fora do runtime (quem chama decide a pasta). A versão mais
 *  nova traz uma matéria sintética em `courses/<Matéria>` (`.md`, fora do
 *  passeio .pdf/.xopp da projeção: o staging do preview em `.backup/staging`
 *  não muda o hash travado), com origem sintética ausente (stale nos dois
 *  lados → caixa "Usar as cópias restauradas" marcada por padrão) e uma
 *  referência à origem no config do snapshot (materialsChanges). */
export const BACKUP_PREVIA_MATERIAL = Object.freeze({
  courseId: 'curso-b1',
  name: 'Estudo (B.1)',
  archiveBase: 'courses/Estudo (B.1)',
  sourceDir: '/sintetico/Estudo (B.1)',
  sourceReal: '/sintetico/Estudo (B.1)',
  arquivo: 'Aula-sintetica.md',
});
export const BACKUP_PREVIA_MATERIAL_PATH = `${BACKUP_PREVIA_MATERIAL.archiveBase}/${BACKUP_PREVIA_MATERIAL.arquivo}`;
const TEXTO_MATERIAL_BACKUP_PREVIA = '# Aula sintetica restaurada\n\nResumo sintetico da materia.\n';
const MATERIAIS_BACKUP_PREVIA_RECENTE = Object.freeze([Object.freeze({
  courseId: BACKUP_PREVIA_MATERIAL.courseId, name: BACKUP_PREVIA_MATERIAL.name,
  archiveBase: BACKUP_PREVIA_MATERIAL.archiveBase, sourceDir: BACKUP_PREVIA_MATERIAL.sourceDir,
  sourceReal: BACKUP_PREVIA_MATERIAL.sourceReal,
})]);
export const BACKUP_PREVIA_SNAPSHOTS = Object.freeze([
  Object.freeze({
    id: 'snap-20261214T145900000Z-a1b2c3',
    created: '2026-12-14T14:59:00.000Z',
    reason: 'manual',
    label: '',
    materials: MATERIAIS_BACKUP_PREVIA_RECENTE,
    entries: Object.freeze([
      Object.freeze({path: 'config.json', kind: 'live', texto: `{"sintese":"config restaurada","materia":{"origem":"${BACKUP_PREVIA_MATERIAL.sourceDir}"}}\n`}),
      Object.freeze({path: 'mesa-backup.json', kind: 'live', texto: '{"sintese":"backup restaurado"}\n'}),
      Object.freeze({path: 'backup-sintetico/nota.txt', kind: 'live', texto: 'nota sintetica restaurada\n'}),
      Object.freeze({path: BACKUP_PREVIA_MATERIAL_PATH, kind: 'material', courseId: BACKUP_PREVIA_MATERIAL.courseId, texto: TEXTO_MATERIAL_BACKUP_PREVIA}),
    ]),
  }),
  Object.freeze({
    id: 'snap-20261213T120000000Z-b4c5d6',
    created: '2026-12-13T12:00:00.000Z',
    reason: 'auto',
    label: '',
    materials: Object.freeze([]),
    entries: Object.freeze([
      Object.freeze({path: 'config.json', kind: 'live', texto: '{"sintese":"config antiga"}\n'}),
      Object.freeze({path: 'backup-sintetico/nota-antiga.txt', kind: 'live', texto: 'nota sintetica antiga\n'}),
    ]),
  }),
]);
/** Entradas do snapshot ordenadas por caminho (como o snapshot fiel): bytes,
 *  sha256 e total, para o manifesto e a conferência dos roteiros. */
export function resumoSnapshotBackupPrevia(snapshot) {
  const entradas = [...snapshot.entries].map((item) => {
    const bytes = Buffer.from(item.texto, 'utf8');
    return {path: item.path, kind: item.kind, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'),
      texto: item.texto, ...(item.courseId ? {courseId: item.courseId} : {})};
  }).sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const total = entradas.reduce((soma, entrada) => soma + entrada.bytes, 0);
  const materials = (Array.isArray(snapshot.materials) ? snapshot.materials : []).map((item) => ({...item}));
  return {id: snapshot.id, created: snapshot.created, reason: snapshot.reason, label: snapshot.label || '', entries: entradas, count: entradas.length, bytes: total, materials};
}
/* Cada lado lê as próprias versões: a 1.5.3 na raiz do destino, o porte na subpasta dele. */
function escreverSementeBackupPrevia(raiz, destino, lado) {
  const raizAbs = path.resolve(raiz);
  const destinoAbs = path.resolve(destino);
  exigirOpcao(destinoAbs !== raizAbs && !destinoAbs.startsWith(raizAbs + path.sep),
    `escreverSementeBackupPrevia: destinoBackup=${JSON.stringify(destino)}; esperado pasta fora do runtime ${JSON.stringify(raiz)}`);
  const guarda = lado === 'porte' ? path.join(destinoAbs, PASTA_BACKUP_PORTE) : destinoAbs;
  /* Os dois lados podem dividir o destino: cada um limpa só o que é dele. */
  for (const nome of ['snapshots', 'ledger.json']) rmSync(path.join(guarda, nome), {recursive: true, force: true});
  mkdirSync(path.join(guarda, 'snapshots'), {recursive: true});
  const resumos = BACKUP_PREVIA_SNAPSHOTS.map(resumoSnapshotBackupPrevia);
  for (const resumo of resumos) {
    const dir = path.join(guarda, 'snapshots', resumo.id);
    mkdirSync(path.join(dir, 'data'), {recursive: true});
    for (const entrada of resumo.entries) {
      const arquivo = path.join(dir, 'data', ...entrada.path.split('/'));
      mkdirSync(path.dirname(arquivo), {recursive: true});
      writeFileSync(arquivo, entrada.texto);
    }
    const manifesto = {
      format: 1, id: resumo.id, created: resumo.created, reason: resumo.reason, label: resumo.label,
      deskVersion: '1.5.3', host: {platform: 'sintetico', node: 'sintetico'},
      runtime: {path: '/sintetico/runtime'}, materials: resumo.materials,
      policy: {binaries: 'include', excluded: 0, excludedBytes: 0, externalAllowlist: 0},
      counts: {entries: resumo.count, bytes: resumo.bytes, excluded: 0, skipped: 0},
      entries: resumo.entries.map(({path: rel, kind, bytes, sha256, courseId}) => ({path: rel, kind, bytes, sha256, ...(courseId ? {courseId} : {})})),
    };
    writeFileSync(path.join(dir, 'manifest.json'), `${JSON.stringify(manifesto, null, 2)}\n`);
    writeFileSync(path.join(dir, 'excluded.json'), `${JSON.stringify({excluded: [], warnings: []}, null, 2)}\n`);
  }
  const recente = resumos[0];
  const ledger = {
    lastBackupAt: recente.created, lastSnapshotId: recente.id, lastError: '',
    lastResult: {snapshotId: recente.id, created: recente.created, entries: recente.count, bytes: recente.bytes, excluded: 0, skippedBinary: 0, warnings: [], ms: 12},
    auto: {attemptedAt: '', snapshotId: '', error: ''}, gitError: '', gitAt: '',
  };
  writeFileSync(path.join(guarda, 'ledger.json'), `${JSON.stringify(ledger, null, 2)}\n`);
  writeFileSync(path.join(raizAbs, 'mesa-backup.json'), `${JSON.stringify({destination: destinoAbs}, null, 2)}\n`);
  return {destino: destinoAbs, snapshots: resumos};
}
/* O estudo vazio que os dois apps gravam no primeiro salvamento (`cleanStudy`, `desk-state-sanitize.cjs:83,95`). */
const ESTUDO_VAZIO = Object.freeze({title: '', xopp: ''});
function montarLadoFiel(raiz, ctx) {
  mkdirSync(path.join(raiz, 'config'), {recursive: true});
  mkdirSync(path.join(raiz, 'home'), {recursive: true});
  mkdirSync(path.join(raiz, 'tmp'), {recursive: true});
  escreverLojas(raiz, ctx);
  const pastaCurso = escreverConfigFiel(raiz, ctx);
  const sessao = criarSessaoFiel(raiz, ctx);
  const desk = {courseId: ctx.cursoId, session: sessao, studyPlan: ctx.plano,
    courseStates: {[ctx.cursoId]: {session: sessao, sessions: [{path: sessao}], studyPlan: ctx.plano, state: {studyPlan: ctx.plano},
      study: ctx.extrasDesk.study ?? ESTUDO_VAZIO, ...ctx.extrasCurso}},
    theme: ctx.tema === 'escuro' ? 'dark' : 'light', ...(ctx.semUiLanguage ? {} : {uiLanguage: ctx.uiLanguage}), bounds: ctx.bounds,
    releaseNotesSeen: ctx.releaseNotesSeen, pdfs: [], ...(camposDoModelo(ctx.modelo) ?? {}), ...ctx.extrasDesk};
  gravarJson(path.join(raiz, 'desk.json'), desk);
  gravarJson(path.join(raiz, 'estado.json'), {theme: desk.theme, ...(ctx.semUiLanguage ? {} : {uiLanguage: ctx.uiLanguage}), bounds: ctx.bounds, releaseNotesSeen: ctx.releaseNotesSeen, ...ctx.extrasEstado});
  return pastaCurso;
}
function montarLadoPorte(raiz, ctx) {
  mkdirSync(path.join(raiz, ctx.cursoId), {recursive: true});
  mkdirSync(path.join(raiz, 'dados'), {recursive: true});
  const estudo = path.join(raiz, 'estudo');
  escreverLojas(estudo, ctx);
  /* Sem `session` no estado o app cria uma conversa vazia na abertura, como a 1.5.3 sem `session` no
     desk.json; a semente do fiel já a declarava e a do porte não (par de Estatísticas, 18/12). */
  let sessaoDoEstado = {};
  if (ctx.tutorSessoes) {
    /* A loja antiga fica preservada (o app não a lê mais para dados); a loja
       atual é `conversations/opencode-<uuid>.json`, como na fiel. */
    gravarJson(path.join(estudo, 'tutor-sessoes.json'), {counter: 1, current: 'ses_local_1', selecao: null, resumos: {},
      sessions: [{id: 'ses_local_1', path: 'tutor/ses_local_1', label: ctx.rotuloSessao ?? rotuloDe(ctx.instanteMs), preview: '',
        started: ctx.instanteMs, engine: 'opencode', origin: 'mesa', model: '', instruida: false}]});
    const sessao = path.join(raiz, 'conversations', `opencode-${UUID_SESSAO_SINTETICA}.json`);
    sessaoDoEstado = {courseId: ctx.cursoId, session: sessao, courseStates: {[ctx.cursoId]: {session: sessao, sessions: [{path: sessao}]}}};
    gravarJson(sessao, {
      schemaVersion: 1, engine: 'opencode', id: UUID_SESSAO_SINTETICA, nativeSessionId: null,
      nativeEstablished: false, courseId: ctx.cursoId, started: ctx.instanteMs, preview: '',
      ...(ctx.modelo ? {model: ctx.modelo} : {}),
    });
  }
  const pastaCurso = escreverConfigPorte(raiz, ctx);
  gravarJson(path.join(raiz, 'estado.json'), {theme: ctx.tema === 'escuro' ? 'dark' : 'light', chatWidth: 390, pdfSplit: 0.5,
    releaseNotesSeen: ctx.releaseNotesSeen, ...(ctx.semUiLanguage ? {} : {uiLanguage: ctx.uiLanguage}), studyPlan: ctx.plano,
    study: ESTUDO_VAZIO, ...sessaoDoEstado, ...(camposDoModelo(ctx.modelo) ?? {}), ...ctx.extrasEstado});
  gravarJson(path.join(raiz, 'janela-limites.json'), ctx.bounds);
  return pastaCurso;
}
/* Opções semânticas da semente das telas de Sidechat/passividade sem B.7:
   - `semRevisao`: não grava review.json/review-schedule.json (sem selo do
     Caderno e sem revisão vencida);
   - `estudoStats: 'iniciado-congelado'` (mesa-limpa): grava `study-stats.json`
     com o cronômetro do curso ligado no instante (`montarStoreStatsIniciadoCongelado`),
     a forma que o boot dos dois lados estabiliza (`show` + batimento);
   - `estudo` {title, xopp?}: grava o mesmo `study` no topo do desk.json, em
     courseStates[curso] e no estado.json do porte; `xopp` relativo cria o
     arquivo sintético na pasta do curso (mesmo nome/bytes nos dois lados);
   - `sidechat` {chatWidth, pdfSplit, passivityNotice, sidechatAlwaysOnTop,
     sidechatDetached}: flags de layout/aviso iguais no desk.json fiel e no
     estado.json do porte;
   - `lateral` {pergunta, resposta}: descritor em sidechats/sc-<uuid>.json (com
     as mensagens do turno no cache do descritor), índice por sessão principal
     e conversa nativa entregue com as mesmas mensagens em
     conversations/opencode-<uuid>.json;
   - `rodada` {phase?, exam?}: registro da rodada no formato de cada layout
     (exam-rounds/<sha256>.json na fiel, estudo/exam-rounds.json no porte).
   - `atividades` [entrada]: loja por conversa `activities/<sha256(portableId)
     [:24]>/{index.json,state.json,docs/<id>-v1.json}` nos dois lados e o
     documento do protocolo `activity-docs/<id>-v1.html` no porte (a fiel
     monta o documento em memória); cada entrada {id, toolCallId, spec,
     createdAt?, pieceCallId?} é validada e normalizada por
     `normalizarSpecAtividade`.
   O caminho absoluto da base fica fora da projeção (nome+sha256/hash canônico). */
function caminhoSessaoSintetica(raiz) {
  return path.join(raiz, 'conversations', `opencode-${UUID_SESSAO_SINTETICA}.json`);
}
function aplicarExtrasSemanticos(raiz, ctx, opcoes) {
  if (opcoes.estudo && typeof opcoes.estudo === 'object') {
    const pastaCurso = path.resolve(raiz, ctx.pastaCurso);
    const title = String(opcoes.estudo.title ?? '');
    const xoppNome = typeof opcoes.estudo.xopp === 'string' ? opcoes.estudo.xopp.trim() : '';
    let xopp = '';
    if (xoppNome) {
      exigirOpcao(!path.isAbsolute(xoppNome), `montarEstadoTravado: estudo.xopp=${JSON.stringify(xoppNome)}; esperado nome relativo de arquivo sintético dentro da base`);
      const destino = path.join(pastaCurso, xoppNome);
      const rel = path.relative(raiz, destino);
      exigirOpcao(rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel), `montarEstadoTravado: estudo.xopp=${JSON.stringify(xoppNome)}; esperado arquivo dentro de ${JSON.stringify(raiz)}`);
      mkdirSync(path.dirname(destino), {recursive: true});
      writeFileSync(destino, typeof opcoes.estudo.xoppConteudo === 'string' ? opcoes.estudo.xoppConteudo : TEXTO_XOPP_SINTETICO);
      xopp = destino;
    }
    const study = {title, xopp};
    ctx.estudo = study;
    ctx.extrasDesk = {...ctx.extrasDesk, study};
    ctx.extrasCurso = {...ctx.extrasCurso, study};
    ctx.extrasEstado = {...ctx.extrasEstado, study};
  }
  if (opcoes.sidechat && typeof opcoes.sidechat === 'object') {
    for (const campo of ['chatWidth', 'pdfSplit', 'passivityNotice', 'sidechatAlwaysOnTop', 'sidechatDetached']) {
      if (opcoes.sidechat[campo] === undefined) continue;
      ctx.extrasDesk = {...ctx.extrasDesk, [campo]: opcoes.sidechat[campo]};
      ctx.extrasEstado = {...ctx.extrasEstado, [campo]: opcoes.sidechat[campo]};
    }
  }
}
function escreverLateralSintetico(raiz, ctx, opcoes) {
  const lateral = opcoes.lateral;
  const pergunta = typeof lateral.pergunta === 'string' ? lateral.pergunta : '';
  const resposta = typeof lateral.resposta === 'string' ? lateral.resposta : '';
  exigirOpcao(pergunta !== '' && resposta !== '', `montarEstadoTravado: lateral=${JSON.stringify(lateral)}; esperado {pergunta, resposta} com textos não vazios`);
  const sessao = caminhoSessaoSintetica(raiz);
  exigirOpcao(existsSync(sessao), `montarEstadoTravado: lateral recebido sem sessão sintética em ${JSON.stringify(sessao)}; esperado mesa-limpa com sessão em conversations/`);
  const nativoCaminho = path.join(raiz, 'conversations', `opencode-${UUID_CONVERSA_LATERAL_SINTETICA}.json`);
  /* Turno entregue persistido como na 1.5.3: o descritor guarda o cache de
     mensagens (`sidechat-manager.cjs:606` appendMessage no envio e `:253-255`
     no `message_end`; `sidechat-store.cjs:233-239`) e o registro nativo carrega
     as mesmas mensagens. A fiel exibe pelo registro nativo (`storedMessages`,
     `sidechat-manager.cjs:310-325`); o porte pelo descritor (`payloadPara`,
     `casca-real/sidechat-shim.mjs:1102-1116`). */
  const mensagensLateral = [
    {role: 'user', content: [{type: 'text', text: pergunta}]},
    {role: 'assistant', content: [{type: 'text', text: resposta}]},
  ];
  gravarJson(nativoCaminho, {
    schemaVersion: 1, engine: 'opencode', id: UUID_CONVERSA_LATERAL_SINTETICA, nativeSessionId: null,
    nativeEstablished: false, courseId: ctx.cursoId, started: ctx.instanteMs, preview: pergunta.slice(0, 160),
    messages: mensagensLateral,
  });
  const estudo = ctx.estudo ?? {title: '', xopp: ''};
  const contexto = {mainSession: sessao, refs: [], study: {title: estudo.title, xopp: estudo.xopp},
    at: ctx.instanteMs, digest: 'contexto-sintetico-lateral', key: 'chave-sintetica-lateral'};
  gravarJson(path.join(raiz, 'sidechats', `${ID_LATERAL_SINTETICO}.json`), {
    schemaVersion: 1, id: ID_LATERAL_SINTETICO, engine: 'opencode', courseId: ctx.cursoId, mainSession: sessao,
    createdAt: ctx.instanteMs, updatedAt: ctx.instanteMs, draft: '', messages: mensagensLateral, delivery: null,
    context: contexto, contextDeliveredKey: contexto.key, session: null, claude: nativoCaminho,
  });
  gravarJson(path.join(raiz, 'sidechats', 'index.json'), {version: 1, mapping: {[sessao]: ID_LATERAL_SINTETICO}});
}
/** Turno sintético de exibição (mesmo formato do descritor nativo: papéis +
 *  partes de texto + carimbo congelado), gravado no descritor da sessão
 *  principal e, com `anterior`, numa segunda sessão de histórico. */
function mensagensDoTurnoSintetico(pergunta, resposta, instanteMs) {
  return [
    {role: 'user', content: [{type: 'text', text: pergunta}], timestamp: instanteMs + 1000},
    {role: 'assistant', content: [{type: 'text', text: resposta}], timestamp: instanteMs + 2000},
  ];
}
function normalizarHistoricoSintetico(opcoes, ctx) {
  const historico = opcoes.historico;
  exigirOpcao(historico && typeof historico === 'object' && !Array.isArray(historico),
    `montarEstadoTravado: historico=${JSON.stringify(historico)}; esperado objeto {pergunta, resposta}`);
  exigirOpcao(typeof historico.pergunta === 'string' && historico.pergunta.trim() !== ''
    && typeof historico.resposta === 'string' && historico.resposta.trim() !== '',
    `montarEstadoTravado: historico=${JSON.stringify(historico)}; esperado {pergunta, resposta} com textos não vazios`);
  let anterior = null;
  if (historico.anterior !== undefined) {
    const segunda = historico.anterior;
    exigirOpcao(segunda && typeof segunda === 'object' && !Array.isArray(segunda)
      && typeof segunda.pergunta === 'string' && segunda.pergunta.trim() !== ''
      && typeof segunda.resposta === 'string' && segunda.resposta.trim() !== '',
      `montarEstadoTravado: historico.anterior=${JSON.stringify(segunda)}; esperado {pergunta, resposta} com textos não vazios`);
    const started = segunda.started === undefined ? ctx.instanteMs - DIA_MS : segunda.started;
    exigirOpcao(Number.isFinite(started) && started > 0,
      `montarEstadoTravado: historico.anterior.started=${JSON.stringify(segunda.started)}; esperado número finito > 0`);
    const preview = segunda.preview === undefined ? '' : segunda.preview;
    exigirOpcao(typeof preview === 'string',
      `montarEstadoTravado: historico.anterior.preview=${JSON.stringify(segunda.preview)}; esperado string`);
    anterior = {pergunta: segunda.pergunta, resposta: segunda.resposta, started, preview};
  }
  return {pergunta: historico.pergunta, resposta: historico.resposta, anterior};
}
/* Histórico travado do Tutor real: a conversa principal já tem um turno
   liquidado (papel+texto, o mesmo formato que `showHistory` desenha) e o
   `ses_` fixo entra no `fake-seed.json` para o serve falso conhecer a sessão
   sem GET/POST de criação (`FAKE_OPENCODE_SEED`; fake-opencode.mjs:1199-1207,
   1305). `preview` fica vazio como nas capturas do tutor-real-tela-inteira.
   `anterior` cria a segunda sessão e a lista `sessions` do curso nos dois
   layouts (`courseSessions` fiel: course-state-host.cjs:63-74; espelho no
   porte: loja-sessoes.mjs `listaDoCurso`). */
function escreverHistoricoSintetico(raiz, ctx, opcoes, lado) {
  if (opcoes.historico === undefined) return;
  const historico = normalizarHistoricoSintetico(opcoes, ctx);
  const sessao = caminhoSessaoSintetica(raiz);
  exigirOpcao(existsSync(sessao), `montarEstadoTravado: historico recebido sem sessão sintética em ${JSON.stringify(sessao)}; esperado mesa-limpa com sessão em conversations/`);
  const dirConversas = path.dirname(sessao);
  gravarJson(sessao, {
    schemaVersion: 1, engine: 'opencode', id: UUID_SESSAO_SINTETICA,
    nativeSessionId: SESSAO_NATIVA_HISTORICO, nativeEstablished: true, courseId: ctx.cursoId,
    started: ctx.instanteMs, preview: '',
    messages: mensagensDoTurnoSintetico(historico.pergunta, historico.resposta, ctx.instanteMs),
  });
  const sessoesFake = {[SESSAO_NATIVA_HISTORICO]: {messages: []}};
  const lista = [{path: sessao, started: ctx.instanteMs, preview: ''}];
  if (historico.anterior) {
    const anteriorCaminho = path.join(dirConversas, `opencode-${ID_SESSAO_ANTERIOR}.json`);
    gravarJson(anteriorCaminho, {
      schemaVersion: 1, engine: 'opencode', id: ID_SESSAO_ANTERIOR,
      nativeSessionId: SESSAO_NATIVA_ANTERIOR, nativeEstablished: true, courseId: ctx.cursoId,
      started: historico.anterior.started, preview: historico.anterior.preview,
      messages: mensagensDoTurnoSintetico(historico.anterior.pergunta, historico.anterior.resposta, historico.anterior.started),
    });
    sessoesFake[SESSAO_NATIVA_ANTERIOR] = {messages: []};
    lista.push({path: anteriorCaminho, started: historico.anterior.started, preview: historico.anterior.preview});
  }
  gravarJson(path.join(raiz, 'fake-seed.json'), {sessions: sessoesFake});
  const arquivoEstado = lado === 'fiel' ? path.join(raiz, 'desk.json') : path.join(raiz, 'estado.json');
  const bruto = lerJson(arquivoEstado);
  exigirOpcao(bruto && typeof bruto === 'object' && !Array.isArray(bruto),
    `montarEstadoTravado: historico recebeu ${JSON.stringify(bruto)} em ${JSON.stringify(arquivoEstado)}; esperado estado legível`);
  const curso = bruto.courseStates && typeof bruto.courseStates === 'object' ? bruto.courseStates[ctx.cursoId] : null;
  exigirOpcao(curso && typeof curso === 'object' && !Array.isArray(curso),
    `montarEstadoTravado: historico recebeu courseStates[${ctx.cursoId}]=${JSON.stringify(curso)} em ${JSON.stringify(arquivoEstado)}; esperado semente com curso`);
  bruto.courseStates[ctx.cursoId] = {...curso, session: sessao, sessions: lista};
  gravarJson(arquivoEstado, bruto);
}
/* Semente de `connections` do serve fake no `fake-seed.json` lido por
   FAKE_OPENCODE_SEED (fake-opencode.mjs:1208-1218,1314): `{connections:
   {<integrationId>: [{type:'credential'|'env', id, label, method}]}}`, o mesmo
   formato da opção `connections` e de `GET /api/integration`
   (desk/src/opencode-providers-state.mjs:115-123,216); sintético, sem token.
   Preserva `sessions` se o mesmo arquivo já existir. */
function escreverConexoesFake(raiz, conexoes) {
  const arquivo = path.join(raiz, 'fake-seed.json');
  const existente = lerJson(arquivo);
  const base = existente && typeof existente === 'object' && !Array.isArray(existente) ? existente : {};
  gravarJson(arquivo, {...base, connections: conexoes});
}
function escreverRodadaSintetica(raiz, ctx, opcoes, lado) {
  const sessao = caminhoSessaoSintetica(raiz);
  exigirOpcao(existsSync(sessao), `montarEstadoTravado: rodada recebido sem sessão sintética em ${JSON.stringify(sessao)}; esperado mesa-limpa com sessão em conversations/`);
  const origem = typeof opcoes.rodada === 'object' && opcoes.rodada ? opcoes.rodada : {};
  const fase = typeof origem.phase === 'string' && origem.phase ? origem.phase : 'Tentando';
  const exame = origem.exam && typeof origem.exam === 'object' ? origem.exam : {};
  const registro = {phase: fase, exam: {
    id: String(exame.id ?? 'simulado-b11'),
    date: String(exame.date ?? dataLocalDe(ctx.instanteMs + 3 * 24 * 60 * 60 * 1000)),
    name: String(exame.name ?? 'Simulado B.11'),
  }};
  if (lado === 'fiel') {
    const nomeArquivo = `${createHash('sha256').update(JSON.stringify([ctx.cursoId, path.basename(sessao)])).digest('hex')}.json`;
    gravarJson(path.join(raiz, 'exam-rounds', nomeArquivo), registro);
  } else {
    gravarJson(path.join(raiz, 'estudo', 'exam-rounds.json'), {'': registro});
  }
}
/* Cartões sintéticos das telas de conversa (opção `cartoes` do
   `montarEstadoTravado`): a mesma lista de cartões crus vai para a fiel em
   `cards/<sha256(sessão)[:40]>.json` (`{schemaVersion, session, cards}`) e
   para o porte em `estudo/cards.json` (`{sessions: {<chave>: {session,
   cards}}}`), com `session` injetado e os campos do host validados aqui
   para o cartão não ser ignorado na leitura estrita dos dois lados. Sem a
   opção, nenhum arquivo de cartão é escrito (presets existentes intactos). */
const PADRAO_ID_CARTAO_ESTADO = /^card-[0-9a-f-]{36}$/;
function normalizarCartoesDasOpcoes(cartoes, instanteMs) {
  exigirOpcao(Array.isArray(cartoes) && cartoes.length > 0,
    `montarEstadoTravado: cartoes=${JSON.stringify(cartoes)}; esperado array não vazio de cartões {id, kind, ...}`);
  const vistos = new Set();
  return cartoes.map((bruto, indice) => {
    const rotulo = `montarEstadoTravado: cartoes[${indice}]`;
    exigirOpcao(bruto && typeof bruto === 'object' && !Array.isArray(bruto),
      `${rotulo}=${JSON.stringify(bruto)}; esperado objeto de cartão`);
    exigirOpcao(typeof bruto.id === 'string' && PADRAO_ID_CARTAO_ESTADO.test(bruto.id),
      `${rotulo}.id=${JSON.stringify(bruto.id)}; esperado card-<uuid> (card-[0-9a-f-]{36})`);
    exigirOpcao(!vistos.has(bruto.id),
      `${rotulo}.id=${JSON.stringify(bruto.id)}; esperado id único entre os cartões`);
    vistos.add(bruto.id);
    exigirOpcao(['note', 'quiz', 'ask'].includes(bruto.kind),
      `${rotulo}.kind=${JSON.stringify(bruto.kind)}; esperado "note", "quiz" ou "ask"`);
    const schemaVersion = bruto.schemaVersion === undefined ? 1 : bruto.schemaVersion;
    exigirOpcao(schemaVersion === 1, `${rotulo}.schemaVersion=${JSON.stringify(bruto.schemaVersion)}; esperado 1`);
    const createdAt = bruto.createdAt === undefined ? instanteMs : bruto.createdAt;
    exigirOpcao(Number.isFinite(createdAt) && createdAt > 0,
      `${rotulo}.createdAt=${JSON.stringify(bruto.createdAt)}; esperado número finito > 0`);
    exigirOpcao(bruto.state && typeof bruto.state === 'object' && !Array.isArray(bruto.state) && typeof bruto.state.$ === 'string',
      `${rotulo}.state=${JSON.stringify(bruto.state)}; esperado objeto {$, ...} do estado cru do cartão`);
    if (bruto.kind === 'note') {
      exigirOpcao(typeof bruto.title === 'string' && bruto.title.length > 0,
        `${rotulo}.title=${JSON.stringify(bruto.title)}; esperado texto não vazio`);
      exigirOpcao(typeof bruto.content === 'string' && bruto.content.length > 0,
        `${rotulo}.content=${JSON.stringify(bruto.content)}; esperado texto não vazio`);
    } else if (bruto.kind === 'quiz') {
      exigirOpcao(typeof bruto.question === 'string' && bruto.question.length > 0,
        `${rotulo}.question=${JSON.stringify(bruto.question)}; esperado texto não vazio`);
      exigirOpcao(Array.isArray(bruto.options) && bruto.options.length > 0,
        `${rotulo}.options=${JSON.stringify(bruto.options)}; esperado array não vazio de opções`);
      exigirOpcao(Array.isArray(bruto.correctValues),
        `${rotulo}.correctValues=${JSON.stringify(bruto.correctValues)}; esperado array`);
    } else {
      exigirOpcao(Array.isArray(bruto.questions) && bruto.questions.length > 0,
        `${rotulo}.questions=${JSON.stringify(bruto.questions)}; esperado array não vazio de perguntas`);
    }
    return {...bruto, schemaVersion, createdAt, state: {...bruto.state}};
  });
}
function escreverCartoesSinteticos(raiz, ctx, cartoes, lado) {
  const lista = normalizarCartoesDasOpcoes(cartoes, ctx.instanteMs);
  const arquivoEstado = lado === 'fiel' ? path.join(raiz, 'desk.json') : path.join(raiz, 'estado.json');
  const estado = lerJson(arquivoEstado);
  const sessao = estado && typeof estado.session === 'string' ? estado.session : '';
  exigirOpcao(sessao !== '',
    `montarEstadoTravado: cartoes recebido sem sessão em ${JSON.stringify(arquivoEstado)}; esperado sessão sintética criada pelo preset`);
  const cartoesComSessao = lista.map((cartao) => ({...cartao, session: sessao}));
  const chave = createHash('sha256').update(sessao).digest('hex').slice(0, 40);
  if (lado === 'fiel') {
    const dir = path.join(raiz, 'cards');
    mkdirSync(dir, {recursive: true});
    writeFileSync(path.join(dir, `${chave}.json`),
      `${JSON.stringify({schemaVersion: 1, session: sessao, cards: cartoesComSessao}, null, 2)}\n`);
  } else {
    const dir = path.join(raiz, 'estudo');
    mkdirSync(dir, {recursive: true});
    writeFileSync(path.join(dir, 'cards.json'),
      `${JSON.stringify({sessions: {[chave]: {session: sessao, cards: cartoesComSessao}}}, null, 2)}\n`);
  }
}
/* Atividades sintéticas das telas de chat/peça (opção `atividades` do
   `montarEstadoTravado`): grava a mesma loja por conversa lida pela 1.5.3 e
   pelo porte em `activities/<sha256(portableId)[:24]>/{index.json,state.json,
   docs/<id>-v1.json}` (desk/activity-store.cjs:6-11,396-410; shim
   cartao-atividades-shim.mjs:564-680,809-828; atividade_loja.rs:1-5). O porte
   recebe também o documento que o protocolo `mesa-activity://` serve em
   `activity-docs/<id>-v1.html` (estudo.rs:1031-1061,1320-1337); a fiel monta o
   documento em memória a partir da loja. Sem a opção, nenhum arquivo de
   atividade é escrito (presets existentes intactos). Não usar Date.now: o
   `createdAt` padrão é o instante congelado + 1 s por item. */
const PADRAO_ID_ATIVIDADE_ESTADO = /^act-[a-z0-9][a-z0-9-]{2,63}$/;
const MAX_ATIVIDADES_ESTADO = 200;
const MAX_TOOLCALLID_ATIVIDADE_ESTADO = 160;
function descricaoAtividade(valor) {
  try {
    const texto = JSON.stringify(valor);
    return texto === undefined ? String(valor) : texto;
  } catch {
    return String(valor);
  }
}
function normalizarAtividadesDasOpcoes(atividades, instanteMs) {
  exigirOpcao(Array.isArray(atividades) && atividades.length > 0,
    `montarEstadoTravado: atividades=${descricaoAtividade(atividades)}; recebido inválido; esperado array não vazio de atividades {id, toolCallId, spec}`);
  exigirOpcao(atividades.length <= MAX_ATIVIDADES_ESTADO,
    `montarEstadoTravado: atividades recebeu ${atividades.length} itens; recebido acima do teto; esperado até ${MAX_ATIVIDADES_ESTADO} atividades (MAX_ITENS da loja)`);
  const vistosId = new Set();
  const vistosCall = new Set();
  return atividades.map((bruto, indice) => {
    const rotulo = `montarEstadoTravado: atividades[${indice}]`;
    exigirOpcao(bruto && typeof bruto === 'object' && !Array.isArray(bruto),
      `${rotulo}=${descricaoAtividade(bruto)}; recebido inválido; esperado objeto de atividade {id, toolCallId, spec}`);
    exigirOpcao(typeof bruto.id === 'string' && PADRAO_ID_ATIVIDADE_ESTADO.test(bruto.id),
      `${rotulo}.id=${descricaoAtividade(bruto.id)}; recebido inválido; esperado act-[a-z0-9-]{3,64} (act- seguido de 3 a 64 minúsculas/dígitos/hífen)`);
    exigirOpcao(!vistosId.has(bruto.id),
      `${rotulo}.id=${descricaoAtividade(bruto.id)}; recebido duplicado; esperado id único entre as atividades`);
    vistosId.add(bruto.id);
    exigirOpcao(typeof bruto.toolCallId === 'string' && bruto.toolCallId.trim() !== ''
      && bruto.toolCallId.length <= MAX_TOOLCALLID_ATIVIDADE_ESTADO,
      `${rotulo}.toolCallId=${descricaoAtividade(bruto.toolCallId)}; recebido inválido; esperado texto não vazio de até ${MAX_TOOLCALLID_ATIVIDADE_ESTADO} caracteres (ex.: previa:prv-paratividade01)`);
    exigirOpcao(!vistosCall.has(bruto.toolCallId),
      `${rotulo}.toolCallId=${descricaoAtividade(bruto.toolCallId)}; recebido duplicado; esperado toolCallId único entre as atividades`);
    vistosCall.add(bruto.toolCallId);
    if (bruto.pieceCallId !== undefined) {
      exigirOpcao(typeof bruto.pieceCallId === 'string' && bruto.pieceCallId.trim() !== ''
        && bruto.pieceCallId.length <= MAX_TOOLCALLID_ATIVIDADE_ESTADO,
        `${rotulo}.pieceCallId=${descricaoAtividade(bruto.pieceCallId)}; recebido inválido; esperado texto não vazio de até ${MAX_TOOLCALLID_ATIVIDADE_ESTADO} caracteres`);
    }
    const createdAt = bruto.createdAt === undefined ? instanteMs + (indice + 1) * 1000 : bruto.createdAt;
    exigirOpcao(Number.isFinite(createdAt) && createdAt > 0,
      `${rotulo}.createdAt=${descricaoAtividade(bruto.createdAt)}; recebido inválido; esperado número finito > 0`);
    let spec;
    try {
      spec = normalizarSpecAtividade(bruto.spec, 'pt-BR');
    } catch (erro) {
      const motivo = erro instanceof Error ? erro.message : String(erro);
      throw new Error(`${rotulo}.spec=${descricaoAtividade(bruto.spec)}; recebido inválido (${motivo}); esperado spec normalizável de atividade {title, objective, alternativeMarkdown, html/css/js} ou peça {peca} dentro dos limites`);
    }
    return {id: bruto.id, toolCallId: bruto.toolCallId, pieceCallId: bruto.pieceCallId, createdAt, spec};
  });
}
function escreverAtividadesDasOpcoes(raiz, ctx, atividades, lado) {
  const lista = normalizarAtividadesDasOpcoes(atividades, ctx.instanteMs);
  const arquivoEstado = lado === 'fiel' ? path.join(raiz, 'desk.json') : path.join(raiz, 'estado.json');
  const estado = lerJson(arquivoEstado);
  const sessao = estado && typeof estado.session === 'string' ? estado.session : '';
  exigirOpcao(sessao !== '',
    `montarEstadoTravado: atividades recebido sem sessão em ${descricaoAtividade(arquivoEstado)}; esperado sessão sintética criada pelo preset`);
  const rel = path.relative(raiz, path.resolve(sessao)).split(path.sep).join('/');
  exigirOpcao(rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel),
    `montarEstadoTravado: atividades recebeu session=${descricaoAtividade(sessao)}; recebido fora da base; esperado caminho de sessão dentro de ${descricaoAtividade(raiz)}`);
  const portableId = `rel:${rel}`;
  const pasta = sha256Texto(portableId).slice(0, 24);
  const dir = path.join(raiz, 'activities', pasta);
  const itens = [];
  const theme = ctx.tema === 'escuro' ? 'dark' : 'light';
  for (const entrada of lista) {
    const spec = entrada.spec;
    const specJson = JSON.stringify(spec);
    const hash = `sha256:${sha256Texto(specJson)}`;
    const item = {
      id: entrada.id, version: 1, hash, conversationId: sessao, generation: 0,
      toolCallId: entrada.toolCallId, callRef: '', kind: 'activity',
      title: spec.title, objective: spec.objective, createdAt: entrada.createdAt,
      bytes: Buffer.byteLength(specJson, 'utf8'), katex: spec.katex === true,
      ...(spec.kind ? {view: spec.kind} : {}),
      ...(entrada.pieceCallId ? {pieceCallId: entrada.pieceCallId} : {}),
    };
    itens.push(item);
    gravarJson(path.join(dir, 'docs', `${item.id}-v1.json`), {schema: 1, hash, spec});
    if (lado === 'porte') {
      const documento = montarDocumentoAtividade(spec, {id: item.id, version: 1, hash, theme},
        documentThemeCss(theme, 'graphite'),
        {corpoPeca: (peca) => montarCorpoPeca(peca, 'pt-BR'), cssPeca: () => CSS_ROTEIRO, idioma: 'pt-BR'});
      const caminhoDoc = path.join(raiz, 'activity-docs', `${item.id}-v1.html`);
      mkdirSync(path.dirname(caminhoDoc), {recursive: true});
      writeFileSync(caminhoDoc, documento);
    }
  }
  gravarJson(path.join(dir, 'index.json'), {schema: 1, conversationId: sessao, portableId, items: itens});
  gravarJson(path.join(dir, 'state.json'), {schema: 1, items: {}});
}
/* Só cria a pasta do cofre dentro da raiz isolada: a tela `config-pastas` usa
   '/sintetico/cofre' apenas como texto, e a semente nunca grava fora da raiz. */
/** @param {string} raiz @param {unknown} vaultPath */
function criarCofreNaRaiz(raiz, vaultPath) {
  if (typeof vaultPath !== 'string' || vaultPath === '') return;
  const cofre = path.resolve(vaultPath);
  if (cofre !== raiz && !cofre.startsWith(raiz + path.sep)) return;
  mkdirSync(cofre, {recursive: true});
}
/** Monta o estado travado no lado pedido e devolve o hash lido do disco. @param {string} nome @param {Record<string, any>} opcoes */
export function montarEstadoTravado(nome, opcoes = {}) {
  exigirOpcao(NOMES_ESTADO_TRAVADO.includes(nome), `montarEstadoTravado: nome=${JSON.stringify(nome)}; esperado um de ${NOMES_ESTADO_TRAVADO.join(', ')}`);
  exigirOpcao(opcoes.lado === 'fiel' || opcoes.lado === 'porte', `montarEstadoTravado: lado=${JSON.stringify(opcoes.lado)}; esperado 'fiel' ou 'porte'`);
  exigirOpcao(typeof opcoes.raiz === 'string' && opcoes.raiz !== '', `montarEstadoTravado: raiz=${JSON.stringify(opcoes.raiz)}; esperado caminho não vazio`);
  const raiz = path.resolve(opcoes.raiz);
  const preset = prepararPreset(nome, opcoes);
  /* Opção da recaptura sem semente B.7 (itens 5–9 do plano dos 14 abertos):
     sem review.json/review-schedule.json não há Caderno 1 nem "revisão
     vencida" — o resto do preset (plano limpo sem pendência, sem prova)
     fica como está. */
  if (opcoes.semRevisao === true) preset.review = null;
  const tema = opcoes.tema === 'escuro' ? 'escuro' : 'claro';
  const cursoId = opcoes.cursoId ?? CURSO_ID;
  const nomeCurso = opcoes.nomeCurso ?? MARCADOR_PADRAO;
  const vaultPathPadrao = nome === 'materias-cofre' || nome === 'opencode-host'
    ? path.join(raiz, COFRE_PASTA_DETERMINISTICA) : undefined;
  const ctx = {...preset, tema, cursoId, nomeCurso,
    vaultPath: opcoes.vaultPath ?? vaultPathPadrao, opencodePath: opcoes.opencodePath,
    pastaCurso: opcoes.pastaCurso ?? (opcoes.lado === 'fiel' ? nomeCurso : cursoId),
    sessao: opcoes.sessao, criarSessao: opcoes.criarSessao, kindCurso: opcoes.kindCurso, bounds: opcoes.bounds ?? BOUNDS_PADRAO,
    uiLanguage: opcoes.uiLanguage ?? 'pt-BR', semUiLanguage: opcoes.semUiLanguage === true, rotuloSessao: opcoes.rotuloSessao,
    releaseNotesSeen: opcoes.releaseNotesSeen ?? '1.5.3',
    extrasDesk: opcoes.extrasDesk ?? {}, extrasEstado: opcoes.extrasEstado ?? {}, extrasCurso: opcoes.extrasCurso ?? {},
    pdfNotes: opcoes.pdfNotes ?? TEXTO_PDF_NOTES_VAZIO, tutorSessoes: opcoes.tutorSessoes ?? true};
  mkdirSync(raiz, {recursive: true});
  criarCofreNaRaiz(raiz, ctx.vaultPath);
  copiarFixtureLivros(raiz, opcoes.fixture);
  if (ctx.livroRecaptura === true) escreverLivroRecaptura(raiz);
  aplicarExtrasSemanticos(raiz, ctx, opcoes);
  const pastaCurso = opcoes.lado === 'fiel' ? montarLadoFiel(raiz, ctx) : montarLadoPorte(raiz, ctx);
  copiarFixtureNotas(pastaCurso, opcoes.fixture, ctx.cursoId);
  if (nome === 'materias-cofre') escreverCofreDaMateria(path.resolve(String(ctx.vaultPath ?? raiz)));
  if (opcoes.backupPrevia === true) {
    const destino = typeof opcoes.destinoBackup === 'string' && opcoes.destinoBackup !== ''
      ? opcoes.destinoBackup
      : path.join(path.dirname(raiz), 'backup-destino');
    escreverSementeBackupPrevia(raiz, destino, opcoes.lado);
  }
  if (opcoes.lateral && typeof opcoes.lateral === 'object') escreverLateralSintetico(raiz, ctx, opcoes);
  if (opcoes.rodada && typeof opcoes.rodada === 'object') escreverRodadaSintetica(raiz, ctx, opcoes, opcoes.lado);
  escreverHistoricoSintetico(raiz, ctx, opcoes, opcoes.lado);
  if (opcoes.cartoes !== undefined) escreverCartoesSinteticos(raiz, ctx, opcoes.cartoes, opcoes.lado);
  if (opcoes.atividades !== undefined) escreverAtividadesDasOpcoes(raiz, ctx, opcoes.atividades, opcoes.lado);
  if (ctx.conexoesFake) escreverConexoesFake(raiz, ctx.conexoesFake);
  const projecao = projetarEstado(opcoes.lado, raiz);
  return {nome, lado: opcoes.lado, raiz, hash: hashEstadoDados(separarCamposDeBoot(projecao).semBoot), arquivos: arquivosSob(raiz), estado: projecao};
}
/** Hash da projeção lida do disco agora (sem boot), para estados pós-gesto determinísticos. */
export function hashEstadoAtual({nome, lado, raiz}) {
  exigirOpcao(NOMES_ESTADO_TRAVADO.includes(nome), `hashEstadoAtual: nome=${JSON.stringify(nome)}; esperado um de ${NOMES_ESTADO_TRAVADO.join(', ')}`);
  exigirOpcao(lado === 'fiel' || lado === 'porte', `hashEstadoAtual: lado=${JSON.stringify(lado)}; esperado 'fiel' ou 'porte'`);
  exigirOpcao(typeof raiz === 'string' && raiz !== '', `hashEstadoAtual: raiz=${JSON.stringify(raiz)}; esperado caminho não vazio`);
  return hashEstadoDados(separarCamposDeBoot(projetarEstado(lado, raiz)).semBoot);
}

/** Lê o disco depois do boot e confere o hash contra o declarado. @param {{nome: string, lado: string, raiz: string, hashDeclarado: string}} opcoes */
export function conferirEstadoTravado({nome, lado, raiz, hashDeclarado}) {
  exigirOpcao(NOMES_ESTADO_TRAVADO.includes(nome), `conferirEstadoTravado: nome=${JSON.stringify(nome)}; esperado um de ${NOMES_ESTADO_TRAVADO.join(', ')}`);
  exigirOpcao(lado === 'fiel' || lado === 'porte', `conferirEstadoTravado: lado=${JSON.stringify(lado)}; esperado 'fiel' ou 'porte'`);
  exigirOpcao(typeof raiz === 'string' && raiz !== '', `conferirEstadoTravado: raiz=${JSON.stringify(raiz)}; esperado caminho não vazio`);
  const divergencias = [];
  const arquivosObrigatorios = lado === 'fiel' ? ['desk.json', 'config.json'] : ['estado.json', 'config.json'];
  for (const nomeArquivo of arquivosObrigatorios) if (!existsSync(path.join(raiz, nomeArquivo))) divergencias.push(`arquivo ausente: ${nomeArquivo}`);
  const projecao = projetarEstado(lado, raiz);
  const {semBoot, valoresDeBoot} = separarCamposDeBoot(projecao);
  const hash = hashEstadoDados(semBoot);
  if (typeof hashDeclarado !== 'string' || hashDeclarado === '') {
    divergencias.push(`hashDeclarado=${JSON.stringify(hashDeclarado)}; esperado sha256 hex de 64 caracteres`);
  } else if (hash !== hashDeclarado) {
    divergencias.push(`hash ${hash} != declarado ${hashDeclarado} (estado ${nome}, lado ${lado})`);
  }
  return {hash, ok: divergencias.length === 0, hashDeclarado, divergencias, projecao, valoresDeBoot};
}
/** Metadado do par: hash declarado + hashes conferidos no disco dos dois lados; `valido` exige os dois conferindo
 *  e o mesmo valor de boot nos dois lados (Duet 04:25). */
export function metadadoDoPar(estado, ladoFiel, ladoPorte) {
  const bootFiel = ladoFiel.conferencia?.valoresDeBoot ?? null;
  const bootPorte = ladoPorte.conferencia?.valoresDeBoot ?? null;
  const divergenciaBoot = CAMPOS_DE_BOOT.filter((campo) => JSON.stringify(bootFiel?.[campo] ?? null) !== JSON.stringify(bootPorte?.[campo] ?? null))
    .map((campo) => `${campo}: fiel=${JSON.stringify(bootFiel?.[campo] ?? null)} porte=${JSON.stringify(bootPorte?.[campo] ?? null)}`);
  return {estado, hashDeclarado: ladoFiel.hashDeclarado, hashFiel: ladoFiel.conferencia?.hash ?? null,
    hashPorte: ladoPorte.conferencia?.hash ?? null, camposDeBoot: {fiel: bootFiel, porte: bootPorte}, divergenciaBoot,
    valido: !!(ladoFiel.conferencia?.ok && ladoPorte.conferencia?.ok) && divergenciaBoot.length === 0};
}
