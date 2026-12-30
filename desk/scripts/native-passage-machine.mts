/* O que muda em cada sistema no ensaio da passagem para a Summa 2
   (`native-passage-rehearsal.mts`): instalar, listar processos, matar, tirar
   foto e limpar. Só roda em máquina descartável do GitHub Actions, porque usa a
   pasta de dados e os lugares de instalação de verdade. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync, spawn, spawnSync} from 'node:child_process';

export type Proc = {pid: number, exe: string};
export type Program = {cmd: string, args: string[]};

const {platform} = process;
const HOME = os.homedir();
const LOCAL = process.env.LOCALAPPDATA || '';
const APPS = platform === 'darwin' ? '/Applications' : path.join(HOME, 'Applications');
const OLD_WINDOWS = path.join(LOCAL, 'Programs', 'Summa');
const NEW_WINDOWS = path.join(LOCAL, 'Summa');
const UNINSTALL_KEY = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Summa';
const SHORTCUT = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Summa.lnk');

export const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export function run(cmd: string, args: string[], timeout = 300000): string {
  return execFileSync(cmd, args, {encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024}).trim();
}

export function powershell(script: string): string {
  return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${script}`]);
}

/** Os processos com o caminho do executável. */
export function processes(): Proc[] {
  if (platform === 'linux') return fs.readdirSync('/proc').filter(name => /^\d+$/.test(name)).flatMap(name => {
    try { return [{pid: Number(name), exe: fs.readlinkSync(`/proc/${name}/exe`)}]; } catch { return []; }
  });
  if (platform === 'darwin') return run('/bin/ps', ['-axo', 'pid=,comm=']).split('\n').map(line => {
    const [, pid, exe] = /^\s*(\d+)\s+(.*)$/.exec(line) || [];
    return {pid: Number(pid), exe: exe || ''};
  });
  const rows = JSON.parse(powershell('ConvertTo-Json -Compress @(Get-CimInstance Win32_Process | Where-Object ExecutablePath | Select-Object ProcessId,ExecutablePath)'));
  return rows.map((row: {ProcessId: number, ExecutablePath: string}) => ({pid: row.ProcessId, exe: row.ExecutablePath}));
}

export const isNewApp = ({exe}: Proc) => /summa-nativo-tauri(?:\.exe)?$/.test(exe);
/** A antiga instalada, ou a cópia de código em `sourceDir`. */
export function isOldApp({exe}: Proc, sourceDir: string): boolean {
  if (exe.startsWith(sourceDir + path.sep)) return true;
  if (platform === 'win32') return exe.toLowerCase() === path.join(OLD_WINDOWS, 'electron.exe').toLowerCase();
  if (platform === 'linux') return /\/\.mount_Summa[^/]*\/electron$/.test(exe);
  return /\/Applications\/Summa[^/]*\.app\/Contents\/MacOS\//.test(exe) && !isNewApp({pid: 0, exe});
}

/** Mata à força, com código de erro, como uma queda. */
export function kill(procs: Proc[]): void {
  for (const {pid} of procs) {
    try { if (platform === 'win32') run('taskkill.exe', ['/F', '/PID', String(pid)]); else process.kill(pid, 'SIGKILL'); }
    catch { /* já saiu */ }
  }
}

/** Derruba a Summa 2 assim que a pasta de dados dela nasce: copiou, mas ainda não abriu. */
export async function crashWhenCopied(data: string, timeoutMs = 240000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (!fs.existsSync(data)) {
    if (Date.now() > end) throw Error('a Summa 2 não criou a pasta de dados');
    await sleep(10);
  }
  /* `processes()` no Windows leva perto de 1 s; pelo nome é imediato. */
  if (platform === 'win32') run('taskkill.exe', ['/F', '/IM', 'summa-nativo-tauri.exe']);
  else kill(processes().filter(isNewApp));
}

function copyFromDmg(dmg: string, to: string): void {
  const mount = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-volume-'));
  run('/usr/bin/hdiutil', ['attach', '-nobrowse', '-readonly', '-mountpoint', mount, dmg]);
  try { run('/usr/bin/ditto', [path.join(mount, 'Summa.app'), to]); }
  finally { run('/usr/bin/hdiutil', ['detach', '-force', mount]); }
}

/** Instala como a pessoa instalaria e devolve o que abre o app. */
export function install(file: string, native = false): Program {
  if (platform === 'win32') {
    run(file, ['/S']);
    if (!native) return {cmd: path.join(OLD_WINDOWS, 'electron.exe'), args: []};
    return {cmd: path.join(NEW_WINDOWS, 'summa-nativo-tauri.exe'), args: []};
  }
  fs.mkdirSync(APPS, {recursive: true});
  if (platform === 'linux') {
    const image = path.join(APPS, 'Summa-x86_64.AppImage');
    fs.copyFileSync(file, image);
    fs.chmodSync(image, 0o755);
    return {cmd: image, args: []};
  }
  const app = path.join(APPS, 'Summa.app');
  copyFromDmg(file, app);
  if (native) return {cmd: '/usr/bin/open', args: [app]};
  const name = run('/usr/bin/plutil', ['-extract', 'CFBundleExecutable', 'raw', '-o', '-', path.join(app, 'Contents', 'Info.plist')]);
  return {cmd: path.join(app, 'Contents', 'MacOS', name), args: []};
}

/** Mesmo DMG, com o executável sem permissão: a assinatura confere e o `open` falha. */
export function brokenDmg(dmg: string, out: string): string {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-quebrada-'));
  const app = path.join(stage, 'Summa.app');
  copyFromDmg(dmg, app);
  fs.chmodSync(path.join(app, 'Contents', 'MacOS', 'summa-nativo-tauri'), 0o644);
  run('/usr/bin/codesign', ['--verify', '--deep', app]);
  run('/usr/bin/hdiutil', ['create', '-volname', 'Summa', '-srcfolder', stage, '-ov', '-format', 'UDZO', out]);
  return out;
}

/** O que o programa escreve em 20 s: o motivo de uma abertura que falhou. */
export function outputOf(file: string): string {
  fs.chmodSync(file, 0o755);
  const {stdout, stderr, status, signal} = spawnSync(file, [], {encoding: 'utf8', timeout: 20000});
  return `saída ${status ?? signal}\n${stdout}${stderr}`.slice(-6000);
}

export function start({cmd, args}: Program, env: NodeJS.ProcessEnv = process.env): void {
  spawn(cmd, args, {detached: true, stdio: 'ignore', env}).unref();
}

/** O que a pessoa vê, no log do job: os artefatos não abrem em todo lugar. */
export function photo(name: string, dir: string): void {
  const file = path.join(dir, `${name}.jpg`);
  try {
    if (platform === 'linux') run('import', ['-window', 'root', '-resize', '1400x>', '-quality', '60', file]);
    else if (platform === 'darwin') {
      run('/usr/sbin/screencapture', ['-x', '-t', 'jpg', file]);
      run('/usr/bin/sips', ['-Z', '1400', '-s', 'formatOptions', '60', file]);
    } else powershell(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location,[Drawing.Point]::Empty,$b.Size); $s=New-Object Drawing.Bitmap $i,1400,([int](1400*$b.Height/$b.Width)); $s.Save('${file}',[Drawing.Imaging.ImageFormat]::Jpeg)`);
    for (const part of fs.readFileSync(file).toString('base64').match(/.{1,4000}/g) || []) console.log(`FOTO ${name} ${part}`);
  } catch (error) { console.log(`foto ${name} não tirada: ${(error as Error).message}`); }
}

export const keptApp = () => path.join(APPS, platform === 'darwin' ? 'Summa 1.5.4 (anterior).app' : 'Summa 1.5.4 (anterior).AppImage');
export const desktopEntry = () => fs.readFileSync(path.join(HOME, '.local', 'share', 'applications', 'summa.desktop'), 'utf8');

/** Atalho do menu Iniciar e chave de Aplicativos instalados. */
export function windowsOwner(): {shortcut: string, folder: string} {
  return JSON.parse(powershell(`ConvertTo-Json -Compress @{shortcut=[string](New-Object -ComObject WScript.Shell).CreateShortcut('${SHORTCUT}').TargetPath; folder=[string](Get-ItemProperty -LiteralPath '${UNINSTALL_KEY}' -ErrorAction SilentlyContinue).InstallLocation}`));
}

export async function uninstallOldWindows(): Promise<void> {
  const file = path.join(OLD_WINDOWS, 'Uninstall Summa.exe');
  run(file, ['/S']);
  /* O desinstalador do NSIS se copia para o TEMP e o primeiro processo sai logo. */
  for (let i = 0; i < 60 && fs.existsSync(OLD_WINDOWS); i++) await sleep(1000);
  if (fs.existsSync(OLD_WINDOWS)) throw Error('a pasta da antiga continuou depois de desinstalar');
}

const FILLERS = [1, 2, 3, 4, 5].map(n => path.join(HOME, `ensaio-disco-cheio-${n}.bin`));
const freeMb = () => { const {bavail, bsize} = fs.statfsSync(HOME); return bavail * bsize / 1048576; };

/** Enche o disco da pessoa até sobrarem `leaveMb`; o Windows ainda libera espaço no meio, daí os vários arquivos. */
export async function fillDisk(leaveMb: number): Promise<void> {
  freeDisk();
  for (const file of FILLERS) {
    const bytes = String(Math.floor((freeMb() - leaveMb) * 1048576));
    if (Number(bytes) < 1048576) break;
    if (platform === 'win32') run('fsutil.exe', ['file', 'createnew', file, bytes]);
    else run('fallocate', ['-l', bytes, file]);
    await sleep(2000);
  }
  console.log(`ensaio: disco cheio; livres ${Math.round(freeMb())} MB`);
}
export const freeDisk = () => { for (const file of FILLERS) fs.rmSync(file, {force: true}); };

/** O aviso nativo da Summa 2 que recusa abrir: aperta o OK. */
export function pressOk(title: string): void {
  if (platform === 'win32') powershell(`$s=New-Object -ComObject WScript.Shell; if (-not $s.AppActivate('${title}')) { throw 'aviso não achado' }; Start-Sleep -Milliseconds 500; $s.SendKeys('{ENTER}')`);
  else {
    /* O OK ocupa a faixa de baixo do aviso. */
    const id = run('xdotool', ['search', '--sync', '--onlyvisible', '--name', title], 30000).trim().split('\n').at(-1)!;
    const size = (key: string) => Number(run('xdotool', ['getwindowgeometry', '--shell', id]).match(RegExp(`^${key}=(\\d+)`, 'm'))![1]);
    run('xdotool', ['windowactivate', '--sync', id, 'mousemove', '--window', id, String(size('WIDTH') >> 1), String(size('HEIGHT') - 15), 'click', '1'], 30000);
  }
}

/** Mata quem espera para abrir ou devolver, como um computador desligado no meio. */
export function killHelper(): void {
  try { if (platform === 'win32') run('taskkill.exe', ['/F', '/IM', 'powershell.exe']); else run('pkill', ['-9', '-f', 'summa-passagem']); }
  catch { /* nenhum */ }
}

/** Máquina como nova, para o caso seguinte. */
export async function wipe(folders: string[], sourceDir: string): Promise<void> {
  kill(processes().filter(proc => isNewApp(proc) || isOldApp(proc, sourceDir)));
  freeDisk();
  await sleep(3000);
  const targets = [...folders];
  if (platform === 'win32') {
    targets.push(OLD_WINDOWS, NEW_WINDOWS, SHORTCUT);
    powershell(`Remove-Item -LiteralPath '${UNINSTALL_KEY}' -Recurse -Force -ErrorAction SilentlyContinue; exit 0`);
  } else if (platform === 'darwin') targets.push(...fs.readdirSync(APPS).filter(name => /^Summa.*\.app$/.test(name)).map(name => path.join(APPS, name)));
  else targets.push(APPS, path.join(HOME, '.local', 'share', 'applications', 'summa.desktop'));
  for (const target of targets) fs.rmSync(target, {recursive: true, force: true, maxRetries: 10, retryDelay: 500});
}
