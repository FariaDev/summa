/* Caça a bugs: gravação atômica com retry no Windows (#775). Cenários:
   rename falhando na fronteira das 8 tentativas, arquivo que some entre
   tentativas (ENOENT não é passageiro) e — o achado — duas gravações no
   mesmo arquivo no mesmo milissegundo: o temporário de `atomicWrite`
   (pid + Date.now()) colidia, a segunda gravação roubava o temporário da
   primeira e ela terminava em ENOENT perdendo o conteúdo. Hunt puro de
   Node, sem Electron. Uso: `npm run hunts -- hunt-atomic-write`. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {atomicWrite} = require('../json-file.cjs');
const {writeJsonAtomic} = require('../src/agents/conversation-turn.cjs');

/* Fake de rename nomeado: falha com `code` nas primeiras `falhas` chamadas
   e renomeia de verdade depois; com `falhaFinal`, lança esse código a
   partir da chamada indicada em `aPartirDe`. */
function fakeRenameQueFalha({falhas = 0, code = 'EPERM', aPartirDe = null, codeFinal = null} = {}) {
  const fake = {calls: 0, waits: []};
  fake.rename = (from, to) => {
    fake.calls++;
    if (aPartirDe !== null && fake.calls >= aPartirDe) throw Object.assign(new Error(codeFinal), {code: codeFinal});
    if (fake.calls <= falhas) throw Object.assign(new Error(code), {code});
    fs.renameSync(from, to);
  };
  fake.wait = (ms) => fake.waits.push(ms);
  return fake;
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-hunt-atomica-'));
const sobras = (prefixo) => fs.readdirSync(dir).filter((name) => name.startsWith(prefixo) && name !== prefixo);

/* 1. Fronteira do retry: sete EPERM e sucesso na oitava tentativa. */
{
  const file = path.join(dir, 'fronteira.json');
  fs.writeFileSync(file, 'antigo');
  const fake = fakeRenameQueFalha({falhas: 7, code: 'EPERM'});
  atomicWrite(file, 'novo', {platform: 'win32', rename: fake.rename, wait: fake.wait});
  assert.equal(fake.calls, 8, 'a oitava tentativa é a que renomeia');
  assert.deepEqual(fake.waits, [50, 100, 150, 200, 250, 300, 350], 'a espera cresce entre tentativas');
  assert.equal(fs.readFileSync(file, 'utf8'), 'novo');
  assert.deepEqual(sobras('fronteira.json.tmp'), [], 'nenhum temporário sobra');
}
/* 2. O arquivo some entre tentativas: ENOENT sobe na hora, o antigo fica
      intacto e o temporário sai. */
{
  const file = path.join(dir, 'sumiu.json');
  fs.writeFileSync(file, 'antigo');
  const fake = fakeRenameQueFalha({falhas: 1, code: 'EPERM', aPartirDe: 2, codeFinal: 'ENOENT'});
  assert.throws(() => atomicWrite(file, 'novo', {platform: 'win32', rename: fake.rename, wait: fake.wait}), {code: 'ENOENT'});
  assert.equal(fake.calls, 2, 'ENOENT não é passageiro: para na segunda');
  assert.equal(fs.readFileSync(file, 'utf8'), 'antigo');
  assert.deepEqual(sobras('sumiu.json.tmp'), [], 'o temporário é limpo na falha');
}
/* 3. Permanente: oito EPERM no Windows desistem com o conteúdo antigo. */
{
  const file = path.join(dir, 'preso.json');
  fs.writeFileSync(file, 'antigo');
  const fake = fakeRenameQueFalha({falhas: Infinity, code: 'EPERM'});
  assert.throws(() => atomicWrite(file, 'novo', {platform: 'win32', rename: fake.rename, wait: fake.wait}), {code: 'EPERM'});
  assert.equal(fake.calls, 8);
  assert.equal(fs.readFileSync(file, 'utf8'), 'antigo');
  assert.deepEqual(sobras('preso.json.tmp'), []);
}
/* 4. Fora do Windows, EPERM sobe na primeira tentativa. */
{
  const file = path.join(dir, 'posix.json');
  fs.writeFileSync(file, 'antigo');
  const fake = fakeRenameQueFalha({falhas: Infinity, code: 'EPERM'});
  assert.throws(() => atomicWrite(file, 'novo', {platform: 'linux', rename: fake.rename, wait: fake.wait}), {code: 'EPERM'});
  assert.equal(fake.calls, 1);
  assert.deepEqual(fake.waits, []);
}
/* 5. DUAS GRAVAÇÕES NO MESMO MILISSEGUNDO: a segunda entra durante a
      espera da primeira (o wait é o ponto onde outro escritor pode
      intercalar). Cada uma tem de terminar com o seu conteúdo — a última
      a renomear vence — sem ENOENT nem mistura. */
{
  const file = path.join(dir, 'corrida.json');
  fs.writeFileSync(file, 'original');
  const realNow = Date.now;
  Date.now = () => 1700000000000;
  try {
    let calls = 0;
    const renameA = (from, to) => {
      calls++;
      if (calls === 1) throw Object.assign(new Error('EPERM'), {code: 'EPERM'});
      fs.renameSync(from, to);
    };
    const waitComOutraGravacao = () => atomicWrite(file, 'conteudo-B', {platform: 'linux'});
    atomicWrite(file, 'conteudo-A', {platform: 'win32', rename: renameA, wait: waitComOutraGravacao});
    assert.equal(fs.readFileSync(file, 'utf8'), 'conteudo-A', 'a primeira gravação termina com o conteúdo dela, sem ENOENT');
  } finally {
    Date.now = realNow;
  }
  assert.deepEqual(sobras('corrida.json.tmp'), [], 'nenhum temporário sobra da corrida');
}
/* 6. writeJsonAtomic (descritor/turno): mesma fronteira e mesmo ENOENT. */
{
  const file = path.join(dir, 'descritor.json');
  writeJsonAtomic(file, {v: 1});
  const fake = fakeRenameQueFalha({falhas: 7, code: 'EBUSY'});
  writeJsonAtomic(file, {v: 2}, {platform: 'win32', rename: fake.rename, wait: fake.wait});
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), {v: 2});
  const fakeSumiu = fakeRenameQueFalha({falhas: 1, code: 'EACCES', aPartirDe: 2, codeFinal: 'ENOENT'});
  assert.throws(() => writeJsonAtomic(file, {v: 3}, {platform: 'win32', rename: fakeSumiu.rename, wait: fakeSumiu.wait}), {code: 'ENOENT'});
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), {v: 2}, 'o descritor antigo fica intacto');
}

console.log('HUNT atomic-write PASSED');
