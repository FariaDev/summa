// @ts-check
/* Pré-voo rápido de desenvolvimento para `app`.
   1) Guarda rápida contra `node_modules/node_modules` (symlink ou pasta),
      bug real que duplicou `@codemirror/state/view` em `faae3e36` e abortou
      `<summa-composer>` com `Unrecognized extension value in extension set`.
      Nunca apaga nada automaticamente: apenas falha e instrui `unlink`/`rm`.
   2) Verificação opcional de disco livre contra o piso macOS (`24414063` KiB).
   3) Listagem somente-leitura (`--processos`) de sobras `summa`/`opencode`
      (nunca mata nenhum processo). */
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export const DISCO_MINIMO_MAC_KIB = 24414063;
const RAIZ_PADRAO = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** @typedef {{soGuardaNodeModules: boolean, exigirDiscoMac: boolean, processos: boolean, json: boolean, raiz: string}} OpcoesPreflight */
/** @typedef {{status: number, stdout: string, stderr: string}} ResultadoExec */
/** @typedef {(cmd: string, args: string[]) => ResultadoExec} Executor */

/** @param {string} cmd @param {string[]} args @returns {ResultadoExec} */
function executarPadrao(cmd, args) {
  const res = spawnSync(cmd, args, {encoding: 'utf8'});
  if (res.error) return {status: 1, stdout: '', stderr: res.error.message};
  return {status: res.status ?? 1, stdout: res.stdout ?? '', stderr: res.stderr ?? ''};
}

/** @param {string[]} argv @returns {OpcoesPreflight} */
export function lerArgumentosPreflight(argv) {
  /** @type {OpcoesPreflight} */
  const opcoes = {
    soGuardaNodeModules: false,
    exigirDiscoMac: false,
    processos: false,
    json: false,
    raiz: RAIZ_PADRAO,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--so-guarda-node-modules') { opcoes.soGuardaNodeModules = true; continue; }
    if (arg === '--exigir-disco-mac') { opcoes.exigirDiscoMac = true; continue; }
    if (arg === '--processos') { opcoes.processos = true; continue; }
    if (arg === '--json') { opcoes.json = true; continue; }
    if (arg === '--raiz') {
      const valor = argv[i + 1];
      if (!valor || valor.startsWith('-')) {
        throw new Error('argumento --raiz sem valor; esperado --raiz <diretorio>');
      }
      opcoes.raiz = path.resolve(valor);
      i += 1;
      continue;
    }
    throw new Error(`flag desconhecida "${arg}"; esperadas --so-guarda-node-modules, --exigir-disco-mac, --processos, --json, --raiz`);
  }
  return opcoes;
}

/**
 * Usa `lstatSync` para detectar também symlink quebrado em `node_modules/node_modules`.
 * @param {string} raiz
 */
export function verificarNodeModulesAninhado(raiz) {
  const aninhado = path.join(raiz, 'node_modules', 'node_modules');
  /** @type {fs.Stats} */
  let stats;
  try {
    stats = fs.lstatSync(aninhado);
  } catch (erro) {
    const codigo = /** @type {NodeJS.ErrnoException} */ (erro).code;
    if (codigo === 'ENOENT' || codigo === 'ENOTDIR') {
      return {ok: true, caminho: aninhado, tipo: 'ausente'};
    }
    throw erro;
  }
  if (stats.isSymbolicLink()) {
    const alvo = fs.readlinkSync(aninhado);
    return {
      ok: false,
      caminho: aninhado,
      tipo: 'symlink',
      alvo,
      instrucao: `unlink "${aninhado}"`,
      mensagem: `node_modules/node_modules detectado como symlink (${aninhado} -> ${alvo}); isso duplica @codemirror/state/view. Remova manualmente com: unlink "${aninhado}"`,
    };
  }
  const tipo = stats.isDirectory() ? 'diretorio' : 'arquivo';
  const instrucao = tipo === 'diretorio' ? `rm -rf "${aninhado}"` : `rm "${aninhado}"`;
  return {
    ok: false,
    caminho: aninhado,
    tipo,
    instrucao,
    mensagem: `node_modules/node_modules detectado (${tipo} em ${aninhado}); isso duplica @codemirror/state/view. Remova manualmente com: ${instrucao}`,
  };
}

/**
 * Lê o espaço livre em KiB via `df -k <dir>` (macOS/Linux).
 * @param {string} dir @param {Executor} [executar] @param {NodeJS.Platform} [plataforma]
 * @returns {number | null}
 */
export function lerDiscoLivreKib(dir, executar = executarPadrao, plataforma = process.platform) {
  if (plataforma === 'win32') return null;
  const res = executar('df', ['-k', dir]);
  if (res.status !== 0) return null;
  const linhas = res.stdout.replace(/\r\n/g, '\n').trim().split('\n');
  if (linhas.length < 2) return null;
  const colunas = linhas[linhas.length - 1].trim().split(/\s+/);
  const kib = Number(colunas[3]);
  return Number.isFinite(kib) && kib >= 0 ? kib : null;
}

/**
 * @param {string} raiz
 * @param {{exigir?: boolean, pisoKib?: number, plataforma?: NodeJS.Platform, lerKib?: () => number | null}} [opcoes]
 */
export function verificarDiscoLivre(raiz, opcoes = {}) {
  const plataforma = opcoes.plataforma ?? process.platform;
  const pisoKib = opcoes.pisoKib ?? DISCO_MINIMO_MAC_KIB;
  const exigir = Boolean(opcoes.exigir);
  const disponivelKib = opcoes.lerKib ? opcoes.lerKib() : lerDiscoLivreKib(raiz, executarPadrao, plataforma);
  if (disponivelKib === null) {
    return {
      ok: !exigir || plataforma !== 'darwin',
      verificavel: false,
      disponivelKib: null,
      pisoKib,
      aviso: `disco livre não verificável em ${plataforma}`,
    };
  }
  const abaixoDoPiso = disponivelKib < pisoKib;
  const deveFalhar = abaixoDoPiso && (exigir || false);
  return {
    ok: !deveFalhar,
    verificavel: true,
    disponivelKib,
    pisoKib,
    abaixoDoPiso,
    aviso: abaixoDoPiso
      ? `disco livre ${disponivelKib} KiB abaixo do piso macOS de ${pisoKib} KiB (~25 GB)`
      : undefined,
  };
}

/**
 * Lista processos `summa`/`opencode` em modo somente leitura.
 * @param {{executar?: Executor, plataforma?: NodeJS.Platform, pidAtual?: number}} [opcoes]
 */
export function listarProcessosSummaOpencode(opcoes = {}) {
  const plataforma = opcoes.plataforma ?? process.platform;
  if (plataforma === 'win32') return {verificavel: false, processos: []};
  const executar = opcoes.executar ?? executarPadrao;
  const pidAtual = opcoes.pidAtual ?? process.pid;
  const res = executar('ps', ['-axo', 'pid,command']);
  if (res.status !== 0) return {verificavel: false, processos: []};
  const processos = [];
  const linhas = res.stdout.replace(/\r\n/g, '\n').split('\n').slice(1);
  for (const bruta of linhas) {
    const match = bruta.trim().match(/^(\d+)\s+(.+)$/);
    if (!match) continue;
    const pid = Number(match[1]);
    const comando = match[2];
    if (pid === pidAtual || comando.includes('preflight-dev.mjs')) continue;
    if (!/\b(summa|opencode)\b/i.test(comando)) continue;
    processos.push({pid, comando});
  }
  return {verificavel: true, processos};
}

/**
 * @param {OpcoesPreflight} opcoes
 * @param {{executar?: Executor, plataforma?: NodeJS.Platform, lerKib?: () => number | null, pidAtual?: number}} [deps]
 */
export function executarPreflight(opcoes, deps = {}) {
  const nodeModules = verificarNodeModulesAninhado(opcoes.raiz);
  if (opcoes.soGuardaNodeModules) {
    return {ok: nodeModules.ok, nodeModules};
  }
  const disco = verificarDiscoLivre(opcoes.raiz, {
    exigir: opcoes.exigirDiscoMac,
    plataforma: deps.plataforma,
    lerKib: deps.lerKib,
  });
  const processos = opcoes.processos ? listarProcessosSummaOpencode(deps) : undefined;
  return {ok: nodeModules.ok && disco.ok, nodeModules, disco, processos};
}

/** @param {ReturnType<typeof executarPreflight>} relatorio */
export function formatarPreflight(relatorio) {
  const linhas = [];
  if (relatorio.nodeModules.ok) {
    linhas.push(`node_modules: ok (${relatorio.nodeModules.tipo})`);
  } else {
    linhas.push(`ERRO node_modules: ${relatorio.nodeModules.mensagem}`);
  }
  if (relatorio.disco) {
    const d = relatorio.disco;
    if (!d.verificavel) {
      linhas.push(`disco: ${d.aviso}`);
    } else {
      const status = d.ok ? (d.abaixoDoPiso ? 'AVISO' : 'ok') : 'ERRO';
      linhas.push(`disco: ${status} (${d.disponivelKib} KiB livres; piso macOS ${d.pisoKib} KiB)`);
    }
  }
  if (relatorio.processos) {
    if (!relatorio.processos.verificavel) {
      linhas.push('processos: não verificável nesta plataforma');
    } else if (relatorio.processos.processos.length === 0) {
      linhas.push('processos: nenhum summa/opencode encontrado');
    } else {
      linhas.push(`processos (somente leitura): ${relatorio.processos.processos.length}`);
      for (const proc of relatorio.processos.processos) {
        linhas.push(`  pid ${proc.pid}: ${proc.comando}`);
      }
    }
  }
  return linhas.join('\n');
}

function executarCli() {
  const opcoes = lerArgumentosPreflight(process.argv.slice(2));
  const relatorio = executarPreflight(opcoes);
  if (opcoes.json) console.log(JSON.stringify(relatorio, null, 2));
  else if (!opcoes.soGuardaNodeModules || !relatorio.ok) {
    const saida = formatarPreflight(relatorio);
    if (relatorio.ok) console.log(saida);
    else console.error(saida);
  }
  if (!relatorio.ok) process.exit(1);
}

const ehPrincipal = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (ehPrincipal) {
  try {
    executarCli();
  } catch (erro) {
    console.error(`preflight-dev: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exit(1);
  }
}
