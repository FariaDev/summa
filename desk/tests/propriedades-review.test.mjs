/* Propriedades do cartão de revisão proposto (#536/#543). Os exemplos vivem em
   `review-proposal.test.mjs`; aqui a pergunta é "isso vale para QUALQUER
   entrada?", com seed fixa. O host é o mesmo do app: janela falsa, memória de
   turnos falsa e nada de disco. Os geradores de teto usam `minLength` acima do
   limite: com o `size` pequeno do fast-check, um `maxLength` alto sozinho nunca
   chega lá. */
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

/* Alfabeto só com caracteres BMP (sem par substituto); o caso do par
   substituto no limite tem propriedade própria abaixo (#574). */
const ALFABETO = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZáàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ 0123456789.,!?-';
const texto = (minLength, maxLength) => fc.string({
  unit: fc.constantFrom(...ALFABETO.split('')),
  minLength,
  maxLength,
});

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

function corta(value, limit) {
  return [...value.trim()].slice(0, limit).join('');
}

test('pergunta: chega como o modelo mandou, só aparada e cortada no teto (code points)', async () => {
  const caso = fc.oneof(texto(0, 600), texto(QUESTION_MAX + 1, 600));
  await propriedadeAsync('pergunta intacta', caso, async (question) => {
    fc.pre(question.trim() !== '');
    const payload = await propor(question);
    return payload.question === corta(question.normalize('NFC'), QUESTION_MAX);
  }, {numRuns: 80});
});

test('pergunta: o teto conta caracteres, não unidades UTF-16', async () => {
  /* #574: o teto conta code points; um corte em unidades UTF-16 partiria o
     emoji no limite e deixaria uma metade alta solta na pergunta. */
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

test('regressão #574: emoji exatamente no limite do teto não é partido', async () => {
  const payload = await propor(`${'a'.repeat(399)}😀b`);
  assert.equal(payload.question, `${'a'.repeat(399)}😀`);
  assert.equal([...payload.question].length, QUESTION_MAX);
  assert.equal(payload.question.isWellFormed(), true);
});

test('tentativa/dificuldade: o teto também conta caracteres, não unidades UTF-16', async () => {
  /* #574 vale para os três campos: a nota chega ao diálogo cortada pelo teto do
     núcleo, e um par substituto no limite tem de ficar inteiro. A fala é a
     própria nota capada por code points, então a nota é mantida (não é o
     caminho "na dúvida"). */
  const caso = fc.tuple(
    fc.constant(`primeira ${'a'.repeat(390)}😀`),
    fc.constant(`primeira ${'a'.repeat(230)}😀`),
  );
  await propriedadeAsync('corte não parte caractere na nota', caso, async ([attempt, difficulty]) => {
    const cappedAttempt = corta(attempt, ATTEMPT_MAX);
    const cappedDifficulty = corta(difficulty, DIFFICULTY_MAX);
    const payload = await propor('Pergunta?', {attempt, difficulty, turns: [cappedAttempt, cappedDifficulty]});
    return payload.attempt === cappedAttempt && payload.attempt.isWellFormed()
      && [...payload.attempt].length <= ATTEMPT_MAX
      && payload.difficulty === cappedDifficulty && payload.difficulty.isWellFormed()
      && [...payload.difficulty].length <= DIFFICULTY_MAX;
  }, {numRuns: 5});
});

test('pergunta: pedido do aluno colado na frente não é subtraído (NFC ou NFD)', async () => {
  const pedaco = texto(1, 30).filter((value) => value.trim() !== '');
  const sufixo = texto(1, 30);
  const caso = fc.tuple(pedaco, fc.constantFrom('.', '?', '!', ':', ';', '—'), sufixo, fc.constantFrom('NFC', 'NFD'))
    .map(([inicio, separador, fim, forma]) => ({
      question: `${inicio}${separador} ${fim}`.normalize(forma),
      turn: `${inicio}${separador}`.normalize(forma === 'NFC' ? 'NFD' : 'NFC'),
    }));
  await propriedadeAsync('pedido não sai da pergunta', caso, async ({question, turn}) => {
    fc.pre(question.trim() !== '');
    const payload = await propor(question, {turns: [turn]});
    return payload.question === corta(question.normalize('NFC'), QUESTION_MAX);
  }, {numRuns: 60});
});

const PALAVRAS_DA_FALA = [
  'Fórmula', 'fórmula', 'FORMULA', 'Atenção', 'atenção', 'ATENÇÃO',
  'coração', 'Coração', 'função', 'FUNÇÃO', 'derivada', 'Derivada',
];
const palavraDaFala = fc.tuple(fc.constantFrom(...PALAVRAS_DA_FALA), fc.constantFrom('NFC', 'NFD'))
  .map(([palavra, forma]) => palavra.normalize(forma));

test('nota citada: volta inteira, com acento em NFC/NFD e caixa mista', async () => {
  const caso = fc.tuple(
    fc.array(palavraDaFala, {minLength: 2, maxLength: 4}),
    fc.constantFrom('NFC', 'NFD'),
  ).map(([palavras, forma]) => {
    const note = palavras.join(' ').normalize(forma);
    return {note, turn: `ontem ${note.normalize(forma === 'NFC' ? 'NFD' : 'NFC')} e parei`};
  });
  await propriedadeAsync('nota citada volta inteira', caso, async ({note, turn}) => {
    const payload = await propor('Pergunta?', {attempt: note, difficulty: note, turns: [turn]});
    return payload.attempt === note.normalize('NFC') && payload.difficulty === note.normalize('NFC');
  }, {numRuns: 60});
});

test('nota na dúvida: termo quase casado (formula/formulacao) fica vazio', async () => {
  const caso = fc.tuple(
    fc.constantFrom('formula', 'Formula', 'FORMULA', 'fórmula', 'Fórmula'),
    fc.constantFrom('cao', 'ção', 'CÃO', 'cão'),
  ).map(([base, sufixo]) => {
    const note = `a ${base}`;
    return {note, turn: `ontem a ${base}${sufixo} apareceu`};
  });
  await propriedadeAsync('quase casado fica vazio', caso, async ({note, turn}) => {
    const payload = await propor('Pergunta?', {attempt: note, difficulty: note, turns: [turn]});
    return payload.attempt === '' && payload.difficulty === '';
  });
});

test('nota fora da fala: palavras disjuntas ficam vazias', async () => {
  /* A comparação da produção dobra caixa e NFC/NFD: o filtro também precisa
     dobrar, senão "Fórmula" (NFC) e "Fórmula" (NFD) passariam como disjuntas
     e a propriedade acusaria um falso positivo. */
  const dobra = (value) => value.normalize('NFD').toLocaleLowerCase();
  const caso = fc.tuple(
    fc.array(palavraDaFala, {minLength: 2, maxLength: 4}),
    fc.array(palavraDaFala, {minLength: 2, maxLength: 4}),
  ).filter(([nota, fala]) => {
    const textoDaFala = dobra(fala.join(' '));
    return nota.every((termo) => !textoDaFala.includes(dobra(termo)));
  });
  await propriedadeAsync('nota fora da fala fica vazia', caso, async ([nota, fala]) => {
    const note = nota.join(' ');
    const turn = `ontem eu ${fala.join(' ')} e parei`;
    const payload = await propor('Pergunta?', {attempt: note, difficulty: note, turns: [turn]});
    return payload.attempt === '' && payload.difficulty === '';
  }, {numRuns: 60});
});

test('nota citada: o núcleo devolve a original, não a forma normalizada', async () => {
  const caso = fc.tuple(
    fc.array(palavraDaFala, {minLength: 2, maxLength: 4}),
    fc.constantFrom('NFC', 'NFD'),
  ).map(([palavras, forma]) => {
    const note = palavras.join(' ').normalize(forma);
    return {note, turn: `ontem ${note.normalize(forma === 'NFC' ? 'NFD' : 'NFC')} e parei`};
  });
  await propriedade('nota citada volta inteira no núcleo', caso, ({note, turn}) => {
    return reviewCore.proposalNote(note, turn) === note && reviewCore.proposalNote(note, turn) !== '';
  }, {numRuns: 60});
});

test('tentativa e dificuldade: o teto do schema vale mesmo quando a nota aparece na fala', async () => {
  const palavras = (minimo, maximo) => fc.integer({min: minimo, max: maximo}).map((n) => `${Array(n).fill('a').join(' ')} fim`);
  const caso = fc.tuple(palavras(220, 260), palavras(130, 160));
  await propriedadeAsync('teto da tentativa e da dificuldade', caso, async ([attempt, difficulty]) => {
    const payload = await propor('Pergunta?', {attempt, difficulty, turns: [attempt, difficulty]});
    return payload.attempt === corta(attempt, ATTEMPT_MAX) && payload.difficulty === corta(difficulty, DIFFICULTY_MAX);
  }, {numRuns: 30});
});

test('reviewTurns: no máximo cinco turnos, 4.000 por turno e 12.000 na união', async () => {
  const longo = texto(TURN_MAX + 1, TURN_MAX + 1000);
  const turnos = fc.array(fc.oneof(texto(0, 100), longo), {maxLength: 8});
  await propriedade('tetos dos turnos', turnos, (lista) => {
    const out = reviewTurns(lista);
    const total = out.reduce((soma, turn) => soma + turn.length, 0);
    return out.length <= 5 && out.every((turn) => turn.length <= TURN_MAX) && total <= UNION_MAX;
  }, {numRuns: 40});
});

test('reviewTurns: com mais de cinco turnos, mantém os cinco últimos, em ordem', async () => {
  const turno = texto(1, 2000).filter((value) => value.trim() !== '');
  const turnos = fc.array(turno, {minLength: 6, maxLength: 8});
  await propriedade('últimos cinco turnos', turnos, (lista) => {
    const out = reviewTurns(lista);
    const esperado = lista.slice(-5);
    return out.length === 5 && out.every((turn, index) => turn === esperado[index]);
  }, {numRuns: 60});
});

/* #662: cortes por code points (sem metade alta solta), trim Unicode e NFC
   na fronteira do normalizeOne (pergunta de NBSP não salva; combining mark
   no limite não separa da base). */
test('reviewTurns/normalizeOne: code points, NBSP e combining no limite (#662)', () => {
  const turno = 'a'.repeat(3999) + '😀' + 'b'.repeat(10);
  const cortado = reviewTurns([turno])[0];
  assert.equal(cortado.isWellFormed(), true, 'sem metade alta solta');
  assert.equal([...cortado].length, 4000);
  assert.ok(cortado.endsWith('😀'));
  assert.equal(review.normalizeOne({question: '  ', attempt: 'b', ref: {name: 'x', page: 1, path: '/x'}}), null, 'pergunta só de branco Unicode não salva');
  const combinante = 'a'.repeat(399) + 'é';
  const item = review.normalizeOne({question: combinante, attempt: 'b', ref: {name: 'x', page: 1, path: '/x'}});
  assert.equal([...item.question].length, 400);
  assert.ok(item.question.endsWith('é'), 'NFC funde base+combining antes do corte');
  assert.equal(item.question.isWellFormed(), true);
});

test('normalizeOne: os tetos do schema valem e a página > 1 é preservada', async () => {
  const caso = fc.record({
    question: texto(QUESTION_MAX + 1, 700),
    attempt: texto(ATTEMPT_MAX + 1, 700),
    difficulty: texto(DIFFICULTY_MAX + 1, 500),
    ref: fc.record({
      name: texto(NAME_MAX + 1, 200),
      path: texto(PATH_MAX + 1, 1400),
      page: fc.integer({min: 2, max: 1000}),
    }),
  });
  await propriedade('tetos do cartão guardado', caso, (raw) => {
    fc.pre(raw.question.trim() !== '');
    const one = review.normalizeOne(raw);
    if (!one) return false;
    return one.question === corta(raw.question, QUESTION_MAX)
      && one.attempt === corta(raw.attempt, ATTEMPT_MAX)
      && one.difficulty === corta(raw.difficulty, DIFFICULTY_MAX)
      && one.ref.name === corta(raw.ref.name, NAME_MAX)
      && one.ref.path === corta(raw.ref.path, PATH_MAX)
      && one.ref.page === raw.ref.page;
  }, {numRuns: 50});
});
