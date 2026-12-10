/* Driver do ensaio nativo de atualização (macOS/Linux): roda os módulos do
   PAYLOAD ANTIGO publicado (o `.app` do DMG ou o `resources/app` do AppImage
   extraído), nunca os do checkout — quem baixa, confere e troca é o updater
   da versão de partida, igual ao ensaio fechado do Windows. O orquestrador
   (`update-native-rehearsal.mts`) o chama com um JSON de configuração e lê
   as linhas de stage do stdout:
     {"stage":"ready"}      macOS: worker pré-extraiu e espera o app sair
     {"stage":"relaunched"} Linux: AppImage novo trocado e reaberto (ready)
     {"stage":"error",...}  qualquer falha, com a mensagem

   No macOS o driver sai logo após o `ready`: o worker do DMG segue destacado
   (`launchDmgUpdate` faz unref), mata quem segurava o bundle quando o PID
   sai e reabre a Mesa nova — quem fecha a partida é o orquestrador.
   No Linux o driver só sai depois que `relaunchAppImage` resolve, que é o
   sinal de janela carregada do app novo com o lock de instância. */
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const require = createRequire(import.meta.url);

/** A parte do `macos-dmg-update.cjs` antigo que o driver usa. */
type MacosDmgUpdateModule = {
  prepareDmgUpdate(input: {version: string; publicKey: string; dir: string}): Promise<{file: string}>;
  launchDmgUpdate(input: {
    file: string; app: string; dir: string; version: string; lockFile: string; pid?: number;
    env?: NodeJS.ProcessEnv;
  }): Promise<{pid?: number}>;
  waitForDmgReady(input: {child: unknown; dir: string}): Promise<void>;
};

/** A parte do `linux-appimage-update.cjs` antigo que o driver usa. */
type LinuxAppImageUpdateModule = {
  prepareAppImageUpdate(input: {version: string; publicKey: string; dir: string}): Promise<{file: string}>;
  swapAppImage(input: {file: string; appImage: string}): string;
  relaunchAppImage(input: {appImage: string; env?: NodeJS.ProcessEnv}): Promise<void>;
};

/** O registro da atualização pendente (`windows-installer-update.cjs`). */
type InstallerPendingModule = {
  markInstallerPending(input: {cacheFile: string; version: string; from: string}): Promise<unknown>;
};

/** A leitura da chave pública embutida (`updater-signature.cjs`). */
type SignatureModule = {
  readUpdatePublicKey(file: string): string;
};

/** O contrato entre orquestrador e driver (JSON no arquivo de config). */
type DriverConfig = {
  kind: 'dmg' | 'appimage';
  payloadDir: string;
  targetVersion: string;
  fromVersion: string;
  cacheFile: string;
  runtimeDir: string;
  bundlePath?: string;
  dmgStageDir?: string;
  appImagePath?: string;
  /** PID da Mesa antiga aberta pelo orquestrador: é quem o worker espera sair. */
  appPid?: number;
};

function payloadModule<T>(payloadDir: string, rel: string): T {
  const file = path.join(payloadDir, rel);
  if (!fs.existsSync(file)) {
    throw Error(`módulo da partida ausente: recebido ${file}; esperado o payload completo da versão publicada`);
  }
  return require(file) as T;
}

function stageLine(stage: string, extra: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({stage, ...extra}));
}

/**
 * macOS: baixa e confere o DMG novo com o updater antigo, marca a pendência,
 * lança o worker (pré-extração) e espera o `ready` — a troca em si acontece
 * depois que o orquestrador fecha a partida, como no app real.
 * @example await runMacosDmgDriver(config) // imprime {"stage":"ready"}
 */
async function runMacosDmgDriver(config: DriverConfig): Promise<void> {
  if (!config.bundlePath || !config.dmgStageDir) {
    throw Error(`config do driver dmg incompleta: recebido bundlePath ${JSON.stringify(config.bundlePath)}, dmgStageDir ${JSON.stringify(config.dmgStageDir)}; esperado os dois`);
  }
  /* Sem o PID da Mesa antiga o worker esperaria o PID deste driver (que sai
     no `ready`) e trocaria o bundle com o app velho ainda aberto — a nova
     abertura nasceria como segunda instância e morreria no lock, sem settle. */
  if (!config.appPid) {
    throw Error(`config do driver dmg sem o PID da partida: recebido appPid ${JSON.stringify(config.appPid)}; esperado o pid da Mesa antiga aberta`);
  }
  const signature = payloadModule<SignatureModule>(config.payloadDir, 'updater-signature.cjs');
  const publicKey = signature.readUpdatePublicKey(path.join(config.payloadDir, 'update-signing-key.pub'));
  const dmg = payloadModule<MacosDmgUpdateModule>(config.payloadDir, 'macos-dmg-update.cjs');
  const pending = payloadModule<InstallerPendingModule>(config.payloadDir, 'windows-installer-update.cjs');
  const prepared = await dmg.prepareDmgUpdate({version: config.targetVersion, publicKey, dir: config.dmgStageDir});
  await pending.markInstallerPending({cacheFile: config.cacheFile, version: config.targetVersion, from: config.fromVersion});
  const child = await dmg.launchDmgUpdate({
    file: prepared.file,
    app: config.bundlePath,
    dir: config.dmgStageDir,
    version: config.targetVersion,
    lockFile: path.join(config.runtimeDir, 'update.lock'),
    pid: config.appPid,
    env: process.env,
  });
  await dmg.waitForDmgReady({child, dir: config.dmgStageDir});
  stageLine('ready', {file: prepared.file});
}

/**
 * Linux: baixa e confere o AppImage novo com o updater antigo, marca a
 * pendência, troca por rename atômico conservando o caminho instalado e
 * reabre — o `ready` só sai quando o app novo sinaliza janela com lock.
 * @example await runLinuxAppImageDriver(config) // imprime {"stage":"relaunched"}
 */
async function runLinuxAppImageDriver(config: DriverConfig): Promise<void> {
  if (!config.appImagePath) {
    throw Error(`config do driver appimage incompleta: recebido appImagePath ${JSON.stringify(config.appImagePath)}; esperado o caminho instalado`);
  }
  const signature = payloadModule<SignatureModule>(config.payloadDir, 'updater-signature.cjs');
  const publicKey = signature.readUpdatePublicKey(path.join(config.payloadDir, 'update-signing-key.pub'));
  const appImage = payloadModule<LinuxAppImageUpdateModule>(config.payloadDir, 'linux-appimage-update.cjs');
  const pending = payloadModule<InstallerPendingModule>(config.payloadDir, 'windows-installer-update.cjs');
  const dir = path.dirname(config.appImagePath);
  const prepared = await appImage.prepareAppImageUpdate({version: config.targetVersion, publicKey, dir});
  await pending.markInstallerPending({cacheFile: config.cacheFile, version: config.targetVersion, from: config.fromVersion});
  const backup = appImage.swapAppImage({file: prepared.file, appImage: config.appImagePath});
  await appImage.relaunchAppImage({appImage: config.appImagePath, env: process.env});
  fs.rmSync(backup, {force: true});
  stageLine('relaunched', {appImage: config.appImagePath});
}

async function main(): Promise<void> {
  const configFile = process.argv[2] || '';
  if (!configFile) throw Error('driver sem config: recebido vazio; esperado o caminho do JSON de configuração');
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8')) as DriverConfig;
  if (config.kind === 'dmg') await runMacosDmgDriver(config);
  else if (config.kind === 'appimage') await runLinuxAppImageDriver(config);
  else throw Error(`kind do driver: recebido ${JSON.stringify(config.kind)}; esperado "dmg" ou "appimage"`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(JSON.stringify({stage: 'error', message}));
    process.exitCode = 1;
  });
}
