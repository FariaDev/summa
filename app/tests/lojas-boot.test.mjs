// @ts-check
/* Modo seco da comparação de bytes das lojas do boot (suite-boot-bytes): o
   mesmo `compararLojasBoot` que o caso `boot-sem-regravar` do test:janela
   roda contra o `.app`, provado aqui sem subir app — igual passa; mudança
   fora da lista falha nomeando o campo e os dois valores; o byte a byte do
   review-schedule e a ordem das chaves do study-stats também são cobrados.
   A semente vem de montarEstadoTravado (módulo travado), nunca daqui. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';

import {INSTANTE_CONGELADO_MS} from '../scripts/semente-estado-travado.mjs';
import {
  ErroLojasBoot, bytesLojasBoot, compararLojasBoot, semearLojasBoot,
} from '../testes-janela/lojas-boot.mjs';

const CURSO = 'curso-b1';

/** Grava o study-stats simulado (ordem de chaves do objeto preservada). */
function gravarStats(dir, store) {
  writeFileSync(path.join(dir, 'estudo', 'study-stats.json'), `${JSON.stringify(store, null, 1)}\n`);
}

/** O study-stats depois do boot e do primeiro batimento como na fiel:
 *  `show` grava lifecycle, mas o batimento relê a loja sem ele e grava de
 *  novo (statistics.cjs:151-237,345-396); só voláteis e CAMPOS_DE_BOOT. */
function storeAposOBoot(antes) {
  const store = JSON.parse(antes['study-stats.json']);
  store.meta.frozen = false;
  store.meta.beats[CURSO] = INSTANTE_CONGELADO_MS;
  store.meta.boot = {id: 'processo-do-app', at: INSTANTE_CONGELADO_MS};
  store.meta.seen.push('id-aleatorio-do-show', 'id-aleatorio-do-batimento');
  return store;
}

test('semearLojasBoot monta o preset plano-congelado e devolve os bytes das lojas', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lojas-boot-semeadura-'));
  try {
    const antes = semearLojasBoot(dir);
    const agenda = JSON.parse(antes['review-schedule.json']);
    assert.equal(agenda.courses[CURSO].items.length, 4, '4 itens na agenda semeada');
    const stats = JSON.parse(antes['study-stats.json']);
    assert.equal(stats.version, 1);
    assert.equal(stats.meta.frozen, true, 'preset nasce frozen true');
    assert.ok(readFileSync(path.join(dir, 'config.json'), 'utf8').includes('Estudo (B.1)'), 'config da casca com o marcador sintético');
    assert.ok(antes['review-schedule.json'].length > 0 && antes['study-stats.json'].length > 0);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('compararLojasBoot: boot que só grava CAMPOS_DE_BOOT e voláteis passa (igual salvo a lista)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lojas-boot-igual-'));
  try {
    const antes = semearLojasBoot(dir);
    gravarStats(dir, storeAposOBoot(antes));
    const {detalhe} = compararLojasBoot(antes, dir);
    assert.match(detalhe, /review-schedule inalterado/);
    assert.match(detalhe, /study-stats igual salvo voláteis/);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('compararLojasBoot: mudança fora da lista falha nomeando o campo e os dois valores', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lojas-boot-fora-lista-'));
  try {
    const antes = semearLojasBoot(dir);
    const store = storeAposOBoot(antes);
    store.prompts[0].question = '';
    gravarStats(dir, store);
    assert.throws(() => compararLojasBoot(antes, dir), (erro) => {
      assert.ok(erro instanceof ErroLojasBoot, `ErroLojasBoot; recebido ${erro?.constructor?.name}`);
      assert.match(erro.message, /study-stats\.json: campo prompts\[0\]\.question: recebido ""/);
      assert.match(erro.message, /esperado <ausente>/);
      return true;
    }, 'o campo novo fora da lista é nomeado com os dois valores');
    const storeSegundos = storeAposOBoot(antes);
    const dia = Object.keys(storeSegundos.activity)[0];
    storeSegundos.activity[dia][CURSO].seconds += 15;
    gravarStats(dir, storeSegundos);
    assert.throws(() => compararLojasBoot(antes, dir), (erro) => {
      assert.ok(erro instanceof ErroLojasBoot, `ErroLojasBoot; recebido ${erro?.constructor?.name}`);
      assert.match(erro.message, /campo activity\.\d+\.curso-b1\.seconds: recebido \d+; esperado \d+/);
      return true;
    }, 'segundo campo fora da lista também é nomeado');
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('compararLojasBoot: regressões do boot falham nomeando o que faltou', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lojas-boot-regressoes-'));
  try {
    const antes = semearLojasBoot(dir);

    const semShow = storeAposOBoot(antes);
    delete semShow.meta.lifecycle;
    semShow.meta.frozen = true;
    gravarStats(dir, semShow);
    assert.throws(() => compararLojasBoot(antes, dir), /campo meta\.frozen: recebido true; esperado false/,
      'sem o show do boot, meta.frozen fica true e a comparação nomeia');

    const lifecycleSobrando = storeAposOBoot(antes);
    lifecycleSobrando.meta.lifecycle = {kind: 'show', at: INSTANTE_CONGELADO_MS};
    gravarStats(dir, lifecycleSobrando);
    assert.throws(() => compararLojasBoot(antes, dir), /campo meta\.lifecycle: recebido .*esperado <ausente>/,
      'lifecycle que a fiel não mantém depois do batimento é nomeado');

    const ordemTroca = storeAposOBoot(antes);
    const {version, activity, prompts, usage, meta} = ordemTroca;
    gravarStats(dir, {version, activity, usage, prompts, meta}); // usage antes de prompts: a fiel grava prompts antes de usage
    assert.throws(() => compararLojasBoot(antes, dir), /ordem das chaves.*recebido .*"usage".*"prompts"/s,
      'reordenar chaves do topo é diferença de bytes e é nomeada');

    const agendaRegravada = `${JSON.stringify(JSON.parse(antes['review-schedule.json']), null, 1)}\n`
      .replace('"active": true', '"active": true, "refState": "ok"');
    writeFileSync(path.join(dir, 'estudo', 'review-schedule.json'), agendaRegravada);
    gravarStats(dir, storeAposOBoot(antes));
    assert.throws(() => compararLojasBoot(antes, dir), /review-schedule\.json: recebido antes=.*depois=.*1ª diferença no byte \d+\); esperado byte a byte igual ao semeado/s,
      'review-schedule regravado falha com a posição da 1ª diferença');
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('compararLojasBoot: bytesLojasBoot lê as duas lojas da pasta isolada', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lojas-boot-bytes-'));
  try {
    semearLojasBoot(dir);
    const bytes = bytesLojasBoot(dir);
    assert.deepEqual(Object.keys(bytes).sort(), ['review-schedule.json', 'study-stats.json']);
    assert.ok(JSON.parse(bytes['study-stats.json']).meta.frozen === true);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});
