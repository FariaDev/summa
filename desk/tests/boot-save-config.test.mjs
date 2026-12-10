// `save-config` (boot-ipc-host): com `LEARNING_DESK_RUNTIME` o main liga
// `persistConfig=false`, mas o `config.json` semeado naquela pasta é a config
// da vez — o Salvar explícito tem de gravar nele e, se a gravação falha
// (arquivo virar diretório, pasta sem permissão), a exceção sobe localizada
// para o renderer mostrar no `#settings-error` (achado 3 da rodada 3).
// Sem arquivo e sem persistência, nada é escrito, como antes.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createBootIpcHost} from '../src/boot-ipc-host.mts';

const require = createRequire(import.meta.url);
const {normalize} = require('../config.cjs');

const dirs = [];
after(() => { for (const dir of dirs) fs.rmSync(dir, {recursive: true, force: true}); });
function tempDir(tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `mesa-saveconfig-${tag}-`));
  dirs.push(dir);
  return dir;
}

/* Deps mínimas do `registerSaveConfig`, com o canal capturado para disparar. */
function fakeSaveConfig(rt, {persistConfig, configFile}) {
  const handlers = {};
  const logs = [];
  const live = {
    config: normalize({vaultPath: rt, runtimePath: rt, courses: [{id: 'calc', name: 'Cálculo I', path: rt}]}),
    courses: [{id: 'calc', name: 'Cálculo I', path: rt}],
    courseId: 'calc',
  };
  const host = createBootIpcHost({
    registrar: {handle: (channel, fn) => { handlers[channel] = fn; }},
    live,
    testMode: true,
    freeId: 'mesa-free',
    message: (key, args) => (args?.code ? `${key}:${args.code}` : key),
    appendLog: (area, line) => logs.push(`${area}:${line}`),
    withHostNav: (fn) => fn(),
    assertIdle: async () => {},
    persist: () => {},
    stopBridge: () => {},
    applyCourse: () => {},
    applyFreeCourse: () => {},
    buildMenu: () => {},
    initialData: () => ({ok: true}),
    executables: () => ({keepSaved: (next) => next}),
    runtime: rt,
    configFile,
    persistConfig,
  });
  host.registerSaveConfig();
  return {save: handlers['save-config'], live, logs};
}

const nextConfig = (rt) => ({
  vaultPath: rt, runtimePath: rt,
  courses: [{id: 'calc', name: 'Cálculo I alterado', path: rt}],
});

test('sem persistConfig, o config.json semeado é gravado na hora do Salvar', async () => {
  const rt = tempDir('existe');
  const configFile = path.join(rt, 'config.json');
  fs.writeFileSync(configFile, JSON.stringify({vaultPath: rt, courses: [{id: 'calc', name: 'Cálculo I', path: rt}]}));
  const {save, live, logs} = fakeSaveConfig(rt, {persistConfig: false, configFile});
  const data = await save({}, nextConfig(rt), {});
  assert.deepEqual(data, {ok: true});
  assert.deepEqual(logs.filter((line) => line === 'config:configurações salvas'), ['config:configurações salvas'], 'o sucesso é registrado uma vez, depois da escrita');
  const disk = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  assert.equal(disk.courses[0].name, 'Cálculo I alterado', 'o disco recebe o nome novo');
  assert.equal(live.config.courses[0].name, 'Cálculo I alterado');
});

test('sem persistConfig e sem config.json, nada é escrito (comportamento anterior)', async () => {
  const rt = tempDir('ausente');
  const configFile = path.join(rt, 'config.json');
  const {save} = fakeSaveConfig(rt, {persistConfig: false, configFile});
  await save({}, nextConfig(rt), {});
  assert.equal(fs.existsSync(configFile), false, 'não cria arquivo onde nunca houve um');
});

test('com persistConfig, o config.json é criado quando falta', async () => {
  const rt = tempDir('cria');
  const configFile = path.join(rt, 'config.json');
  const {save} = fakeSaveConfig(rt, {persistConfig: true, configFile});
  await save({}, nextConfig(rt), {});
  assert.equal(JSON.parse(fs.readFileSync(configFile, 'utf8')).courses[0].name, 'Cálculo I alterado');
});

test('config.json virar diretório: a falha sobe localizada e a config viva não muda', async () => {
  const rt = tempDir('diretorio');
  const configFile = path.join(rt, 'config.json');
  fs.mkdirSync(configFile);
  const {save, live, logs} = fakeSaveConfig(rt, {persistConfig: false, configFile});
  /* O erro que sobe é a frase sem código nenhum (o código é diagnóstico):
     o texto da tela é o dos locales, conferido logo abaixo. */
  await assert.rejects(() => save({}, nextConfig(rt), {}), /err\.config\.writeFailed$/);
  assert.equal(live.config.courses[0].name, 'Cálculo I', 'a config em memória fica como estava');
  /* O código do `rename` sobre diretório fica no log: EISDIR no POSIX,
     EPERM no Windows (depois das tentativas do `atomicWrite`). */
  assert.ok(logs.some((line) => /config:falha ao salvar configurações: (EISDIR|EPERM|EACCES)/.test(line)), `a falha com código fica no log: ${logs.join(', ')}`);
  const pt = JSON.parse(fs.readFileSync(new URL('../src/locales/pt-BR.json', import.meta.url), 'utf8'));
  assert.equal(pt['err.config.writeFailed'], 'Não foi possível salvar as configurações. Confira as permissões da pasta e tente de novo; nada foi salvo.');
  const en = JSON.parse(fs.readFileSync(new URL('../src/locales/en.json', import.meta.url), 'utf8'));
  assert.equal(en['err.config.writeFailed'], 'Could not save the settings. Check the folder permissions and try again; nothing was saved.');
});

/* Rodada 4 (auditoria UI/UX, letra K): o avaliador deixou o config.json
   0444 e o diálogo fechou sem aviso. Com pasta gravável, a escrita atômica
   (temporário + rename) substitui o arquivo só leitura sem erro — o disco
   recebe o valor novo, então o silêncio é o correto. */
test('config.json 0444 com pasta gravável: o Salvar grava por cima e o disco tem o nome novo', {skip: process.platform === 'win32' && 'chmod não bloqueia escrita no Windows'}, async () => {
  const rt = tempDir('arquivo-ro');
  const configFile = path.join(rt, 'config.json');
  fs.writeFileSync(configFile, JSON.stringify({vaultPath: rt, courses: [{id: 'calc', name: 'Cálculo I', path: rt}]}));
  fs.chmodSync(configFile, 0o444);
  try {
    const {save, logs} = fakeSaveConfig(rt, {persistConfig: false, configFile});
    await save({}, nextConfig(rt), {});
    assert.equal(JSON.parse(fs.readFileSync(configFile, 'utf8')).courses[0].name, 'Cálculo I alterado', 'o rename substitui o arquivo só leitura');
    assert.ok(logs.includes('config:configurações salvas'), 'o sucesso é registrado');
  } finally { fs.chmodSync(configFile, 0o644); }
});

/* Rodada 4 (letra K): com a pasta só leitura o temporário não nasce, a
   escrita falha e o erro sobe localizado — o disco relido mantém o nome
   antigo (é esse estado que o #settings-error mostra na tela). */
test('pasta só leitura: a falha sobe localizada e o disco mantém o nome antigo', {skip: process.platform === 'win32' && 'chmod não bloqueia escrita no Windows'}, async () => {
  const rt = tempDir('pasta-ro');
  const configFile = path.join(rt, 'config.json');
  fs.writeFileSync(configFile, JSON.stringify({vaultPath: rt, courses: [{id: 'calc', name: 'Cálculo I', path: rt}]}));
  fs.chmodSync(rt, 0o555);
  try {
    const {save, live, logs} = fakeSaveConfig(rt, {persistConfig: false, configFile});
    await assert.rejects(() => save({}, nextConfig(rt), {}), /err\.config\.writeFailed$/);
    assert.equal(JSON.parse(fs.readFileSync(configFile, 'utf8')).courses[0].name, 'Cálculo I', 'nada foi salvo no disco');
    assert.equal(live.config.courses[0].name, 'Cálculo I', 'a config em memória fica como estava');
    assert.ok(logs.some((line) => /config:falha ao salvar configurações: EACCES/.test(line)), `a falha com código fica no log: ${logs.join(', ')}`);
  } finally { fs.chmodSync(rt, 0o755); }
});

test('com persistConfig, a falha de escrita também sobe localizada e nada é registrado como salvo', async () => {
  const rt = tempDir('diretorio-persist');
  const configFile = path.join(rt, 'config.json');
  fs.mkdirSync(configFile);
  const {save, live, logs} = fakeSaveConfig(rt, {persistConfig: true, configFile});
  await assert.rejects(() => save({}, nextConfig(rt), {}), /err\.config\.writeFailed$/);
  assert.equal(live.config.courses[0].name, 'Cálculo I', 'a config em memória fica como estava');
  assert.ok(!logs.includes('config:configurações salvas'), 'falha não se registra como salva');
  assert.ok(logs.some((line) => line.startsWith('config:falha ao salvar configurações: ')), `a falha com código fica no log: ${logs.join(', ')}`);
});
