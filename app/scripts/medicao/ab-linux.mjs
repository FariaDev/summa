// @ts-check
/* Compara dois ou mais binários do porte no Linux, alternando as versões a cada
   rodada: abertura, memória com PDF, uso e troca de abas. Precisa de DISPLAY e de
   binários com `prova-medicao`; só material inventado.

   node scripts/medicao/ab-linux.mjs <abertura|memoria|uso|abas> <nome=binário>... [--pdf arquivo] [--rodadas 9] [--espera 12] [--trocas 40] [--janela 1440x900] [--env NOME=valor]

   A primeira rodada aquece e fica fora. Sai a mediana e os quartis de cada medida. */
import {spawnSync} from 'node:child_process';
import {copyFileSync, existsSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, lancarAppIsolado} from '../isolamento-captura.mjs';
import {semearAbrirRedesenho} from '../semente-estado-travado.mjs';
import {conversaLonga} from './conversa-longa.mjs';
import {TELAS} from '../par-telas/index.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url)), RAIZ = path.resolve(AQUI, '..', '..');
const CENAS = ['abertura', 'memoria', 'uso', 'abas'];
const esperar = (/** @type {number} */ ms) => new Promise((ok) => setTimeout(ok, ms));
const [cena = '', ...resto] = process.argv.slice(2);
const opcao = (/** @type {string} */ nome, padrao = '') => { const i = resto.indexOf(`--${nome}`); return i < 0 ? padrao : resto[i + 1] ?? ''; };
const corte = resto.findIndex((a) => a.startsWith('--'));
const alvos = (corte < 0 ? resto : resto.slice(0, corte)).map((a) => { const i = a.indexOf('='); return {nome: a.slice(0, i), exe: path.resolve(a.slice(i + 1))}; });
const rodadas = Number(opcao('rodadas', '9')), pdf = opcao('pdf'), espera = Number(opcao('espera', '12'));
const [nomeEnv, valorEnv = ''] = opcao('env').split('=');
if (!CENAS.includes(cena) || !alvos.length || !alvos.every((a) => a.nome && existsSync(a.exe)) || !process.env.DISPLAY || !(rodadas > 0) || (pdf && !existsSync(pdf))) {
  console.error(`medicao/ab-linux: recebido ${JSON.stringify({args: process.argv.slice(2), DISPLAY: process.env.DISPLAY})}; esperado <${CENAS.join('|')}> <nome=binário que exista>..., com DISPLAY`);
  process.exit(2);
}

/** Os instantes da abertura; nas outras cenas, o roteiro comum do `pagina.js`. */
const ABERTURA = `(async()=>{
  const quadro=()=>new Promise(ok=>requestAnimationFrame(ok)),q=s=>document.querySelector(s),m={},fim=Date.now()+60000;
  const pintado=async()=>{await quadro();await new Promise(ok=>{const c=new MessageChannel();c.port1.onmessage=ok;c.port2.postMessage(0)});return Date.now()};
  const marcas={conversa_ms:()=>{const l=document.querySelectorAll('#messages .message');return l.length>1&&l[l.length-1].querySelector('.katex')},pdf_ms:()=>{const c=q('.pdf-page canvas');return c&&c.width>100}};
  while(Object.keys(m).length<2){if(Date.now()>fim){window.__medida={erro:'faltou marca: '+JSON.stringify(m)+' de '+Object.keys(marcas)};return}
    for(const n in marcas)if(!m[n]&&marcas[n]())m[n]=await pintado();await quadro()}
  for(const r of performance.getEntriesByType('mark'))if(/^summa:/.test(r.name)&&!('marca_'+r.name.slice(6) in m))m['marca_'+r.name.slice(6)]=performance.timeOrigin+r.startTime;
  m.navegou=performance.timeOrigin;
  window.__medida=m})()`;

/** PSS em MB do app e dos descendentes: o compartilhado conta dividido. */
function memoria(/** @type {number} */ raiz) {
  const linhas = spawnSync('ps', ['-eo', 'pid=,ppid=,comm='], {encoding: 'utf8'}).stdout.trim().split('\n').map((l) => l.trim().split(/\s+/));
  const nossos = new Set([String(raiz)]);
  for (let antes = 0; antes !== nossos.size;) { antes = nossos.size; for (const [pid, pai] of linhas) if (nossos.has(pai)) nossos.add(pid); }
  /** @type {Record<string, number>} */
  const m = {total_mb: 0};
  for (const [pid, , nome] of linhas) {
    if (!nossos.has(pid) || nome === 'node') continue;
    let texto = '';
    try { texto = readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'); } catch { continue; }
    const mb = Number(/^Pss:\s+(\d+)/m.exec(texto)?.[1] || 0) * 1024 / 1e6;
    m.total_mb += mb; m[`${nome}_mb`] = (m[`${nome}_mb`] || 0) + mb;
  }
  return m;
}

/** @param {string} exe @returns {Promise<Record<string, number>>} */
async function rodada(exe) {
  const iso = criarBaseIsolada(`ab-${cena}`);
  const materia = semearAbrirRedesenho(iso, /** @type {any} */ (TELAS)['tutor-sessao'], 'claro', 'pt');
  conferirSementeSintetica(iso.runtimeDir, materia);
  conversaLonga(iso.runtimeDir, Number(opcao('trocas', '40')));
  const [width, height] = opcao('janela', '1440x900').split('x').map(Number), janela = {x: 0, y: 0, width, height};
  writeFileSync(path.join(iso.runtimeDir, 'janela-limites.json'), JSON.stringify(janela));
  const arquivo = path.join(iso.runtimeDir, 'estado.json'), estado = JSON.parse(readFileSync(arquivo, 'utf8'));
  if (pdf) copyFileSync(pdf, estado.pdfs[0].path);
  writeFileSync(arquivo, JSON.stringify({...estado, bounds: janela}));
  const roteiro = path.join(iso.base, 'roteiro.js'), saida = path.join(iso.base, 'medida.json');
  writeFileSync(roteiro, ['abertura', 'memoria'].includes(cena) ? ABERTURA : `const CENA=${JSON.stringify(cena)};\n${readFileSync(path.join(AQUI, 'pagina.js'), 'utf8')}`);
  const inicio = Date.now();
  const app = /** @type {import('node:child_process').ChildProcess} */ (lancarAppIsolado(iso, exe, [], {
    env: ambienteIsolado(iso, {LANG: 'pt_BR.UTF-8', LC_ALL: 'C.UTF-8', SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: iso.runtimeDir, SUMMA_NATIVO_TEMA: 'claro', SUMMA_NATIVO_TUTOR_FAKE: '1',
      SUMMA_NATIVO_FAKE_OPENCODE: path.join(RAIZ, 'testes-fakes', 'fake-opencode.mjs'), SUMMA_NATIVO_CASCA_SEM_ABRIR: '1', SUMMA_NATIVO_DEBUG: '0',
      SUMMA_NATIVO_MEDIR_ROTEIRO: roteiro, SUMMA_NATIVO_MEDIR_SAIDA: saida, ...(nomeEnv ? {[nomeEnv]: valorEnv} : {})}),
    stdio: 'ignore',
  }));
  try {
    while (!existsSync(saida)) {
      if (app.exitCode !== null || app.signalCode !== null) throw Error(`o app fechou sozinho (${app.exitCode ?? app.signalCode})`);
      if (Date.now() - inicio > 120_000) throw Error('o roteiro não terminou em 120 s');
      await esperar(50);
    }
    await esperar(50);
    const pagina = JSON.parse(readFileSync(saida, 'utf8'));
    if (pagina.erro) throw Error(pagina.erro);
    if (cena === 'memoria') { await esperar(espera * 1000); return memoria(Number(app.pid)); }
    return Object.fromEntries(Object.entries(pagina).filter(([, v]) => typeof v === 'number').map(([n, v]) => [n, /** @type {number} */ (v) > 1e12 ? /** @type {number} */ (v) - inicio : v]));
  } finally {
    app.kill('SIGTERM');
    await Promise.race([new Promise((ok) => (app.exitCode === null && app.signalCode === null ? app.once('exit', ok) : ok(null))), esperar(5000).then(() => app.kill('SIGKILL'))]);
    await esperar(300);
    rmSync(iso.base, {recursive: true, force: true, maxRetries: 10, retryDelay: 300});
  }
}

const quartil = (/** @type {number[]} */ lista, /** @type {number} */ f) => { const l = [...lista].sort((a, b) => a - b), i = (l.length - 1) * f, b = Math.floor(i); return l[b] + ((l[b + 1] ?? l[b]) - l[b]) * (i - b); };
/** @type {Record<string, Record<string, number[]>>} */
const tudo = Object.fromEntries(alvos.map((a) => [a.nome, {}]));
for (let i = 0; i <= rodadas; i++) {
  for (const {nome, exe} of i % 2 ? [...alvos].reverse() : alvos) {
    const r = await rodada(exe).catch((erro) => { console.error(`rodada ${i} ${nome}: ${erro.message}`); return {}; });
    if (i) for (const [m, v] of Object.entries(r)) (tudo[nome][m] ||= []).push(v);
  }
}
const f = (/** @type {number} */ v) => v.toFixed(Math.abs(v) < 20 ? 2 : 0);
for (const medida of [...new Set(alvos.flatMap((a) => Object.keys(tudo[a.nome])))]) {
  console.log(`${medida.padEnd(30)} ${alvos.map(({nome}) => { const l = tudo[nome][medida] || []; return `${nome}: ${l.length ? `${f(quartil(l, .5))} [${f(quartil(l, .25))}–${f(quartil(l, .75))}] n=${l.length}` : 'sem dado'}`; }).join('   ')}`);
}
