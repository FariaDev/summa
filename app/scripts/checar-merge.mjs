// @ts-check
/* Portão de merge 100% read-only em um comando: nunca faz merge, push,
   rebase, checkout nem altera o índice ou a árvore de trabalho.
   Confere merge-tree, diff --check + ausência de \r, range-diff opcional,
   log de suíte opcional e jobs do CI no SHA exato via JSON ou gh. */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const BASE_PADRAO = 'origin/main';
export const CAMINHO_CASCA_HTML = 'app/casca.html';
export const WORKFLOW_CI_PADRAO = 'app-testes';
export const JOBS_OBRIGATORIOS_PADRAO = ['testes (macos)', 'testes (windows)', 'testes (linux)'];

/** @typedef {{status: number, stdout: string, stderr: string}} ResultadoTexto */
/** @typedef {{status: number, stdout: Buffer, stderr: string}} ResultadoBuffer */
/** @typedef {(args: string[], cwd: string) => ResultadoTexto} ExecutorGitTexto */
/** @typedef {(args: string[], cwd: string) => ResultadoBuffer} ExecutorGitBuffer */
/** @typedef {{name: string, status?: string, conclusion: string | null}} JobCi */
/** @typedef {{headSha: string, workflowName?: string, status?: string, conclusion?: string | null, jobs: JobCi[]}} RunCi */
/** @typedef {{databaseId: number, workflowName?: string, headSha: string, status?: string, conclusion?: string | null, createdAt?: string}} ItemRunListaGh */
/** @typedef {(sha: string, cwd: string) => RunCi | null} ConsultorCi */
/** @typedef {{sha: string, base: string, cwd: string, rangeBase: string | null, rangeTip: string | null, logSuite: string | null, ciJson: string | null, consultarCi: boolean, exigirJobs: string | null, json: boolean}} OpcoesChecarMerge */
/** @typedef {{ok: boolean, status: 'limpo' | 'apenas-casca' | 'conflito-real' | 'erro', conflitosReais: string[], conflitosCasca: string[], erro?: string}} ResultadoMergeTree */
/** @typedef {{ok: boolean, mergeBase: string | null, diffCheckOk: boolean, diffCheckSaida: string, arquivosTocados: string[], arquivosComCrlf: string[], erro?: string}} ResultadoDiffCrlf */
/** @typedef {{ok: boolean, apenasCasca: boolean, diferencasReais: string[], diferencasCasca: string[], commitsAlterados: number, erro?: string}} ResultadoRangeDiff */
/** @typedef {{ok: boolean, temSuiteOk: boolean, temSuiteFalhou: boolean, contagens: {rotulo: string, ok: number, total: number}[], erro?: string}} ResultadoLogSuite */
/** @typedef {{ok: boolean, headSha: string | null, totalJobs: number, jobsOk: number, jobsNaoVerdes: string[], jobsAusentes: string[], erro?: string}} ResultadoCi */
/** @typedef {{ok: boolean, sha: string, shaResolvido: string, base: string, mergeTree: ResultadoMergeTree, diffCrlf: ResultadoDiffCrlf, rangeDiff: ResultadoRangeDiff | null, logSuite: ResultadoLogSuite | null, ci: ResultadoCi | null}} RelatorioChecarMerge */

/** @param {string} caminho @returns {string} */
function normalizarCaminhoGit(caminho) {
  return caminho.replace(/\\/g, '/').trim().replace(/^\.\//, '');
}

/** @param {string} caminho @returns {boolean} */
function ehCascaHtml(caminho) {
  return normalizarCaminhoGit(caminho) === CAMINHO_CASCA_HTML;
}

/** merge-tree relativiza a saída ao cwd; range-diff sempre usa o caminho completo do repo. @param {string} caminho @returns {boolean} */
function ehCascaHtmlMergeTree(caminho) {
  const normal = normalizarCaminhoGit(caminho);
  return normal === CAMINHO_CASCA_HTML || normal === 'casca.html';
}

/** @param {string[]} args @param {string} cwd @returns {ResultadoTexto} */
function executarGitTextoPadrao(args, cwd) {
  const res = spawnSync('git', args, {cwd, encoding: 'utf8'});
  if (res.error) throw new Error(`falha ao executar git ${args.join(' ')}: ${res.error.message}`);
  return {status: res.status ?? 1, stdout: res.stdout ?? '', stderr: res.stderr ?? ''};
}

/** @param {string[]} args @param {string} cwd @returns {ResultadoBuffer} */
function executarGitBufferPadrao(args, cwd) {
  const res = spawnSync('git', args, {cwd, maxBuffer: 64 * 1024 * 1024});
  if (res.error) throw new Error(`falha ao executar git ${args.join(' ')}: ${res.error.message}`);
  const stdout = Buffer.isBuffer(res.stdout) ? res.stdout : Buffer.from(res.stdout ?? '');
  const stderr = Buffer.isBuffer(res.stderr) ? res.stderr.toString('utf8') : String(res.stderr ?? '');
  return {status: res.status ?? 1, stdout, stderr};
}

/** Escolhe apenas o run mais recente do workflow de builds no SHA exato. @param {ItemRunListaGh[]} runs @param {string} sha @returns {ItemRunListaGh | null} */
export function escolherRunCiBuilds(runs, sha) {
  const timestamp = (/** @type {ItemRunListaGh} */ run) => {
    const valor = Date.parse(run.createdAt ?? '');
    return Number.isFinite(valor) ? valor : 0;
  };
  const candidatos = runs
    .filter((run) => run.headSha === sha && run.workflowName === WORKFLOW_CI_PADRAO)
    .sort((a, b) => timestamp(b) - timestamp(a) || b.databaseId - a.databaseId);
  return candidatos[0] ?? null;
}

/** @param {string} sha @param {string} cwd @returns {RunCi | null} */
function consultarCiViaGh(sha, cwd) {
  const campos = 'databaseId,workflowName,headSha,status,conclusion,createdAt';
  const listRes = spawnSync('gh', ['run', 'list', '--commit', sha, '--json', campos], {cwd, encoding: 'utf8'});
  if (listRes.error) throw new Error(`falha ao executar gh run list: ${listRes.error.message}`);
  if (listRes.status !== 0) throw new Error(`gh run list saiu ${listRes.status}: ${listRes.stderr.trim()}`);
  const runs = /** @type {ItemRunListaGh[]} */ (JSON.parse(listRes.stdout || '[]'));
  const escolhido = escolherRunCiBuilds(runs, sha);
  if (!escolhido) return null;
  const viewRes = spawnSync('gh', ['run', 'view', String(escolhido.databaseId), '--json', 'headSha,status,conclusion,jobs'], {cwd, encoding: 'utf8'});
  if (viewRes.error) throw new Error(`falha ao executar gh run view: ${viewRes.error.message}`);
  if (viewRes.status !== 0) throw new Error(`gh run view saiu ${viewRes.status}: ${viewRes.stderr.trim()}`);
  const detalhe = /** @type {{headSha?: string, status?: string, conclusion?: string | null, jobs?: JobCi[]}} */ (JSON.parse(viewRes.stdout || '{}'));
  return {
    headSha: detalhe.headSha ?? escolhido.headSha,
    workflowName: escolhido.workflowName,
    status: detalhe.status ?? escolhido.status,
    conclusion: detalhe.conclusion ?? escolhido.conclusion ?? null,
    jobs: Array.isArray(detalhe.jobs) ? detalhe.jobs : [],
  };
}

/** @param {string[]} argv @returns {OpcoesChecarMerge} */
export function lerArgumentosChecarMerge(argv) {
  /** @type {OpcoesChecarMerge} */
  const opcoes = {
    sha: '',
    base: BASE_PADRAO,
    cwd: process.cwd(),
    rangeBase: null,
    rangeTip: null,
    logSuite: null,
    ciJson: null,
    consultarCi: false,
    exigirJobs: null,
    json: false,
  };
  const flagsComValor = new Set(['--base', '--cwd', '--range-base', '--range-tip', '--log-suite', '--ci-json', '--exigir-jobs']);
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') { opcoes.json = true; continue; }
    if (arg === '--consultar-ci') { opcoes.consultarCi = true; continue; }
    if (flagsComValor.has(arg)) {
      const valor = argv[i + 1];
      if (!valor || valor.startsWith('-')) throw new Error(`argumento ${arg} recebido sem valor; esperado ${arg} <valor>`);
      i += 1;
      if (arg === '--base') opcoes.base = valor;
      if (arg === '--cwd') opcoes.cwd = path.resolve(valor);
      if (arg === '--range-base') opcoes.rangeBase = valor;
      if (arg === '--range-tip') opcoes.rangeTip = valor;
      if (arg === '--log-suite') opcoes.logSuite = path.resolve(valor);
      if (arg === '--ci-json') opcoes.ciJson = path.resolve(valor);
      if (arg === '--exigir-jobs') opcoes.exigirJobs = valor;
      continue;
    }
    if (arg.startsWith('-')) throw new Error(`flag desconhecida "${arg}"; esperadas --base, --cwd, --range-base, --range-tip, --log-suite, --ci-json, --consultar-ci, --exigir-jobs, --json`);
    if (opcoes.sha) throw new Error(`SHA extra recebido "${arg}"; esperado apenas um <sha>`);
    opcoes.sha = arg;
  }
  if (!opcoes.sha) throw new Error('SHA ausente; uso: node scripts/checar-merge.mjs <sha> [--base <ref>] ...');
  if (Boolean(opcoes.rangeBase) !== Boolean(opcoes.rangeTip)) {
    throw new Error('use --range-base e --range-tip juntos para conferir git range-diff');
  }
  return opcoes;
}

/** @param {string} base @param {string} sha @param {string} cwd @param {ExecutorGitTexto} executarGit @returns {ResultadoMergeTree} */
export function conferirMergeTree(base, sha, cwd, executarGit) {
  const res = executarGit(['merge-tree', '--write-tree', '--name-only', '--no-messages', base, sha], cwd);
  const linhas = res.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const conflitos = linhas.length > 0 && /^[0-9a-f]{40,64}$/i.test(linhas[0]) ? linhas.slice(1) : [];
  if (res.status === 0) return {ok: true, status: 'limpo', conflitosReais: [], conflitosCasca: []};
  if (res.status !== 1 || conflitos.length === 0) {
    return {ok: false, status: 'erro', conflitosReais: [], conflitosCasca: [], erro: res.stderr.trim() || `merge-tree saiu ${res.status}`};
  }
  const conflitosCasca = conflitos.filter(ehCascaHtmlMergeTree);
  const conflitosReais = conflitos.filter((arquivo) => !ehCascaHtmlMergeTree(arquivo));
  const status = conflitosReais.length === 0 ? 'apenas-casca' : 'conflito-real';
  return {ok: conflitosReais.length === 0, status, conflitosReais, conflitosCasca};
}

/** @param {string} base @param {string} sha @param {string} cwd @param {ExecutorGitTexto} executarGit @param {ExecutorGitBuffer} executarGitBin @returns {ResultadoDiffCrlf} */
export function conferirDiffECrlf(base, sha, cwd, executarGit, executarGitBin) {
  const mb = executarGit(['merge-base', base, sha], cwd);
  if (mb.status !== 0) {
    return {ok: false, mergeBase: null, diffCheckOk: false, diffCheckSaida: '', arquivosTocados: [], arquivosComCrlf: [], erro: mb.stderr.trim() || 'falha no merge-base'};
  }
  const mergeBase = mb.stdout.trim();
  const intervalo = `${mergeBase}..${sha}`;
  const check = executarGit(['diff', '--check', intervalo], cwd);
  const diffCheckSaida = `${check.stdout}${check.stderr}`.trim();
  const diffCheckOk = check.status === 0 && diffCheckSaida === '';
  const nomes = executarGit(['diff', '--name-only', '-z', '--diff-filter=ACMR', intervalo], cwd);
  if (nomes.status !== 0) {
    return {ok: false, mergeBase, diffCheckOk, diffCheckSaida, arquivosTocados: [], arquivosComCrlf: [], erro: nomes.stderr.trim() || 'falha ao listar arquivos tocados'};
  }
  const arquivosTocados = nomes.stdout.split('\0').filter(Boolean);
  const arquivosComCrlf = [];
  for (const arquivo of arquivosTocados) {
    const blob = executarGitBin(['show', `${sha}:${arquivo}`], cwd);
    if (blob.status !== 0) {
      const detalhe = blob.stderr.trim() || 'conteúdo do blob indisponível';
      return {ok: false, mergeBase, diffCheckOk, diffCheckSaida, arquivosTocados, arquivosComCrlf, erro: `git show ${sha}:${arquivo} saiu ${blob.status}: ${detalhe}`};
    }
    if (blob.stdout.includes(0)) continue;
    if (blob.stdout.includes(0x0d)) arquivosComCrlf.push(arquivo);
  }
  return {ok: diffCheckOk && arquivosComCrlf.length === 0, mergeBase, diffCheckOk, diffCheckSaida, arquivosTocados, arquivosComCrlf};
}

/** Remove o contexto textual de um cabeçalho `@@` preservando apenas o caminho. @param {string} texto @returns {string} */
function extrairCaminhoRangeDiff(texto) {
  const semPrefixo = texto.trim().replace(/^[ab]\//, '');
  const fimContexto = semPrefixo.indexOf(': ');
  const semContexto = fimContexto >= 0 ? semPrefixo.slice(0, fimContexto) : semPrefixo;
  return semContexto.replace(/\s+\((?:mode change|new|deleted)\b[^)]*\)\s*$/, '').trim();
}

/** Analisa a saída de `git range-diff --no-color` separando diferenças em casca.html das reais. @param {string} saida @returns {ResultadoRangeDiff} */
export function analisarRangeDiff(saida) {
  const linhas = saida.split(/\r?\n/);
  const reais = new Set();
  const casca = new Set();
  /** @param {string} arquivo */
  const registrarReal = (arquivo) => {
    casca.delete(arquivo);
    reais.add(arquivo);
  };
  /** @param {string} arquivo */
  const registrarDiferenca = (arquivo) => {
    if (reais.has(arquivo)) return;
    if (ehCascaHtml(arquivo)) casca.add(arquivo);
    else reais.add(arquivo);
  };
  let commitsAlterados = 0;
  let emCommitAlterado = false;
  let arquivoAtual = '';
  let mudouNoCommit = false;
  const finalizarCommit = () => {
    if (emCommitAlterado && !mudouNoCommit) reais.add('(commit alterado sem arquivo identificado)');
  };
  for (const linha of linhas) {
    const cab = /^\s*(?:\d+|-):(?:\s+[0-9a-f]+|\s+-+)\s+([=!<>])\s+(?:\d+|-):/.exec(linha);
    if (cab) {
      finalizarCommit();
      emCommitAlterado = cab[1] !== '=';
      mudouNoCommit = false;
      arquivoAtual = '';
      if (cab[1] === '<' || cab[1] === '>') {
        commitsAlterados += 1;
        mudouNoCommit = true;
        reais.add('(commit adicionado ou removido)');
      } else if (cab[1] === '!') commitsAlterados += 1;
      continue;
    }
    if (!emCommitAlterado) continue;
    const cabSecao = /^\s{4}([+-]?)\s*(?:##\s+(.+?)(?:\s+\([^)]+\))?\s+##|@@\s+(?![+-]\d)(.+?)\s*)$/.exec(linha);
    if (cabSecao) {
      arquivoAtual = extrairCaminhoRangeDiff(cabSecao[2] ?? cabSecao[3]);
      if (cabSecao[1] === '+' || cabSecao[1] === '-') {
        mudouNoCommit = true;
        const modoAlteradoNaSecao = /\(mode change\s/.test(linha);
        if (modoAlteradoNaSecao) registrarReal(arquivoAtual);
        else registrarDiferenca(arquivoAtual);
      }
      continue;
    }
    const diffGit = /^\s*(?:[+-]\s*)?diff --git a\/(.+?) b\/(.+)$/.exec(linha);
    if (diffGit) { arquivoAtual = diffGit[2]; continue; }
    const arqCab = /^\s*(?:[+-]\s*)?\+\+\+ b\/(.+)$/.exec(linha);
    if (arqCab) { arquivoAtual = arqCab[1]; continue; }
    const modoAlterado = /^\s{4}[+-]\s*(?:new file mode|old mode|new mode)\b/.test(linha);
    if (modoAlterado) {
      mudouNoCommit = true;
      registrarReal(arquivoAtual || '(arquivo desconhecido)');
      continue;
    }
    const alterado = /^\s{4}[+-](?!\s*@@)/.test(linha) && !/^\s{4}(?:---|\+\+\+)\s/.test(linha);
    if (!alterado) continue;
    mudouNoCommit = true;
    registrarDiferenca(arquivoAtual || '(arquivo desconhecido)');
  }
  finalizarCommit();
  const diferencasReais = [...reais].sort();
  const diferencasCasca = [...casca].sort();
  return {ok: diferencasReais.length === 0, apenasCasca: diferencasReais.length === 0 && diferencasCasca.length > 0, diferencasReais, diferencasCasca, commitsAlterados};
}

/** @param {string} rangeBase @param {string} rangeTip @param {string} base @param {string} sha @param {string} cwd @param {ExecutorGitTexto} executarGit @returns {ResultadoRangeDiff} */
export function conferirRangeDiff(rangeBase, rangeTip, base, sha, cwd, executarGit) {
  const res = executarGit(['range-diff', '--no-color', `${rangeBase}..${rangeTip}`, `${base}..${sha}`], cwd);
  if (res.status !== 0) {
    return {ok: false, apenasCasca: false, diferencasReais: [], diferencasCasca: [], commitsAlterados: 0, erro: res.stderr.trim() || `range-diff saiu ${res.status}`};
  }
  return analisarRangeDiff(res.stdout);
}

/** Verifica `### SUITE OK` e contagens `N/N` no log de suíte. @param {string} texto @returns {ResultadoLogSuite} */
export function analisarLogSuite(texto) {
  const linhas = texto.split(/\r?\n/);
  const temSuiteOk = linhas.some((l) => l.trim() === '### SUITE OK');
  const temSuiteFalhou = linhas.some((l) => l.trim().startsWith('### SUITE FALHOU'));
  /** @type {{rotulo: string, ok: number, total: number}[]} */
  const contagens = [];
  for (const linha of linhas) {
    const casos = /(\d+)\/(\d+)\s+casos passaram/.exec(linha);
    if (casos) contagens.push({rotulo: 'janela', ok: Number(casos[1]), total: Number(casos[2])});
    const res = /RESULTADO:\s*(\d+)\/(\d+)\s+PASS/.exec(linha);
    if (res) contagens.push({rotulo: 'atualizador', ok: Number(res[1]), total: Number(res[2])});
  }
  const contagensOk = contagens.length > 0 && contagens.every((c) => c.total > 0 && c.ok === c.total);
  return {ok: temSuiteOk && !temSuiteFalhou && contagensOk, temSuiteOk, temSuiteFalhou, contagens};
}

/** @param {string} shaEsperado @param {RunCi | null} run @param {string | null} exigirJobs @returns {ResultadoCi} */
export function avaliarRunCi(shaEsperado, run, exigirJobs) {
  if (!run) {
    return {ok: false, headSha: null, totalJobs: 0, jobsOk: 0, jobsNaoVerdes: [], jobsAusentes: [], erro: `nenhum run encontrado para SHA ${shaEsperado}`};
  }
  if (run.headSha !== shaEsperado) {
    return {ok: false, headSha: run.headSha, totalJobs: run.jobs.length, jobsOk: 0, jobsNaoVerdes: [], jobsAusentes: [], erro: `headSha recebido "${run.headSha}"; esperado "${shaEsperado}"`};
  }
  const jobs = run.jobs;
  const jobsOk = jobs.filter((j) => j.conclusion === 'success').length;
  const jobsNaoVerdes = jobs.filter((j) => j.conclusion !== 'success').map((j) => `${j.name}:${j.conclusion ?? j.status ?? 'pendente'}`);
  /** @type {string[]} */
  const jobsAusentes = [];
  for (const obrigatorio of JOBS_OBRIGATORIOS_PADRAO) {
    if (!jobs.some((j) => j.name === obrigatorio && j.conclusion === 'success')) jobsAusentes.push(obrigatorio);
  }
  if (exigirJobs && /^\d+$/.test(exigirJobs)) {
    const esperado = Number(exigirJobs);
    if (jobs.length !== esperado) jobsAusentes.push(`contagem=${jobs.length}/${esperado}`);
  } else if (exigirJobs) {
    const nomes = exigirJobs.split(',').map((s) => s.trim()).filter(Boolean);
    for (const nome of nomes) {
      if (!jobs.some((j) => j.name === nome && j.conclusion === 'success') && !jobsAusentes.includes(nome)) jobsAusentes.push(nome);
    }
  }
  const runVerde = run.status === 'completed' && run.conclusion === 'success';
  const ok = runVerde && jobs.length > 0 && jobsNaoVerdes.length === 0 && jobsAusentes.length === 0;
  const erro = runVerde ? undefined : `run recebido status=${run.status ?? '(ausente)'} conclusion=${run.conclusion ?? '(ausente)'}; esperado status=completed conclusion=success`;
  return {ok, headSha: run.headSha, totalJobs: jobs.length, jobsOk, jobsNaoVerdes, jobsAusentes, ...(erro ? {erro} : {})};
}

/** @param {string} arquivo @param {string} shaEsperado @returns {RunCi | null} */
function lerCiJson(arquivo, shaEsperado) {
  const bruto = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  if (Array.isArray(bruto)) {
    return /** @type {RunCi | null} */ (bruto.find((r) => r?.headSha === shaEsperado && Array.isArray(r.jobs)) ?? null);
  }
  if (bruto && Array.isArray(bruto.runs)) {
    return /** @type {RunCi | null} */ (bruto.runs.find((/** @type {RunCi} */ r) => r?.headSha === shaEsperado && Array.isArray(r.jobs)) ?? null);
  }
  if (bruto && typeof bruto === 'object' && Array.isArray(bruto.jobs)) {
    return {headSha: String(bruto.headSha ?? ''), workflowName: bruto.workflowName, status: bruto.status, conclusion: bruto.conclusion ?? null, jobs: bruto.jobs};
  }
  throw new Error(`JSON de CI inválido em "${arquivo}"; esperado objeto {headSha, jobs} ou lista de runs`);
}

/**
 * Executa todas as verificações read-only do portão de merge.
 * @param {OpcoesChecarMerge} opcoes
 * @param {{executarGit?: ExecutorGitTexto, executarGitBin?: ExecutorGitBuffer, consultarCi?: ConsultorCi}} [deps]
 * @returns {RelatorioChecarMerge}
 */
export function checarMerge(opcoes, deps = {}) {
  const executarGit = deps.executarGit ?? executarGitTextoPadrao;
  const executarGitBin = deps.executarGitBin ?? executarGitBufferPadrao;
  const resolved = executarGit(['rev-parse', '--verify', `${opcoes.sha}^{commit}`], opcoes.cwd);
  if (resolved.status !== 0) throw new Error(`SHA recebido "${opcoes.sha}" não encontrado em "${opcoes.cwd}": ${resolved.stderr.trim()}`);
  const shaResolvido = resolved.stdout.trim();
  const mergeTree = conferirMergeTree(opcoes.base, shaResolvido, opcoes.cwd, executarGit);
  const diffCrlf = conferirDiffECrlf(opcoes.base, shaResolvido, opcoes.cwd, executarGit, executarGitBin);
  const rangeDiff = opcoes.rangeBase && opcoes.rangeTip
    ? conferirRangeDiff(opcoes.rangeBase, opcoes.rangeTip, opcoes.base, shaResolvido, opcoes.cwd, executarGit)
    : null;
  const logSuite = opcoes.logSuite ? analisarLogSuite(fs.readFileSync(opcoes.logSuite, 'utf8')) : null;
  let ci = null;
  if (opcoes.ciJson) ci = avaliarRunCi(shaResolvido, lerCiJson(opcoes.ciJson, shaResolvido), opcoes.exigirJobs);
  else if (opcoes.consultarCi) ci = avaliarRunCi(shaResolvido, (deps.consultarCi ?? consultarCiViaGh)(shaResolvido, opcoes.cwd), opcoes.exigirJobs);
  const ok = mergeTree.ok && diffCrlf.ok && (!rangeDiff || rangeDiff.ok) && (!logSuite || logSuite.ok) && (!ci || ci.ok);
  return {ok, sha: opcoes.sha, shaResolvido, base: opcoes.base, mergeTree, diffCrlf, rangeDiff, logSuite, ci};
}

/** @param {RelatorioChecarMerge} relatorio @returns {string} */
export function formatarRelatorioChecarMerge(relatorio) {
  const linhas = [
    `checar-merge: ${relatorio.ok ? 'OK' : 'BLOQUEADO'} (${relatorio.shaResolvido.slice(0, 8)} sobre ${relatorio.base})`,
    `- merge-tree: ${relatorio.mergeTree.status} (reais=${relatorio.mergeTree.conflitosReais.length}, casca=${relatorio.mergeTree.conflitosCasca.length})`,
    `- diff/crlf: ${relatorio.diffCrlf.ok ? 'ok' : 'falhou'} (diffCheck=${relatorio.diffCrlf.diffCheckOk}, crlf=${relatorio.diffCrlf.arquivosComCrlf.length}, arquivos=${relatorio.diffCrlf.arquivosTocados.length})`,
  ];
  if (relatorio.mergeTree.conflitosReais.length) linhas.push(`  conflitos reais: ${relatorio.mergeTree.conflitosReais.join(', ')}`);
  if (relatorio.mergeTree.conflitosCasca.length) linhas.push(`  conflitos casca.html: ${relatorio.mergeTree.conflitosCasca.join(', ')}`);
  if (relatorio.diffCrlf.arquivosComCrlf.length) linhas.push(`  arquivos com CR: ${relatorio.diffCrlf.arquivosComCrlf.join(', ')}`);
  if (relatorio.diffCrlf.diffCheckSaida) linhas.push(`  diff --check: ${relatorio.diffCrlf.diffCheckSaida}`);
  if (relatorio.rangeDiff) {
    const rotulo = relatorio.rangeDiff.ok ? (relatorio.rangeDiff.apenasCasca ? 'apenas-casca' : 'ok') : 'falhou';
    linhas.push(`- range-diff: ${rotulo} (commitsAlterados=${relatorio.rangeDiff.commitsAlterados}, reais=${relatorio.rangeDiff.diferencasReais.join(', ') || 'nenhuma'})`);
  }
  if (relatorio.logSuite) {
    const conts = relatorio.logSuite.contagens.map((c) => `${c.rotulo}=${c.ok}/${c.total}`).join(', ') || 'nenhuma';
    linhas.push(`- log-suite: ${relatorio.logSuite.ok ? 'ok' : 'falhou'} (suiteOk=${relatorio.logSuite.temSuiteOk}, suiteFalhou=${relatorio.logSuite.temSuiteFalhou}, ${conts})`);
  }
  if (relatorio.ci) {
    const extra = relatorio.ci.erro ? ` erro=${relatorio.ci.erro}` : ` naoVerdes=${relatorio.ci.jobsNaoVerdes.join(',') || 'nenhum'} ausentes=${relatorio.ci.jobsAusentes.join(',') || 'nenhum'}`;
    linhas.push(`- ci: ${relatorio.ci.ok ? 'ok' : 'falhou'} (${relatorio.ci.jobsOk}/${relatorio.ci.totalJobs} success)${extra}`);
  }
  return linhas.join('\n');
}

/** @param {string[]} argv */
function main(argv) {
  const opcoes = lerArgumentosChecarMerge(argv);
  const relatorio = checarMerge(opcoes);
  console.log(opcoes.json ? JSON.stringify(relatorio, null, 2) : formatarRelatorioChecarMerge(relatorio));
  if (!relatorio.ok) process.exitCode = 1;
}

const ehPrincipal = process.argv[1] !== undefined
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (ehPrincipal) {
  try {
    main(process.argv.slice(2));
  } catch (erro) {
    console.error(`checar-merge: erro: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  }
}
