// @ts-check
/* Testes do scanner release da §6: fixtures sintéticas em pasta temporária,
   sempre pela CLI real. O scan não usa fronteira porque o compilador pode
   concatenar literais otimizadas; as saídas nomeiam token/origem, nunca o
   caminho pessoal da fixture. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const DAQUI = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(DAQUI, '..', 'scripts', 'verificar-release-sem-harness.mjs');

/** @typedef {{raiz: string, binario: string, dist: string}} FixtureScanner */

/** @param {string | Buffer} conteudoBinario @param {{nome?: string, conteudo?: string | Buffer}[]} arquivosDist @returns {FixtureScanner} */
function criarFixture(conteudoBinario, arquivosDist = [{nome: 'assets/app.js', conteudo: 'conteudo limpo do frontend'}]) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-release-'));
  const binario = path.join(raiz, 'executavel-sintetico');
  const dist = path.join(raiz, 'dist');
  fs.mkdirSync(dist, {recursive: true});
  fs.writeFileSync(binario, conteudoBinario);
  for (const arquivo of arquivosDist) {
    const destino = path.join(dist, arquivo.nome ?? 'assets/app.js');
    fs.mkdirSync(path.dirname(destino), {recursive: true});
    fs.writeFileSync(destino, arquivo.conteudo ?? 'conteudo limpo do frontend');
  }
  return {raiz, binario, dist};
}

/** @param {FixtureScanner} fixture @param {string[]} [extras] */
function rodarScanner(fixture, extras = []) {
  return spawnSync(process.execPath, [SCRIPT, '--binario', fixture.binario, '--dist', fixture.dist, ...extras], {encoding: 'utf8'});
}

/** @param {FixtureScanner} fixture */
function limpar(fixture) {
  fs.rmSync(fixture.raiz, {recursive: true, force: true});
}

test('binário e dist limpos passam; SUMMA_NATIVO_CASCA_DIR sozinha é aceita', () => {
  const fixture = criarFixture('bytes de producao\0SUMMA_NATIVO_CASCA_DIR\0fim');
  try {
    const res = rodarScanner(fixture);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /release sem harness: binario limpo; dist limpo/);
    assert.equal(res.stderr, '');
  } finally {
    limpar(fixture);
  }
});

test('cada categoria de token proibido no binário reprova com origem e token', () => {
  const casos = [
    ['env SUMMA_NATIVO proibida', 'SUMMA_NATIVO_SEM_REDE'],
    ['env de regressão removida', 'SUMMA_NATIVO_CASCA_ZEN_FAKE_URL'],
    ['símbolo de comando/plugin', 'casca_lado_prova'],
    ['modo inequívoco', 'xournale2e'],
    ['env SUMMA_TESTE confinada a cfg(test)', 'SUMMA_TESTE_COFRE_REAL'],
  ];
  for (const [rotulo, token] of casos) {
    const fixture = criarFixture(`aaa\0${token}\0zzz`);
    try {
      const res = rodarScanner(fixture);
      assert.equal(res.status, 1, `${rotulo}: ${res.stdout}`);
      assert.match(res.stderr, /ErroVerificarReleaseSemHarness/);
      assert.match(res.stderr, new RegExp(`binario: ${token.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&')}`));
      assert.ok(!res.stderr.includes(fixture.raiz), 'erro não pode vazar caminho pessoal/absoluto');
    } finally {
      limpar(fixture);
    }
  }
});

test('tokens contíguos sem NUL nem fronteira reprovam', () => {
  const fixture = criarFixture('SUMMA_NATIVO_CASCA_ESCOLHASUMMA_NATIVO_RELOGIO_PROVA');
  try {
    const res = rodarScanner(fixture);
    assert.equal(res.status, 1);
    assert.match(res.stderr, /SUMMA_NATIVO_CASCA_ESCOLHA/);
    assert.match(res.stderr, /SUMMA_NATIVO_RELOGIO_PROVA/);
  } finally {
    limpar(fixture);
  }
});

test('base SUMMA_NATIVO_CASCA exata ou colada com a exceção reprova pela contagem sobreposta', () => {
  for (const conteudo of ['xxSUMMA_NATIVO_CASCAyy', 'SUMMA_NATIVO_CASCASUMMA_NATIVO_CASCA_DIR']) {
    const fixture = criarFixture(conteudo);
    try {
      const res = rodarScanner(fixture);
      assert.equal(res.status, 1, conteudo);
      assert.match(res.stderr, /SUMMA_NATIVO_CASCA fora de SUMMA_NATIVO_CASCA_DIR/);
    } finally {
      limpar(fixture);
    }
  }
});

test('símbolo e modo no conteúdo plaintext do dist reprovam; env em comentário do frontend não entra no scan', () => {
  const fixture = criarFixture('binario limpo', [
    {nome: 'assets/app.js', conteudo: 'comentario SUMMA_NATIVO_RELOGIO_PROVA documental; casca_storage_prova'},
  ]);
  try {
    const res = rodarScanner(fixture);
    assert.equal(res.status, 1);
    assert.match(res.stderr, /dist\/assets\/app\.js: casca_storage_prova/);
    assert.ok(!res.stderr.includes('dist/assets/app.js: SUMMA_NATIVO_RELOGIO_PROVA'), 'envs são scan do executável, não do frontend');
  } finally {
    limpar(fixture);
  }

  const fixtureModo = criarFixture('binario limpo', [{nome: 'assets/app.js', conteudo: 'pdfescala'}]);
  try {
    const res = rodarScanner(fixtureModo);
    assert.equal(res.status, 1);
    assert.match(res.stderr, /dist\/assets\/app\.js: pdfescala/);
  } finally {
    limpar(fixtureModo);
  }
});

test('token proibido no caminho relativo do dist reprova mesmo com conteúdo limpo', () => {
  const fixture = criarFixture('binario limpo', [{nome: 'assets/relogio-prova-chunk.js', conteudo: 'sem token no conteudo'}]);
  try {
    const res = rodarScanner(fixture);
    assert.equal(res.status, 1);
    assert.match(res.stderr, /dist\/assets\/relogio-prova-chunk\.js: relogio-prova/);
  } finally {
    limpar(fixture);
  }
});

test('falta de --binario/--dist produz erro nomeado com recebido e esperado', () => {
  const fixture = criarFixture('binario limpo');
  try {
    for (const args of [[], ['--binario', fixture.binario], ['--dist', fixture.dist]]) {
      const res = spawnSync(process.execPath, [SCRIPT, ...args], {encoding: 'utf8'});
      assert.equal(res.status, 1, args.join(' '));
      assert.match(res.stderr, /ErroVerificarReleaseSemHarness/);
      assert.match(res.stderr, /argumentos incompletos/);
      assert.match(res.stderr, /recebido binario=(presente|ausente), dist=(presente|ausente)/);
      assert.match(res.stderr, /esperado --binario <executavel> --dist <pasta-dist>/);
    }
  } finally {
    limpar(fixture);
  }
});
