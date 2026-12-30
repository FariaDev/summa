import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';

import {nomearInstalador} from '../scripts/nomear-instaladores.mjs';

function cena(pasta, arquivos) {
  const bundle = mkdtempSync(join(tmpdir(), 'summa-nomear-'));
  mkdirSync(join(bundle, pasta));
  for (const nome of arquivos) writeFileSync(join(bundle, pasta, nome), nome);
  if (pasta === 'dmg') mkdirSync(join(bundle, 'macos', 'Summa.app'), {recursive: true});
  return bundle;
}

for (const [plataforma, pasta, gerado, esperado] of [
  ['macos', 'dmg', 'Summa_1.2.3_aarch64.dmg', 'Summa-1.2.3.dmg'],
  ['windows', 'nsis', 'Summa_1.2.3_x64-setup.exe', 'Summa-Setup-1.2.3.exe'],
  ['linux', 'appimage', 'Summa_1.2.3_amd64.AppImage', 'Summa-1.2.3-x86_64.AppImage'],
]) {
  test(`${plataforma}: ${gerado} vira ${esperado}, com a assinatura junto`, () => {
    const bundle = cena(pasta, [gerado, `${gerado}.sig`]);
    try {
      nomearInstalador({plataforma, bundle, versao: '1.2.3'});
      assert.deepEqual(readdirSync(join(bundle, pasta)).sort(), [esperado, `${esperado}.sig`]);
      if (plataforma === 'macos') assert.ok(readdirSync(join(bundle, 'macos')).includes('Summa-1.2.3.app.tar.gz'));
    } finally {
      rmSync(bundle, {recursive: true, force: true});
    }
  });
}

test('sem o instalador da versão o passo falha', () => {
  const bundle = cena('dmg', ['Summa_1.0.0_aarch64.dmg']);
  try {
    assert.throws(() => nomearInstalador({plataforma: 'macos', bundle, versao: '1.2.3'}), /esperado exatamente 1/);
  } finally {
    rmSync(bundle, {recursive: true, force: true});
  }
});
