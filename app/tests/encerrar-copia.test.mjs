// @ts-check
/* Encerramento dos processos da cópia do app (harness do atualizador):
   caminho exato (===) do executável da cópia, nascimento depois do
   lançamento, reconferência de caminho e início antes de cada sinal,
   TERM → espera → KILL e sobra falha com pid, caminho e início. Tudo
   com leituras e sinais injetados: nenhum processo real é tocado. */
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  caminhosExatosDaCopia, encerrarProcessosDaCopia, listarProcessosDaCopia,
} from '../scripts/encerrar-arvore.mjs';

/** @returns {{dir: string, bin: string, real: string}} */
function prepararCopia() {
  const dir = mkdtempSync(path.join(tmpdir(), 'summa-copia-'));
  const bin = path.join(dir, 'Summa.app', 'Contents', 'MacOS', 'summa-nativo-tauri');
  mkdirSync(path.dirname(bin), {recursive: true});
  writeFileSync(bin, '');
  return {dir, bin, real: realpathSync(bin)};
}

const T_LANCAMENTO = new Date(2026, 11, 18, 10, 0, 0, 500).getTime();
const INICIO_DEPOIS = 'Wed Dec 18 10:00:05 2026';
const INICIO_OUTRO_DEPOIS = 'Wed Dec 18 10:00:06 2026';
const INICIO_ANTES = 'Wed Dec 18 09:59:59 2026';
const INICIO_MESMO_SEGUNDO = 'Wed Dec 18 10:00:00 2026';

test('caminhos exatos da cópia incluem absoluto e realpath; caminho parecido não casa', async () => {
  const copia = prepararCopia();
  try {
    const caminhos = caminhosExatosDaCopia(copia.bin);
    assert.ok(caminhos.includes(copia.bin));
    assert.ok(caminhos.includes(copia.real));
    const estado = new Map([
      [700, {pid: 700, comm: copia.real, inicio: INICIO_DEPOIS}],
      [701, {pid: 701, comm: `${copia.real}-parecido`, inicio: INICIO_DEPOIS}],
      [702, {pid: 702, comm: path.join(path.dirname(copia.real), 'outro-binario'), inicio: INICIO_DEPOIS}],
    ]);
    /** @type {Array<[number, string]>} */
    const chamadas = [];
    /** @type {string[]} */
    const logs = [];
    const resultado = await encerrarProcessosDaCopia(copia.bin, {
      desdeMs: T_LANCAMENTO,
      listarProcessos: () => [...estado.values()].map((processo) => ({...processo})),
      matar: (pid, sinal) => { chamadas.push([pid, sinal]); estado.delete(pid); },
      registrar: (linha) => { logs.push(linha); },
      tetoMs: 40, esperaFimMs: 30, pausaMs: 10,
    });
    assert.deepEqual(chamadas, [[700, 'SIGTERM']]);
    assert.deepEqual(resultado.encerrados, [700]);
    assert.ok(estado.has(701) && estado.has(702), 'caminho parecido e vizinho ficam intactos');
    assert.equal(logs.length, 1);
    assert.ok(logs[0].includes('pid=700') && logs[0].includes(`caminho=${copia.real}`));
  } finally {
    rmSync(copia.dir, {recursive: true, force: true});
  }
});

test('mesmo segundo do lançamento só aceita o pidLancado conhecido; nascido antes não passa', () => {
  const copia = prepararCopia();
  try {
    const mesmoSegundo = [{pid: 710, comm: copia.real, inicio: INICIO_MESMO_SEGUNDO}];
    assert.deepEqual(listarProcessosDaCopia(copia.bin, {
      listarProcessos: () => mesmoSegundo, desdeMs: T_LANCAMENTO,
    }), []);
    assert.equal(listarProcessosDaCopia(copia.bin, {
      listarProcessos: () => mesmoSegundo, desdeMs: T_LANCAMENTO, pidLancado: 710,
    }).length, 1);
    const antes = [{pid: 711, comm: copia.real, inicio: INICIO_ANTES}];
    assert.deepEqual(listarProcessosDaCopia(copia.bin, {
      listarProcessos: () => antes, desdeMs: T_LANCAMENTO, pidLancado: 711,
    }), []);
  } finally {
    rmSync(copia.dir, {recursive: true, force: true});
  }
});

test('nascido antes do lançamento não recebe sinal e a sobra falha com pid, caminho e início', async () => {
  const copia = prepararCopia();
  try {
    /** @type {Array<[number, string]>} */
    const chamadas = [];
    /** @type {string[]} */
    const logs = [];
    const antes = [{pid: 720, comm: copia.real, inicio: INICIO_ANTES}];
    await assert.rejects(
      encerrarProcessosDaCopia(copia.bin, {
        desdeMs: T_LANCAMENTO,
        listarProcessos: () => antes,
        matar: (pid, sinal) => { chamadas.push([pid, sinal]); },
        registrar: (linha) => { logs.push(linha); },
        tetoMs: 20, esperaFimMs: 20, pausaMs: 10,
      }),
      (erro) => erro instanceof Error
        && erro.message.includes('pid=720')
        && erro.message.includes(`caminho=${copia.real}`)
        && erro.message.includes(`inicio=${INICIO_ANTES}`),
    );
    assert.deepEqual(chamadas, []);
    assert.deepEqual(logs, []);
  } finally {
    rmSync(copia.dir, {recursive: true, force: true});
  }
});

test('pid reciclado entre a leitura e o sinal não recebe sinal', async () => {
  const copia = prepararCopia();
  try {
    let leituras = 0;
    /** @type {Array<[number, string]>} */
    const chamadas = [];
    const listar = () => {
      leituras++;
      if (leituras === 1) return [{pid: 730, comm: copia.real, inicio: INICIO_DEPOIS}];
      if (leituras === 2) return [{pid: 730, comm: copia.real, inicio: INICIO_OUTRO_DEPOIS}];
      return [];
    };
    const resultado = await encerrarProcessosDaCopia(copia.bin, {
      desdeMs: T_LANCAMENTO,
      listarProcessos: listar,
      matar: (pid, sinal) => { chamadas.push([pid, sinal]); },
      registrar: () => {},
      tetoMs: 30, esperaFimMs: 20, pausaMs: 10,
    });
    assert.deepEqual(chamadas, []);
    assert.deepEqual(resultado.encerrados, []);
    assert.deepEqual(resultado.alvos, [730]);
  } finally {
    rmSync(copia.dir, {recursive: true, force: true});
  }
});

test('teimoso recebe SIGTERM, espera, SIGKILL, registra cada sinal e a sobra faz falhar', async () => {
  const copia = prepararCopia();
  try {
    /** @type {Array<[number, string]>} */
    const chamadas = [];
    /** @type {string[]} */
    const logs = [];
    const fixos = [{pid: 740, comm: copia.real, inicio: INICIO_DEPOIS}];
    await assert.rejects(
      encerrarProcessosDaCopia(copia.bin, {
        desdeMs: T_LANCAMENTO,
        listarProcessos: () => fixos,
        matar: (pid, sinal) => { chamadas.push([pid, sinal]); },
        registrar: (linha) => { logs.push(linha); },
        tetoMs: 30, esperaFimMs: 30, pausaMs: 10,
      }),
      (erro) => erro instanceof Error
        && erro.message.includes('pid=740')
        && erro.message.includes(`caminho=${copia.real}`)
        && erro.message.includes(`inicio=${INICIO_DEPOIS}`),
    );
    assert.deepEqual(chamadas, [[740, 'SIGTERM'], [740, 'SIGKILL']]);
    assert.equal(logs.length, 2);
    assert.ok(logs.every((linha) => linha.includes('pid=740') && linha.includes(`caminho=${copia.real}`)));
    assert.ok(logs[0].includes('SIGTERM') && logs[1].includes('SIGKILL'));
  } finally {
    rmSync(copia.dir, {recursive: true, force: true});
  }
});
