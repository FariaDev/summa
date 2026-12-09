// Exportação da conversa ativa (#43 fase 2: saiu do main.cjs). Só o caminho Pi
// no runtime de teste, que grava sem abrir diálogo.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fakeIpcMain} from './fake-electron-shell.mjs';

const require = createRequire(import.meta.url);
const {registerChatExportHost} = require('../chat-export-host.cjs');
const conversations = require('../src/agents/conversations.cjs');

const dirs = [];
after(() => { for (const dir of dirs) fs.rmSync(dir, {recursive: true, force: true}); });

test('export-chat grava o Markdown da sessão Pi em runtime/exported', async () => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-export-'));
  dirs.push(runtime);
  const session = path.join(runtime, 's.jsonl');
  fs.writeFileSync(session, [
    {message: {role: 'user', content: [{type: 'text', text: 'Quanto é o limite?'}, {type: 'image'}]}},
    {message: {role: 'assistant', content: [{type: 'text', text: 'Vale 1.'}]}},
    {message: {role: 'toolResult', content: [{type: 'text', text: 'oculto'}]}},
  ].map(line => JSON.stringify(line)).join('\n') + '\nnão é json\n');
  const ipcMain = fakeIpcMain();
  const labels = {'export.you': 'Você', 'export.imageAttached': '[imagem]', 'export.exportedOn': 'em {date}'};
  const live = {config: {}, courses: [{id: 'calc', name: 'Cálculo/1'}], courseId: 'calc', session, bridge: null, win: null,
    languageHost: {t: (key, args) => (labels[key] || key).replace('{date}', args?.date || '')}};
  registerChatExportHost({ipcMain, live, runtime, envRuntime: runtime, dialog: null, shell: null, appendLog: () => {}, engine: () => 'pi', testClaudeSdkLoader: () => null});
  const result = await ipcMain.invoke('export-chat');
  assert.equal(result.saved, true);
  assert.equal(path.dirname(result.file), path.join(runtime, 'exported'));
  assert.match(path.basename(result.file), /^Mesa — Cálculo-1 — /);
  const body = fs.readFileSync(result.file, 'utf8');
  assert.match(body, /^# Summa — Cálculo\/1/);
  assert.match(body, /## Você\n\nQuanto é o limite\?\n\[imagem\]/);
  assert.match(body, /## Pi\n\nVale 1\./);
  assert.doesNotMatch(body, /oculto/);
});

test('export-chat do descritor nativo continua lendo o conteúdo completo (#121)', async () => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-export-native-'));
  dirs.push(runtime);
  const session = conversations.createNativeConversation({runtime, courseId: 'calc', engine: 'claude'});
  const long = 'saída completa da ferramenta; '.repeat(800);
  conversations.updateNativeConversation(session, {messages: [
    {role: 'user', content: [{type: 'text', text: 'Pergunta'}, {type: 'image', data: Buffer.from('img').toString('base64'), mimeType: 'image/png'}]},
    {role: 'assistant', content: [{type: 'text', text: `Resposta inteira ${'com detalhe; '.repeat(500)}`}]},
    {role: 'toolResult', content: [{type: 'text', text: long}], toolCallId: 't1'},
  ]}, {runtime});
  const before = fs.readFileSync(session, 'utf8');
  const ipcMain = fakeIpcMain();
  const labels = {'export.you': 'Você', 'export.imageAttached': '[imagem]', 'export.exportedOn': 'em {date}'};
  const live = {config: {}, courses: [{id: 'calc', name: 'Cálculo'}], courseId: 'calc', session, bridge: null, win: null,
    languageHost: {t: (key, args) => (labels[key] || key).replace('{date}', args?.date || '')}};
  registerChatExportHost({ipcMain, live, runtime, envRuntime: runtime, dialog: null, shell: null, appendLog: () => {}, engine: () => 'claude', testClaudeSdkLoader: () => null});
  const result = await ipcMain.invoke('export-chat');
  const body = fs.readFileSync(result.file, 'utf8');
  assert.match(body, /Resposta inteira com detalhe;/, 'o texto do assistente sai inteiro');
  assert.ok(body.includes('com detalhe; '.repeat(500).trim()), 'nada do texto foi truncado');
  assert.match(body, /\[imagem\]/, 'a imagem continua marcada no export');
  assert.equal(fs.readFileSync(session, 'utf8'), before, 'o descritor não muda ao exportar');
});

test('export-chat do Pi não mostra a marca nem a frase do envio só com imagem (#109)', async () => {
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-export-so-imagem-'));
  dirs.push(runtime);
  const session = path.join(runtime, 's.jsonl');
  fs.writeFileSync(session, [
    {message: {role: 'user', content: [{type: 'text', text: '[Só imagem]\nResponda de acordo com a imagem que mandei.'}, {type: 'image'}]}},
    {message: {role: 'assistant', content: [{type: 'text', text: 'Vejo uma reta.'}]}},
  ].map(line => JSON.stringify(line)).join('\n') + '\n');
  const ipcMain = fakeIpcMain();
  const labels = {'export.you': 'Você', 'export.imageAttached': '[imagem]', 'export.exportedOn': 'em {date}'};
  const live = {config: {}, courses: [{id: 'calc', name: 'Cálculo'}], courseId: 'calc', session, bridge: null, win: null,
    languageHost: {t: (key, args) => (labels[key] || key).replace('{date}', args?.date || '')}};
  registerChatExportHost({ipcMain, live, runtime, envRuntime: runtime, dialog: null, shell: null, appendLog: () => {}, engine: () => 'pi', testClaudeSdkLoader: () => null});
  const result = await ipcMain.invoke('export-chat');
  const body = fs.readFileSync(result.file, 'utf8');
  assert.match(body, /## Você\n\n\[imagem\]\n/, 'a bolha do envio só com imagem leva só a imagem');
  assert.doesNotMatch(body, /\[Só imagem\]/, 'a marca interna não sai no arquivo');
  assert.doesNotMatch(body, /Responda de acordo/, 'a frase padrão não sai no arquivo');
  assert.match(body, /## Pi\n\nVejo uma reta\./);
});
