/* #571: a recusa do cofre real no boot do main.cjs. O módulo puro
   (`src/cofre-real.mts`) decide; aqui ficam a saída do processo e os dois
   pontos do boot — a pasta de dados antes de criá-la e o runtime depois do
   config, que pode apontá-lo para o cofre. */
import path from 'node:path';
import {automationSignal, cofreRealRecusado} from './cofre-real.mts';

export type BootGuardOutput = {
  log?: (line: string) => void;
  exit?: (code: number) => void;
  env?: NodeJS.ProcessEnv;
  home?: string;
};

/** O appData efetivo do Electron; falha antes do ready no Windows vira vazio. */
function safeAppData(read: (() => string) | undefined): string {
  if (!read) return '';
  try {
    return read() || '';
  } catch {
    return '';
  }
}

/**
 * A recusa já decidida: escreve a mensagem e encerra o boot.
 * @param message texto da trava
 * @param output saídas injetáveis (testes)
 * @example refuseBoot('COFRE REAL EM AUTOMAÇÃO (DESK_TEST): ...')
 */
export function refuseBoot(message: string, {log = console.error, exit = process.exit}: BootGuardOutput = {}): void {
  log(message);
  exit(1);
}

/**
 * Encerra o boot quando a automação aponta para a pasta de dados real.
 * @param input automação, caminhos efetivos e as saídas injetáveis (testes)
 * @example refuseCofreReal({automation:'DESK_TEST',runtime:'/home/ana/.config/Mesa de Estudos/runtime',log:console.error,exit:process.exit})
 */
export function refuseCofreReal({
  automation,
  runtime = '',
  userData = '',
  vault = '',
  coursePaths = [],
  home,
  appData = '',
  env = process.env,
  log = console.error,
  exit = process.exit,
}: {automation: string; runtime?: string; userData?: string; vault?: string; coursePaths?: string[]; appData?: string} & BootGuardOutput): void {
  const recusa = cofreRealRecusado({automation, runtime, userData, vault, coursePaths, appData, env, ...(home ? {home} : {})});
  if (!recusa) return;
  refuseBoot(recusa.message, {log, exit});
}

/**
 * A pasta de dados do boot, recusada antes do `mkdir` e da leitura do config.
 * @param input runtime do ambiente, a conta real do Electron e as saídas injetáveis
 * @returns a pasta de dados que o boot usaria
 * @example
 * bootUserData({envRuntime:'/tmp/summa-teste',defaultUserData:()=>'/home/ana/.config/Mesa de Estudos'});
 * // '/tmp/summa-teste'
 */
export function bootUserData({
  envRuntime = '',
  defaultUserData,
  env = process.env,
  home,
  appData,
  log,
  exit,
}: {envRuntime?: string; defaultUserData: () => string; appData?: () => string} & BootGuardOutput): string {
  const automation = automationSignal(env);
  const userData = envRuntime || defaultUserData();
  refuseCofreReal({
    automation,
    userData,
    runtime: envRuntime || path.join(userData, 'runtime'),
    appData: safeAppData(appData),
    env,
    ...(home ? {home} : {}),
    ...(log ? {log} : {}),
    ...(exit ? {exit} : {}),
  });
  return userData;
}

/**
 * O runtime efetivo do boot, recusado quando o config o manda para o cofre.
 * @param input runtime do ambiente, o config lido e a pasta de dados
 * @returns o runtime que o boot usaria
 * @example
 * bootRuntime({config:{runtimePath:''},configDir:'/tmp/summa-teste'}); // '/tmp/summa-teste/runtime'
 */
export function bootRuntime({
  envRuntime = '',
  config,
  configDir,
  env = process.env,
  home,
  appData,
  log,
  exit,
}: {envRuntime?: string; config: {runtimePath?: string; vaultPath?: string; courses?: Array<{path?: string}>}; configDir: string; appData?: () => string} & BootGuardOutput): string {
  const automation = automationSignal(env);
  const runtime = envRuntime || config.runtimePath || path.join(configDir, 'runtime');
  refuseCofreReal({
    automation,
    runtime,
    vault: config.vaultPath ?? '',
    coursePaths: (config.courses ?? []).map((course) => String(course.path ?? '')),
    appData: safeAppData(appData),
    env,
    ...(home ? {home} : {}),
    ...(log ? {log} : {}),
    ...(exit ? {exit} : {}),
  });
  return runtime;
}
