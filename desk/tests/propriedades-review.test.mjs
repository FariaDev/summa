/* Propriedades do cartão de revisão proposto (#536/#543). Os exemplos vivem em
   `review-proposal.test.mjs`; aqui a pergunta é "isso vale para QUALQUER
   entrada?", com seed fixa. O host é o mesmo do app: janela falsa, memória de
   turnos falsa e nada de disco. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {propriedade, propriedadeAsync, fc} from './support/propriedade.mjs';

const require = createRequire(import.meta.url);
const reviewCore = require('../src/generated/review.core.js').default;
const review = require('../review.cjs');
const {createReviewProposalHost, reviewTurns} = require('../review-proposal-host.cjs');

/* Tetos publicados em `core/laws/review.bend`; literais de propósito: se o
   núcleo mudar o número, a propriedade tem de ficar vermelha, não acompanhar. */
const QUESTION_MAX = 400;
const ATTEMPT_MAX = 400;
const DIFFICULTY_MAX = 240;
const NAME_MAX = 60;
const PATH_MAX = 1024;
const TURN_MAX = 4000;
const UNION_MAX = 12000;

const texto = fc.string({unit: 'grapheme', maxLength: 80});
const textoLongo = fc.string({unit: 'grapheme', maxLength: 600});

/* A janela só precisa receber a proposta e deixar o host assentar. */
function fakeWindow() {
  const sent = [];
  return {
    sent,
    isDestroyed: () => false,
    on() {},
    off() {},
    webContents: {send(channel, payload) { sent.push({channel, payload}); }},
  };
}

async function propor(question, {attempt = '', difficulty = '', turns = []} = {}) {
  const win = fakeWindow();
  const host = createReviewProposalHost({
    window: () => win,
    scopeIsCurrent: () => true,
    save: () => [],
    allowSender: () => true,
    studentTurns: () => turns,
    timeoutMs: 1000,
  });
  const job = host.propose({courseId: 'calc', conversationId: 'c', freeSessionId: '', generation: 1}, {question, attempt, difficulty});
  const payload = win.sent[0]?.payload;
  if (!payload) {
    await job.catch(() => {});
    assert.fail('a proposta deveria chegar à janela');
  }
  host.respond({ok: true}, {id: payload.id, status: 'discarded'});
  await job;
  return payload;
}

test('pergunta: chega como o modelo mandou, só aparada e cortada no teto', async () => {
  await propriedadeAsync('pergunta intacta', textoLongo, async (question) => {
    fc.pre(question.trim() !== '');
    const payload = await propor(question);
    return payload.question === question.trim().slice(0, QUESTION_MAX);
  }, {numRuns: 80});
});

test('pergunta: o teto conta caracteres, não unidades UTF-16', {todo: 'Falha conhecida #574: corte parte par substituto (emoji)'}, async () => {
  /* #574: `slice(0, 400)` conta unidades UTF-16 e parte o emoji no limite. O
     caso entra sempre para o CI mostrar o contraexemplo até a issue fechar. */
  const caso = fc.tuple(
    fc.constant('a'.repeat(399)),
    fc.constantFrom('😀', '𝅘𝅥𝅮'),
    fc.string({unit: 'grapheme', maxLength: 10}),
  ).map(([prefixo, astral, resto]) => `${prefixo}${astral}${resto}`);
  await propriedadeAsync('corte não parte caractere', caso, async (question) => {
    const payload = await propor(question);
    return payload.question.isWellFormed() && [...payload.question].length <= QUESTION_MAX;
  }, {numRuns: 30});
});

test('pergunta: pedido do aluno colado na frente não é subtraído (NFC ou NFD)', async () => {
  const pedaco = texto.filter((value) => value.trim() !== '');
  const sufixo = texto.filter((value) => value.trim() !== '');
  const caso = fc.tuple(pedaco, fc.constantFrom('.', '?', '!', ':', ';', '—'), sufixo, fc.constantFrom('NFC', 'NFD'))
    .map(([inicio, separador, fim, forma]) => ({
      question: `${inicio}${separador} ${fim}`.normalize(forma),
      turn: `${inicio}${separador}`.normalize(forma === 'NFC' ? 'NFD' : 'NFC'),
    }));
  await propriedadeAsync('pedido não sai da pergunta', caso, async ({question, turn}) => {
    fc.pre(question.trim() !== '');
    const payload = await propor(question, {turns: [turn]});
    return payload.question === question.trim().slice(0, QUESTION_MAX);
  }, {numRuns: 60});
});

test('tentativa e dificuldade: vazias na dúvida, senão a nota original capada', async () => {
  const palavras = fc.tuple(fc.stringMatching(/^[a-z]{1,6}$/), fc.stringMatching(/^[a-z]{1,6}$/));
  const citacao = palavras.map(([primeira, segunda]) => {
    const note = `${primeira} ${segunda}`;
    return {attempt: note, difficulty: note, turn: `ontem ${note} e ${note}`};
  });
  const caso = fc.oneof(
    fc.tuple(textoLongo, textoLongo, texto).map(([attempt, difficulty, turn]) => ({attempt, difficulty, turn})),
    fc.tuple(textoLongo, textoLongo).map(([attempt, difficulty]) => ({attempt, difficulty, turn: `ontem ${attempt} e ${difficulty}`})),
    citacao,
  );
  await propriedadeAsync('nota original ou vazia', caso, async ({attempt, difficulty, turn}) => {
    const payload = await propor('Pergunta?', {attempt, difficulty, turns: turn.trim() ? [turn] : []});
    const attemptOk = payload.attempt === '' || payload.attempt === attempt.slice(0, ATTEMPT_MAX);
    const difficultyOk = payload.difficulty === '' || payload.difficulty === difficulty.slice(0, DIFFICULTY_MAX);
    return attemptOk && difficultyOk;
  }, {numRuns: 60});
});

test('tentativa e dificuldade: o teto do schema vale mesmo quando a nota aparece na fala', async () => {
  const palavras = (minimo, maximo) => fc.integer({min: minimo, max: maximo}).map((n) => `${Array(n).fill('a').join(' ')} fim`);
  const caso = fc.tuple(palavras(220, 260), palavras(130, 160));
  await propriedadeAsync('teto da tentativa e da dificuldade', caso, async ([attempt, difficulty]) => {
    const payload = await propor('Pergunta?', {attempt, difficulty, turns: [attempt, difficulty]});
    return payload.attempt === attempt.slice(0, ATTEMPT_MAX) && payload.difficulty === difficulty.slice(0, DIFFICULTY_MAX);
  }, {numRuns: 30});
});

test('nota que é fala do aluno volta inteira, sem aparo nem troca de caixa', async () => {
  const palavra = fc.stringMatching(/^[a-z]{1,6}$/);
  const palavras = fc.array(palavra, {minLength: 2, maxLength: 5});
  await propriedade('nota citada volta inteira', palavras, (lista) => {
    const note = lista.join(' ');
    const turn = `ontem eu ${note} e parei`;
    return reviewCore.proposalNote(note, turn) === note;
  });
});

test('nota que não é fala do aluno fica vazia (na dúvida, o campo não entra)', async () => {
  const palavra = fc.stringMatching(/^[a-z]{1,6}$/);
  const lista = fc.array(palavra, {minLength: 2, maxLength: 4}).filter((xs) => new Set(xs).size === xs.length);
  const caso = fc.tuple(lista, lista).filter(([nota, fala]) => {
    const texto = fala.join(' ');
    return nota.every((termo) => !texto.includes(termo));
  });
  await propriedade('nota fora da fala fica vazia', caso, ([nota, fala]) => {
    const note = nota.join(' ');
    const turn = `ontem eu ${fala.join(' ')} e parei`;
    return reviewCore.proposalNote(note, turn) === '';
  });
});

test('reviewTurns: no máximo cinco turnos, 4.000 por turno e 12.000 na união', async () => {
  const longoTurno = fc.string({unit: 'grapheme', minLength: TURN_MAX + 1, maxLength: TURN_MAX + 2000});
  const turnos = fc.array(fc.oneof(texto, longoTurno), {maxLength: 8});
  await propriedade('tetos dos turnos', turnos, (lista) => {
    const out = reviewTurns(lista);
    const total = out.reduce((soma, turn) => soma + turn.length, 0);
    return out.length <= 5 && out.every((turn) => turn.length <= TURN_MAX) && total <= UNION_MAX;
  });
});

test('normalizeOne: os tetos do schema valem para qualquer string', async () => {
  const longo = (minimo, maximo) => fc.oneof(
    fc.string({unit: 'grapheme', maxLength: maximo}),
    fc.string({unit: 'grapheme', minLength: minimo, maxLength: maximo}),
  );
  const caso = fc.record({
    question: longo(401, 700),
    attempt: longo(401, 700),
    difficulty: longo(241, 500),
    name: longo(61, 120),
    path: longo(1025, 1500),
    page: fc.nat({max: 10}),
  });
  await propriedade('tetos do cartão guardado', caso, (raw) => {
    fc.pre(raw.question.trim() !== '');
    const one = review.normalizeOne(raw);
    if (!one) return false;
    const tamanho = (value) => [...value].length;
    return tamanho(one.question) <= QUESTION_MAX
      && tamanho(one.attempt) <= ATTEMPT_MAX
      && tamanho(one.difficulty) <= DIFFICULTY_MAX
      && tamanho(one.ref.name) <= NAME_MAX
      && tamanho(one.ref.path) <= PATH_MAX
      && one.ref.page >= 1;
  }, {numRuns: 50});
});
