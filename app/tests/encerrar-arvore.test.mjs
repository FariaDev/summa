// @ts-check
/* Encerramento da árvore do processo lançado: o teste cria os próprios
   processos e prova que filho e neto caem, um vizinho com a MESMA linha
   de comando sobrevive, pid <= 1 nunca recebe sinal e a hora de início
   precisa bater antes de qualquer sinal. Sem matar por nome. */
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {encerrarArvoreDoFilho} from '../scripts/encerrar-arvore.mjs';

const SCRIPT_FILHO = [
  "import {spawn} from 'node:child_process';",
  "const neto = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {stdio: 'ignore'});",
  "neto.on('error', (erro) => { console.error(erro); process.exit(2); });",
  "process.stdout.write('NETO ' + neto.pid + '\\n');",
  "setInterval(() => {}, 1000);",
  '',
].join('\n');

/** @param {number} ms @returns {Promise<void>} */
const dormir = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** @param {number} pid @returns {boolean} */
function vivo(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (erro) {
    return /** @type {NodeJS.ErrnoException} */ (erro)?.code === 'EPERM';
  }
}

/**
 * @param {() => boolean} condicao @param {string} rotulo @param {number} [timeoutMs]
 * @returns {Promise<void>}
 */
async function esperar(condicao, rotulo, timeoutMs = 10000) {
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    if (condicao()) return;
    await dormir(50);
  }
  throw new Error(`tempo esgotado esperando ${rotulo}`);
}

/**
 * @param {import('node:child_process').ChildProcess} filho @param {number} [timeoutMs]
 * @returns {Promise<number>}
 */
function netoAnunciado(filho, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    let saida = '';
    const limpar = () => {
      clearTimeout(timer);
      filho.stdout?.off('data', aoDado);
      filho.off('exit', aoSair);
      filho.off('error', aoErro);
    };
    /** @param {Buffer|string} pedaco */
    const aoDado = (pedaco) => {
      saida += String(pedaco);
      const achado = /^NETO (\d+)\s*$/m.exec(saida);
      if (achado) {
        limpar();
        resolve(Number(achado[1]));
      }
    };
    /** @param {number|null} codigo @param {string|null} sinal */
    const aoSair = (codigo, sinal) => {
      limpar();
      reject(new Error(`filho saiu antes de anunciar o neto (${codigo}/${sinal}); saída: ${saida}`));
    };
    /** @param {Error} erro */
    const aoErro = (erro) => {
      limpar();
      reject(erro);
    };
    const timer = setTimeout(() => {
      limpar();
      reject(new Error(`filho não anunciou o neto em ${timeoutMs} ms; saída: ${saida}`));
    }, timeoutMs);
    filho.stdout?.setEncoding('utf8');
    filho.stdout?.on('data', aoDado);
    filho.once('exit', aoSair);
    filho.once('error', aoErro);
  });
}

test('encerrarArvoreDoFilho derruba filho e neto e poupa vizinho com a mesma linha de comando', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'summa-arvore-'));
  const scriptCaminho = path.join(dir, 'filho.mjs');
  writeFileSync(scriptCaminho, SCRIPT_FILHO);
  /** @type {import('node:child_process').ChildProcess[]} */
  const lancados = [];
  /** @type {number[]} */
  const netos = [];
  try {
    const args = [scriptCaminho];
    const filho = spawn(process.execPath, args, {stdio: ['ignore', 'pipe', 'pipe']});
    lancados.push(filho);
    const vizinho = spawn(process.execPath, args, {stdio: ['ignore', 'pipe', 'pipe']});
    lancados.push(vizinho);
    const [netoDoFilho, netoDoVizinho] = await Promise.all([netoAnunciado(filho), netoAnunciado(vizinho)]);
    netos.push(netoDoFilho, netoDoVizinho);
    assert.ok(Number(filho.pid) > 1 && Number(vizinho.pid) > 1);
    assert.notEqual(filho.pid, vizinho.pid);
    assert.ok(netoDoFilho > 1 && netoDoVizinho > 1);
    if (process.platform !== 'win32') {
      /** @param {number|undefined} pid @returns {string} */
      const linhaDeComando = (pid) => execFileSync('ps', ['-o', 'command=', '-p', String(pid)],
        {encoding: 'utf8'}).trim();
      assert.equal(linhaDeComando(filho.pid), linhaDeComando(vizinho.pid),
        'vizinho tem a MESMA linha de comando do filho');
    }

    const resultado = await encerrarArvoreDoFilho(filho, {tetoMs: 4000, pausaMs: 25});
    assert.deepEqual(resultado.sobreviventes, [], `sem sobreviventes da árvore do filho: ${JSON.stringify(resultado)}`);
    if (process.platform !== 'win32') {
      assert.ok(resultado.alvos.includes(Number(filho.pid)), 'árvore inclui o filho lançado');
      assert.ok(resultado.alvos.includes(netoDoFilho), 'árvore inclui o neto');
      assert.ok(!resultado.alvos.includes(Number(vizinho.pid)), 'árvore não inclui o vizinho');
    } else {
      assert.ok(resultado.alvos.includes(Number(filho.pid)), 'Windows: alvo é o pid lançado (taskkill /T desce a árvore)');
    }
    await esperar(() => !vivo(Number(filho.pid)), 'filho morto');
    await esperar(() => !vivo(netoDoFilho), 'neto morto');
    assert.ok(vivo(Number(vizinho.pid)), 'vizinho com a MESMA linha de comando sobrevive');
    assert.ok(vivo(netoDoVizinho), 'neto do vizinho sobrevive');

    const doVizinho = await encerrarArvoreDoFilho(vizinho, {tetoMs: 4000, pausaMs: 25});
    assert.deepEqual(doVizinho.sobreviventes, []);
    await esperar(() => !vivo(Number(vizinho.pid)), 'vizinho derrubado pela mesma função');
    await esperar(() => !vivo(netoDoVizinho), 'neto do vizinho derrubado pela mesma função');
  } finally {
    for (const proc of lancados) {
      if (typeof proc.pid === 'number' && proc.exitCode === null && proc.signalCode === null) {
        try { await encerrarArvoreDoFilho(proc, {tetoMs: 1500, pausaMs: 25}); } catch { /* já saiu */ }
      }
    }
    for (const pid of netos) {
      if (vivo(pid)) { try { process.kill(pid, 'SIGKILL'); } catch { /* já saiu */ } }
    }
    for (const proc of lancados) {
      const pid = proc.pid;
      if (typeof pid === 'number' && pid > 1 && vivo(pid)) {
        try { process.kill(pid, 'SIGKILL'); } catch { /* já saiu */ }
      }
    }
    rmSync(dir, {recursive: true, force: true});
  }
});

test('pid <= 1, o próprio processo e filho já saído nunca recebem sinal', async () => {
  /** @type {Array<[number, string]>} */
  const chamadas = [];
  let leituras = 0;
  /** @type {{listarProcessos: () => Array<{pid: number, ppid: number, estado: string, inicio: string}>, matar: (pid: number, sinal: string) => void}} */
  const opcoes = {
    listarProcessos: () => {
      leituras++;
      return [{pid: 100, ppid: 10, estado: 'S', inicio: 'Wed Dec 18 10:00:00 2026'}];
    },
    matar: (pid, sinal) => { chamadas.push([pid, sinal]); },
  };
  const invalidos = [
    {pid: 1}, {pid: 0}, {pid: -5}, {pid: 1.5}, {pid: NaN}, {pid: '100'},
    {}, null, undefined, {pid: process.pid},
  ];
  for (const filho of invalidos) {
    const resultado = await encerrarArvoreDoFilho(filho, opcoes);
    assert.deepEqual(resultado.alvos, [], `pid inválido não vira alvo: ${JSON.stringify(filho)}`);
  }
  const saiu = await encerrarArvoreDoFilho({pid: 100, exitCode: 0, signalCode: null}, opcoes);
  assert.deepEqual(saiu.alvos, []);
  const mortoPorSinal = await encerrarArvoreDoFilho({pid: 100, exitCode: null, signalCode: 'SIGKILL'}, opcoes);
  assert.deepEqual(mortoPorSinal.alvos, []);
  assert.deepEqual(chamadas, []);
  assert.equal(leituras, 0, 'nenhum pid recusado chega a listar ou sinalizar');
});

test('hora de início confere antes de sinalizar: pid reciclado não recebe sinal', async () => {
  let leituras = 0;
  /** @type {Array<[number, string]>} */
  const chamadas = [];
  const inicioOriginal = 'Wed Dec 18 10:00:01 2026';
  const inicioReciclado = 'Wed Dec 18 10:05:00 2026';
  const processos = new Map([
    [200, {pid: 200, ppid: 10, estado: 'S', inicio: 'Wed Dec 18 10:00:00 2026'}],
    [201, {pid: 201, ppid: 200, estado: 'S', inicio: inicioOriginal}],
  ]);
  /** @type {() => Array<{pid: number, ppid: number, estado: string, inicio: string}>} */
  const listar = () => {
    leituras++;
    const lista = [...processos.values()].map((processo) => ({...processo}));
    if (leituras >= 2) {
      return lista.map((processo) => (processo.pid === 201
        ? {...processo, inicio: inicioReciclado} : processo));
    }
    return lista;
  };
  /** @type {(pid: number, sinal: string) => void} */
  const matar = (pid, sinal) => {
    chamadas.push([pid, sinal]);
    if (pid === 200) processos.delete(200);
  };
  const resultado = await encerrarArvoreDoFilho({pid: 200}, {
    listarProcessos: listar, matar, tetoMs: 500, pausaMs: 10,
  });
  assert.deepEqual(chamadas, [[200, 'SIGTERM']],
    'só o pid cuja hora de início continua a mesma recebe sinal');
  assert.deepEqual(resultado.sobreviventes, []);
});

test('teimoso recebe SIGKILL depois do teto, conferindo a hora de início de novo', async () => {
  /** @type {Array<[number, string]>} */
  const chamadas = [];
  const lista = [
    {pid: 300, ppid: 11, estado: 'S', inicio: 'Wed Dec 18 10:10:00 2026'},
    {pid: 301, ppid: 300, estado: 'S', inicio: 'Wed Dec 18 10:10:01 2026'},
  ];
  const vivos = new Set([300, 301]);
  const listar = () => lista.filter((processo) => vivos.has(processo.pid))
    .map((processo) => ({...processo}));
  /** @type {(pid: number, sinal: string) => void} */
  const matar = (pid, sinal) => {
    chamadas.push([pid, sinal]);
    if (sinal === 'SIGKILL') vivos.delete(pid);
  };
  const resultado = await encerrarArvoreDoFilho({pid: 300}, {
    listarProcessos: listar, matar, tetoMs: 50, pausaMs: 10, esperaFimMs: 100,
  });
  assert.deepEqual(chamadas, [
    [301, 'SIGTERM'], [300, 'SIGTERM'],
    [301, 'SIGKILL'], [300, 'SIGKILL'],
  ], 'descendente antes do pai, TERM antes de KILL');
  assert.deepEqual(resultado.sobreviventes, []);
});
