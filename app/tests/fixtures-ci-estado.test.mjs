// @ts-check
/* Fixtures PNG da CI: o metadado é marcado como origem fixture-ci e carrega
   o hash calculado pelo módulo travado para o preset mesa-limpa no instante
   congelado. Par marcado fixture nunca sustenta paridade: o validador do
   metadado do par e o comparador estrutural (que gera relatório para [x])
   recusam origem fixture-ci; o gerador reproduz o arquivo versionado. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from '../scripts/semente-estado-travado.mjs';
import {validarMetadadoPar} from '../scripts/estado-par-captura.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FIXTURES = path.join(RAIZ_TAURI, 'fixtures-capturas');
const METADADO_FIXTURE = path.join(FIXTURES, 'estado-fixture-ci.json');
const GERADOR = path.join(RAIZ_TAURI, 'scripts', 'gerar-estado-fixtures-ci.mjs');
const COMPARADOR_ESTRUTURAL = path.join(RAIZ_TAURI, 'scripts', 'estrutural-comparar.mjs');

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'fixtures-ci-estado-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

test('metadado da fixture CI: origem fixture-ci, estado mesa-limpa e hash do módulo nos dois lados', () => {
  const meta = JSON.parse(readFileSync(METADADO_FIXTURE, 'utf8'));
  assert.equal(meta.origem, 'fixture-ci');
  assert.equal(meta.estado, 'mesa-limpa');
  assert.equal(meta.preset, 'mesa-limpa');
  assert.equal(meta.instanteMs, INSTANTE_CONGELADO_MS);
  assert.equal(meta.valido, true);
  comBase((base) => {
    const fiel = montarEstadoTravado('mesa-limpa', {lado: 'fiel', raiz: path.join(base, 'fiel'), instanteMs: INSTANTE_CONGELADO_MS});
    const porte = montarEstadoTravado('mesa-limpa', {lado: 'porte', raiz: path.join(base, 'porte'), instanteMs: INSTANTE_CONGELADO_MS});
    assert.equal(fiel.hash, porte.hash, 'mesa-limpa tem o mesmo hash nos dois lados');
    assert.equal(meta.hashDeclarado, fiel.hash);
    assert.equal(meta.hashFiel, fiel.hash);
    assert.equal(meta.hashPorte, porte.hash);
  });
});

test('gerador do metadado da fixture reproduz o arquivo versionado', () => {
  comBase((base) => {
    const destino = path.join(base, 'estado-fixture-ci.json');
    const r = spawnSync(process.execPath, [GERADOR, destino], {encoding: 'utf8'});
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(destino, 'utf8'), readFileSync(METADADO_FIXTURE, 'utf8'));
  });
});

test('validador do metadado do par recusa origem fixture-ci como evidência de paridade', () => {
  const validado = validarMetadadoPar(METADADO_FIXTURE);
  assert.equal(validado.ok, false);
  assert.match(validado.mensagem, /origem="fixture-ci"/);
  assert.match(validado.mensagem, /paridade|\[x\]/);
});

test('comparador estrutural (relatório de paridade) recusa metadado fixture-ci e não gera relatório', () => {
  comBase((base) => {
    const fielJson = path.join(base, 'fiel.json');
    const porteJson = path.join(base, 'porte.json');
    const relatorio = path.join(base, 'resultado.txt');
    writeFileSync(fielJson, JSON.stringify({locale: 'pt-BR', linhas: []}));
    writeFileSync(porteJson, JSON.stringify({locale: 'pt-BR', linhas: []}));
    const r = spawnSync(process.execPath, [COMPARADOR_ESTRUTURAL, fielJson, porteJson, relatorio, '', '', METADADO_FIXTURE], {encoding: 'utf8'});
    assert.equal(r.status, 1);
    assert.match(r.stderr, /ERRO_ESTADO_TRAVADO/);
    assert.match(r.stderr, /origem="fixture-ci"/);
    assert.match(r.stderr, /paridade|\[x\]/);
    assert.equal(existsSync(relatorio), false, 'par fixture não gera RESULTADO/relatório');
  });
});
