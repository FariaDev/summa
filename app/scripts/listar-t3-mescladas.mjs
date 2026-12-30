// @ts-check
/* Listagem 100% somente-leitura de branches `origin/t3/*` (ou refs passadas):
   separa o que já é ancestral de `--base` (padrão `origin/main`)
   do que ainda está aberto. Nunca executa remoção de branch local ou remota. */
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export const BASE_PADRAO = 'origin/main';
export const PREFIXO_PADRAO = 'refs/remotes/origin/t3/';

/** @typedef {{base: string, prefixo: string, json: boolean, cwd: string, refs: string[]}} OpcoesListarT3 */
/** @typedef {{ref: string, nome: string, sha: string, data: string}} InfoBranch */
/** @typedef {{status: number, stdout: string, stderr: string}} ResultadoGit */
/** @typedef {(args: string[], cwd: string) => ResultadoGit} ExecutorGit */

/** @param {string[]} args @param {string} cwd @returns {ResultadoGit} */
function executarGitPadrao(args, cwd) {
  const res = spawnSync('git', args, {cwd, encoding: 'utf8'});
  if (res.error) throw new Error(`falha ao executar git ${args.join(' ')}: ${res.error.message}`);
  return {status: res.status ?? 1, stdout: res.stdout ?? '', stderr: res.stderr ?? ''};
}

/** @param {string[]} argv @returns {OpcoesListarT3} */
export function lerArgumentosListarT3(argv) {
  /** @type {OpcoesListarT3} */
  const opcoes = {base: BASE_PADRAO, prefixo: PREFIXO_PADRAO, json: false, cwd: process.cwd(), refs: []};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') { opcoes.json = true; continue; }
    if (arg === '--base' || arg === '--prefixo' || arg === '--cwd') {
      const valor = argv[i + 1];
      if (!valor || valor.startsWith('-')) {
        throw new Error(`argumento ${arg} sem valor; esperado ${arg} <valor>`);
      }
      i += 1;
      if (arg === '--base') opcoes.base = valor;
      if (arg === '--prefixo') opcoes.prefixo = valor;
      if (arg === '--cwd') opcoes.cwd = path.resolve(valor);
      continue;
    }
    if (arg.startsWith('-')) {
      throw new Error(`flag desconhecida "${arg}"; esperadas --base, --prefixo, --cwd, --json`);
    }
    opcoes.refs.push(arg);
  }
  return opcoes;
}

/**
 * Converte saída `ref\tsha\tdata` de `git for-each-ref` em objetos estruturados.
 * @param {string} stdout
 * @returns {InfoBranch[]}
 */
export function analisarSaidaRefs(stdout) {
  const itens = [];
  for (const bruta of stdout.replace(/\r\n/g, '\n').split('\n')) {
    const linha = bruta.trim();
    if (!linha) continue;
    const [ref, sha = '', data = ''] = linha.split('\t');
    const nome = ref
      .replace(/^refs\/remotes\//, '')
      .replace(/^refs\/heads\//, '');
    itens.push({ref, nome, sha, data});
  }
  return itens;
}

/** @param {string} cwd @param {string} ref @param {ExecutorGit} executar @returns {InfoBranch} */
function descreverRef(cwd, ref, executar) {
  const res = executar(['show', '-s', '--format=%H%x09%cs', `${ref}^{commit}`], cwd);
  if (res.status !== 0) {
    throw new Error(`ref "${ref}" inválida ou ausente; esperado commit existente`);
  }
  const [sha = '', data = ''] = res.stdout.trim().split('\t');
  const nome = ref.replace(/^refs\/remotes\//, '').replace(/^refs\/heads\//, '');
  return {ref, nome, sha, data};
}

/**
 * Classifica as refs entre já mescladas (ancestrais de `base`) e ainda abertas.
 * @param {{base?: string, prefixo?: string, cwd?: string, refs?: string[], executar?: ExecutorGit}} [opcoes]
 */
export function classificarBranchesT3(opcoes = {}) {
  const executar = opcoes.executar ?? executarGitPadrao;
  const cwd = opcoes.cwd ?? process.cwd();
  const base = opcoes.base ?? BASE_PADRAO;
  const baseInfo = descreverRef(cwd, base, executar);
  const refs = opcoes.refs && opcoes.refs.length > 0
    ? opcoes.refs.map((ref) => descreverRef(cwd, ref, executar))
    : analisarSaidaRefs(
      (() => {
        const prefixo = opcoes.prefixo ?? PREFIXO_PADRAO;
        const listagem = executar(['for-each-ref', '--format=%(refname)%09%(objectname)%09%(committerdate:short)', prefixo], cwd);
        if (listagem.status !== 0) {
          throw new Error(`falha ao listar refs com prefixo "${prefixo}": ${listagem.stderr.trim()}`);
        }
        return listagem.stdout;
      })(),
    );
  const mescladas = [];
  const abertas = [];
  for (const item of refs) {
    const anc = executar(['merge-base', '--is-ancestor', item.sha, baseInfo.sha], cwd);
    if (anc.status === 0) mescladas.push(item);
    else if (anc.status === 1) abertas.push(item);
    else throw new Error(`merge-base falhou para ${item.ref} vs ${base}: ${anc.stderr.trim()}`);
  }
  return {
    base,
    baseSha: baseInfo.sha,
    total: refs.length,
    mescladas,
    abertas,
  };
}

/** @param {ReturnType<typeof classificarBranchesT3>} relatorio */
export function formatarListagemT3(relatorio) {
  const linhas = [
    `base: ${relatorio.base} (${relatorio.baseSha.slice(0, 8)}) — total: ${relatorio.total}, mescladas: ${relatorio.mescladas.length}, abertas: ${relatorio.abertas.length}`,
    '',
    `Mescladas (${relatorio.mescladas.length}):`,
  ];
  for (const item of relatorio.mescladas) {
    linhas.push(`  [mesclada] ${item.nome} ${item.sha.slice(0, 8)} ${item.data}`);
  }
  linhas.push('', `Abertas (${relatorio.abertas.length}):`);
  for (const item of relatorio.abertas) {
    linhas.push(`  [aberta] ${item.nome} ${item.sha.slice(0, 8)} ${item.data}`);
  }
  return linhas.join('\n');
}

function executarCli() {
  const opcoes = lerArgumentosListarT3(process.argv.slice(2));
  const relatorio = classificarBranchesT3(opcoes);
  if (opcoes.json) console.log(JSON.stringify(relatorio, null, 2));
  else console.log(formatarListagemT3(relatorio));
}

const ehPrincipal = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (ehPrincipal) {
  try {
    executarCli();
  } catch (erro) {
    console.error(`listar-t3-mescladas: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exit(1);
  }
}
