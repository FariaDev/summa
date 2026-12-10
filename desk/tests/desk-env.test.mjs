/* O ambiente compartilhado dos testes de janela não pode alcançar o OpenCode
   real nem os XDG/AppData da pessoa: o `serve` lê `auth.json`, sessões e cache
   desses caminhos (#531; a corrida da primeira subida é a #538). Este teste é
   só Node — sem Electron — e falha se um diretório escapar do runtime. */
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import {PassThrough} from 'node:stream';
import {comPrazo,deskEnv,installHarnessWatchdog,resourceSnapshot,teeElectronStdio} from './helpers.mjs';

const RUNTIME = path.join(os.tmpdir(), 'summa-desk-env-teste');
const DIRETORIOS = [
  ['HOME', []],
  ['USERPROFILE', []],
  ['XDG_CONFIG_HOME', ['.config']],
  ['XDG_DATA_HOME', ['.local', 'share']],
  ['XDG_STATE_HOME', ['.local', 'state']],
  ['XDG_CACHE_HOME', ['.cache']],
  ['APPDATA', ['AppData', 'Roaming']],
  ['LOCALAPPDATA', ['AppData', 'Local']],
];
const CONFIG_DO_OPENCODE = [
  'OPENCODE_CONFIG',
  'OPENCODE_CONFIG_CONTENT',
  'OPENCODE_CONFIG_DIR',
  'OPENCODE_PERMISSION',
  'OPENCODE_CLI_CONFIG_CONTENT',
];

test('deskEnv deixa XDG e AppData dentro do runtime', () => {
  const env = deskEnv(RUNTIME, {}, false);
  for (const [nome, partes] of DIRETORIOS) {
    assert.equal(path.resolve(env[nome]), path.resolve(RUNTIME, ...partes), `${nome} dentro do runtime`);
  }
});

/* #821: a cauda do main e o prazo da subida são o arnês que transforma a
   trava muda em falha nomeada. Fakes mínimos: streams de mentira com nome. */
test('teeElectronStdio grava stdout/stderr do app fake até o teto (#821)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-tee-'));
  try {
    const file = path.join(dir, 'electron-stdio.log');
    const stdout = new PassThrough(), stderr = new PassThrough();
    teeElectronStdio({process: () => ({pid: 424242, stdout, stderr})}, file, {maxBytes: 26});
    stdout.write('linha stdout\n');
    stderr.write('linha stderr\n');
    stdout.write('depois do teto\n');
    await new Promise((resolve) => setTimeout(resolve, 50));
    const text = fs.readFileSync(file, 'utf8');
    assert.match(text, /electron-main pid=424242 start=/, 'o cabeçalho registra o pid do main para o corredor achar órfãos (#821)');
    assert.match(text, /linha stdout/);
    assert.match(text, /linha stderr/);
    assert.doesNotMatch(text, /depois do teto/, 'para no teto de bytes');
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('teeElectronStdio sem arquivo nem processo é silêncio, não erro (#821)', () => {
  teeElectronStdio(null, '');
  teeElectronStdio({process: () => { throw Error('sem processo'); }}, '/tmp/nao-importa.log');
});

/* #821 rodada 2: o retrato de fora mostrou handles sem nome; o de dentro
   (`getActiveResourcesInfo`) nomeia quem segura o loop depois do PASS. */
test('resourceSnapshot nomeia os recursos vivos do processo (#821)', () => {
  const timer = setTimeout(() => {}, 60000);
  try {
    const lines = resourceSnapshot();
    assert.ok(lines.some((line) => line.includes('recursos por tipo')), lines.join('\n'));
    assert.ok(lines.some((line) => line.includes('Timeout')), lines.join('\n'));
  } finally { clearTimeout(timer); }
});

test('watchdog despeja no silêncio e sai com o código 86 nomeado (#821)', async () => {
  const lines = [];
  let exitCode = null;
  const stop = installHarnessWatchdog({
    dumpMs: 30, exitMs: 90, intervalMs: 10,
    log: (...args) => lines.push(args.join(' ')),
    exit: (code) => { exitCode = code; },
  });
  try {
    await new Promise((resolve) => setTimeout(resolve, 350));
    assert.equal(exitCode, 86, 'silêncio além do teto sai com o código nomeado, sem esperar o corredor');
    assert.ok(lines.some((line) => line.includes('recursos por tipo')), lines.join('\n'));
    assert.ok(lines.some((line) => line.includes('código 86')), lines.join('\n'));
    assert.ok(lines.some((line) => line.includes('handles por tipo')), lines.join('\n'));
  } finally { stop(); }
});

test('comPrazo resolve quem chega a tempo e nomeia quem estoura (#821)', async () => {
  assert.equal(await comPrazo(Promise.resolve(42), {timeoutMs: 1000}), 42);
  await assert.rejects(comPrazo(new Promise(() => {}), {timeoutMs: 30, mensagem: 'a subida não terminou em 60 s'}), /a subida não terminou em 60 s/);
  await assert.rejects(comPrazo(Promise.reject(Error('driver caiu')), {timeoutMs: 1000}), /driver caiu/, 'o erro original passa direto');
});

test('deskEnv apaga a config do OpenCode que viesse do ambiente ou do extra', () => {
  const extra = Object.fromEntries(CONFIG_DO_OPENCODE.map((nome) => [nome, `/real/${nome.toLowerCase()}`]));
  const env = deskEnv(RUNTIME, extra, false);
  for (const nome of CONFIG_DO_OPENCODE) {
    assert.equal(env[nome], undefined, `${nome} não passa para o filho`);
  }
});
