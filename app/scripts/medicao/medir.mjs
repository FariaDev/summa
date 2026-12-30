// @ts-check
/* Mede uma versão da Summa compilada com `prova-medicao`, sempre pelo
   isolamento e com material inventado. Uma cena por chamada; o resultado sai
   em linhas `strobe:metric nome=valor`, que o `strobe run` compara.

   node scripts/medicao/medir.mjs <binário> abertura|uso|abas|parada|parada-lateral|parada-coberta|parada-livro */
import {spawn, spawnSync} from 'node:child_process';
import {appendFileSync, existsSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, lancarAppIsolado} from '../isolamento-captura.mjs';
import {semearAbrirRedesenho} from '../semente-estado-travado.mjs';
import {conversaLonga} from './conversa-longa.mjs';
import {TELAS} from '../par-telas/index.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..', '..');
const CENAS = ['abertura', 'uso', 'abas', 'parada', 'parada-lateral', 'parada-coberta', 'parada-livro', 'sonda'];
const TEMPO_PARADO_S = Number(process.env.MEDIR_PARADO_S || 60);
const esperar = (/** @type {number} */ ms) => new Promise((ok) => setTimeout(ok, ms));

/** Segundos desde o último toque no teclado ou no mouse. */
function inatividade() {
  const saida = spawnSync('/usr/sbin/ioreg', ['-c', 'IOHIDSystem', '-d', '4'], {encoding: 'utf8'}).stdout;
  return Number(/"HIDIdleTime" = (\d+)/.exec(saida)?.[1] || 0) / 1e9;
}
const carga = () => Number(spawnSync('/usr/sbin/sysctl', ['-n', 'vm.loadavg'], {encoding: 'utf8'}).stdout.split(' ')[1]);

/** @returns {Map<number, {nome: string, cpu: number}>} CPU em segundos, dos processos do WebKit e do app */
function processos(/** @type {number} */ app) {
  const saida = spawnSync('/bin/ps', ['-Ao', 'pid=,time=,comm='], {encoding: 'utf8'}).stdout;
  const mapa = new Map();
  for (const linha of saida.split('\n')) {
    const [, pid, tempo, nome] = /^\s*(\d+)\s+(\S+)\s+(.*)$/.exec(linha) || [];
    if (!pid || (Number(pid) !== app && !nome.includes('com.apple.WebKit.'))) continue;
    const cpu = tempo.split(':').reduce((soma, parte) => soma * 60 + Number(parte), 0);
    mapa.set(Number(pid), {nome: Number(pid) === app ? 'app' : nome.split('/').at(-1), cpu});
  }
  return mapa;
}

/** Memória física em MB, como o Monitor de Atividade mostra. */
function memoria(/** @type {number} */ pid) {
  const saida = spawnSync('/usr/bin/footprint', ['-p', String(pid), '-f', 'bytes'], {encoding: 'utf8'}).stdout;
  return Number(/phys_footprint: (\d+)/.exec(saida)?.[1] || 0) / 1048576;
}

async function principal() {
  const [informado = '', cena = ''] = process.argv.slice(2);
  const binario = path.resolve(informado);
  if (!informado || !existsSync(binario) || !CENAS.includes(cena)) {
    console.error(`medir: recebido ${JSON.stringify(process.argv.slice(2))}; esperado <binário que exista> ${CENAS.join('|')}`);
    process.exit(2);
  }
  const iso = criarBaseIsolada(`medicao-${cena}`);
  const materia = semearAbrirRedesenho(iso, /** @type {any} */ (TELAS)[cena === 'parada-livro' ? 'livros-leitura' : 'tutor-sessao'], 'claro', 'pt');
  conferirSementeSintetica(iso.runtimeDir, materia);
  conversaLonga(iso.runtimeDir, Number(process.env.MEDIR_TROCAS || 40));
  /* A mesma janela para todas as versões: as novas encolhem a que não cabe na tela. */
  const janela = {x: 60, y: 40, width: 1192, height: 763};
  writeFileSync(path.join(iso.runtimeDir, 'janela-limites.json'), JSON.stringify(janela));
  const arquivoEstado = path.join(iso.runtimeDir, 'estado.json');
  writeFileSync(arquivoEstado, JSON.stringify({...JSON.parse(readFileSync(arquivoEstado, 'utf8')), bounds: janela}));
  const roteiro = path.join(iso.base, 'roteiro.js'), saida = path.join(iso.base, 'medida.json');
  writeFileSync(roteiro, `const CENA=${JSON.stringify(cena)};\n${process.env.MEDIR_SONDA || ''}\n${readFileSync(path.join(AQUI, 'pagina.js'), 'utf8')}`);

  const antes = new Set(processos(-1).keys());
  const cargaAntes = carga(), inicio = Date.now(), paradoAntes = inatividade();
  const app = /** @type {import('node:child_process').ChildProcess} */ (lancarAppIsolado(iso, binario, ['-AppleLanguages', '(pt-BR)'], {
    env: ambienteIsolado(iso, {
      SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: iso.runtimeDir, SUMMA_NATIVO_TEMA: 'claro',
      SUMMA_NATIVO_TUTOR_FAKE: '1', SUMMA_NATIVO_FAKE_OPENCODE: path.join(RAIZ, 'testes-fakes', 'fake-opencode.mjs'),
      SUMMA_NATIVO_CASCA_SEM_ABRIR: '1', SUMMA_NATIVO_DEBUG: '0', LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8',
      SUMMA_NATIVO_MEDIR_ROTEIRO: roteiro, SUMMA_NATIVO_MEDIR_SAIDA: saida,
    }),
    stdio: ['ignore', 'ignore', process.env.MEDIR_BRUTO ? 'inherit' : 'ignore'],
  }));
  const pid = Number(app.pid);
  if (process.env.MEDIR_PID) writeFileSync(process.env.MEDIR_PID, String(pid));
  /** @type {Record<string, number>} */
  const medidas = {};
  let falha = '';
  /** @type {import('node:child_process').ChildProcess | null} */
  let cobertura = null;
  try {
    while (!existsSync(saida)) {
      if (app.exitCode !== null || app.signalCode !== null) throw Error(`o app fechou sozinho (${app.exitCode ?? app.signalCode})`);
      if (Date.now() - inicio > 90_000) throw Error('o roteiro não terminou em 90 s');
      await esperar(100);
    }
    const pagina = JSON.parse(readFileSync(saida, 'utf8'));
    if (pagina.erro) throw Error(pagina.erro);
    if (process.env.MEDIR_BRUTO) console.log(JSON.stringify(pagina));
    if (pagina.pronta) medidas.abertura_ms = pagina.pronta - inicio;
    for (const [nome, valor] of Object.entries(pagina)) if (nome !== 'pronta' && typeof valor === 'number') medidas[nome] = valor;
    if (cena === 'parada-coberta') {
      const [, onde] = spawnSync('/usr/bin/swift', [path.join(RAIZ, 'scripts', 'janela.swift'), String(pid)], {encoding: 'utf8'}).stdout.trim().split(' ');
      const [x, y, l, a] = onde.split(',').map(Number);
      cobertura = spawn('/usr/bin/swift', [path.join(AQUI, 'cobrir.swift'), String(x - 10), String(y - 10), String(l + 20), String(a + 20)], {stdio: 'ignore'});
    }
    if (cena.startsWith('parada')) {
      await esperar(20_000);
      const nossos = () => new Map([...processos(pid)].filter(([p]) => p === pid || !antes.has(p)));
      const a = nossos(), t = Date.now();
      await esperar(TEMPO_PARADO_S * 1000);
      const b = nossos(), segundos = (Date.now() - t) / 1000;
      const gasto = (/** @type {(nome: string) => boolean} */ filtro) => [...b].filter(([, p]) => filtro(p.nome))
        .reduce((soma, [p, {cpu}]) => soma + cpu - (a.get(p)?.cpu ?? 0), 0) / segundos * 100;
      medidas.cpu_parada_pct = gasto(() => true);
      medidas.cpu_app_pct = gasto((nome) => nome === 'app');
      medidas.cpu_pagina_pct = gasto((nome) => nome.includes('WebContent'));
      medidas.cpu_gpu_pct = gasto((nome) => nome.includes('GPU'));
      medidas.memoria_mb = [...b.keys()].reduce((soma, p) => soma + memoria(p), 0);
    }
  } catch (erro) {
    falha = String(/** @type {any} */ (erro)?.message || erro);
  } finally {
    cobertura?.kill('SIGTERM');
    app.kill('SIGTERM');
    await new Promise((ok) => (app.exitCode === null && app.signalCode === null ? app.once('exit', ok) : ok(null)));
    rmSync(iso.base, {recursive: true, force: true});
  }
  const usado = inatividade() < (Date.now() - inicio) / 1000;
  console.log(`condições: carga ${cargaAntes} → ${carga()}; parado ${paradoAntes.toFixed(0)} s antes; ${usado ? 'MAC EM USO: descartar' : 'sem uso no meio'}`);
  if (falha) { console.error(`medir: ${falha}`); process.exit(1); }
  for (const [nome, valor] of Object.entries(medidas)) console.log(`strobe:metric ${nome}=${valor.toFixed(3)}`);
  if (process.env.MEDIR_DIARIO) appendFileSync(process.env.MEDIR_DIARIO, `${JSON.stringify({versao: process.env.MEDIR_NOME, cena, usado, carga: cargaAntes, parado: Math.round(paradoAntes), ...medidas})}\n`);
  if (usado && process.env.MEDIR_MESMO_EM_USO !== '1') process.exit(3);
}

await principal();
