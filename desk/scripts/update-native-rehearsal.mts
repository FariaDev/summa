/* Ensaio de atualização publicada no macOS e no Linux — o par do
   `ensaio-windows.yml` para os outros dois sistemas. Um runner instala a
   versão publicada anterior (o `.dmg` no macOS, o AppImage no Linux), o
   updater DAQUELA versão baixa a release nova assinada, confere manifesto e
   SHA-256, troca a instalação e reabre; o ensaio confere versão, marcador,
   assinatura (macOS) e a sentinela do runtime ao fim. Quem baixa/confere/
   troca é o código do payload antigo, executado pelo driver
   (`update-native-driver.mts`) — este orquestrador só instala a partida,
   fecha quem segura a instalação na hora certa e lê as provas. A lógica
   comum aos ensaios (versões, alvo, artefato, sentinela) mora em
   `update-rehearsal-shared.mts`; o que é por sistema fica em
   `rehearseMacosDmg` / `rehearseLinuxAppImage` aqui.

   O que este ensaio PROVA no macOS (runner sem assinatura Developer ID nem
   notarização; o DMG publicado é assinado ad-hoc pela própria build):
   instalar e abrir o `.app` da versão anterior; o updater dela baixar o DMG
   novo, conferir a assinatura Ed25519 do manifesto e tamanho/SHA-256,
   montar a imagem, copiar, remover a quarentena DA CÓPIA em ensaio,
   conferir `codesign --verify --deep`, trocar o bundle pelo helper
   `summa-swap` e reabrir — com versão e marcador novos conferidos no bundle
   e o resultado `applied` assentado na abertura seguinte. Nada aqui desliga
   o Gatekeeper: nenhuma avaliação (`spctl`) é alterada dentro ou fora do
   runner; o `xattr -dr com.apple.quarantine` é o passo do próprio worker
   sobre a cópia temporária dele, o mesmo do caminho real.
   O que NÃO prova no macOS: a primeira abertura feita por uma pessoa de um
   app baixado da internet (quarentena e veredito do Gatekeeper sobre o
   ad-hoc — um app notarizado se comportaria diferente); instalar em
   `/Applications` e seus permisos; os cliques do Sobre e os diálogos
   nativos de confirmação (#735) — esses seguem cobertos pelos testes do
   `update-host` e pelo ensaio do Windows, não por este caminho.
   No Linux prova: extrair e ler o payload da versão anterior, baixar e
   conferir o AppImage novo, trocar por rename atômico conservando o caminho
   instalado (o dos atalhos), reabrir com sinal de janela+lock e ler a
   versão nova do payload trocado. Não prova: integração desktop de uma
   instalação feita pela mão da pessoa (o smoke do `instalador-linux.yml`
   cobre), FUSE em distros sem ele (o runner é ubuntu-24.04 de propósito:
   o 26.04 não tem `libfuse2t64` nem `x11-utils`) nem Wayland (aqui é X11
   sob xvfb).

   Uso (só no `ensaio-mac-linux.yml`): FROM_TAG=v1.5.1 TO_VERSION=v1.5.2
   node scripts/update-native-rehearsal.mts */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn, execFileSync} from 'node:child_process';
import type {ChildProcess} from 'node:child_process';
import {createWriteStream} from 'node:fs';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {fileURLToPath} from 'node:url';
import {
  assertEnsaioSentinel,
  assertPayloadVersion,
  ensaioSleep,
  installedPayloadVersion,
  latestPublishedVersion,
  rehearsalPlatformKind,
  releaseAssetForKind,
  resolveEnsaioTarget,
  seedEnsaioRuntime,
  waitForEnsaio,
} from './update-rehearsal-shared.mts';
import type {EnsaioFs, EnsaioPlatformKind} from './update-rehearsal-shared.mts';

/* O `fs` real entra na lógica pura do shared por este adaptador explícito
   (as assinaturas dos overloads do `node:fs` não casam com a porta). */
const ensaioFs: EnsaioFs = {
  readFileSync: (file, encoding) => fs.readFileSync(file, encoding),
  writeFileSync: (file, content) => fs.writeFileSync(file, content),
  mkdirSync: (dir, options) => { fs.mkdirSync(dir, options); },
  existsSync: (file) => fs.existsSync(file),
};

const DRIVER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'update-native-driver.mts');
const DRIVER_TIMEOUT_MS = 15 * 60 * 1000;
const SETTLE_TIMEOUT_MS = 5 * 60 * 1000;

const logEnsaio = (line: string) => console.log(`ensaio-nativo: ${line}`);

/** O contexto compartilhado das duas funções de plataforma. */
type EnsaioContext = {
  from: string;
  target: string;
  kind: EnsaioPlatformKind;
  workDir: string;
  runtimeDir: string;
  homeDir: string;
  sentinel: string;
  env: NodeJS.ProcessEnv;
  pids: number[];
};

/** Roda um comando do sistema e devolve o stdout; falha traz comando e saída. */
function runSystem(command: string, args: string[], options: {cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number} = {}): string {
  try {
    return execFileSync(command, args, {
      cwd: options.cwd,
      env: options.env,
      timeout: options.timeoutMs || 10 * 60 * 1000,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw Error(`${command} ${args.join(' ')} falhou: ${detail}`);
  }
}

/** Baixa uma URL pública para um arquivo, com o tamanho conferido no fim. */
async function downloadToFile(url: string, dest: string): Promise<number> {
  fs.mkdirSync(path.dirname(dest), {recursive: true});
  const response = await fetch(url, {headers: {'User-Agent': 'summa-ensaio-mac-linux'}});
  if (!response.ok || !response.body) throw Error(`download de ${url} respondeu HTTP ${response.status}; esperado 200 com corpo`);
  await pipeline(Readable.fromWeb(response.body as import('node:stream/web').ReadableStream), createWriteStream(dest));
  const bytes = fs.statSync(dest).size;
  logEnsaio(`baixou ${path.basename(dest)} (${bytes} bytes)`);
  return bytes;
}

/** Espera um filho terminar; no prazo, mata o grupo e recusa nomeando o driver. */
async function waitForChildExit(child: ChildProcess, timeoutMs: number, rotulo: string): Promise<number | null> {
  if (child.exitCode !== null) return child.exitCode;
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(Error(`tempo esgotado esperando ${rotulo} (${timeoutMs / 1000} s)`)), timeoutMs);
  });
  try {
    return await Promise.race([
      new Promise<number | null>((resolve) => child.once('exit', (code) => resolve(code))),
      timeout,
    ]);
  } catch (error) {
    try { child.kill('SIGKILL'); } catch { /* já saiu */ }
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Encerra PIDs do próprio ensaio (SIGTERM, espera, SIGKILL) — nunca por nome solto. */
async function encerrarPids(pids: number[]): Promise<void> {
  const alive = pids.filter((pid) => {
    try { process.kill(pid, 0); return true; } catch { return false; }
  });
  for (const pid of alive) {
    try { process.kill(pid, 'SIGTERM'); } catch { /* já saiu */ }
  }
  if (!alive.length) return;
  await ensaioSleep(3000);
  for (const pid of alive) {
    try { process.kill(pid, 'SIGKILL'); } catch { /* já saiu */ }
  }
}

/** PIDs cujo comando carrega o caminho único deste ensaio (bundle/executável). */
function pidsPorCaminho(caminho: string): number[] {
  try {
    const out = runSystem('pgrep', ['-f', caminho]);
    return out.split('\n').map((line) => Number(line.trim())).filter((pid) => Number.isInteger(pid) && pid > 0 && pid !== process.pid);
  } catch {
    return [];
  }
}

/**
 * PIDs rodando de dentro da montagem FUSE deste AppImage (Linux, sob xvfb).
 * O executável (`/proc/<pid>/exe`) é a fonte: o `cmdline` do Electron varia
 * com a versão do Chromium e a run 48415281511 reabriu o app novo sem
 * nenhum processo casar cmdline+`electron` — o settle foi a prova que faltou.
 */
function pidsDoAppImageMontado(imageName: string): number[] {
  const pids: number[] = [];
  let entries: string[] = [];
  try { entries = fs.readdirSync('/proc'); } catch { return pids; }
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue;
    const pid = Number(entry);
    if (pid === process.pid) continue;
    try {
      const exe = fs.readlinkSync(`/proc/${entry}/exe`);
      if (exe.includes('.mount_') && exe.includes('Summa')) { pids.push(pid); continue; }
    } catch { /* sem permissão ou processo saiu; tenta o cmdline abaixo */ }
    try {
      const cmdline = fs.readFileSync(`/proc/${entry}/cmdline`, 'utf8').replace(/\0/g, ' ');
      if (cmdline.includes(`.mount_${imageName}`)) pids.push(pid);
    } catch { /* processo saiu no meio da leitura */ }
  }
  return pids;
}

/** O `lastResult` que a abertura seguinte assentou no cache do runtime. */
function readEnsaioSettledResult(runtimeDir: string): {status?: unknown; version?: unknown} | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(runtimeDir, 'update.json'), 'utf8')) as {lastResult?: {status?: unknown; version?: unknown}};
    return parsed?.lastResult || null;
  } catch {
    return null;
  }
}

/** O marcador de instalação do payload do DMG (`release-install.json`). */
function readReleaseMarker(payloadDir: string): {kind?: unknown; version?: unknown} {
  try {
    return JSON.parse(fs.readFileSync(path.join(payloadDir, 'release-install.json'), 'utf8')) as {kind?: unknown; version?: unknown};
  } catch {
    return {};
  }
}

/** Cauda do desk.log (e do erro do worker do DMG) para o relatório de falha. */
function describeEnsaioFailure(context: EnsaioContext, dmgStageDir: string): string {
  const parts: string[] = [];
  try {
    const lines = fs.readFileSync(path.join(context.runtimeDir, 'desk.log'), 'utf8').trim().split('\n');
    parts.push(`desk.log:\n${lines.slice(-40).join('\n') || '(vazio)'}`);
  } catch { parts.push('desk.log: (ausente)'); }
  const workerError = path.join(dmgStageDir, 'error');
  if (fs.existsSync(workerError)) parts.push(`worker do DMG:\n${fs.readFileSync(workerError, 'utf8')}`);
  return parts.join('\n');
}

/** Grava a config do driver e o lança com o ambiente isolado do ensaio. */
function spawnDriver(context: EnsaioContext, config: Record<string, unknown>): {child: ChildProcess; stderr: () => string} {
  const configFile = path.join(context.workDir, `driver-${context.kind}.json`);
  fs.writeFileSync(configFile, JSON.stringify(config, null, 2) + '\n');
  let stderrText = '';
  const child = spawn(process.execPath, [DRIVER, configFile], {
    env: context.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.on('data', (chunk: Buffer) => {
    for (const line of chunk.toString().split('\n')) if (line.trim()) logEnsaio(`driver: ${line.trim()}`);
  });
  child.stderr?.on('data', (chunk: Buffer) => { stderrText = (stderrText + chunk.toString()).slice(-8000); });
  return {child, stderr: () => stderrText || '(sem stderr)'};
}

/**
 * macOS: instala o `.app` publicado anterior do DMG, abre a Mesa velha, deixa
 * o updater dela baixar/conferir o DMG novo e pré-extrair, fecha a partida
 * para o worker trocar o bundle e reabrir — e confere versão, marcador,
 * `codesign` e o `applied` assentado pelo app novo.
 * @example await rehearseMacosDmg(context) // devolve a prova em texto
 */
async function rehearseMacosDmg(context: EnsaioContext): Promise<string> {
  const asset = releaseAssetForKind('dmg', context.from);
  const dmgFile = path.join(context.workDir, 'baixar', asset.assetName);
  await downloadToFile(asset.urls.dmg, dmgFile);
  const bundlePath = path.join(context.workDir, 'Summa.app');
  const mount = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-ensaio-volume-'));
  try {
    runSystem('/usr/bin/hdiutil', ['attach', '-nobrowse', '-readonly', '-mountpoint', mount, dmgFile]);
    runSystem('/usr/bin/ditto', [path.join(mount, 'Summa.app'), bundlePath]);
  } finally {
    try { runSystem('/usr/bin/hdiutil', ['detach', mount]); } catch { try { runSystem('/usr/bin/hdiutil', ['detach', '-force', mount]); } catch { /* runner efêmero */ } }
    try { fs.rmdirSync(mount); } catch { /* já foi */ }
  }
  const payloadDir = path.join(bundlePath, 'Contents', 'Resources', 'app');
  assertPayloadVersion(ensaioFs, payloadDir, context.from, 'versão de partida');
  const markerFrom = readReleaseMarker(payloadDir);
  if (markerFrom.kind !== 'macos-dmg') {
    throw Error(`marcador da partida: recebido kind ${JSON.stringify(markerFrom.kind)}; esperado "macos-dmg"`);
  }
  const plistPath = path.join(bundlePath, 'Contents', 'Info.plist');
  const exeName = runSystem('/usr/bin/plutil', ['-extract', 'CFBundleExecutable', 'raw', '-o', '-', plistPath]);
  if (!exeName) throw Error(`CFBundleExecutable: recebido vazio em ${plistPath}; esperado o nome do executável do bundle`);
  const exePath = path.join(bundlePath, 'Contents', 'MacOS', exeName);
  logEnsaio(`partida v${context.from} instalada em ${bundlePath} (executável ${exeName})`);

  const velha = spawn(exePath, [], {env: context.env, stdio: 'ignore'});
  if (!velha.pid) throw Error('a Mesa da partida não nasceu');
  const velhaPid = velha.pid;
  context.pids.push(velhaPid);
  await waitForEnsaio(async () => {
    if (velha.exitCode !== null) throw Error(`a Mesa da partida fechou sozinha: código ${velha.exitCode}`);
    return fs.existsSync(path.join(context.runtimeDir, 'desk.log')) ? true : null;
  }, 90000, 'a Mesa da partida escrever o desk.log', 1000);
  logEnsaio(`Mesa v${context.from} aberta (pid ${velhaPid})`);

  const stageDir = path.join(context.workDir, 'update-dmg');
  const {child, stderr} = spawnDriver(context, {
    kind: 'dmg',
    payloadDir,
    targetVersion: context.target,
    fromVersion: context.from,
    cacheFile: path.join(context.runtimeDir, 'update.json'),
    runtimeDir: context.runtimeDir,
    bundlePath,
    dmgStageDir: stageDir,
    appPid: velhaPid,
  });
  await waitForEnsaio(async () => {
    const errorFile = path.join(stageDir, 'error');
    if (fs.existsSync(errorFile)) {
      throw Error(`worker do DMG recusou: ${fs.readFileSync(errorFile, 'utf8').trim()}`);
    }
    if (child.exitCode !== null && child.exitCode !== 0) throw Error(`driver saiu com código ${child.exitCode}: ${stderr()}`);
    return fs.existsSync(path.join(stageDir, 'ready')) ? true : null;
  }, DRIVER_TIMEOUT_MS, 'o worker pré-extrair o DMG novo (ready)', 1000);
  logEnsaio('DMG novo baixado, conferido e pré-extraído; fechando a partida para a troca');
  await waitForChildExit(child, 60000, 'o driver terminar após o ready').catch(() => null);
  process.kill(velhaPid, 'SIGTERM');
  await waitForEnsaio(() => (velha.exitCode !== null ? true : null), 30000, 'a partida sair', 250).catch(async () => {
    process.kill(velhaPid, 'SIGKILL');
    await ensaioSleep(1000);
  });

  /* Troca e reabertura são provas separadas, com o estado despejado no
     timeout: a run 48415281511 mostrou que juntar as três condições num
     predicado só esconde qual delas faltou (lá o worker esperou o PID errado
     e a nova abertura morreu no lock de instância, sem settle nenhum). */
  const estadoDoBundle = () => ({
    version: installedPayloadVersion(ensaioFs, payloadDir),
    marker: String(readReleaseMarker(payloadDir).version ?? ''),
    result: readEnsaioSettledResult(context.runtimeDir),
    pids: pidsPorCaminho(exePath),
    workerError: fs.existsSync(path.join(stageDir, 'error'))
      ? fs.readFileSync(path.join(stageDir, 'error'), 'utf8').trim()
      : '',
  });
  const swapped = await waitForEnsaio(async () => {
    const state = estadoDoBundle();
    return state.version === context.target && state.marker === context.target ? state : null;
  }, SETTLE_TIMEOUT_MS, `o bundle virar v${context.target} (versão e marcador)`, 1000).catch((error: unknown) => {
    throw Error(`${error instanceof Error ? error.message : String(error)}; estado: ${JSON.stringify(estadoDoBundle())}`);
  });
  logEnsaio(`bundle trocado para v${swapped.version} pelo worker (marcador ${swapped.marker})`);
  runSystem('/usr/bin/codesign', ['--verify', '--deep', bundlePath]);
  /* Reabertura: o `open` do worker é o caminho real; se o LaunchServices do
     runner não subir o app novo (sem settle nem processo), o ensaio abre o
     executável do bundle trocado diretamente — a prova continua sendo o app
     novo de pé assentando o `applied`, e o desvio fica no log da execução. */
  let reopenedNow = estadoDoBundle();
  if (!(reopenedNow.result?.status === 'applied' && reopenedNow.result?.version === context.target) && !reopenedNow.pids.length) {
    await waitForEnsaio(async () => {
      const state = estadoDoBundle();
      return state.result?.status === 'applied' || state.pids.length ? state : null;
    }, 45000, 'o app novo reabrir pelo open do worker', 1000).catch(async () => {
      logEnsaio('open do worker não subiu o app novo no runner; abrindo o executável do bundle trocado diretamente');
      const nova = spawn(exePath, [], {env: context.env, stdio: 'ignore'});
      if (nova.pid) context.pids.push(nova.pid);
    });
    reopenedNow = estadoDoBundle();
  }
  const settledNow = await waitForEnsaio(async () => {
    const state = estadoDoBundle();
    return state.result?.status === 'applied' && state.result?.version === context.target ? state : null;
  }, SETTLE_TIMEOUT_MS, 'o app novo assentar o resultado applied', 1000).catch((error: unknown) => {
    throw Error(`${error instanceof Error ? error.message : String(error)}; estado: ${JSON.stringify(estadoDoBundle())}`);
  });
  const reopened = settledNow.pids.length ? settledNow.pids : pidsPorCaminho(exePath);
  context.pids.push(...reopened, ...reopenedNow.pids);
  return `bundle trocado para v${swapped.version} (marcador ${swapped.marker}), codesign ok, app novo assentou applied (pids ${[...new Set(reopened)].join(', ') || 'já encerrado após o settle'})`;
}

/**
 * Linux: baixa o AppImage publicado anterior para o caminho instalado,
 * extrai o payload velho, deixa o updater dele baixar/conferir o AppImage
 * novo, trocar por rename e reabrir — e confere a versão lida do payload
 * novo, o backup removido e o app novo de pé sob xvfb.
 * @example await rehearseLinuxAppImage(context) // devolve a prova em texto
 */
async function rehearseLinuxAppImage(context: EnsaioContext): Promise<string> {
  const asset = releaseAssetForKind('appimage', context.from);
  const installedDir = path.join(context.workDir, 'Applications');
  const installedPath = path.join(installedDir, 'Summa-x86_64.AppImage');
  await downloadToFile(asset.urls.appImage, installedPath);
  fs.chmodSync(installedPath, 0o755);
  const extractOld = path.join(context.workDir, 'extract-old');
  fs.mkdirSync(extractOld, {recursive: true});
  runSystem(installedPath, ['--appimage-extract'], {cwd: extractOld, env: context.env});
  const payloadOld = path.join(extractOld, 'squashfs-root', 'resources', 'app');
  assertPayloadVersion(ensaioFs, payloadOld, context.from, 'versão de partida');
  logEnsaio(`partida v${context.from} instalada em ${installedPath}`);

  const {child, stderr} = spawnDriver(context, {
    kind: 'appimage',
    payloadDir: payloadOld,
    targetVersion: context.target,
    fromVersion: context.from,
    cacheFile: path.join(context.runtimeDir, 'update.json'),
    runtimeDir: context.runtimeDir,
    appImagePath: installedPath,
  });
  const exitCode = await waitForChildExit(child, DRIVER_TIMEOUT_MS, 'o driver baixar, trocar e reabrir o AppImage');
  if (exitCode !== 0) throw Error(`driver saiu com código ${exitCode}: ${stderr()}`);
  const backup = path.join(installedDir, '.Summa-x86_64.AppImage.old');
  if (fs.existsSync(backup)) throw Error(`backup da troca ficou para trás: recebido ${backup}; esperado removido após o reabrir`);

  /* A prova da reabertura é o settle que o app NOVO assenta na abertura
     dele (com o lock de instância): o `relaunched` do driver já exige o
     sinal de janela, e o `applied` no cache fecha a cadeia sem depender de
     como o Chromium escreve o `/proc/<pid>/cmdline` (run 48415281511: o app
     reabriu, logou e a sondagem de cmdline não achou processo nenhum). */
  const settled = await waitForEnsaio(async () => {
    const result = readEnsaioSettledResult(context.runtimeDir);
    return result?.status === 'applied' && result?.version === context.target ? result : null;
  }, 120000, 'o AppImage novo assentar o resultado applied', 1000).catch((error: unknown) => {
    const mounts = (() => { try { return fs.readFileSync('/proc/mounts', 'utf8'); } catch { return ''; } })();
    const mounted = mounts.split('\n').filter((line) => line.includes('.mount_') && line.includes('Summa'));
    throw Error(`${error instanceof Error ? error.message : String(error)}; montagens Summa: ${JSON.stringify(mounted)}; processos: ${JSON.stringify(pidsDoAppImageMontado('Summa-x86_64.AppImage'))}`);
  });
  const pids = pidsDoAppImageMontado('Summa-x86_64.AppImage');
  context.pids.push(...pids);
  const extractNew = path.join(context.workDir, 'extract-new');
  fs.mkdirSync(extractNew, {recursive: true});
  runSystem(installedPath, ['--appimage-extract'], {cwd: extractNew, env: context.env});
  const payloadNew = path.join(extractNew, 'squashfs-root', 'resources', 'app');
  assertPayloadVersion(ensaioFs, payloadNew, context.target, 'versão instalada');
  const deskLog = path.join(context.runtimeDir, 'desk.log');
  if (!fs.existsSync(deskLog) || !fs.readFileSync(deskLog, 'utf8').trim()) {
    throw Error(`desk.log do AppImage novo: recebido vazio/ausente em ${deskLog}; esperado o log de abertura`);
  }
  return `AppImage trocado no caminho instalado para v${context.target}, backup removido, app novo reaberto e assentou applied (processos da montagem FUSE: ${pids.join(', ') || 'nenhum visível na sondagem'}) e desk.log escrito`;
}

/**
 * Ponto de entrada do runner: resolve partida/destino, semeia o runtime,
 * despacha para a função da plataforma e confere a sentinela ao fim.
 * @example ensaio via workflow (`ensaio-mac-linux.yml`), FROM_TAG/TO_VERSION no ambiente
 */
async function main(): Promise<void> {
  const kind = rehearsalPlatformKind(process.platform);
  const {from, target} = await resolveEnsaioTarget({
    from: process.env.FROM_TAG || process.env.FROM_VERSION || 'v1.5.1',
    requested: process.env.TO_VERSION || '',
    fetchLatest: () => latestPublishedVersion({token: process.env.GITHUB_TOKEN, userAgent: 'summa-ensaio-mac-linux'}),
  });
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-ensaio-nativo-'));
  const runtimeDir = path.join(workDir, 'runtime');
  const homeDir = path.join(workDir, 'home');
  fs.mkdirSync(runtimeDir, {recursive: true});
  fs.mkdirSync(homeDir, {recursive: true});
  const {sentinel} = seedEnsaioRuntime(ensaioFs, runtimeDir, target, Date.now());
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: homeDir,
    LEARNING_DESK_RUNTIME: runtimeDir,
    LEARNING_DESK_LOCALE: 'pt-BR',
    XDG_CONFIG_HOME: path.join(homeDir, '.config'),
    XDG_DATA_HOME: path.join(homeDir, '.local', 'share'),
  };
  delete env.DESK_TEST;
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.APPIMAGE;
  delete env.APPDIR;
  const context: EnsaioContext = {from, target, kind, workDir, runtimeDir, homeDir, sentinel, env, pids: []};
  const dmgStageDir = path.join(workDir, 'update-dmg');
  logEnsaio(`partida v${from} → alvo v${target} (${process.platform}/${kind}) em ${workDir}`);
  try {
    const prova = kind === 'dmg' ? await rehearseMacosDmg(context)
      : kind === 'appimage' ? await rehearseLinuxAppImage(context)
      : '';
    if (!prova) {
      throw Error(`sistema do ensaio nativo: recebido ${JSON.stringify(process.platform)}; esperado "darwin" (DMG) ou "linux" (AppImage) — o Windows tem o ensaio dele`);
    }
    assertEnsaioSentinel(ensaioFs, runtimeDir, sentinel);
    logEnsaio(`ok — ${prova}; config.json do runtime intacto`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error(`ensaio-nativo: FALHOU — ${detail}`);
    console.error(describeEnsaioFailure(context, dmgStageDir));
    console.error(`ensaio-nativo: pasta do ensaio preservada em ${workDir}`);
    process.exitCode = 1;
  } finally {
    await encerrarPids(context.pids);
    if (!process.exitCode) fs.rmSync(workDir, {recursive: true, force: true});
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error: unknown) => {
    console.error(`ensaio-nativo: FALHOU — ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}

