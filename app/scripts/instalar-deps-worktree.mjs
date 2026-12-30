// @ts-check
/* Helper seguro para instalar node_modules numa worktree sem `ln -s` manual:
   usa `npm ci --prefer-offline` (dry-run por padrão) com `npm_config_cache`
   opcional e recusa agir se `node_modules` for symlink ou tiver
   `node_modules/node_modules` aninhado — nunca apaga nada sozinho. */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const RAIZ_TAURI_PADRAO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** @typedef {{dir: string, cache: string | null, executar: boolean, json: boolean}} OpcoesInstalarDeps */
/** @typedef {{comando: string, args: string[], cwd: string, env: NodeJS.ProcessEnv}} PedidoComando */
/** @typedef {{status: number, stdout: string, stderr: string}} ResultadoComando */
/** @typedef {(pedido: PedidoComando) => ResultadoComando} ExecutorComando */
/** @typedef {{dir: string, nodeModules: string, nodeModulesAninhado: string, lockfile: string, ok: boolean, motivos: string[]}} DiagnosticoWorktreeDeps */
/** @typedef {{executado: boolean, status: number, comando: string, args: string[], cache: string | null, diagnostico: DiagnosticoWorktreeDeps, stdout?: string, stderr?: string}} ResultadoInstalarDeps */
/** @typedef {{stat: fs.Stats | null, erro: NodeJS.ErrnoException | null}} ResultadoLstatOpcional */

/** @param {string} caminho @returns {ResultadoLstatOpcional} */
function lstatOpcional(caminho) {
  try {
    return {stat: fs.lstatSync(caminho), erro: null};
  } catch (erro) {
    const errno = /** @type {NodeJS.ErrnoException} */ (erro);
    if (errno.code === 'ENOENT') return {stat: null, erro: null};
    if (errno.code === 'ELOOP' || errno.code === 'ENOTDIR') return {stat: null, erro: errno};
    throw erro;
  }
}

/** @param {string} caminho @param {NodeJS.ErrnoException} erro @returns {string} */
function diagnosticarErroLstat(caminho, erro) {
  return `falha ao inspecionar "${caminho}" (${erro.code}); esperado caminho acessível sem loop nem componente que não seja diretório (nada foi apagado)`;
}

/** @param {string[]} argv @returns {OpcoesInstalarDeps} */
export function lerArgumentosInstalarDeps(argv) {
  /** @type {OpcoesInstalarDeps} */
  const opcoes = {dir: RAIZ_TAURI_PADRAO, cache: null, executar: false, json: false};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--executar') { opcoes.executar = true; continue; }
    if (arg === '--json') { opcoes.json = true; continue; }
    if (arg === '--dir' || arg === '--cache') {
      const valor = argv[i + 1];
      if (!valor || valor.startsWith('-')) {
        throw new Error(`argumento ${arg} recebido sem valor; esperado ${arg} <caminho>`);
      }
      i += 1;
      if (arg === '--dir') opcoes.dir = path.resolve(valor);
      if (arg === '--cache') opcoes.cache = path.resolve(valor);
      continue;
    }
    throw new Error(`flag desconhecida "${arg}"; esperadas --dir, --cache, --executar, --json`);
  }
  return opcoes;
}

/** Inspeciona a worktree sem alterar nenhum arquivo nem seguir symlink. @param {string} dir @returns {DiagnosticoWorktreeDeps} */
export function inspecionarWorktreeDeps(dir) {
  const dirAbs = path.resolve(dir);
  const nodeModules = path.join(dirAbs, 'node_modules');
  const nodeModulesAninhado = path.join(nodeModules, 'node_modules');
  const lockfile = path.join(dirAbs, 'package-lock.json');
  /** @type {string[]} */
  const motivos = [];
  const resDir = lstatOpcional(dirAbs);
  if (resDir.erro) {
    motivos.push(diagnosticarErroLstat(dirAbs, resDir.erro));
    return {dir: dirAbs, nodeModules, nodeModulesAninhado, lockfile, ok: false, motivos};
  }
  const statDir = resDir.stat;
  if (!statDir || !statDir.isDirectory()) {
    motivos.push(`diretório recebido "${dirAbs}" ausente ou não é pasta; esperado pasta da worktree com package-lock.json`);
    return {dir: dirAbs, nodeModules, nodeModulesAninhado, lockfile, ok: false, motivos};
  }
  const resLockfile = lstatOpcional(lockfile);
  if (resLockfile.erro) motivos.push(diagnosticarErroLstat(lockfile, resLockfile.erro));
  else if (!resLockfile.stat?.isFile()) {
    motivos.push(`package-lock.json ausente em "${dirAbs}"; esperado lockfile para executar npm ci --prefer-offline`);
  }
  const resNm = lstatOpcional(nodeModules);
  if (resNm.erro) motivos.push(diagnosticarErroLstat(nodeModules, resNm.erro));
  const statNm = resNm.stat;
  if (statNm?.isSymbolicLink()) {
    motivos.push(`node_modules recebido em "${nodeModules}" é symlink; esperado ausência ou diretório real (remova o link manualmente antes de instalar)`);
  } else if (statNm && !statNm.isDirectory()) {
    motivos.push(`node_modules recebido em "${nodeModules}" não é diretório nem symlink; esperado ausência ou diretório real (inspeção de node_modules/node_modules resultaria ENOTDIR; nada foi apagado)`);
  }
  if (statNm?.isDirectory() && !statNm.isSymbolicLink()) {
    const resAninhado = lstatOpcional(nodeModulesAninhado);
    if (resAninhado.erro) motivos.push(diagnosticarErroLstat(nodeModulesAninhado, resAninhado.erro));
    else if (resAninhado.stat) {
      motivos.push(`node_modules/node_modules detectado em "${nodeModulesAninhado}"; esperado árvore plana sem link circular (nada foi apagado)`);
    }
  }
  return {dir: dirAbs, nodeModules, nodeModulesAninhado, lockfile, ok: motivos.length === 0, motivos};
}

/** @param {string[]} npmArgs @param {NodeJS.Platform} plataforma @returns {{comando: string, args: string[]}} */
export function montarInvocacaoNpm(npmArgs, plataforma = process.platform) {
  if (plataforma === 'win32') return {comando: 'cmd.exe', args: ['/d', '/s', '/c', 'npm.cmd', ...npmArgs]};
  return {comando: 'npm', args: npmArgs};
}

/** @param {PedidoComando} pedido @returns {ResultadoComando} */
function executarComandoPadrao(pedido) {
  const res = spawnSync(pedido.comando, pedido.args, {
    cwd: pedido.cwd,
    env: pedido.env,
    encoding: 'utf8',
    stdio: 'pipe',
  });
  if (res.error) throw new Error(`falha ao executar ${pedido.comando}: ${res.error.message}`);
  return {status: res.status ?? 1, stdout: res.stdout ?? '', stderr: res.stderr ?? ''};
}

/**
 * Valida a worktree e planeja (dry-run padrão) ou executa `npm ci --prefer-offline`.
 * @param {OpcoesInstalarDeps} opcoes
 * @param {{executor?: ExecutorComando, envBase?: NodeJS.ProcessEnv, plataforma?: NodeJS.Platform}} [deps]
 * @returns {ResultadoInstalarDeps}
 */
export function instalarDepsWorktree(opcoes, deps = {}) {
  const diagnostico = inspecionarWorktreeDeps(opcoes.dir);
  const npmArgs = ['ci', '--prefer-offline'];
  const {comando, args} = montarInvocacaoNpm(npmArgs, deps.plataforma);
  if (!diagnostico.ok) {
    return {executado: false, status: 1, comando, args, cache: opcoes.cache, diagnostico};
  }
  if (!opcoes.executar) {
    return {executado: false, status: 0, comando, args, cache: opcoes.cache, diagnostico};
  }
  /** @type {NodeJS.ProcessEnv} */
  const env = {...(deps.envBase ?? process.env)};
  if (opcoes.cache) {
    for (const chave of Object.keys(env)) {
      if (chave.toLowerCase() === 'npm_config_cache') delete env[chave];
    }
    env.npm_config_cache = opcoes.cache;
  }
  const executor = deps.executor ?? executarComandoPadrao;
  const res = executor({comando, args, cwd: diagnostico.dir, env});
  return {executado: true, status: res.status, comando, args, cache: opcoes.cache, diagnostico, stdout: res.stdout, stderr: res.stderr};
}

/** @param {ResultadoInstalarDeps} resultado @returns {string} */
export function formatarResultadoInstalarDeps(resultado) {
  if (!resultado.diagnostico.ok) {
    return ['instalar-deps-worktree: RECUSADO (nada foi alterado)', ...resultado.diagnostico.motivos.map((m) => `- ${m}`)].join('\n');
  }
  const cacheTxt = resultado.cache ? ` npm_config_cache="${resultado.cache}"` : '';
  const linhaCmd = `${resultado.comando} ${resultado.args.join(' ')}${cacheTxt} (cwd=${resultado.diagnostico.dir})`;
  if (!resultado.executado) return `instalar-deps-worktree: dry-run ok\ncomando: ${linhaCmd}\nuse --executar para rodar.`;
  const base = `instalar-deps-worktree: exit=${resultado.status}\ncomando: ${linhaCmd}`;
  if (resultado.status === 0) return base;
  /** @param {string} texto @returns {string} */
  const resumir = (texto) => texto.length > 1200 ? `…${texto.slice(-1200)}` : texto;
  const stdout = resumir(resultado.stdout ?? '') || '(vazio)';
  const stderr = resumir(resultado.stderr ?? '') || '(vazio)';
  return `${base}\nstdout:\n${stdout}\nstderr:\n${stderr}`;
}

/** @param {string[]} argv */
function main(argv) {
  const opcoes = lerArgumentosInstalarDeps(argv);
  const resultado = instalarDepsWorktree(opcoes);
  const saida = opcoes.json ? JSON.stringify(resultado, null, 2) : formatarResultadoInstalarDeps(resultado);
  console.log(saida);
  if (resultado.status !== 0) process.exitCode = resultado.status;
}

const ehPrincipal = process.argv[1] !== undefined
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (ehPrincipal) {
  try {
    main(process.argv.slice(2));
  } catch (erro) {
    console.error(`instalar-deps-worktree: erro: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  }
}
