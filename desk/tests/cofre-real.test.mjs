/* Trava do cofre real (#571): a regra era texto no AGENTS.md e um agente
   abriu o cofre do Lucas em 2026-12-07. Aqui o teste fixa a estrutura:
   automação + runtime/userData/vault/matéria na pasta real = recusa; uso
   normal e caminhos temporários seguem abrindo. */
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {automationSignal, cofreRealRecusado} from '../src/cofre-real.mts';

const require = createRequire(import.meta.url);
const {defaultUserDataDirectory} = require('../user-data.cjs');
const {loadBootConfig} = require('../src/desk-boot-config.mts');
const {bootUserData, bootRuntime} = require('../src/boot-cofre-host.mts');

const HOME = '/Users/ana';
const REAL_VAULT = path.join(HOME, 'Documents', 'Obsidian Vault');
const REAL_USER_DATA = defaultUserDataDirectory({platform: 'darwin', home: HOME, env: {}});
const REAL_PLATFORM = defaultUserDataDirectory({platform: process.platform, home: HOME, env: {}});
const TEMP = path.join(os.tmpdir(), 'mesa-cofre-teste');

const dirs = [];
after(() => { for (const dir of dirs) fs.rmSync(dir, {recursive: true, force: true}); });
function tempDir(tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `mesa-cofre-${tag}-`));
  dirs.push(dir);
  return dir;
}

const refusalFor = (input) => cofreRealRecusado({automation: 'DESK_TEST', home: HOME, platform: 'darwin', ...input});
const refusal = (message) => { throw new Error(message); };

test('automationSignal só reconhece os sinais explícitos e ignora os valores falsos', () => {
  assert.equal(automationSignal({}), '');
  for (const name of ['DESK_TEST', 'SUMMA_AGENT']) {
    assert.equal(automationSignal({[name]: '1'}), name);
    for (const off of ['0', 'false', 'no', 'off', '', 'FALSE']) {
      assert.equal(automationSignal({[name]: off}), '', `${name}=${JSON.stringify(off)} não liga`);
    }
  }
});

test('terminal do aluno não é automação: OPENCODE/AI_AGENT/CLAUDECODE não ligam (#571)', () => {
  assert.equal(automationSignal({OPENCODE: '1', AI_AGENT: 'opencode', CLAUDECODE: '1'}), '');
});

test('vault real recusa e mostra o caminho recebido com ~ (#571)', () => {
  const refusal = refusalFor({runtime: TEMP, userData: TEMP, vault: REAL_VAULT});
  assert.equal(refusal?.kind, 'vault');
  assert.ok(refusal.message.includes(path.join('~', 'Documents', 'Obsidian Vault')), refusal.message);
  assert.ok(refusal.message.includes('LEARNING_VAULT apontando para uma pasta temporária'), refusal.message);
  assert.ok(!refusal.message.includes(HOME), 'o nome do usuário não vai para o erro');
});

test('vault dentro do cofre real recusa (#571)', () => {
  assert.equal(refusalFor({runtime: TEMP, vault: path.join(REAL_VAULT, 'Cursos', 'Calc')})?.kind, 'vault');
});

test('runtime ou config.runtimePath dentro do cofre real recusa (#571)', () => {
  const refusal = refusalFor({runtime: path.join(REAL_VAULT, 'runtime'), userData: TEMP});
  assert.equal(refusal?.kind, 'runtime');
  assert.ok(refusal.message.includes('cai no cofre real'), refusal.message);
  assert.ok(refusal.message.includes('LEARNING_DESK_RUNTIME apontando para uma pasta temporária'), refusal.message);
});

test('matéria dentro do cofre real recusa antes do mergeCourses (#571)', () => {
  const refusal = refusalFor({runtime: TEMP, vault: TEMP, coursePaths: [path.join(REAL_VAULT, 'Courses', 'Calc')]});
  assert.equal(refusal?.kind, 'vault');
  assert.match(refusal.message, /vault recebido .*Obsidian Vault/);
});

test('vault ou matéria dentro da pasta de dados real recusa (#665-4)', () => {
  const insideData = (...parts) => path.join(REAL_USER_DATA, ...parts);
  for (const vault of [REAL_USER_DATA, insideData('vault'), insideData('backup')]) {
    const refusal = refusalFor({runtime: TEMP, userData: TEMP, vault});
    assert.equal(refusal?.kind, 'vault', vault);
    assert.ok(refusal.message.includes('pasta de dados do usuário'), refusal.message);
  }
  const course = refusalFor({runtime: TEMP, userData: TEMP, vault: TEMP, coursePaths: [insideData('vault', 'Courses', 'Calc')]});
  assert.equal(course?.kind, 'vault');
  assert.ok(course.message.includes('pasta de dados do usuário'), course.message);
});

test('runtime real recusa no caminho que o boot usa (#571)', () => {
  const refusal = refusalFor({runtime: path.join(REAL_USER_DATA, 'runtime'), userData: REAL_USER_DATA});
  assert.equal(refusal?.kind, 'runtime');
  assert.ok(refusal.message.includes(path.join('~', 'Library', 'Application Support', 'Mesa de Estudos', 'runtime')), refusal.message);
  assert.ok(refusal.message.includes('LEARNING_DESK_RUNTIME apontando para uma pasta temporária'), refusal.message);
});

test('userData real recusa quando o config aponta um runtime temporário (#571)', () => {
  const refusal = refusalFor({runtime: path.join(TEMP, 'runtime'), userData: REAL_USER_DATA});
  assert.equal(refusal?.kind, 'userData');
  assert.match(refusal.message, /COFRE REAL EM AUTOMAÇÃO \(DESK_TEST\)/);
});

test('caminhos temporários abrem em automação (#571)', () => {
  assert.equal(refusalFor({runtime: path.join(TEMP, 'runtime'), userData: TEMP, vault: TEMP, coursePaths: [path.join(TEMP, 'curso')]}), null);
});

test('uso normal, sem sinal de automação, não é recusado (#571)', () => {
  assert.equal(cofreRealRecusado({automation: '', runtime: path.join(REAL_USER_DATA, 'runtime'), userData: REAL_USER_DATA, vault: REAL_VAULT, home: HOME, platform: 'darwin'}), null);
});

test('prefixo parecido não é o cofre real (#571)', () => {
  const sibling = path.join(HOME, 'Documents', 'Obsidian Vault antigo');
  assert.equal(refusalFor({runtime: TEMP, vault: sibling}), null);
});

test('XDG_CONFIG_HOME e APPDATA redirecionados definem a pasta real (#571)', () => {
  const xdg = tempDir('xdg');
  const xdgRefusal = cofreRealRecusado({automation: 'DESK_TEST', runtime: path.join(xdg, 'Mesa de Estudos', 'runtime'), home: HOME, platform: 'linux', env: {XDG_CONFIG_HOME: xdg}});
  assert.equal(xdgRefusal?.kind, 'runtime');
  const roaming = tempDir('appdata');
  const roamingRefusal = cofreRealRecusado({automation: 'DESK_TEST', runtime: path.join(roaming, 'Mesa de Estudos', 'runtime'), home: HOME, platform: 'win32', env: {APPDATA: roaming}});
  assert.equal(roamingRefusal?.kind, 'runtime');
});

test('appData efetivo do Electron vence o ambiente (#571)', () => {
  const appData = tempDir('appdata-efetivo');
  const xdg = tempDir('xdg-outro');
  const refusal = cofreRealRecusado({automation: 'DESK_TEST', runtime: path.join(appData, 'Mesa de Estudos', 'runtime'), home: HOME, platform: 'linux', env: {XDG_CONFIG_HOME: xdg}, appData});
  assert.equal(refusal?.kind, 'runtime');
  assert.equal(cofreRealRecusado({automation: 'DESK_TEST', runtime: path.join(xdg, 'Mesa de Estudos', 'runtime'), home: HOME, platform: 'linux', env: {XDG_CONFIG_HOME: xdg}, appData}), null);
});

test('symlink para o cofre real é resolvido no ancestral existente (#571)', () => {
  const root = tempDir('link');
  const fakeHome = path.join(root, 'home');
  fs.mkdirSync(path.join(fakeHome, 'Documents', 'Obsidian Vault'), {recursive: true});
  const link = path.join(root, 'atalho');
  fs.symlinkSync(fakeHome, link, process.platform === 'win32' ? 'junction' : 'dir');
  const refusal = cofreRealRecusado({automation: 'DESK_TEST', vault: path.join(link, 'Documents', 'Obsidian Vault'), home: fakeHome, platform: process.platform});
  assert.equal(refusal?.kind, 'vault');
});

test('no darwin e no Windows a caixa não diferencia o cofre real (#571)', () => {
  for (const platform of ['darwin', 'win32']) {
    const home = platform === 'win32' ? '/Users/ana' : HOME;
    const lower = path.join(home, 'documents', 'obsidian vault').toLowerCase();
    const refusal = cofreRealRecusado({automation: 'DESK_TEST', vault: lower, home, platform});
    assert.equal(refusal?.kind, 'vault', platform);
  }
  if (process.platform !== 'win32') assert.equal(cofreRealRecusado({automation: 'DESK_TEST', vault: path.join('/home/ana', 'documents', 'obsidian vault'), home: '/home/ana', platform: 'linux'}), null, 'Linux diferencia caixa');
});

test('seed sem LEARNING_VAULT recusa antes de ler o cofre do HOME fake (#571)', () => {
  const root = tempDir('seed');
  const fakeHome = path.join(root, 'home');
  const vault = path.join(fakeHome, 'Documents', 'Obsidian Vault');
  fs.mkdirSync(path.join(vault, 'Courses', 'Calculo'), {recursive: true});
  fs.writeFileSync(path.join(vault, 'Courses', 'Calculo', 'TUTOR.md'), '# segredo\n');
  const configFile = path.join(root, 'config.json');
  let message = '';
  assert.throws(
    () => loadBootConfig({configFile, env: {DESK_TEST: '1'}, persist: true, home: fakeHome, refusal: (text) => { message = text; refusal(text); }}),
    /sem config e sem LEARNING_VAULT/,
  );
  assert.match(message, /LEARNING_VAULT apontando para uma pasta temporária/);
  assert.equal(fs.existsSync(configFile), false, 'o seed não grava config quando o cofre real está no caminho');
});

test('loadBootConfig aceita LEARNING_VAULT temporário e não descobre matérias (#571)', () => {
  const root = tempDir('vault-temp');
  const vault = path.join(root, 'vault');
  fs.mkdirSync(path.join(vault, 'Courses', 'Calc'), {recursive: true});
  const config = loadBootConfig({configFile: path.join(root, 'config.json'), env: {DESK_TEST: '1', LEARNING_VAULT: vault}, persist: false, home: path.join(root, 'home'), refusal});
  assert.equal(config.vaultPath, vault);
  assert.deepEqual(config.courses, [], 'o boot não chama discoverCourses no vault temporário');
});

test('loadBootConfig recusa config apontando para o cofre real (#571)', () => {
  const root = tempDir('config-real');
  const fakeHome = path.join(root, 'home');
  const vault = path.join(fakeHome, 'Documents', 'Obsidian Vault');
  fs.mkdirSync(path.join(vault, 'Courses'), {recursive: true});
  const configFile = path.join(root, 'config.json');
  fs.writeFileSync(configFile, JSON.stringify({vaultPath: vault, courses: []}));
  assert.throws(
    () => loadBootConfig({configFile, env: {DESK_TEST: '1'}, persist: false, home: fakeHome, refusal}),
    /vault recebido .*Obsidian Vault/,
  );
});

test('loadBootConfig recusa matéria do cofre real mesmo com vault temporário (#571)', () => {
  const root = tempDir('course-real');
  const fakeHome = path.join(root, 'home');
  const vault = path.join(fakeHome, 'Documents', 'Obsidian Vault');
  const course = path.join(vault, 'Courses', 'Calc');
  fs.mkdirSync(course, {recursive: true});
  const configFile = path.join(root, 'config.json');
  fs.writeFileSync(configFile, JSON.stringify({vaultPath: path.join(root, 'vault-temp'), courses: [{id: 'calc', name: 'Calc', path: course}]}));
  assert.throws(
    () => loadBootConfig({configFile, env: {DESK_TEST: '1'}, persist: false, home: fakeHome, refusal}),
    /vault recebido .*Courses[\\/]Calc/,
  );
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
  calls.length = 0;
  assert.equal(bootRuntime({config: {vaultPath: REAL_VAULT}, configDir: TEMP, env: {DESK_TEST: '1'}, home: HOME, log, exit}), path.join(TEMP, 'runtime'));
  assert.equal(calls.at(-1), 'exit:1');
  assert.match(calls[0], /vault recebido .*Obsidian Vault/);
});

test('bootUserData usa o appData do Electron e bootRuntime recusa runtime no cofre (#571)', () => {
  const calls = [];
  const log = (line) => calls.push(line);
  const exit = (code) => calls.push(`exit:${code}`);
  const appData = tempDir('appdata-boot');
  const userData = path.join(appData, 'Mesa de Estudos');
  assert.equal(bootUserData({defaultUserData: () => userData, env: {SUMMA_AGENT: '1'}, home: HOME, appData: () => appData, log, exit}).endsWith('Mesa de Estudos'), true);
  assert.equal(calls.at(-1), 'exit:1');
  calls.length = 0;
  assert.equal(bootRuntime({config: {runtimePath: path.join(REAL_VAULT, 'runtime')}, configDir: TEMP, env: {DESK_TEST: '1'}, home: HOME, log, exit}), path.join(REAL_VAULT, 'runtime'));
  assert.equal(calls.at(-1), 'exit:1');
  assert.match(calls[0], /runtime recebido .*Obsidian Vault.*cai no cofre real/);
});
