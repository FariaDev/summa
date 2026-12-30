// @ts-check
/* Comparador de capturas (scripts/comparar-capturas.mjs) sobre as
   fixtures determinísticas de fixtures-capturas/: iguais = 0%,
   diferença conhecida = 4% com bbox exata, tamanho diferente = erro
   nomeado. Roda nos três SOs (sem binário nativo além do Node). */

import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {describe, it} from 'node:test';
import {fileURLToPath} from 'node:url';
import {PNG} from 'pngjs';

const DIR_TAURI = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURES = join(DIR_TAURI, 'fixtures-capturas');
const SCRIPT = join(DIR_TAURI, 'scripts', 'comparar-capturas.mjs');
const GERADOR = join(DIR_TAURI, 'scripts', 'gerar-fixtures-capturas.mjs');
const METADADO_FIXTURE = join(FIXTURES, 'estado-fixture-ci.json');
const HASH_BOM = 'a'.repeat(64);

/**
 * Roda o comparador pelo caminho público (processo Node filho), com um
 * metadado de par válido por padrão; `comEstado: false` testa a recusa.
 * @param {string[]} args @param {{comEstado?: boolean}} [opcoes]
 * @returns {{status: number|null, stdout: string, stderr: string}}
 */
function rodarComparador(args, {comEstado = true} = {}) {
  if (!comEstado || args.includes('--estado')) {
    const filho = spawnSync(process.execPath, [SCRIPT, ...args], {encoding: 'utf8'});
    return {status: filho.status, stdout: filho.stdout ?? '', stderr: filho.stderr ?? ''};
  }
  const base = mkdtempSync(join(tmpdir(), 'summa-estado-capturas-'));
  try {
    const estado = join(base, 'estado.json');
    writeFileSync(estado, JSON.stringify({
      estado: 'plano-congelado', hashDeclarado: HASH_BOM, hashFiel: HASH_BOM, hashPorte: HASH_BOM, valido: true,
    }));
    const filho = spawnSync(process.execPath, [SCRIPT, ...args, '--estado', estado], {encoding: 'utf8'});
    return {status: filho.status, stdout: filho.stdout ?? '', stderr: filho.stderr ?? ''};
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

/** @param {string} caminho @returns {InstanceType<typeof PNG>} */
function lerPngDe(caminho) {
  return PNG.sync.read(readFileSync(caminho));
}

/**
 * Monta pastas fiel/porte temporárias a partir das fixtures planas.
 * @returns {{fiel: string, porte: string, limpar: () => void}}
 */
function montarPastasTeste() {
  const base = mkdtempSync(join(tmpdir(), 'summa-capturas-'));
  const fiel = join(base, 'fiel');
  const porte = join(base, 'porte');
  mkdirSync(fiel);
  mkdirSync(porte);
  copyFileSync(join(FIXTURES, 'iguais-a.png'), join(fiel, 'claro.png'));
  copyFileSync(join(FIXTURES, 'iguais-b.png'), join(porte, 'claro.png'));
  copyFileSync(join(FIXTURES, 'dif-a.png'), join(fiel, 'escuro.png'));
  copyFileSync(join(FIXTURES, 'dif-b.png'), join(porte, 'escuro.png'));
  return {fiel, porte, limpar: () => rmSync(base, {recursive: true, force: true})};
}

describe('comparar-capturas: fixtures determinísticas', () => {
  it('iguais: 0 diferentes, 0%, sem bbox', () => {
    const r = rodarComparador([
      join(FIXTURES, 'iguais-a.png'), join(FIXTURES, 'iguais-b.png'), '--json',
    ]);
    assert.equal(r.status, 0, r.stderr);
    const saida = JSON.parse(r.stdout);
    assert.equal(saida.total, 100);
    assert.equal(saida.diferentes, 0);
    assert.equal(saida.percentual, 0);
    assert.equal(saida.bbox, null);
  });

  it('diferença conhecida: 4 de 100 (4%) com bbox 3,2..4,3', () => {
    const r = rodarComparador([
      join(FIXTURES, 'dif-a.png'), join(FIXTURES, 'dif-b.png'), '--json',
    ]);
    assert.equal(r.status, 0, r.stderr);
    const saida = JSON.parse(r.stdout);
    assert.equal(saida.diferentes, 4);
    assert.equal(saida.percentual, 4);
    assert.deepEqual(saida.bbox, {x0: 3, y0: 2, x1: 4, y1: 3, largura: 2, altura: 2});
  });

  it('tamanho diferente: saída 1 com ERRO_TAMANHOS_DIFERENTES nomeando os dois tamanhos', () => {
    const r = rodarComparador([
      join(FIXTURES, 'dif-a.png'), join(FIXTURES, 'tamanho-menor.png'),
    ]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /ERRO_TAMANHOS_DIFERENTES/);
    assert.match(r.stderr, /10x10/);
    assert.match(r.stderr, /5x5/);
  });

  it('pastas fiel×porte: casa por nome e totaliza 4 de 200 (2%)', () => {
    const {fiel, porte, limpar} = montarPastasTeste();
    try {
      const r = rodarComparador([fiel, porte, '--json']);
      assert.equal(r.status, 0, r.stderr);
      const saida = JSON.parse(r.stdout);
      assert.equal(saida.modo, 'pastas');
      assert.equal(saida.pares.length, 2);
      assert.equal(saida.totalDiferentes, 4);
      assert.equal(saida.totalPixels, 200);
      assert.equal(saida.percentualTotal, 2);
    } finally {
      limpar();
    }
  });

  it('pasta com PNG sem par: ERRO_ARQUIVO_SEM_PAR nomeando o arquivo', () => {
    const {fiel, porte, limpar} = montarPastasTeste();
    try {
      copyFileSync(join(FIXTURES, 'dif-a.png'), join(fiel, 'so-fiel.png'));
      const r = rodarComparador([fiel, porte]);
      assert.equal(r.status, 1);
      assert.match(r.stderr, /ERRO_ARQUIVO_SEM_PAR/);
      assert.match(r.stderr, /so-fiel\.png/);
    } finally {
      limpar();
    }
  });

  it('heatmap opcional: PNG do tamanho da entrada com vermelho no bloco diferente', () => {
    const base = mkdtempSync(join(tmpdir(), 'summa-heatmap-'));
    try {
      const destino = join(base, 'heatmap.png');
      const r = rodarComparador([
        join(FIXTURES, 'dif-a.png'), join(FIXTURES, 'dif-b.png'), '--heatmap', destino,
      ]);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(existsSync(destino), true);
      const img = lerPngDe(destino);
      assert.equal(img.width, 10);
      assert.equal(img.height, 10);
      const posBloco = (2 * 10 + 3) * 4;
      assert.deepEqual([...img.data.subarray(posBloco, posBloco + 3)], [255, 0, 0]);
      const posFundo = (9 * 10 + 9) * 4;
      assert.notDeepEqual([...img.data.subarray(posFundo, posFundo + 3)], [255, 0, 0]);
    } finally {
      rmSync(base, {recursive: true, force: true});
    }
  });

  it('--limiar fora de 0..1: ERRO_USO', () => {
    const r = rodarComparador([
      join(FIXTURES, 'iguais-a.png'), join(FIXTURES, 'iguais-b.png'), '--limiar', '2',
    ]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /ERRO_USO/);
  });

  it('metadado do estado travado válido: relatório imprime estado e hash', () => {
    const r = rodarComparador([
      join(FIXTURES, 'iguais-a.png'), join(FIXTURES, 'iguais-b.png'),
    ]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^estado: plano-congelado$/m);
    assert.ok(r.stdout.includes(`hashEstado: ${HASH_BOM}`), 'relatório imprime o hash do estado');
    assert.ok(r.stdout.includes(`hashFiel: ${HASH_BOM}`));
    assert.ok(r.stdout.includes(`hashPorte: ${HASH_BOM}`));
  });

  it('sem metadado do estado travado recusa e FALHA sem gerar saída', () => {
    const base = mkdtempSync(join(tmpdir(), 'summa-sem-estado-'));
    try {
      const heatmap = join(base, 'heatmap.png');
      const r = rodarComparador([
        join(FIXTURES, 'iguais-a.png'), join(FIXTURES, 'iguais-b.png'), '--heatmap', heatmap,
      ], {comEstado: false});
      assert.equal(r.status, 1);
      assert.match(r.stderr, /ERRO_ESTADO_TRAVADO/);
      assert.equal(r.stdout, '');
      assert.equal(existsSync(heatmap), false);
    } finally {
      rmSync(base, {recursive: true, force: true});
    }
  });

  it('par com hash diferente FALHA nomeando os dois hashes e sem gerar RESULTADO', () => {
    const base = mkdtempSync(join(tmpdir(), 'summa-estado-ruim-'));
    try {
      const estado = join(base, 'estado.json');
      const heatmap = join(base, 'heatmap.png');
      const hashRuim = 'b'.repeat(64);
      writeFileSync(estado, JSON.stringify({
        estado: 'plano-congelado', hashDeclarado: HASH_BOM, hashFiel: HASH_BOM, hashPorte: hashRuim, valido: false,
      }));
      const r = rodarComparador([
        join(FIXTURES, 'iguais-a.png'), join(FIXTURES, 'iguais-b.png'), '--heatmap', heatmap, '--estado', estado,
      ], {comEstado: false});
      assert.equal(r.status, 1);
      assert.match(r.stderr, /ERRO_ESTADO_TRAVADO/);
      assert.ok(r.stderr.includes(HASH_BOM), 'stderr nomeia o hash declarado');
      assert.ok(r.stderr.includes(hashRuim), 'stderr nomeia o hash divergente');
      assert.equal(r.stdout, '');
      assert.equal(existsSync(heatmap), false);
    } finally {
      rmSync(base, {recursive: true, force: true});
    }
  });

  it('fixture CI: metadado marcado origem fixture-ci sustenta a comparação das fixtures', () => {
    const r = rodarComparador([
      join(FIXTURES, 'iguais-a.png'), join(FIXTURES, 'iguais-b.png'), '--estado', METADADO_FIXTURE, '--json',
    ], {comEstado: false});
    assert.equal(r.status, 0, r.stderr);
    const saida = JSON.parse(r.stdout);
    assert.equal(saida.origem, 'fixture-ci');
    assert.equal(saida.estado, 'mesa-limpa');
    assert.equal(saida.diferentes, 0);
  });

  it('fixture CI: metadado fixture-ci recusado para imagens fora de fixtures-capturas (inclusive link para elas)', () => {
    const base = mkdtempSync(join(tmpdir(), 'summa-fixture-fora-'));
    try {
      const a = join(base, 'captura-a.png');
      const b = join(base, 'captura-b.png');
      copyFileSync(join(FIXTURES, 'iguais-a.png'), a);
      copyFileSync(join(FIXTURES, 'iguais-b.png'), b);
      const r = rodarComparador([a, b, '--estado', METADADO_FIXTURE], {comEstado: false});
      assert.equal(r.status, 1, r.stdout);
      assert.match(r.stderr, /ERRO_ESTADO_TRAVADO: origem="fixture-ci"/);
      const misto = rodarComparador([join(FIXTURES, 'iguais-a.png'), b, '--estado', METADADO_FIXTURE], {comEstado: false});
      assert.equal(misto.status, 1, misto.stdout);
      assert.match(misto.stderr, /par fixture-ci não compara capturas reais/);
    } finally {
      rmSync(base, {recursive: true, force: true});
    }
  });

  it('fixture CI: remover o metadado continua falhando com ERRO_ESTADO_TRAVADO', () => {
    const base = mkdtempSync(join(tmpdir(), 'summa-fixture-sem-estado-'));
    try {
      const estado = join(base, 'estado-fixture-ci.json');
      copyFileSync(METADADO_FIXTURE, estado);
      const heatmap = join(base, 'heatmap.png');
      const com = rodarComparador([
        join(FIXTURES, 'iguais-a.png'), join(FIXTURES, 'iguais-b.png'), '--heatmap', heatmap, '--estado', estado,
      ], {comEstado: false});
      assert.equal(com.status, 0, com.stderr);
      assert.equal(existsSync(heatmap), true);
      rmSync(estado);
      const heatmapSem = join(base, 'heatmap-sem.png');
      const sem = rodarComparador([
        join(FIXTURES, 'iguais-a.png'), join(FIXTURES, 'iguais-b.png'), '--heatmap', heatmapSem, '--estado', estado,
      ], {comEstado: false});
      assert.equal(sem.status, 1);
      assert.match(sem.stderr, /ERRO_ESTADO_TRAVADO/);
      assert.equal(sem.stdout, '');
      assert.equal(existsSync(heatmapSem), false);
      const semArg = rodarComparador([
        join(FIXTURES, 'iguais-a.png'), join(FIXTURES, 'iguais-b.png'),
      ], {comEstado: false});
      assert.equal(semArg.status, 1);
      assert.match(semArg.stderr, /ERRO_ESTADO_TRAVADO/);
    } finally {
      rmSync(base, {recursive: true, force: true});
    }
  });

  it('fixture CI: hash divergente no metadado marcado fixture continua falhando', () => {
    const base = mkdtempSync(join(tmpdir(), 'summa-fixture-hash-ruim-'));
    try {
      const estado = join(base, 'estado-fixture-ci.json');
      const meta = JSON.parse(readFileSync(METADADO_FIXTURE, 'utf8'));
      meta.hashPorte = 'b'.repeat(64);
      meta.valido = false;
      writeFileSync(estado, JSON.stringify(meta));
      const r = rodarComparador([
        join(FIXTURES, 'iguais-a.png'), join(FIXTURES, 'iguais-b.png'), '--estado', estado,
      ], {comEstado: false});
      assert.equal(r.status, 1);
      assert.match(r.stderr, /ERRO_ESTADO_TRAVADO/);
      assert.ok(r.stderr.includes(meta.hashDeclarado), 'stderr nomeia o hash declarado');
      assert.ok(r.stderr.includes(meta.hashPorte), 'stderr nomeia o hash divergente');
      assert.equal(r.stdout, '');
    } finally {
      rmSync(base, {recursive: true, force: true});
    }
  });

  it('gerador: regenera em pasta temporária os mesmos pixels das fixtures do repo', () => {
    const base = mkdtempSync(join(tmpdir(), 'summa-gerador-'));
    try {
      const filho = spawnSync(process.execPath, [GERADOR, base], {encoding: 'utf8'});
      assert.equal(filho.status, 0, filho.stderr ?? '');
      const nomes = ['iguais-a.png', 'iguais-b.png', 'dif-a.png', 'dif-b.png', 'tamanho-menor.png'];
      for (const nome of nomes) {
        const esperado = lerPngDe(join(FIXTURES, nome));
        const gerado = lerPngDe(join(base, nome));
        assert.equal(gerado.width, esperado.width, nome);
        assert.equal(gerado.height, esperado.height, nome);
        assert.deepEqual([...gerado.data], [...esperado.data], nome);
      }
    } finally {
      rmSync(base, {recursive: true, force: true});
    }
  });
});
