import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdirSync, realpathSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {encerrarArvoreDoFilho} from '../scripts/encerrar-arvore.mjs';
import {ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, lancarAppIsolado} from '../scripts/isolamento-captura.mjs';

const bin = process.env.SUMMA_TESTE_BIN;
const uia = fileURLToPath(new URL('fixtures/curso-pasta-windows.ps1', import.meta.url));

test('Folder abre a pasta sintética no Explorer sem encerrar a Summa instalada', {
  skip: process.platform !== 'win32' || !bin ? 'Requer desktop Windows e SUMMA_TESTE_BIN' : false,
}, async () => {
  const iso = criarBaseIsolada('curso-pasta-windows');
  const marcador = 'Curso Sintetico Pasta';
  const courseId = 'curso-sintetico-pasta';
  const pasta = path.join(iso.runtimeDir, 'Notas, calculo & listas');
  mkdirSync(pasta, {recursive: true});
  const estado = {courseId, activeCourseId: courseId, uiLanguage: 'en', releaseNotesSeen: '2.0.0'};
  const config = {vaultPath: iso.runtimeDir, runtimePath: iso.runtimeDir,
    courses: [{id: courseId, name: marcador, path: pasta, color: '#4a4a4a'}]};
  for (const [nome, valor] of Object.entries({config, estado, desk: estado})) {
    writeFileSync(path.join(iso.runtimeDir, `${nome}.json`), JSON.stringify(valor));
  }
  conferirSementeSintetica(iso.runtimeDir, marcador);
  const env = ambienteIsolado(iso, {SUMMA_NATIVO_CASCA: '1', WEBVIEW2_USER_DATA_FOLDER: iso.userDataDir});
  const app = lancarAppIsolado(iso, bin, [], {cwd: path.dirname(bin), env, stdio: 'ignore'});
  try {
    const resultado = await promisify(execFile)('powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', uia,
        String(app.pid), marcador, realpathSync.native(pasta)], {timeout: 60000, windowsHide: true});
    assert.match(resultado.stdout, /Explorer abriu a pasta sintetica/);
    assert.equal(app.exitCode, null, 'A Summa deve continuar aberta');
  } catch (erro) {
    const codigo = app.exitCode === null ? 'em execução' : `0x${(app.exitCode >>> 0).toString(16)}`;
    throw new Error(`Summa: ${codigo}. ${erro.stdout || erro.message}`, {cause: erro});
  } finally {
    await encerrarArvoreDoFilho(app);
  }
});
