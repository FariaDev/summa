// @ts-check
/* Mede no Linux a rolagem do PDF e o arrasto do divisor do tutor, com roda e mouse
   de verdade (xdotool), na 1.5.3 e no porte. Precisa de DISPLAY (Xvfb ou tela),
   xdotool e ffmpeg; o porte precisa do build com `prova-medicao`.

   node scripts/medicao/linux.mjs <binário do porte | desk/ da 1.5.3> rolar|arrastar|parado [--pdf arquivo] [--trocas 40] [--escuro] [--foto arquivo.png] [--extra roteiro.js]

   Saída: uma linha JSON. `tela_*` vem da imagem da tela (o que a pessoa vê);
   `pagina_*`, do requestAnimationFrame (a linha de execução da página). */
import {spawn, spawnSync} from 'node:child_process';
import {copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ClienteCdp, caminhoBinarioElectron} from '../captura-cdp.mjs';
import {ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica, criarBaseIsolada, encerrarCapturaIsolada, lancarAppIsolado} from '../isolamento-captura.mjs';
import {semearAbrirRedesenho} from '../semente-estado-travado.mjs';
import {conversaLonga} from './conversa-longa.mjs';
import {TELAS} from '../par-telas/index.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url)), RAIZ = path.resolve(AQUI, '..', '..');
const esperar = (/** @type {number} */ ms) => new Promise((ok) => setTimeout(ok, ms));
const [alvo = '', cena = '', ...resto] = process.argv.slice(2);
const opcao = (/** @type {string} */ nome) => { const i = resto.indexOf(`--${nome}`); return i < 0 ? undefined : resto[i + 1] ?? ''; };
if (!existsSync(alvo) || !['rolar', 'arrastar', 'parado'].includes(cena) || !process.env.DISPLAY) {
  console.error(`medicao/linux: recebido ${JSON.stringify({alvo, cena, DISPLAY: process.env.DISPLAY})}; esperado <binário ou desk/ que exista> rolar|arrastar|parado, com DISPLAY`);
  process.exit(2);
}
const fiel = existsSync(path.join(alvo, 'main.cjs'));
const tema = resto.includes('--escuro') ? 'escuro' : 'claro';
const LARGURA = 1440, ALTURA = 900;
const x = (/** @type {(string|number)[]} */ ...args) => spawnSync('xdotool', args.map(String), {encoding: 'utf8'}).stdout.trim();

const iso = criarBaseIsolada(`linux-${cena}`);
const materia = semearAbrirRedesenho(iso, /** @type {any} */ (TELAS)['tutor-sessao'], tema, 'pt');
conferirSementeSintetica(iso.runtimeDir, materia);
conversaLonga(iso.runtimeDir, Number(opcao('trocas') ?? 40));
const janela = {x: 0, y: 0, width: LARGURA, height: ALTURA};
writeFileSync(path.join(iso.runtimeDir, 'janela-limites.json'), JSON.stringify(janela));
const arquivoEstado = path.join(iso.runtimeDir, 'estado.json');
const estado = JSON.parse(readFileSync(arquivoEstado, 'utf8'));
const pdf = opcao('pdf');
if (pdf) {
  const alvoPdf = estado.pdfs[0].path;
  copyFileSync(pdf, alvoPdf);
  /* Uma folha só. Na 1.5.3 o segundo leitor existe sempre: vai recolhido. */
  const folhas = (/** @type {any[]} */ lista) => (fiel ? [lista[0], {...lista[1], minimized: true}] : lista.slice(0, 1));
  estado.pdfs = folhas(estado.pdfs);
  for (const curso of Object.values(estado.courseStates || {})) if (/** @type {any} */ (curso).pdfs) /** @type {any} */ (curso).pdfs = folhas(/** @type {any} */ (curso).pdfs);
}
writeFileSync(arquivoEstado, JSON.stringify({...estado, bounds: janela}));
if (fiel) writeFileSync(path.join(iso.runtimeDir, 'desk.json'), readFileSync(arquivoEstado));

const roteiro = path.join(iso.base, 'roteiro.js'), saida = path.join(iso.base, 'medida.json');
const extra = opcao('extra');
const codigo = `${extra ? readFileSync(extra, 'utf8') : ''}\n${readFileSync(path.join(AQUI, 'pagina-linux.js'), 'utf8')}`;
writeFileSync(roteiro, codigo);
const FAKE = path.join(RAIZ, 'testes-fakes', 'fake-opencode.mjs');
const comum = {LANG: 'pt_BR.UTF-8', LC_ALL: 'C.UTF-8'};
const app = fiel
  ? lancarAppIsolado(iso, caminhoBinarioElectron(alvo), [path.resolve(alvo), ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR', '--no-sandbox', ...(process.env.MEDIR_ELECTRON || '').split(' ').filter(Boolean)], {
    cwd: alvo, env: ambienteIsolado(iso, {...comum, LEARNING_DESK_RUNTIME: iso.runtimeDir, LEARNING_DESK_OPENCODE: FAKE, LEARNING_DESK_OPENCODE_BASE: 'http://127.0.0.1:9', XDG_RUNTIME_DIR: iso.tmpDir}), stdio: ['ignore', 'pipe', 'pipe']})
  : lancarAppIsolado(iso, path.resolve(alvo), [], {
    env: ambienteIsolado(iso, {...comum, SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: iso.runtimeDir, SUMMA_NATIVO_TEMA: tema, SUMMA_NATIVO_TUTOR_FAKE: '1', SUMMA_NATIVO_FAKE_OPENCODE: FAKE,
      SUMMA_NATIVO_CASCA_SEM_ABRIR: '1', SUMMA_NATIVO_DEBUG: '0', SUMMA_NATIVO_MEDIR_ROTEIRO: roteiro, SUMMA_NATIVO_MEDIR_SAIDA: saida}), stdio: ['ignore', 'pipe', 'pipe']});
let log = '';
for (const fio of [app.stdout, app.stderr]) fio?.on('data', (pedaco) => { log += pedaco; });

/** @type {ClienteCdp|null} */
let cdp = null;
async function ligarCdp() {
  for (let i = 0; i < 200 && !cdp; i++) {
    await esperar(150);
    const achado = /DevTools listening on ws:\/\/([^/]+)\//.exec(log);
    if (!achado) continue;
    const lista = await fetch(`http://${achado[1]}/json/list`).then((r) => r.json()).catch(() => []);
    const pagina = lista.find((/** @type {any} */ t) => t.type === 'page' && /index\.html/.test(t.url));
    if (pagina) { cdp = new ClienteCdp(pagina.webSocketDebuggerUrl); await cdp.conectar(); }
  }
  if (!cdp) throw Error(`1.5.3 sem CDP: ${log.slice(-600)}`);
  await esperar(2500);
  await cdp.avaliar(`(()=>{${codigo}\nreturn 1})()`);
}

/** Tempo de processador (s) do app e dos filhos. */
function cpu() {
  const linhas = spawnSync('ps', ['-eo', 'pid=,ppid=,cputimes=,comm='], {encoding: 'utf8'}).stdout.trim().split('\n').map((l) => l.trim().split(/\s+/));
  const nossos = new Set([String(app.pid)]);
  for (let mudou = true; mudou;) { mudou = false; for (const [pid, pai] of linhas) if (nossos.has(pai) && !nossos.has(pid)) { nossos.add(pid); mudou = true; } }
  const hz = 100;
  return [...nossos].reduce((soma, pid) => {
    try { const f = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' '); return soma + (Number(f[11]) + Number(f[12])) / hz; } catch { return soma; }
  }, 0);
}

/** Tempo (s) por linha de execução do processo da página: é o que uma placa de vídeo não tira. */
function linhas() {
  /** @type {Record<string, number>} */
  const soma = {};
  for (const pid of spawnSync('pgrep', fiel ? ['-f', 'type=renderer'] : ['-x', 'WebKitWebProces'], {encoding: 'utf8'}).stdout.trim().split('\n').filter(Boolean)) {
    if (!readFileSync(`/proc/${pid}/environ`, 'utf8').includes(iso.base)) continue;
    for (const tid of readdirSync(`/proc/${pid}/task`)) {
      try {
        const [antes, depois] = readFileSync(`/proc/${pid}/task/${tid}/stat`, 'utf8').split(/\) (?=[A-Z] )/), c = depois.split(' ');
        const nome = tid === pid ? 'pagina' : antes.split('(')[1];
        soma[nome] = (soma[nome] || 0) + (Number(c[11]) + Number(c[12])) / 100;
      } catch { /* a linha acabou no meio da leitura */ }
    }
  }
  return soma;
}

/** Quadros distintos numa faixa da tela, com o instante de cada mudança. */
function olharTela(/** @type {number[]} */ [fx, fy, fl, fa], /** @type {number} */ segundos) {
  const filho = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'x11grab', '-draw_mouse', '0', '-framerate', '60', '-video_size', `${fl}x${fa}`, '-i', `${process.env.DISPLAY}+${fx},${fy}`, '-t', String(segundos), '-f', 'framemd5', '-'], {stdio: ['ignore', 'pipe', 'ignore']});
  let texto = '';
  filho.stdout.on('data', (p) => { texto += p; });
  return new Promise((ok) => filho.on('exit', () => {
    const mudancas = [];
    let antes = '', numero = 0;
    for (const linha of texto.split('\n')) {
      if (!linha || linha.startsWith('#')) continue;
      const campos = linha.split(',').map((c) => c.trim()), t = Number(campos[1]) / 60 * 1000;
      if (campos[5] !== antes) { mudancas.push(t); antes = campos[5]; }
      numero++;
    }
    ok({mudancas, numero});
  }));
}
const p = (/** @type {number[]} */ l, /** @type {number} */ f) => l.length ? [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * f))] : 0;
const r1 = (/** @type {number} */ n) => Math.round(n * 10) / 10;

let falha = '';
/** @type {Record<string, any>} */
const fora = {};
try {
  if (fiel) await ligarCdp();
  let id = '';
  for (let i = 0; i < 100 && !id; i++) { await esperar(200); id = x('search', '--onlyvisible', '--name', 'Summa').split('\n').at(-1) || ''; }
  if (!id) throw Error(`sem janela: ${log.slice(-600)}`);
  x('windowmove', id, 0, 0, 'windowsize', id, LARGURA, ALTURA, 'windowfocus', id);
  await esperar(Number(opcao('assentar') ?? 6000));
  x('key', 'Escape'); await esperar(1500); /* a experiência de Novidades */
  const foto = opcao('foto');
  if (foto) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'x11grab', '-video_size', `${LARGURA}x${ALTURA}`, '-i', `${process.env.DISPLAY}+0,0`, '-frames:v', '1', foto]);
  /* Posições medidas na janela 1440 × 900 das duas versões. */
  const folhaX = 480, folhaY = 500, divisor = Number(opcao('divisor') ?? (fiel ? 1049 : 1008));
  x('mousemove', folhaX, folhaY); await esperar(300);
  const faixa = cena === 'arrastar' ? [560, 300, 200, 300] : [400, 200, 200, 600];
  const SEG = 4;
  const cargaAntes = cpu(), linhasAntes = linhas(), inicio = Date.now();
  const tela = olharTela(faixa, SEG + 1);
  await esperar(500);
  const g0 = Date.now();
  if (cena === 'rolar') {
    /* 25 passos de roda por segundo: quem folheia procurando um trecho. */
    x('click', '--repeat', SEG * 25, '--delay', 80, 5);
  } else if (cena === 'arrastar') {
    x('mousemove', divisor, 450, 'mousedown', 1);
    const args = [];
    for (let i = 0; i <= SEG * 60; i++) args.push('mousemove', Math.round(divisor + 60 - 60 * Math.cos(i / 60 * Math.PI)) - 0, 450, 'sleep', '0.0155');
    spawnSync('xdotool', args.map(String));
    x('mouseup', 1);
  } else await esperar(SEG * 1000);
  const g1 = Date.now();
  const linhasDepois = linhas();
  const imagem = /** @type {{mudancas: number[], numero: number}} */ (await tela);
  fora.cpu_s = r1(cpu() - cargaAntes); fora.segundos = r1((Date.now() - inicio) / 1000);
  const foto2 = opcao('foto2');
  if (foto2) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'x11grab', '-video_size', `${LARGURA}x${ALTURA}`, '-i', `${process.env.DISPLAY}+0,0`, '-frames:v', '1', foto2]);
  x('windowfocus', id, 'key', 'F9');
  let medida = null;
  for (let i = 0; i < 100 && !medida; i++) {
    await esperar(200);
    if (cdp) medida = JSON.parse(String(await cdp.avaliar('JSON.stringify(window.__medida||null)')));
    else if (existsSync(saida)) medida = JSON.parse(readFileSync(saida, 'utf8') || 'null');
  }
  if (!medida) throw Error('F9 não encerrou a medida');
  const quadros = medida.quadros.filter((/** @type {number} */ _v, /** @type {number} */ i) => i % 2);
  const vaos = [], brancos = [];
  for (let i = 1; i < quadros.length; i++) if (quadros[i] >= g0 && quadros[i - 1] <= g1) { vaos.push(quadros[i] - quadros[i - 1]); if (medida.brancos[i]) brancos.push(quadros[i] - quadros[i - 1]); }
  const dur = (g1 - g0) / 1000;
  fora.gesto_s = r1(dur);
  fora.pagina_qps = r1(vaos.length / dur); fora.pagina_p50 = r1(p(vaos, .5)); fora.pagina_p95 = r1(p(vaos, .95)); fora.pagina_max = r1(Math.max(...vaos)); fora.pagina_acima_50ms = vaos.filter((v) => v > 50).length;
  /* Com placa de vídeo o quadro custa pelo menos isto. */
  const gasto = (/** @type {RegExp} */ nome) => Object.entries(linhasDepois).reduce((t, [n, v]) => t + (nome.test(n) ? v - (linhasAntes[n] || 0) : 0), 0) * 1000 / Math.max(1, vaos.length);
  fora.principal_ms_quadro = r1(gasto(/^pagina$/)); fora.compositor_ms_quadro = r1(gasto(/ompositor/));
  const m = imagem.mudancas.filter((t) => t > 400 && t < 500 + g1 - g0), vt = m.slice(1).map((t, i) => t - m[i]);
  fora.tela_qps = r1(m.length / dur); fora.tela_p95 = r1(p(vt, .95)); fora.tela_max = r1(Math.max(0, ...vt)); fora.tela_amostras = imagem.numero;
  fora.branco_ms = r1(brancos.reduce((a, b) => a + b, 0));
  Object.assign(fora, {rolou: medida.rolou, paginas: medida.paginas, mensagens: medida.mensagens, chat: medida.chat, janela: medida.janela, folha: medida.folha, divisor: medida.divisor, gestos: medida.gestos.length / 2});
  if (medida.extra) fora.extra = medida.extra;
} catch (erro) { falha = String(/** @type {any} */ (erro)?.stack || erro); }
app.kill('SIGTERM');
await Promise.race([new Promise((ok) => app.once('exit', ok)), esperar(4000)]);
if (app.exitCode === null && app.signalCode === null) app.kill('SIGKILL');
await encerrarCapturaIsolada?.(null, [iso.runtimeDir], {raizes: [iso.base]}).catch(() => {});
if (falha) { console.error(falha, log.slice(-1500)); process.exit(1); }
console.log(JSON.stringify({alvo: fiel ? '1.5.3' : 'porte', cena, tema, ...fora}));
process.exit(0);
