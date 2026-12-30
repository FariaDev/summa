// @ts-check
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const DAQUI = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT_ORIGEM = path.resolve(DAQUI, '..', 'scripts', 'build-macos-assinado.sh');
const SO_POSIX = process.platform === 'win32' ? 'requer ambiente POSIX (/bin/sh)' : false;

/** @typedef {{raiz: string, script: string, registroArgs: string, targetDir: string, fakeBin: string}} CenarioBuildMac */

/** Monta cópia isolada de build-macos-assinado.sh com fakes nomeados (sem compilar o app). @returns {CenarioBuildMac} */
function criarCenarioFakeBuildMac() {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'build-mac-bundles-'));
  const dirTauri = path.join(raiz, 'tauri');
  const dirScripts = path.join(dirTauri, 'scripts');
  const dirComum = path.join(dirTauri, 'comum');
  const dirTauriBin = path.join(dirTauri, 'node_modules', '.bin');
  const fakeBin = path.join(raiz, 'fake-bin');
  const targetDir = path.join(raiz, 'target');
  const registroArgs = path.join(raiz, 'pesado-args.txt');
  for (const dir of [dirScripts, dirComum, dirTauriBin, fakeBin, targetDir]) {
    fs.mkdirSync(dir, {recursive: true});
  }
  const script = path.join(dirScripts, 'build-macos-assinado.sh');
  fs.copyFileSync(SCRIPT_ORIGEM, script);
  fs.chmodSync(script, 0o755);

  const pesadoFake = [
    '#!/bin/sh',
    'set -eu',
    'printf "%s\\n" "$*" > "$FAKE_REGISTRO_ARGS"',
    'apos_bundles=0',
    'for arg in "$@"; do',
    '  if [ "$apos_bundles" -eq 1 ]; then',
    '    case "$arg" in',
    '      app) mkdir -p "$CARGO_TARGET_DIR/release/bundle/macos/Summa.app" ;;',
    '      dmg) mkdir -p "$CARGO_TARGET_DIR/release/bundle/dmg"; : > "$CARGO_TARGET_DIR/release/bundle/dmg/Summa.dmg" ;;',
    '    esac',
    '  fi',
    '  if [ "$arg" = "--bundles" ]; then apos_bundles=1; fi',
    'done',
    '',
  ].join('\n');
  const caminhoPesado = path.join(dirComum, 'pesado.sh');
  fs.writeFileSync(caminhoPesado, pesadoFake, 'utf8');
  fs.chmodSync(caminhoPesado, 0o755);

  const tauriFake = path.join(dirTauriBin, 'tauri');
  fs.writeFileSync(tauriFake, '#!/bin/sh\nexit 0\n', 'utf8');
  fs.chmodSync(tauriFake, 0o755);

  const fakesCli = {
    df: '#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted on\\n/dev/fake 99999999 1000 50000000 1%% /\\n"\n',
    security: '#!/bin/sh\nexit 0\n',
    uptime: '#!/bin/sh\nprintf "12:00 up 1 day\\n"\n',
  };
  for (const [nome, conteudo] of Object.entries(fakesCli)) {
    const caminho = path.join(fakeBin, nome);
    fs.writeFileSync(caminho, conteudo, 'utf8');
    fs.chmodSync(caminho, 0o755);
  }
  return {raiz, script, registroArgs, targetDir, fakeBin};
}

/** @param {CenarioBuildMac} cenario @param {string | undefined} valorBundles */
function rodarScriptFake(cenario, valorBundles) {
  /** @type {NodeJS.ProcessEnv} */
  const env = {
    PATH: `${cenario.fakeBin}:${process.env.PATH ?? ''}`,
    HOME: cenario.raiz,
    CARGO_TARGET_DIR: cenario.targetDir,
    FAKE_REGISTRO_ARGS: cenario.registroArgs,
    APPLE_SIGNING_IDENTITY: '-',
  };
  if (valorBundles !== undefined) env.SUMMA_MAC_BUNDLES = valorBundles;
  return spawnSync('sh', [cenario.script], {env, encoding: 'utf8'});
}

test('build-macos-assinado.sh usa LF e aceita apenas app, dmg ou app,dmg em SUMMA_MAC_BUNDLES', () => {
  const texto = fs.readFileSync(SCRIPT_ORIGEM, 'utf8');
  if (!SO_POSIX) {
    assert.ok(!texto.includes('\r'), 'build-macos-assinado.sh não pode conter CRLF');
  } else {
    const blob = spawnSync('git', ['show', 'HEAD:app/scripts/build-macos-assinado.sh'], {
      cwd: path.resolve(DAQUI, '..', '..'),
      encoding: 'buffer',
    });
    if (blob.status === 0) {
      assert.ok(!blob.stdout.includes(0x0d), 'build-macos-assinado.sh no HEAD não pode conter CRLF');
    }
  }
  assert.ok(texto.includes('SUMMA_MAC_BUNDLES'), 'build-macos-assinado.sh deve suportar SUMMA_MAC_BUNDLES');
  assert.ok(texto.includes('--bundles $bundles_args'), 'build-macos-assinado.sh deve repassar bundles validados');
});

test('SUMMA_MAC_BUNDLES ausente mantém padrão app + dmg', {skip: SO_POSIX}, () => {
  const cenario = criarCenarioFakeBuildMac();
  try {
    const res = rodarScriptFake(cenario, undefined);
    assert.equal(res.status, 0, res.stderr);
    const args = fs.readFileSync(cenario.registroArgs, 'utf8').trim();
    assert.match(args, /--bundles app dmg$/);
    assert.match(res.stdout, /Summa\.app/);
    assert.match(res.stdout, /Summa\.dmg/);
  } finally {
    fs.rmSync(cenario.raiz, {recursive: true, force: true});
  }
});

test('SUMMA_MAC_BUNDLES=app gera e exige apenas .app (sem .dmg)', {skip: SO_POSIX}, () => {
  const cenario = criarCenarioFakeBuildMac();
  try {
    const res = rodarScriptFake(cenario, 'app');
    assert.equal(res.status, 0, res.stderr);
    const args = fs.readFileSync(cenario.registroArgs, 'utf8').trim();
    assert.match(args, /--bundles app$/);
    assert.match(res.stdout, /Summa\.app/);
    assert.ok(!res.stdout.includes('Summa.dmg'), 'modo app não deve exigir nem listar .dmg');
    assert.ok(!fs.existsSync(path.join(cenario.targetDir, 'release', 'bundle', 'dmg')));
  } finally {
    fs.rmSync(cenario.raiz, {recursive: true, force: true});
  }
});

test('SUMMA_MAC_BUNDLES=dmg gera e exige apenas .dmg (sem .app)', {skip: SO_POSIX}, () => {
  const cenario = criarCenarioFakeBuildMac();
  try {
    const res = rodarScriptFake(cenario, 'dmg');
    assert.equal(res.status, 0, res.stderr);
    const args = fs.readFileSync(cenario.registroArgs, 'utf8').trim();
    assert.match(args, /--bundles dmg$/);
    assert.match(res.stdout, /Summa\.dmg/);
    assert.ok(!res.stdout.includes('Summa.app'), 'modo dmg não deve exigir nem listar .app');
  } finally {
    fs.rmSync(cenario.raiz, {recursive: true, force: true});
  }
});

test('SUMMA_MAC_BUNDLES=app,dmg gera e verifica .app e .dmg', {skip: SO_POSIX}, () => {
  const cenario = criarCenarioFakeBuildMac();
  try {
    const res = rodarScriptFake(cenario, 'app,dmg');
    assert.equal(res.status, 0, res.stderr);
    const args = fs.readFileSync(cenario.registroArgs, 'utf8').trim();
    assert.match(args, /--bundles app dmg$/);
    assert.match(res.stdout, /Summa\.app/);
    assert.match(res.stdout, /Summa\.dmg/);
  } finally {
    fs.rmSync(cenario.raiz, {recursive: true, force: true});
  }
});

test('SUMMA_MAC_BUNDLES inválido falha antes do build com erro claro', {skip: SO_POSIX}, () => {
  const invalidos = ['', 'msi', 'app dmg', 'dmg,app', 'app,', 'app;echo'];
  for (const invalido of invalidos) {
    const cenario = criarCenarioFakeBuildMac();
    try {
      const res = rodarScriptFake(cenario, invalido);
      assert.equal(res.status, 1, `valor inválido "${invalido}" deveria sair 1`);
      assert.match(res.stderr, /SUMMA_MAC_BUNDLES recebido/);
      assert.ok(res.stderr.includes(`'${invalido}'`), `stderr deveria incluir valor recebido "${invalido}": ${res.stderr}`);
      assert.ok(!fs.existsSync(cenario.registroArgs), `valor inválido "${invalido}" não pode chamar pesado.sh`);
    } finally {
      fs.rmSync(cenario.raiz, {recursive: true, force: true});
    }
  }
});
