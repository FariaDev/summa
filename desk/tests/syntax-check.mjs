import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {fork, spawnSync} from 'node:child_process';
import {stripTypeScriptTypes} from 'node:module';
import {fileURLToPath} from 'node:url';
import {chooseSyntaxCheckJobs} from '../scripts/syntax-check-jobs.mts';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const WORKER_FLAG = '--syntax-check-worker';

/* Parse em processo, sem um `node --check` por arquivo: o custo era subir 1,5 mil
   processos Node (em 8 paralelos, ~30s de pico de load em cada push; em agente,
   o teto cai para núcleos/4 em syntax-check-jobs.mts). Cada arquivo é só
   compilado (vm.Script no .cjs, SourceTextModule no .mjs) — nada executa. O .mts
   passa por stripTypeScriptTypes antes, como no loader real; diverge do
   `node --check` só num .mts sem sintaxe ESM, que ele tratava como CJS e
   rejeitava as anotações de tipo. */
function parseSyntax(file, code) {
  if (file.endsWith('.cjs')) {
    try {
      new vm.Script(code, {filename: file});
    } catch (error) {
      if (!/Illegal return statement/.test(error.message)) throw error;
      // O loader embrulha o .cjs e aceita `return` no topo; o Script puro não.
      new vm.Script(`(function(){\n${code.replace(/^#!.*(?:\r?\n|$)/, '\n')}\n})`, {filename: file});
    }
    return;
  }
  const source = file.endsWith('.mts') ? stripTypeScriptTypes(code, {sourceUrl: file}) : code;
  new vm.SourceTextModule(source, {identifier: file});
}

function checkOne(file) {
  let code;
  try {
    code = fs.readFileSync(file, 'utf8');
  } catch (error) {
    return {file, err: String(error.stack || error).trim()};
  }
  try {
    parseSyntax(file, code);
    return null;
  } catch (error) {
    return {file, err: String(error.stack || error).trim()};
  }
}

function collectSyntaxCheckFiles() {
  const files = [];
  for (const dir of [root, path.join(root, 'src', 'agents'), path.join(root, 'src', 'materials'), path.join(root, 'src'), path.join(root, 'tests'), path.join(root, 'tests', 'fixtures')]) {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
      if (!entry.isFile() || !/\.(cjs|mjs|mts)$/.test(entry.name)) continue;
      files.push(path.join(dir, entry.name));
    }
  }
  return files;
}

/* `vm.SourceTextModule` (parse de ESM sem executar) exige --experimental-vm-modules;
   sem a flag o próprio processo se relança uma vez com ela, para o `node
   tests/syntax-check.mjs` direto continuar funcionando. `--no-warnings` cala os
   avisos experimentais dessas duas APIs, que poluiriam a saída do portão. */
function ensureVmModules() {
  if (typeof vm.SourceTextModule === 'function') return;
  if (process.env.SUMMA_SYNTAX_CHECK_REEXEC === '1') {
    console.error('check: vm.SourceTextModule indisponível mesmo com --experimental-vm-modules (Node ≥ 22.18?).');
    process.exit(1);
  }
  const child = spawnSync(
    process.execPath,
    ['--experimental-vm-modules', '--no-warnings', fileURLToPath(import.meta.url), ...process.argv.slice(2)],
    {stdio: 'inherit', env: {...process.env, SUMMA_SYNTAX_CHECK_REEXEC: '1'}},
  );
  process.exit(child.status ?? 1);
}

function runWorkers(files, jobs) {
  const failures = [];
  const sliceSize = Math.ceil(files.length / jobs);
  const selfPath = fileURLToPath(import.meta.url);
  const workers = Array.from({length: jobs}, (_, index) => new Promise((resolve, reject) => {
    const child = fork(selfPath, [WORKER_FLAG], {execArgv: ['--experimental-vm-modules', '--no-warnings']});
    let replied = false;
    child.once('message', (message) => {
      replied = true;
      failures.push(...message.failures);
      resolve();
    });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (replied) return;
      reject(new Error(code === 0
        ? `check: worker ${index} saiu sem responder.`
        : `check: worker ${index} saiu com código ${code}${signal ? ` (${signal})` : ''}.`));
    });
    child.send({files: files.slice(index * sliceSize, (index + 1) * sliceSize)});
  }));
  return Promise.all(workers).then(() => failures);
}

async function workerMain() {
  if (typeof process.send !== 'function') {
    console.error('check: worker sem canal IPC (rode pelo syntax-check.mjs, não direto).');
    process.exit(1);
  }
  const message = await new Promise((resolve) => process.once('message', resolve));
  const failures = [];
  for (const file of message.files) {
    const failure = checkOne(file);
    if (failure) failures.push(failure);
  }
  process.send({failures});
}

function reportFailures(failures, fileCount) {
  for (const failure of failures.sort((a, b) => a.file.localeCompare(b.file))) {
    console.error(`${path.relative(root, failure.file)}: ${failure.err}`);
  }
  if (failures.length) {
    console.error(`check: ${failures.length} arquivo(s) com erro de sintaxe.`);
    process.exit(1);
  }
  console.log(`check: sintaxe ok em ${fileCount} arquivos.`);
}

if (process.argv[2] === WORKER_FLAG) {
  await workerMain();
} else {
  ensureVmModules();
  const files = collectSyntaxCheckFiles();
  let jobs;
  try {
    jobs = chooseSyntaxCheckJobs({env: process.env, availableParallelism: os.availableParallelism(), fileCount: files.length});
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  const failures = jobs <= 1
    ? files.flatMap((file) => {
        const failure = checkOne(file);
        return failure ? [failure] : [];
      })
    : await runWorkers(files, jobs).catch((error) => {
        console.error(error.message);
        process.exit(1);
      });
  reportFailures(failures, files.length);
}
