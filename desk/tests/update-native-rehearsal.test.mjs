/* Lógica pura do ensaio de atualização no macOS/Linux (e o trecho comum com
   o ensaio do Windows, `update-open-rehearsal.mjs`): versões, alvo, artefato
   por plataforma, leitura da versão instalada e a sentinela do runtime.
   Rede e disco entram pelos fakes nomeados `fake-ensaio-github.mjs` e
   `fake-ensaio-fs.mjs` — nada sai do processo nem toca o disco real. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertEnsaioSentinel,
  assertPayloadVersion,
  ensaioIsNewer,
  installedPayloadVersion,
  latestPublishedVersion,
  normalizeEnsaioVersion,
  rehearsalPlatformKind,
  releaseAssetForKind,
  resolveEnsaioTarget,
  seedEnsaioRuntime,
  waitForEnsaio,
} from '../scripts/update-rehearsal-shared.mts';
import {fakeEnsaioLatestFetch, fakeEnsaioLatestTag} from './fake-ensaio-github.mjs';
import {createFakeEnsaioFs, fakeEnsaioPayloadFiles} from './fake-ensaio-fs.mjs';

test('normalizeEnsaioVersion aceita X.Y.Z com ou sem v e recusa o resto com o recebido', () => {
  assert.equal(normalizeEnsaioVersion('v1.5.2', 'versão de destino'), '1.5.2');
  assert.equal(normalizeEnsaioVersion(' 1.5.2 ', 'versão de destino'), '1.5.2');
  for (const bad of ['1.5', 'v1.5.2-beta', 'latest', '', null, 12]) {
    assert.throws(
      () => normalizeEnsaioVersion(bad, 'versão de destino'),
      (error) => /versão de destino/.test(error.message) && /X\.Y\.Z/.test(error.message),
      `esperava recusa para ${JSON.stringify(bad)}`,
    );
  }
});

test('ensaioIsNewer compara semver estrito e recusa inválida', () => {
  assert.equal(ensaioIsNewer('1.5.2', '1.5.1'), true);
  assert.equal(ensaioIsNewer('v2.0.0', '1.9.9'), true);
  assert.equal(ensaioIsNewer('1.5.1', '1.5.2'), false);
  assert.equal(ensaioIsNewer('1.5.2', '1.5.2'), false);
  assert.equal(ensaioIsNewer('latest', '1.5.2'), false);
  assert.equal(ensaioIsNewer('1.5.2', ''), false);
});

test('resolveEnsaioTarget usa o pedido explícito sem consultar a latest', async () => {
  const fetchLatest = async () => { throw Error('a latest não devia ser consultada'); };
  const resolved = await resolveEnsaioTarget({from: 'v1.5.1', requested: 'v1.5.2', fetchLatest});
  assert.deepEqual(resolved, {from: '1.5.1', target: '1.5.2'});
});

test('resolveEnsaioTarget cai para a latest quando o pedido vem vazio', async () => {
  const resolved = await resolveEnsaioTarget({from: '1.5.1', requested: '', fetchLatest: fakeEnsaioLatestTag('v1.5.2')});
  assert.deepEqual(resolved, {from: '1.5.1', target: '1.5.2'});
  const fromObject = await resolveEnsaioTarget({from: '1.5.1', fetchLatest: fakeEnsaioLatestTag({tag_name: 'v1.6.0'})});
  assert.equal(fromObject.target, '1.6.0');
});

test('resolveEnsaioTarget recusa alvo que não é mais novo que a partida', async () => {
  await assert.rejects(
    resolveEnsaioTarget({from: '1.5.2', requested: 'v1.5.2', fetchLatest: fakeEnsaioLatestTag('v9.9.9')}),
    /não é mais novo que a partida/,
  );
  await assert.rejects(
    resolveEnsaioTarget({from: '1.5', requested: 'v1.5.2', fetchLatest: fakeEnsaioLatestTag('v1.5.2')}),
    /recebido "1\.5"/,
  );
});

test('latestPublishedVersion lê a tag da latest com User-Agent e token', async () => {
  const fetchImpl = fakeEnsaioLatestFetch({tagName: 'v1.5.2'});
  const version = await latestPublishedVersion({fetchImpl, token: 'token-de-ensaio'});
  assert.equal(version, '1.5.2');
  assert.equal(fetchImpl.calls.length, 1);
  assert.match(fetchImpl.calls[0].url, /api\.github\.com\/repos\/FariaDev\/summa\/releases\/latest$/);
  assert.equal(fetchImpl.calls[0].headers.Authorization, 'Bearer token-de-ensaio');
  assert.match(fetchImpl.calls[0].headers['User-Agent'], /summa/);
});

test('latestPublishedVersion recusa HTTP ruim e tag fora do semver', async () => {
  await assert.rejects(
    latestPublishedVersion({fetchImpl: fakeEnsaioLatestFetch({status: 403})}),
    /403/,
  );
  await assert.rejects(
    latestPublishedVersion({fetchImpl: fakeEnsaioLatestFetch({tagName: 'nightly'})}),
    /X\.Y\.Z/,
  );
});

test('rehearsalPlatformKind mapeia cada sistema ao seu artefato e recusa o resto', () => {
  assert.equal(rehearsalPlatformKind('darwin'), 'dmg');
  assert.equal(rehearsalPlatformKind('linux'), 'appimage');
  assert.equal(rehearsalPlatformKind('win32'), 'installer');
  assert.throws(
    () => rehearsalPlatformKind('freebsd'),
    (error) => /freebsd/.test(error.message) && /darwin/.test(error.message),
  );
});

test('releaseAssetForKind nomeia o asset e as URLs de cada plataforma', () => {
  assert.equal(releaseAssetForKind('dmg', 'v1.5.2').assetName, 'Summa-1.5.2.dmg');
  assert.equal(releaseAssetForKind('appimage', '1.5.2').assetName, 'Summa-1.5.2-x86_64.AppImage');
  assert.equal(releaseAssetForKind('installer', '1.5.2').assetName, 'Summa-Setup-1.5.2.exe');
  const dmg = releaseAssetForKind('dmg', '1.5.2');
  assert.equal(
    dmg.urls.dmg,
    'https://github.com/FariaDev/summa/releases/download/v1.5.2/Summa-1.5.2.dmg',
  );
  assert.equal(
    dmg.urls.manifest,
    'https://github.com/FariaDev/summa/releases/download/v1.5.2/mesa-manifest-v1.5.2.json',
  );
  assert.throws(() => releaseAssetForKind('dmg', 'latest'), /X\.Y\.Z/);
  assert.throws(() => releaseAssetForKind('zip', '1.5.2'), /recebido "zip"/);
});

test('installedPayloadVersion e assertPayloadVersion leem o payload pelo disco falso', () => {
  const payloadDir = '/instalacao/Summa.app/Contents/Resources/app';
  const fsPort = createFakeEnsaioFs(fakeEnsaioPayloadFiles(payloadDir, '1.5.1'));
  assert.equal(installedPayloadVersion(fsPort, payloadDir), '1.5.1');
  assert.equal(assertPayloadVersion(fsPort, payloadDir, '1.5.1', 'versão de partida'), '1.5.1');
  assert.throws(
    () => assertPayloadVersion(fsPort, payloadDir, '1.5.2', 'versão instalada'),
    (error) => /recebido 1\.5\.1/.test(error.message) && /esperado 1\.5\.2/.test(error.message),
  );
  assert.equal(installedPayloadVersion(fsPort, '/nao-existe'), '');
});

test('seedEnsaioRuntime semeia config, desk e cache; a sentinela sobrevive intacta', () => {
  const fsPort = createFakeEnsaioFs();
  const runtimeDir = '/ensaio/runtime';
  const seeded = seedEnsaioRuntime(fsPort, runtimeDir, '1.5.2', 1700000000000);
  const config = JSON.parse(fsPort.readFileSync(`${runtimeDir}/config.json`, 'utf8'));
  assert.equal(config.vaultPath, runtimeDir);
  assert.deepEqual(config.courses, [{id: 'calc', name: 'Cálculo', path: `${runtimeDir}/learning/Courses/calc`}]);
  const cache = JSON.parse(fsPort.readFileSync(`${runtimeDir}/update.json`, 'utf8'));
  assert.equal(cache.release.version, '1.5.2');
  assertEnsaioSentinel(fsPort, runtimeDir, seeded.sentinel);
  fsPort.writeFileSync(`${runtimeDir}/config.json`, '{"vaultPath":"/outro-lugar"}\n');
  assert.throws(
    () => assertEnsaioSentinel(fsPort, runtimeDir, seeded.sentinel),
    /sentinela/,
  );
});

test('waitForEnsaio devolve o valor quando a condição aparece e estoura no prazo', async () => {
  let polls = 0;
  const found = await waitForEnsaio(() => (++polls >= 3 ? 'pronto' : null), 5000, 'a condição', 1);
  assert.equal(found, 'pronto');
  assert.equal(polls, 3);
  await assert.rejects(
    waitForEnsaio(() => null, 30, 'a condição que nunca vem', 5),
    /tempo esgotado esperando a condição que nunca vem/,
  );
});
