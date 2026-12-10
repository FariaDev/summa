// #664: o config.json nasce por temporário + rename (leitor concorrente
// nunca vê o arquivo pela metade) e o ilegível existente vai para a
// quarentena `config.json.corrompido-<data>` antes de qualquer ressemeadura —
// nunca é sobrescrito sem cópia, nem em silêncio. #684: da cópia, o prefixo
// legível do truncado (cofre e matérias completas) volta a semear o boot.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {tempDir} from './temp-dir.mjs';

const require = createRequire(import.meta.url);
const deskDir = path.resolve(import.meta.dirname, '..');
const {writeConfig, readConfig, quarantineCorruptConfig, newestCorruptConfigBackup} = require('../config.cjs');
const {atomicWrite} = require('../json-file.cjs');
const {loadBootConfig} = require('../src/desk-boot-config.mts');

/* Rename falso que falha N vezes com o código pedido e depois renomeia de
   verdade (ou nunca, com failures=Infinity). */
function fakeRenameQueFalha(failures, code) {
  const fake = {calls: 0, waits: []};
  fake.rename = (from, to) => {
    fake.calls += 1;
    if (fake.calls <= failures) throw Object.assign(new Error(`${code}: rename`), {code});
    fs.renameSync(from, to);
  };
  fake.wait = (ms) => fake.waits.push(ms);
  return fake;
}

const TRUNCADO = '{"vaultPath":"/cofre-do-aluno","courses":[{"id":"calc","name":"Cálculo I","path":"/cofre/Courses/Calc';

test('#664: leitor concorrente nunca vê o config.json pela metade', async () => {
  const root = tempDir('mesa-config-atomica');
  const file = path.join(root, 'config.json');
  const script = path.join(root, 'escritor.mjs');
  fs.writeFileSync(script, `
import path from 'node:path';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const [deskDir, file, roundsArg] = process.argv.slice(2);
const {writeConfig} = require(path.join(deskDir, 'config.cjs'));
const {writeConfigPreservingExtras} = require(path.join(deskDir, 'config-write.cjs'));
const courses = Array.from({length: 900}, (_, i) => ({
  id: 'curso-' + i,
  name: 'Materia ' + i + ' ' + 'detalhe '.repeat(30),
  path: '/cofre/Courses/Materia ' + i + ' ' + 'pasta '.repeat(10)
}));
const configA = {vaultPath: '/cofre', courses, desk: {title: 'Titulo A'}};
const configB = {vaultPath: '/cofre', courses: courses.map(c => ({...c, name: c.name + ' B'})), desk: {title: 'Titulo B'}};
for (let round = 0; round < Number(roundsArg); round++) {
  writeConfig(file, configA);
  writeConfigPreservingExtras(file, configB);
}
`);
  writeConfig(file, {vaultPath: '/cofre', courses: [], desk: {title: 'Titulo A'}});
  /* Cada rodada leva ~1 s no Mac e mais no Windows, onde o rename disputa o
     arquivo com o leitor e cai no retry com espera: 60 rodadas passaram dos
     180 s do arquivo na CI da #732. 15 rodadas ainda sobrepõem leitura e escrita
     (reads >= 20 abaixo), e o prazo mata o escritor com mensagem em vez de
     travar a suíte. Sob o Stryker (#750) o teste roda a cada mutante: 4 rodadas
     bastam para o leitor sobrepor a escrita e o custo por mutante cai de ~15 s. */
  const rounds = process.env.SUMMA_MUTANTES ? 4 : 15;
  const deadline = Date.now() + 90_000;
  const child = spawn(process.execPath, [script, deskDir, file, String(rounds)], {stdio: ['ignore', 'pipe', 'pipe']});
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  let exited = false;
  let exitCode = null;
  child.on('exit', (code) => { exited = true; exitCode = code; });
  const failureSamples = [];
  let reads = 0;
  while (!exited) {
    if (Date.now() > deadline) {
      child.kill();
      assert.fail(`o escritor não terminou ${rounds} rodadas em 90 s (${reads} leituras)`);
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (parsed?.desk?.title !== 'Titulo A' && parsed?.desk?.title !== 'Titulo B') {
        if (failureSamples.length < 3) failureSamples.push(`titulo inesperado: ${JSON.stringify(parsed?.desk?.title)}`);
      }
    } catch (error) {
      if (failureSamples.length < 3) failureSamples.push(String(error).slice(0, 160));
    }
    reads += 1;
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(exitCode, 0, `o escritor terminou com erro: ${stderr.slice(0, 400)}`);
  assert.ok(reads >= (rounds === 15 ? 20 : 8), `o leitor sobrepôs a escrita (${reads} leituras); recebido poucas demais para valer`);
  assert.deepEqual(failureSamples, [], 'leitor concorrente viu o config.json parcial durante a escrita');
});

test('#664: rename que não passa não toca o arquivo antigo nem deixa temporário', () => {
  const root = tempDir('mesa-config-rename-falho');
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, 'conteudo antigo\n');
  const fake = fakeRenameQueFalha(Infinity, 'EPERM');
  assert.throws(() => atomicWrite(file, 'conteudo novo\n', {platform: 'win32', rename: fake.rename, wait: fake.wait}), {code: 'EPERM'});
  assert.equal(fake.calls, 8, 'o retry do Windows tentou 8 vezes antes de desistir');
  assert.equal(fs.readFileSync(file, 'utf8'), 'conteudo antigo\n', 'o arquivo antigo ficou intacto');
  assert.deepEqual(fs.readdirSync(root), ['config.json'], 'nenhum temporário ficou para trás');
});

test('#664: rename preso no Windows por instantes ainda grava o novo', () => {
  const root = tempDir('mesa-config-rename-preso');
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, 'conteudo antigo\n');
  const fake = fakeRenameQueFalha(2, 'EBUSY');
  atomicWrite(file, 'conteudo novo\n', {platform: 'win32', rename: fake.rename, wait: fake.wait});
  assert.equal(fake.calls, 3);
  assert.equal(fs.readFileSync(file, 'utf8'), 'conteudo novo\n');
  assert.deepEqual(fs.readdirSync(root), ['config.json']);
});

test('#664: quarentena renomeia o ilegível e devolve o nome da cópia', () => {
  const root = tempDir('mesa-config-quarentena');
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, TRUNCADO);
  const now = new Date('2026-12-08T12:00:00Z');
  const backup = quarantineCorruptConfig(file, {now});
  assert.equal(backup, 'config.json.corrompido-2026-12-08');
  assert.equal(fs.readFileSync(file.replace('config.json', backup), 'utf8'), TRUNCADO, 'a cópia guardou os bytes originais');
  assert.equal(fs.existsSync(file), false, 'o ilegível saiu do lugar antes de qualquer ressemeadura');
});

test('#664: quarentena desvia do nome quando a cópia do dia já existe', () => {
  const root = tempDir('mesa-config-quarentena-2');
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, TRUNCADO);
  fs.writeFileSync(file + '.corrompido-2026-12-08', 'copia anterior\n');
  const backup = quarantineCorruptConfig(file, {now: new Date('2026-12-08T12:00:00Z')});
  assert.equal(backup, 'config.json.corrompido-2026-12-08-2');
  assert.equal(fs.readFileSync(path.join(root, backup), 'utf8'), TRUNCADO);
  assert.equal(fs.readFileSync(file + '.corrompido-2026-12-08', 'utf8'), 'copia anterior\n', 'a cópia anterior não foi tocada');
});

test('#664: quarentena sem arquivo ou com arquivo válido não mexe em nada', () => {
  const root = tempDir('mesa-config-quarentena-ok');
  const file = path.join(root, 'config.json');
  assert.equal(quarantineCorruptConfig(file), '');
  const valido = '{"vaultPath":"/cofre","courses":[]}\n';
  fs.writeFileSync(file, valido);
  assert.equal(quarantineCorruptConfig(file), '');
  assert.equal(fs.readFileSync(file, 'utf8'), valido);
  assert.deepEqual(fs.readdirSync(root), ['config.json']);
});

test('#664: JSON válido que não é config também vai para a quarentena', () => {
  const root = tempDir('mesa-config-quarentena-null');
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, 'null');
  const backup = quarantineCorruptConfig(file, {now: new Date('2026-12-08T12:00:00Z')});
  assert.equal(backup, 'config.json.corrompido-2026-12-08');
  assert.equal(fs.readFileSync(path.join(root, backup), 'utf8'), 'null');
});

test('#664: sem conseguir guardar a cópia, o ilegível fica onde está e o erro diz o esperado', () => {
  const root = tempDir('mesa-config-quarentena-falha');
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, TRUNCADO);
  const fake = fakeRenameQueFalha(Infinity, 'EPERM');
  assert.throws(
    () => quarantineCorruptConfig(file, {platform: 'win32', rename: fake.rename, wait: fake.wait, now: new Date('2026-12-08T12:00:00Z')}),
    /config\.json\.corrompido-2026-12-08/,
    'o erro nomeia a cópia esperada'
  );
  assert.equal(fs.readFileSync(file, 'utf8'), TRUNCADO, 'nada foi sobrescrito nem apagado');
});

test('#664: quarentena que encontra o arquivo já movido converge sem erro nem cópia nova', () => {
  const root = tempDir('mesa-config-quarentena-sumiu');
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, TRUNCADO);
  const sumiu = () => { throw Object.assign(new Error('ENOENT: rename'), {code: 'ENOENT'}); };
  assert.equal(quarantineCorruptConfig(file, {rename: sumiu}), '');
  assert.deepEqual(fs.readdirSync(root), ['config.json'], 'nenhuma cópia nova nasceu');
});

test('#684: boot com config truncado guarda a cópia, recupera o cofre legível e avisa a recuperação', () => {
  const root = tempDir('mesa-config-boot-corrompido');
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, TRUNCADO);
  const notices = [];
  const config = loadBootConfig({configFile: file, env: {}, persist: true, home: root, corruptNotice: (name, recovered) => notices.push({name, recovered})});
  assert.equal(notices.length, 1, 'o boot avisou uma vez');
  assert.match(notices[0].name, /^config\.json\.corrompido-\d{4}-\d{2}-\d{2}$/);
  assert.equal(notices[0].recovered, true, 'o aviso diz que a parte legível foi restaurada');
  assert.equal(fs.readFileSync(path.join(root, notices[0].name), 'utf8'), TRUNCADO, 'o original do aluno está na cópia, byte a byte');
  assert.equal(config.vaultPath, '/cofre-do-aluno', 'o cofre legível do truncado volta sem repetir a escolha');
  assert.deepEqual(config.courses, [], 'a matéria truncada no meio do path não é inventada');
  assert.equal(readConfig(file).vaultPath, '/cofre-do-aluno', 'a config recuperada foi gravada válida no lugar');
  const before = fs.readdirSync(root).sort();
  const again = loadBootConfig({configFile: file, env: {}, persist: true, home: root, corruptNotice: (name, recovered) => notices.push({name, recovered})});
  assert.equal(notices.length, 1, 'com a config recuperada salva, o aviso para no boot seguinte');
  assert.deepEqual(fs.readdirSync(root).sort(), before, 'o segundo boot não criou arquivo nem cópia nova');
  assert.equal(again.vaultPath, '/cofre-do-aluno');
  assert.equal(fs.readFileSync(path.join(root, notices[0].name), 'utf8'), TRUNCADO, 'a cópia nunca é reescrita');
});

test('#664: boot com config válido não cria cópia nem reescreve o arquivo', () => {
  const root = tempDir('mesa-config-boot-valido');
  const file = path.join(root, 'config.json');
  const valido = JSON.stringify({vaultPath: '/cofre-do-aluno', runtimePath: root, courses: [{id: 'calc', name: 'Cálculo I', path: '/cofre/Courses/Calc'}]}, null, 2) + '\n';
  fs.writeFileSync(file, valido);
  const notices = [];
  const config = loadBootConfig({configFile: file, env: {}, persist: true, home: root, corruptNotice: (name) => notices.push(name)});
  assert.equal(config.vaultPath, '/cofre-do-aluno');
  assert.deepEqual(config.courses.map((course) => course.id), ['calc']);
  assert.deepEqual(notices, []);
  assert.equal(fs.readFileSync(file, 'utf8'), valido, 'o arquivo válido ficou byte a byte como estava');
  assert.deepEqual(fs.readdirSync(root), ['config.json']);
});

for (const [nome, conteudo] of [['array', '[]'], ['numero', '42'], ['texto', '"texto"'], ['booleano', 'true']]) {
  test(`#664: JSON válido que não é objeto (${nome}) vai para a quarentena`, () => {
    const root = tempDir('mesa-config-nao-objeto');
    const file = path.join(root, 'config.json');
    fs.writeFileSync(file, conteudo);
    const backup = quarantineCorruptConfig(file, {now: new Date('2026-12-08T12:00:00Z')});
    assert.equal(backup, 'config.json.corrompido-2026-12-08');
    assert.equal(fs.readFileSync(path.join(root, backup), 'utf8'), conteudo);
    assert.equal(fs.existsSync(file), false);
  });
}

test('#664: config com BOM é válida: lê, não quarentena e o boot a preserva', () => {
  const root = tempDir('mesa-config-bom');
  const file = path.join(root, 'config.json');
  const comBom = '\uFEFF' + JSON.stringify({vaultPath: '/cofre-do-aluno', courses: [{id: 'calc', name: 'Cálculo I', path: '/cofre/Courses/Calc'}]}) + '\n';
  fs.writeFileSync(file, comBom);
  assert.equal(readConfig(file).vaultPath, '/cofre-do-aluno', 'o BOM sai antes do parse na leitura');
  assert.equal(quarantineCorruptConfig(file), '', 'BOM não é corrupção');
  assert.equal(fs.readFileSync(file, 'utf8'), comBom, 'o arquivo ficou byte a byte como estava');
  const notices = [];
  const config = loadBootConfig({configFile: file, env: {}, persist: true, home: root, corruptNotice: (name) => notices.push(name)});
  assert.equal(config.vaultPath, '/cofre-do-aluno');
  assert.deepEqual(notices, []);
  assert.deepEqual(fs.readdirSync(root), ['config.json'], 'nenhuma cópia nasceu');
});

test('#664: sem config, o aviso deriva da cópia mais nova no disco e para quando a config nova é salva', () => {
  const root = tempDir('mesa-config-deriva-disco');
  const file = path.join(root, 'config.json');
  assert.equal(newestCorruptConfigBackup(file), '', 'sem cópia no disco, sem aviso');
  fs.writeFileSync(file + '.corrompido-2026-12-07', 'copia velha');
  fs.writeFileSync(file + '.corrompido-2026-12-08', 'copia de ontem');
  fs.writeFileSync(file + '.corrompido-2026-12-08-2', 'copia mais nova');
  assert.equal(newestCorruptConfigBackup(file), 'config.json.corrompido-2026-12-08-2');
  const notices = [];
  loadBootConfig({configFile: file, env: {}, persist: true, home: root, corruptNotice: (name) => notices.push(name)});
  assert.deepEqual(notices, ['config.json.corrompido-2026-12-08-2'], 'o boot avisou a cópia mais nova sem evento de quarentena');
  writeConfig(file, {vaultPath: '/cofre-novo', courses: []});
  const depois = [];
  const config = loadBootConfig({configFile: file, env: {}, persist: true, home: root, corruptNotice: (name) => depois.push(name)});
  assert.equal(config.vaultPath, '/cofre-novo');
  assert.deepEqual(depois, [], 'com a config nova salva, o aviso para sozinho');
});

test('#664: a frase do aviso cabe em 80 caracteres nos dois idiomas', () => {
  const sample = 'config.json.corrompido-2026-12-08';
  for (const name of ['pt-BR.json', 'en.json']) {
    const catalog = JSON.parse(fs.readFileSync(path.join(deskDir, 'src', 'locales', name), 'utf8'));
    const phrase = catalog['config.corruptBackedUp'];
    assert.ok(phrase?.includes('{file}'), `${name}: a frase nomeia onde a cópia ficou`);
    const rendered = phrase.replace('{file}', sample);
    assert.ok(rendered.length <= 80, `${name}: "${rendered}" tem ${rendered.length} caracteres; esperado no máximo 80`);
    assert.ok(/pastas e sessões intactas/i.test(rendered) || /folders and sessions intact/i.test(rendered), `${name}: a frase diz que pastas e sessões estão intactas`);
  }
});
