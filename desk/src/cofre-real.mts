/* Trava do cofre real em automação (#571): em 2026-12-07 um agente abriu o app
   sem `LEARNING_DESK_RUNTIME` e capturou o cofre do Lucas. A regra era só texto
   no AGENTS.md; aqui vira código. Sob automação, runtime ou userData dentro da
   pasta de dados real recusam o boot antes de ler o config.json ou abrir a
   janela. O uso normal, aberto pelo Lucas, não tem sinal de automação e segue
   igual.

   Sinais de automação: `DESK_TEST=1` é o que os harnesses do repo já setam
   (`tests/electron-env.mjs`); os marcadores dos agentes cobrem o `npm start`
   disparado de dentro de um deles. `SUMMA_AGENT=1` é o contrato
   explícito para um harness que não exporte marcador nenhum. */
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {defaultUserDataDirectory}: typeof import('../user-data.cjs') = require('../user-data.cjs');
const {homePathLabel}: typeof import('../update-origin.cjs') = require('../update-origin.cjs');

/** Marcas de que a Mesa foi aberta por um harness ou agente, não pela pessoa. */
const AUTOMATION_SIGNALS = ['DESK_TEST', 'SUMMA_AGENT', 'CLAUDECODE', 'OPENCODE', 'AI_AGENT', 'AGENT'];

export type CofreTargetKind = 'runtime' | 'userData';

export type CofreRefusal = {kind: CofreTargetKind; received: string; message: string};

export type CofreGuardInput = {
  automation?: string;
  runtime?: string;
  userData?: string;
  platform?: NodeJS.Platform;
  home?: string;
};

/* A casa de verdade do processo; `HOME`/`USERPROFILE` dos testes não contam.
   No Windows, HOMEDRIVE/HOMEPATH vêm do sistema e o harness não os troca;
   userInfo() pode seguir o USERPROFILE isolado. */
function realHome(env: NodeJS.ProcessEnv = process.env): string {
  if (process.platform === 'win32' && env.HOMEDRIVE && env.HOMEPATH) return path.win32.join(env.HOMEDRIVE, env.HOMEPATH);
  try {
    return os.userInfo().homedir || os.homedir();
  } catch {
    return os.homedir();
  }
}

/** O caminho recebido está em `base` (ou é o próprio), sem casar prefixo parecido. */
function inside(target: string, base: string, platform: NodeJS.Platform): boolean {
  const normalize = (value: string) => {
    const resolved = path.resolve(value);
    return platform === 'win32' ? resolved.toLowerCase() : resolved;
  };
  const relative = path.relative(normalize(base), normalize(target));
  return !relative || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function refusalMessage({automation, kind, received, realUserData, home}: {
  automation: string;
  kind: CofreTargetKind;
  received: string;
  realUserData: string;
  home: string;
}): string {
  return `COFRE REAL EM AUTOMAÇÃO (${automation}): ${kind} recebido ${homePathLabel(received, home)} cai na pasta de dados do usuário (${homePathLabel(realUserData, home)}). Esperado: LEARNING_DESK_RUNTIME apontando para uma pasta temporária.`;
}

/**
 * O nome da variável que marcou esta execução como automação; vazio no uso
 * normal. `DESK_TEST` exige `1`; os outros marcadores valem com qualquer valor
 * diferente de vazio e de `0`.
 * @param {NodeJS.ProcessEnv} env ambiente do processo
 * @returns {string} ex.: `DESK_TEST`, `OPENCODE` ou `''`
 * @example automationSignal({DESK_TEST: '1'}) // 'DESK_TEST'
 * @example automationSignal({}) // ''
 */
export function automationSignal(env: NodeJS.ProcessEnv = process.env): string {
  for (const name of AUTOMATION_SIGNALS) {
    const value = env[name];
    if (name === 'DESK_TEST' ? value === '1' : Boolean(value && value !== '0')) return name;
  }
  return '';
}

/**
 * A recusa do boot quando a automação aponta para a pasta de dados real do
 * usuário. O primeiro dos dois caminhos que cair nela vira o motivo; fora de
 * automação ou num runtime temporário, devolve `null`.
 * @param {CofreGuardInput} input automação, caminhos efetivos e a casa de verdade
 * @returns {CofreRefusal | null}
 * @example
 * cofreRealRecusado({
 *   automation: 'DESK_TEST',
 *   runtime: '/Users/ana/Library/Application Support/Mesa de Estudos/runtime',
 *   home: '/Users/ana',
 * })?.message.includes('LEARNING_DESK_RUNTIME') // true
 */
export function cofreRealRecusado({
  automation = '',
  runtime = '',
  userData = '',
  platform = process.platform,
  home = realHome(),
}: CofreGuardInput = {}): CofreRefusal | null {
  if (!automation) return null;
  /* `env` fica de fora: o harness isola HOME/APPDATA/XDG, mas a pasta real é
     justamente a que esses overrides escondem. A referência é a casa do
     sistema e o default de cada plataforma. */
  const realUserData = defaultUserDataDirectory({platform, home, env: {}});
  const targets: Array<[CofreTargetKind, string]> = [['runtime', runtime], ['userData', userData]];
  for (const [kind, received] of targets) {
    if (!received || !inside(received, realUserData, platform)) continue;
    return {kind, received, message: refusalMessage({automation, kind, received, realUserData, home})};
  }
  return null;
}
