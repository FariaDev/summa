// @ts-check
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {
  analisarSaidaRefs,
  classificarBranchesT3,
  formatarListagemT3,
  lerArgumentosListarT3,
} from '../scripts/listar-t3-mescladas.mjs';

const DIR_TESTE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(DIR_TESTE, '../scripts/listar-t3-mescladas.mjs');

/** @param {string} cwd @param {string[]} args */
function git(cwd, args) {
  const res = spawnSync('git', args, {cwd, encoding: 'utf8'});
  assert.equal(res.status, 0, `git ${args.join(' ')} falhou: ${res.stderr}`);
  return res.stdout.trim();
}

test('lerArgumentosListarT3 e analisarSaidaRefs suportam flags e CRLF', () => {
  const ok = lerArgumentosListarT3(['--base', 'main', '--prefixo', 'refs/heads/t3/', '--json', 'ref-a']);
  assert.equal(ok.base, 'main');
  assert.equal(ok.prefixo, 'refs/heads/t3/');
  assert.equal(ok.json, true);
  assert.deepEqual(ok.refs, ['ref-a']);
  assert.throws(() => lerArgumentosListarT3(['--base']), /--base sem valor/);
  assert.throws(() => lerArgumentosListarT3(['--apagar']), /flag desconhecida/);

  const refs = analisarSaidaRefs('refs/remotes/origin/t3/foo\tabcdef12\t2026-12-20\r\nrefs/heads/t3/bar\t12345678\t2026-12-19\r\n');
  assert.deepEqual(refs, [
    {ref: 'refs/remotes/origin/t3/foo', nome: 'origin/t3/foo', sha: 'abcdef12', data: '2026-12-20'},
    {ref: 'refs/heads/t3/bar', nome: 't3/bar', sha: '12345678', data: '2026-12-19'},
  ]);
});

test('classificarBranchesT3 separa mescladas e abertas em repo git temp (100% read-only)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-listar-t3-'));
  try {
    git(dir, ['init', '-b', 'base']);
    git(dir, ['config', 'user.name', 'Teste']);
    git(dir, ['config', 'user.email', 'teste@local']);
    fs.writeFileSync(path.join(dir, 'a.txt'), '1\n');
    git(dir, ['add', '.']);
    git(dir, ['commit', '-m', 'base 1']);
    const shaMesclada = git(dir, ['rev-parse', 'HEAD']);

    git(dir, ['checkout', '-b', 'aberta']);
    fs.writeFileSync(path.join(dir, 'b.txt'), '2\n');
    git(dir, ['add', '.']);
    git(dir, ['commit', '-m', 'aberta 1']);
    const shaAberta = git(dir, ['rev-parse', 'HEAD']);

    git(dir, ['checkout', 'base']);
    fs.writeFileSync(path.join(dir, 'c.txt'), '3\n');
    git(dir, ['add', '.']);
    git(dir, ['commit', '-m', 'base 2']);

    git(dir, ['update-ref', 'refs/remotes/origin/t3/mesclada', shaMesclada]);
    git(dir, ['update-ref', 'refs/remotes/origin/t3/aberta', shaAberta]);

    const res = classificarBranchesT3({base: 'base', prefixo: 'refs/remotes/origin/t3/', cwd: dir});
    assert.equal(res.total, 2);
    assert.deepEqual(res.mescladas.map((i) => i.nome), ['origin/t3/mesclada']);
    assert.deepEqual(res.abertas.map((i) => i.nome), ['origin/t3/aberta']);
    assert.match(formatarListagemT3(res), /\[mesclada\] origin\/t3\/mesclada/);
    assert.match(formatarListagemT3(res), /\[aberta\] origin\/t3\/aberta/);

    const cli = spawnSync(process.execPath, [SCRIPT, '--cwd', dir, '--base', 'base', '--json', 'refs/remotes/origin/t3/mesclada', 'refs/remotes/origin/t3/aberta'], {encoding: 'utf8'});
    assert.equal(cli.status, 0);
    const json = JSON.parse(cli.stdout);
    assert.equal(json.mescladas.length, 1);
    assert.equal(json.abertas.length, 1);

    assert.equal(git(dir, ['rev-parse', 'refs/remotes/origin/t3/mesclada']), shaMesclada, 'ref não foi removida nem alterada');
    assert.equal(git(dir, ['rev-parse', 'refs/remotes/origin/t3/aberta']), shaAberta, 'ref não foi removida nem alterada');
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('listar-t3-mescladas.mjs não contém comandos destrutivos de git', () => {
  const fonte = fs.readFileSync(SCRIPT, 'utf8');
  assert.ok(!/branch\s+-[dD]|--delete|['"]push['"]|git\s+push|update-ref/.test(fonte));
});
