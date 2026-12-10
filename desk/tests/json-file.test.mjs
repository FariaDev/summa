// Leitura tolerante e escrita atômica de JSON, fonte única (#43 fase 2).
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fakeEnospcFsyncSync} from './fake-enospc-fs.mjs';

const require = createRequire(import.meta.url);
const {readJson, atomicWrite} = require('../json-file.cjs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-json-file-'));
after(() => fs.rmSync(dir, {recursive: true, force: true}));

test('readJson devolve o objeto, e null para ausente ou ilegível', () => {
  const ok = path.join(dir, 'ok.json');
  fs.writeFileSync(ok, '{"a":1}');
  assert.deepEqual(readJson(ok), {a: 1});
  assert.equal(readJson(path.join(dir, 'sumiu.json')), null);
  const bad = path.join(dir, 'ruim.json');
  fs.writeFileSync(bad, '{a');
  assert.equal(readJson(bad), null);
});

test('atomicWrite cria a pasta, grava e não deixa temporário', () => {
  const file = path.join(dir, 'sub', 'config.json');
  atomicWrite(file, '{"b":2}\n');
  assert.deepEqual(readJson(file), {b: 2});
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['config.json']);
});

test('atomicWrite cria pastas aninhadas que ainda não existem', () => {
  const file = path.join(dir, 'a', 'b', 'c', 'config.json');
  atomicWrite(file, '{"c":3}\n');
  assert.deepEqual(readJson(file), {c: 3});
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['config.json']);
});

test('atomicWrite com rename falho mantém o arquivo antigo, limpa o temporário e propaga o erro', () => {
  const file = path.join(dir, 'config.json');
  atomicWrite(file, '{"v":1}\n');
  const boom = Object.assign(new Error('EPERM: rename'), {code: 'EPERM'});
  assert.throws(() => atomicWrite(file, '{"v":2}\n', {rename: () => { throw boom; }}), /EPERM: rename/);
  assert.deepEqual(readJson(file), {v: 1}, 'o arquivo antigo fica intacto quando o rename falha');
  assert.deepEqual(fs.readdirSync(dir).filter((name) => name.includes('.tmp-')), [], 'nenhum temporário fica para trás');
});

test('atomicWrite propaga a falha ao descarregar no disco e preserva o arquivo antigo', (t) => {
  const file = path.join(dir, 'fsync.json');
  atomicWrite(file, '{"v":1}\n');
  t.mock.method(fs, 'fsyncSync', () => { throw new Error('disco cheio'); });
  assert.throws(() => atomicWrite(file, '{"v":2}\n'), /disco cheio/);
  assert.deepEqual(readJson(file), {v: 1}, 'sem descarga confirmada, o conteúdo novo não substitui o antigo');
});

/* Disco cheio ao descarregar o temporário (#falhas, cenário 3): além de
   preservar o arquivo antigo, nenhum temporário fica para trás — a nova
   tentativa de cada persist não acumula lixo ao lado do estado. */
test('atomicWrite com ENOSPC ao descarregar não deixa temporário para trás', (t) => {
  const file = path.join(dir, 'enospc.json');
  atomicWrite(file, '{"v":1}\n');
  t.mock.method(fs, 'fsyncSync', fakeEnospcFsyncSync);
  assert.throws(() => atomicWrite(file, '{"v":2}\n'), {code: 'ENOSPC'});
  assert.deepEqual(readJson(file), {v: 1}, 'o arquivo antigo fica intacto');
  assert.deepEqual(fs.readdirSync(dir).filter((name) => name.includes('enospc.json.tmp-')), [], 'o temporário da tentativa falha sai');
});
