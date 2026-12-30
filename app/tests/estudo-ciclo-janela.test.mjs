// @ts-check
/* Ciclo da janela e do sistema no cronômetro de estudo (fiel
   desk/main.cjs:184,195,290-301,445-451; desk/src/study-heartbeat.mts;
   desk/src/study-data/services.cjs:157-158; statistics.cjs:345-396,483-499).
   Um teste por evento com relógio e emissor falsos nomeados; o cenário de
   estudo usa a porta real (estudo-shim.mjs) sobre invoke fake em memória. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosEstudo} from '../casca-real/estudo-shim.mjs';
import {
  TETO_OCIOSIDADE_MS,
  criarCicloEstudo,
  decidirCicloEstudo,
  estadoInicialCicloEstudo,
} from '../casca-real/estudo-ciclo.mjs';

const INSTANTE = Date.parse('2026-12-18T12:00:00-03:00');
const CURSO = {id: 'curso-b1', name: 'Estudo (ciclo)'};

/** Relógio falso nomeado: controla o instante de cada evento. */
function criarRelogioFalso(inicio = INSTANTE) {
  let agora = inicio;
  return {
    agora: () => agora,
    definir: (ms) => { agora = ms; },
    avancar: (ms) => { agora += ms; return agora; },
  };
}

/** Emissor falso nomeado: registra as ações decididas pelo módulo. */
function criarEmissorFalso() {
  /** @type {Array<{tipo: string, kind?: string, visible?: boolean, quando?: number}>} */
  const acoes = [];
  return {
    acoes,
    emitir(acao, contexto = {}) {
      acoes.push({...acao, quando: contexto.agora});
      return Promise.resolve();
    },
    ciclos() {
      return acoes.filter((acao) => acao.tipo === 'ciclo').map((acao) => acao.kind);
    },
    atividades() {
      return acoes.filter((acao) => acao.tipo === 'atividade');
    },
  };
}

function criarCicloDeTeste(opcoes = {}) {
  const relogio = criarRelogioFalso();
  const emissor = criarEmissorFalso();
  const ciclo = criarCicloEstudo({emitir: emissor.emitir, agora: relogio.agora, ...opcoes});
  return {ciclo, relogio, emissor};
}

/** Porta real das estatísticas com relógio falso e loja em memória. */
function criarCasoEstudo(opcoes = {}) {
  const relogio = criarRelogioFalso();
  const loja = new Map();
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    switch (comando) {
      case 'casca_estudo_ler': return loja.get(args.nome) ?? null;
      case 'casca_estudo_gravar': loja.set(args.nome, args.texto); return null;
      case 'casca_estudo_quarentenar': return null;
      case 'casca_livros_listar': return [];
      default: throw new Error(`invoke fake sem dono: ${comando}`);
    }
  };
  const estudo = criarMetodosEstudo({
    invoke, nucleos, ajudantes,
    agora: relogio.agora,
    sementeDeProva: () => false,
    cursoAtual: () => CURSO,
    sessaoAtual: () => ({sessionId: 'sessao-ciclo', conversationId: 'sessao-ciclo'}),
    planoAtual: () => ({tasks: [], notes: '', exams: [], examDismissedOn: ''}),
    pdfPartida: () => '',
    coletarTutor: async () => '{}',
    caminhosAutorizados: () => [],
    livrosIds: async () => [],
  });
  /** @type {Array<{tipo: string, kind?: string, visible?: boolean, quando?: number}>} */
  const acoes = [];
  const emitir = (/** @type {any} */ acao, /** @type {any} */ contexto = {}) => {
    acoes.push({...acao, quando: contexto.agora});
    if (acao.tipo === 'ciclo') return estudo.metodos.studyStatsEvent({kind: acao.kind});
    return estudo.metodos.studyStatsEvent({kind: 'activity', visible: acao.visible});
  };
  const ciclo = criarCicloEstudo({emitir, agora: relogio.agora, ...opcoes});
  const estado = () => JSON.parse(String(loja.get('study-stats.json')));
  const esperarFila = async () => { await estudo.metodos.studyStatsSummary({period: '7'}); };
  const passo = async (/** @type {() => any} */ fn) => { fn(); await esperarFila(); };
  const resumo = async () => {
    await esperarFila();
    return estudo.metodos.studyStatsSummary({period: '7'});
  };
  return {relogio, loja, estudo, acoes, ciclo, estado, esperarFila, passo, resumo};
}

test('decisão pura: evento -> ação sem efeito colateral', () => {
  const inicial = estadoInicialCicloEstudo();
  const decisao = decidirCicloEstudo(inicial, {tipo: 'show'});
  assert.deepEqual(decisao.acoes, [{tipo: 'ciclo', kind: 'show'}]);
  assert.equal(decisao.estado.janelaVisivel, true);
  assert.equal(inicial.janelaVisivel, false, 'estado inicial não é mutado');
});

test('evento mostrar (show): ciclo show uma vez; repetido é idempotente', () => {
  const {ciclo, emissor} = criarCicloDeTeste();
  ciclo.evento('show');
  ciclo.evento('show');
  assert.deepEqual(emissor.ciclos(), ['show']);
});

test('evento esconder (hide): ciclo hide uma vez; repetido é idempotente', () => {
  const {ciclo, emissor} = criarCicloDeTeste();
  ciclo.evento('show');
  ciclo.evento('hide');
  ciclo.evento('hide');
  assert.deepEqual(emissor.ciclos(), ['show', 'hide']);
  assert.equal(ciclo.estado().janelaVisivel, false);
});

test('evento minimizar (minimize): hide uma vez só, sem duplicar pelo visibilitychange', () => {
  const {ciclo, emissor} = criarCicloDeTeste();
  ciclo.evento('show');
  ciclo.evento('minimize');
  ciclo.evento('hide'); // mesmo gesto chegando pelo visibilitychange
  ciclo.evento('minimize');
  assert.deepEqual(emissor.ciclos(), ['show', 'hide']);
  assert.equal(ciclo.estado().minimizada, true);
});

test('evento restaurar (restore): show uma vez só, sem duplicar pelo visibilitychange', () => {
  const {ciclo, emissor} = criarCicloDeTeste();
  ciclo.evento('show');
  ciclo.evento('minimize');
  ciclo.evento('restore');
  ciclo.evento('show'); // mesmo gesto chegando pelo visibilitychange
  ciclo.evento('restore');
  assert.deepEqual(emissor.ciclos(), ['show', 'hide', 'show']);
  assert.equal(ciclo.estado().minimizada, false);
  assert.equal(ciclo.estado().janelaVisivel, true);
});

test('evento suspender (suspend): ciclo suspend; batimento não roda enquanto dorme', () => {
  const {ciclo, emissor} = criarCicloDeTeste();
  ciclo.evento('show');
  ciclo.evento('suspend');
  ciclo.evento('suspend');
  ciclo.tique(0);
  assert.deepEqual(emissor.ciclos(), ['show', 'suspend']);
  assert.deepEqual(emissor.atividades(), []);
  assert.equal(ciclo.estado().sistemaAcordado, false);
});

test('evento acordar (resume): ciclo resume uma vez; repetido é idempotente', () => {
  const {ciclo, emissor} = criarCicloDeTeste();
  ciclo.evento('show');
  ciclo.evento('suspend');
  ciclo.evento('resume');
  ciclo.evento('resume');
  ciclo.tique(0);
  assert.deepEqual(emissor.ciclos(), ['show', 'suspend', 'resume']);
  assert.deepEqual(emissor.atividades().map((acao) => acao.visible), [true]);
  assert.equal(ciclo.estado().sistemaAcordado, true);
});

test('evento encerrar (freeze): grava uma vez e ignora eventos e batimentos seguintes', () => {
  const {ciclo, emissor} = criarCicloDeTeste();
  ciclo.evento('show');
  ciclo.evento('freeze');
  ciclo.evento('freeze');
  ciclo.evento('hide');
  ciclo.evento('suspend');
  ciclo.tique(0);
  assert.deepEqual(emissor.ciclos(), ['show', 'freeze']);
  assert.deepEqual(emissor.atividades(), []);
  assert.equal(ciclo.estado().encerrando, true);
});

test('ociosidade: teto de 120 s decide o visible do batimento e ausente é Infinity (main.cjs:301)', () => {
  assert.equal(TETO_OCIOSIDADE_MS, 120000);
  const {ciclo, emissor} = criarCicloDeTeste();
  ciclo.evento('show');
  ciclo.tique(119999);
  ciclo.tique(120000);
  ciclo.tique(undefined);
  ciclo.tique(null);
  ciclo.tique(Number.POSITIVE_INFINITY);
  assert.deepEqual(emissor.atividades().map((acao) => acao.visible), [true, false, false, false, false]);
});

test('fora do TEST_MODE o tique não roda com a janela escondida, minimizada ou dormindo (main.cjs:301)', () => {
  const {ciclo, emissor} = criarCicloDeTeste();
  ciclo.evento('show');
  ciclo.evento('hide');
  ciclo.tique(0);
  ciclo.evento('show');
  ciclo.evento('minimize');
  ciclo.tique(0);
  ciclo.evento('restore');
  ciclo.evento('suspend');
  ciclo.tique(0);
  assert.deepEqual(emissor.atividades(), []);
});

test('TEST_MODE: o tique roda com a janela escondida e beat recebe visible=false (main.cjs:298-301)', () => {
  const {ciclo, emissor} = criarCicloDeTeste({modoProva: () => true});
  ciclo.evento('show');
  ciclo.evento('hide');
  ciclo.tique(0);
  ciclo.evento('suspend');
  ciclo.tique(0);
  ciclo.evento('resume');
  ciclo.tique(0);
  ciclo.evento('restore');
  ciclo.tique(119999);
  ciclo.tique(120000);
  assert.deepEqual(emissor.atividades().map((acao) => acao.visible), [false, false, false, true, false]);
});

test('guarda (Livre/encerramento) segura o tique do batimento (main.cjs:287,301)', () => {
  let guardado = true;
  const {ciclo, emissor} = criarCicloDeTeste({guard: () => guardado});
  ciclo.evento('show');
  ciclo.tique(0);
  assert.deepEqual(emissor.atividades(), [], 'guarda segura o tique');
  guardado = false;
  ciclo.tique(0);
  assert.deepEqual(emissor.atividades().map((acao) => acao.visible), [true]);
});

test('TEST_MODE não fura a guarda do batimento (main.cjs:301)', () => {
  const {ciclo, emissor} = criarCicloDeTeste({modoProva: () => true, guard: () => true});
  ciclo.evento('show');
  ciclo.tique(0);
  assert.deepEqual(emissor.atividades(), []);
});

test('evento repetido é idempotente na sequência inteira', () => {
  const {ciclo, emissor} = criarCicloDeTeste();
  ciclo.evento('show');
  ciclo.evento('show');
  ciclo.evento('hide');
  ciclo.evento('hide');
  ciclo.evento('minimize');
  ciclo.evento('restore');
  ciclo.evento('show');
  ciclo.evento('suspend');
  ciclo.evento('suspend');
  ciclo.evento('resume');
  ciclo.evento('resume');
  ciclo.evento('freeze');
  ciclo.evento('freeze');
  ciclo.evento('hide');
  ciclo.tique(0);
  assert.deepEqual(emissor.ciclos(), ['show', 'hide', 'show', 'suspend', 'resume', 'freeze']);
  assert.deepEqual(emissor.atividades(), []);
});

test('suspender no meio da sessão não conta o tempo dormido', async () => {
  const caso = criarCasoEstudo();
  caso.relogio.definir(INSTANTE);
  await caso.passo(() => caso.ciclo.evento('show'));
  await caso.passo(() => caso.ciclo.tique(0)); // liga o cronômetro em INSTANTE
  caso.relogio.avancar(30_000);
  await caso.passo(() => caso.ciclo.tique(0)); // +30 s
  caso.relogio.avancar(10_000);
  await caso.passo(() => caso.ciclo.evento('suspend')); // INSTANTE + 40 s
  caso.relogio.avancar(10 * 60_000);
  await caso.passo(() => caso.ciclo.tique(0));
  await caso.passo(() => caso.ciclo.tique(0));
  await caso.passo(() => caso.ciclo.evento('resume')); // INSTANTE + 10 min 40 s
  caso.relogio.avancar(15_000);
  await caso.passo(() => caso.ciclo.tique(0)); // +15 s
  const resumo = await caso.resumo();
  assert.equal(resumo.totals.seconds, 45, 'só os 30 s antes e os 15 s depois de acordar');
  assert.deepEqual(
    caso.acoes.filter((acao) => acao.tipo === 'ciclo').map((acao) => acao.kind),
    ['show', 'suspend', 'resume'],
  );
  const dormindo = caso.acoes.filter((acao) => (acao.quando ?? 0) > INSTANTE + 40_000
    && (acao.quando ?? 0) < INSTANTE + 10 * 60_000 + 40_000);
  assert.deepEqual(dormindo, [], 'nenhum batimento emitido durante o sono');
  assert.equal(caso.estado().meta.frozen, false);
});

test('acordar minimizado não volta a contar até restaurar', async () => {
  const caso = criarCasoEstudo();
  caso.relogio.definir(INSTANTE);
  await caso.passo(() => caso.ciclo.evento('show'));
  await caso.passo(() => caso.ciclo.tique(0));
  caso.relogio.avancar(30_000);
  await caso.passo(() => caso.ciclo.tique(0)); // +30 s
  caso.relogio.avancar(5_000);
  await caso.passo(() => caso.ciclo.evento('minimize')); // hide
  await caso.passo(() => caso.ciclo.evento('suspend'));
  caso.relogio.avancar(10 * 60_000);
  await caso.passo(() => caso.ciclo.evento('resume')); // acorda ainda minimizado
  caso.relogio.avancar(60_000);
  await caso.passo(() => caso.ciclo.tique(0)); // minimizado: nada
  const atividadesAntes = caso.acoes.filter((acao) => acao.tipo === 'atividade').length;
  await caso.passo(() => caso.ciclo.evento('restore')); // show
  caso.relogio.avancar(15_000);
  await caso.passo(() => caso.ciclo.tique(0)); // +15 s
  const resumo = await caso.resumo();
  assert.equal(resumo.totals.seconds, 45, 'não conta acordado enquanto minimizado');
  assert.equal(caso.acoes.filter((acao) => acao.tipo === 'atividade').length, atividadesAntes + 1);
  assert.deepEqual(
    caso.acoes.filter((acao) => acao.tipo === 'ciclo').map((acao) => acao.kind),
    ['show', 'hide', 'suspend', 'resume', 'show'],
  );
});

test('batimento com ociosidade >= 120 s não soma tempo e move a régua', async () => {
  const caso = criarCasoEstudo();
  caso.relogio.definir(INSTANTE);
  await caso.passo(() => caso.ciclo.evento('show'));
  await caso.passo(() => caso.ciclo.tique(0));
  caso.relogio.avancar(30_000);
  await caso.passo(() => caso.ciclo.tique(119_999)); // visível, conta 30 s
  assert.equal(caso.acoes.filter((acao) => acao.tipo === 'atividade').at(-1)?.visible, true);
  caso.relogio.avancar(10_000);
  await caso.passo(() => caso.ciclo.tique(120_000)); // ocioso: não conta os 10 s
  assert.equal(caso.acoes.filter((acao) => acao.tipo === 'atividade').at(-1)?.visible, false);
  caso.relogio.avancar(15_000);
  await caso.passo(() => caso.ciclo.tique(0)); // voltou: conta os 15 s desde a régua movida
  assert.equal(caso.acoes.filter((acao) => acao.tipo === 'atividade').at(-1)?.visible, true);
  const resumo = await caso.resumo();
  assert.equal(resumo.totals.seconds, 45);
});

test('modo de prova com relógio injetado: escondida ainda bate e não conta (main.cjs:298-301)', async () => {
  const caso = criarCasoEstudo({modoProva: () => true});
  caso.relogio.definir(INSTANTE);
  await caso.passo(() => caso.ciclo.evento('show'));
  await caso.passo(() => caso.ciclo.tique(0));
  assert.equal(caso.estado().meta.timer.running, true);
  caso.relogio.avancar(15_000);
  await caso.passo(() => caso.ciclo.evento('minimize'));
  caso.relogio.avancar(15_000);
  await caso.passo(() => caso.ciclo.tique(0));
  assert.equal(caso.acoes.filter((acao) => acao.tipo === 'atividade').at(-1)?.visible, false);
  assert.equal(caso.estado().meta.timer.seconds, 0, 'oculta não conta');
  await caso.passo(() => caso.ciclo.evento('restore'));
  caso.relogio.avancar(15_000);
  await caso.passo(() => caso.ciclo.tique(0));
  assert.equal(caso.acoes.filter((acao) => acao.tipo === 'atividade').at(-1)?.visible, true);
  const resumo = await caso.resumo();
  assert.equal(resumo.totals.seconds, 15, 'só o intervalo visível depois de restaurar');
});

test('guarda Livre segura o tique sem emitir; a régua só anda no tique emitido (main.cjs:287,301)', async () => {
  let guardado = false;
  const caso = criarCasoEstudo({guard: () => guardado});
  await ligarSessao(caso);
  const atividadesAntes = caso.acoes.filter((acao) => acao.tipo === 'atividade').length;
  guardado = true;
  caso.relogio.avancar(30_000);
  await caso.passo(() => caso.ciclo.tique(0));
  assert.equal(caso.acoes.filter((acao) => acao.tipo === 'atividade').length, atividadesAntes, 'guarda segura o tique');
  assert.equal(caso.estado().meta.timer.seconds, 0);
  guardado = false;
  await caso.passo(() => caso.ciclo.tique(0));
  const resumo = await caso.resumo();
  assert.equal(resumo.totals.seconds, 30, 'a régua só anda no tique emitido');
});

test('ociosidade ausente no batimento não conta e move a régua (main.cjs:301 ?? Infinity)', async () => {
  const caso = criarCasoEstudo();
  await ligarSessao(caso);
  caso.relogio.avancar(10_000);
  await caso.passo(() => caso.ciclo.tique(undefined));
  assert.equal(caso.acoes.filter((acao) => acao.tipo === 'atividade').at(-1)?.visible, false);
  assert.equal(caso.estado().meta.timer.seconds, 0);
  caso.relogio.avancar(15_000);
  await caso.passo(() => caso.ciclo.tique(0));
  assert.equal(caso.acoes.filter((acao) => acao.tipo === 'atividade').at(-1)?.visible, true);
  const resumo = await caso.resumo();
  assert.equal(resumo.totals.seconds, 15, 'só conta a partir da régua movida pelo batimento ocioso');
});

test('encerrar grava freeze uma vez e preserva o tempo contado', async () => {
  const caso = criarCasoEstudo();
  caso.relogio.definir(INSTANTE);
  await caso.passo(() => caso.ciclo.evento('show'));
  await caso.passo(() => caso.ciclo.tique(0));
  caso.relogio.avancar(30_000);
  await caso.passo(() => caso.ciclo.tique(0));
  await caso.esperarFila();
  const antes = caso.estado();
  const vistosAntes = antes.meta.seen.length;
  const primeira = caso.ciclo.encerrar();
  const segunda = caso.ciclo.encerrar();
  caso.ciclo.evento('freeze');
  caso.ciclo.evento('hide');
  await Promise.all([primeira, segunda]);
  const resumo = await caso.resumo();
  const depois = caso.estado();
  assert.equal(resumo.totals.seconds, 30);
  assert.equal(depois.meta.lifecycle.kind, 'freeze');
  assert.equal(depois.meta.frozen, true);
  assert.equal(depois.meta.seen.length, vistosAntes + 1, 'freeze grava um único UUID novo em seen');
  assert.equal(caso.acoes.filter((acao) => acao.tipo === 'ciclo' && acao.kind === 'freeze').length, 1);
});

/** Sessão rodando com a régua firmada no instante atual. @param {ReturnType<typeof criarCasoEstudo>} caso */
async function ligarSessao(caso) {
  await caso.passo(() => caso.ciclo.evento('show'));
  await caso.passo(() => caso.ciclo.tique(0));
  assert.equal(caso.estado().meta.timer.running, true);
}

test('intervalo acima de 90 s entre batimentos não vira estudo (maxGap, studystats.bend:50; statistics.cjs:377)', async () => {
  const caso = criarCasoEstudo();
  await ligarSessao(caso);
  /* Sono sem evento de suspend (Windows/Linux): só o intervalo denuncia. */
  caso.relogio.avancar(91000);
  await caso.passo(() => caso.ciclo.tique(0));
  assert.equal(caso.estado().meta.timer.seconds, 0);
  caso.relogio.avancar(90000);
  await caso.passo(() => caso.ciclo.tique(0));
  assert.equal(caso.estado().meta.timer.seconds, 90, 'no teto exato o intervalo conta inteiro, a partir da régua nova');
});

test('batimento com a loja congelada não soma tempo (activeFrozen, studystats.bend; statistics.cjs:366,377)', async () => {
  const caso = criarCasoEstudo();
  await ligarSessao(caso);
  await caso.passo(() => caso.estudo.metodos.studyStatsEvent({kind: 'suspend'}));
  caso.relogio.avancar(15000);
  await caso.passo(() => caso.estudo.metodos.studyStatsEvent({kind: 'activity', visible: true}));
  assert.equal(caso.estado().meta.timer.seconds, 0);
});

test('primeiro batimento de outra abertura só firma a régua (restarted, statistics.cjs:364,376)', async () => {
  const caso = criarCasoEstudo();
  await ligarSessao(caso);
  const loja = caso.estado();
  loja.meta.boot = {id: 'abertura-anterior', at: caso.relogio.agora()};
  caso.loja.set('study-stats.json', JSON.stringify(loja));
  caso.relogio.avancar(15000);
  await caso.passo(() => caso.estudo.metodos.studyStatsEvent({kind: 'activity', visible: true}));
  assert.equal(caso.estado().meta.timer.seconds, 0);
  caso.relogio.avancar(15000);
  await caso.passo(() => caso.estudo.metodos.studyStatsEvent({kind: 'activity', visible: true}));
  assert.equal(caso.estado().meta.timer.seconds, 15);
});

test('batimento em instante com milissegundos quebrados conta como na fiel (wholeNat trunca, bend-nat.mjs:50)', async () => {
  const caso = criarCasoEstudo();
  caso.relogio.definir(INSTANTE + 452);
  await ligarSessao(caso);
  caso.relogio.definir(INSTANTE + 15451);
  await caso.passo(() => caso.ciclo.tique(0));
  assert.equal(caso.estado().meta.timer.seconds, 15);
});
