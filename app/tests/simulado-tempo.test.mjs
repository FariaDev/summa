// @ts-check
/* Relógio opcional e tempo por questão do simulado: o núcleo gerado, a loja de
   verdade (`estudo-shim.mjs`) e a tela (`no-hints-round.mjs`) com relógio falso. */
import test, {after, mock} from 'node:test';
import assert from 'node:assert/strict';

import {nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosEstudo} from '../casca-real/estudo-shim.mjs';
import {instalarDeskFake, instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

const INICIO = Date.UTC(2026, 11, 14, 15);
const S = 1000, MIN = 60 * S;

/** @param {{questoes?: number, inicio?: number, capturarTela?: () => Promise<any>}} [opcoes] */
function mundo({questoes = 3, inicio = INICIO, capturarTela = async () => 'data:image/png;base64,AA=='} = {}) {
  /** @type {Map<string, string>} */
  const loja = new Map();
  const relogio = {agora: inicio, gravacoes: 0}, pedidos = /** @type {any[]} */ ([]);
  /** @type {{depois: (() => void)|null}} */
  const leitura = {depois: null};
  let sessao = 's1';
  const novo = () => criarMetodosEstudo(/** @type {any} */ ({
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (comando === 'casca_estudo_ler') {
        const texto = loja.get(args.nome) ?? null;
        leitura.depois?.();
        return texto;
      }
      if (comando === 'casca_estudo_gravar') { relogio.gravacoes += 1; loja.set(args.nome, args.texto); return null; }
      throw new Error(`sem dono: ${comando}`);
    },
    nucleos, ajudantes: {}, agora: () => relogio.agora,
    cursoAtual: () => ({id: 'calc', name: 'Cálculo I'}), sessaoAtual: () => ({sessionId: sessao, conversationId: sessao}),
    planoAtual: () => ({tasks: [], notes: '', examDismissedOn: '', exams: [{id: 'p1', name: 'Prova 1', date: '2026-12-17'}]}),
    coletarTutor: async (/** @type {any} */ contexto, /** @type {any} */ opcoes) => {
      pedidos.push({contexto, opcoes});
      const lista = Array.from({length: questoes}, (_, i) => `Questão inventada ${i + 1}.`);
      if (!contexto.questions) return JSON.stringify({questions: lista});
      if (!contexto.key) return JSON.stringify({key: lista});
      return JSON.stringify({grade: lista.map(() => ({correct: true, feedback: 'Confere.', errorKind: 'none'}))});
    },
    capturarTela, salvarSimulado: async () => ({path: '/calc/Simulado.pdf', name: 'Simulado.pdf'}),
    caminhosAutorizados: () => [], livrosIds: async () => [],
  }));
  const registro = () => /** @type {any} */ (Object.values(JSON.parse(loja.get('exam-rounds.json') || '{}'))[0]);
  return {
    loja, relogio, pedidos, novo, registro, leitura,
    trocar: (/** @type {string} */ id) => { sessao = id; },
    passar: (/** @type {number} */ ms) => { relogio.agora += ms; },
    /** @param {any} valor */
    semear: (valor) => { const mapa = JSON.parse(loja.get('exam-rounds.json') || '{}'); mapa[Object.keys(mapa)[0]] = valor; loja.set('exam-rounds.json', JSON.stringify(mapa)); },
  };
}

/** @param {Parameters<typeof mundo>[0]} [opcoes] */
async function pronto(opcoes) {
  const m = mundo(opcoes), rodada = m.novo();
  await rodada.abrirRodada('p1');
  await rodada.metodos.examRound('generate');
  return {...m, agir: (/** @type {string} */ acao, /** @type {any} */ questao) => rodada.metodos.examRound(acao, questao)};
}

test('tirar uma página enviada por engano deixa as outras na ordem', async () => {
  let n = 0;
  const m = await pronto({capturarTela: async () => `data:image/png;base64,${n++}`});
  for (let i = 0; i < 3; i += 1) await m.agir('capture');
  const paginas = async (/** @type {any} */ acao, /** @type {any} */ qual) => (await m.agir(acao, qual)).captures.map((/** @type {string} */ uri) => uri.at(-1));
  assert.deepEqual(await paginas('remove', 2), ['0', '2']);
  assert.deepEqual(await paginas('remove', 5), ['0', '2'], 'página que não existe não mexe em nada');
  assert.equal(m.registro().captures.length, 2);
  await m.agir('submit');
  assert.equal((await m.agir('remove', 1)).captures.length, 2, 'depois de entregar, a página fica');
});

test('tocar conta, tocar em outra troca, tocar na mesma para; voltar soma', async () => {
  const m = await pronto();
  assert.deepEqual((await m.agir('view')).timing, {at: INICIO, current: 0, times: [0, 0, 0]});
  m.passar(MIN);
  assert.equal((await m.agir('mark', 2)).timing.current, 2);
  m.passar(4 * MIN);
  assert.equal((await m.agir('mark', 1)).timing.current, 1);
  m.passar(10 * S);
  assert.equal((await m.agir('mark', 1)).timing.current, 0);
  m.passar(30 * MIN);
  await m.agir('mark', 2);
  m.passar(5 * S);
  assert.deepEqual((await m.agir('view')).timing.times, [10 * S, 4 * MIN + 5 * S, 0]);
});

test('fechar o app conta como no relógio do simulado, e a soma nunca passa do total', async () => {
  const m = await pronto();
  await m.agir('mark', 1);
  m.passar(20 * MIN);
  const reaberto = m.novo();
  const {timing, startedAt} = await reaberto.metodos.examRound('view');
  assert.deepEqual(timing.times, [20 * MIN, 0, 0]);
  assert.equal(timing.times[0], timing.at - startedAt);
});

test('entregar fecha a conta; depois, nem toque nem espera mudam nada, e o tutor não recebe os tempos', async () => {
  const m = await pronto();
  await m.agir('mark', 3);
  m.passar(4 * MIN + 10 * S);
  await m.agir('capture');
  const entregue = await m.agir('submit');
  assert.deepEqual(entregue.timing, {at: INICIO + 4 * MIN + 10 * S, current: 0, times: [0, 0, 4 * MIN + 10 * S]});
  const gravado = m.loja.get('exam-rounds.json');
  m.passar(60 * MIN);
  assert.deepEqual((await m.agir('mark', 1)).timing, entregue.timing);
  assert.equal(m.loja.get('exam-rounds.json'), gravado);
  assert.deepEqual((await m.agir('grade')).timing, entregue.timing);
  assert.doesNotMatch(JSON.stringify(m.pedidos), /timing|marks|"at"/);
});

test('abandonada não marca', async () => {
  const m = await pronto();
  await m.agir('mark', 1);
  await m.agir('abandon');
  const visao = await m.agir('mark', 2);
  assert.equal(visao.phase, 'Abandonada');
  assert.equal(visao.timing, undefined);
  assert.equal(m.registro().marks, undefined);
});

test('marca estragada é ignorada; as boas em volta seguem valendo', async () => {
  const m = await pronto();
  m.passar(10 * MIN);
  m.semear({...m.registro(), marks: [
    {question: 1, at: INICIO - MIN}, {question: 1, at: INICIO + MIN}, {question: 9, at: INICIO + 2 * MIN}, null, 'x',
    {question: -1, at: INICIO + 2 * MIN}, {question: 2, at: '3'}, {question: 2, at: INICIO}, {question: 1.5, at: INICIO + 2 * MIN},
    {question: 2, at: INICIO + 4 * MIN}, {question: 3, at: INICIO + 99 * MIN},
  ]});
  assert.deepEqual((await m.agir('view')).timing, {at: INICIO + 10 * MIN, current: 2, times: [3 * MIN, 6 * MIN, 0]});
  m.semear({...m.registro(), marks: 'estragado'});
  assert.deepEqual((await m.agir('view')).timing.times, [0, 0, 0]);
  const gravacoes = m.relogio.gravacoes;
  for (const ruim of [0, 4, -1, 1.5, '1', undefined]) assert.equal((await m.agir('mark', ruim)).timing.current, 0);
  assert.equal(m.relogio.gravacoes, gravacoes);
});

test('relógio do sistema que volta para trás não cala os toques seguintes', async () => {
  const m = await pronto();
  m.passar(10 * MIN);
  await m.agir('mark', 1);
  m.passar(-5 * MIN);
  assert.equal((await m.agir('mark', 2)).timing.current, 2);
  m.passar(8 * MIN);
  assert.deepEqual((await m.agir('view')).timing.times, [0, 8 * MIN, 0]);
  m.relogio.agora = INICIO - MIN;
  assert.equal((await m.agir('mark', 3)).timing.current, 3);
});

test('rodada antiga, sem hora de começo ou sem marcas, abre como antes', async () => {
  const m = await pronto();
  const {startedAt, ...semHora} = m.registro();
  assert.equal(startedAt, INICIO);
  m.semear(semHora);
  const visao = await m.agir('mark', 1);
  assert.equal(visao.timing, undefined);
  assert.equal(visao.questions.length, 3);
  assert.equal(m.registro().marks, undefined);
});

test('marcar durante uma captura é recusado e a captura fica', async () => {
  /** @type {(foto: string) => void} */
  let fotografar = () => {};
  const m = await pronto({capturarTela: () => new Promise((ok) => { fotografar = ok; })});
  const captura = m.agir('capture');
  await new Promise((r) => setTimeout(r, 5));
  await assert.rejects(m.agir('mark', 1), {message: '\u{E000}exam.round.busy'});
  fotografar('data:image/png;base64,AA==');
  await captura;
  const visao = await m.agir('mark', 1);
  assert.equal(visao.captures.length, 1);
  assert.equal(visao.timing.current, 1);
});

test('trocar de sessão enquanto a marca é lida não grava numa rodada com os dados da outra', async () => {
  const m = await pronto();
  m.leitura.depois = () => { m.leitura.depois = null; m.trocar('s2'); };
  assert.equal((await m.agir('mark', 1)).timing.current, 1);
  assert.equal(await m.agir('view'), null);
  m.trocar('s1');
  assert.equal((await m.agir('view')).timing.current, 1);
  assert.equal(Object.keys(JSON.parse(m.loja.get('exam-rounds.json') || '{}')).length, 1);
});

/* ---- a tela ---- */

registrarGanchoNodeModules();
const doc = instalarDomRenderer();
/** @type {any} */
const desk = instalarDeskFake({examRound: async () => null});
/** @type {Map<string, string>} */
const guardado = new Map();
Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {
  getItem: (/** @type {string} */ k) => guardado.get(k) ?? null,
  setItem: (/** @type {string} */ k, /** @type {string} */ v) => { guardado.set(k, v); },
  removeItem: (/** @type {string} */ k) => { guardado.delete(k); },
}});

const assentar = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };

let telas = 0;
after(() => mock.timers.reset());
/** Um simulado pronto, com a tela aberta nele. */
async function tela() {
  /* Um relógio falso só: depois de um reset, o do Node perde o intervalo novo
     quando o módulo limpa um antigo. */
  if (!telas) mock.timers.enable({apis: ['setInterval', 'Date'], now: INICIO});
  const m = await pronto({inicio: Date.now()});
  desk.examRound = m.agir;
  const {S: estado} = await import('../casca-real/src/state.mjs');
  const modulo = await import('../casca-real/src/study/no-hints-round.mjs');
  Object.assign(estado, {currentCourseId: 'calc', currentSession: `s${++telas}`});
  await modulo.roundAction('view');
  const painel = /** @type {any} */ (doc.querySelector('#exam-round'));
  return {
    ...m, painel,
    botaoRelogio: () => painel.querySelector('.round-times').children[0],
    numeros: () => painel.querySelectorAll('.round-number'),
    segundos: (/** @type {number} */ n) => { for (let i = 0; i < n; i++) { m.passar(S); mock.timers.tick(S); } },
  };
}

test('tela: o relógio começa à vista, some no clique e a escolha fica guardada', async () => {
  const m = await tela();
  const botao = m.botaoRelogio();
  assert.equal(botao.textContent, '00:00');
  assert.equal(botao.getAttribute('aria-label'), 'Esconder relógio');
  m.segundos(3);
  assert.equal(botao.textContent, '00:03');
  m.numeros()[0].onclick();
  await assentar();
  botao.onclick();
  assert.equal(m.botaoRelogio(), botao, 'o botão com o foco é o mesmo');
  assert.equal(botao.textContent, 'Mostrar relógio');
  const antes = m.painel.textContent;
  m.segundos(5);
  assert.equal(m.painel.textContent, antes, 'escondido, nada conta na tela');
  assert.equal(m.painel.querySelectorAll('.round-times')[0].children[1].hidden, true);
  assert.equal(guardado.size, 1);
  const outro = await tela();
  assert.equal(outro.botaoRelogio().textContent, 'Mostrar relógio', 'vale para o próximo simulado');
  outro.botaoRelogio().onclick();
  assert.equal(guardado.size, 0);
  assert.equal(outro.botaoRelogio().textContent, '00:00');
});

test('tela: tocar num número marca no lugar, sem trocar nenhum nó, e o tempo dela anda', async () => {
  const m = await tela();
  const nos = [...m.numeros()];
  assert.deepEqual(nos.map((no) => no.getAttribute('aria-pressed')), ['false', 'false', 'false']);
  nos[0].onclick();
  nos[1].onclick();
  await assentar();
  assert.deepEqual(nos.map((no) => no.getAttribute('aria-pressed')), ['false', 'true', 'false'], 'dois toques seguidos valem os dois');
  m.segundos(65);
  assert.match(m.painel.textContent, /Questão 2: 01:05/);
  assert.deepEqual([...m.numeros()], nos);
  nos[1].onclick();
  await assentar();
  assert.doesNotMatch(m.painel.textContent, /Questão 2:/);
});

test('tela: Conferir logo depois do toque espera a marca; a correção mostra só o tempo marcado', async () => {
  const m = await tela();
  const {roundAction} = await import('../casca-real/src/study/no-hints-round.mjs');
  m.numeros()[1].onclick();
  await roundAction('capture');
  assert.equal(m.registro().captures.length, 1);
  assert.equal(m.registro().marks.length, 1);
  m.segundos(250);
  await roundAction('submit');
  await assentar();
  const itens = m.painel.querySelectorAll('li');
  assert.equal(itens.length, 3);
  assert.deepEqual(itens.map((/** @type {any} */ li) => li.querySelector('.round-spent')?.textContent), [undefined, '4 min 10 s', undefined]);
});

test('tela: os vistos se desenham quando a correção chega, e reabrir não repete', async () => {
  const m = await tela();
  const {roundAction} = await import('../casca-real/src/study/no-hints-round.mjs');
  const vistos = () => m.painel.querySelectorAll('.pen-check').map((/** @type {any} */ v) => v.classList.contains('drawing'));
  await roundAction('capture');
  await roundAction('submit');
  await assentar();
  const certas = m.registro().grade.filter((/** @type {any} */ g) => g.correct).length;
  assert.ok(certas > 0);
  assert.deepEqual(vistos(), Array(certas).fill(true));
  m.segundos(5);
  await roundAction('view');
  await assentar();
  assert.deepEqual(vistos(), Array(certas).fill(false));
});

test('tela: a correção desenha a fórmula do enunciado e do comentário, sem o $ cru', async () => {
  const m = await tela();
  const r = m.registro();
  m.semear({...r, phase: 'Entregue', deliveredAt: INICIO + MIN, questions: ['Derive $x^2$.', 'Sem fórmula.', 'Fim.'],
    grade: r.questions.map((_, i) => ({correct: true, feedback: i ? 'Confere.' : 'Dá $2x$.', errorKind: 'none'}))});
  const {roundAction} = await import('../casca-real/src/study/no-hints-round.mjs');
  await roundAction('view');
  await assentar();
  const [primeira, segunda] = m.painel.querySelector('.round-grade').children;
  const trocados = [...primeira.children].map((no) => no.innerHTML || '').filter((html) => html.includes('data-tex='));
  assert.equal(trocados.length, 2, 'enunciado e comentário');
  assert.match(trocados[0], /x\^2/);
  assert.match(trocados[1], /2x/);
  assert.equal(segunda.querySelector('.round-question').textContent, 'Sem fórmula.');
});
