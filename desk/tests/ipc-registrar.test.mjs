/* Registrador único de IPC (#633): remetente estranho é recusado em todo canal
   registrado pela Mesa, e nenhum `ipcMain.handle`/`on` cru resta fora do
   registrador (exceto a lista nomeada abaixo). A lista de canais nasce do
   registro — os pontos `registrar.handle/on` dos hosts migrados — nunca à mão:
   canal novo sem guarda reprova aqui sozinho. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createIpcRegistrar} from '../src/ipc-registrar.mts';
import {fakeIpcMain} from './fake-electron-shell.mjs';
import {ptT} from './pt-text.mjs';

/* Texto resolvido em pt-BR, como o `languageHost.t` que o main entrega. */
const message = ptT;
const deskDir = path.join(import.meta.dirname, '..');

const stranger = {sender: {id: 'janela-estranha'}, senderFrame: {id: 'frame-estranho'}};
const trustedEvent = {sender: {id: 'mesa'}, senderFrame: {id: 'mesa-main'}};

function registrarWith(allowSender) {
  const ipcMain = fakeIpcMain();
  return {ipcMain, registrar: createIpcRegistrar({ipcMain, allowSender, message})};
}

test('remetente estranho é recusado com senderDenied do catálogo; o da Mesa passa', () => {
  const {ipcMain, registrar} = registrarWith(event => event === trustedEvent);
  registrar.handle('canal-teste', (event, value) => ({event, value}));
  const handler = ipcMain.handlers.get('canal-teste');
  assert.throws(() => handler(stranger, 1), error => /canal-teste/.test(error.message) && /janela da Summa/.test(error.message));
  assert.deepEqual(handler(trustedEvent, 2), {event: trustedEvent, value: 2});
});

test('sem allowSender entregue, o registrador é fail-closed (nada responde)', () => {
  const ipcMain = fakeIpcMain();
  const registrar = createIpcRegistrar({ipcMain, message});
  registrar.handle('canal-sem-guarda', () => 'executou');
  assert.throws(() => ipcMain.handlers.get('canal-sem-guarda')(trustedEvent), /canal-sem-guarda/);
});

test('guarda própria por canal (janela escondida) vale no lugar da principal', () => {
  const renderEvent = {sender: {id: 'janela-de-render'}};
  const {ipcMain, registrar} = registrarWith(() => false);
  registrar.handle('canal-render', () => 'bytes', {allowSender: event => event?.sender?.id === 'janela-de-render'});
  assert.equal(ipcMain.handlers.get('canal-render')(renderEvent), 'bytes');
  assert.throws(() => ipcMain.handlers.get('canal-render')(trustedEvent), /canal-render/);
});

test('on: remetente estranho não ouve nada; o confiável ouve', () => {
  const heard = [];
  const {ipcMain, registrar} = registrarWith(event => event === trustedEvent);
  const wrapped = registrar.on('canal-on', (event, value) => heard.push(value));
  const stored = ipcMain.listeners.get('canal-on')[0];
  assert.equal(stored, wrapped);
  stored(stranger, 'estranho');
  stored(trustedEvent, 'mesa');
  assert.deepEqual(heard, ['mesa']);
  registrar.removeListener('canal-on', wrapped);
  assert.deepEqual(ipcMain.listeners.get('canal-on'), []);
});

test('channels() devolve o registro na ordem em que os hosts registraram', () => {
  const {registrar} = registrarWith(() => true);
  registrar.handle('primeiro', () => {});
  registrar.on('segundo', () => {});
  assert.deepEqual(registrar.channels(), [
    {channel: 'primeiro', kind: 'handle'},
    {channel: 'segundo', kind: 'on'},
  ]);
});

/* ---- inventário gerado do registro -------------------------------------- */

/* Exceções nomeadas (#633): nenhuma — os 7 hosts diferidos pela #742
   migraram nas três fatias da #745 (`tutor-prompt-host.cjs` e
   `chat-export-host.cjs` na 1; `study-records-host.cjs` e `sidechat-host.cjs`
   na 2; `tutor-session-ipc.cjs`, `ambitus-bridge-wiring.cjs` e
   `src/livros/tutor-host.cjs` na 3), e `secao-quiz.cjs` /
   `review-proposal-host.cjs` migraram quando a #704 entrou na main. O mapa
   fica vazio de propósito: arquivo novo com `ipcMain` cru reprova no ban
   abaixo sem precisar de lista. */
const RAW_EXCEPTIONS = new Map();

/* Varredura do desk/ inteiro, não só de `src/` e dos `.cjs` da raiz: host novo
   em pasta nova (ou `.mjs` solto na raiz) não pode nascer fora do inventário.
   Fora ficam testes, scripts (ferramenta fora do runtime do app: bancada e
   `measure-*` têm ipcMain próprio), artefato gerado, assets e templates. */
const CODIGO_FORA_DO_RUNTIME = new Set(['tests', 'node_modules', 'generated', '.runtime', 'assets', 'templates', 'scripts']);

function productionFiles() {
  const files = [];
  const walk = (dir, relDir) => {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!CODIGO_FORA_DO_RUNTIME.has(entry.name)) walk(path.join(dir, entry.name), rel);
      } else if (/\.(cjs|mjs|mts)$/.test(entry.name)) files.push(rel);
    }
  };
  walk(deskDir, '');
  return files.sort();
}

/* Canal em template (`canal-${x}`) não entra no inventário: o grupo backtick
   é recolhido só para reprovar em `unresolved`, nunca para liberar. */
const CALL = /registrar\??\.(handle|on)\(\s*(?:'([^']+)'|"([^"]+)"|`([^`]*)`|([A-Za-z_$][\w$]*))/g;
const CONST_STRING = /const\s+([A-Za-z_$][\w$]*)\s*=\s*'([^']+)'/g;

function channelsFromFile(source, rel) {
  const constants = new Map([...source.matchAll(CONST_STRING)].map(match => [match[1], match[2]]));
  const found = new Map();
  const unresolved = [];
  const note = (channel, kind) => {
    const known = found.get(channel);
    assert.ok(!known || known === kind, `${rel}: canal ${channel} com dois tipos (${known}/${kind})`);
    found.set(channel, kind);
  };
  /* helper local: `function handle(canal, acao) { registrar.handle(canal, ...) }` */
  const helpers = new Map();
  const helperParams = new Set();
  for (const match of source.matchAll(/function\s+(\w+)\s*\(\s*(\w+)[^)]*\)\s*\{\s*registrar\??\.(handle|on)\(\2\b/g)) {
    helpers.set(match[1], match[3]);
    helperParams.add(match[2]);
  }
  for (const [name, kind] of helpers) {
    for (const call of source.matchAll(new RegExp(`\\b${name}\\(\\s*'([^']+)'`, 'g'))) note(call[1], kind);
  }
  /* laço sobre tabela de canais: `for (const [channel, fn] of channels) registrar.handle(channel, ...)` */
  const loopArrays = new Map();
  for (const match of source.matchAll(/for\s*\(\s*const\s+\[\s*(\w+)[^\]]*\]\s+of\s+(\w+)\s*\)\s*(?:\{\s*)?registrar\??\.(handle|on)\(\1\b/g)) {
    loopArrays.set(match[1], {array: match[2], kind: match[3]});
  }
  for (const {array, kind} of loopArrays.values()) {
    const definition = new RegExp(`const\\s+${array}\\s*=\\s*\\[([\\s\\S]*?)\\];`).exec(source);
    assert.ok(definition, `${rel}: tabela de canais ${array} não achada`);
    for (const pair of definition[1].matchAll(/\[\s*'([^']+)'\s*,/g)) note(pair[1], kind);
  }
  for (const match of source.matchAll(CALL)) {
    const [, kind, single, double, template, ident] = match;
    if (template !== undefined) unresolved.push(`${rel}: ${match[0]}`);
    else if (single || double) note(single ?? double, kind);
    else if (constants.has(ident)) note(constants.get(ident), kind);
    else if (helperParams.has(ident)) { /* as chamadas do helper já recolhidas acima */ }
    else if ([...loopArrays.keys()].includes(ident)) { /* idem */ }
    else if (source.includes(ident)) unresolved.push(`${rel}: ${match[0]}`);
  }
  /* Alias e desestruturação do registrador (`const r = registrar`,
     `const {handle} = registrar`): o canal segue guardado em runtime, mas
     tem de entrar no inventário como qualquer `registrar.handle`. */
  const escapeNome = nome => nome.replaceAll('$', '\\$');
  const aliases = new Set([...source.matchAll(/\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*(?:[A-Za-z_$][\w$]*\.)?registrar\b/g)].map(match => match[1]));
  for (const alias of aliases) {
    if (alias === 'registrar') continue;
    for (const match of source.matchAll(new RegExp(`\\b${escapeNome(alias)}\\??\\.(handle|on)\\(\\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z_$][\\w$]*))`, 'g'))) {
      const [, kind, single, double, ident] = match;
      if (single || double) note(single ?? double, kind);
      else if (constants.has(ident)) note(constants.get(ident), kind);
      else if (source.includes(ident)) unresolved.push(`${rel}: ${match[0]}`);
    }
  }
  const destructured = new Map();
  for (const match of source.matchAll(/\bconst\s*\{([^}]*)\}\s*=\s*(?:[A-Za-z_$][\w$]*\.)?registrar\b/g)) {
    for (const member of match[1].split(',')) {
      const parsed = /^\s*(handle|on)(?:\s*:\s*([A-Za-z_$][\w$]*))?\s*$/.exec(member);
      if (parsed) destructured.set(parsed[2] ?? parsed[1], parsed[1]);
    }
  }
  for (const [bare, kind] of destructured) {
    for (const match of source.matchAll(new RegExp(`\\b${escapeNome(bare)}\\(\\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z_$][\\w$]*))`, 'g'))) {
      const [, single, double, ident] = match;
      if (single || double) note(single ?? double, kind);
      else if (constants.has(ident)) note(constants.get(ident), kind);
      else if (source.includes(ident)) unresolved.push(`${rel}: ${match[0]}`);
    }
  }
  return {found, unresolved};
}

function registeredChannels() {
  const channels = new Map();
  const unresolved = [];
  for (const rel of productionFiles()) {
    if (RAW_EXCEPTIONS.has(rel) || rel === 'src/ipc-registrar.mts') continue;
    const {found, unresolved: pending} = channelsFromFile(fs.readFileSync(path.join(deskDir, rel), 'utf8'), rel);
    unresolved.push(...pending);
    for (const [channel, kind] of found) {
      assert.ok(!channels.has(channel), `canal ${channel} registrado duas vezes (ver ${rel})`);
      channels.set(channel, kind);
    }
  }
  assert.deepEqual(unresolved, [], 'todo ponto de registro precisa resolver o canal');
  return channels;
}

test('todo canal do registro recusa remetente estranho e aceita o da Mesa', () => {
  const channels = registeredChannels();
  assert.ok(channels.size > 100, `inventário vazio demais (${channels.size}) — a extração quebrou`);
  for (const [channel, kind] of channels) {
    const {ipcMain, registrar} = registrarWith(event => event === trustedEvent);
    let heard = 0;
    const probe = () => {
      heard += 1;
      return 'sentinela';
    };
    if (kind === 'handle') {
      registrar.handle(channel, probe);
      const handler = ipcMain.handlers.get(channel);
      assert.throws(() => handler(stranger), new RegExp(`Pedido recusado em ${channel}:`), `${channel} aceitou remetente estranho`);
      assert.equal(handler(trustedEvent), 'sentinela', `${channel} recusou a janela principal`);
    } else {
      registrar.on(channel, probe);
      const stored = ipcMain.listeners.get(channel)[0];
      stored(stranger);
      assert.equal(heard, 0, `${channel} (on) ouviu remetente estranho`);
      stored(trustedEvent);
      assert.equal(heard, 1, `${channel} (on) não ouviu a janela principal`);
    }
    assert.deepEqual(registrar.channels(), [{channel, kind}]);
  }
});

/* Ban do identificador (#742, revisão): varrer o literal `ipcMain.handle(`
   deixava passar alias, destructuring, colchetes, handleOnce/once/
   removeHandler, bind, require com outro nome e quebra de linha antes do
   ponto. A regra simples: fora do registrador, do main que o cria e das
   exceções nomeadas, o identificador `ipcMain` não aparece em código de
   produção — comentário e string não contam (JSDoc pode citá-lo). */

/* Tira comentários (respeitando strings e regex pela heurística do token
   anterior) e devolve duas visões: o código com strings trocadas por '' e o
   código com as strings intactas (para o acesso por colchetes ['ipcMain']). */
function codeViews(source) {
  let limpo = '';
  let comStrings = '';
  let prev = '';
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1] ?? '';
    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i++;
      limpo += '\n'; comStrings += '\n'; continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) { if (source[i] === '\n') { limpo += '\n'; comStrings += '\n'; } i++; }
      i++;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      let j = i + 1;
      while (j < source.length) {
        if (source[j] === '\\') { j += 2; continue; }
        if (source[j] === ch) break;
        j++;
      }
      comStrings += source.slice(i, j + 1);
      limpo += "''";
      prev = 'x';
      i = j;
      continue;
    }
    if (ch === '/' && /[({[,;:!&|?+\-*/%=<>~^]/.test(prev)) {
      let j = i + 1;
      let inClass = false;
      while (j < source.length) {
        if (source[j] === '\\') { j += 2; continue; }
        if (source[j] === '[') inClass = true;
        else if (source[j] === ']') inClass = false;
        else if (source[j] === '/' && !inClass) break;
        else if (source[j] === '\n') break;
        j++;
      }
      comStrings += source.slice(i, Math.min(j + 1, source.length));
      limpo += "''";
      prev = 'x';
      i = j;
      continue;
    }
    limpo += ch;
    comStrings += ch;
    if (!/\s/.test(ch)) prev = ch;
  }
  return {limpo, comStrings};
}

/* Arquivos (relativos ou absolutos) cujo código menciona o ipcMain cru:
   o identificador solto no código limpo, ou o acesso por colchetes. */
function arquivosComIpcMainCru(arquivos) {
  const offenders = [];
  for (const arquivo of arquivos) {
    const source = fs.readFileSync(arquivo, 'utf8');
    const {limpo, comStrings} = codeViews(source);
    if (/\bipcMain\b/.test(limpo) || /\[\s*['"`]ipcMain['"`]/.test(comStrings)) offenders.push(arquivo);
  }
  return offenders;
}

test('o identificador ipcMain não aparece em produção fora do registrador, do main e das exceções', () => {
  const alvo = productionFiles()
    .filter(rel => !RAW_EXCEPTIONS.has(rel) && rel !== 'src/ipc-registrar.mts' && rel !== 'main.cjs')
    .map(rel => path.join(deskDir, rel));
  const offenders = arquivosComIpcMainCru(alvo).map(arquivo => path.relative(deskDir, arquivo).split(path.sep).join('/'));
  assert.deepEqual(offenders, []);
  for (const rel of RAW_EXCEPTIONS.keys()) {
    const source = fs.readFileSync(path.join(deskDir, rel), 'utf8');
    const {limpo} = codeViews(source);
    assert.ok(/\bipcMain\b/.test(limpo), `${rel} saiu da lista de exceções: migrou, então tire-a de RAW_EXCEPTIONS`);
  }
});

/* Cada forma que o revisor plantou tem de reprovar: arquivo temporário real
   sob desk/src, varredura de verdade, remoção no fim. */
test('mutantes plantados (alias, destructuring, colchetes, handleOnce, once, removeHandler, bind, require, quebra de linha) reprovam', () => {
  const formas = new Map([
    ['alias', "const canal = ipcMain;\ncanal.handle('x', () => {});\n"],
    ['destructuring', "const {ipcMain} = require('electron');\nipcMain.handle('x', () => {});\n"],
    ['colchetes', "electron['ipcMain'].handle('x', () => {});\n"],
    ['handleOnce', "ipcMain.handleOnce('x', () => {});\n"],
    ['once', "ipcMain.once('x', () => {});\n"],
    ['removeHandler', "ipcMain.removeHandler('x');\n"],
    ['bind', "const h = ipcMain.handle.bind(ipcMain);\n"],
    ['require outro nome', "const e = require('electron').ipcMain;\ne.handle('x', () => {});\n"],
    ['quebra de linha', "ipcMain\n  .handle('x', () => {});\n"],
  ]);
  for (const [nome, codigo] of formas) {
    const temporario = path.join(deskDir, 'src', `mutante-ipc-${nome.replaceAll(' ', '-')}.cjs`);
    fs.writeFileSync(temporario, codigo);
    try {
      assert.deepEqual(arquivosComIpcMainCru([temporario]), [temporario], `mutante "${nome}" passou despercebido`);
    } finally {
      fs.rmSync(temporario, {force: true});
    }
  }
});

/* Buracos do inventário que a revisão achou depois (#633): canal em template
   reprova em vez de sumir, alias/desestruturação do registrador entram no
   inventário, e arquivo em pasta nova do desk/ é varrido como produção. */
test('mutantes de inventário (template, alias, desestruturação, pasta nova) não escapam', () => {
  const template = channelsFromFile("registrar.handle(`canal-${sufixo}`, () => {});", 'mutante-template.cjs');
  assert.ok(template.unresolved.length > 0, 'canal em template escapou do inventário');
  assert.equal(template.found.size, 0, 'canal em template entrou no inventário como se fosse literal');
  const alias = channelsFromFile("function f(registrar) { const r = registrar; r.handle('canal-alias', () => {}); }", 'mutante-alias.cjs');
  assert.equal(alias.found.get('canal-alias'), 'handle');
  const destr = channelsFromFile("function f(registrar) { const {handle} = registrar; handle('canal-destr', () => {}); }", 'mutante-destr.cjs');
  assert.equal(destr.found.get('canal-destr'), 'handle');
  const pasta = path.join(deskDir, 'mutante-pasta-nova');
  const temporario = path.join(pasta, 'host.cjs');
  fs.mkdirSync(pasta, {recursive: true});
  fs.writeFileSync(temporario, "const {ipcMain} = require('electron');\nipcMain.handle('x', () => {});\n");
  try {
    assert.ok(productionFiles().includes('mutante-pasta-nova/host.cjs'), 'pasta nova do desk/ ficou fora da varredura');
    assert.deepEqual(arquivosComIpcMainCru([temporario]), [temporario], 'ipcMain cru em pasta nova passou despercebido');
  } finally {
    fs.rmSync(pasta, {recursive: true, force: true});
  }
});

test('o main entrega o registrador (não o ipcMain cru) aos hosts migrados', () => {
  const main = fs.readFileSync(path.join(deskDir, 'main.cjs'), 'utf8');
  assert.match(main, /createIpcRegistrar\(\{ipcMain,allowSender:trustedMainSender,message\}\)/);
  assert.match(main, /const registrar=createIpcRegistrar/);
});
