/* A vista do release "só OpenCode": produção e teste veem o mesmo motor;
   nenhuma chave de ambiente muda a vista. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ALL_ENGINES, ENGINE_NAMES, visibleEngines, engineVisible, defaultVisibleEngine, filterDetected} from '../visible-engines.cjs';

test('só OpenCode, com ou sem chave no ambiente', () => {
  assert.deepEqual(visibleEngines(), ['opencode']);
  assert.deepEqual(visibleEngines({testMode: true, env: {LEARNING_DESK_VISIBLE_ENGINES: 'claude,opencode'}}), ['opencode']);
  assert.equal(engineVisible('opencode'), true);
  assert.equal(engineVisible('claude'), false);
  assert.equal(defaultVisibleEngine({opencode: '/oc'}), 'opencode');
  assert.equal(defaultVisibleEngine({}), 'opencode', 'sem nenhum, OpenCode');
  assert.deepEqual(ALL_ENGINES, ['opencode']);
  assert.equal(ENGINE_NAMES.opencode, 'OpenCode');
});

test('filterDetected: zera o que não é OpenCode e preserva o resto', () => {
  const detected = {claude: '/c', opencode: '/o', opencodeOld: '1.2.3'};
  assert.deepEqual(filterDetected(detected), {claude: '', opencode: '/o', opencodeOld: '1.2.3'});
});

/* A 1.1.0 esconde o Claude, mas o `npm run setup` anunciava outro padrão. */
test('setup: a vista anuncia só o OpenCode', async () => {
  const {engineNames, defaultEngineFrom} = await import('../tutor-default-engine.cjs');
  const engines = filterDetected({claude: '/c', opencode: '/o'});
  assert.deepEqual(engineNames(engines), ['OpenCode']);
  assert.equal(defaultEngineFrom(engines), 'opencode');
  const setup = fs.readFileSync(new URL('../scripts/setup.mjs', import.meta.url), 'utf8');
  const helper = fs.readFileSync(new URL('../scripts/setup-engines.mjs', import.meta.url), 'utf8');
  assert.match(setup, /setupTutorEngines\(\{deskDir/, 'o setup usa a detecção compartilhada');
  assert.match(helper, /engines=filterDetected\(detected/, 'a vista compartilhada zera o motor oculto');
});
