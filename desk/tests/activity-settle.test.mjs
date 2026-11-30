import test from 'node:test';
import assert from 'node:assert/strict';
import {settleActivityState} from '../src/activity-settle.mjs';

/* Card falso: o save leva `rounds` esperas para voltar do host. */
function fakeSavingCard(rounds) {
  const ctl = {dirty: true, saveInFlight: false, saves: 0, left: rounds};
  const flush = card => {
    if (card.saveInFlight || !card.dirty) return;
    card.dirty = false; card.saveInFlight = true; card.saves++;
  };
  const sleep = async () => { if (ctl.saveInFlight && --ctl.left <= 0) ctl.saveInFlight = false; };
  return {ctl, flush, sleep};
}

test('settleActivityState salva o pendente e espera o save em voo', async () => {
  const {ctl, flush, sleep} = fakeSavingCard(3);
  assert.equal(await settleActivityState(ctl, flush, {sleep}), true);
  assert.equal(ctl.saves, 1);
  assert.equal(ctl.saveInFlight, false);
});

test('settleActivityState sem nada pendente volta na hora', async () => {
  const {ctl, flush, sleep} = fakeSavingCard(0);
  ctl.dirty = false;
  assert.equal(await settleActivityState(ctl, flush, {sleep: async () => assert.fail('não espera')}), true);
  assert.equal(ctl.saves, 0);
  void sleep;
});

test('settleActivityState desiste no limite quando o host não responde', async () => {
  const {ctl, flush, sleep} = fakeSavingCard(Infinity);
  assert.equal(await settleActivityState(ctl, flush, {sleep, limitMs: 200}), false);
  assert.equal(ctl.saveInFlight, true);
});
