// #684: config.json truncado (queda de energia na gravação antiga, edição
// cortada) ainda diz o cofre, o runtime e as matérias completas no prefixo
// legível. O boot semeia só isso — sem inventar dado — depois de guardar a
// cópia em quarentena (#664), avisa pelo aviso que já usa e converge: rodar
// de novo dá a mesma config, sem cópia nova nem arquivo novo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {tempDir} from './temp-dir.mjs';

const require = createRequire(import.meta.url);
const deskDir = path.resolve(import.meta.dirname, '..');
const {normalize, readConfig, recoverCorruptConfigText, newestCorruptConfigBackup, setDuplicateCourseLog} = require('../config.cjs');
const {loadBootConfig} = require('../src/desk-boot-config.mts');

/* O arquivo inteiro como o writeConfig grava (ordem do normalize + 2 espaços):
   truncar ele em pontos nomeados reproduz a queda no meio da gravação. */
function arquivoCompleto(root) {
  const vault = path.join(root, 'cofre');
  const courses = [
    {id: 'calc', name: 'Cálculo I', path: path.join(vault, 'Courses', 'Calc')},
    {id: 'geo', name: 'Geometria', path: path.join(vault, 'Courses', 'Geo')},
    {id: 'fis', name: 'Física', path: path.join(vault, 'Courses', 'Fis')},
  ];
  const runtimePath = path.join(root, 'runtime-do-aluno');
  const texto = JSON.stringify(normalize({vaultPath: vault, runtimePath, courses}), null, 2) + '\n';
  return {texto, vault, runtimePath, courses};
}

const cobre = (texto, ate) => texto.slice(0, ate);

/* No JSON do arquivo o caminho vai escapado (\\ no Windows): a âncora do
   corte é a forma escapada, senão o indexOf não acha e o corte sai errado. */
const escapado = (valor) => JSON.stringify(valor).slice(1, -1);

test('#684: truncado dentro da string do vaultPath não recupera nada', () => {
  const {texto, vault} = arquivoCompleto(tempDir('mesa-684-dentro-vault'));
  const truncado = cobre(texto, texto.indexOf(escapado(vault)) + 5);
  assert.equal(recoverCorruptConfigText(truncado), null, 'string sem aspa final não vira caminho inventado');
});

test('#684: truncado logo depois do vaultPath recupera só o cofre', () => {
  const {texto, vault} = arquivoCompleto(tempDir('mesa-684-depois-vault'));
  const truncado = cobre(texto, texto.indexOf('"runtimePath"'));
  assert.deepEqual(recoverCorruptConfigText(truncado), {vaultPath: vault});
});

test('#684: truncado dentro da string do runtimePath recupera o cofre e descarta o runtime', () => {
  const {texto, vault, runtimePath} = arquivoCompleto(tempDir('mesa-684-dentro-runtime'));
  const truncado = cobre(texto, texto.indexOf(escapado(runtimePath)) + 6);
  assert.deepEqual(recoverCorruptConfigText(truncado), {vaultPath: vault}, 'runtime pela metade não entra');
});

test('#684: truncado entre matérias recupera as completas e a anterior em aberto cai fora', () => {
  const {texto, vault, runtimePath} = arquivoCompleto(tempDir('mesa-684-entre-materias'));
  const inicioGeo = texto.indexOf('"geo"');
  const truncado = cobre(texto, texto.lastIndexOf('{', inicioGeo));
  const recuperado = recoverCorruptConfigText(truncado);
  assert.equal(recuperado.vaultPath, vault);
  assert.equal(recuperado.runtimePath, runtimePath);
  assert.deepEqual(recuperado.courses.map((course) => course.id), ['calc'], 'só a matéria com objeto fechado volta');
  assert.deepEqual(recuperado.courses[0].path, path.join(vault, 'Courses', 'Calc'));
});

test('#684: truncado dentro do path da segunda matéria mantém só a primeira', () => {
  const {texto, courses} = arquivoCompleto(tempDir('mesa-684-dentro-path'));
  const truncado = cobre(texto, texto.indexOf(escapado(courses[1].path)) + 8);
  const recuperado = recoverCorruptConfigText(truncado);
  assert.deepEqual(recuperado.courses.map((course) => course.id), ['calc'], 'a segunda, pela metade, não é inventada');
});

test('#684: truncado depois da última matéria recupera todas as matérias', () => {
  const {texto} = arquivoCompleto(tempDir('mesa-684-depois-materias'));
  const truncado = cobre(texto, texto.indexOf('"hiddenCourses"'));
  const recuperado = recoverCorruptConfigText(truncado);
  assert.deepEqual(recuperado.courses.map((course) => course.id), ['calc', 'geo', 'fis']);
});

test('#684: arquivo vazio ou só com espaços não recupera nada', () => {
  assert.equal(recoverCorruptConfigText(''), null);
  assert.equal(recoverCorruptConfigText('  \n\t '), null);
});

test('#684: binário não recupera nada', () => {
  assert.equal(recoverCorruptConfigText('\u0000\u001f\ufffd{"vaultPath":"/cofre"'), null, 'sem objeto no começo, nada é confiável');
});

test('#684: BOM com truncado entre matérias recupera igual ao sem BOM', () => {
  const {texto, vault} = arquivoCompleto(tempDir('mesa-684-bom-truncado'));
  const inicioGeo = texto.indexOf('"geo"');
  const truncado = '\uFEFF' + cobre(texto, texto.lastIndexOf('{', inicioGeo));
  const recuperado = recoverCorruptConfigText(truncado);
  assert.equal(recuperado.vaultPath, vault);
  assert.deepEqual(recuperado.courses.map((course) => course.id), ['calc']);
});

test('#684: BOM com arquivo completo devolve o objeto inteiro', () => {
  const {texto} = arquivoCompleto(tempDir('mesa-684-bom-completo'));
  assert.deepEqual(recoverCorruptConfigText('\uFEFF' + texto), normalize(JSON.parse(texto)));
});

test('#684: escapes do cofre são decodificados, não copiados crus', () => {
  const truncado = '{"vaultPath":"/cofre/\\u00e7\\u00e3o \\"x\\"","courses":[{"id":"a","path":"/p"}],';
  assert.deepEqual(recoverCorruptConfigText(truncado), {vaultPath: '/cofre/ção "x"', courses: [{id: 'a', path: '/p'}]});
});

test('#684: valor completo que não é string não vira caminho ( vaultPath: 42 )', () => {
  const truncado = '{"vaultPath":42,"courses":[{"id":"a","path":"/p"}],';
  const recuperado = recoverCorruptConfigText(truncado);
  assert.deepEqual(recuperado, {courses: [{id: 'a', path: '/p'}]}, 'o número é pulado; a matéria completa fica');
});

test('#684: objeto de matéria fechado mas inválido cai fora e a lista segue', () => {
  const truncado = '{"vaultPath":"/v","courses":[{"id":"a","path":"/p",},{"id":"b","name":"B","path":"/q"}],';
  const recuperado = recoverCorruptConfigText(truncado);
  assert.deepEqual(recuperado.courses, [{id: 'b', name: 'B', path: '/q'}], 'a vírgula sobrando não inventa matéria nem trava as outras');
});

test('#684: matéria recuperada sem path ou duplicada passa pelo filtro do normalize', () => {
  const truncado = '{"vaultPath":"/v","courses":[{"id":"orfa","name":"Órfã"},{"id":"a","name":"A","path":"/p"},{"id":"a","name":"Outra","path":"/outra"}],';
  const recuperado = normalize(recoverCorruptConfigText(truncado));
  assert.deepEqual(recuperado.courses, [{id: 'a', name: 'A', path: '/p'}], 'sem path cai e a duplicada perde para a primeira (#706)');
});

test('#684: JSON válido que não é objeto não recupera nada', () => {
  assert.equal(recoverCorruptConfigText('[{"id":"a","path":"/p"}]'), null);
  assert.equal(recoverCorruptConfigText('42'), null);
  assert.equal(recoverCorruptConfigText('"texto"'), null);
});

function bootDe(root, conteudo, opcoes = {}) {
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, conteudo);
  const notices = [];
  const config = loadBootConfig({
    configFile: file,
    env: opcoes.env || {},
    persist: opcoes.persist !== false,
    home: root,
    corruptNotice: (name, recovered) => notices.push({name, recovered}),
  });
  return {file, config, notices};
}

test('#684: boot do truncado típico recupera cofre, runtime e a primeira matéria', () => {
  const root = tempDir('mesa-684-boot-entre');
  const {texto, vault, runtimePath} = arquivoCompleto(root);
  fs.mkdirSync(vault, {recursive: true});
  const inicioGeo = texto.indexOf('"geo"');
  const truncado = cobre(texto, texto.lastIndexOf('{', inicioGeo));
  const {file, config, notices} = bootDe(root, truncado);
  assert.equal(config.vaultPath, vault, 'o cofre legível volta sem repetir a escolha');
  assert.equal(config.runtimePath, runtimePath, 'o runtime personalizado não se perde mais');
  assert.deepEqual(config.courses.map((course) => course.id), ['calc']);
  assert.equal(notices.length, 1, 'o aviso sai uma vez neste boot');
  assert.equal(notices[0].recovered, true, 'o aviso diz que a parte legível foi restaurada');
  assert.equal(fs.readFileSync(path.join(root, notices[0].name), 'utf8'), truncado, 'a cópia guarda os bytes originais');
  assert.deepEqual(readConfig(file), config, 'o config.json novo é o recuperado, válido');
  assert.deepEqual(fs.readdirSync(root).sort(), [notices[0].name, 'config.json', 'cofre'].sort(), 'só a cópia, a config nova e o cofre do cenário existem');
});

test('#684: truncado dentro do path da primeira matéria recupera o cofre sem inventar a matéria', () => {
  const root = tempDir('mesa-684-boot-dentro-path');
  const {texto, vault, courses} = arquivoCompleto(root);
  const truncado = cobre(texto, texto.indexOf(escapado(courses[0].path)) + 8);
  const {config, notices} = bootDe(root, truncado);
  assert.equal(config.vaultPath, vault);
  assert.deepEqual(config.courses, [], 'matéria pela metade não nasce');
  assert.equal(notices[0].recovered, true);
});

test('#684: truncado dentro do vaultPath semeia do zero com o aviso antigo', () => {
  const root = tempDir('mesa-684-boot-sem-vault');
  const {texto, vault} = arquivoCompleto(root);
  const truncado = cobre(texto, texto.indexOf(escapado(vault)) + 5);
  const {file, config, notices} = bootDe(root, truncado);
  assert.equal(config.vaultPath, '', 'nada legível: a primeira abertura continua como na #664');
  assert.deepEqual(config.courses, []);
  assert.equal(notices[0].recovered, false, 'nada foi restaurado: o aviso é o de cópia guardada');
  assert.equal(fs.existsSync(file), false, 'a semente vazia não é gravada por cima da cópia');
  assert.equal(fs.readFileSync(path.join(root, notices[0].name), 'utf8'), truncado);
});

test('#684: arquivo vazio no boot vai para a cópia e semeia do zero', () => {
  const root = tempDir('mesa-684-boot-vazio');
  const {file, config, notices} = bootDe(root, '');
  assert.equal(config.vaultPath, '');
  assert.equal(notices[0].recovered, false);
  assert.equal(fs.readFileSync(path.join(root, notices[0].name), 'utf8'), '', 'os bytes (zero) estão na cópia');
  assert.equal(fs.existsSync(file), false);
});

test('#684: arquivo binário no boot fica byte a byte na cópia e semeia do zero', () => {
  const root = tempDir('mesa-684-boot-binario');
  const bytes = Buffer.from([0x00, 0x9f, 0x92, 0x96, 0xff, 0xfe, 0x7b, 0x22]);
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, bytes);
  const notices = [];
  const config = loadBootConfig({configFile: file, env: {}, persist: true, home: root, corruptNotice: (name, recovered) => notices.push({name, recovered})});
  assert.equal(config.vaultPath, '');
  assert.equal(notices[0].recovered, false);
  assert.deepEqual(fs.readFileSync(path.join(root, notices[0].name)), bytes, 'a cópia é os mesmos bytes, sem decodificar por cima');
  assert.equal(fs.existsSync(file), false);
});

test('#684: BOM com truncado recupera no boot igual ao arquivo sem BOM', () => {
  const root = tempDir('mesa-684-boot-bom');
  const {texto, vault} = arquivoCompleto(root);
  const inicioGeo = texto.indexOf('"geo"');
  const truncado = '\uFEFF' + cobre(texto, texto.lastIndexOf('{', inicioGeo));
  const {config, notices} = bootDe(root, truncado);
  assert.equal(config.vaultPath, vault);
  assert.deepEqual(config.courses.map((course) => course.id), ['calc']);
  assert.equal(notices[0].recovered, true);
  assert.equal(fs.readFileSync(path.join(root, notices[0].name), 'utf8'), truncado, 'a cópia guarda até o BOM');
});

test('#684: recuperação é idempotente — três boots, uma cópia, mesma config', () => {
  const root = tempDir('mesa-684-boot-idempotente');
  const {texto} = arquivoCompleto(root);
  const inicioGeo = texto.indexOf('"geo"');
  const truncado = cobre(texto, texto.lastIndexOf('{', inicioGeo));
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, truncado);
  const notices = [];
  const boot = () => loadBootConfig({configFile: file, env: {}, persist: true, home: root, corruptNotice: (name, recovered) => notices.push({name, recovered})});
  const primeiro = boot();
  const segundo = boot();
  const terceiro = boot();
  assert.deepEqual(segundo, primeiro, 'o segundo boot lê a config recuperada');
  assert.deepEqual(terceiro, primeiro, 'o terceiro boot continua igual');
  assert.equal(notices.length, 1, 'o aviso de recuperação sai só no boot que recuperou');
  const copias = fs.readdirSync(root).filter((name) => name.includes('.corrompido-'));
  assert.equal(copias.length, 1, 'nenhuma quarentena duplicada nasceu');
  assert.equal(fs.readFileSync(path.join(root, copias[0]), 'utf8'), truncado, 'a cópia nunca é reescrita');
  assert.deepEqual(fs.readdirSync(root).sort(), [...copias, 'config.json'].sort(), 'nenhum arquivo novo além da config recuperada');
});

test('#684: sem persistir, recuperar duas vezes dá o mesmo e não duplica a cópia', () => {
  const root = tempDir('mesa-684-boot-sem-persistir');
  const {texto, vault} = arquivoCompleto(root);
  const inicioGeo = texto.indexOf('"geo"');
  const truncado = cobre(texto, texto.lastIndexOf('{', inicioGeo));
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, truncado);
  const notices = [];
  const boot = () => loadBootConfig({configFile: file, env: {}, persist: false, home: root, corruptNotice: (name, recovered) => notices.push({name, recovered})});
  const primeiro = boot();
  const segundo = boot();
  assert.equal(primeiro.vaultPath, vault);
  assert.deepEqual(segundo, primeiro, 'a segunda leitura recupera o mesmo da cópia');
  assert.equal(fs.existsSync(file), false, 'sem persistir, o config.json não nasce');
  assert.equal(fs.readdirSync(root).filter((name) => name.includes('.corrompido-')).length, 1);
  assert.equal(notices.length, 2, 'sem config salva, o aviso volta a cada boot (#664)');
  assert.ok(notices.every((notice) => notice.recovered), 'nos dois boots o aviso diz que recuperou');
});

test('#684: LEARNING_VAULT do ambiente vence o recuperado e o aviso é o de cópia guardada', () => {
  const root = tempDir('mesa-684-boot-env');
  const {texto} = arquivoCompleto(root);
  const inicioGeo = texto.indexOf('"geo"');
  const truncado = cobre(texto, texto.lastIndexOf('{', inicioGeo));
  const envVault = path.join(root, 'cofre-do-ambiente');
  const {file, config, notices} = bootDe(root, truncado, {env: {LEARNING_VAULT: envVault}});
  assert.equal(config.vaultPath, envVault, 'o cofre do ambiente continua mandando nesta execução');
  assert.equal(notices[0].recovered, false, 'nesta execução nada do truncado foi semeado');
  assert.equal(fs.existsSync(file), false, 'o ramo do ambiente não grava o config');
});

test('#684: runtimePath sozinho legível é recuperado e gravado', () => {
  const root = tempDir('mesa-684-boot-runtime-sozinho');
  const runtime = path.join(root, 'runtime-sozinho');
  const truncado = `{"runtimePath":${JSON.stringify(runtime)},"courses":[{"id":"calc","name":"Cálculo","path":"/cof`;
  const {file, config, notices} = bootDe(root, truncado);
  assert.equal(config.runtimePath, runtime, 'o runtime legível não volta para o padrão');
  assert.equal(config.vaultPath, '');
  assert.deepEqual(config.courses, []);
  assert.equal(notices[0].recovered, true);
  assert.equal(readConfig(file).runtimePath, runtime, 'o config gravado guarda o runtime recuperado');
});

test('#684: arquivo válido continua intacto — sem cópia, sem aviso, sem reescrita', () => {
  const root = tempDir('mesa-684-boot-valido');
  const {texto} = arquivoCompleto(root);
  const {file, config, notices} = bootDe(root, texto);
  assert.deepEqual(config.courses.map((course) => course.id), ['calc', 'geo', 'fis']);
  assert.deepEqual(notices, []);
  assert.equal(fs.readFileSync(file, 'utf8'), texto);
  assert.deepEqual(fs.readdirSync(root), ['config.json']);
});

test('#684: as duas frases do aviso cabem em 80 caracteres nos dois idiomas', () => {
  const sample = 'config.json.corrompido-2026-12-08';
  for (const name of ['pt-BR.json', 'en.json']) {
    const catalog = JSON.parse(fs.readFileSync(path.join(deskDir, 'src', 'locales', name), 'utf8'));
    for (const key of ['config.corruptBackedUp', 'config.corruptRecovered']) {
      const phrase = catalog[key];
      assert.ok(phrase?.includes('{file}'), `${name}: ${key} nomeia onde a cópia ficou`);
      const rendered = phrase.replace('{file}', sample);
      assert.ok(rendered.length <= 80, `${name}: ${key} renderizada tem ${rendered.length} caracteres; esperado no máximo 80`);
    }
    assert.match(catalog['config.corruptRecovered'], /restaurad|restored/i, `${name}: a frase de recuperação diz que o legível voltou`);
  }
});

/* Revisão da PR #743: F1 — o normalize do probe/merge estoura a pilha com
   matérias demais (o núcleo recursa por matéria) e o erro subia pelo boot:
   a Mesa não abria em nenhum boot, com a cópia sempre lá. */
/* Sob o Stryker (#750) este teste pula: o estouro real custa ~23 s por
   rodada (a varredura de identidade do núcleo é quadrática até a pilha
   estourar) e o mutante roda a suíte inteira a cada troca — era o
   ETIMEDOUT do desk-boot-config. A suíte normal mantém o teste cheio. */
test('#743-F1: config com matérias demais semeia sem crash e com o aviso antigo', (t) => {
  if (process.env.SUMMA_MUTANTES) return t.skip('custo quadrático do estouro real não cabe por mutante (#750)');
  const root = tempDir('mesa-684-f1-estouro');
  const file = path.join(root, 'config.json');
  const conteudo = JSON.stringify({
    vaultPath: '/cofre',
    courses: Array.from({length: 12000}, (_, i) => ({id: `curso-${i}`, path: `/cofre/Courses/Curso ${i}`})),
  });
  fs.writeFileSync(file, conteudo);
  const notices = [];
  let config;
  assert.doesNotThrow(() => {
    config = loadBootConfig({configFile: file, env: {}, persist: true, home: root, corruptNotice: (name, recovered) => notices.push({name, recovered})});
  }, 'o RangeError do núcleo não pode derrubar o boot');
  assert.equal(config.vaultPath, '', 'cai na semente, como a config ilegível da #664');
  assert.deepEqual(config.courses, []);
  assert.equal(notices.length, 1);
  assert.equal(notices[0].recovered, false, 'nada foi restaurado: o aviso é o de cópia guardada');
  assert.equal(fs.readFileSync(path.join(root, notices[0].name), 'utf8'), conteudo, 'a cópia guarda os bytes originais');
});

/* F2 — a cópia mais nova se escolhe pela data e pelo sufixo numérico:
   como texto, -10 perdia para -9 e o boot recuperava o cofre errado. */
test('#743-F2: entre -2 e -10, a mais nova é a -10 e é dela que recupera', () => {
  const root = tempDir('mesa-684-f2-ordem');
  const file = path.join(root, 'config.json');
  for (let n = 2; n <= 10; n++) {
    const copia = `{"vaultPath":"/cofre-${n}","courses":[{"id":"c${n}","path":"/p${n}"}`;
    fs.writeFileSync(`${file}.corrompido-2026-12-09-${n}`, copia);
  }
  assert.equal(newestCorruptConfigBackup(file), 'config.json.corrompido-2026-12-09-10', '-10 vence a ordenação');
  const notices = [];
  const config = loadBootConfig({configFile: file, env: {}, persist: true, home: root, corruptNotice: (name, recovered) => notices.push({name, recovered})});
  assert.equal(config.vaultPath, '/cofre-10', 'o recuperado é o da cópia mais nova');
  assert.deepEqual(config.courses.map((course) => course.id), ['c10']);
  assert.equal(notices[0].recovered, true);
});

/* F3 — valor completo de tipo errado não vira string inventada na recuperação. */
test('#743-F3: salvage descarta número em vaultPath e path e id não-string', () => {
  const truncado = '{"vaultPath":42,"runtimePath":"/r","courses":[{"id":"a","path":123},{"id":"b","path":"/q"},{"id":7,"path":"/x"}],';
  assert.deepEqual(recoverCorruptConfigText(truncado), {runtimePath: '/r', courses: [{id: 'b', path: '/q'}]}, 'só o que é string entra; o resto é descartado');
});

test('#743-F3: matéria com path numérico não nasce curso fantasma no boot', () => {
  const root = tempDir('mesa-684-f3-fantasma');
  const truncado = '{"vaultPath":"/cofre","courses":[{"id":"a","path":123},{"id":"b","path":"/q"}]}';
  const {config, notices} = bootDe(root, truncado.slice(0, -1));
  assert.deepEqual(config.courses, [{id: 'b', name: 'b', path: '/q'}], 'o "123" não vira matéria');
  assert.equal(config.vaultPath, '/cofre');
  assert.equal(notices[0].recovered, true);
});

/* F4a — só o runtimePath legível, com LEARNING_DESK_RUNTIME definido: o
   ambiente vence, então nada foi recuperado. */
test('#743-F4a: runtimePath sozinho com LEARNING_DESK_RUNTIME não conta como recuperado', () => {
  const root = tempDir('mesa-684-f4a-runtime');
  const envRuntime = path.join(root, 'runtime-do-ambiente');
  const truncado = '{"runtimePath":"/runtime-salvado","courses":[{"id":"calc","path":"/cof';
  const {file, config, notices} = bootDe(root, truncado, {env: {LEARNING_DESK_RUNTIME: envRuntime}});
  assert.equal(config.runtimePath, envRuntime, 'o runtime do ambiente continua mandando');
  assert.equal(notices[0].recovered, false, 'nada sobreviveu do salvado: aviso antigo');
  assert.equal(fs.existsSync(file), false, 'nada recuperado, nada gravado');
});

/* F4b — vaultPath só com espaços é ausente: não conta como recuperado. */
test('#743-F4b: vaultPath só com espaços não é recuperado nem persistido', () => {
  const root = tempDir('mesa-684-f4b-espacos');
  const truncado = '{"vaultPath":"   ","courses":[{"id":"calc","path":"/cof';
  const {file, config, notices} = bootDe(root, truncado);
  assert.equal(config.vaultPath, '', 'espaços não viram cofre');
  assert.equal(notices[0].recovered, false);
  assert.equal(fs.existsSync(file), false, 'a config de espaços não é gravada como recuperada');
});

/* F5 — o boot normaliza o recuperado uma vez só: o aviso de duplicada sai
   uma vez no log. */
test('#743-F5: duplicada na recuperação é registrada uma única vez', () => {
  const root = tempDir('mesa-684-f5-duplicada');
  const truncado = '{"vaultPath":"/cofre","courses":[{"id":"a","path":"/p1"},{"id":"a","path":"/p2"}],';
  const logs = [];
  setDuplicateCourseLog((line) => logs.push(line));
  try {
    const {config} = bootDe(root, truncado);
    assert.deepEqual(config.courses.map((course) => course.path), ['/p1'], 'a primeira vence (#706)');
  } finally {
    setDuplicateCourseLog(null);
  }
  assert.equal(logs.length, 1, `esperado 1 registro de duplicada; recebido ${logs.length}: ${logs.join(' | ')}`);
  assert.match(logs[0], /config\.courseDuplicateDropped/);
});
