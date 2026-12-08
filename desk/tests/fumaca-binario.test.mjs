/* Teste da resolução do binário real da fumaça (#529): cache válido não baixa,
   versão velha baixa de novo, e falha de download vira erro explícito com
   versão, plataforma e arquitetura — o CI reprova, nunca pula calado. */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {ensureFumacaBinario, versaoDoOpenCode} from '../scripts/opencode-fumaca-binario.mts';

const CACHE = path.join('/tmp', 'fumaca-teste');
const BIN = path.join(CACHE, 'opencode', '2.3.2', 'bin', 'opencode');

test('versaoDoOpenCode lê o formato do binário', () => {
  assert.equal(versaoDoOpenCode('opencode v2.3.2'), '2.3.2');
  assert.equal(versaoDoOpenCode('opencode 2.3.2\n'), '2.3.2');
  assert.equal(versaoDoOpenCode('2.3.2'), '');
  assert.equal(versaoDoOpenCode('opencode v2.4.5'), '2.4.5');
});

test('binário em cache na versão fixada não baixa de novo', async () => {
  const chamadas = [];
  const bin = await ensureFumacaBinario({
    cacheRoot: CACHE, platform: 'linux', arch: 'x64',
    exists: (file) => file === BIN,
    readVersion: () => 'opencode v2.3.2',
    install: async () => { chamadas.push('install'); return {binary: BIN}; },
  });
  assert.equal(bin, BIN);
  assert.deepEqual(chamadas, []);
});

test('cache com outra versão baixa o pacote fixado', async () => {
  const instalados = [];
  const bin = await ensureFumacaBinario({
    cacheRoot: CACHE, platform: 'linux', arch: 'x64',
    exists: (file) => file === BIN,
    readVersion: () => 'opencode v2.2.0',
    install: async (input) => { instalados.push([input.version, input.platform, input.arch]); return {binary: BIN}; },
  });
  assert.equal(bin, BIN);
  assert.deepEqual(instalados, [['2.3.2', 'linux', 'x64']]);
});

test('sem cache, baixa e confere o destino', async () => {
  let existe = false;
  const bin = await ensureFumacaBinario({
    cacheRoot: CACHE, platform: 'darwin', arch: 'arm64',
    exists: () => existe,
    readVersion: () => '',
    install: async (input) => { existe = true; return {binary: input.runtime}; },
    log: () => {},
  });
  assert.equal(bin, path.join(CACHE, 'opencode', '2.3.2', 'bin', 'opencode'));
});

test('falha de download explica versão, plataforma e arquitetura', async () => {
  await assert.rejects(
    ensureFumacaBinario({
      cacheRoot: CACHE, platform: 'linux', arch: 'x64',
      exists: () => false,
      install: async () => { throw Object.assign(Error('HTTP 503'), {code: 'network'}); },
      log: () => {},
    }),
    /fumaça do OpenCode: não baixou o @opencode\/cli 2\.3\.2 para linux-x64: HTTP 503 \(código network\)/,
  );
});

test('instalador que termina sem o binário também reprova', async () => {
  await assert.rejects(
    ensureFumacaBinario({
      cacheRoot: CACHE, platform: 'linux', arch: 'x64',
      exists: () => false,
      install: async () => ({binary: ''}),
      log: () => {},
    }),
    /o instalador terminou sem o binário em/,
  );
});
