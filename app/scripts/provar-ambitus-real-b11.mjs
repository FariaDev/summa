// @ts-check
/* B.11 Ambitus GUI (cliente REAL): o app `/Applications/Ambitus.app`
   (build/setup-release-2026-09-03…, conferido no disco) contra o ouvinte
   do porte lançado sob a guarda `isolamento-captura.mjs`. O Ambitus real
   recebe HOME/XDG temporários (config própria isolada) e
   `LEARNING_DESK_RUNTIME` apontando ao runtime semeado do porte — onde o
   ouvinte Rust escreve o `ambitus-bridge.json`. Prova nomeada pelo log:
   poll do poller real liga o link (`ambitus: conectado`) e o clique em
   Conferir no porte é respondido pelo cliente real (`/pagina-atual`).
   O botão "enviar página" do Ambitus é clicado quando
   SUMMA_AMBITUS_REAL_SEND_X/Y (frações da janela dele) são dadas.
   Uso: SUMMA_AMBITUS_BUNDLE=<bundle privado> node
   scripts/provar-ambitus-real-b11.mjs <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {lancarAppIsolado, 
  ambienteIsolado, conferirSementeSintetica, criarBaseIsolada,
} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11-ambitus-gui');
const AMBITUS_BIN = '/Applications/Ambitus.app/Contents/MacOS/Ambitus';
const BUNDLE = process.env.SUMMA_AMBITUS_BUNDLE || path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const MARCADOR = 'Curso Sintetico Ambitus B11';
const TEXTO_TINTA_FAKE = 'texto da tinta sintética B11';

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));
/** @param {string} caminho @returns {string} */
function lerSeExiste(caminho) {
  try { return readFileSync(caminho, 'utf8'); } catch { return ''; }
}
/** @param {() => boolean} condicao @param {number} limiteMs @returns {Promise<boolean>} */
async function esperarAte(condicao, limiteMs) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    if (condicao()) return true;
    await esperar(400);
  }
  return condicao();
}
/** @param {number} pid @returns {Promise<string>} */
function geometriaJanela(pid) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], (erro, saida) => {
      if (erro) return reject(erro);
      const texto = String(saida).trim();
      if (!texto) return reject(new Error(`janela.swift: nenhuma janela do pid ${pid}`));
      resolve(texto);
    });
  });
}
/** @param {number} pid @param {string} destino @returns {Promise<void>} */
async function fotografar(pid, destino) {
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pid)]).catch(() => null);
  await esperar(800);
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  mkdirSync(path.dirname(destino), {recursive: true});
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`foto-janela: ${destino} (${statSync(destino).size} bytes)`);
}
/** @param {number} pid @param {...string} args @returns {Promise<void>} */
async function gestos(pid, ...args) {
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), ...args], {timeout: 60000});
}

if (!existsSync(AMBITUS_BIN)) {
  throw new Error(`Ambitus real ausente: ${AMBITUS_BIN}; esperado app instalado (procurado em /Applications)`);
}
if (!existsSync(BUNDLE)) throw new Error(`bundle do porte ausente: ${BUNDLE}`);
{
  const bytes = readFileSync(path.join(BUNDLE, 'Contents/MacOS/summa-nativo-tauri'));
  if (!bytes.includes('casca-ambitus-request')) {
    throw new Error('bundle sem o ouvinte Ambitus (target compartilhado trocou o bundle?); reconstruir e usar SUMMA_AMBITUS_BUNDLE privado');
  }
}

const iso = criarBaseIsolada(`provar-ambitus-real-${tema}`);
const runtime = iso.runtimeDir;
{
  const pastaCurso = path.join(runtime, 'curso-b1');
  mkdirSync(pastaCurso, {recursive: true});
  const fakeOpencode = process.env.SUMMA_NATIVO_FAKE_OPENCODE
    || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
  writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: runtime, piPath: '', claudePath: '', xournalPath: '',
    opencodePath: fakeOpencode,
    courses: [{id: 'curso-b1', name: MARCADOR, path: pastaCurso, color: '#graphite'}],
    hiddenCourses: [],
  }, null, 2)}\n`);
  writeFileSync(path.join(runtime, 'estado.json'), `${JSON.stringify({
    uiLanguage: 'pt-BR',
    theme: tema === 'escuro' ? 'dark' : 'light',
    chatWidth: 390, pdfSplit: 0.5, passivityNotice: true, releaseNotesSeen: '1.5.3',
    courseId: 'curso-b1', activeCourseId: 'curso-b1',
    inkReading: true,
    modelDefault: {provider: 'opencode', id: 'gpt-5.5'},
    bounds: {x: 69, y: 49, width: 1191, height: 763},
    study: {title: MARCADOR, xopp: ''},
  }, null, 2)}\n`);
  writeFileSync(path.join(runtime, 'desk.json'), `${JSON.stringify({
    uiLanguage: 'pt-BR',
    theme: tema === 'escuro' ? 'dark' : 'light',
    chatWidth: 390, pdfSplit: 0.5, passivityNotice: true, releaseNotesSeen: '1.5.3',
  }, null, 2)}\n`);
  writeFileSync(path.join(runtime, 'caderno-sintetico-ambitus.xopp'),
    'xopp sintético da prova B.11 Ambitus GUI (lado real não abre este arquivo)\n');
}
conferirSementeSintetica(runtime, MARCADOR);
console.log(`guarda: semente conferida em ${runtime}`);

const appCopia = path.join(iso.base, 'SummaAmbitusReal.app');
cpSync(BUNDLE, appCopia, {recursive: true});
const binario = path.join(appCopia, 'Contents/MacOS/summa-nativo-tauri');
mkdirSync(CAPTURAS, {recursive: true});
const fakeOpencode = process.env.SUMMA_NATIVO_FAKE_OPENCODE
  || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
const filho = lancarAppIsolado(iso, binario, [], {
  env: ambienteIsolado(iso, {
    SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: runtime,
    SUMMA_NATIVO_TUTOR_FAKE: '1', SUMMA_NATIVO_TEMA: tema,
    SUMMA_NATIVO_FAKE_OPENCODE: fakeOpencode,
    FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
    FAKE_OPENCODE_REPLY: TEXTO_TINTA_FAKE,
  }),
  stdio: ['ignore', 'pipe', 'pipe'],
});
const saidaProcesso = [];
filho.stdout.on('data', (pedaco) => saidaProcesso.push(String(pedaco)));
filho.stderr.on('data', (pedaco) => saidaProcesso.push(String(pedaco)));

const isoAmbitus = criarBaseIsolada(`ambitus-real-${tema}`);
/** @type {import('node:child_process').ChildProcess | null} */
let ambitus = null;

/** @param {string} texto @param {RegExp} padrao @returns {number} contagem */
function contar(texto, padrao) {
  const global = padrao.global ? padrao : new RegExp(padrao.source, `${padrao.flags}g`);
  return [...texto.matchAll(global)].length;
}

const caminhoLog = path.join(runtime, 'desk.log');
const caminhoPonte = path.join(runtime, 'runtime', 'ambitus-bridge.json');
try {
  const limiteJanela = Date.now() + 60000;
  for (;;) {
    try { await geometriaJanela(filho.pid); break; } catch { /* subindo */ }
    if (Date.now() > limiteJanela) throw new Error(`janela do porte não apareceu. Saída:\n${saidaProcesso.join('').slice(-1200)}`);
    await esperar(500);
  }
  if (!await esperarAte(() => existsSync(caminhoPonte), 60000)) {
    throw new Error(`ponte não apareceu em ${caminhoPonte}. Log:\n${lerSeExiste(caminhoLog).slice(-1200)}`);
  }
  console.log(`ponte do porte: ${caminhoPonte} modo=${(statSync(caminhoPonte).mode & 0o777).toString(8)}`);
  await esperar(8000);

  ambitus = lancarAppIsolado(isoAmbitus, AMBITUS_BIN, [`--user-data-dir=${isoAmbitus.userDataDir}`], {
    env: ambienteIsolado(isoAmbitus, {LEARNING_DESK_RUNTIME: path.join(runtime, 'runtime')}),
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const saidaAmbitus = [];
  ambitus.stdout.on('data', (pedaco) => saidaAmbitus.push(String(pedaco)));
  ambitus.stderr.on('data', (pedaco) => saidaAmbitus.push(String(pedaco)));
  console.log(`ambitus real pid=${ambitus.pid} runtime=${path.join(runtime, 'runtime')}`);

  const conectado = await esperarAte(
    () => lerSeExiste(caminhoLog).includes('ambitus: conectado'), 90000);
  console.log('log ambitus: conectado (poll do cliente real):', conectado);
  await fotografar(ambitus.pid, path.join(CAPTURAS, `ambitus-real-${tema}-janela.png`));

  /* Conferir no porte: o poller REAL responde /pagina-atual. */
  const antesPagina = contar(lerSeExiste(caminhoLog), /pagina-atual (pronto|sem-pagina)/i);
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(filho.pid)]).catch(() => null);
  await esperar(800);
  await gestos(filho.pid, 'click',
    process.env.SUMMA_AMBITUS_CONF_X || '0.745',
    process.env.SUMMA_AMBITUS_CONF_Y || '0.864');
  const respondeu = await esperarAte(
    () => contar(lerSeExiste(caminhoLog), /pagina-atual (pronto|sem-pagina)/i) > antesPagina
      || /POST \/pagina-atual -> 200/.test(lerSeExiste(caminhoLog)),
    40000);
  console.log('cliente real respondeu o pedido:', respondeu);
  await esperar(700);
  await fotografar(filho.pid, path.join(CAPTURAS, `porte-real-${tema}-apos-conferir.png`));

  /* Botão de enviar página do Ambitus real (opcional, calibrado por env). */
  let envioReal = 'nao-tentado';
  if (process.env.SUMMA_AMBITUS_REAL_SEND_X && process.env.SUMMA_AMBITUS_REAL_SEND_Y) {
    const antesEnvio = contar(lerSeExiste(caminhoLog), /onAmbitusPage/i);
    await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(ambitus.pid)]).catch(() => null);
    await esperar(800);
    await gestos(ambitus.pid, 'click', process.env.SUMMA_AMBITUS_REAL_SEND_X, process.env.SUMMA_AMBITUS_REAL_SEND_Y);
    const okEnvio = await esperarAte(
      () => contar(lerSeExiste(caminhoLog), /onAmbitusPage/i) > antesEnvio, 30000);
    envioReal = okEnvio ? 'ok' : 'sem-evidence-no-log';
    await fotografar(filho.pid, path.join(CAPTURAS, `porte-real-${tema}-apos-enviar.png`));
  }

  const resumo = {
    tema,
    conectadoPeloReal: conectado,
    respondeuPedido: respondeu,
    envioReal,
    linhasAmbitusNoLog: lerSeExiste(caminhoLog).split('\n').filter((l) => /ambitus/i.test(l)).slice(-30),
    saidaAmbitus: saidaAmbitus.join('').slice(-1500),
  };
  writeFileSync(path.join(CAPTURAS, `resumo-real-${tema}.json`), `${JSON.stringify(resumo, null, 1)}\n`);
  console.log(JSON.stringify({
    ok: conectado && respondeu, tema, envioReal,
    linhas: resumo.linhasAmbitusNoLog.length,
  }));
  if (!conectado || !respondeu) process.exitCode = 2;
} finally {
  if (ambitus?.pid) {
    try { process.kill(-ambitus.pid, 'SIGTERM'); } catch { try { ambitus.kill('SIGTERM'); } catch { /* já saiu */ } }
    await esperar(900);
    try { process.kill(-ambitus.pid, 'SIGKILL'); } catch { /* já saiu */ }
  }
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await esperar(900);
  if (filho.exitCode === null) { try { filho.kill('SIGKILL'); } catch { /* já saiu */ } }
  rmSync(appCopia, {recursive: true, force: true});
  writeFileSync(path.join(iso.base, 'saida-processo.log'), saidaProcesso.join(''));
}
