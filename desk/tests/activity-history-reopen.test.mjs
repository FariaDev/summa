// Quadros abertos voltam abertos depois da recarga do histórico.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createCardReopen, openCardKey, openCardKeys, reopenCard} from '../src/activity-reopen.mjs';
import {filledScopeFields} from '../src/activity-scope-fields.mjs';

const card = (fields, item = {toolCallId: 'call_1', id: 'act-1a2b', version: 2}) => ({item, ...fields});

test('openCardKeys guarda abertos e pausados, nunca fechados nem parados', () => {
  const keys = openCardKeys([
    card({opened: true}),
    card({auto: true}, {toolCallId: 'call_2', id: 'act-2b3c', version: 1}),
    card({}, {toolCallId: 'call_3', id: 'act-3c4d', version: 1}),
    card({opened: true, stopped: true}, {toolCallId: 'call_4', id: 'act-4d5e', version: 1}),
  ]);
  assert.deepEqual([...keys], ['call_1|act-1a2b|2', 'call_2|act-2b3c|1']);
});

test('reopenCard abre o card recriado uma vez só, e só a mesma peça', () => {
  const keys = openCardKeys([card({opened: true})]);
  const outraVersao = card({}, {toolCallId: 'call_1', id: 'act-1a2b', version: 3});
  assert.equal(reopenCard(keys, outraVersao), false, 'outra versão da peça não herda o aberto');
  const recriado = card({});
  assert.equal(reopenCard(keys, recriado), true);
  assert.equal(recriado.opened, true);
  assert.equal(reopenCard(keys, card({})), false, 'a chave vale uma vez');
  assert.equal(reopenCard(openCardKeys([card({opened: true})]), card({stopped: true})), false, 'card parado não reabre');
  assert.equal(reopenCard(keys, null), false);
});

test('openCardKey tolera card sem item', () => {
  assert.equal(openCardKey({}), '||0');
});

test('createCardReopen: lembra antes da recarga e monta na hora só sem observador', () => {
  const reopen = createCardReopen();
  reopen.remember([card({opened: true})]);
  const mounted = [];
  const recriado = card({updateButtons() { this.painted = true; }});
  assert.equal(reopen.apply(recriado, ctl => mounted.push(ctl)), recriado);
  assert.deepEqual([mounted.length, recriado.opened, recriado.painted], [1, true, true]);
  reopen.remember([card({opened: true})]);
  const comObservador = card({});
  reopen.apply(comObservador, null);
  assert.equal(comObservador.opened, true, 'com observador só marca; ele monta quando o card aparece');
});

test('propriedade: só cards antes abertos ou pausados voltam e só uma vez por identidade (#344)', () => {
  for (const opened of [true, false]) {
    for (const auto of [false, true]) {
      for (const stopped of [false, true]) {
        const original = card({opened, auto, stopped});
        const {toolCallId, id, version} = original.item;
        const reopen = createCardReopen();
        reopen.remember([original]);
        const variations = [{toolCallId: 'call_2'}, {id: 'act-2b3c'}, {version: version + 1}, {}, {}];
        const rebuilt = variations.map(fields => card({opened: false}, {toolCallId, id, version, ...fields}));
        const mounted = [];
        for (const ctl of rebuilt) reopen.apply(ctl, current => mounted.push(current));
        const shouldOpen = (opened || auto) && !stopped;
        assert.deepEqual(mounted, shouldOpen ? [rebuilt[3]] : [], JSON.stringify({opened, auto, stopped}));
        assert.deepEqual(rebuilt.map(ctl => ctl.opened), [false, false, false, shouldOpen, false]);
      }
    }
  }
});

test('filledScopeFields deixa de fora vazio, null e undefined', () => {
  assert.deepEqual(filledScopeFields({conversationId: 'c1', scopeRef: '', generation: 0, courseId: null, x: undefined}), {conversationId: 'c1', generation: 0});
  assert.deepEqual(filledScopeFields(null), {});
});
