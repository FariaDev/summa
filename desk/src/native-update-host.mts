// @ts-check
/* A parte do `update-host.cjs` que leva à Summa 2, o app nativo. O que muda em
   relação às outras atualizações: os dados da 2 são uma cópia feita na primeira
   abertura, então ela nunca abre com este app ainda gravando. */
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {installRoot} from '../config.cjs';
import {nativeAppFile, recordInstalledApp, replacedByNative, replacedCopyRecord} from '../installed-app-redirect.cjs';
import {isKeptPrevious, isNativeVersion, reopenCommand} from './native-next.mts';

const requireLocal = createRequire(import.meta.url);
const {keepStudyPaths} = requireLocal('../installer-switch.cjs');
const {appImageEnv} = requireLocal('../linux-appimage-update.cjs');
const {readCache} = requireLocal('../updater-core.cjs');
const {releaseLock} = requireLocal('../updater-worker.cjs');
const {message} = requireLocal('./i18n.mjs');
const {causeArg, causeText} = requireLocal('./error-detail.mjs');

type Apply = {target: string, installed: string, file: string, lock: {file: string}};
type Deps = {app: any, runtime: string, deskDir: string, platform: string, env: NodeJS.ProcessEnv, configFile: string, config: () => any,
  appendLog: (area: string, line: string) => void, installerUpdate: any, native: any, cacheFile: string, installerDir: string, appImage: string, nativeKind: string};

/**
 * Passos da passagem para a Summa 2 usados pelo `registerUpdateHost`.
 * @param {Deps} deps
 * @example const nativeHost=createNativeUpdateHost({app,runtime,deskDir,platform,env,configFile,config,appendLog,installerUpdate,native,cacheFile,installerDir,appImage,nativeKind});
 */
export function createNativeUpdateHost({app, runtime, deskDir, platform, env, configFile, config, appendLog, installerUpdate, native, cacheFile, installerDir, appImage, nativeKind}: Deps) {
  /* Zip ou clone que nunca salvou a config guarda os estudos em `desk/.runtime`, e
     a Summa 2 só os acha pelo `runtimePath` do config.json. */
  function keepPaths(): void {
    if (configFile) keepStudyPaths({configFile, config: config(), runtime, env});
  }
  function tryKeepPaths(): void {
    try { keepPaths(); } catch (error) { appendLog('update', `caminhos dos estudos não gravados: ${causeText(error)}`); }
  }

  /* Com o Setup da Summa 2 em curso, fechar a janela espera ele terminar: sair no
     meio deixaria o lock preso por 30 min e a 2 instalada sem abrir. */
  let settingUp = false, quitAsked = false;
  const holding = (step: (input: any) => Promise<any>) => async (input: any) => {
    settingUp = true;
    try { return await step(input); }
    catch (error) { if (quitAsked) setTimeout(() => app.quit(), 0); throw error; }
    finally { settingUp = false; }
  };
  const switchNative = {...native,
    installNativeWindows: holding(input => native.installNativeWindows(input)),
    openAfterExit: holding(input => native.openAfterExit(input))};
  function holdQuit(event: {preventDefault: () => void}): boolean {
    if (!settingUp) return false;
    event.preventDefault();
    quitAsked = true;
    return true;
  }

  async function handOff({target, installed, lock}: Apply, errorKey: string, step: () => Promise<string>, undo: () => void) {
    let line;
    try {
      keepPaths();
      await installerUpdate.markInstallerPending({cacheFile, version: target, from: installed});
      line = await step();
    } catch (error) {
      undo();
      await installerUpdate.clearInstallerPending({cacheFile});
      throw Error(message(errorKey, {error: causeArg(error)}), {cause: error});
    } finally { releaseLock(lock.file); }
    appendLog('update', line);
    setTimeout(() => app.quit(), 400);
    return {ok: true, version: target};
  }

  /* O Setup termina com este app aberto, noutra pasta; só então ele sai. */
  function applySetup(ready: Apply) {
    const record = nativeAppFile(runtime);
    return handOff(ready, 'err.update.installerStart', async () => {
      const exe = await switchNative.installNativeWindows({file: ready.file, version: ready.target, env});
      fs.rmSync(installerDir, {recursive: true, force: true});
      /* Esta instalação continua no disco; daqui em diante, abri-la leva à Summa 2. */
      recordInstalledApp({runtime, deskDir, target: 'exe', appPath: exe, version: ready.target, file: record});
      await switchNative.openAfterExit({exe, reopen: reopenCommand({deskDir}), record, env});
      return `Summa v${ready.target} instalada; abre quando esta fechar`;
    }, () => fs.rmSync(record, {force: true}));
  }

  /* Um processo à parte espera este app sair, troca o arquivo e abre a nova, sem
     prazo para a cópia dos estudos. O anterior fica ao lado. */
  function applyAppImage(ready: Apply) {
    let kept = '';
    return handOff(ready, 'err.update.appImageStart', async () => {
      kept = native.keepPrevious({appImage, version: ready.installed});
      await native.openAppImageAfterExit({image: appImage, next: ready.file, kept, reopen: {cmd: appImage, args: []}, env: appImageEnv({env})});
      return `AppImage da v${ready.target} conferido; entra no lugar quando esta fechar (anterior guardado em ${path.basename(kept)})`;
    }, () => { for (const extra of [kept, ready.file]) if (extra) fs.rmSync(extra, {force: true}); });
  }

  const running = nativeKind === 'appimage' ? appImage : nativeKind === 'dmg' ? path.resolve(deskDir, '..', '..', '..') : '';
  const keptPrevious = isKeptPrevious(running);

  /**
   * Na abertura, resolve a marca deixada por uma passagem. Devolve true quando não
   * resta nada para as conferências comuns.
   */
  function settlePassage(): boolean {
    if (!isNativeVersion(readCache(cacheFile)?.installerPending?.version || '')) return false;
    const failed = (error: any) => appendLog('update', `resultado da passagem não registrado: ${causeArg(error)}`);
    /* Aberta de propósito depois da passagem (a cópia guardada ao lado, ou com
       `SUMMA_NO_REDIRECT=1`), a antiga não pode dizer que a Summa 2 não foi instalada. */
    if (keptPrevious || replacedByNative({runtime, deskDir, platform}) || (!nativeKind && replacedCopyRecord({runtime, root: installRoot(deskDir), platform}))) {
      installerUpdate.clearInstallerPending({cacheFile}).catch(failed);
      return true;
    }
    if (nativeKind || platform === 'win32') return false;
    /* Zip ou clone que voltou porque a Summa 2 não abriu. */
    installerUpdate.settleInstallerUpdate({cacheFile, current: app.getVersion(), failureReason: message('err.update.installerFailed')}).catch(failed);
    return true;
  }

  /* Quem baixar a Summa 2 pelo site, sem clicar em nada aqui, também acha os estudos. */
  function onAnnounced(result: {status: string, version: string}): void {
    if (['update', 'legacy-origin'].includes(result.status) && isNativeVersion(result.version)) tryKeepPaths();
  }

  return {keepPaths, tryKeepPaths, onAnnounced, switchNative, holdQuit, applySetup, applyAppImage, keptPrevious, settlePassage};
}
