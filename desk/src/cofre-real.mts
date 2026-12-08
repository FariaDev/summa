/* Trava do cofre real em automação (#571): em 2026-12-07 um agente abriu o app
   sem `LEARNING_DESK_RUNTIME` e capturou o cofre do Lucas. A regra era só texto
   no AGENTS.md; aqui vira código. Sob automação, runtime, userData, vault ou
   caminho de matéria dentro da pasta real recusam o boot antes de qualquer
   descoberta ou leitura. O uso normal, aberto pelo Lucas, não tem sinal de
   automação e segue igual.

   Sinais: `DESK_TEST=1` é o dos harnesses do repo (`tests/electron-env.mjs`);
   `SUMMA_AGENT=1` é o contrato explícito para um script de agente; e os
   marcadores que o OpenCode/Claude exportam nos processos filhos cobrem o
   `npm start` disparado de dentro deles. O binário do OpenCode 2.3.2 põe
   `AGENT="1"`, `OPENCODE="1"` e `AI_AGENT="opencode"` no env das ferramentas
   (shell); `AGENT` sozinho não entra por ser genérico demais. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {defaultUserDataDirectory}: typeof import('../user-data.cjs') = require('../user-data.cjs');
const {homePathLabel}: typeof import('../update-origin.cjs') = require('../update-origin.cjs');

/** Marcas de que a Mesa foi aberta por um harness ou agente, não pela pessoa. */
const AUTOMATION_SIGNALS = ['DESK_TEST', 'SUMMA_AGENT', 'CLAUDECODE', 'OPENCODE', 'AI_AGENT'];
const OFF_VALUES = new Set(['0', 'false', 'no', 'off', '']);
const INSENSITIVE_CASE: NodeJS.Platform[] = ['darwin', 'win32'];

export type CofreTargetKind = 'runtime' | 'userData' | 'vault';

export type CofreRefusal = {kind: CofreTargetKind; received: string; message: string};

export type CofreGuardInput = {
  automation?: string;
  runtime?: string;
  userData?: string;
  vault?: string;
  coursePaths?: string[];
  platform?: NodeJS.Platform;
  home?: string;
};

/** A casa de verdade do processo; `HOME`/`USERPROFILE` dos testes não contam. */
export function realHome(env: NodeJS.ProcessEnv = process.env): string {
  if (process.platform === 'win32' && env.HOMEDRIVE && env.HOMEPATH) return path.win32.join(env.HOMEDRIVE, env.HOMEPATH);
  try {
    return os.userInfo().homedir || os.homedir();
  } catch {
    return os.homedir();
  }
}

/** O cofre padrão da pessoa, com a casa de verdade em vez do HOME isolado. */
export function realVaultDirectory(home: string): string {
  return path.join(home, 'Documents', 'Obsidian Vault');
}

/** Um valor de ambiente liga o sinal? `0/false/no/off/''` (sem caixa) não. */
function isOn(value: string | undefined): boolean {
  return !OFF_VALUES.has(String(value ?? '').trim().toLowerCase());
}

/** O caminho existente mais próximo resolvido por `realpath`, com o resto por cima. */
function canonicalPath(value: string, platform: NodeJS.Platform): string {
  let current = path.resolve(value);
  const rest: string[] = [];
  for (;;) {
    try {
      const real = typeof fs.realpathSync.native === 'function' ? fs.realpathSync.native(current) : fs.realpathSync(current);
      const full = rest.length ? path.join(real, ...rest.reverse()) : real;
      return INSENSITIVE_CASE.includes(platform) ? full.toLowerCase() : full;
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return INSENSITIVE_CASE.includes(platform) ? path.resolve(value).toLowerCase() : path.resolve(value);
      rest.push(path.basename(current));
      current = parent;
    }
  }
}

/** O caminho recebido está em `base` (ou é o próprio), sem casar prefixo parecido. */
function inside(target: string, base: string, platform: NodeJS.Platform): boolean {
  const relative = path.relative(canonicalPath(base, platform), canonicalPath(target, platform));
  return !relative || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function refusalMessage({automation, kind, received, home, platform}: {
  automation: string;
  kind: CofreTargetKind;
  received: string;
  home: string;
  platform: NodeJS.Platform;
}): string {
  const vault = kind === 'vault';
  const expected = vault ? 'LEARNING_VAULT' : 'LEARNING_DESK_RUNTIME';
  const real = vault ? realVaultDirectory(home) : defaultUserDataDirectory({platform, home, env: {}});
  const place = vault ? 'no cofre real' : 'na pasta de dados do usuário';
  const what = vault ? 'vault' : kind;
  return `COFRE REAL EM AUTOMAÇÃO (${automation}): ${what} recebido ${homePathLabel(received, home)} cai ${place} (${homePathLabel(real, home)}). Esperado: ${expected} apontando para uma pasta temporária.`;
}

/**
 * A mensagem da recusa quando, sob automação, não há `LEARNING_VAULT` e o
 * `seedConfig` usaria o cofre do HOME como default.
 * @param {{automation: string, home?: string}} input sinal e casa de verdade
 * @returns {string}
 * @example seedForaDoCofreMessage({automation:'DESK_TEST',home:'/Users/ana'})
 */
export function seedForaDoCofreMessage({automation, home = realHome()}: {automation: string; home?: string}): string {
  const vault = homePathLabel(realVaultDirectory(home), home);
  return `COFRE REAL EM AUTOMAÇÃO (${automation}): sem config e sem LEARNING_VAULT, o seed usaria o cofre real (${vault}). Esperado: LEARNING_VAULT apontando para uma pasta temporária.`;
}

/**
 * O nome da variável que marcou esta execução como automação; vazio no uso
 * normal. Valores falsos (`0/false/no/off/''`) são ignorados em todos os sinais.
 * @param env ambiente do processo
 * @returns o nome do sinal ou `''`
 * @example automationSignal({SUMMA_AGENT: '1'}) // 'SUMMA_AGENT'
 * @example automationSignal({DESK_TEST: '0'}) // ''
 */
export function automationSignal(env: NodeJS.ProcessEnv = process.env): string {
  for (const name of AUTOMATION_SIGNALS) {
    if (isOn(env[name])) return name;
  }
  return '';
}

/**
 * A recusa do boot quando a automação aponta para a pasta de dados real, para
 * o cofre real ou para uma matéria dentro dele. Fora de automação ou num
 * caminho temporário, devolve `null`.
 * @param input automação, caminhos efetivos e a casa de verdade
 * @returns a recusa com o alvo que caiu na pasta real, ou `null`
 * @example
 * cofreRealRecusado({
 *   automation: 'DESK_TEST',
 *   vault: '/Users/ana/Documents/Obsidian Vault',
 *   home: '/Users/ana',
 * })?.kind // 'vault'
 */
export function cofreRealRecusado({
  automation = '',
  runtime = '',
  userData = '',
  vault = '',
  coursePaths = [],
  platform = process.platform,
  home = realHome(),
}: CofreGuardInput = {}): CofreRefusal | null {
  if (!automation) return null;
  const realUserData = defaultUserDataDirectory({platform, home, env: {}});
  const realVault = realVaultDirectory(home);
  const targets: Array<{kind: CofreTargetKind; target: string; base: string}> = [
    {kind: 'runtime', target: runtime, base: realUserData},
    {kind: 'userData', target: userData, base: realUserData},
    {kind: 'vault', target: vault, base: realVault},
    ...coursePaths.map((target) => ({kind: 'vault' as const, target, base: realVault})),
  ];
  for (const {kind, target, base} of targets) {
    if (!target || !inside(target, base, platform)) continue;
    return {kind, received: target, message: refusalMessage({automation, kind, received: target, home, platform})};
  }
  return null;
}
