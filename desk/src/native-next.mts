// @ts-check
/* A Summa 2 é outro app (Tauri), não uma versão nova deste Electron. A última
   versão Electron precisa saber disso para instalar: no Mac o pacote não traz
   `Contents/Resources/app`, e no Windows o Setup novo instala em outra pasta,
   não grava o sinal `Summa.ready` e não reabre o app sozinho. */
import {execFile, spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const UNINSTALL_KEY = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Summa';
const SETUP_TIMEOUT_MS = 20 * 60 * 1000;

/**
 * A versão anunciada já é o app nativo?
 * @param {string} version com ou sem `v`
 * @returns {boolean}
 * @example isNativeVersion('2.0.0') // true
 */
export function isNativeVersion(version: string): boolean {
  return Number(/^v?(\d+)\./.exec(String(version))?.[1]) >= 2;
}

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
    const child = spawnFn(file, ['/S'], {stdio: 'ignore', windowsHide: true, env: cleanEnv});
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
 * Abre o app nativo só depois de este processo sair: os dois leem os mesmos
 * estudos, e o novo os copia na primeira abertura.
 * @param {{exe:string,pid?:number,env?:NodeJS.ProcessEnv,spawnFn?:typeof spawn}} input
 * @returns {Promise<void>}
 * @example await openAfterExit({exe})
 */
export function openAfterExit({exe, pid = process.pid, env = process.env, spawnFn = spawn}:
  {exe: string, pid?: number, env?: NodeJS.ProcessEnv, spawnFn?: typeof spawn}): Promise<void> {
  const {ELECTRON_RUN_AS_NODE: _ignored, ...cleanEnv} = env;
  const script = `Wait-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue; Start-Process -FilePath $env:SUMMA_NATIVE_EXE`;
  return new Promise((resolve, reject) => {
    const child = spawnFn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script],
      {detached: true, stdio: 'ignore', windowsHide: true, env: {...cleanEnv, SUMMA_NATIVE_EXE: exe}});
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}
