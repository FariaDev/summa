import test from 'node:test';
import assert from 'node:assert/strict';
import {FLOWS, flowNames, parseVerifyArgs, resolveFlow, tailLines} from '../scripts/verify-flow.mts';

test('parse: fluxo, --list, --help e o -- do npm', () => {
  assert.deepEqual(parseVerifyArgs([]), {flow: '', list: false, help: false});
  assert.deepEqual(parseVerifyArgs(['--', 'chat']), {flow: 'chat', list: false, help: false});
  assert.deepEqual(parseVerifyArgs(['configuracoes', '--help']), {flow: 'configuracoes', list: false, help: true});
  assert.deepEqual(parseVerifyArgs(['--list']), {flow: '', list: true, help: false});
  assert.deepEqual(parseVerifyArgs(['-l']), {flow: '', list: true, help: false});
  assert.deepEqual(parseVerifyArgs(['--desconhecido', 'livros']), {flow: 'livros', list: false, help: false});
});

test('registro: nomes únicos, descrição e run em cada fluxo', () => {
  assert.deepEqual(flowNames(), ['configuracoes', 'livros', 'chat']);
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
      assert.match(error.message, /configuracoes, livros, chat/);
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
