// node tests/enviar-antes-connect-ui.mjs — enviar antes de o tutor atender
// (#642): com a ponte ainda "ligando" (o serve falso fica atrás do portão), o
// aluno digita e envia pelo clique e pelo Enter; a mensagem entra na fila
// ("Guardada. Vai quando ele atender.") e sai uma única vez, na conversa
// certa, quando a ponte fecha. Trocar de matéria com a mensagem na fila não
// a manda para a matéria errada nem a perde: ela sai na matéria de origem.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  withArtifacts, newRuntime, seedCourse, writeConfigJson, writeDeskJson, launchDesk,
  statusOnline, resizeWindow, tinyPdf, FAKE_OPENCODE, fakeEngineLauncher,
} from './helpers.mjs';
import {pollUntil, nextFrames} from './waits.mjs';

function seedCourses(runtime, ids) {
  const entries = ids.map(id => {
    const course = seedCourse(runtime, id);
    const pdf = path.join(course, 'Limites.pdf');
    fs.writeFileSync(pdf, tinyPdf('Limites e derivadas'));
    return {id, name: id === 'calc' ? 'Cálculo' : 'Física', path: course, pdf};
  });
  writeConfigJson(runtime, {
    runtimePath: runtime, vaultPath: runtime, language: {ui: 'pt-BR', tutor: 'pt-BR'},
    desk: {freeTab: false},
    courses: entries.map(({id, name, path: p}) => ({id, name, path: p})),
  });
  const states = {};
  for (const e of entries) states[e.id] = {pdfs: [{path: e.pdf, page: 1}], study: {title: '', xopp: ''}, sessions: []};
  writeDeskJson(runtime, {
    courseId: entries[0].id, courseStates: states,
    pdfs: [{path: entries[0].pdf, page: 1}], study: {title: '', xopp: ''},
  });
  return entries;
}

/* Serve falso atrás do portão: o connect fica "ligando" até o teste escrever
   o arquivo-portão (o mesmo desenho do tutor-states-ui). */
function writeGatePi(runtime) {
  const wrapper = path.join(runtime, 'opencode-gate.mjs');
  fs.writeFileSync(wrapper, `#!/usr/bin/env node
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const gate = path.join(here, 'opencode-gate.open');
const timer = setInterval(() => {
  if (!fs.existsSync(gate)) return;
  clearInterval(timer);
  const child = spawn(process.execPath, [${JSON.stringify(FAKE_OPENCODE)}, ...process.argv.slice(2)], {stdio: 'inherit'});
  child.on('exit', code => process.exit(code ?? 0));
}, 50);
`);
  fs.chmodSync(wrapper, 0o755);
  return {wrapper: fakeEngineLauncher(wrapper), gate: path.join(runtime, 'opencode-gate.open')};
}

const dotClass = page => page.evaluate(() => document.querySelector('#status-dot')?.className || '');
const queueText = page => page.evaluate(() => document.querySelector('.queue-strip')?.textContent || '');
const messagesText = page => page.evaluate(() => document.querySelector('#messages')?.textContent || '');
const activeCourse = page => page.evaluate(() => document.querySelector('#course-tabs button.active')?.dataset.id || '');
const bubbleCount = async (page, marker) => (await messagesText(page)).split(marker).length - 1;

/* Prompts que o serve falso recebeu com o marcador, com a sessão de destino. */
function promptsWith(logFile, marker) {
  if (!fs.existsSync(logFile)) return [];
  return fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean)
    .map(line => { try { return JSON.parse(line); } catch { return null; } })
    .filter(entry => entry?.method === 'POST' && entry.url?.includes('/prompt')
      && typeof entry.body?.text === 'string' && entry.body.text.startsWith(marker));
}

async function launchGated(ctx, ids) {
  const runtime = ctx.runtime = newRuntime('enviar-antes-connect');
  seedCourses(runtime, ids);
  const gate = writeGatePi(runtime);
  const fakeLog = path.join(runtime, 'fake-prompts.jsonl');
  ctx.app = await launchDesk({
    runtime,
    env: {LEARNING_DESK_OPENCODE: gate.wrapper, FAKE_OPENCODE_LOG: fakeLog},
    opencode: false,
  });
  const page = await ctx.app.firstWindow();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await pollUntil(() => dotClass(page), v => v.split(' ').includes('connecting'),
    {timeout: 30000, what: 'o tutor "ligando" atrás do portão'});
  return {page, app: ctx.app, gate: gate.gate, fakeLog, errors};
}

async function enqueueWhileConnecting(page, marker, viaEnter) {
  /* O Enviar não está travado enquanto liga: sem texto ele já nasce habilitado. */
  assert.equal(await page.evaluate(() => document.querySelector('#send')?.disabled), false,
    '#send habilitado durante o connect (#642)');
  await page.locator('#prompt').click();
  await page.keyboard.type(marker);
  if (viaEnter) await page.keyboard.press('Enter');
  else await page.locator('#send').click();
  await pollUntil(() => queueText(page), v => v.includes(marker),
    {timeout: 10000, what: 'a mensagem guardada na fila durante o connect'});
  assert.match(await queueText(page), /Guardada/, 'a faixa diz que a mensagem vai quando ele atender');
}

async function expectDeliveredOnce(page, fakeLog, marker, what) {
  await pollUntil(() => promptsWith(fakeLog, marker).length, n => n >= 1,
    {timeout: 30000, what: `o prompt chegar ao tutor (${what})`});
  await pollUntil(() => queueText(page), v => v === '',
    {timeout: 30000, what: `a fila esvaziar (${what})`});
  await pollUntil(() => bubbleCount(page, marker), n => n >= 1,
    {timeout: 30000, what: `a bolha aparecer (${what})`});
  assert.equal(promptsWith(fakeLog, marker).length, 1, `um prompt só (${what})`);
  assert.equal(await bubbleCount(page, marker), 1, `uma bolha só (${what})`);
}

await withArtifacts('enviar-antes-connect-clique', async ctx => {
  const {page, gate, fakeLog, errors} = await launchGated(ctx, ['calc']);
  const marker = 'enviar-antes-connect-clique-1';
  await enqueueWhileConnecting(page, marker, false);
  assert.equal(promptsWith(fakeLog, marker).length, 0, 'nada saiu antes de o tutor atender');
  fs.writeFileSync(gate, '');
  await statusOnline(page, {timeout: 30000});
  await expectDeliveredOnce(page, fakeLog, marker, 'clique durante o connect');
  assert.deepEqual(errors, [], `erros de página: ${JSON.stringify(errors)}`);
});

await withArtifacts('enviar-antes-connect-enter', async ctx => {
  const {page, gate, fakeLog, errors} = await launchGated(ctx, ['calc']);
  const marker = 'enviar-antes-connect-enter-1';
  await enqueueWhileConnecting(page, marker, true);
  assert.equal(promptsWith(fakeLog, marker).length, 0, 'nada saiu antes de o tutor atender');
  fs.writeFileSync(gate, '');
  await statusOnline(page, {timeout: 30000});
  await expectDeliveredOnce(page, fakeLog, marker, 'Enter durante o connect');
  assert.deepEqual(errors, [], `erros de página: ${JSON.stringify(errors)}`);
});

await withArtifacts('enviar-antes-connect-troca', async ctx => {
  const {page, app, gate, fakeLog, errors} = await launchGated(ctx, ['calc', 'fis']);
  await resizeWindow(app, page, 1400, 900);
  const marker = 'enviar-antes-connect-troca-1';
  await enqueueWhileConnecting(page, marker, false);
  /* Troca de matéria ainda ligando pelo atalho de dígitos do renderer
     (⌘/Ctrl+2 = segunda aba; `Meta+2` chega ao renderer nas três plataformas,
     enquanto `Ctrl+2` no Windows é do menu nativo e abre os Livros): a troca
     espera o connect assentar; a mensagem sai na matéria de origem. */
  await page.keyboard.press('Meta+2');
  fs.writeFileSync(gate, '');
  await pollUntil(() => activeCourse(page), v => v === 'fis',
    {timeout: 60000, what: 'a troca concluir para a Física'});
  await statusOnline(page, {timeout: 60000});
  await pollUntil(() => promptsWith(fakeLog, marker).length, n => n >= 1,
    {timeout: 30000, what: 'a mensagem guardada sair na origem'});
  assert.equal(promptsWith(fakeLog, marker).length, 1, 'um prompt só, mesmo trocando de matéria');
  const [origem] = promptsWith(fakeLog, marker);
  await nextFrames(page, 4);
  assert.equal((await messagesText(page)).includes(marker), false,
    'a matéria nova não mostra a mensagem da outra');
  /* A sessão da Física é outra: um envio nela prova, por contraste, que o
     prompt guardado foi para a sessão da matéria de origem. */
  const fisMarker = 'enviar-antes-connect-fis-1';
  await page.locator('#prompt').click();
  await page.keyboard.type(fisMarker);
  await page.locator('#send').click();
  await pollUntil(() => promptsWith(fakeLog, fisMarker).length, n => n >= 1,
    {timeout: 30000, what: 'o envio de teste da Física chegar'});
  const [fis] = promptsWith(fakeLog, fisMarker);
  assert.notEqual(origem.url, fis.url, 'a mensagem guardada foi para a sessão da origem, não a da Física');
  /* Volta pela aba, já com o turno assentado (a troca é recusada com turno
     aberto): o clique de verdade, como o do tutor-course-switch-ui. */
  await pollUntil(() => page.evaluate(() => document.querySelector('#stop')?.hidden),
    v => v === true, {timeout: 30000, what: 'o turno da Física assentar'});
  const backTab = page.locator('#course-tabs button[data-id="calc"]');
  await backTab.scrollIntoViewIfNeeded();
  await backTab.waitFor({state: 'visible', timeout: 30000});
  await backTab.click({timeout: 30000});
  await pollUntil(() => activeCourse(page), v => v === 'calc',
    {timeout: 60000, what: 'voltar para Cálculo'});
  await statusOnline(page, {timeout: 60000});
  await pollUntil(() => bubbleCount(page, marker), n => n >= 1,
    {timeout: 30000, what: 'a bolha na conversa de origem'});
  assert.equal(await bubbleCount(page, marker), 1, 'uma bolha só na origem');
  assert.equal(promptsWith(fakeLog, marker).length, 1, 'continua um prompt só');
  assert.deepEqual(errors, [], `erros de página: ${JSON.stringify(errors)}`);
});

console.log('enviar-antes-connect-ui: PASS — clique e Enter enfileiram durante o connect e entregam uma vez; trocar de matéria com a fila entrega na origem.');
