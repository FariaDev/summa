import test from 'node:test';
import assert from 'node:assert/strict';
import {createActivityFrame} from '../src/activity-frame.mjs';

/* #334: estados que chegam da peça a menos de 250ms um do outro ficam
   coalescidos em `pendingState`, e quem os aplica e marca para salvar é um
   timer. "Abrir no quadro" força o save antes (flushState); se o clique vem
   antes do timer, o último passo tinha de ir para o disco mesmo assim. */
function cardComEstadoCoalescido() {
  const salvos = [];
  const frame = createActivityFrame({
    now: () => 1000,
    desk: {activityStateSave: async request => { salvos.push(request.state.values); }},
    setError: () => {},
    host: {mounted: new Set()},
  });
  const ctl = {
    item: {id: 'peca', version: 1, hash: 'h'}, scopeRef: null,
    lastState: {passo: 9}, lastAttempt: null, dirty: false, saveInFlight: false,
    pendingState: {passo: 10}, stateCoalesceTimer: setTimeout(() => assert.fail('o timer deveria ter sido cancelado'), 1000),
  };
  return {frame, ctl, salvos};
}

test('flushState grava o estado coalescido mesmo com o anterior já salvo (#334)', async () => {
  const {frame, ctl, salvos} = cardComEstadoCoalescido();
  frame.flushState(ctl);
  await Promise.resolve();
  assert.deepEqual(salvos, [{passo: 10}], 'o passo 10 vai para o disco antes de abrir no quadro');
  assert.equal(ctl.pendingState, undefined);
  assert.equal(ctl.stateCoalesceTimer, null);
});

test('flushState sem estado novo não grava de novo', async () => {
  const {frame, ctl, salvos} = cardComEstadoCoalescido();
  clearTimeout(ctl.stateCoalesceTimer);
  ctl.stateCoalesceTimer = null;
  ctl.pendingState = undefined;
  frame.flushState(ctl);
  await Promise.resolve();
  assert.deepEqual(salvos, []);
});

test('propriedade: flush persiste o último passo coalescido, sem gravar em paralelo (#335)', async () => {
  for (const [first, middle, last] of [[1, 2, 3], [29, 28, 1], [1, 15, 1], [7, 2, 24]]) {
    const saved = [];
    const write = Promise.withResolvers();
    const frame = createActivityFrame({
      now: () => 1000, setError: () => {}, host: {mounted: new Set()},
      desk: {activityStateSave: request => {
        saved.push(request.state.values.passo);
        return saved.length === 1 ? write.promise : Promise.resolve();
      }},
    });
    const ctl = {item: {id: 'peca', version: 1, hash: 'h'}, lastAttempt: null, pendingState: {passo: first}};
    const example = JSON.stringify({first, middle, last});
    try {
      frame.flushState(ctl);
      assert.deepEqual(saved, [first], example);
      for (const passo of [middle, last]) {
        ctl.pendingState = {passo};
        frame.flushState(ctl);
        assert.deepEqual(saved, [first], example);
      }
      write.resolve();
      await write.promise;
      frame.flushState(ctl);
      await Promise.resolve();
      assert.deepEqual(saved, [first, last], example);
      frame.flushState(ctl);
      assert.deepEqual(saved, [first, last], example);
    } finally {
      write.resolve();
      clearTimeout(ctl.saveTimer);
    }
  }
});
