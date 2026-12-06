/* Agenda do caderno de revisão (Mesa) — `runtime/review-schedule.json`.

   O caminho real: o caderno (`runtime/review.json`, schema antigo) guarda o
   item; `sync` migra o que falta para a agenda (vencendo HOJE, nada escondido),
   a aba Caderno mostra "Revisar hoje" e o aluno marca Errei/Difícil/Bom/Fácil;
   `grade` agenda a próxima revisão com o núcleo `core/reviewschedule.bend`
   (leis em `core/laws/reviewschedule.bend`) e guarda o histórico.

   Este teste prova o HOST: migração determinística e idempotente, id estável,
   dedupe, datas determinísticas por dia civil, referência visível (nunca
   filtrada), itens fora do caderno preservados e sanitização. */

import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {buildStudyCores, studyCoreSkipReason} from './study-core-build.mjs';
import {enText, ptText} from './pt-text.mjs';

const skip = studyCoreSkipReason();
const built = skip ? null : buildStudyCores({entries: ['studystats.bend', 'reviewschedule.bend']});
if (built) {
  process.env.MESA_STUDYSTATS_CORE = built.corePath('studystats');
  process.env.MESA_REVIEWSCHEDULE_CORE = built.corePath('reviewschedule');
}
const require = createRequire(import.meta.url);
const schedule = require('../src/study-data/review-schedule.cjs');
const review = require('../review.cjs');

const AT = Date.UTC(2026, 0, 10, 12, 0, 0);
const DAY = 86400000;
const TODAY = skip ? 0 : schedule.localDay(AT, 0);
/* Sem a toolchain do Bend o arquivo inteiro é pulado com o motivo, em vez de
   reprovar o `npm test` de quem só usa o app. */
const withToolchain = skip ? (name, fn) => test(name, {skip}, fn) : test;
const fileOf = (runtime) => join(runtime, schedule.FILENAME);
const stored = (runtime) => JSON.parse(readFileSync(fileOf(runtime), 'utf8'));

function withRuntime(fn) {
  const runtime = mkdtempSync(join(tmpdir(), 'mesa-review-schedule-'));
  try {
    return fn(runtime);
  } finally {
    rmSync(runtime, {recursive: true, force: true});
  }
}

const item = (question, extra = {}) => ({
  question,
  attempt: extra.attempt ?? '',
  difficulty: extra.difficulty ?? '',
  ref: extra.ref ?? {name: 'Limites.pdf', page: 3, path: '/p/Limites.pdf'},
});

withToolchain('sem arquivo a agenda é vazia e a leitura não cria nada', () => {
  withRuntime((runtime) => {
    assert.deepEqual(schedule.listItems(runtime, {courseId: 'A', today: TODAY}), []);
    assert.equal(existsSync(fileOf(runtime)), false);
  });
});

withToolchain('histórico e itens antigos carregam Sem tipo sem reescrever a agenda', () => {
  withRuntime((runtime) => {
    const options = {courseId: 'A', items: [item('Limites')], today: TODAY};
    const {items: [one]} = schedule.sync(runtime, options);
    const old = stored(runtime);
    const [oldItem] = old.courses.A.items;
    delete oldItem.errorKind;
    oldItem.history = [{day: TODAY - 1, result: 'errei', at: AT - DAY}];
    const raw = JSON.stringify(old);
    writeFileSync(fileOf(runtime), raw);
    assert.equal(schedule.listItems(runtime, options)[0].errorKind, 'none');
    assert.deepEqual(schedule.sync(runtime, options).items[0].history, [{...oldItem.history[0], kind: 'none'}]);
    assert.equal(readFileSync(fileOf(runtime), 'utf8'), raw);
    assert.equal(schedule.stableId({...options.items[0], errorKind: 'reading'}), one.id);
  });
});

withToolchain('Errei usa o tipo do item; corrigir muda só o registro Errei mais novo', () => {
  withRuntime((runtime) => {
    const options = {courseId: 'A', today: TODAY, at: AT};
    const source = {...item('Limites'), errorKind: 'method'};
    const other = {...item('Derivadas'), errorKind: 'recall'};
    const {items: [one, second]} = schedule.sync(runtime, {...options, items: [source, other]});
    const attempt = {...options, id: one.id, result: 'errei'};
    const original = schedule.grade(runtime, attempt).item;
    const compared = schedule.grade(runtime, {...attempt, id: second.id}).item;
    const state = ({interval, reps, lapses, due}) => ({interval, reps, lapses, due});
    assert.deepEqual(state(original), state(compared));
    const graded = schedule.grade(runtime, attempt).item;
    const at = graded.history[0].at;
    assert.equal(graded.history[0].kind, 'method');
    assert.equal(schedule.amendKind(runtime, {...attempt, at: original.history[0].at, kind: 'reading'}), null);
    assert.deepEqual(schedule.amendKind(runtime, {...attempt, at, kind: 'reading'}), {kind: 'reading'});
    const reread = schedule.readStore(runtime).courses.A.items.find((entry) => entry.id === one.id);
    assert.deepEqual(reread.history, [{...graded.history[0], kind: 'reading'}, original.history[0]]);
    assert.deepEqual(state(reread), state(graded));
    assert.equal(reread.errorKind, 'method');
    const good = schedule.grade(runtime, {...attempt, result: 'bom'}).item;
    const before = readFileSync(fileOf(runtime), 'utf8');
    assert.deepEqual(schedule.amendKind(runtime, {...attempt, at: good.history[0].at, kind: 'concept'}), {kind: 'none'});
    assert.equal(readFileSync(fileOf(runtime), 'utf8'), before);
  });
});

withToolchain('reescrever uma agenda antiga perto do teto preserva o histórico', () => {
  withRuntime((runtime) => {
    const cap = 2 * 1024 * 1024;
    const options = {courseId: 'A', today: TODAY, at: AT};
    const items = Array.from({length: 390}, (_, i) => item(`Limites ${i}`));
    schedule.sync(runtime, {...options, items});
    const legacy = stored(runtime);
    for (const entry of legacy.courses.A.items) {
      delete entry.errorKind;
      entry.history = Array.from({length: 50}, (_, i) => ({day: TODAY - i, result: 'errei', at: AT - i * DAY}));
    }
    const raw = `${JSON.stringify(legacy, null, 1)}\n`;
    assert.ok(Buffer.byteLength(raw) < cap);
    writeFileSync(fileOf(runtime), raw);
    const [first] = items;
    const id = schedule.stableId(first);
    assert.equal(schedule.summary(runtime, options).history, 19500);
    schedule.amendKind(runtime, {...options, id, kind: 'method'});
    const {items: resynced, added} = schedule.sync(runtime, {...options, items});
    assert.equal(added, 0, 'a agenda gravada continua legível no próximo sync');
    assert.equal(schedule.summary(runtime, options).history, 19500);
    assert.deepEqual(resynced.find((entry) => entry.id === id).history[0], {day: TODAY, result: 'errei', at: AT, kind: 'method'});
    const saved = readFileSync(fileOf(runtime), 'utf8');
    assert.ok(Buffer.byteLength(saved) <= cap);
    const tooBig = stored(runtime);
    for (const course of ['B', 'C', 'D']) tooBig.courses[course] = tooBig.courses.A;
    assert.throws(() => schedule.writeStore(runtime, tooBig), /review\.error\.scheduleTooBig/);
    assert.equal(readFileSync(fileOf(runtime), 'utf8'), saved);
  });
});

withToolchain('arquivo corrompido não derruba a leitura', () => {
  withRuntime((runtime) => {
    writeFileSync(fileOf(runtime), 'não é json');
    const {dueLabel, ...counts} = schedule.summary(runtime, {courseId: 'A', today: TODAY});
    assert.deepEqual(counts, {due: 0, total: 0, active: 0, inactive: 0, history: 0});
    assert.equal(ptText(dueLabel), 'nada para revisar hoje');
  });
});

withToolchain('padrão de erro exige seis Errei classificados e uma liderança de pelo menos metade', () => {
  withRuntime((runtime) => {
    const options = {courseId: 'A', courseName: 'Cálculo', today: TODAY, at: AT};
    const items = [item('Limites'), item('Derivadas')];
    schedule.sync(runtime, {...options, items});
    schedule.sync(runtime, {...options, courseId: 'B', items: [item('Álgebra')]});
    const store = stored(runtime);
    const [limits, derivatives] = store.courses.A.items;
    const log = (kind, age = 0, result = 'errei') => ({day: TODAY - age, at: AT, result, kind});
    store.courses.B.items[0].history = Array.from({length: 6}, () => log('concept'));
    const pattern = () => {
      writeFileSync(fileOf(runtime), JSON.stringify(store));
      return schedule.errorPattern(runtime, options);
    };
    limits.history = [log('execution'), log('execution'), log('execution', 13), log('method')];
    derivatives.history = [log('method'), log('execution', 15), log('execution', 14), log('execution', -1),
      log('execution', 0, 'bom'), log('execution', 0, 'invalid'), log(), log('unknown'), log('none')];
    assert.equal(pattern(), null, 'cinco válidos; excluir fora da janela, outra matéria e sem tipo');
    derivatives.history.unshift(log('reading'));
    const {text, ...match} = pattern();
    assert.deepEqual(match, {kind: 'execution', count: 3, total: 6});
    assert.equal(ptText(text), 'Nos últimos 14 dias, 3 dos 6 Errei em Cálculo foram de execução.');
    assert.equal(enText(text), 'Last 14 days: 3 of 6 Missed reviews in Cálculo were execution errors.');
    derivatives.history[0] = log('method');
    assert.equal(pattern(), null, 'empate no primeiro lugar');
    derivatives.history[0] = log('reading');
    derivatives.history.unshift(log('concept'));
    assert.equal(pattern(), null, 'liderança abaixo da metade');
  });
});

withToolchain('id estável: o mesmo item dá o mesmo id; questão ou referência muda o id', () => {
  const base = schedule.stableId(item('Limites no infinito'));
  assert.equal(schedule.stableId(item('  Limites no infinito  ')), base, 'o núcleo apara os textos da chave');
  assert.notEqual(schedule.stableId(item('Outra questão')), base);
  assert.notEqual(schedule.stableId(item('Limites no infinito', {ref: {name: 'Outro.pdf', page: 3, path: '/p/Outro.pdf'}})), base);
  assert.match(base, /^[0-9a-f]{16}$/);
});

withToolchain('a agenda não mistura questões e referências separadas por barras verticais', () => {
  withRuntime((runtime) => {
    const options = {courseId: 'A', today: TODAY, at: AT};
    const ref = {name: 'Ficha.pdf', page: 3, path: '/p/Ficha.pdf'};
    const first = item('A|B', {ref});
    const second = item('A', {ref: {...ref, name: 'B|Ficha.pdf'}});
    review.reviewSave(runtime, {...options, item: first});
    review.reviewSave(runtime, {...options, item: second});
    const items = review.readItems(runtime, options.courseId);
    assert.equal(items.length, 2, 'o caderno guarda as duas identidades');
    const synced = schedule.sync(runtime, {...options, items});
    assert.equal(synced.items.length, 2, 'a agenda deve guardar as duas também');
    const one = synced.items.find((entry) => entry.question === first.question);
    const other = synced.items.find((entry) => entry.question === second.question);
    schedule.grade(runtime, {...options, id: one.id, result: 'bom'});
    const grades = schedule.readStore(runtime).courses.A.items;
    assert.equal(grades.find((entry) => entry.id === one.id).history.length, 1);
    assert.equal(grades.find((entry) => entry.id === other.id).history.length, 0);
  });
});

withToolchain('sincronizar uma chave ambígua antiga mantém o histórico com a identidade gravada', () => {
  withRuntime((runtime) => {
    const options = {courseId: 'A', today: TODAY, at: AT};
    const ref = {name: 'Ficha.pdf', page: 3, path: '/p/Ficha.pdf'};
    const first = item('A|B', {ref});
    const second = item('A', {ref: {...ref, name: 'B|Ficha.pdf'}});
    const {items: [entry]} = schedule.sync(runtime, {...options, items: [first]});
    const graded = schedule.grade(runtime, {...options, id: entry.id, result: 'facil'}).item;
    const legacy = stored(runtime);
    legacy.courses.A.items[0].id = createHash('sha1').update('A|B|Ficha.pdf|3|/p/Ficha.pdf').digest('hex').slice(0, 16);
    writeFileSync(fileOf(runtime), JSON.stringify(legacy));

    const synced = schedule.sync(runtime, {...options, items: [second, first]});
    assert.equal(synced.added, 1);
    assert.equal(synced.kept, 1);
    assert.deepEqual(synced.items.find((one) => one.id === entry.id).history, graded.history);
    assert.deepEqual(synced.items.find((one) => one.question === second.question).history, []);
  });
});

withToolchain('voltar de uma versão antiga reúne o histórico das duas chaves', () => {
  withRuntime((runtime) => {
    const first = item('A|B', {ref: {name: 'Ficha.pdf', page: 3, path: '/p/Ficha.pdf'}});
    const options = {courseId: 'A', today: TODAY, at: AT, items: [first]};
    const {items: [current]} = schedule.sync(runtime, options);
    const original = schedule.grade(runtime, {...options, id: current.id, result: 'facil'}).item;
    const legacyId = createHash('sha1').update('A|B|Ficha.pdf|3|/p/Ficha.pdf').digest('hex').slice(0, 16);
    const legacyAt = AT + DAY;
    const legacyLog = {day: TODAY + 1, result: 'errei', kind: 'none', at: legacyAt};
    const store = stored(runtime);
    store.courses.A.items.push({
      ...store.courses.A.items[0], id: legacyId, createdAt: legacyAt, updatedAt: legacyAt,
      interval: 1, due: TODAY + 2, reps: 0, lapses: 1, lastResult: 'errei', history: [legacyLog],
    });
    writeFileSync(fileOf(runtime), JSON.stringify(store));

    const {items: [synced]} = schedule.sync(runtime, {...options, items: [first, item('Outro')]});
    assert.equal(synced.id, current.id);
    assert.deepEqual(synced.history, [legacyLog, ...original.history]);
    assert.equal(synced.due, TODAY + 2);
    const persisted = stored(runtime).courses.A.items;
    assert.equal(persisted.filter((entry) => entry.question === first.question).length, 1);
    assert.deepEqual(persisted.find((entry) => entry.id === current.id).history, synced.history);
  });
});

withToolchain('uma avaliação feita na versão antiga continua o intervalo da agenda atual', () => {
  withRuntime((runtime) => {
    const first = item('A|B', {ref: {name: 'Ficha.pdf', page: 3, path: '/p/Ficha.pdf'}});
    const options = {courseId: 'A', today: TODAY, at: AT, items: [first]};
    const {items: [current]} = schedule.sync(runtime, options);
    const original = schedule.grade(runtime, {...options, id: current.id, result: 'facil'}).item;
    assert.equal(original.interval, 3);
    const legacyId = createHash('sha1').update('A|B|Ficha.pdf|3|/p/Ficha.pdf').digest('hex').slice(0, 16);
    const legacyAt = AT + DAY;
    const legacyLog = {day: TODAY + 1, result: 'bom', kind: 'none', at: legacyAt};
    const store = stored(runtime);
    store.courses.A.items.push({
      ...store.courses.A.items[0], id: legacyId, createdAt: legacyAt, updatedAt: legacyAt,
      interval: 1, due: TODAY + 2, reps: 1, lapses: 0, lastResult: 'bom', history: [legacyLog],
    });
    writeFileSync(fileOf(runtime), JSON.stringify(store));

    const {items: [synced]} = schedule.sync(runtime, {...options, items: [first, item('Outro')]});
    assert.deepEqual(synced.history, [legacyLog, ...original.history]);
    assert.equal(synced.interval, 7);
    assert.equal(synced.due, TODAY + 8);
    assert.equal(synced.reps, 2);
  });
});

withToolchain('voltar da versão antiga preserva o estado além do limite do histórico', () => {
  withRuntime((runtime) => {
    const first = item('A|B', {ref: {name: 'Ficha.pdf', page: 3, path: '/p/Ficha.pdf'}});
    const options = {courseId: 'A', today: TODAY, at: AT, items: [first]};
    const {items: [current]} = schedule.sync(runtime, options);
    schedule.grade(runtime, {...options, id: current.id, result: 'bom'});

    const oldOptions = {...options, courseId: 'Legado', items: [item('Outra chave')]};
    const {items: [old]} = schedule.sync(runtime, oldOptions);
    const ratings = ['errei', 'facil', 'facil', ...Array(52).fill('dificil')];
    for (const [i, result] of ratings.entries()) {
      const days = i + 1;
      schedule.grade(runtime, {courseId: 'Legado', id: old.id, result, today: TODAY + days, at: AT + days * DAY});
    }
    const store = stored(runtime);
    const [legacy] = store.courses.Legado.items;
    assert.equal(legacy.history.length, 50);
    assert.equal(legacy.interval, 365);
    assert.equal(legacy.reps, 54);
    assert.equal(legacy.lapses, 1);
    const legacyId = createHash('sha1').update('A|B|Ficha.pdf|3|/p/Ficha.pdf').digest('hex').slice(0, 16);
    store.courses.A.items.push({...legacy, id: legacyId, question: first.question, ref: first.ref});
    writeFileSync(fileOf(runtime), JSON.stringify(store));

    schedule.sync(runtime, {...options, items: [first, item('Outro')]});
    const persisted = stored(runtime).courses.A.items.find((entry) => entry.id === current.id);
    const {interval, due, reps, lapses, lastResult, history} = legacy;
    assert.deepEqual(
      {interval: persisted.interval, due: persisted.due, reps: persisted.reps, lapses: persisted.lapses,
        lastResult: persisted.lastResult, history: persisted.history},
      {interval, due, reps, lapses, lastResult, history},
    );
  });
});

withToolchain('ler chaves sem separador não chama o núcleo de identidade', () => {
  withRuntime((runtime) => {
    const options = {courseId: 'A', today: TODAY, at: AT, items: [item('Limites')]};
    const {items: [entry]} = schedule.sync(runtime, options);
    const core = require(built.corePath('reviewschedule')).default;
    const original = core.keySource;
    core.keySource = () => assert.fail('uma chave sem separador não precisa ser recalculada');
    try {
      assert.equal(schedule.readStore(runtime).courses.A.items[0].id, entry.id);
    } finally {
      core.keySource = original;
    }
  });
});

withToolchain('migração: cria vencendo hoje, idempotente e preservando o texto do caderno', () => {
  withRuntime((runtime) => {
    const items = [item('Limites no infinito', {attempt: 'dividi por x²', difficulty: 'não vi a fatoração'}), item('Derivadas')];
    const first = schedule.sync(runtime, {courseId: 'A', items, today: TODAY, at: AT});
    assert.equal(first.added, 2);
    assert.equal(first.kept, 0);
    assert.deepEqual(first.items.map((one) => one.due), [TODAY, TODAY]);
    assert.deepEqual(first.items.map((one) => one.interval), [0, 0]);

    const second = schedule.sync(runtime, {courseId: 'A', items, today: TODAY, at: AT + 1000});
    assert.equal(second.added, 0, 'sincronizar de novo não duplica');
    assert.equal(second.kept, 2);
    assert.equal(second.items.length, 2);

    const rich = first.items.find((one) => one.question === 'Limites no infinito');
    assert.equal(rich.attempt, 'dividi por x²');
    assert.equal(rich.difficulty, 'não vi a fatoração');
    assert.equal(rich.ref.path, '/p/Limites.pdf');
    assert.deepEqual(rich.history, []);
    assert.equal(rich.active, true);
  });
});

withToolchain('migração é determinística entre execuções (mesmos ids no arquivo)', () => {
  const items = [item('Limites'), item('Derivadas')];
  const ids = [];
  for (let run = 0; run < 2; run += 1) {
    withRuntime((runtime) => {
      schedule.sync(runtime, {courseId: 'A', items, today: TODAY, at: AT});
      ids.push(stored(runtime).courses.A.items.map((one) => one.id).sort());
    });
  }
  assert.deepEqual(ids[0], ids[1]);
});

withToolchain('o caderno manda no texto; a agenda manda nas datas', () => {
  withRuntime((runtime) => {
    schedule.sync(runtime, {courseId: 'A', items: [item('Limites')], today: TODAY, at: AT});
    schedule.grade(runtime, {courseId: 'A', id: schedule.stableId(item('Limites')), result: 'bom', at: AT, today: TODAY});
    const edited = schedule.sync(runtime, {
      courseId: 'A',
      items: [item('Limites', {attempt: 'agora com tentativa'})],
      today: TODAY + 5,
      at: AT + DAY,
    });
    const one = edited.items[0];
    assert.equal(one.attempt, 'agora com tentativa');
    assert.equal(one.due, TODAY + 1, 'a data agendada continua');
    assert.equal(one.history.length, 1);
  });
});

withToolchain('item que sai do caderno fica inativo com histórico; item que volta reativa', () => {
  withRuntime((runtime) => {
    schedule.sync(runtime, {courseId: 'A', items: [item('Limites'), item('Derivadas')], today: TODAY, at: AT});
    schedule.grade(runtime, {courseId: 'A', id: schedule.stableId(item('Derivadas')), result: 'facil', at: AT, today: TODAY});
    const removed = schedule.sync(runtime, {courseId: 'A', items: [item('Limites')], today: TODAY, at: AT + DAY});
    const gone = removed.items.find((one) => one.question === 'Derivadas');
    assert.equal(gone.active, false);
    assert.equal(gone.history.length, 1, 'o histórico do item removido continua guardado');
    assert.equal(schedule.listItems(runtime, {courseId: 'A', today: TODAY + 1}).length, 2, 'a lista mostra os dois (um inativo)');
    assert.deepEqual(schedule.dueItems(runtime, {courseId: 'A', today: TODAY + 1}).map((one) => one.question), ['Limites'], 'vencidos saem só dos ativos');

    const back = schedule.sync(runtime, {courseId: 'A', items: [item('Limites'), item('Derivadas')], today: TODAY + 2, at: AT + 2 * DAY});
    assert.equal(back.items.find((one) => one.question === 'Derivadas').active, true);
    assert.equal(back.items.find((one) => one.question === 'Derivadas').history.length, 1);
  });
});

withToolchain('marcar o resultado agenda a próxima revisão e guarda o histórico', () => {
  withRuntime((runtime) => {
    schedule.sync(runtime, {courseId: 'A', items: [item('Limites')], today: TODAY, at: AT});
    const id = schedule.stableId(item('Limites'));

    const first = schedule.grade(runtime, {courseId: 'A', id, result: 'bom', at: AT, today: TODAY});
    assert.equal(first.nextDue, TODAY + 1);
    assert.equal(first.item.interval, 1);
    assert.equal(first.item.reps, 1);
    assert.equal(first.item.lapses, 0);
    assert.equal(first.item.lastResult, 'bom');
    assert.equal(ptText(first.explain), 'Bom: primeira revisão amanhã (1 dia).');
    assert.equal(ptText(first.nextLabel), 'amanhã');
    assert.deepEqual(first.item.history, [{day: TODAY, result: 'bom', kind: 'none', at: AT}]);

    const second = schedule.grade(runtime, {courseId: 'A', id, result: 'bom', at: AT + DAY, today: TODAY + 1});
    assert.equal(second.nextDue, TODAY + 3, '1 dia cresce para 2');
    assert.equal(second.item.reps, 2);
    assert.deepEqual(second.item.history.map((log) => log.day), [TODAY + 1, TODAY]);

    const failed = schedule.grade(runtime, {courseId: 'A', id, result: 'errei', at: AT + 2 * DAY, today: TODAY + 2});
    assert.equal(failed.nextDue, TODAY + 3, 'errei volta para 1 dia');
    assert.equal(failed.item.reps, 0);
    assert.equal(failed.item.lapses, 1);
    assert.equal(ptText(failed.explain), 'Errei: volta amanhã (1 dia).');
  });
});

withToolchain('resultado inválido e item inexistente são recusados sem gravar', () => {
  withRuntime((runtime) => {
    schedule.sync(runtime, {courseId: 'A', items: [item('Limites')], today: TODAY, at: AT});
    assert.throws(
      () => schedule.grade(runtime, {courseId: 'A', id: schedule.stableId(item('Limites')), result: 'talvez', today: TODAY}),
      (error) => /resultado de revisão desconhecido/.test(ptText(error.message)),
    );
    assert.throws(
      () => schedule.grade(runtime, {courseId: 'A', id: 'nao-existe', result: 'bom', today: TODAY}),
      (error) => /não encontrado/.test(ptText(error.message)),
    );
    assert.deepEqual(stored(runtime).courses.A.items[0].history, []);
  });
});

withToolchain('vencidos: hoje conta, atrasado conta, futuro não', () => {
  withRuntime((runtime) => {
    schedule.sync(runtime, {courseId: 'A', items: [item('Hoje'), item('Amanhã'), item('Atrasado')], today: TODAY, at: AT});
    schedule.grade(runtime, {courseId: 'A', id: schedule.stableId(item('Amanhã')), result: 'facil', at: AT, today: TODAY});
    /* Marcado há três dias: a agenda fica vencida e continua na fila. */
    const graded = schedule.grade(runtime, {courseId: 'A', id: schedule.stableId(item('Atrasado')), result: 'bom', at: AT - 3 * DAY, today: TODAY - 3});
    assert.equal(graded.nextDue, TODAY - 2, 'a data fica no passado do dia de hoje');
    const due = schedule.dueItems(runtime, {courseId: 'A', today: TODAY});
    assert.deepEqual(due.map((one) => one.question).sort(), ['Atrasado', 'Hoje']);
    assert.equal(ptText(due.find((one) => one.question === 'Atrasado').nextLabel), 'hoje', 'o vencido aparece como hoje');
    assert.equal(schedule.summary(runtime, {courseId: 'A', today: TODAY}).due, 2);
    assert.equal(ptText(schedule.summary(runtime, {courseId: 'A', today: TODAY}).dueLabel), '2 para revisar');
  });
});

withToolchain('referência fora da biblioteca ou não encontrada é estado visível, nunca filtro', () => {
  withRuntime((runtime) => {
    const items = [
      item('Ok', {ref: {name: 'Limites.pdf', page: 1, path: '/p/Limites.pdf'}}),
      item('Sumiu', {ref: {name: 'Velho.pdf', page: 1, path: '/p/Velho.pdf'}}),
      item('Fora', {ref: {name: 'Outro.pdf', page: 1, path: '/outro/Outro.pdf'}}),
      item('Sem ref', {ref: {name: '', page: 0, path: ''}}),
    ];
    const exists = (file) => file !== '/p/Velho.pdf';
    const allowed = new Set(['/p/Limites.pdf']);
    const listed = schedule.sync(runtime, {courseId: 'A', items, today: TODAY, at: AT, exists, allowed}).items;
    assert.equal(listed.length, 4, 'nada é escondido por causa da referência');
    const byName = Object.fromEntries(listed.map((one) => [one.question, one]));
    assert.equal(byName.Ok.refState, 'ok');
    assert.equal(byName.Ok.refNote, '');
    assert.equal(byName.Sumiu.refState, 'missing');
    assert.match(ptText(byName.Sumiu.refNote), /não encontrada/);
    assert.equal(byName.Fora.refState, 'outside');
    assert.match(ptText(byName.Fora.refNote), /fora da biblioteca/);
    assert.equal(byName['Sem ref'].refState, 'ok');
    assert.equal(schedule.dueItems(runtime, {courseId: 'A', today: TODAY, exists, allowed}).length, 4);
  });
});

withToolchain('biblioteca como predicado (adapter de serviços) também é aceita', () => {
  withRuntime((runtime) => {
    const items = [item('Dentro', {ref: {name: 'A.pdf', page: 1, path: '/p/A.pdf'}}), item('Fora', {ref: {name: 'B.pdf', page: 1, path: '/b/B.pdf'}})];
    const listed = schedule.sync(runtime, {
      courseId: 'A',
      items,
      today: TODAY,
      at: AT,
      exists: () => true,
      allowed: (file) => file.startsWith('/p/'),
    }).items;
    assert.equal(listed.find((one) => one.question === 'Dentro').refState, 'ok');
    assert.equal(listed.find((one) => one.question === 'Fora').refState, 'outside');
  });
});

withToolchain('coleção vazia acusa fora como o Caderno; sem `allowed` não acusa', () => {
  withRuntime((runtime) => {
    const items = [item('Referência', {ref: {name: 'A.pdf', page: 1, path: '/p/A.pdf'}})];
    const closed = schedule.sync(runtime, {courseId: 'A', items, today: TODAY, at: AT, exists: () => true, allowed: new Set()}).items;
    assert.equal(closed[0].refState, 'outside', 'o Caderno mostra a mesma referência como fora');
    const open = schedule.sync(runtime, {courseId: 'A', items, today: TODAY, at: AT, exists: () => true}).items;
    assert.equal(open[0].refState, 'ok', 'sem biblioteca informada nada é acusado');
    const emptyList = schedule.listItems(runtime, {courseId: 'A', today: TODAY, exists: () => true, allowed: []});
    assert.equal(emptyList[0].refState, 'outside', 'lista vazia segue a mesma regra do Set vazio');
  });
});

withToolchain('resumo por matéria separa os cadernos', () => {
  withRuntime((runtime) => {
    schedule.sync(runtime, {courseId: 'A', items: [item('A1'), item('A2')], today: TODAY, at: AT});
    schedule.sync(runtime, {courseId: 'B', items: [item('B1')], today: TODAY, at: AT});
    schedule.grade(runtime, {courseId: 'A', id: schedule.stableId(item('A1')), result: 'bom', at: AT, today: TODAY});
    const a = schedule.summary(runtime, {courseId: 'A', today: TODAY});
    assert.deepEqual({due: a.due, total: a.total, active: a.active, history: a.history}, {due: 1, total: 2, active: 2, history: 1});
    const b = schedule.summary(runtime, {courseId: 'B', today: TODAY});
    assert.deepEqual({due: b.due, total: b.total}, {due: 1, total: 1});
    assert.equal(schedule.listItems(runtime, {courseId: 'B', today: TODAY}).length, 1);
  });
});

withToolchain('datas determinísticas: mesmo instante e fuso dão o mesmo dia', () => {
  const at = Date.UTC(2026, 0, 10, 1, 0, 0);
  assert.equal(schedule.localDay(at, 180), schedule.dayOf(at, 180, true));
  assert.notEqual(schedule.localDay(at, 180), schedule.localDay(at, -120));
  assert.equal(schedule.localDay(AT, 0), TODAY);
});

withToolchain('campos hostis e schema antigo extra são reduzidos à forma segura', () => {
  withRuntime((runtime) => {
    schedule.sync(runtime, {
      courseId: 'C'.repeat(500),
      items: [{
        question: 'Q'.repeat(900),
        attempt: 'A'.repeat(900),
        difficulty: 'D'.repeat(900),
        ref: {name: 'N'.repeat(200), page: -3, path: 'P'.repeat(5000)},
        extra: 'descartado',
      }],
      today: TODAY,
      at: AT,
    });
    const course = Object.keys(stored(runtime).courses)[0];
    assert.equal(course.length, 120);
    const one = stored(runtime).courses[course].items[0];
    assert.equal(one.question.length, 400);
    assert.equal(one.attempt.length, 400);
    assert.equal(one.difficulty.length, 240);
    assert.equal(one.ref.name.length, 60);
    assert.equal(one.ref.path.length, 1024);
    assert.equal(one.ref.page, 0);
    assert.equal('extra' in one, false);
  });
});

withToolchain('a gravação é atômica e o arquivo fica em runtime/<FILENAME>', () => {
  withRuntime((runtime) => {
    schedule.sync(runtime, {courseId: 'A', items: [item('Limites')], today: TODAY, at: AT});
    assert.equal(existsSync(fileOf(runtime)), true);
    assert.equal(existsSync(`${fileOf(runtime)}.tmp`), false);
    assert.match(readFileSync(fileOf(runtime), 'utf8'), /"courses"/);
  });
});
