// node tests/atualizacao-152-ui.mjs — atualização da 1.5.2 (#721): a Mesa
// atual abre sobre o runtime que a 1.5.2 deixou (config com engine/claudePath
// antigos, descritor Claude como sessão salva, lateral Claude e diário de
// promoção), cai numa sessão OpenCode nova, lista a antiga e abre só para
// leitura, sem erro de página e sem tocar no arquivo antigo. Capturas em
// /tmp/summa-154-E (claro e escuro, histórico e sessão antiga aberta).
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import {withArtifacts,newRuntime,seedCourse,writeConfigJson,writeDeskJson,launchDesk,freezeMotion,resizeWindow,setTheme,currentSession,openSessionLibrary,sessionIds,statusOnline} from './helpers.mjs';

const require = createRequire(import.meta.url);
const sidechatStore = require('../sidechat-store.cjs');
const freePromotion = require('../free-promotion.cjs');
const freeWorkspaces = require('../free-workspaces.cjs');

const UUID = '11111111-2222-4333-8444-555555555555';
const SHOTS = '/tmp/summa-154-E';
fs.mkdirSync(SHOTS, {recursive: true});

await withArtifacts('atualizacao-152', async ctx => {
 const runtime = ctx.runtime = newRuntime('atual152');
 const course = seedCourse(runtime, 'calc');

 /* Descritor Claude cru no formato da 1.5.2, como sessão salva da matéria. */
 fs.mkdirSync(path.join(runtime, 'conversations'), {recursive: true});
 const claudeFile = path.join(runtime, 'conversations', `claude-${UUID}.json`);
 fs.writeFileSync(claudeFile, JSON.stringify({
  schemaVersion: 1, engine: 'claude', id: UUID, nativeSessionId: UUID,
  nativeEstablished: true, courseId: 'calc', started: 1700000000000,
  preview: 'Como resolvo a lista?',
  messages: [
   {role: 'user', content: [{type: 'text', text: 'Como resolvo a lista?'}]},
   {role: 'assistant', content: [{type: 'text', text: 'Comece isolando o termo.'}]},
  ],
 }));
 const claudeBytes = fs.readFileSync(claudeFile, 'utf8');

 /* Lateral Claude no formato de disco da 1.5.2 (caminho nativo no campo `claude`). */
 const scId = `sc-${UUID}`;
 fs.mkdirSync(sidechatStore.sidechatsDir(runtime), {recursive: true});
 fs.writeFileSync(sidechatStore.descriptorPath(runtime, scId), JSON.stringify({
  schemaVersion: 1, id: scId, engine: 'claude', mainSession: claudeFile,
  courseId: 'calc', createdAt: 1700000000000, updatedAt: 1700000001000,
  draft: '', messages: [], claude: claudeFile, delivery: null,
  context: {mainSession: claudeFile, refs: [], study: {title: '', xopp: ''}, at: 1700000000000, digest: 'd', key: 'k'},
  contextDeliveredKey: '',
 }));
 sidechatStore.writeIndex(runtime, {[claudeFile]: scId});

 /* Diário de promoção Livre → matéria interrompido na 1.5.2 (fase prepared),
    com o workspace Livre correspondente no store, como a 1.5.2 deixaria. */
 freeWorkspaces.createWorkspace(runtime, {sessionId: 'livre152', title: 'Estudo antigo'});
 const token = 'promocao152';
 fs.mkdirSync(path.join(freePromotion.journalDir(runtime, token), 'backups'), {recursive: true});
 fs.writeFileSync(freePromotion.journalFile(runtime, token), JSON.stringify({
  version: 1, token, phase: 'prepared', freeSessionId: 'livre152', courseId: 'calc',
  courseName: 'Cálculo', folderPath: path.join(runtime, 'pasta'), nativePath: claudeFile,
  engine: 'claude', descriptorFile: claudeFile, configFile: '', deskFile: '',
  courseEntry: null, courseState: null, files: {}, createdAt: '', updatedAt: '',
 }));

 /* Config da 1.5.2: engine antigo e claudePath de um binário que não existe mais. */
 writeConfigJson(runtime, {
  vaultPath: runtime, runtimePath: runtime,
  claudePath: '/bin/claude-que-nao-existe', engine: 'claude', opencodePath: '',
  courses: [{id: 'calc', name: 'Cálculo', path: course}],
 });
 writeDeskJson(runtime, {
  courseId: 'calc', session: claudeFile,
  courseStates: {calc: {session: claudeFile, sessions: [{path: claudeFile, started: 1700000000000, preview: 'Como resolvo a lista?'}]}},
 });

 const app = ctx.app = await launchDesk({runtime});
 const page = await app.firstWindow();
 const errors = [];
 page.on('pageerror', error => errors.push(error.message));
 await resizeWindow(app, page, 1440, 900);
 await freezeMotion(page);

 /* O boot não retoma a sessão salva (motor fora da vista): começa uma nova
    no OpenCode, sem apagar a antiga. */
 await statusOnline(page, {timeout: 60000});
 const boot = await currentSession(page);
 assert.match(boot, /conversations[\\/]opencode-[^\\/]+\.json$/, `a sessão nova do boot é OpenCode (veio ${boot})`);
 assert.equal(fs.readFileSync(claudeFile, 'utf8'), claudeBytes, 'o descritor antigo segue byte a byte');
 assert.equal(fs.existsSync(freePromotion.journalDir(runtime, token)), false, 'o diário interrompido foi resolvido no boot');
 const sidechat = sidechatStore.readDescriptorRaw(runtime, scId);
 assert.equal(sidechat?.nativePath, claudeFile, 'o lateral antigo lê no formato de disco da 1.5.2');
 assert.ok((await sessionIds(page)).includes(claudeFile), 'a sessão Claude antiga está no histórico');

 /* Claro: a biblioteca lista a sessão antiga com a prévia dela. */
 await setTheme(page, 'light');
 await openSessionLibrary(page);
 await page.waitForSelector('#chat-library-dialog[open]', {timeout: 15000});
 await page.waitForFunction(
  text => [...document.querySelectorAll('.chat-library-row')].some(row => row.innerText.includes(text)),
  'Como resolvo a lista?', {timeout: 30000});
 await page.screenshot({path: path.join(SHOTS, 'atualizacao-152-historico-claro.png')});

 /* Abrir a antiga pela biblioteca: só leitura, com o histórico legível. */
 const row = await page.evaluateHandle(wanted =>
  [...document.querySelectorAll('.chat-library-row')].find(item => item.innerText.includes(wanted) && !item.innerText.includes('Sessão atual')),
  'Como resolvo a lista?');
 await row.asElement().$('.chat-library-resume').then(button => button.click());
 await page.waitForFunction(() => !document.querySelector('#chat-library-dialog').open, undefined, {timeout: 30000});
 await page.waitForFunction(() => !document.querySelector('#legacy-session')?.hidden, undefined, {timeout: 30000});
 assert.equal(await currentSession(page), claudeFile, 'a conversa aberta é o descritor antigo');
 assert.equal(await page.locator('#composer-box').isHidden(), true, 'o composer sai da conversa antiga');
 assert.match(await page.locator('#messages').innerText(), /Comece isolando o termo/, 'o histórico antigo está legível');
 await page.screenshot({path: path.join(SHOTS, 'atualizacao-152-legada-claro.png')});

 /* Escuro: a mesma sessão antiga aberta. */
 await setTheme(page, 'dark');
 await page.screenshot({path: path.join(SHOTS, 'atualizacao-152-legada-escuro.png')});

 assert.equal(fs.readFileSync(claudeFile, 'utf8'), claudeBytes, 'abrir para leitura não reescreve o arquivo');
 assert.ok((await sessionIds(page)).includes(claudeFile), 'a antiga continua no histórico depois de aberta');
 assert.deepEqual(errors, [], `erros de página: ${JSON.stringify(errors)}`);
});
console.log('atualizacao-152-ui: ok');
