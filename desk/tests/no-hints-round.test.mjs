import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import core from '../src/generated/rodadasemdicas.core.js';
import {parseRoundReply} from '../no-hints-tutor.cjs';
import {createNoHintsHost} from '../no-hints-host.cjs';
import backup from '../src/study-data/backup.cjs';
import {createNativeConversation} from '../src/agents/conversations.cjs';
import {isoOfDay, localDayOf} from '../src/study/study-stats-range.mjs';

test('só uma entrega aceita libera a correção da rodada, nem abandono libera', () => {
  assert.equal(core.gabaritoPermitido({$: 'Rodada.Tentando'}), false);
  assert.equal(core.gabaritoPermitido({$: 'Rodada.Abandonada'}), false);
  assert.equal(core.gabaritoPermitido({$: 'Rodada.Entregue'}), true);
});

test('o PDF só aceita enunciados, nunca um campo de gabarito nem uma seção Markdown de respostas', () => {
  assert.deepEqual(parseRoundReply('questions', '{"questions":["Calcule a derivada de x²."]}', 0), ['Calcule a derivada de x².']);
  assert.throws(() => parseRoundReply('questions', '{"questions":["Calcule."],"answer":"2x"}', 0));
  assert.throws(() => parseRoundReply('questions', '{"questions":["Calcule.\n## Gabarito\n2x"]}', 0));
});

test('gabarito e correção correspondem às questões congeladas e o tipo é fechado', () => {
  assert.deepEqual(parseRoundReply('key', '{"key":["2x"]}', 1), ['2x']);
  assert.throws(() => parseRoundReply('key', '{"key":["2x","x"]}', 1));
  const grade = '{"grade":[{"correct":false,"feedback":"Faltou baixar o expoente.","errorKind":"method"}]}';
  assert.equal(parseRoundReply('grade', grade, 1)[0].errorKind, 'method');
  assert.throws(() => parseRoundReply('grade', grade.replace('method', 'outro'), 1));
});

test('captura não libera chave; entrega persiste e uma falha na correção reutiliza a chave', async t => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-round-'));
  t.after(() => fs.rmSync(runtime, {recursive:true,force:true}));
  const exam = {id:'p1',name:'P1',date:isoOfDay(localDayOf() + 7)};
  const scope = {course:{id:'calc',name:'Cálculo',path:runtime},session:'first',plan:{exams:[exam]}};
  const requests = [];
  let handle, fail = true, page = 0, captureAvailable = false;
  const deps = {
    registrar:{handle:(_channel, fn) => {handle = fn;}}, runtime, current:() => scope,
    capture:async () => ({dataUrl:`fixture capture ${++page}`}), promptImages:images => images.slice(0, 4),
    captureAvailable:() => captureAvailable,
    allowSender:() => true, grant:() => {}, t:key => key, language:() => 'pt-BR',
    savePdf:async ({markdown}) => {
      assert.equal(markdown, '## Questão 1\n\nCalcule a derivada de x².');
      return {name:'Simulado.pdf',path:path.join(runtime,'Simulado.pdf')};
    },
    ask:async ({stage, context, images}) => {
      requests.push(stage);
      if (stage === 'questions') return ['Calcule a derivada de x².'];
      if (stage === 'key') return ['2x'];
      assert.deepEqual(context.key, ['2x']);
      assert.deepEqual(images, ['fixture capture 1', 'fixture capture 2', 'fixture capture 3', 'fixture capture 4']);
      if (fail) throw Error('fixture failure');
      return [{correct:false,feedback:'Revise a regra.',errorKind:'method'}];
    },
  };
  const host = createNoHintsHost(deps);
  host.register();
  const action = value => handle({}, value);
  assert.throws(() => host.eligible('p1'), /captureUnavailable/);
  captureAvailable = true;
  host.start(host.eligible('p1'));
  assert.equal(host.locked(), true);
  await action('generate');
  await assert.rejects(action('submit'), /captureMissing/);
  captureAvailable = false;
  await assert.rejects(action('capture'), /captureUnavailable/);
  assert.equal(page, 0);
  captureAvailable = true;
  await action('capture');
  assert.equal((await action('grade')).grade, undefined);
  assert.deepEqual(requests, ['questions']);
  for (let i = 0; i < 3; i++) await action('capture');
  await assert.rejects(action('capture'), /attach.max/);
  scope.session = 'second';
  assert.equal(host.locked(), false);
  assert.equal(await action('grade'), null);
  scope.session = 'first';
  assert.equal((await action('submit')).phase, 'Entregue');
  await assert.rejects(action('grade'), /fixture failure/);
  createNoHintsHost(deps).register();
  fail = false;
  const result = await action('grade');
  assert.equal(result.grade[0].errorKind, 'method');
  assert.equal(Object.hasOwn(result, 'key'), false);
  assert.deepEqual(requests, ['questions','key','grade','grade']);
});

test('restaurar em outra raiz preserva o bloqueio e o PDF da sessão da rodada', async t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-round-backup-')));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  const source = path.join(root, 'source'), target = path.join(root, 'target'), dest = path.join(root, 'snapshots');
  fs.mkdirSync(source); fs.mkdirSync(target);
  const session = createNativeConversation({runtime:source,courseId:'calc',engine:'opencode'});
  let handle;
  const hostAt = (runtime, session) => createNoHintsHost({
    registrar:{handle:(_channel, fn) => {handle = fn;}}, runtime,
    current:() => ({course:{id:'calc',name:'Cálculo',path:runtime}, session}),
    allowSender:() => true, grant:() => {}, t:key => key, language:() => 'pt-BR',
    ask:async () => ['Calcule.'],
    savePdf:async ({dir}) => {
      const file = path.join(dir, 'Simulado.pdf');
      fs.writeFileSync(file, 'fixture PDF');
      return {name:'Simulado.pdf',path:file};
    },
  });
  const host = hostAt(source, session);
  host.start({id:'p1',name:'P1'}); host.register();
  await handle({}, 'generate');
  const snapshot = await backup.backupNow({runtime:source,root:dest,reason:'manual'});
  const plan = await backup.prepareRestore({runtime:target,root:dest,snapshotId:snapshot.snapshotId});
  await backup.applyRestore({runtime:target,planId:plan.planId});
  const restored = hostAt(target, path.join(target, path.relative(source, session)));
  restored.register();
  assert.equal(restored.locked(), true);
  const view = await handle({}, 'view');
  assert.equal(view.pdf.path, path.join(target, 'Materiais da Mesa', 'Simulado.pdf'));
  assert.ok(fs.existsSync(view.pdf.path));
});
