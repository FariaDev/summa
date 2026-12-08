/* O app real recusa o cofre real sob automação (#571). A regressão de 2026-12-07
   foi um agente abrindo o app sem `LEARNING_DESK_RUNTIME` e capturando o cofre do
   Lucas; este teste sobe o main de verdade com um runtime DENTRO da pasta de dados
   real e exige a saída 1 com a mensagem. O HOME/USERPROFILE do processo é
   temporário: se a trava falhar, o app criaria só uma subpasta única de teste,
   nunca o config.json nem o vault real.

   O segundo cenário prova o caminho normal da automação: runtime temporário
   (o dos harnesses) continua abrindo a janela. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {DESK, deskEnv, launchDesk, newRuntime} from './helpers.mjs';
import {closeApp} from './proc-tree.mjs';

const require = createRequire(import.meta.url);
const {defaultUserDataDirectory} = require('../user-data.cjs');
const electronPath = process.env.DESK_ELECTRON_BIN || require('electron');

/* A casa real: no Windows, HOMEDRIVE/HOMEPATH não são trocados pelo deskEnv. */
const home = process.platform === 'win32' && process.env.HOMEDRIVE && process.env.HOMEPATH
  ? path.win32.join(process.env.HOMEDRIVE, process.env.HOMEPATH)
  : os.userInfo().homedir;
const realUserData = defaultUserDataDirectory({platform: process.platform, home, env: {}});
const target = path.join(realUserData, `.trava-cofre-teste-${process.pid}`);
const scratch = newRuntime('cofre-real-recusa');

try {
  const run = spawnSync(electronPath, [path.join(DESK, 'main.cjs')], {
    cwd: DESK,
    env: deskEnv(scratch, {LEARNING_DESK_RUNTIME: target}),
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
  assert.ok(line.includes('LEARNING_DESK_RUNTIME apontando para uma pasta temporária'), line);
  assert.ok(!line.includes(home), 'o nome do usuário não pode aparecer no erro');
} finally {
  fs.rmSync(target, {recursive: true, force: true});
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
console.log('COFRE REAL UI PASSED: recusa o runtime real em automação e abre com runtime temporário.');
