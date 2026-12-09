// Núcleo puro do updater (updater-core.cjs): endereços, listas de código,
// semver estrito, cache de 24 h e log do runtime. A integração (rede, zip,
// worker) fica em updater.test.mjs/updateflow.test.mjs via updater.cjs.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const core = require('../updater-core.cjs');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-updater-core-'));
after(() => fs.rmSync(dir, {recursive: true, force: true}));

test('endereços de release e registro são os contratos atuais', () => {
  assert.equal(core.RELEASES_URL, 'https://api.github.com/repos/FariaDev/summa/releases/latest');
  assert.equal(core.LATEST_RELEASE_URL, 'https://github.com/FariaDev/summa/releases/latest');
  assert.equal(core.TAGS_URL, 'https://api.github.com/repos/FariaDev/summa/tags');
  assert.equal(core.CLAUDE_REGISTRY_URL, 'https://registry.npmjs.org/@anthropic-ai/claude-code/latest');
  assert.equal(core.XOURNAL_RELEASES_URL, 'https://api.github.com/repos/xournalpp/xournalpp/releases/latest');
  assert.equal(core.XOURNAL_SITE_URL, 'https://github.com/xournalpp/xournalpp/releases/latest');
  assert.equal(core.CHECK_TTL, 24 * 60 * 60 * 1000);
});

test('listas de código e de árvore pulada são exatas', () => {
  assert.deepEqual([...core.CODE_DIRS].sort(), ['assets', 'locales', 'scripts', 'src', 'templates', 'tests']);
  assert.deepEqual([...core.CODE_ROOT_DIRS].sort(), ['.githooks', 'core', 'geogebra', 'visual-check']);
  assert.deepEqual([...core.CODE_ROOT_FILES].sort(), ['.gitignore', 'AGENTS.md', 'LICENSE', 'README.md']);
  assert.deepEqual([...core.SKIP_TREE].sort(), ['.git', '.runtime', 'node_modules']);
});

test('semverParse: só X.Y.Z estrito, com dígitos em qualquer posição', () => {
  assert.deepEqual(core.semverParse('1.22.333'), [1, 22, 333]);
  assert.deepEqual(core.semverParse('22.3.4'), [22, 3, 4]);
  assert.deepEqual(core.semverParse('1.2.333'), [1, 2, 333]);
  assert.deepEqual(core.semverParse('v10.0.0'), [10, 0, 0]);
  assert.deepEqual(core.semverParse('01.2.3'), [1, 2, 3]);
  assert.deepEqual(core.semverParse(' 1.2.3 '), [1, 2, 3]);
  assert.equal(core.semverParse('1.2'), null);
  assert.equal(core.semverParse('1.2.3.4'), null);
  assert.equal(core.semverParse('a1.2.3'), null, 'prefixo antes do v não vale');
  assert.equal(core.semverParse('1.2.x'), null);
  assert.equal(core.semverParse('1.2.3-rc.1'), null);
  assert.equal(core.semverParse(''), null);
  assert.equal(core.semverParse(null), null);
  assert.equal(core.semverParse(undefined), null);
});

test('semverCompare: maior, menor e patch decidem; iguais e inválidos zeram', () => {
  assert.equal(core.semverCompare('1.2.3', '1.2.3'), 0);
  assert.equal(core.semverCompare('2.0.0', '1.9.9'), 1, 'o maior decide primeiro');
  assert.equal(core.semverCompare('1.3.0', '1.2.9'), 1, 'com o maior igual, o menor decide');
  assert.equal(core.semverCompare('1.2.10', '1.2.9'), 1, 'com maior e menor iguais, o patch decide');
  assert.equal(core.semverCompare('1.2.9', '1.2.10'), -1);
  assert.equal(core.semverCompare('1.2.9', '1.3.0'), -1);
  assert.equal(core.semverCompare('1.9.9', '2.0.0'), -1);
  assert.equal(core.semverCompare('lixo', '1.0.0'), 0);
  assert.equal(core.semverCompare('1.0.0', 'lixo'), 0);
  assert.equal(core.isNewer('1.0.1', '1.0.0'), true);
  assert.equal(core.isNewer('1.0.0', '1.0.1'), false);
  assert.equal(core.isNewer('lixo', '1.0.0'), false);
  assert.equal(core.isNewer('1.0.1', 'lixo'), false);
});

test('readCache: só objeto simples passa; o resto vira mapa vazio', () => {
  const file = path.join(dir, 'update.json');
  assert.deepEqual(core.readCache(file), {}, 'ausente');
  const casos = [['[1,2]', 'lista'], ['null', 'nulo'], ['"texto"', 'texto'], ['42', 'número'], ['', 'vazio']];
  for (const [conteudo, nome] of casos) {
    fs.writeFileSync(file, conteudo);
    assert.deepEqual(core.readCache(file), {}, nome);
  }
  fs.writeFileSync(file, '{"release":{"version":"1.2.3"}}');
  assert.deepEqual(core.readCache(file), {release: {version: '1.2.3'}});
});

test('writeCache grava JSON com newline final e cria a pasta', () => {
  const file = path.join(dir, 'aninhada', 'update.json');
  core.writeCache(file, {toasted: '1.2.3'});
  const texto = fs.readFileSync(file, 'utf8');
  assert.ok(texto.endsWith('\n'), 'termina com newline');
  assert.deepEqual(JSON.parse(texto), {toasted: '1.2.3'});
});

test('cacheWrite serializa: mutação sem arquivo devolve o objeto; com arquivo persiste sem perder chaves', async () => {
  assert.deepEqual(await core.cacheWrite('', (cache) => ({...cache, a: 1})), {a: 1});
  const file = path.join(dir, 'fila.json');
  await Promise.all([
    core.cacheWrite(file, (cache) => ({...cache, uma: 1})),
    core.cacheWrite(file, (cache) => ({...cache, outra: 2})),
  ]);
  assert.deepEqual(core.readCache(file), {uma: 1, outra: 2}, 'as duas escritas concorrentes ficam');
});

test('fresh: idade zero vale, exatamente o TTL já expirou, futuro não vale', () => {
  const ttl = core.CHECK_TTL;
  assert.equal(core.fresh({at: 1000}, 1000), true, 'idade zero ainda é fresco');
  assert.equal(core.fresh({at: 1000}, 1000 + ttl - 1), true, 'um ms antes do TTL ainda vale');
  assert.equal(core.fresh({at: 1000}, 1000 + ttl), false, 'exatamente no TTL expirou');
  assert.equal(core.fresh({at: 1000}, 1000 + ttl + 1), false);
  assert.equal(core.fresh({at: 2000}, 1000), false, 'at no futuro não vale');
  assert.equal(core.fresh(null, 1000), false);
  assert.equal(core.fresh(undefined, 1000), false);
  assert.equal(core.fresh({}, 1000), false);
  assert.equal(core.fresh({at: 'ontem'}, 1000), false);
});

test('appendLog grava uma linha JSON por entrada na área update', () => {
  const file = path.join(dir, 'desk.log');
  core.appendLog(file, 'versão nova achada');
  core.appendLog(file, 'falha ao baixar', {level: 'error', tentativa: 2});
  const linhas = fs.readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  assert.equal(linhas.length, 2);
  assert.equal(linhas[0].area, 'update');
  assert.equal(linhas[0].msg, 'versão nova achada');
  assert.equal(linhas[0].level, 'info', 'nível padrão é info');
  assert.equal(linhas[1].level, 'error');
  assert.equal(linhas[1].tentativa, 2);
});

test('appendLog com mensagem vazia ou sem arquivo não escreve nem lança', () => {
  const file = path.join(dir, 'vazio.log');
  core.appendLog(file, '');
  assert.equal(fs.existsSync(file), false, 'mensagem vazia não cria o arquivo');
  core.appendLog('', 'sem destino');
  core.appendLog(null, 'sem destino');
});
