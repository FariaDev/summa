import test from 'node:test';
import assert from 'node:assert/strict';
import {fakeReply} from './fake-opencode.mjs';
import {FLOWS, flowNames, flowOutcome, logErrors, parseVerifyArgs, resolveFlow, tailLines} from '../scripts/verify-flow.mts';

test('parse: fluxo, --list, --help e o -- do npm', () => {
  assert.deepEqual(parseVerifyArgs([]), {flow: '', list: false, help: false});
  assert.deepEqual(parseVerifyArgs(['--', 'chat']), {flow: 'chat', list: false, help: false});
  assert.deepEqual(parseVerifyArgs(['configuracoes', '--help']), {flow: 'configuracoes', list: false, help: true});
  assert.deepEqual(parseVerifyArgs(['--list']), {flow: '', list: true, help: false});
  assert.deepEqual(parseVerifyArgs(['-l']), {flow: '', list: true, help: false});
  assert.deepEqual(parseVerifyArgs(['--desconhecido', 'livros']), {flow: 'livros', list: false, help: false});
});

test('registro: nomes únicos, descrição e run em cada fluxo', () => {
  assert.deepEqual(flowNames(), ['primeira-abertura', 'configuracoes', 'livros', 'chat', 'modelo-recusado', 'conta-recusada', 'erro-generico', 'compactacao-falha']);
  assert.equal(new Set(flowNames()).size, FLOWS.length);
  for (const flow of FLOWS) {
    assert.match(flow.name, /^[a-z][a-z0-9-]*$/);
    assert.ok(flow.description.length > 0, `${flow.name} sem descrição`);
    assert.equal(typeof flow.run, 'function', `${flow.name} sem run`);
    if (flow.prepare) assert.equal(typeof flow.prepare, 'function', `${flow.name} com prepare inválido`);
  }
});

test('resolve: acha pelo nome e o erro cita o nome recebido e a lista aceita', () => {
  assert.equal(resolveFlow('chat').name, 'chat');
  assert.throws(
    () => resolveFlow('nao-existe'),
    (error) => {
      assert.match(error.message, /"nao-existe"/);
      assert.match(error.message, /primeira-abertura, configuracoes, livros, chat, modelo-recusado, conta-recusada, erro-generico, compactacao-falha/);
      return true;
    },
  );
  assert.throws(() => resolveFlow(''), /\(nenhum\)/);
});

test('tailLines devolve só o fim do log, inclusive sem quebra final', () => {
  assert.equal(tailLines('a\nb\nc\n', 2), 'b\nc');
  assert.equal(tailLines('a\nb', 1), 'b');
  assert.equal(tailLines('', 5), '');
});

test('fake do quiz responde JSON válido e não quebra o log', () => {
  const reply = fakeReply(JSON.stringify({section: 'Capítulo 1', text: 'trecho da seção'}));
  const card = JSON.parse(reply);
  assert.equal(card.question, 'Pergunta sintética sobre Capítulo 1');
  assert.equal(card.correctAnswer, 'Resposta certa');
  assert.equal(card.options.length, 2);
  assert.match(fakeReply('mensagem comum'), /Resposta do OpenCode falso/);
});

test('logErrors só reprova level error/fatal', () => {
  const log = [
    JSON.stringify({level: 'info', area: 'livros-quiz', msg: 'Unexpected token' }),
    JSON.stringify({level: 'error', area: 'renderer', msg: 'quebrou'}),
    'linha solta',
    JSON.stringify({level: 'fatal', msg: 'pior'}),
  ].join('\n');
  assert.equal(logErrors(log).length, 2);
  assert.equal(logErrors('{"level":"info","msg":"erro no texto"}').length, 0);
});

test('flowOutcome: log limpo é sucesso; {"level":"error"} é falha', () => {
  assert.deepEqual(flowOutcome({errors: []}), {ok: true, message: ''});
  const failed = flowOutcome({errors: ['{"level":"error","msg":"quebrou"}']});
  assert.equal(failed.ok, false);
  assert.match(failed.message, /log com erro/);
  assert.equal(flowOutcome({errors: [], failure: new Error('fluxo')}).ok, false);
  assert.equal(flowOutcome({errors: [], closeFailure: new Error('fechou')}).ok, false);
});
