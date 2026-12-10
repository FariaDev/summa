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

/* Mutantes (#546): o descritor aberto é fechado nos dois caminhos — no
   sucesso antes do rename e na falha antes de soltar o temporário; sem
   fechar, no Windows o rename seguinte fica preso no arquivo aberto. */
test('atomicWrite fecha o descritor no sucesso e na falha de descarga', (t) => {
  const file = path.join(dir, 'fecha-fd.json');
  const realCloseSync = fs.closeSync;
  let closes = 0;
  t.mock.method(fs, 'closeSync', (fd) => { closes += 1; return realCloseSync(fd); });
  atomicWrite(file, '{"v":1}\n');
  assert.equal(closes, process.platform === 'win32' ? 1 : 2, 'fecha o temporário e o diretório (onde há fsync de pasta)');
  closes = 0;
  t.mock.method(fs, 'fsyncSync', fakeEnospcFsyncSync);
  assert.throws(() => atomicWrite(file, '{"v":2}\n'), {code: 'ENOSPC'});
  assert.equal(closes, 1, 'na falha, o descritor do temporário é fechado antes de propagar');
});

/* Mutantes (#546): a descarga do diretório depois do rename é o que torna a
   troca durável na queda de energia (#664); sem ela só o arquivo descarrega. */
test('atomicWrite descarrega o arquivo e o diretório no caminho feliz', (t) => {
  const file = path.join(dir, 'fsync-dir.json');
  const realFsyncSync = fs.fsyncSync;
  let syncs = 0;
  t.mock.method(fs, 'fsyncSync', (fd) => { syncs += 1; return realFsyncSync(fd); });
  atomicWrite(file, '{"v":1}\n');
  assert.equal(syncs, process.platform === 'win32' ? 1 : 2, 'um fsync do arquivo e um do diretório');
});

/* Mutantes (#546): a espera padrão entre tentativas do rename no Windows é
   bloqueio real (50ms crescentes); sem ela as 8 tentativas passam num sopro. */
test('renameWithWindowsRetry espera de verdade entre as tentativas', () => {
  const {renameWithWindowsRetry: renameRetry} = require('../json-file.cjs');
  const started = Date.now();
  assert.throws(() => renameRetry('a.tmp', 'a', {
    platform: 'win32',
    rename: () => { throw Object.assign(new Error('EPERM: rename'), {code: 'EPERM'}); },
  }), {code: 'EPERM'});
  assert.ok(Date.now() - started >= 1000, 'as esperas somam mais de um segundo');
});
