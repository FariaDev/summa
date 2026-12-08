/* Trava do cofre real (#571): a regra era texto no AGENTS.md e um agente
   abriu o cofre do Lucas em 2026-12-07. Aqui o teste fixa a estrutura:
   automação + runtime/userData na pasta de dados real = recusa, com o caminho
   recebido em `~`; uso normal e runtime temporário seguem abrindo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {automationSignal, cofreRealRecusado} from '../src/cofre-real.mts';

const require = createRequire(import.meta.url);
const {defaultUserDataDirectory} = require('../user-data.cjs');
const {bootUserData, bootRuntime} = require('../src/boot-cofre-host.mts');

const HOME = '/Users/ana';
const REAL = path.join(HOME, 'Library', 'Application Support', 'Mesa de Estudos');
const REAL_PLATFORM = defaultUserDataDirectory({platform: process.platform, home: HOME, env: {}});
const TEMP = path.join(os.tmpdir(), 'mesa-cofre-teste');

const refusalFor = (input) => cofreRealRecusado({automation: 'DESK_TEST', home: HOME, platform: 'darwin', ...input});

test('automationSignal reconhece o DESK_TEST dos harnesses e os marcadores de agente', () => {
  assert.equal(automationSignal({}), '');
  assert.equal(automationSignal({DESK_TEST: '0'}), '', 'DESK_TEST só vale como 1');
  assert.equal(automationSignal({DESK_TEST: '1'}), 'DESK_TEST');
  assert.equal(automationSignal({SUMMA_AGENT: '1'}), 'SUMMA_AGENT');
  for (const name of ['CLAUDECODE', 'OPENCODE', 'AI_AGENT', 'AGENT']) {
    assert.equal(automationSignal({[name]: '1'}), name);
  }
  assert.equal(automationSignal({OPENCODE: '0'}), '', '0 não é marcador');
});

test('runtime real recusa e mostra o caminho recebido com ~ (#571)', () => {
  const refusal = refusalFor({runtime: path.join(REAL, 'runtime'), userData: TEMP});
  assert.equal(refusal?.kind, 'runtime');
  assert.ok(refusal.message.includes(path.join('~', 'Library', 'Application Support', 'Mesa de Estudos', 'runtime')), refusal.message);
  assert.ok(refusal.message.includes('LEARNING_DESK_RUNTIME apontando para uma pasta temporária'), refusal.message);
  assert.ok(!refusal.message.includes(HOME), 'o nome do usuário não vai para o erro');
});

test('userData real recusa mesmo com runtime temporário (#571)', () => {
  const refusal = refusalFor({runtime: path.join(TEMP, 'runtime'), userData: REAL});
  assert.equal(refusal?.kind, 'userData');
  assert.ok(refusal.message.includes('COFRE REAL EM AUTOMAÇÃO (DESK_TEST)'), refusal.message);
  assert.ok(refusal.message.includes(path.join('~', 'Library', 'Application Support', 'Mesa de Estudos')), refusal.message);
});

test('runtime exatamente na pasta de dados real também recusa (#571)', () => {
  assert.equal(refusalFor({runtime: REAL})?.kind, 'runtime');
});

test('runtime temporário abre em automação (#571)', () => {
  assert.equal(refusalFor({runtime: path.join(TEMP, 'runtime'), userData: TEMP}), null);
});

test('uso normal, sem sinal de automação, não é recusado (#571)', () => {
  assert.equal(cofreRealRecusado({automation: '', runtime: path.join(REAL, 'runtime'), userData: REAL, home: HOME, platform: 'darwin'}), null);
});

test('prefixo parecido não é o cofre real (#571)', () => {
  const sibling = path.join(HOME, 'Library', 'Application Support', 'Mesa de Estudos antiga', 'runtime');
  assert.equal(refusalFor({runtime: sibling}), null);
});

test('no Windows o caminho real casa sem diferenciar caixa (#571)', () => {
  const refusal = cofreRealRecusado({
    automation: 'DESK_TEST',
    runtime: path.join('/users/ana/appdata/roaming/mesa de estudos', 'runtime'),
    home: '/Users/ana',
    platform: 'win32',
  });
  assert.equal(refusal?.kind, 'runtime');
});

test('no Linux a referência é ~/.config/Mesa de Estudos (#571)', () => {
  const real = defaultUserDataDirectory({platform: 'linux', home: '/home/ana', env: {}});
  const refusal = cofreRealRecusado({automation: 'DESK_TEST', runtime: path.join(real, 'runtime'), home: '/home/ana', platform: 'linux'});
  assert.equal(refusal?.kind, 'runtime');
});

test('boot recusa a pasta de dados real antes do mkdir e o runtimePath do config (#571)', () => {
  const calls = [];
  const log = (line) => calls.push(line);
  const exit = (code) => calls.push(`exit:${code}`);
  assert.equal(bootUserData({envRuntime: TEMP, defaultUserData: () => REAL_PLATFORM, env: {DESK_TEST: '1'}, home: HOME, log, exit}), TEMP);
  assert.deepEqual(calls, [], 'runtime temporário não recusa');
  assert.equal(bootUserData({defaultUserData: () => REAL_PLATFORM, env: {DESK_TEST: '1'}, home: HOME, log, exit}), REAL_PLATFORM);
  assert.equal(calls.at(-1), 'exit:1');
  assert.match(calls[0], /COFRE REAL EM AUTOMAÇÃO \(DESK_TEST\)/);
  calls.length = 0;
  assert.equal(bootRuntime({config: {runtimePath: path.join(TEMP, 'runtime')}, configDir: TEMP, env: {DESK_TEST: '1'}, home: HOME, log, exit}), path.join(TEMP, 'runtime'));
  assert.deepEqual(calls, [], 'runtimePath temporário não recusa');
  assert.equal(bootRuntime({config: {runtimePath: path.join(REAL_PLATFORM, 'runtime')}, configDir: TEMP, env: {DESK_TEST: '1'}, home: HOME, log, exit}), path.join(REAL_PLATFORM, 'runtime'));
  assert.equal(calls.at(-1), 'exit:1');
});
