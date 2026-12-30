// @ts-check
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  formatarRelatorioFaxina,
  lerArgumentosFaxina,
  relatarFaxinaArtefatos,
} from '../scripts/relatar-faxina-artefatos.mjs';

const MS_POR_DIA = 86_400_000;

/** @param {string} caminho @param {number} mtimeMs */
function definirMtime(caminho, mtimeMs) {
  const data = new Date(mtimeMs);
  fs.utimesSync(caminho, data, data);
}

test('lerArgumentosFaxina valida diretórios e --dias', () => {
  const op = lerArgumentosFaxina(['orq3', 'orq5', '--dias', '5', '--json']);
  assert.equal(op.diretorios.length, 2);
  assert.equal(op.diasMinimos, 5);
  assert.equal(op.json, true);
  assert.throws(() => lerArgumentosFaxina([]), /nenhum diretório/);
  assert.throws(() => lerArgumentosFaxina(['orq3', '--dias', '-1']), /número finito >= 0/);
  assert.throws(() => lerArgumentosFaxina(['orq3', '--apagar']), /flag desconhecida/);
});

test('relatarFaxinaArtefatos filtra por idade, soma tamanho e não remove nada', () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'faxina-artefatos-'));
  const agoraMs = Date.UTC(2026, 11, 20, 12, 0, 0);
  try {
    const logAppAntigo = path.join(raiz, 'suite-antiga.log.app');
    const appInterno = path.join(logAppAntigo, 'Summa.app', 'Contents', 'MacOS');
    fs.mkdirSync(appInterno, {recursive: true});
    fs.writeFileSync(path.join(appInterno, 'binario'), Buffer.alloc(1024 * 1024, 1));
    definirMtime(logAppAntigo, agoraMs - 5 * MS_POR_DIA);

    const logAppRecente = path.join(raiz, 'suite-recente.log.app');
    fs.mkdirSync(logAppRecente, {recursive: true});
    fs.writeFileSync(path.join(logAppRecente, 'peso'), Buffer.alloc(2048, 2));
    definirMtime(logAppRecente, agoraMs - 1 * MS_POR_DIA);

    const dmgAntigo = path.join(raiz, 'Summa.dmg');
    fs.writeFileSync(dmgAntigo, Buffer.alloc(512 * 1024, 3));
    definirMtime(dmgAntigo, agoraMs - 4 * MS_POR_DIA);

    const logComum = path.join(raiz, 'suite.log');
    fs.writeFileSync(logComum, Buffer.alloc(4096, 4));
    definirMtime(logComum, agoraMs - 10 * MS_POR_DIA);

    const ausente = path.join(raiz, 'nao-existe');
    const rel = relatarFaxinaArtefatos({diretorios: [raiz, ausente], diasMinimos: 3, json: false}, {agoraMs});
    assert.equal(rel.resumo.quantidade, 2);
    assert.equal(rel.resumo.totalBytes, 1024 * 1024 + 512 * 1024);
    assert.equal(rel.resumo.totalMib, 1.5);
    assert.deepEqual(rel.candidatos.map((c) => path.basename(c.caminho)), ['suite-antiga.log.app', 'Summa.dmg']);
    assert.deepEqual(rel.diretoriosAusentes, [ausente]);

    const texto = formatarRelatorioFaxina(rel);
    assert.match(texto, /somente leitura — nada foi apagado/);
    assert.match(texto, /1\.50 MiB/);
    assert.ok(fs.existsSync(logAppAntigo), 'nada deve ser removido');
    assert.ok(fs.existsSync(dmgAntigo), 'nada deve ser removido');
    assert.ok(fs.existsSync(logAppRecente), 'nada deve ser removido');
    assert.ok(fs.existsSync(logComum), 'nada deve ser removido');
  } finally {
    fs.rmSync(raiz, {recursive: true, force: true});
  }
});

test('relatarFaxinaArtefatos ignora symlinks sem seguir nem contabilizar alvo externo', () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'faxina-link-'));
  const externo = fs.mkdtempSync(path.join(os.tmpdir(), 'faxina-ext-'));
  const agoraMs = Date.UTC(2026, 11, 20, 12, 0, 0);
  try {
    const alvo = path.join(externo, 'grande.bin');
    fs.writeFileSync(alvo, Buffer.alloc(4096, 7));
    definirMtime(alvo, agoraMs - 10 * MS_POR_DIA);
    const link = path.join(raiz, 'atalho.log.app');
    fs.symlinkSync(externo, link, process.platform === 'win32' ? 'junction' : 'dir');

    const rel = relatarFaxinaArtefatos({diretorios: [raiz], diasMinimos: 0, json: false}, {agoraMs});
    assert.equal(rel.resumo.quantidade, 0);
    assert.equal(rel.resumo.totalBytes, 0);
    assert.ok(fs.lstatSync(link).isSymbolicLink());
  } finally {
    fs.rmSync(raiz, {recursive: true, force: true});
    fs.rmSync(externo, {recursive: true, force: true});
  }
});

test('relatarFaxinaArtefatos deduplica artefato quando diretório e subdiretório são informados', () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'faxina-overlap-'));
  const agoraMs = Date.UTC(2026, 11, 20, 12, 0, 0);
  try {
    const sub = path.join(raiz, 'sub');
    fs.mkdirSync(sub, {recursive: true});
    const dmg = path.join(sub, 'Summa-antiga.dmg');
    fs.writeFileSync(dmg, Buffer.alloc(128 * 1024, 5));
    definirMtime(dmg, agoraMs - 5 * MS_POR_DIA);

    const rel = relatarFaxinaArtefatos({diretorios: [raiz, sub], diasMinimos: 3, json: false}, {agoraMs});
    assert.equal(rel.resumo.quantidade, 1);
    assert.equal(rel.resumo.totalBytes, 128 * 1024);
    assert.deepEqual(rel.candidatos.map((item) => item.caminho), [dmg]);
  } finally {
    fs.rmSync(raiz, {recursive: true, force: true});
  }
});
