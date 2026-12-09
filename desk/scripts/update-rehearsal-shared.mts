/* Lógica comum dos ensaios de atualização em runner (Windows, macOS e
   Linux): versões, alvo, artefato por plataforma, leitura da versão
   instalada no payload e a sentinela do runtime. O que é comum aos ensaios
   mora aqui, numa fonte só; o que é por sistema fica no script de cada
   ensaio, atrás de uma função por plataforma (`rehearseMacosDmg` /
   `rehearseLinuxAppImage` no ensaio nativo, o caminho do clique no
   `update-open-rehearsal.mjs` do Windows).
 *
   As funções puras recebem rede (`fetch`) e disco (`EnsaioFs`) por parâmetro
   para os testes entrarem com os fakes nomeados de `desk/tests/`
   (`fake-ensaio-github.mjs`, `fake-ensaio-fs.mjs`) em vez de stubs inline.
   Os nomes dos assets e as URLs saem de `updater-signature.cjs` — a mesma
   fonte que o updater usa, nunca uma cópia deste script. */
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const signature = require('../updater-signature.cjs') as {
  appImageAssetName(version: string): string;
  dmgAssetName(version: string): string;
  installerAssetName(version: string): string;
  updateAssetUrls(version: string): {
    manifest: string; signature: string; zip: string;
    installer: string; appImage: string; dmg: string;
  };
};

/** A superfície de disco que a lógica pura do ensaio usa (o `fs` real entra por um adaptador no orquestrador). */
export type EnsaioFs = {
  readFileSync(file: string, encoding: 'utf8'): string;
  writeFileSync(file: string, content: string): void;
  mkdirSync(dir: string, options: {recursive: boolean}): void;
  existsSync(file: string): boolean;
};

/** O tipo de artefato nativo que cada sistema atualiza pelo próprio app. */
export type EnsaioPlatformKind = 'dmg' | 'appimage' | 'installer';

const LATEST_RELEASE_API = 'https://api.github.com/repos/FariaDev/summa/releases/latest';

/**
 * As três partes numéricas de um semver estrito `X.Y.Z` (com ou sem `v`).
 * @param value versão recebida, com ou sem `v`
 * @returns as partes, ou null quando não é semver estrito
 * @example ensaioSemverParts('v1.5.2') // [1, 5, 2]
 */
export function ensaioSemverParts(value: unknown): [number, number, number] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(value ?? '').trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * A versão `next` anunciada é mais nova que a instalada `current`.
 * @example ensaioIsNewer('1.5.2', '1.5.1') // true
 */
export function ensaioIsNewer(next: unknown, current: unknown): boolean {
  const left = ensaioSemverParts(next);
  const right = ensaioSemverParts(current);
  if (!left || !right) return false;
  const at = left.findIndex((part, index) => part !== right[index]);
  return at >= 0 && left[at] > right[at];
}

/**
 * A versão estável sem `v` (`X.Y.Z`); qualquer outro formato recusa com a
 * mensagem trazendo o valor recebido e o formato esperado.
 * @param value versão recebida, com ou sem `v`
 * @param campo nome do campo para a mensagem (ex.: "versão de destino")
 * @example normalizeEnsaioVersion('v1.5.2', 'versão de destino') // '1.5.2'
 */
export function normalizeEnsaioVersion(value: unknown, campo: string): string {
  if (!ensaioSemverParts(value)) {
    throw Error(`${campo}: recebido ${JSON.stringify(value)}; esperado semver X.Y.Z (com ou sem v)`);
  }
  return String(value).trim().replace(/^v/, '');
}

/**
 * Resolve partida e destino do ensaio: o pedido explícito vence; sem ele,
 * vale a última release publicada (`fetchLatest`). Destino que não é mais
 * novo que a partida recusa — ensaiar rollback não prova nada.
 * @param input `from` instalada, `requested` opcional e o buscador da latest
 * @example await resolveEnsaioTarget({from: 'v1.5.1', requested: 'v1.5.2', fetchLatest})
 */
export async function resolveEnsaioTarget(input: {
  from: unknown;
  requested?: unknown;
  fetchLatest: () => Promise<unknown>;
}): Promise<{from: string; target: string}> {
  const from = normalizeEnsaioVersion(input.from, 'versão de partida');
  const requested = String(input.requested ?? '').trim();
  let rawLatest: unknown = requested;
  if (!requested) rawLatest = await input.fetchLatest();
  const rawTag = typeof rawLatest === 'object' && rawLatest !== null
    ? (rawLatest as {tag_name?: unknown}).tag_name
    : rawLatest;
  const target = normalizeEnsaioVersion(rawTag, 'versão de destino');
  if (!ensaioIsNewer(target, from)) {
    throw Error(`alvo ${target} não é mais novo que a partida ${from}; recebido destino ${JSON.stringify(rawTag)}, partida ${from}`);
  }
  return {from, target};
}

/**
 * A versão da última release publicada, pela API pública (com token quando
 * há: no IP compartilhado do runner a API responde 403 sem ele).
 * @param input `fetch` injetável, token opcional e User-Agent do ensaio
 * @returns a versão sem `v` (ex.: '1.5.2')
 * @example await latestPublishedVersion({token: process.env.GITHUB_TOKEN})
 */
export async function latestPublishedVersion(input: {
  fetchImpl?: typeof fetch;
  token?: string;
  userAgent?: string;
} = {}): Promise<string> {
  const headers: Record<string, string> = {'User-Agent': input.userAgent || 'summa-ensaio-windows'};
  if (input.token) headers.Authorization = `Bearer ${input.token}`;
  const response = await (input.fetchImpl || fetch)(LATEST_RELEASE_API, {headers});
  if (!response.ok) throw Error(`GitHub respondeu ${response.status} em ${LATEST_RELEASE_API}`);
  const body = await response.json() as {tag_name?: unknown};
  return normalizeEnsaioVersion(body?.tag_name, 'tag da última release');
}

/**
 * O artefato nativo de cada sistema: macOS atualiza pelo `.dmg`, Linux pelo
 * AppImage e Windows pelo instalador `.exe`.
 * @param platform `process.platform` recebido
 * @example rehearsalPlatformKind('darwin') // 'dmg'
 */
export function rehearsalPlatformKind(platform: string): EnsaioPlatformKind {
  if (platform === 'darwin') return 'dmg';
  if (platform === 'linux') return 'appimage';
  if (platform === 'win32') return 'installer';
  throw Error(`plataforma do ensaio: recebido ${JSON.stringify(platform)}; esperado "darwin", "linux" ou "win32"`);
}

type EnsaioAssetUrls = ReturnType<typeof signature.updateAssetUrls>;

/**
 * Nome do asset publicado e as URLs da Release para o artefato da plataforma.
 * @param kind o artefato nativo (`rehearsalPlatformKind`)
 * @param version versão estável, com ou sem `v`
 * @example releaseAssetForKind('dmg', '1.5.2').assetName // 'Summa-1.5.2.dmg'
 */
export function releaseAssetForKind(kind: EnsaioPlatformKind, version: string): {
  kind: EnsaioPlatformKind;
  version: string;
  assetName: string;
  urls: EnsaioAssetUrls;
} {
  const normalized = normalizeEnsaioVersion(version, 'versão do asset');
  const assetName = kind === 'dmg' ? signature.dmgAssetName(normalized)
    : kind === 'appimage' ? signature.appImageAssetName(normalized)
    : kind === 'installer' ? signature.installerAssetName(normalized)
    : '';
  if (!assetName) {
    throw Error(`artefato do ensaio: recebido ${JSON.stringify(kind)}; esperado "dmg", "appimage" ou "installer"`);
  }
  return {kind, version: normalized, assetName, urls: signature.updateAssetUrls(normalized)};
}

/** Junta trechos com `/` (o `fs` real aceita nos três sistemas; `path.join`
 * trocaria para `\` no Windows e quebraria o disco falso dos testes). */
function ensaioJoin(dir: string, ...parts: string[]): string {
  const base = String(dir).replace(/\/+$/, '');
  return parts.reduce((acc, part) => `${acc}/${part}`, base);
}

function readJsonFile(fsPort: EnsaioFs, file: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(fsPort.readFileSync(file, 'utf8'));
    return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/**
 * A versão declarada no `package.json` do payload instalado ('' se ilegível).
 * @param fsPort sistema de arquivos (o real ou o falso dos testes)
 * @param payloadDir pasta do payload (`Contents/Resources/app` ou `resources/app`)
 * @example installedPayloadVersion(fs, '/tmp/Summa.app/Contents/Resources/app') // '1.5.1'
 */
export function installedPayloadVersion(fsPort: EnsaioFs, payloadDir: string): string {
  const version = readJsonFile(fsPort, ensaioJoin(payloadDir, 'package.json'))?.version;
  return typeof version === 'string' ? version : '';
}

/**
 * Confere a versão instalada no payload; divergência recusa com o recebido
 * e o esperado, sem apagar a prova do log.
 * @example assertPayloadVersion(fs, payloadDir, '1.5.2', 'versão instalada')
 */
export function assertPayloadVersion(
  fsPort: EnsaioFs,
  payloadDir: string,
  expected: string,
  rotulo: string,
): string {
  const installed = installedPayloadVersion(fsPort, payloadDir);
  if (installed !== expected) {
    throw Error(`${rotulo}: recebido ${installed || '(package.json ilegível)'}; esperado ${expected}`);
  }
  return installed;
}

/**
 * Semeia o runtime do ensaio: config mínima para a Mesa abrir sem o primeiro
 * uso (vaultPath existe e há matéria), o `desk.json` da matéria e o cache do
 * updater já com a release alvo. Devolve a sentinela (o conteúdo exato do
 * `config.json`) para o ensaio provar ao fim que o updater não o tocou.
 * @param fsPort sistema de arquivos (o real ou o falso dos testes)
 * @param runtimeDir pasta de dados do ensaio
 * @param target versão alvo do cache do updater
 * @param nowMs instante do cache (`Date.now()` no runner)
 * @example const {sentinel} = seedEnsaioRuntime(fs, runtimeDir, '1.5.2', Date.now())
 */
export function seedEnsaioRuntime(
  fsPort: EnsaioFs,
  runtimeDir: string,
  target: string,
  nowMs: number,
): {sentinel: string} {
  const course = ensaioJoin(runtimeDir, 'learning', 'Courses', 'calc');
  fsPort.mkdirSync(course, {recursive: true});
  const sentinel = JSON.stringify({
    vaultPath: runtimeDir,
    courses: [{id: 'calc', name: 'Cálculo', path: course}],
  }) + '\n';
  fsPort.writeFileSync(ensaioJoin(runtimeDir, 'config.json'), sentinel);
  fsPort.writeFileSync(ensaioJoin(runtimeDir, 'desk.json'), JSON.stringify({courseId: 'calc'}) + '\n');
  fsPort.writeFileSync(ensaioJoin(runtimeDir, 'update.json'), JSON.stringify({
    release: {at: nowMs, version: target, notes: '', url: ''},
  }, null, 2) + '\n');
  return {sentinel};
}

/**
 * A sentinela do runtime continua byte a byte a que o ensaio semeou — o
 * updater nunca toca `config.json`, e o ensaio prova isso no fim.
 * @example assertEnsaioSentinel(fs, runtimeDir, sentinel)
 */
export function assertEnsaioSentinel(fsPort: EnsaioFs, runtimeDir: string, sentinel: string): void {
  let current = '';
  try { current = fsPort.readFileSync(ensaioJoin(runtimeDir, 'config.json'), 'utf8'); } catch { /* vira a recusa abaixo */ }
  if (current !== sentinel) {
    throw Error(`sentinela do runtime alterada: recebido ${JSON.stringify(current)}, esperado o config.json que o ensaio semeou`);
  }
}

/** Espera simples do ensaio (polling dos `waitForEnsaio`). */
export function ensaioSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Espera até `check` devolver um valor truthy; o prazo vira erro nomeando o
 * que se esperava — o log do runner precisa dizer onde travou.
 * @example await waitForEnsaio(() => readResult(), 120000, 'o resultado do update')
 */
export async function waitForEnsaio<T>(
  check: () => Promise<T | null | undefined> | T | null | undefined,
  timeoutMs: number,
  what: string,
  pollMs = 1000,
): Promise<T> {
  const started = Date.now();
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() - started > timeoutMs) throw Error(`tempo esgotado esperando ${what}`);
    await ensaioSleep(pollMs);
  }
}

type ElectronAppLike = {
  evaluate<T>(pageFunction: (electron: {dialog: {showMessageBox: unknown}}) => T): Promise<T>;
};

/**
 * Responde Confirmar ao diálogo nativo do main pelo próprio driver (#735).
 * O Playwright não clica diálogo nativo do Electron; sem esta ponte o ensaio
 * travava com o log parado na linha da confirmação. O diálogo em si segue
 * coberto por `update-confirm-native.test.mjs`; aqui só se destrava o fluxo.
 * @param app o `ElectronApplication` do Playwright com a Mesa aberta
 * @example await answerNativeUpdateConfirm(app)
 */
export async function answerNativeUpdateConfirm(app: ElectronAppLike): Promise<void> {
  const answered = await app.evaluate(({dialog}) => {
    const confirm = async () => ({response: 1});
    try { dialog.showMessageBox = confirm; } catch { /* cai no defineProperty */ }
    if (dialog.showMessageBox !== confirm) {
      try { Object.defineProperty(dialog, 'showMessageBox', {value: confirm, configurable: true}); } catch { return false; }
    }
    return dialog.showMessageBox === confirm;
  });
  if (!answered) throw Error('o ensaio não conseguiu responder ao diálogo nativo de confirmação do update');
}
