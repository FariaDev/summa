/* O app real recusa o cofre real sob automação (#571). A regressão de 2026-12-07
   foi um agente abrindo o app sem `LEARNING_DESK_RUNTIME` e capturando o cofre do
   Lucas; este teste sobe o main de verdade com runtime, userData e vault DENTRO
   das pastas reais e exige a saída 1 com a mensagem. O HOME/USERPROFILE do
   processo é temporário e os alvos são caminhos únicos que não existem: se a
   trava falhar, o app não lê o config.json nem o conteúdo do cofre real.

   Os outros cenários provam o caminho normal: runtime temporário continua
   abrindo a janela e um launch sem marcador nenhum (HOME temporário) abre. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {_electron as electron} from '@playwright/test';
import {DESK, deskEnv, launchDesk, newRuntime} from './helpers.mjs';
import {closeApp} from './proc-tree.mjs';

const require = createRequire(import.meta.url);
const {defaultUserDataDirectory} = require('../user-data.cjs');
const electronPath = process.env.DESK_ELECTRON_BIN || require('electron');

/* A casa real: no Windows, HOMEDRIVE/HOMEPATH não são trocados pelo deskEnv. */
const home = process.platform === 'win32' && process.env.HOMEDRIVE && process.env.HOMEPATH
  ? path.win32.join(process.env.HOMEDRIVE, process.env.HOMEPATH)
  : os.userInfo().homedir;
const realUserData = defaultUserDataDirectory({platform: process.platform, home, env: process.env});
const realVault = path.join(home, 'Documents', 'Obsidian Vault');

function refused(env, extraNeedle) {
  const run = spawnSync(electronPath, [path.join(DESK, 'main.cjs')], {
    cwd: DESK,
    env,
    encoding: 'utf8',
    timeout: 60000,
    killSignal: 'SIGKILL',
    maxBuffer: 16 * 1024 * 1024,
  });
  const output = `${run.stdout || ''}${run.stderr || ''}`;
  const line = output.split('\n').find((text) => text.includes('COFRE REAL EM AUTOMAÇÃO')) || '';
  if (line) console.log(line);
  assert.equal(run.status, 1, `o app devia recusar e sair com 1; saiu ${run.status}\n${output.slice(-4000)}`);
  assert.ok(line, `sem a linha da recusa:\n${output.slice(-4000)}`);
  assert.ok(line.includes(extraNeedle), line);
  assert.ok(!line.includes(home), 'o nome do usuário não pode aparecer no erro');
  return line;
}

const runtimeTarget = path.join(realUserData, `.trava-cofre-teste-${process.pid}`);
const scratch = newRuntime('cofre-real-recusa');
try {
  const line = refused(deskEnv(scratch, {LEARNING_DESK_RUNTIME: runtimeTarget, APPDATA: process.env.APPDATA, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME}), 'LEARNING_DESK_RUNTIME apontando para uma pasta temporária');
  assert.match(line, /runtime recebido/);
} finally {
  fs.rmSync(runtimeTarget, {recursive: true, force: true});
}

const vaultTarget = path.join(realVault, `.trava-cofre-teste-${process.pid}`);
const scratchVault = newRuntime('cofre-real-vault');
try {
  const env = deskEnv(scratchVault);
  delete env.DESK_TEST;
  env.SUMMA_AGENT = '1';
  env.LEARNING_VAULT = vaultTarget;
  const line = refused(env, 'LEARNING_VAULT apontando para uma pasta temporária');
  assert.match(line, /vault recebido/);
} finally {
  fs.rmSync(vaultTarget, {recursive: true, force: true});
}

const runtime = newRuntime('cofre-real-abre');
const app = await launchDesk({runtime});
try {
  await app.firstWindow();
  const userData = await app.evaluate(({app}) => app.getPath('userData'));
  assert.equal(userData, path.join(runtime, 'electron'), 'runtime temporário continua sendo o userData');
} finally {
  await closeApp(app);
}

const plainRuntime = newRuntime('cofre-real-sem-marcador');
const plainEnv = deskEnv(plainRuntime);
for (const name of ['DESK_TEST', 'SUMMA_AGENT']) delete plainEnv[name];
/* O aluno que abre a Mesa pelo terminal do OpenCode/Claude herda estes
   marcadores; sem os nossos sinais, o app precisa abrir normalmente. */
plainEnv.OPENCODE = '1';
plainEnv.AI_AGENT = 'opencode';
plainEnv.CLAUDECODE = '1';
delete plainEnv.LEARNING_VAULT;
const plain = await electron.launch({args: [path.join(DESK, 'main.cjs')], cwd: DESK, env: plainEnv});
try {
  await plain.firstWindow();
  const userData = await plain.evaluate(({app}) => app.getPath('userData'));
  assert.equal(userData, path.join(plainRuntime, 'electron'), 'sem marcador, o uso normal abre com o runtime temporário');
} finally {
  await closeApp(plain);
}
console.log('COFRE REAL UI PASSED: recusa runtime e vault reais; abre com runtime temporário e com marcadores de terminal sem os sinais nossos.');
