/* Ensaio da passagem da 1.5.4 para a Summa 2 com os instaladores de verdade, na
   máquina descartável do `ensaio-summa2.yml`. Os botões são os do Sobre; as
   releases vêm de um servidor local, assinadas com uma chave criada na hora.
   Dentro do app antigo só três coisas mudam, pelo Playwright: o endereço das
   releases, a chave pública e a resposta ao diálogo nativo de confirmação.

   Casos: `passa` (também a partir da 1.5.3), `volta` (a 2 cai na primeira
   abertura), `codigo` (zip que troca para o instalador), `mao` (zip que nunca
   salvou a config, com a 2 instalada à mão), `rede` (a internet cai e trava no
   download), `disco` (disco cheio no download, no Setup e na cópia), `fecha`
   (fechar no download e desligar no meio da cópia) e `grande`.
   Quem já usava a antiga escolheu português num sistema em inglês; quem usa o
   zip nunca escolheu, e a Summa 2 abre no idioma do sistema.

   Uso: node scripts/native-passage-rehearsal.mts <caso> --assets <pasta> --source <summa/desk> [--from 1.5.3] */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {_electron as electron} from '@playwright/test';
import type {ElectronApplication, Page} from '@playwright/test';
import {answerNativeUpdateConfirm, waitForEnsaio} from './update-rehearsal-shared.mts';
import {brokenDmg, crashWhenCopied, desktopEntry, fillDisk, freeDisk, install, isNewApp, isOldApp, keptApp, kill, killHelper, outputOf, photo, pressOk, processes, sleep, start, uninstallOldWindows, windowsOwner, wipe} from './native-passage-machine.mts';
import type {Program} from './native-passage-machine.mts';

const require = createRequire(import.meta.url);
const signature = require('../updater-signature.cjs');
const {defaultUserDataDirectory} = require('../user-data.cjs');
const {nativeDataDir} = require('../src/native-next.mts');

const [scenario, ...args] = process.argv.slice(2);
const flag = (name: string, fallback = '') => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const ASSETS = path.resolve(flag('--assets'));
const SOURCE = path.resolve(flag('--source', '.'));
const FROM = flag('--from', '1.5.4');
const NEW = '2.0.0';
const OLD_DATA = defaultUserDataDirectory();
const NEW_DATA = nativeDataDir();
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'ensaio-summa2-'));
const VAULT = path.join(os.homedir(), 'cofre-ensaio');
const DRAFT = `Rascunho escrito logo antes de atualizar — ção ${Date.now()}`;
const COPYING = path.join(path.dirname(NEW_DATA), `.${path.basename(NEW_DATA)}.migracao-tmp`);
const REFUSED = 'Summa 2: '; // o resto do título segue o idioma do sistema
/** O que a internet faz com o instalador: `cut` cai no meio, `stall` para de mandar. */
const net: {mode: 'ok' | 'cut' | 'stall'} = {mode: 'ok'};

const say = (line: string) => console.log(`ensaio: ${line}`);
const readJson = (file: string) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const sha = (file: string) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const nativeAsset = (version: string) => ({win32: signature.installerAssetName, darwin: signature.dmgAssetName, linux: signature.appImageAssetName} as Record<string, (v: string) => string>)[process.platform](version);
const oldRunning = () => processes().filter(proc => isOldApp(proc, SOURCE));
const newRunning = () => processes().filter(isNewApp);

/** Releases assinadas com chave descartável, servidas nesta máquina. */
async function publish(files: Record<string, string>): Promise<{base: string, publicKey: string}> {
  const {publicKey, privateKey} = crypto.generateKeyPairSync('ed25519');
  const served = new Map<string, string | Buffer>();
  const root = '/FariaDev/summa/releases';
  const prefix = ({win32: 'exe', darwin: 'dmg', linux: 'appImage'} as Record<string, string>)[process.platform];
  for (const [version, file] of Object.entries(files)) {
    const manifest = Buffer.from(JSON.stringify({version, commit: 'a'.repeat(40), zipSha256: 'b'.repeat(64), zipBytes: 1, [`${prefix}Sha256`]: sha(file), [`${prefix}Bytes`]: fs.statSync(file).size}));
    const at = `${root}/download/v${version}`;
    served.set(`${at}/mesa-manifest-v${version}.json`, manifest);
    served.set(`${at}/mesa-manifest-v${version}.sig`, Buffer.from(crypto.sign(null, manifest, privateKey).toString('base64')));
    served.set(`${at}/${nativeAsset(version)}`, file);
  }
  if (files[NEW]) served.set(`${root}/download/atualizador/latest.json`, Buffer.from(JSON.stringify({version: NEW, notes: ''})));
  const server = http.createServer((request, response) => {
    const found = served.get(request.url || '');
    if (request.url === `${root}/latest`) return void response.writeHead(302, {location: `https://github.com${root}/tag/v1.5.4`}).end();
    if (request.url?.startsWith('/repos/')) return void response.writeHead(200, {'content-type': 'application/json'}).end(JSON.stringify({tag_name: 'v1.5.4', body: '', html_url: `https://github.com${root}/tag/v1.5.4`, assets: []}));
    if (!found) return void response.writeHead(404).end();
    if (typeof found !== 'string') return void response.writeHead(200, {'content-length': found.length}).end(found);
    const {size} = fs.statSync(found), {mode} = net;
    response.writeHead(200, {'content-length': size});
    if (mode === 'ok') return void fs.createReadStream(found).pipe(response);
    const part = fs.createReadStream(found, {end: Math.floor(size * 0.4)});
    part.pipe(response, {end: false});
    if (mode === 'cut') part.once('end', () => setTimeout(() => response.destroy(), 500));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  server.unref();
  return {base: `http://127.0.0.1:${(server.address() as {port: number}).port}`, publicKey: publicKey.export({type: 'spki', format: 'pem'}).toString()};
}

/** Estudos inventados, com um livro grande o bastante para a cópia levar segundos. */
function seedStudies({mb = 600, small = 0} = {}): Record<string, string> {
  const runtime = path.join(OLD_DATA, 'runtime'), course = path.join(VAULT, 'Courses', 'calc');
  fs.mkdirSync(course, {recursive: true});
  fs.writeFileSync(path.join(course, 'nota.md'), '# Limites\n');
  const write = (rel: string, text: string | Buffer) => { const file = path.join(runtime, rel); fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, text); return file; };
  fs.mkdirSync(OLD_DATA, {recursive: true});
  fs.writeFileSync(path.join(OLD_DATA, 'config.json'), JSON.stringify({vaultPath: VAULT, courses: [{id: 'calc', name: 'Cálculo do ensaio', path: course}]}));
  const sessions = [1, 2, 3].map(n => {
    const id = `0000000${n}-0000-4000-8000-000000000000`, started = Date.now() - n * 86400000, preview = `Pergunta ${n} do ensaio`;
    const messages = [{role: 'user', content: [{type: 'text', text: preview}], timestamp: started}, {role: 'assistant', content: [{type: 'text', text: `Resposta ${n}`}], timestamp: started + 1000}];
    return {path: write(`conversations/opencode-${id}.json`, JSON.stringify({schemaVersion: 1, engine: 'opencode', id, nativeSessionId: `ses_ensaio${n}`, nativeEstablished: true, courseId: 'calc', started, preview, messages})), started, preview};
  });
  write('desk.json', JSON.stringify({courseId: 'calc', uiLanguage: 'pt-BR', courseStates: {calc: {sessions}}}));
  write('review.json', JSON.stringify({version: 1, items: [{id: 'rev-1', courseId: 'calc', question: 'Derivada de x^2'}]}));
  write('pdf-notes.json', JSON.stringify({version: 1, items: [{id: 'nota-1', pdf: path.join(runtime, 'livros', 'a'.repeat(64), 'livro.pdf'), text: 'Limite'}]}));
  for (let i = 0; i < small; i++) write(`conversations/attachments/${String(i).padStart(64, '0')}.png`, crypto.randomBytes(20000));
  const chunk = crypto.randomBytes(1 << 20), books: Record<string, string> = {};
  for (const letter of ['a', 'b']) {
    const dir = `livros/${letter.repeat(64)}`;
    write(`${dir}/indice.json`, JSON.stringify({versao: 7, titulo: `Livro ${letter} do ensaio`, paginas: 12, capitulos: [], blocos: [], semTexto: [], paginasRespostas: [], origemSumario: 'nenhum', secoes: []}));
    write(`${dir}/capa.png`, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
    const big = write(`${dir}/livro.pdf`, ''), handle = fs.openSync(big, 'w');
    for (let i = 0; i < mb / 2; i++) { chunk.writeUInt32LE(i); fs.writeSync(handle, chunk); }
    fs.closeSync(handle);
    books[`${dir}/livro.pdf`] = sha(big);
  }
  return books;
}

async function open(program: Program): Promise<{app: ElectronApplication, page: Page}> {
  const env: Record<string, string | undefined> = {...process.env};
  for (const name of ['DESK_TEST', 'LEARNING_DESK_LOCALE', 'ELECTRON_RUN_AS_NODE', 'LEARNING_DESK_RUNTIME', 'LEARNING_VAULT', 'npm_lifecycle_event']) delete env[name];
  const app = await electron.launch({executablePath: program.cmd, args: program.args, env: env as Record<string, string>, timeout: 120000});
  const page = await app.firstWindow({timeout: 120000});
  await page.waitForSelector('#settings-menu .nav-trigger', {timeout: 120000});
  return {app, page};
}

async function pointToLocal(app: ElectronApplication, release: {base: string, publicKey: string}): Promise<void> {
  await app.evaluate((_electron, {base, publicKey}) => {
    const files = process.getBuiltinModule('fs') as any, read = files.readFileSync, real = globalThis.fetch;
    files.readFileSync = (file: any, ...rest: any[]) => String(file).endsWith('update-signing-key.pub') ? publicKey : read(file, ...rest);
    globalThis.fetch = ((url: any, options: any) => real(String(url).replace(/^https:\/\/(?:api\.)?github\.com/, base), options)) as typeof fetch;
  }, release);
  await answerNativeUpdateConfirm(app);
}

async function openAbout(page: Page): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    await page.evaluate(() => { for (const dialog of document.querySelectorAll('dialog[open]')) (dialog as HTMLDialogElement).close(); });
    try {
      await page.locator('#settings-menu .nav-trigger').click({timeout: 3000});
      await page.locator('#about').click({timeout: 3000});
      await page.waitForSelector('#about-dialog[open]', {timeout: 5000});
      return;
    } catch (error) { if (attempt === 5) throw error; await sleep(1000); }
  }
}

const writeDraft = (page: Page) => page.evaluate(text => {
  const field = document.querySelector('#composer-field') as HTMLTextAreaElement;
  field.value = text;
  field.dispatchEvent(new Event('input', {bubbles: true}));
}, DRAFT);

async function exited(app: ElectronApplication): Promise<void> {
  const child = app.process();
  await waitForEnsaio(() => child.exitCode !== null || child.signalCode !== null, 180000, 'a antiga fechar', 200);
}

async function startDownload(page: Page, target: string): Promise<void> {
  await openAbout(page);
  await page.locator('#update-check').click({timeout: 5000}).catch(() => {});
  await page.locator('#update-apply').waitFor({timeout: 60000});
  assert.match(await page.locator('#about-update').innerText(), new RegExp(`v?${target.replaceAll('.', '\\.')}`));
  await page.locator('#update-apply').click();
}

async function restart(app: ElectronApplication, page: Page): Promise<void> {
  await writeDraft(page);
  await page.locator('#update-restart').click();
  await exited(app);
}

/** Atualizar, esperar o download, escrever e reiniciar: os cliques da pessoa. */
async function clickUpdate(app: ElectronApplication, page: Page, target: string): Promise<void> {
  await startDownload(page, target);
  await page.locator('#update-restart').waitFor({timeout: 300000});
  say(`v${target} baixada e conferida; escrevendo e reiniciando`);
  await restart(app, page);
}

/** A falha aparece na tela, a antiga segue aberta e nada fica pela metade. */
async function assertRefused(page: Page, what: string): Promise<void> {
  await page.locator('#update-retry').waitFor({timeout: 300000});
  say(`${what}: a tela diz ${JSON.stringify(await page.locator('#about-update').innerText())}`);
  photo(`${process.platform}-${scenario}-${what.replaceAll(' ', '-')}`, WORK);
  // o Setup que falhou fica para o Tentar de novo, que baixa por cima
  if (!what.endsWith('no Setup')) assertNoPartial();
  assert.equal(newRunning().length, 0);
  assert.equal(await page.evaluate(() => (document.querySelector('#composer-field') as HTMLTextAreaElement).value), DRAFT);
}

function assertNoPartial(): void {
  const runtime = path.join(OLD_DATA, 'runtime');
  for (const name of ['update.lock', 'update-installer']) assert.equal(fs.existsSync(path.join(runtime, name)), false, name);
  if (process.platform === 'linux') assert.deepEqual(fs.readdirSync(path.dirname(keptApp())), ['Summa-x86_64.AppImage']);
}

/* O que a antiga conta é o que a abertura das Novidades tem de mostrar. */
async function sayCounts(page: Page): Promise<void> {
  const counts = await page.evaluate(async () => {
    const {desk} = window as any;
    return {conversas: (await desk.libraryChats()).length, livros: (await desk.livrosListar()).livros.length};
  });
  say(`a antiga conta 1 matéria e ${JSON.stringify(counts)}; a foto das Novidades tem de dizer o mesmo`);
  assert.ok(counts.conversas >= 3 && counts.livros === 2, JSON.stringify(counts));
}

/* Na Summa 2 o `desk.json` se chama `estado.json`. */
const draftIn = (dir: string) => readJson(path.join(dir, dir === NEW_DATA ? 'estado.json' : 'desk.json'))?.draft;

/** A Summa 2 abriu com tudo, e quem a derrubar agora não traz a antiga de volta. */
async function assertPassed(books: Record<string, string>): Promise<void> {
  await waitForEnsaio(() => newRunning().length > 0 && draftIn(NEW_DATA) !== undefined, 900000, 'a Summa 2 abrir com os dados');
  assert.equal(draftIn(NEW_DATA), DRAFT, 'o que foi escrito antes de fechar chegou');
  await sleep(20000);
  assert.ok(newRunning().length, 'a Summa 2 continua aberta');
  assert.equal(oldRunning().length, 0, 'as duas nunca abertas juntas');
  for (const [rel, hash] of Object.entries(books)) assert.equal(sha(path.join(NEW_DATA, rel)), hash, rel);
  if (Object.keys(books).length) {
    const all = fs.readdirSync(NEW_DATA, {recursive: true}).map(String).filter(name => name.endsWith('.json'));
    for (const text of ['Derivada de x^2', 'Limite', 'Cálculo do ensaio']) assert.ok(all.some(name => fs.readFileSync(path.join(NEW_DATA, name), 'utf8').includes(text)), text);
  }
  photo(`${process.platform}-${scenario}-novidades`, WORK);
  const state = readJson(path.join(NEW_DATA, 'estado.json'));
  assert.equal(state.uiLanguage || '', Object.keys(books).length ? 'pt-BR' : '', 'o idioma escolhido na antiga');
  say(`idioma ${state.uiLanguage || 'do sistema'}; novidades vistas ${state.releaseNotesSeen}`);
  say('estudos, livro e rascunho conferidos na Summa 2');
}

async function assertStays(): Promise<void> {
  kill(newRunning());
  await sleep(10000);
  assert.equal(oldRunning().length, 0, 'depois de ter aberto bem, a 2 cair não traz a antiga');
  assert.equal(draftIn(NEW_DATA), DRAFT);
}

/** O atalho que a pessoa clica depois da passagem. */
function newProgram(): Program {
  if (process.platform === 'win32') return {cmd: path.join(process.env.LOCALAPPDATA || '', 'Summa', 'summa-nativo-tauri.exe'), args: []};
  if (process.platform === 'darwin') return {cmd: '/usr/bin/open', args: ['/Applications/Summa.app']};
  return {cmd: path.join(path.dirname(keptApp()), 'Summa-x86_64.AppImage'), args: []};
}

/** A segunda abertura: sem as Novidades, com o rascunho na tela. */
async function assertSecondOpen(): Promise<void> {
  start(newProgram());
  await waitForEnsaio(() => newRunning().length > 0, 60000, 'a Summa 2 abrir de novo');
  await sleep(15000);
  photo(`${process.platform}-${scenario}-segunda`, WORK);
  assert.equal(draftIn(NEW_DATA), DRAFT);
  kill(newRunning());
  await sleep(3000);
}

/** O que sobra da antiga não atrapalha a nova. */
async function assertLeftovers(old: Program): Promise<void> {
  if (process.platform === 'win32') {
    start(old);
    await waitForEnsaio(() => newRunning().length > 0, 60000, 'abrir a antiga levar à Summa 2');
    await sleep(3000);
    assert.equal(oldRunning().length, 0);
    kill(newRunning());
    const before = windowsOwner();
    assert.match(before.shortcut, /summa-nativo-tauri\.exe$/i);
    await uninstallOldWindows();
    assert.deepEqual(windowsOwner(), before, 'desinstalar a antiga preserva atalho e registro da 2');
    return say('Windows: a antiga leva à 2; desinstalada, o atalho e o registro ficam');
  }
  assert.ok(fs.existsSync(keptApp()), 'a anterior fica ao lado');
  if (process.platform !== 'linux') return;
  const entry = desktopEntry();
  assert.match(entry, /Summa-x86_64\.AppImage/);
  start({cmd: keptApp(), args: []});
  await waitForEnsaio(() => oldRunning().length > 0, 60000, 'a anterior abrir');
  await sleep(10000);
  assert.equal(desktopEntry(), entry, 'a anterior não toma o atalho');
  say('Linux: a anterior abre e não toma o atalho');
}

/** A primeira abertura falhou: a antiga volta, com tudo, sem pasta nova pela metade. */
async function assertReturned(books: Record<string, string>): Promise<void> {
  const runtime = path.join(OLD_DATA, 'runtime');
  await waitForEnsaio(() => oldRunning().length > 0, 240000, 'a antiga reabrir');
  await waitForEnsaio(() => readJson(path.join(runtime, 'update.json'))?.lastResult, 60000, 'a antiga registrar o resultado');
  await sleep(8000);
  photo(`${process.platform}-volta`, WORK);
  assert.ok(oldRunning().length, 'a antiga continua aberta');
  assert.equal(newRunning().length, 0);
  assert.equal(fs.existsSync(NEW_DATA), false, 'nenhuma cópia velha esconde o que for estudado depois');
  assert.equal(draftIn(runtime), DRAFT);
  for (const [rel, hash] of Object.entries(books)) assert.equal(sha(path.join(runtime, rel)), hash, rel);
  say(`a antiga voltou com o rascunho e o livro; resultado: ${JSON.stringify(readJson(path.join(runtime, 'update.json')).lastResult)}`);
}

async function closeWindow(app: ElectronApplication): Promise<void> {
  await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(win => win.close()));
  await exited(app);
}

const sourceProgram = (): Program => ({cmd: require(path.join(SOURCE, 'node_modules', 'electron')), args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), SOURCE]});

async function installed(fail: boolean): Promise<void> {
  const oldFile = path.join(ASSETS, nativeAsset(FROM)), lastOld = path.join(ASSETS, nativeAsset('1.5.4'));
  let newFile = path.join(ASSETS, nativeAsset(NEW));
  if (fail && process.platform === 'darwin') newFile = brokenDmg(newFile, path.join(WORK, 'quebrada.dmg'));
  const books = seedStudies(), program = install(oldFile);
  if (FROM !== '1.5.4') {
    const first = await open(program);
    await pointToLocal(first.app, await publish({'1.5.4': lastOld}));
    await clickUpdate(first.app, first.page, '1.5.4');
    await waitForEnsaio(() => readJson(path.join(OLD_DATA, 'runtime', 'update.json'))?.lastResult?.status === 'applied', 240000, 'a 1.5.4 abrir e registrar a troca');
    assert.equal(draftIn(path.join(OLD_DATA, 'runtime')), DRAFT);
    say(`${FROM} → 1.5.4 aplicada`);
    kill(oldRunning());
    await sleep(3000);
  }
  const {app, page} = await open(program);
  await pointToLocal(app, await publish({[NEW]: newFile}));
  await sayCounts(page);
  const crash = fail && process.platform !== 'darwin' ? crashWhenCopied(NEW_DATA) : null;
  await clickUpdate(app, page, NEW);
  if (fail) {
    await crash;
    return assertReturned(books);
  }
  await assertPassed(books);
  await assertStays();
  await assertSecondOpen();
  await assertLeftovers(program);
}

/** A antiga aberta numa máquina com estudos, pronta para atualizar. */
async function ready(program: Program): Promise<{app: ElectronApplication, page: Page}> {
  const opened = await open(program);
  await pointToLocal(opened.app, await publish({[NEW]: path.join(ASSETS, nativeAsset(NEW))}));
  await sleep(5000); // a abertura ainda repõe o rascunho guardado
  await writeDraft(opened.page);
  return opened;
}

async function badNetwork(): Promise<void> {
  const books = seedStudies(), {app, page} = await ready(install(path.join(ASSETS, nativeAsset(FROM))));
  net.mode = 'cut';
  await startDownload(page, NEW);
  await assertRefused(page, 'a internet caiu');
  assert.match(await page.locator('#about-update').innerText(), /A conexão caiu/);
  net.mode = 'stall';
  await page.locator('#update-retry').click();
  await page.locator('#update-cancel').waitFor({timeout: 30000});
  await sleep(3000);
  await page.locator('#update-cancel').click();
  await page.locator('#update-apply').waitFor({timeout: 30000});
  assertNoPartial();
  say('download parado: cancelar devolve o Atualizar, sem sobra');
  net.mode = 'ok';
  await clickUpdate(app, page, NEW);
  await assertPassed(books);
}

async function fullDisk(): Promise<void> {
  const windows = process.platform === 'win32';
  const books = seedStudies(), program = install(path.join(ASSETS, nativeAsset(FROM)));
  const {app, page} = await ready(program);
  await fillDisk(windows ? 4 : 30);
  await startDownload(page, NEW);
  await assertRefused(page, 'disco cheio no download');
  freeDisk();
  await page.locator('#update-retry').click();
  await page.locator('#update-restart').waitFor({timeout: 300000});
  if (windows) {
    await fillDisk(8);
    await page.locator('#update-restart').click();
    await assertRefused(page, 'disco cheio no Setup');
    freeDisk();
    await page.locator('#update-retry').click();
    await page.locator('#update-restart').waitFor({timeout: 300000});
  }
  await fillDisk(250);
  await restart(app, page);
  await waitForEnsaio(() => newRunning().length > 0, 120000, 'a Summa 2 tentar abrir');
  await sleep(40000);
  photo(`${process.platform}-disco-aviso`, WORK);
  assert.equal(fs.existsSync(NEW_DATA), false);
  assert.equal(fs.existsSync(COPYING), false, 'a cópia pela metade sai');
  pressOk(REFUSED);
  await assertReturned(books);
  freeDisk();
  kill(oldRunning());
  await sleep(3000);
  const again = await ready(program);
  await clickUpdate(again.app, again.page, NEW);
  await assertPassed(books);
}

async function closedMidway(): Promise<void> {
  const books = seedStudies({mb: 1500}), program = install(path.join(ASSETS, nativeAsset(FROM)));
  const first = await ready(program);
  net.mode = 'stall';
  await startDownload(first.page, NEW);
  await first.page.locator('#update-cancel').waitFor({timeout: 30000});
  await sleep(2000);
  await closeWindow(first.app);
  assertNoPartial();
  say('fechar no meio do download: a antiga sai, sem sobra');
  net.mode = 'ok';
  const {app, page} = await ready(program);
  await startDownload(page, NEW);
  await page.locator('#update-restart').waitFor({timeout: 300000});
  await writeDraft(page);
  await page.locator('#update-restart').click();
  if (process.platform === 'win32') {
    await sleep(700);
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(win => win.close())).catch(() => {});
    say('janela fechada com o Setup em curso');
  }
  await exited(app);
  await waitForEnsaio(() => fs.existsSync(COPYING), 120000, 'a cópia começar', 20);
  await sleep(300);
  killHelper();
  kill(newRunning());
  await sleep(5000);
  assert.equal(fs.existsSync(NEW_DATA), false, 'a queda foi no meio da cópia');
  assert.equal(oldRunning().length + newRunning().length, 0);
  say('desligada no meio da cópia; a pessoa abre a Summa de novo');
  await assertSecondOpenCopies(books);
}

async function assertSecondOpenCopies(books: Record<string, string>): Promise<void> {
  start(newProgram());
  await assertPassed(books);
  assert.equal(fs.existsSync(COPYING), false, 'a cópia pela metade não fica');
}

async function bigFolder(): Promise<void> {
  const books = seedStudies({mb: 4000, small: 8000}), {app, page} = await ready(install(path.join(ASSETS, nativeAsset(FROM))));
  await clickUpdate(app, page, NEW);
  const began = Date.now();
  await waitForEnsaio(() => fs.existsSync(COPYING), 120000, 'a cópia começar', 50);
  await sleep(15000);
  photo(`${process.platform}-grande-copiando`, WORK);
  await waitForEnsaio(() => draftIn(NEW_DATA) !== undefined, 900000, 'a cópia acabar', 200);
  say(`4 GB e 8 mil arquivos: ${Math.round((Date.now() - began) / 1000)} s entre a antiga fechar e a Summa 2 abrir`);
  await assertPassed(books);
  assert.equal(fs.readdirSync(path.join(NEW_DATA, 'conversations', 'attachments')).length, 8000);
}

async function fromSource(byHand: boolean): Promise<void> {
  assert.equal(fs.existsSync(path.join(OLD_DATA, 'config.json')), false);
  const {app, page} = await open(sourceProgram());
  /* O caminho de quem nunca escolheu matéria nem cofre. */
  await page.getByText(/^(Estudar sem matéria|Study without a course)$/).click({timeout: 60000});
  await page.locator('#composer-field').waitFor({timeout: 30000});
  await sleep(3000);
  const newFile = path.join(ASSETS, nativeAsset(NEW));
  if (byHand) {
    await writeDraft(page);
    await closeWindow(app);
    assert.equal(fs.existsSync(path.join(OLD_DATA, 'config.json')), false, 'o caso é o de quem nunca salvou a config');
    start(install(newFile, true));
  } else {
    await pointToLocal(app, await publish({[NEW]: newFile}));
    await openAbout(page);
    await page.locator('#update-check').click({timeout: 5000}).catch(() => {});
    await page.locator('#installer-switch').waitFor({timeout: 60000});
    await writeDraft(page);
    await page.locator('#installer-switch').click();
    await exited(app);
  }
  await assertPassed({});
  await assertStays();
}

async function main(): Promise<void> {
  if (process.env.GITHUB_ACTIONS !== 'true') throw Error('o ensaio apaga instalações e dados da Summa; só roda na máquina descartável do GitHub Actions');
  const steps: Record<string, () => Promise<void>> = {passa: () => installed(false), volta: () => installed(true), codigo: () => fromSource(false), mao: () => fromSource(true),
    rede: badNetwork, disco: fullDisk, fecha: closedMidway, grande: bigFolder};
  if (!steps[scenario]) throw Error(`caso recebido ${scenario}; esperado ${Object.keys(steps).join(', ')}`);
  const folders = [OLD_DATA, NEW_DATA, VAULT, path.join(SOURCE, '.runtime')];
  await wipe(folders, SOURCE);
  say(`caso ${scenario}, a partir da ${FROM}, em ${process.platform}`);
  try {
    await steps[scenario]();
    say(`OK ${scenario}`);
  } catch (error) {
    freeDisk();
    console.error(`ensaio: FALHOU ${scenario}: ${(error as Error).stack}`);
    photo(`${process.platform}-${scenario}-falha`, WORK);
    if (process.platform === 'linux' && !newRunning().length) console.error(`a Summa 2 aberta sozinha:\n${outputOf(path.join(ASSETS, nativeAsset(NEW)))}`);
    console.error(JSON.stringify(processes().filter(proc => /summa|electron/i.test(proc.exe))));
    for (const runtime of [path.join(OLD_DATA, 'runtime'), path.join(SOURCE, '.runtime'), NEW_DATA]) {
      try { console.error(`${runtime}\n${fs.readFileSync(path.join(runtime, 'desk.log'), 'utf8').split('\n').slice(-25).join('\n')}`); } catch { /* sem log */ }
    }
    process.exitCode = 1;
  } finally { await wipe(folders, SOURCE); }
}

await main();
process.exit();
