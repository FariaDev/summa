import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const SCRIPT = fileURLToPath(new URL('../src-tauri/resources/definir-aumid-atalho.ps1', import.meta.url));
const powershell = (comando, env) => execFileSync('powershell.exe',
  ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', comando], {env, encoding: 'utf8'}).trim();

test('o atalho da 1.5.x (electron.exe) passa a abrir a Summa nova; outro alvo fica', {
  skip: process.platform !== 'win32' && 'só no Windows',
}, () => {
  const raiz = mkdtempSync(join(tmpdir(), 'summa-atalho-'));
  try {
    const app = join(raiz, 'app');
    const menu = join(raiz, 'appdata', 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    const mesa = join(raiz, 'perfil', 'Desktop');
    for (const pasta of [join(app, 'resources'), menu, mesa]) mkdirSync(pasta, {recursive: true});
    copyFileSync(SCRIPT, join(app, 'resources', 'definir-aumid-atalho.ps1'));
    const novo = join(app, 'summa-nativo-tauri.exe');
    const antigo = join(raiz, 'electron.exe');
    const outro = join(raiz, 'outro.exe');
    for (const arquivo of [novo, antigo, outro]) writeFileSync(arquivo, 'x');
    const env = {...process.env, APPDATA: join(raiz, 'appdata'), USERPROFILE: join(raiz, 'perfil'),
      ProgramData: join(raiz, 'nada'), PUBLIC: join(raiz, 'nada')};
    const atalhos = {[join(menu, 'Summa.lnk')]: antigo, [join(mesa, 'Summa.lnk')]: outro};
    for (const [atalho, alvo] of Object.entries(atalhos)) {
      powershell(`$l=(New-Object -ComObject WScript.Shell).CreateShortcut('${atalho}');$l.TargetPath='${alvo}';$l.Save()`, env);
    }
    powershell(`& '${join(app, 'resources', 'definir-aumid-atalho.ps1')}'`, env);
    const alvoDe = (atalho) => powershell(`(New-Object -ComObject WScript.Shell).CreateShortcut('${atalho}').TargetPath`, env)
      .toLowerCase().split('\\').pop();
    assert.equal(alvoDe(join(menu, 'Summa.lnk')), 'summa-nativo-tauri.exe');
    assert.equal(alvoDe(join(mesa, 'Summa.lnk')), 'outro.exe');
  } finally {
    rmSync(raiz, {recursive: true, force: true});
  }
});
