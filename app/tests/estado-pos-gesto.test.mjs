// @ts-check
/* Par pós-gesto (Duet 17/12 07:22): o estado antes do gesto confere com a
   semente declarada nos dois lados, o roteiro é o mesmo, o depois do porte
   é igual ao do fiel e, no B7#2, o conjunto de arquivos de livros/ (nomes e
   bytes) é igual. Qualquer descompasso invalida o par nomeando o item, os
   valores dos dois lados e o esperado; o comparador estrutural recusa. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {
  INSTANTE_CONGELADO_MS, hashEstadoAtual, lerConjuntoLivros, metadadoDoParPosGesto, montarEstadoTravado,
} from '../scripts/semente-estado-travado.mjs';
import {conferirAntesDoGesto, gravarEstadoPosGestoLado, validarMetadadoPar} from '../scripts/estado-par-captura.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const COMPARADOR = path.join(RAIZ_TAURI, 'scripts', 'estrutural-comparar.mjs');
const NOME = 'revisao-b7a';
const INSTANTE = INSTANTE_CONGELADO_MS;
const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
const HASH_C = 'c'.repeat(64);
const HASH_D = 'd'.repeat(64);

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'estado-pos-gesto-'));
  try { return usar(base); } finally { rmSync(base, {recursive: true, force: true}); }
}

function escrever(caminho, conteudo) {
  mkdirSync(path.dirname(caminho), {recursive: true});
  writeFileSync(caminho, conteudo);
}

function ladoBase(hashSemente = HASH_A, hashDepois = HASH_C) {
  return {
    hashSemente,
    roteiro: 'B7#2/importar',
    antes: {hash: hashSemente, ok: true, divergencias: []},
    depois: {hash: hashDepois},
    livros: {arquivos: [{caminho: 'livro-a/indice.json', bytes: 12, sha256: HASH_D}]},
  };
}

function comparadorRecusa(base, meta, ...trechos) {
  assert.equal(meta.valido, false);
  const despejo = path.join(base, 'despejo.json');
  const estado = path.join(base, 'estado-par.json');
  const relatorio = path.join(base, 'resultado.txt');
  escrever(despejo, JSON.stringify({locale: 'pt-BR', linhas: []}));
  escrever(estado, `${JSON.stringify(meta, null, 2)}\n`);
  const r = spawnSync(process.execPath, [COMPARADOR, despejo, despejo, relatorio, '', '', estado], {encoding: 'utf8'});
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ERRO_ESTADO_TRAVADO/);
  for (const trecho of trechos) assert.ok(r.stderr.includes(trecho), `stderr sem ${trecho}: ${r.stderr}`);
  assert.equal(existsSync(relatorio), false, 'sem RESULTADO quando o par pós-gesto é inválido');
}

test('par pós-gesto válido: antes confere com a semente, mesmo roteiro, depois igual e livros/ iguais', () => {
  comBase((base) => {
    const fixtureLivros = path.join(base, 'fixture', 'livros');
    mkdirSync(fixtureLivros, {recursive: true});
    const opcoes = {instanteMs: INSTANTE, tema: 'claro', fixture: {livros: fixtureLivros}};
    const fiel = montarEstadoTravado(NOME, {...opcoes, lado: 'fiel', raiz: path.join(base, 'fiel')});
    const porte = montarEstadoTravado(NOME, {...opcoes, lado: 'porte', raiz: path.join(base, 'porte')});
    assert.equal(fiel.hash, porte.hash);
    const antesFiel = conferirAntesDoGesto({estado: NOME, lado: 'fiel', raiz: fiel.raiz, hashSemente: fiel.hash});
    const antesPorte = conferirAntesDoGesto({estado: NOME, lado: 'porte', raiz: porte.raiz, hashSemente: porte.hash});
    assert.equal(antesFiel.ok, true);
    assert.equal(antesPorte.ok, true);
    assert.equal(antesFiel.hash, fiel.hash);
    assert.equal(antesPorte.hash, porte.hash);
    /* Gesto sintético idêntico nos dois lados: importa o mesmo livro em livros/ e muda o plano. */
    const livro = {titulo: 'Livro sintético'};
    for (const [lado, raiz] of [['fiel', fiel.raiz], ['porte', porte.raiz]]) {
      escrever(path.join(raiz, 'livros', 'livro-a', 'indice.json'), `${JSON.stringify(livro)}\n`);
      const arquivo = path.join(raiz, lado === 'fiel' ? 'desk.json' : 'estado.json');
      const estado = JSON.parse(readFileSync(arquivo, 'utf8'));
      const plano = lado === 'fiel' ? estado.studyPlan : estado.studyPlan;
      plano.tasks.push({id: 'tarefa-pos-gesto', text: 'Depois do gesto', done: false, pdf: '', page: 0});
      escrever(arquivo, `${JSON.stringify(estado, null, 2)}\n`);
    }
    const caminhoPar = path.join(base, 'saida', 'estado-claro-importar.json');
    gravarEstadoPosGestoLado({
      estado: NOME, lado: 'fiel', raiz: fiel.raiz, hashSemente: fiel.hash,
      roteiro: 'B7#2/importar', antes: antesFiel, caminhoPar, conferirLivros: true,
    });
    gravarEstadoPosGestoLado({
      estado: NOME, lado: 'porte', raiz: porte.raiz, hashSemente: porte.hash,
      roteiro: 'B7#2/importar', antes: antesPorte, caminhoPar, conferirLivros: true,
    });
    const meta = JSON.parse(readFileSync(caminhoPar, 'utf8'));
    const depoisFiel = hashEstadoAtual({nome: NOME, lado: 'fiel', raiz: fiel.raiz});
    const depoisPorte = hashEstadoAtual({nome: NOME, lado: 'porte', raiz: porte.raiz});
    assert.equal(depoisFiel, depoisPorte);
    assert.notEqual(depoisFiel, fiel.hash);
    assert.equal(meta.tipo, 'pos-gesto');
    assert.equal(meta.estado, NOME);
    assert.equal(meta.roteiro.fiel.id, 'B7#2/importar');
    assert.equal(meta.roteiro.porte.id, 'B7#2/importar');
    assert.equal(meta.roteiro.fiel.hash, meta.roteiro.porte.hash);
    assert.equal(meta.sementeDeclarada.fiel, fiel.hash);
    assert.equal(meta.sementeDeclarada.porte, porte.hash);
    assert.equal(meta.antes.fiel, fiel.hash);
    assert.equal(meta.antes.porte, porte.hash);
    assert.equal(meta.depois.fiel, depoisFiel);
    assert.equal(meta.depois.porte, depoisPorte);
    assert.deepEqual(meta.livros.fiel, meta.livros.porte);
    assert.deepEqual(meta.livros.fiel.arquivos.map((a) => a.caminho), ['livro-a/indice.json']);
    assert.deepEqual(meta.divergencias, []);
    assert.equal(meta.valido, true);
    assert.equal(validarMetadadoPar(caminhoPar).ok, true);
    const despejo = path.join(base, 'despejo.json');
    const relatorio = path.join(base, 'resultado.txt');
    escrever(despejo, JSON.stringify({locale: 'pt-BR', linhas: []}));
    const r = spawnSync(process.execPath, [COMPARADOR, despejo, despejo, relatorio, '', '', caminhoPar], {encoding: 'utf8'});
    assert.equal(r.status, 0, r.stderr);
    const texto = readFileSync(relatorio, 'utf8');
    assert.ok(texto.includes(`hashEstado: ${depoisFiel}`), texto);
    assert.ok(texto.includes(`hashAntesFiel: ${fiel.hash}`), texto);
    assert.ok(texto.includes(`hashDepoisPorte: ${depoisPorte}`), texto);
  });
});

test('gravador pós-gesto recusa antes divergente e roteiro divergente com ERRO_ESTADO_TRAVADO', () => {
  comBase((base) => {
    const fixtureLivros = path.join(base, 'fixture', 'livros');
    mkdirSync(fixtureLivros, {recursive: true});
    const opcoes = {instanteMs: INSTANTE, tema: 'claro', fixture: {livros: fixtureLivros}};
    const fiel = montarEstadoTravado(NOME, {...opcoes, lado: 'fiel', raiz: path.join(base, 'fiel')});
    const porte = montarEstadoTravado(NOME, {...opcoes, lado: 'porte', raiz: path.join(base, 'porte')});
    const antesFiel = conferirAntesDoGesto({estado: NOME, lado: 'fiel', raiz: fiel.raiz, hashSemente: fiel.hash});
    const antesPorte = conferirAntesDoGesto({estado: NOME, lado: 'porte', raiz: porte.raiz, hashSemente: porte.hash});
    let erroAntes = null;
    try {
      gravarEstadoPosGestoLado({
        estado: NOME, lado: 'fiel', raiz: fiel.raiz, hashSemente: fiel.hash, roteiro: 'B7#2/importar',
        antes: {...antesFiel, hash: HASH_B}, caminhoPar: path.join(base, 'saida', 'antes.json'),
      });
    } catch (erro) { erroAntes = erro; }
    assert.ok(erroAntes instanceof Error);
    assert.match(erroAntes.message, /ERRO_ESTADO_TRAVADO/);
    assert.ok(erroAntes.message.includes('antes:'), erroAntes.message);
    assert.ok(erroAntes.message.includes(HASH_B), erroAntes.message);
    assert.ok(erroAntes.message.includes(fiel.hash), erroAntes.message);
    const caminhoPar = path.join(base, 'saida', 'roteiro.json');
    gravarEstadoPosGestoLado({
      estado: NOME, lado: 'fiel', raiz: fiel.raiz, hashSemente: fiel.hash, roteiro: 'B7#2/importar',
      antes: antesFiel, caminhoPar,
    });
    let erroRoteiro = null;
    try {
      gravarEstadoPosGestoLado({
        estado: NOME, lado: 'porte', raiz: porte.raiz, hashSemente: porte.hash, roteiro: 'B7#2/outro',
        antes: antesPorte, caminhoPar,
      });
    } catch (erro) { erroRoteiro = erro; }
    assert.ok(erroRoteiro instanceof Error);
    assert.match(erroRoteiro.message, /ERRO_ESTADO_TRAVADO/);
    assert.ok(erroRoteiro.message.includes('roteiro:'), erroRoteiro.message);
    assert.ok(erroRoteiro.message.includes('B7#2/importar') && erroRoteiro.message.includes('B7#2/outro'), erroRoteiro.message);
    assert.equal(validarMetadadoPar(caminhoPar).ok, false);
  });
});

test('antes ≠ semente: par inválido nomeia o item, os dois lados e o esperado; comparador recusa', () => {
  comBase((base) => {
    const fiel = ladoBase(HASH_A, HASH_C);
    fiel.antes.hash = HASH_B;
    const porte = ladoBase(HASH_A, HASH_C);
    const meta = metadadoDoParPosGesto(NOME, fiel, porte);
    assert.equal(meta.valido, false);
    const linha = meta.divergencias.find((d) => d.startsWith('antes:'));
    assert.ok(linha, meta.divergencias.join('; '));
    for (const valor of [HASH_B, HASH_A, 'esperado']) assert.ok(linha.includes(valor), linha);
    comparadorRecusa(base, meta, 'antes:', HASH_B, HASH_A);
  });
});

test('sementes divergentes entre fiel e porte: par inválido nomeia o item, os dois lados e o esperado; comparador recusa', () => {
  comBase((base) => {
    const fiel = ladoBase(HASH_A, HASH_C);
    const porte = ladoBase(HASH_B, HASH_C);
    const meta = metadadoDoParPosGesto(NOME, fiel, porte);
    assert.equal(meta.valido, false);
    const linha = meta.divergencias.find((d) => d.startsWith('antes:'));
    assert.ok(linha, meta.divergencias.join('; '));
    for (const valor of [HASH_A, HASH_B, 'esperado']) assert.ok(linha.includes(valor), linha);
    comparadorRecusa(base, meta, 'antes:', HASH_A, HASH_B);
  });
});

test('roteiro diferente: par inválido nomeia o item, os dois lados e o esperado; comparador recusa', () => {
  comBase((base) => {
    const fiel = ladoBase();
    const porte = ladoBase();
    porte.roteiro = 'B7#2/outro';
    const meta = metadadoDoParPosGesto(NOME, fiel, porte);
    assert.equal(meta.valido, false);
    const linha = meta.divergencias.find((d) => d.startsWith('roteiro:'));
    assert.ok(linha, meta.divergencias.join('; '));
    for (const valor of ['B7#2/importar', 'B7#2/outro', 'esperado']) assert.ok(linha.includes(valor), linha);
    comparadorRecusa(base, meta, 'roteiro:', 'B7#2/importar', 'B7#2/outro');
    const mesmoIdHashDiferente = ladoBase();
    mesmoIdHashDiferente.roteiro = {id: 'B7#2/importar', hash: HASH_D};
    const metaHash = metadadoDoParPosGesto(NOME, fiel, mesmoIdHashDiferente);
    assert.equal(metaHash.valido, false);
    assert.ok(metaHash.divergencias.some((d) => d.startsWith('roteiro:') && d.includes(HASH_D)), metaHash.divergencias.join('; '));
  });
});

test('pós-gesto porte ≠ fiel: par inválido nomeia o item, os dois hashes e o esperado; comparador recusa', () => {
  comBase((base) => {
    const fiel = ladoBase(HASH_A, HASH_C);
    const porte = ladoBase(HASH_A, HASH_D);
    const meta = metadadoDoParPosGesto(NOME, fiel, porte);
    assert.equal(meta.valido, false);
    const linha = meta.divergencias.find((d) => d.startsWith('depois:'));
    assert.ok(linha, meta.divergencias.join('; '));
    for (const valor of [HASH_C, HASH_D, 'esperado']) assert.ok(linha.includes(valor), linha);
    comparadorRecusa(base, meta, 'depois:', HASH_C, HASH_D);
  });
});

test('livros/ com nome diferente: par inválido nomeia o item, os dois lados e o esperado; comparador recusa', () => {
  comBase((base) => {
    const dirFiel = path.join(base, 'fiel-livros');
    const dirPorte = path.join(base, 'porte-livros');
    escrever(path.join(dirFiel, 'livros', 'livro-a.txt'), 'mesmo byte\n');
    escrever(path.join(dirPorte, 'livros', 'livro-b.txt'), 'mesmo byte\n');
    const fiel = ladoBase();
    const porte = ladoBase();
    fiel.livros = lerConjuntoLivros(dirFiel);
    porte.livros = lerConjuntoLivros(dirPorte);
    const meta = metadadoDoParPosGesto(NOME, fiel, porte, {exigirLivros: true});
    assert.equal(meta.valido, false);
    const linha = meta.divergencias.find((d) => d.startsWith('livros:'));
    assert.ok(linha, meta.divergencias.join('; '));
    for (const valor of ['livro-a.txt', 'livro-b.txt', 'esperado']) assert.ok(linha.includes(valor), linha);
    comparadorRecusa(base, meta, 'livros:', 'livro-a.txt', 'livro-b.txt');
  });
});

test('livros/ com byte diferente: par inválido nomeia o item, os dois bytes e o esperado; comparador recusa', () => {
  comBase((base) => {
    const dirFiel = path.join(base, 'fiel-livros');
    const dirPorte = path.join(base, 'porte-livros');
    escrever(path.join(dirFiel, 'livros', 'livro-a.txt'), 'byte A\n');
    escrever(path.join(dirPorte, 'livros', 'livro-a.txt'), 'byte B\n');
    const fiel = ladoBase();
    const porte = ladoBase();
    fiel.livros = lerConjuntoLivros(dirFiel);
    porte.livros = lerConjuntoLivros(dirPorte);
    assert.equal(fiel.livros.arquivos[0].caminho, porte.livros.arquivos[0].caminho);
    assert.notEqual(fiel.livros.arquivos[0].sha256, porte.livros.arquivos[0].sha256);
    const meta = metadadoDoParPosGesto(NOME, fiel, porte, {exigirLivros: true});
    assert.equal(meta.valido, false);
    const linha = meta.divergencias.find((d) => d.startsWith('livros:'));
    assert.ok(linha, meta.divergencias.join('; '));
    for (const valor of [fiel.livros.arquivos[0].sha256, porte.livros.arquivos[0].sha256, 'esperado']) {
      assert.ok(linha.includes(valor), linha);
    }
    comparadorRecusa(base, meta, 'livros:', fiel.livros.arquivos[0].sha256, porte.livros.arquivos[0].sha256);
  });
});
