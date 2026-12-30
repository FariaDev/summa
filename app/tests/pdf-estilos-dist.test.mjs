// @ts-check
/* Fatia pdf-estilos-dist: as sete folhas de material ligadas com
   `vite-ignore` em casca.html precisam existir no dist no mesmo caminho que
   a página usa. Aqui: o verificador puro sobre dist sintético (referência
   faltando reprova, dist sem casca.html também), a mensagem de arquivo
   faltando no coletor do plugin (recebido e esperado) e o build Vite real
   em pasta temporária, limpa no fim, provando o conserto sem depender de
   um dist antigo no disco. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  coletarFolhasViteIgnore,
  extrairLinksViteIgnore,
  resolverCaminhoLocal,
  verificarDist,
  verificarReferenciasDist,
} from '../scripts/referencias-dist.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const VITE_BIN = path.join(RAIZ, 'node_modules', 'vite', 'bin', 'vite.js');
const VERIFICADOR = path.join(RAIZ, 'scripts', 'referencias-dist.mjs');

const SETE_FOLHAS = [
  'casca-real/src/materials/pdf-template.css',
  'casca-real/src/materials/pdf-models.css',
  'casca-real/src/materials/pdf-model-lista.css',
  'casca-real/src/materials/pdf-model-apostila.css',
  'casca-real/src/materials/pdf-model-resumo.css',
  'casca-real/src/materials/pdf-model-simulado.css',
  'casca-real/src/materials/pdf-model-formulario.css',
];

/** @param {Record<string, string>} arquivos */
function criarDistSintetico(arquivos) {
  const dir = mkdtempSync(path.join(tmpdir(), 'referencias-dist-sintetico-'));
  for (const [relativo, conteudo] of Object.entries(arquivos)) {
    const abs = path.join(dir, ...relativo.split('/'));
    mkdirSync(path.dirname(abs), {recursive: true});
    writeFileSync(abs, conteudo);
  }
  return dir;
}

test('referencias-dist: verificador puro reprova url()/@import faltando em folha alcançada e aponta origem/esperado', () => {
  const resultado = verificarReferenciasDist({
    'casca.html': [
      '<link rel="stylesheet" href="./assets/a.css">',
      '<script type="module" src="./assets/a.js"></script>',
      '<img src="./img/logo.png">',
    ].join('\n'),
    'assets/a.css': '@import "./b.css";\n.x{background:url("../fonts/sumiu.woff2")}\n',
    'assets/b.css': 'body{background:url(./ok.png)}\n',
    'assets/a.js': 'console.log(1);\n',
    'img/logo.png': '',
    'assets/ok.png': '',
  });
  assert.equal(resultado.ok, false);
  assert.deepEqual(resultado.faltando.map((f) => [f.origem, f.referencia, f.esperado]), [
    ['assets/a.css', '../fonts/sumiu.woff2', 'fonts/sumiu.woff2'],
  ]);
  assert.ok(resultado.verificadas.includes('assets/b.css'));
  assert.ok(resultado.verificadas.includes('fonts/sumiu.woff2'));
});

test('referencias-dist: verificador puro aprova dist completo e reprova dist sem casca.html', () => {
  const completo = verificarReferenciasDist({
    'casca.html': '<link rel="stylesheet" href="./a.css"><script src="./a.js"></script>',
    'a.css': '@font-face{src:url("fonts/f.woff2")}',
    'fonts/f.woff2': '',
    'a.js': '',
  });
  assert.equal(completo.ok, true, JSON.stringify(completo.faltando));
  const semEntrada = verificarReferenciasDist({'a.js': ''});
  assert.equal(semEntrada.ok, false);
  assert.equal(semEntrada.faltando[0].esperado, 'casca.html em dist');
});

test('referencias-dist: CLI reprova dist sintético com referência faltando e dist ausente (não passa em silêncio)', () => {
  const dir = criarDistSintetico({
    'casca.html': '<link rel="stylesheet" href="./casca-real/src/materials/pdf-template.css">',
    'casca-real/src/materials/pdf-template.css': '.x{background:url("../faltou.png")}\n',
  });
  try {
    const r = spawnSync(process.execPath, [VERIFICADOR, dir], {encoding: 'utf8'});
    assert.equal(r.status, 1);
    assert.match(r.stderr, /pdf-template\.css -> \.\.\/faltou\.png/);
    assert.match(r.stderr, /esperado casca-real\/src\/faltou\.png/);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
  const ausente = spawnSync(process.execPath, [VERIFICADOR, path.join(tmpdir(), 'dist-que-nao-existe-pdf-estilos')], {encoding: 'utf8'});
  assert.equal(ausente.status, 1);
  assert.match(ausente.stderr, /dist ausente/);
});

test('referencias-dist: coletor lê os links vite-ignore de casca.html e falha nomeando recebido e esperado se o arquivo sumir', () => {
  const links = extrairLinksViteIgnore(readFileSync(path.join(RAIZ, 'casca.html'), 'utf8'));
  assert.deepEqual(links, SETE_FOLHAS.map((rel) => `./${rel}`));
  const dir = mkdtempSync(path.join(tmpdir(), 'referencias-dist-coletor-'));
  try {
    writeFileSync(path.join(dir, 'casca.html'), '<link rel="stylesheet" href="./falta.css" vite-ignore>');
    assert.throws(
      () => coletarFolhasViteIgnore(dir),
      (erro) => /recebido "\.\/falta\.css"/.test(erro.message) && /esperado .*falta\.css/.test(erro.message),
    );
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('referencias-dist: build Vite em pasta temporária leva as sete folhas e o verificador passa no dist novo', () => {
  assert.ok(existsSync(VITE_BIN), `vite ausente em ${VITE_BIN}; esperado node_modules do porte`);
  const temp = mkdtempSync(path.join(tmpdir(), 'pdf-estilos-dist-build-'));
  const saida = path.join(temp, 'dist');
  try {
    const build = spawnSync(process.execPath, [VITE_BIN, 'build', '--outDir', saida, '--emptyOutDir'], {
      cwd: RAIZ,
      encoding: 'utf8',
      timeout: 180000,
      env: {...process.env, CI: '1'},
    });
    assert.equal(build.status, 0, `vite build falhou:\n${build.stdout}\n${build.stderr}`);
    for (const relativo of SETE_FOLHAS) {
      assert.ok(existsSync(path.join(saida, ...relativo.split('/'))), `faltou ${relativo} em ${saida}`);
    }
    const resultado = verificarDist(saida);
    assert.equal(resultado.ok, true, JSON.stringify(resultado.faltando));
    assert.ok(resultado.verificadas.includes('casca-real/src/materials/pdf-template.css'));
    assert.ok(resultado.verificadas.includes('casca-real/src/materials/pdf-model-formulario.css'));
  } finally {
    rmSync(temp, {recursive: true, force: true});
  }
});

test('referencias-dist: resolver local ignora externa/data/hash e normaliza relativo', () => {
  assert.equal(resolverCaminhoLocal('https://exemplo/x.css', ''), null);
  assert.equal(resolverCaminhoLocal('data:text/css,body{}', ''), null);
  assert.equal(resolverCaminhoLocal('#chat', ''), null);
  assert.equal(resolverCaminhoLocal('./casca-real/src/materials/../materials/pdf-models.css', ''), 'casca-real/src/materials/pdf-models.css');
});
