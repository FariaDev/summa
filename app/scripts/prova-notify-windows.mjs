import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {createWriteStream, mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const [tema, entrada, destino, controle] = process.argv.slice(2);
if (process.platform !== 'win32' || !['claro', 'escuro'].includes(tema) || !entrada || !destino
  || (controle && controle !== 'controle')) {
  throw new Error('Uso (desktop Windows interativo): node scripts/prova-notify-windows.mjs <claro|escuro> <binário Tauri> <destino> [controle]');
}
const exe = path.resolve(entrada);
const base = path.resolve(destino);
mkdirSync(base, {recursive: true});
const chave = ['porte', 'windows', tema, controle].filter(Boolean).join('-');
const iso = criarBaseIsolada(`notify-${chave}`);
const {runtimeDir: runtime} = iso;
const marcador = 'Curso sintético B9';
const cursoId = 'notify-b9';
const curso = path.join(runtime, cursoId);
const bounds = {x: 80, y: 80, width: 1100, height: 700};
const estado = {courseId: cursoId, activeCourseId: cursoId, bounds,
  theme: tema === 'claro' ? 'light' : 'dark', uiLanguage: 'pt-BR',
  releaseNotesSeen: '2.0.0', passivityNotice: true};
const msg = 'Resumo da matéria pronto para revisar.';
const fake = fileURLToPath(new URL('../testes-fakes/fake-opencode.mjs', import.meta.url));
mkdirSync(curso);
const gravar = (nome, valor) => writeFileSync(path.join(runtime, `${nome}.json`), JSON.stringify(valor));
gravar('config', {vaultPath: runtime, runtimePath: runtime, opencodePath: fake,
  courses: [{id: cursoId, name: marcador, path: curso, color: '#4a4a4a'}]});
gravar('desk', estado);
gravar('estado', estado);
gravar('janela-limites', bounds);
conferirSementeSintetica(runtime, marcador);

const ajudante = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
  fileURLToPath(new URL('./prova-notify-windows.ps1', import.meta.url))], {stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true});
const respostas = createInterface({input: ajudante.stdout})[Symbol.asyncIterator]();
async function win(...campos) {
  ajudante.stdin.write(`${campos.join('\t')}\n`);
  const {value, done} = await respostas.next();
  if (done) throw new Error('Ajudante PowerShell encerrou');
  const [status, ...resto] = value.split('\t');
  if (status !== 'ok') throw new Error(`${campos[0]}: ${resto.join(' ')}`);
  return resto;
}
const foto = (sufixo) => win('foto', path.join(base, `${chave}-${sufixo}.png`));
const foco = async () => (await win('foco'))[0];

// Consoles (deste script e dos filhos da casca) saem da frente: o foco fica
// num aplicativo comum, fora da Summa.
async function tirarConsoles() {
  for (let i = 0; i < 4; i++) {
    const [janela, , classe] = await win('foco');
    if (classe !== 'ConsoleWindowClass') return;
    await win('minimizar', janela);
    await delay(300);
  }
}
// Cursor fora do canto dos toasts: um toast sob o mouse não expira e
// tomaria o foco da prova seguinte.
await win('mover', 40, 300);
for (let i = 0; i < 200 && (await win('foco'))[2] === 'Windows.UI.Core.CoreWindow'; i++) await delay(100);
await tirarConsoles();
console.log(`foco inicial=${await win('foco')}`);
const referencia = path.join(iso.tmpDir, 'canto-antes.png');
await win('foto', referencia);

const ambienteBase = Object.fromEntries(Object.entries(process.env)
  .filter(([nome]) => !/^(LEARNING_DESK_|SUMMA_|WEBVIEW2_|DESK_TEST$)/i.test(nome)));
const env = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: runtime, LEARNING_DESK_OPENCODE: fake, LEARNING_DESK_LOCALE: 'pt-BR',
  SUMMA_NO_REDIRECT: '1', SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: runtime,
  SUMMA_NATIVO_TEMA: tema,
  WEBVIEW2_USER_DATA_FOLDER: iso.userDataDir,
  FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
  SUMMA_NATIVO_NOTIFICAR_PROVA: msg,
}, {ambienteBase});
const app = lancarAppIsolado(iso, exe, [], {cwd: path.dirname(exe), env, stdio: ['ignore', 'pipe', 'pipe']});
let falhaSpawn;
app.on('error', (erro) => { falhaSpawn = erro; });
const log = createWriteStream(path.join(base, `${chave}-app.log`));
let logs = '';
for (const stream of [app.stdout, app.stderr]) stream.on('data', (chunk) => {
  log.write(chunk);
  logs += chunk;
});
async function until(check, what, ms = 10000) {
  const end = Date.now() + ms;
  do {
    if (falhaSpawn) throw falhaSpawn;
    const value = await check();
    if (value) return value;
    if (app.exitCode !== null) throw new Error(`Aplicativo encerrou ${app.exitCode}: ${logs.slice(-1800)}`);
    await delay(70);
  } while (Date.now() < end);
  throw new Error(`${what}; foco=${await win('foco')}, log=${logs.slice(-1400)}`);
}
try {
  const [wid, x, y, w, h, titulo] = await until(async () => {
    const achada = await win('janela', app.pid, marcador);
    return achada[0] ? achada : false;
  }, 'Janela materiais sintéticos');
  console.log(`janela Summa=${wid} título=${JSON.stringify(titulo)} GetWindowRect (com bordas invisíveis)=${x},${y},${w},${h} pid=${app.pid}`);
  if (controle) {
    await until(async () => await foco() === wid, 'Summa focada inicialmente');
    await until(() => logs.includes('prova entregou=false'), 'Supressão com foco');
    assert.equal(await foco(), wid);
    console.log('controle: notify não entregou com Summa focada');
  } else {
    await win('minimizar', wid);
    await until(async () => await foco() !== wid, 'Summa minimizada');
    await tirarConsoles();
    console.log(`minimizada: ${await win('estado', wid)} foco=${await win('foco')}`);
    await until(() => logs.includes('prova entregou=true'), 'Entrega pelo plugin', 15000);
    const [tx, ty, tw, th] = (await until(async () => {
      const caixa = await win('toast', referencia);
      return caixa[0] ? caixa : false;
    }, 'Toast visível')).map(Number);
    await delay(600);
    assert.notEqual(await foco(), wid);
    console.log(`toast=${tx},${ty},${tw},${th} foco antes=${await win('foco')}`);
    await foto('toast');
    await win('clicar', Math.round(tx + tw * 0.4), Math.round(ty + th * 0.6));
    await until(async () => await foco() === wid, 'Clique não restaurou/focou a janela');
    await win('mover', 40, 300);
    console.log(`foco após clique=${await win('foco')} ${await win('estado', wid)}`);
    await delay(1500);
    await foto('foco');
  }
} finally {
  spawnSync('taskkill', ['/F', '/T', '/PID', String(app.pid)], {stdio: 'ignore'});
  ajudante.kill();
  log.end();
}
