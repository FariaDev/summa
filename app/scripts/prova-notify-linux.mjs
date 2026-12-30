import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {createWriteStream, mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {lancarAppIsolado, 
  ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica, criarBaseIsolada,
} from './isolamento-captura.mjs';

const [lado, tema, entrada, destino, controle] = process.argv.slice(2);
if (process.platform !== 'linux' || !['fiel', 'porte'].includes(lado)
  || !['claro', 'escuro'].includes(tema) || !entrada || !destino
  || (controle && controle !== 'controle')) {
  throw new Error('Uso (desktop Linux X11 com dunst): node scripts/prova-notify-linux.mjs <fiel|porte> <claro|escuro> <desk-1.5.3|binário Tauri> <destino> [controle]');
}
const alvo = path.resolve(entrada);
const base = path.resolve(destino);
mkdirSync(base, {recursive: true});
const fiel = lado === 'fiel';
const chave = [lado, tema, controle].filter(Boolean).join('-');
const iso = criarBaseIsolada(chave);
const {runtimeDir: runtime} = iso;
const marcador = 'Curso sintético B9';
const cursoId = 'notify-b9';
const curso = path.join(runtime, cursoId);
const bounds = {x: 80, y: 80, width: fiel ? 1600 : 1100, height: 700};
const estado = {courseId: cursoId, activeCourseId: cursoId, bounds,
  theme: tema === 'claro' ? 'light' : 'dark', uiLanguage: 'pt-BR',
  releaseNotesSeen: '2.0.0', passivityNotice: true};
const msg = 'Resumo da matéria pronto para revisar.';
const fake = fileURLToPath(new URL('../testes-fakes/fake-opencode.mjs', import.meta.url));
mkdirSync(curso);
function gravar(nome, valor) {
  writeFileSync(path.join(runtime, `${nome}.json`), JSON.stringify(valor));
}
gravar('config', {vaultPath: runtime, runtimePath: runtime, opencodePath: fake,
  courses: [{id: cursoId, name: marcador, path: curso, color: '#4a4a4a'}]});
gravar('desk', estado);
gravar('estado', estado);
gravar('janela-limites', bounds);
conferirSementeSintetica(runtime, marcador);
const ambienteBase = Object.fromEntries(Object.entries(process.env)
  .filter(([nome]) => !/^(LEARNING_DESK_|SUMMA_|WEBVIEW2_|DESK_TEST$)/i.test(nome)));
const env = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: runtime, LEARNING_DESK_OPENCODE: fake, LEARNING_DESK_LOCALE: 'pt-BR',
  SUMMA_NO_REDIRECT: '1', SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: runtime,
  SUMMA_NATIVO_TEMA: tema, SUMMA_NATIVO_TUTOR_FAKE: '1', SUMMA_NATIVO_FAKE_OPENCODE: fake,
  FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
  SUMMA_NATIVO_NOTIFICAR_PROVA: fiel ? undefined : msg,
}, {ambienteBase});
const port = 9383;
const exe = fiel ? path.join(alvo, 'node_modules/electron/dist/electron') : alvo;
const args = fiel ? [alvo, ...argumentosElectronIsolados(iso),
  `--remote-debugging-port=${port}`, '--no-sandbox', '--lang=pt-BR'] : [];
const app = lancarAppIsolado(iso, exe, args, {cwd: fiel ? alvo : path.dirname(exe), env,
  stdio: ['ignore', 'pipe', 'pipe']});
let falhaSpawn;
app.on('error', (erro) => { falhaSpawn = erro; });
const log = createWriteStream(path.join(base, `${chave}-app.log`));
let logs = '';
for (const stream of [app.stdout, app.stderr]) stream.on('data', (chunk) => {
  log.write(chunk);
  logs += chunk;
});
const run = (cmd, ...args) => execFileSync(cmd, args, {encoding: 'utf8'}).trim();
const wins = () => run('wmctrl', '-lpG').split('\n').map(line => line.split(/\s+/));
const focus = () => run('xprop', '-root', '_NET_ACTIVE_WINDOW').match(/0x\w+$/)?.[0];
const equalWindow = (a, b) => Number(a) === Number(b);
const screenshot = (suffix) => run('import', '-window', 'root', path.join(base, `${chave}-${suffix}.png`));
async function until(check, what, ms = 10000) {
  const end = Date.now() + ms;
  do {
    if (falhaSpawn) throw falhaSpawn;
    const value = await check();
    if (value) return value;
    if (app.exitCode !== null) throw new Error(`Aplicativo encerrou ${app.exitCode}: ${logs.slice(-1800)}`);
    await delay(70);
  } while (Date.now() < end);
  throw new Error(`${what}; janelas=${JSON.stringify(wins())}; foco=${focus()}, log=${logs.slice(-1400)}`);
}
async function fielAvisar() {
  const data = await until(async () => {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      return pages.find(p => p.type === 'page' && /index\.html(?:[?#]|$)/.test(p.url))
        ?? pages.find(p => p.type === 'page' && p.title.includes('Summa'));
    } catch {
      return false;
    }
  }, 'Renderer Electron via CDP');
  await new Promise((resolve, reject) => {
    const ws = new WebSocket(data.webSocketDebuggerUrl);
    ws.addEventListener('error', reject);
    ws.addEventListener('open', () => ws.send(JSON.stringify({
      id: 1, method: 'Runtime.evaluate',
      params: {expression: `window.desk.notify({title: 'Summa', body: ${JSON.stringify(msg)}})`, awaitPromise: true, returnByValue: true},
    })));
    ws.addEventListener('message', (event) => {
      const resp = JSON.parse(event.data);
      if (resp.id !== 1) return;
      ws.close();
      if (resp.result?.result?.value === !controle) resolve();
      else reject(new Error(`notify: ${event.data}`));
    });
  });
}
try {
  const janela = await until(() => wins().find(row => Number(row[2]) === app.pid
    && row.slice(8).join(' ').includes(marcador)), 'Janela materiais sintéticos');
  const [wid, , , x, y, w, h] = janela;
  assert.deepEqual([w, h], ['1600', '700']);
  await until(() => equalWindow(focus(), wid), 'Summa focada inicialmente');
  console.log(`janela Summa=${wid} geometria=${x},${y},${w},${h} pid=${app.pid}`);
  if (!controle) {
    run('xdotool', 'windowminimize', wid);
    await until(() => !equalWindow(focus(), wid), 'Summa minimizada');
  }
  if (fiel) await fielAvisar();
  if (controle) {
    if (!fiel) await until(() => logs.includes('prova entregou=false'), 'Supressão com foco');
    assert.equal(equalWindow(focus(), wid), true);
    console.log('controle: notify não entregou com Summa focada');
  } else {
    const banner = await until(() => {
      try { return run('xdotool', 'search', '--onlyvisible', '--class', '^Dunst$').split('\n').at(-1); }
      catch { return false; }
    }, 'Banner D-Bus visível');
    const g = run('xdotool', 'getwindowgeometry', '--shell', banner);
    const pos = Object.fromEntries(g.split('\n').map(l => l.split('=')));
    assert.equal(equalWindow(focus(), wid), false);
    console.log(`banner=${banner} foco antes=${focus()}`);
    screenshot('banner');
    run('xdotool', 'mousemove', String(+pos.X + +pos.WIDTH / 2 | 0),
      String(+pos.Y + +pos.HEIGHT / 2 | 0), 'click', '1');
    await until(() => equalWindow(focus(), wid), 'Clique não restaurou/focou a janela');
    console.log(`foco após clique=${focus()}`);
    run('dunstctl', 'close');
    await delay(250);
    screenshot('foco');
  }
} finally {
  app.kill();
  log.end();
}
