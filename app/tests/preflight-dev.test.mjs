// @ts-check
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {
  DISCO_MINIMO_MAC_KIB,
  executarPreflight,
  formatarPreflight,
  lerArgumentosPreflight,
  lerDiscoLivreKib,
  listarProcessosSummaOpencode,
  verificarDiscoLivre,
  verificarNodeModulesAninhado,
} from '../scripts/preflight-dev.mjs';

const DIR_TESTE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(DIR_TESTE, '../scripts/preflight-dev.mjs');

function criarDirTemp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'summa-preflight-'));
}

test('lerArgumentosPreflight valida flags conhecidas e --raiz', () => {
  const ok = lerArgumentosPreflight(['--so-guarda-node-modules', '--exigir-disco-mac', '--processos', '--json', '--raiz', '.']);
  assert.equal(ok.soGuardaNodeModules, true);
  assert.equal(ok.exigirDiscoMac, true);
  assert.equal(ok.processos, true);
  assert.equal(ok.json, true);
  assert.equal(ok.raiz, path.resolve('.'));
  assert.throws(() => lerArgumentosPreflight(['--raiz']), /--raiz sem valor/);
  assert.throws(() => lerArgumentosPreflight(['--desconhecida']), /flag desconhecida/);
});

test('regressão node_modules/node_modules: detecta symlink (inclusive quebrado) e diretório sem apagar', () => {
  const raiz = criarDirTemp();
  try {
    assert.equal(verificarNodeModulesAninhado(raiz).ok, true);

    const nm = path.join(raiz, 'node_modules');
    fs.mkdirSync(nm);
    assert.equal(verificarNodeModulesAninhado(raiz).ok, true);

    const aninhado = path.join(nm, 'node_modules');
    fs.mkdirSync(aninhado);
    const resDir = verificarNodeModulesAninhado(raiz);
    assert.equal(resDir.ok, false);
    assert.equal(resDir.tipo, 'diretorio');
    assert.match(resDir.mensagem ?? '', /rm -rf/);
    assert.equal(fs.existsSync(aninhado), true, 'nunca apaga automaticamente');
    fs.rmSync(aninhado, {recursive: true});

    if (process.platform !== 'win32') {
      const alvoInexistente = path.join(raiz, 'alvo-inexistente');
      fs.symlinkSync(alvoInexistente, aninhado);
      const cli = spawnSync(process.execPath, [SCRIPT, '--so-guarda-node-modules', '--raiz', raiz], {encoding: 'utf8'});
      assert.equal(cli.status, 1);
      assert.match(cli.stderr, /symlink/);
      assert.match(cli.stderr, /unlink/);
      assert.equal(fs.lstatSync(aninhado).isSymbolicLink(), true, 'symlink preservado (read-only)');
    }
  } finally {
    fs.rmSync(raiz, {recursive: true, force: true});
  }
});

test('verificarDiscoLivre e lerDiscoLivreKib respeitam o piso macOS 24414063 KiB', () => {
  const dfFake = () => ({
    status: 0,
    stdout: 'Filesystem 1024-blocks Used Available Capacity Mounted on\r\n/dev/disk3s1 100 50 24414062 50% /\r\n',
    stderr: '',
  });
  assert.equal(lerDiscoLivreKib('/', dfFake, 'darwin'), 24414062);
  assert.equal(lerDiscoLivreKib('/', dfFake, 'win32'), null);

  const aviso = verificarDiscoLivre('/', {exigir: false, lerKib: () => DISCO_MINIMO_MAC_KIB - 1, plataforma: 'darwin'});
  assert.equal(aviso.ok, true);
  assert.equal(aviso.abaixoDoPiso, true);

  const erro = verificarDiscoLivre('/', {exigir: true, lerKib: () => DISCO_MINIMO_MAC_KIB - 1, plataforma: 'darwin'});
  assert.equal(erro.ok, false);

  const ok = verificarDiscoLivre('/', {exigir: true, lerKib: () => DISCO_MINIMO_MAC_KIB, plataforma: 'darwin'});
  assert.equal(ok.ok, true);
  assert.equal(ok.abaixoDoPiso, false);
});

test('listarProcessosSummaOpencode e formatarPreflight são somente leitura', () => {
  const psFake = () => ({
    status: 0,
    stdout: [
      '  PID COMMAND',
      '  100 /usr/bin/launchd',
      '  200 /Applications/Summa.app/Contents/MacOS/summa-nativo-tauri',
      '  300 /opt/homebrew/bin/opencode serve --port 4096',
      '  400 node scripts/preflight-dev.mjs --processos',
      '  999 /usr/bin/summa',
    ].join('\r\n'),
    stderr: '',
  });
  const res = listarProcessosSummaOpencode({executar: psFake, plataforma: 'darwin', pidAtual: 999});
  assert.equal(res.verificavel, true);
  assert.equal(res.processos.length, 2);
  assert.deepEqual(res.processos.map((p) => p.pid), [200, 300]);
  assert.equal(listarProcessosSummaOpencode({executar: psFake, plataforma: 'win32'}).verificavel, false);

  const rel = executarPreflight(
    lerArgumentosPreflight(['--processos', '--raiz', DIR_TESTE]),
    {executar: psFake, plataforma: 'darwin', lerKib: () => DISCO_MINIMO_MAC_KIB, pidAtual: 999},
  );
  assert.equal(rel.ok, true);
  const texto = formatarPreflight(rel);
  assert.match(texto, /processos \(somente leitura\): 2/);
  assert.match(texto, /pid 200:/);

  const fonte = fs.readFileSync(SCRIPT, 'utf8');
  const proibidos = new RegExp(`\\b(unlinkSync|rmSync|rmdirSync|kill|${'p'}kill|${'kill'}all)\\b`);
  assert.ok(!proibidos.test(fonte), 'preflight nunca apaga nem mata nada');
});
