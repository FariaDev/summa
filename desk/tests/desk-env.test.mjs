/* O ambiente compartilhado dos testes de janela não pode alcançar o OpenCode
   real nem os XDG/AppData da pessoa: o `serve` lê `auth.json`, sessões e cache
   desses caminhos (#531; a corrida da primeira subida é a #538). Este teste é
   só Node — sem Electron — e falha se um diretório escapar do runtime. */
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {deskEnv} from './helpers.mjs';

const RUNTIME = path.join(os.tmpdir(), 'summa-desk-env-teste');
const DIRETORIOS = [
  ['HOME', []],
  ['USERPROFILE', []],
  ['XDG_CONFIG_HOME', ['.config']],
  ['XDG_DATA_HOME', ['.local', 'share']],
  ['XDG_STATE_HOME', ['.local', 'state']],
  ['XDG_CACHE_HOME', ['.cache']],
  ['APPDATA', ['AppData', 'Roaming']],
  ['LOCALAPPDATA', ['AppData', 'Local']],
];
const CONFIG_DO_OPENCODE = [
  'OPENCODE_CONFIG',
  'OPENCODE_CONFIG_CONTENT',
  'OPENCODE_CONFIG_DIR',
  'OPENCODE_PERMISSION',
  'OPENCODE_CLI_CONFIG_CONTENT',
];

test('deskEnv deixa XDG e AppData dentro do runtime', () => {
  const env = deskEnv(RUNTIME, {}, false);
  for (const [nome, partes] of DIRETORIOS) {
    assert.equal(path.resolve(env[nome]), path.resolve(RUNTIME, ...partes), `${nome} dentro do runtime`);
  }
});

test('deskEnv apaga a config do OpenCode que viesse do ambiente ou do extra', () => {
  const extra = Object.fromEntries(CONFIG_DO_OPENCODE.map((nome) => [nome, `/real/${nome.toLowerCase()}`]));
  const env = deskEnv(RUNTIME, extra, false);
  for (const nome of CONFIG_DO_OPENCODE) {
    assert.equal(env[nome], undefined, `${nome} não passa para o filho`);
  }
});
