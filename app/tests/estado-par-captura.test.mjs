// @ts-check
/* Esqueleto comum dos pares travados (scripts/estado-par-captura.mjs):
   cada lado grava o seu hash conferido do disco e o metadado combinado
   fica válido só quando os dois batem com o declarado; o comparador
   recusa o par inválido nomeando os dois hashes e sem gerar relatório. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from '../scripts/semente-estado-travado.mjs';
import {gravarEstadoLado, validarMetadadoPar} from '../scripts/estado-par-captura.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const COMPARADOR = path.join(RAIZ_TAURI, 'scripts', 'estrutural-comparar.mjs');

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'estado-par-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

test('cada lado grava o seu hash e o metadado combinado fica válido quando os dois conferem', () => {
  comBase((base) => {
    const fiel = montarEstadoTravado('mesa-limpa', {lado: 'fiel', raiz: path.join(base, 'fiel'), instanteMs: INSTANTE_CONGELADO_MS});
    const porte = montarEstadoTravado('mesa-limpa', {lado: 'porte', raiz: path.join(base, 'porte'), instanteMs: INSTANTE_CONGELADO_MS});
    const caminhoPar = path.join(base, 'saida', 'estado-claro.json');
    gravarEstadoLado({estado: 'mesa-limpa', lado: 'fiel', raiz: fiel.raiz, hashDeclarado: fiel.hash, caminhoPar});
    gravarEstadoLado({estado: 'mesa-limpa', lado: 'porte', raiz: porte.raiz, hashDeclarado: porte.hash, caminhoPar});
    const meta = JSON.parse(readFileSync(caminhoPar, 'utf8'));
    assert.equal(meta.estado, 'mesa-limpa');
    assert.equal(meta.hashDeclarado, fiel.hash);
    assert.equal(meta.hashFiel, fiel.hash);
    assert.equal(meta.hashPorte, porte.hash);
    assert.equal(meta.valido, true);
    assert.deepEqual(meta.divergenciaBoot, []);
    assert.equal(JSON.parse(readFileSync(path.join(base, 'saida', 'estado-claro-fiel.json'), 'utf8')).hash, fiel.hash);
    assert.equal(JSON.parse(readFileSync(path.join(base, 'saida', 'estado-claro-porte.json'), 'utf8')).hash, porte.hash);
    assert.equal(validarMetadadoPar(caminhoPar).ok, true);
  });
});

test('estado divergente no disco falha nomeando os dois hashes e deixa o par inválido', () => {
  comBase((base) => {
    const fiel = montarEstadoTravado('mesa-limpa', {lado: 'fiel', raiz: path.join(base, 'fiel'), instanteMs: INSTANTE_CONGELADO_MS});
    const porte = montarEstadoTravado('mesa-limpa', {lado: 'porte', raiz: path.join(base, 'porte'), instanteMs: INSTANTE_CONGELADO_MS});
    const caminhoPar = path.join(base, 'saida', 'estado-claro.json');
    gravarEstadoLado({estado: 'mesa-limpa', lado: 'fiel', raiz: fiel.raiz, hashDeclarado: fiel.hash, caminhoPar});
    gravarEstadoLado({estado: 'mesa-limpa', lado: 'porte', raiz: porte.raiz, hashDeclarado: porte.hash, caminhoPar});
    const caminhoDesk = path.join(fiel.raiz, 'desk.json');
    const desk = JSON.parse(readFileSync(caminhoDesk, 'utf8'));
    desk.studyPlan.tasks[0].text = 'Outro texto';
    writeFileSync(caminhoDesk, `${JSON.stringify(desk, null, 2)}\n`);
    let erro = null;
    try {
      gravarEstadoLado({estado: 'mesa-limpa', lado: 'fiel', raiz: fiel.raiz, hashDeclarado: fiel.hash, caminhoPar});
    } catch (e) {
      erro = e;
    }
    assert.ok(erro instanceof Error, 'gravarEstadoLado falha quando o hash do lado difere do declarado');
    assert.match(erro.message, /ERRO_ESTADO_TRAVADO/);
    assert.ok(erro.message.includes(fiel.hash), 'erro nomeia o hash declarado');
    const meta = JSON.parse(readFileSync(caminhoPar, 'utf8'));
    assert.equal(meta.valido, false);
    assert.notEqual(meta.hashFiel, meta.hashDeclarado);
    const fielJson = path.join(base, 'fiel.json');
    const porteJson = path.join(base, 'porte.json');
    const relatorio = path.join(base, 'resultado.txt');
    writeFileSync(fielJson, JSON.stringify({locale: 'pt-BR', linhas: []}));
    writeFileSync(porteJson, JSON.stringify({locale: 'pt-BR', linhas: []}));
    const r = spawnSync(process.execPath, [COMPARADOR, fielJson, porteJson, relatorio, '', '', caminhoPar], {encoding: 'utf8'});
    assert.equal(r.status, 1);
    assert.match(r.stderr, /ERRO_ESTADO_TRAVADO/);
    assert.ok(r.stderr.includes(meta.hashDeclarado), 'stderr nomeia o hash declarado');
    assert.ok(r.stderr.includes(meta.hashFiel), 'stderr nomeia o hash divergente');
    assert.equal(existsSync(relatorio), false, 'sem RESULTADO quando o estado não confere');
  });
});

test('comparador estrutural: par válido gera relatório imprimindo o hash', () => {
  comBase((base) => {
    const fiel = montarEstadoTravado('mesa-limpa', {lado: 'fiel', raiz: path.join(base, 'fiel'), instanteMs: INSTANTE_CONGELADO_MS});
    const porte = montarEstadoTravado('mesa-limpa', {lado: 'porte', raiz: path.join(base, 'porte'), instanteMs: INSTANTE_CONGELADO_MS});
    const caminhoPar = path.join(base, 'estado-claro.json');
    gravarEstadoLado({estado: 'mesa-limpa', lado: 'fiel', raiz: fiel.raiz, hashDeclarado: fiel.hash, caminhoPar});
    gravarEstadoLado({estado: 'mesa-limpa', lado: 'porte', raiz: porte.raiz, hashDeclarado: porte.hash, caminhoPar});
    const fielJson = path.join(base, 'fiel.json');
    const porteJson = path.join(base, 'porte.json');
    const relatorio = path.join(base, 'resultado.txt');
    writeFileSync(fielJson, JSON.stringify({locale: 'pt-BR', linhas: []}));
    writeFileSync(porteJson, JSON.stringify({locale: 'pt-BR', linhas: []}));
    const r = spawnSync(process.execPath, [COMPARADOR, fielJson, porteJson, relatorio, '', '', caminhoPar], {encoding: 'utf8'});
    assert.equal(r.status, 0, r.stderr);
    const texto = readFileSync(relatorio, 'utf8');
    assert.match(texto, /^estado: mesa-limpa$/m);
    assert.ok(texto.includes(`hashEstado: ${fiel.hash}`), 'relatório imprime o hash do estado');
  });
});
