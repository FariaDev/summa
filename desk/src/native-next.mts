// @ts-check
/* A Summa 2 é outro app (Tauri), não uma versão nova deste Electron. A última
   versão Electron precisa saber disso para instalar: no Mac o pacote não traz
   `Contents/Resources/app`, e no Windows o Setup novo instala em outra pasta,
   não grava o sinal `Summa.ready` e não reabre o app sozinho. */
import {execFile, spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {isNativeVersion} from '../updater-core.cjs';
import {defaultUserDataDirectory} from '../user-data.cjs';

export {isNativeVersion};

const UNINSTALL_KEY = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Summa';
const SETUP_TIMEOUT_MS = 20 * 60 * 1000;

/**
 * Onde o Setup novo registrou o app. Lido pelo PowerShell em UTF-8: o `reg.exe`
 * troca os acentos do nome do usuário no caminho.
 * @returns {Promise<{DisplayVersion?:string,InstallLocation?:string,MainBinaryName?:string}>}
 * @example (await readUninstallEntry()).DisplayVersion // '2.0.0'
 */
export function readUninstallEntry(): Promise<Record<string, string>> {
  const script = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-ItemProperty -LiteralPath '${UNINSTALL_KEY}' | Select-Object DisplayVersion,InstallLocation,MainBinaryName | ConvertTo-Json -Compress`;
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {windowsHide: true, timeout: 60000, encoding: 'utf8'},
      (error, stdout) => {
        if (error) return reject(error);
        try { resolve(JSON.parse(stdout)); } catch (cause) { reject(cause); }
      });
  });
}

/**
 * Instala o app nativo em silêncio e devolve o `.exe`, já conferido. Sem
 * `/UPDATE`: com ela o Setup não cria o atalho do menu Iniciar, que ainda
 * aponta para o Electron. Qualquer falha rejeita e o app antigo continua aberto.
 * @param {{file:string,version:string,env?:NodeJS.ProcessEnv,spawnFn?:typeof spawn,readEntry?:typeof readUninstallEntry,exists?:(file:string)=>boolean,timeoutMs?:number}} input
 * @returns {Promise<string>}
 * @example const exe=await installNativeWindows({file,version:'2.0.0'})
 */
export async function installNativeWindows({file, version, env = process.env, spawnFn = spawn, readEntry = readUninstallEntry, exists = fs.existsSync, timeoutMs = SETUP_TIMEOUT_MS}:
  {file: string, version: string, env?: NodeJS.ProcessEnv, spawnFn?: typeof spawn, readEntry?: () => Promise<Record<string, string>>, exists?: (file: string) => boolean, timeoutMs?: number}): Promise<string> {
  const {ELECTRON_RUN_AS_NODE: _ignored, ...cleanEnv} = env;
  await new Promise<void>((resolve, reject) => {
    /* Solto: preso a este processo, o Windows mataria o Setup no meio se a Summa caísse. */
    const child = spawnFn(file, ['/S'], {detached: true, stdio: 'ignore', windowsHide: true, env: cleanEnv});
    const timer = setTimeout(() => { child.kill(); reject(Error(`Setup: ${timeoutMs} ms`)); }, timeoutMs);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', code => { clearTimeout(timer); if (code === 0) resolve(); else reject(Error(`Setup: exit ${code}`)); });
  });
  const entry = await readEntry();
  const folder = String(entry.InstallLocation || '').replace(/^"|"$/g, '');
  const exe = folder && entry.MainBinaryName ? path.win32.join(folder, entry.MainBinaryName) : '';
  if (entry.DisplayVersion !== version || !exe || !exists(exe)) {
    throw Error(`Setup: received version=${entry.DisplayVersion} exe=${path.win32.basename(exe)}; expected version=${version}`);
  }
  return exe;
}

/**
 * Apaga o instalador já usado. Falhar não importa: com a Summa 2 instalada, um
 * arquivo preso pelo antivírus não pode abortar a passagem.
 * @param {string} dir
 * @param {(error:unknown)=>void} [onError]
 * @returns {void}
 * @example dropUsedInstaller('C:\\dados\\update-installer')
 */
export function dropUsedInstaller(dir: string, onError: (error: unknown) => void = () => {}): void {
  try { fs.rmSync(dir, {recursive: true, force: true, maxRetries: 3, retryDelay: 200}); }
  catch (error) { onError(error); }
}

/**
 * Pasta de dados da Summa 2, ao lado da `Mesa de Estudos`. Ela só nasce quando a
 * cópia da primeira abertura termina.
 * @param {{platform?:NodeJS.Platform,home?:string,env?:NodeJS.ProcessEnv}} [input]
 * @returns {string}
 * @example nativeDataDir({platform:'linux',home:'/home/ana',env:{}}) // '/home/ana/.config/Summa Nativo'
 */
export function nativeDataDir(input: {platform?: NodeJS.Platform, home?: string, env?: NodeJS.ProcessEnv} = {}): string {
  return path.join(path.dirname(defaultUserDataDirectory(input)), 'Summa Nativo');
}

export type Command = {cmd: string, args: string[]};

/**
 * Como abrir de novo esta mesma cópia, se a Summa 2 falhar.
 * @param {{deskDir:string,platform?:string,env?:NodeJS.ProcessEnv,execPath?:string,defaultApp?:boolean}} input
 * @returns {Command}
 * @example reopenCommand({deskDir:'/home/ana/summa/desk',platform:'linux',env:{},execPath:'/e/electron',defaultApp:true}) // {cmd:'/e/electron',args:['/home/ana/summa/desk']}
 */
export function reopenCommand({deskDir, platform = process.platform, execPath = process.execPath, defaultApp = !!process.defaultApp}:
  {deskDir: string, platform?: string, execPath?: string, defaultApp?: boolean}): Command {
  if (defaultApp) return {cmd: execPath, args: [deskDir]};
  const bundle = path.resolve(deskDir, '..', '..', '..');
  if (platform === 'darwin' && path.extname(bundle) === '.app') return {cmd: '/usr/bin/open', args: [bundle]};
  return {cmd: execPath, args: []};
}

/* A mesma regra do Linux: a passagem só vale com o arquivo que a Summa 2 grava
   depois de abrir os dados e a janela. Sem ele, sair com erro traz a antiga de
   volta, por mais que a cópia tenha demorado; com ele, a pessoa já usa a 2 e
   voltar dividiria os estudos em dois lugares. */
const WINDOWS_HANDOFF = [
  `Wait-Process -Id $env:SUMMA_OLD_PID -ErrorAction SilentlyContinue`,
  `$data = $env:SUMMA_NATIVE_DATA`,
  `$had = Test-Path -LiteralPath $data`,
  `$ready = $env:SUMMA_READY_FILE`,
  `$code = 1`,
  /* Sem ler o Handle, o PowerShell 5.1 perde o ExitCode. */
  `try { $app = Start-Process -FilePath $env:SUMMA_NATIVE_EXE -PassThru -ErrorAction Stop; $null = $app.Handle; while (-not $app.WaitForExit(1000)) { if (Test-Path -LiteralPath $ready) { break } }; if ($app.HasExited) { $code = $app.ExitCode } } catch { }`,
  `if (Test-Path -LiteralPath $ready) { Remove-Item -LiteralPath $ready -Force -ErrorAction SilentlyContinue; exit 0 }`,
  `if ($code -eq 0) { exit 0 }`,
  `if ((Test-Path -LiteralPath $data) -and -not $had) { Rename-Item -LiteralPath $data -NewName ((Split-Path -Leaf $data) + ' (tentativa ' + (Get-Date -Format 'yyyyMMdd-HHmmss') + ')') -ErrorAction SilentlyContinue }`,
  `if ($env:SUMMA_NATIVE_RECORD) { Remove-Item -LiteralPath $env:SUMMA_NATIVE_RECORD -Force -ErrorAction SilentlyContinue }`,
  /* [char]34 é a aspa dupla: na linha de comando ela precisaria de escape. */
  `if ($env:SUMMA_OLD_ARG) { Start-Process -FilePath $env:SUMMA_OLD_EXE -ArgumentList ([char]34 + $env:SUMMA_OLD_ARG + [char]34) } else { Start-Process -FilePath $env:SUMMA_OLD_EXE }`,
].join('; ');

/**
 * Abre o app nativo só depois de este processo sair: os dois leem os mesmos
 * estudos, e o novo os copia na primeira abertura. Se ele falhar ao abrir, apaga
 * o registro que leva a antiga até ele e reabre a antiga.
 * @param {{exe:string,reopen:Command,record?:string,data?:string,pid?:number,env?:NodeJS.ProcessEnv,spawnFn?:typeof spawn}} input
 * @returns {Promise<void>}
 * @example await openAfterExit({exe,reopen:reopenCommand({deskDir}),record:nativeAppFile(runtime)})
 */
export function openAfterExit({exe, reopen, record = '', pid = process.pid, env = process.env, data = nativeDataDir({platform: 'win32', env}), spawnFn = spawn}:
  {exe: string, reopen: Command, record?: string, data?: string, pid?: number, env?: NodeJS.ProcessEnv, spawnFn?: typeof spawn}): Promise<void> {
  const {ELECTRON_RUN_AS_NODE: _ignored, ...cleanEnv} = env;
  /* `detached` abre o PowerShell sem console, e aí ele sai sem rodar nada (visto
     no Windows de verdade). Preso a este processo, o Windows o mataria junto.
     Então um primeiro PowerShell abre o que espera, já solto e escondido. */
  return launchHidden(spawnFn, {...cleanEnv, SUMMA_HANDOFF: WINDOWS_HANDOFF,
    /* Caminhos pelo ambiente: na linha de comando, acento e `'` do nome do usuário quebrariam. */
    SUMMA_READY_FILE: path.join(os.tmpdir(), `summa-${randomUUID()}.ready`), SUMMA_OLD_PID: String(pid), SUMMA_NATIVE_EXE: exe, SUMMA_NATIVE_DATA: data, SUMMA_NATIVE_RECORD: record, SUMMA_OLD_EXE: reopen.cmd, SUMMA_OLD_ARG: reopen.args[0] || ''});
}

const WINDOWS_LAUNCH = `Start-Process -FilePath powershell.exe -WindowStyle Hidden -ErrorAction Stop -ArgumentList '-NoProfile -NonInteractive -Command Invoke-Expression $env:SUMMA_HANDOFF'`;

/* Só resolve depois de o segundo PowerShell existir: antes disso a Summa não pode sair. */
function launchHidden(spawnFn: typeof spawn, env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawnFn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_LAUNCH], {stdio: 'ignore', windowsHide: true, env});
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(Error(`PowerShell: exit ${code}`)));
  });
}

function spawnHelper(spawnFn: typeof spawn, cmd: string, args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawnFn(cmd, args, {detached: true, stdio: 'ignore', windowsHide: true, env});
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

const KEPT_NAME = /^Summa \d+\.\d+\.\d+ \(anterior(?: \d+)?\)\.(?:AppImage|app)$/;

/**
 * Esta cópia é a que a passagem para a Summa 2 guardou ao lado?
 * @param {string} file AppImage ou `.app` em execução
 * @returns {boolean}
 * @example isKeptPrevious('/home/ana/Applications/Summa 1.5.4 (anterior).AppImage') // true
 */
export function isKeptPrevious(file: string): boolean {
  return KEPT_NAME.test(path.basename(file));
}

/**
 * Guarda o AppImage atual ao lado, com um nome que a pessoa reconhece, para ela
 * ter como voltar. Nunca escreve por cima de outro arquivo.
 * @param {{appImage:string,version:string,linkFn?:typeof fs.linkSync}} input
 * @returns {string}
 * @example keepPrevious({appImage:'/apps/Summa.AppImage',version:'1.5.4'}) // '/apps/Summa 1.5.4 (anterior).AppImage'
 */
export function keepPrevious({appImage, version, linkFn = fs.linkSync}: {appImage: string, version: string, linkFn?: typeof fs.linkSync}): string {
  for (let n = 1; ; n++) {
    const kept = path.join(path.dirname(appImage), `Summa ${version} (anterior${n > 1 ? ` ${n}` : ''}).AppImage`);
    if (fs.lstatSync(kept, {throwIfNoEntry: false})) continue;
    try { linkFn(appImage, kept); }
    catch {
      /* Sistema de arquivos sem link: cópia inteira, sem deixar metade para trás. */
      try { fs.copyFileSync(appImage, kept, fs.constants.COPYFILE_EXCL); }
      catch (error: any) { if (error.code !== 'EEXIST') fs.rmSync(kept, {force: true}); throw error; }
    }
    return kept;
  }
}

/* O `sh` do sistema, e não o Electron: a montagem do AppImage some quando o app
   sai. Zumbi conta como morto, senão um lançador que não recolhe o filho
   seguraria a troca. A primeira abertura não tem prazo: a cópia dos estudos pode
   demorar. Só conta como falha sair com erro sem ter avisado que abriu; fim de
   sessão (HUP, INT, TERM) não é falha. */
const LINUX_HANDOFF = `
pid=$1 image=$2 next=$3 kept=$4 ready=$5 data=$6
shift 6
alive() { kill -0 "$pid" 2>/dev/null && ! grep -q '^State:[[:space:]]*Z' "/proc/$pid/status" 2>/dev/null; }
undo() { if [ -n "$kept" ]; then rm -f -- "$kept" "$next"; else rm -f -- "$image"; fi; }
tries=0
while alive; do
 tries=$((tries+1))
 if [ "$tries" -gt "\${SUMMA_WAIT_SECONDS:-120}" ]; then undo; exit 1; fi
 sleep 1
done
if [ -n "$next" ] && ! mv -f -- "$next" "$image"; then undo; exec "$@"; fi
had=; [ -e "$data" ] && had=1
SUMMA_APPIMAGE_READY_FILE=$ready "$image"
code=$?
if [ -e "$ready" ]; then rm -f -- "$ready"; exit 0; fi
case $code in 0|129|130|143) exit 0;; esac
if [ -n "$kept" ]; then mv -f -- "$kept" "$image"; else rm -f -- "$image"; fi
if [ -z "$had" ] && [ -e "$data" ]; then mv -- "$data" "$data (tentativa $(date +%Y%m%d-%H%M%S))"; fi
exec "$@"
`;

/**
 * Troca o AppImage e abre a Summa 2 só depois de este processo sair. Se ela
 * falhar ao abrir, devolve o anterior ao lugar e o reabre.
 * @param {{image:string,next?:string,kept?:string,reopen:Command,data?:string,pid?:number,env?:NodeJS.ProcessEnv,spawnFn?:typeof spawn}} input
 * `next` e `kept` vazios: `image` já é o arquivo novo, e desfazer é apagá-lo (zip e clone). `env` já sem a montagem atual.
 * @returns {Promise<void>}
 * @example await openAppImageAfterExit({image,next:file,kept,reopen:{cmd:image,args:[]},env:appImageEnv()})
 */
export function openAppImageAfterExit({image, next = '', kept = '', reopen, pid = process.pid, env = process.env, data = nativeDataDir({platform: 'linux', env}), spawnFn = spawn}:
  {image: string, next?: string, kept?: string, reopen: Command, data?: string, pid?: number, env?: NodeJS.ProcessEnv, spawnFn?: typeof spawn}): Promise<void> {
  const ready = path.join(path.dirname(image), `.summa-${randomUUID()}.ready`);
  return spawnHelper(spawnFn, '/bin/sh', ['-c', LINUX_HANDOFF, 'summa-passagem', String(pid), image, next, kept, ready, data, reopen.cmd, ...reopen.args], env);
}
