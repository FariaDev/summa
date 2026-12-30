// @ts-check
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {
  CASCA_HTML_REL,
  aplicarLote,
  classificarConflitos,
  extrairConflitosMergeTree,
  formatarRelatorioLote,
  lerArgumentosIntegrarLote,
  normalizarCascaSemShim,
  regenerarCascaIdempotente,
  simularLote,
  validarHashCspCasca,
} from '../scripts/integrar-lote.mjs';

const DIR_TESTE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(DIR_TESTE, '../scripts/integrar-lote.mjs');

/** @param {string} corpoJs */
function montarCasca(corpoJs, ocorrencias = 3, hashOverride = '') {
  const bloco = `<script>\n/* Shim da casca embutido (teste) */\n(() => {\n${corpoJs}\n})();\n</script>`;
  const corpo = bloco.slice(bloco.indexOf('>') + 1, bloco.indexOf('</script>'));
  const hash = hashOverride || crypto.createHash('sha256').update(corpo).digest('base64');
  const hashes = Array.from({length: ocorrencias}, () => `'sha256-${hash}'`).join(' ');
  return {
    hash,
    html: `<!doctype html>\n<html><head>\n<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' ${hashes};">\n</head><body>\n${bloco}\n</body></html>\n`,
  };
}

/** @param {string} cwd @param {string[]} args */
function git(cwd, args) {
  const res = spawnSync('git', args, {cwd, encoding: 'utf8'});
  assert.equal(res.status, 0, `git ${args.join(' ')} falhou: ${res.stderr}`);
  return res.stdout.trim();
}

function criarRepoTemp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-integrar-lote-'));
  git(dir, ['init', '-b', 'base']);
  git(dir, ['config', 'user.name', 'Teste']);
  git(dir, ['config', 'user.email', 'teste@local']);
  const tauri = path.join(dir, 'app');
  const scripts = path.join(tauri, 'scripts');
  fs.mkdirSync(scripts, {recursive: true});
  const gerador = `import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const raiz = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const destino = path.join(raiz, 'casca.html');
const fonte = fs.readFileSync(path.join(raiz, 'shim.mjs'), 'utf8').replace(/\\r\\n/g, '\\n');
const bloco = '<script>\\n/* Shim da casca embutido (teste) */\\n(() => {\\n' + fonte.trim() + '\\n})();\\n</script>';
const corpo = bloco.slice(bloco.indexOf('>') + 1, bloco.indexOf('</script>'));
const hashNovo = crypto.createHash('sha256').update(corpo).digest('base64');
let html = fs.readFileSync(destino, 'utf8').replace(/\\r\\n/g, '\\n');
const inicio = html.indexOf('<script>\\n/* Shim');
const fim = html.indexOf('\\n</script>', inicio);
const antigo = html.slice(inicio, fim + 1 + '</script>'.length);
const hashAntigo = crypto.createHash('sha256').update(antigo.slice(antigo.indexOf('>') + 1, antigo.indexOf('</script>'))).digest('base64');
html = html.slice(0, inicio) + bloco + html.slice(fim + 1 + '</script>'.length);
if (hashAntigo !== hashNovo) {
  html = html.split("'sha256-" + hashAntigo + "'").join("'sha256-" + hashNovo + "'");
}
fs.writeFileSync(destino, html);
`;
  fs.writeFileSync(path.join(scripts, 'gerar-shim-casca.mjs'), gerador);
  fs.writeFileSync(path.join(tauri, 'shim.mjs'), 'const a = 1;\n\n\n\n\nconst b = 2;\n');
  fs.writeFileSync(path.join(tauri, 'codigo.txt'), 'linha-1\nlinha-2\n');
  const seed = montarCasca('const seed = 0;', 3).html.replace(
    '<body>\n',
    '<body>\n<header>cabecalho-base</header>\n',
  ).replace(
    '\n</body>',
    '\n<footer>rodape-base</footer>\n</body>',
  );
  fs.writeFileSync(path.join(tauri, 'casca.html'), seed);
  const resGerador = spawnSync(process.execPath, [path.join(scripts, 'gerar-shim-casca.mjs')], {cwd: dir, encoding: 'utf8'});
  assert.equal(resGerador.status, 0, resGerador.stderr);
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'base inicial']);
  return {dir, tauri, scripts};
}

test('lerArgumentosIntegrarLote valida flags, modo e refs', () => {
  const ok = lerArgumentosIntegrarLote(['--base', 'main', '--modo', 'cherry-pick', '--aplicar', '--json', 'abc', 'def']);
  assert.equal(ok.base, 'main');
  assert.equal(ok.modo, 'cherry-pick');
  assert.equal(ok.aplicar, true);
  assert.equal(ok.json, true);
  assert.deepEqual(ok.refs, ['abc', 'def']);
  assert.throws(() => lerArgumentosIntegrarLote([]), /nenhuma ref informada/);
  assert.throws(() => lerArgumentosIntegrarLote(['--modo', 'merge', 'abc']), /esperado "cherry-pick" ou "rebase"/);
  assert.throws(() => lerArgumentosIntegrarLote(['--modo', 'rebase', 'a', 'b']), /esperado exatamente 1/);
  assert.throws(() => lerArgumentosIntegrarLote(['--invalida', 'a']), /flag desconhecida/);
});

test('extrairConflitosMergeTree e classificarConflitos separam casca.html de conflito real', () => {
  const saida = 'deadbeef\napp/casca.html\napp/casca.html\n\nAuto-merging...';
  const conflitos = extrairConflitosMergeTree(saida.replace(/\n/g, '\r\n'));
  assert.deepEqual(conflitos, [CASCA_HTML_REL]);
  assert.deepEqual(classificarConflitos(conflitos), {
    reais: [],
    gerados: [CASCA_HTML_REL],
    somenteCasca: true,
    limpo: false,
  });
  const misto = classificarConflitos([CASCA_HTML_REL, 'app/src/x.mjs']);
  assert.equal(misto.somenteCasca, false);
  assert.deepEqual(misto.reais, ['app/src/x.mjs']);
});

test('validarHashCspCasca confere 3 ocorrencias e suporta CRLF', () => {
  const valida = montarCasca('console.log(1);', 3);
  const resOk = validarHashCspCasca(valida.html.replace(/\n/g, '\r\n'));
  assert.equal(resOk.ok, true);
  assert.equal(resOk.ocorrencias, 3);
  assert.equal(resOk.hash, valida.hash);

  const duas = montarCasca('console.log(1);', 2);
  const resDuas = validarHashCspCasca(duas.html);
  assert.equal(resDuas.ok, false);
  assert.match(resDuas.motivo ?? '', /encontrado 2x; esperado 3x/);

  const errado = montarCasca('console.log(1);', 3, 'HASH_ERRADO');
  assert.equal(validarHashCspCasca(errado.html).ok, false);
});

test('simularLote e aplicarLote resolvem conflito exclusivo de casca.html e regeneram 1x no topo', () => {
  const repo = criarRepoTemp();
  try {
    git(repo.dir, ['checkout', '-b', 'lote-a']);
    fs.writeFileSync(path.join(repo.tauri, 'shim.mjs'), 'const a = 10;\n\n\n\n\nconst b = 2;\n');
    spawnSync(process.execPath, [path.join(repo.scripts, 'gerar-shim-casca.mjs')], {cwd: repo.dir});
    git(repo.dir, ['add', '.']);
    git(repo.dir, ['commit', '-m', 'altera a']);
    const shaA = git(repo.dir, ['rev-parse', 'HEAD']);

    git(repo.dir, ['checkout', 'base']);
    fs.writeFileSync(path.join(repo.tauri, 'shim.mjs'), 'const a = 1;\n\n\n\n\nconst b = 20;\n');
    spawnSync(process.execPath, [path.join(repo.scripts, 'gerar-shim-casca.mjs')], {cwd: repo.dir});
    git(repo.dir, ['add', '.']);
    git(repo.dir, ['commit', '-m', 'altera b']);

    const sim = simularLote([shaA], {base: 'HEAD', cwd: repo.dir});
    assert.equal(sim.temConflitoReal, false);
    assert.equal(sim.temSoCasca, true);
    assert.equal(sim.itens[0].status, 'so-casca-html');
    assert.match(formatarRelatorioLote(sim), /unico conflito e casca\.html/);

    const aplicado = aplicarLote([shaA], {base: 'HEAD', cwd: repo.dir, modo: 'cherry-pick'});
    assert.equal(aplicado.aplicado, true);
    assert.equal(aplicado.casca?.ocorrencias, 3);
    assert.equal(aplicado.casca?.idempotente, true);
    assert.equal(aplicado.mudouCasca, true);

    const shimFinal = fs.readFileSync(path.join(repo.tauri, 'shim.mjs'), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(shimFinal, 'const a = 10;\n\n\n\n\nconst b = 20;\n');
    const cascaFinal = fs.readFileSync(path.join(repo.tauri, 'casca.html'), 'utf8');
    assert.equal(validarHashCspCasca(cascaFinal).ok, true);
    assert.equal(git(repo.dir, ['status', '--porcelain']), '');

    const regen = regenerarCascaIdempotente(repo.dir);
    assert.equal(regen.idempotente, true);
    assert.equal(regen.ocorrencias, 3);
  } finally {
    fs.rmSync(repo.dir, {recursive: true, force: true});
  }
});

test('aplicarLote em modo rebase resolve multiplos conflitos exclusivos de casca.html', () => {
  const repo = criarRepoTemp();
  try {
    git(repo.dir, ['checkout', '-b', 'feat']);
    fs.writeFileSync(path.join(repo.tauri, 'shim.mjs'), 'const a = 10;\n\n\n\n\nconst b = 2;\n');
    spawnSync(process.execPath, [path.join(repo.scripts, 'gerar-shim-casca.mjs')], {cwd: repo.dir});
    git(repo.dir, ['add', '.']);
    git(repo.dir, ['commit', '-m', 'feat 1']);

    fs.writeFileSync(path.join(repo.tauri, 'shim.mjs'), 'const a = 11;\n\n\n\n\nconst b = 2;\n');
    spawnSync(process.execPath, [path.join(repo.scripts, 'gerar-shim-casca.mjs')], {cwd: repo.dir});
    git(repo.dir, ['add', '.']);
    git(repo.dir, ['commit', '-m', 'feat 2']);

    git(repo.dir, ['checkout', 'base']);
    fs.writeFileSync(path.join(repo.tauri, 'shim.mjs'), 'const a = 1;\n\n\n\n\nconst b = 20;\n');
    spawnSync(process.execPath, [path.join(repo.scripts, 'gerar-shim-casca.mjs')], {cwd: repo.dir});
    git(repo.dir, ['add', '.']);
    git(repo.dir, ['commit', '-m', 'base avanca']);

    const aplicado = aplicarLote(['feat'], {base: 'base', cwd: repo.dir, modo: 'rebase'});
    assert.equal(aplicado.aplicado, true);
    assert.equal(aplicado.casca?.ocorrencias, 3);
    assert.equal(fs.readFileSync(path.join(repo.tauri, 'shim.mjs'), 'utf8').replace(/\r\n/g, '\n'), 'const a = 11;\n\n\n\n\nconst b = 20;\n');
    assert.equal(validarHashCspCasca(fs.readFileSync(path.join(repo.tauri, 'casca.html'), 'utf8')).ok, true);
    assert.equal(git(repo.dir, ['status', '--porcelain']), '');
  } finally {
    fs.rmSync(repo.dir, {recursive: true, force: true});
  }
});

test('simularLote e CLI detectam conflito real e abortam sem aplicar', () => {
  const repo = criarRepoTemp();
  try {
    git(repo.dir, ['checkout', '-b', 'conflito']);
    fs.writeFileSync(path.join(repo.tauri, 'codigo.txt'), 'linha-conflito-branch\nlinha-2\n');
    git(repo.dir, ['add', '.']);
    git(repo.dir, ['commit', '-m', 'muda linha-1 na branch']);
    const shaConflito = git(repo.dir, ['rev-parse', 'HEAD']);

    git(repo.dir, ['checkout', 'base']);
    fs.writeFileSync(path.join(repo.tauri, 'codigo.txt'), 'linha-conflito-base\nlinha-2\n');
    git(repo.dir, ['add', '.']);
    git(repo.dir, ['commit', '-m', 'muda linha-1 na base']);

    const cli = spawnSync(process.execPath, [SCRIPT, '--cwd', repo.dir, '--json', shaConflito], {encoding: 'utf8'});
    assert.equal(cli.status, 1);
    const json = JSON.parse(cli.stdout);
    assert.equal(json.temConflitoReal, true);
    assert.deepEqual(json.itens[0].reais, ['app/codigo.txt']);

    const naoAplicado = aplicarLote([shaConflito], {base: 'HEAD', cwd: repo.dir});
    assert.equal(naoAplicado.aplicado, false);
    assert.equal(git(repo.dir, ['status', '--porcelain']), '');
  } finally {
    fs.rmSync(repo.dir, {recursive: true, force: true});
  }
});

test('normalizarCascaSemShim mascara so shim/hash proprio e detecta diferencas reais', () => {
  const a = montarCasca('console.log(1);', 3);
  const b = montarCasca('console.log(2);', 3);
  assert.equal(normalizarCascaSemShim(a.html.replace(/\n/g, '\r\n')), normalizarCascaSemShim(b.html));
  const duasOcorrencias = montarCasca('console.log(2);', 2);
  assert.notEqual(normalizarCascaSemShim(a.html), normalizarCascaSemShim(duasOcorrencias.html));
  const cspExtra = b.html.replace("default-src 'self'", "default-src 'self' https://exemplo.invalid");
  assert.notEqual(normalizarCascaSemShim(a.html), normalizarCascaSemShim(cspExtra));
  assert.equal(normalizarCascaSemShim('<html><body>sem shim</body></html>'), null);
});

test('simularLote e aplicarLote recusam perder mudanca real fora do shim em casca.html', () => {
  const repo = criarRepoTemp();
  try {
    const cascaPath = path.join(repo.tauri, 'casca.html');
    git(repo.dir, ['checkout', '-b', 'feat-footer']);
    fs.writeFileSync(path.join(repo.tauri, 'shim.mjs'), 'const a = 10;\n\n\n\n\nconst b = 2;\n');
    const htmlFeat = fs.readFileSync(cascaPath, 'utf8').replace('rodape-base', 'rodape-feat');
    fs.writeFileSync(cascaPath, htmlFeat);
    assert.equal(spawnSync(process.execPath, [path.join(repo.scripts, 'gerar-shim-casca.mjs')], {cwd: repo.dir}).status, 0);
    git(repo.dir, ['add', '.']);
    git(repo.dir, ['commit', '-m', 'muda shim e rodape']);
    const shaFeat = git(repo.dir, ['rev-parse', 'HEAD']);

    git(repo.dir, ['checkout', 'base']);
    fs.writeFileSync(path.join(repo.tauri, 'shim.mjs'), 'const a = 1;\n\n\n\n\nconst b = 20;\n');
    const htmlBase = fs.readFileSync(cascaPath, 'utf8').replace('cabecalho-base', 'cabecalho-base-novo');
    fs.writeFileSync(cascaPath, htmlBase);
    assert.equal(spawnSync(process.execPath, [path.join(repo.scripts, 'gerar-shim-casca.mjs')], {cwd: repo.dir}).status, 0);
    git(repo.dir, ['add', '.']);
    git(repo.dir, ['commit', '-m', 'muda shim e cabecalho']);

    const sim = simularLote([shaFeat], {base: 'HEAD', cwd: repo.dir});
    assert.equal(sim.temConflitoReal, true);
    assert.equal(sim.temSoCasca, false);
    assert.deepEqual(sim.itens[0].reais, [CASCA_HTML_REL]);

    const res = aplicarLote([shaFeat], {base: 'HEAD', cwd: repo.dir, modo: 'cherry-pick'});
    assert.equal(res.aplicado, false);
    assert.equal(git(repo.dir, ['status', '--porcelain']), '');
  } finally {
    fs.rmSync(repo.dir, {recursive: true, force: true});
  }
});

test('aplicarLote preserva HTML novo da base quando branch alterou apenas o shim', () => {
  const repo = criarRepoTemp();
  try {
    const cascaPath = path.join(repo.tauri, 'casca.html');
    git(repo.dir, ['checkout', '-b', 'so-shim']);
    fs.writeFileSync(path.join(repo.tauri, 'shim.mjs'), 'const a = 10;\n\n\n\n\nconst b = 2;\n');
    assert.equal(spawnSync(process.execPath, [path.join(repo.scripts, 'gerar-shim-casca.mjs')], {cwd: repo.dir}).status, 0);
    git(repo.dir, ['add', '.']);
    git(repo.dir, ['commit', '-m', 'muda apenas shim']);
    const shaShim = git(repo.dir, ['rev-parse', 'HEAD']);

    git(repo.dir, ['checkout', 'base']);
    fs.writeFileSync(path.join(repo.tauri, 'shim.mjs'), 'const a = 1;\n\n\n\n\nconst b = 20;\n');
    const htmlBase = fs.readFileSync(cascaPath, 'utf8').replace('cabecalho-base', 'cabecalho-base-novo');
    fs.writeFileSync(cascaPath, htmlBase);
    assert.equal(spawnSync(process.execPath, [path.join(repo.scripts, 'gerar-shim-casca.mjs')], {cwd: repo.dir}).status, 0);
    git(repo.dir, ['add', '.']);
    git(repo.dir, ['commit', '-m', 'muda shim e cabecalho na base']);

    const aplicado = aplicarLote([shaShim], {base: 'HEAD', cwd: repo.dir, modo: 'cherry-pick'});
    assert.equal(aplicado.aplicado, true);
    const cascaFinal = fs.readFileSync(cascaPath, 'utf8');
    assert.match(cascaFinal, /cabecalho-base-novo/);
    assert.equal(fs.readFileSync(path.join(repo.tauri, 'shim.mjs'), 'utf8').replace(/\r\n/g, '\n'), 'const a = 10;\n\n\n\n\nconst b = 20;\n');
    assert.equal(validarHashCspCasca(cascaFinal).ok, true);
  } finally {
    fs.rmSync(repo.dir, {recursive: true, force: true});
  }
});

test('aplicarLote em rebase aborta se commit intermediario mexeu fora do shim mesmo com topo igual', () => {
  const repo = criarRepoTemp();
  try {
    const cascaPath = path.join(repo.tauri, 'casca.html');
    git(repo.dir, ['checkout', '-b', 'feat-revert']);
    fs.writeFileSync(path.join(repo.tauri, 'shim.mjs'), 'const a = 10;\n\n\n\n\nconst b = 2;\n');
    fs.writeFileSync(cascaPath, fs.readFileSync(cascaPath, 'utf8').replace('rodape-base', 'rodape-temp'));
    assert.equal(spawnSync(process.execPath, [path.join(repo.scripts, 'gerar-shim-casca.mjs')], {cwd: repo.dir}).status, 0);
    git(repo.dir, ['add', '.']);
    git(repo.dir, ['commit', '-m', 'altera rodape e shim']);

    fs.writeFileSync(cascaPath, fs.readFileSync(cascaPath, 'utf8').replace('rodape-temp', 'rodape-base'));
    git(repo.dir, ['add', '.']);
    git(repo.dir, ['commit', '-m', 'reverte rodape']);

    git(repo.dir, ['checkout', 'base']);
    fs.writeFileSync(path.join(repo.tauri, 'shim.mjs'), 'const a = 1;\n\n\n\n\nconst b = 20;\n');
    assert.equal(spawnSync(process.execPath, [path.join(repo.scripts, 'gerar-shim-casca.mjs')], {cwd: repo.dir}).status, 0);
    git(repo.dir, ['add', '.']);
    git(repo.dir, ['commit', '-m', 'muda shim na base']);

    assert.throws(
      () => aplicarLote(['feat-revert'], {base: 'base', cwd: repo.dir, modo: 'rebase'}),
      /alteração fora do bloco gerado do shim\/CSP/,
    );
    assert.equal(git(repo.dir, ['status', '--porcelain']), '');
  } finally {
    fs.rmSync(repo.dir, {recursive: true, force: true});
  }
});

test('aplicarLote em modo cherry-pick pula commit vazio ja aplicado na base', () => {
  const repo = criarRepoTemp();
  try {
    git(repo.dir, ['checkout', '-b', 'ja-aplicado']);
    fs.writeFileSync(path.join(repo.tauri, 'codigo.txt'), 'linha-1\nlinha-2\nlinha-nova\n');
    git(repo.dir, ['add', '.']);
    git(repo.dir, ['commit', '-m', 'adiciona linha-nova']);
    const shaDuplicado = git(repo.dir, ['rev-parse', 'HEAD']);

    git(repo.dir, ['checkout', 'base']);
    fs.writeFileSync(path.join(repo.tauri, 'codigo.txt'), 'linha-1\nlinha-2\nlinha-nova\n');
    git(repo.dir, ['add', '.']);
    git(repo.dir, ['commit', '-m', 'mesmo patch ja na base']);
    const headAntes = git(repo.dir, ['rev-parse', 'HEAD']);

    const aplicado = aplicarLote([shaDuplicado], {base: 'HEAD', cwd: repo.dir, modo: 'cherry-pick'});
    assert.equal(aplicado.aplicado, true);
    assert.equal(aplicado.mudouCasca, false);
    assert.equal(git(repo.dir, ['rev-parse', 'HEAD']), headAntes);
    assert.equal(git(repo.dir, ['status', '--porcelain']), '');
  } finally {
    fs.rmSync(repo.dir, {recursive: true, force: true});
  }
});
