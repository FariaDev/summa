// @ts-check
/* B.11 Ambitus GUI (porte): composição no app lançado — ouvinte Rust
   (`ambitus.rs`) escreve `runtime/ambitus-bridge.json` 0600 na pasta
   isolada, o cliente sintético nomeado (`testes-fakes/
   fake-ambitus-cliente.mjs`, protocolo fiel da 1.5.3) posta traços de
   tinta e a leitura volta pelo `lerTintaAmbitus` do shim na webview real
   (tutor fake determinístico); o clique real em Conferir fecha o ciclo
   poll → `/pagina-atual`. Tudo sob a guarda `isolamento-captura.mjs`
   (HOME/TMPDIR/CASCA_DIR temporários, matéria sintética conferida antes
   do spawn). Uso: node scripts/provar-tauri-b11-ambitus-gui.mjs <claro|escuro>
   Calibração do clique do Conferir por env:
   SUMMA_AMBITUS_CONF_X / SUMMA_AMBITUS_CONF_Y (frações da janela). */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {lancarAppIsolado, 
  ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, exigirMateriaSintetica,
} from './isolamento-captura.mjs';
import {semearRuntimeB11AmbitusGui} from './semente-estado-travado.mjs';

const execFileP = promisify(execFile);
const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11-ambitus-gui');
/* O target é compartilhado entre as frentes: outra thread pode
   reconstruir o bundle por cima. A prova aceita a cópia privada em
   SUMMA_AMBITUS_BUNDLE e confere os marcadores do ouvinte no binário
   antes de lançar (bundle trocado vira erro nomeado, não prova falsa). */
const BUNDLE = process.env.SUMMA_AMBITUS_BUNDLE || path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const MARCADOR = 'Curso Sintetico Ambitus B11';
const TEXTO_TINTA_FAKE = 'texto da tinta sintética B11';
/* Medido na foto da corrida 1 (2382×1526): o botão Check/Conferir do
   composer fica em ~0,745 × 0,864 da janela. */
const FRAC_CONF_X = process.env.SUMMA_AMBITUS_CONF_X || '0.745';
const FRAC_CONF_Y = process.env.SUMMA_AMBITUS_CONF_Y || '0.864';

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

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

/** @param {number} pid @returns {Promise<void>} */
async function ativar(pid) {
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pid)]).catch(() => null);
  await esperar(800);
}

/** @param {number} pid @param {string} destino @returns {Promise<void>} */
async function fotografar(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  await ativar(pid);
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`foto-janela: ${destino} (${statSync(destino).size} bytes)`);
}

/** @param {number} pid @param {...string} args @returns {Promise<void>} */
async function gestos(pid, ...args) {
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), ...args], {timeout: 60000});
}

if (!existsSync(BUNDLE)) throw new Error(`bundle ausente: ${BUNDLE} (build-macos-assinado.sh antes)`);
{
  const binarioBundle = path.join(BUNDLE, 'Contents/MacOS/summa-nativo-tauri');
  const bytes = readFileSync(binarioBundle);
  if (!bytes.includes('casca-ambitus-request') || !bytes.includes('ambitus-bridge.json')) {
    throw new Error(`bundle sem o ouvinte Ambitus: ${binarioBundle}; esperado binário da branch com ambitus.rs (markers casca-ambitus-request/ambitus-bridge.json) — reconstruir e copiar para SUMMA_AMBITUS_BUNDLE`);
  }
  console.log(`bundle conferido (ouvinte Ambitus presente): ${BUNDLE}`);
}

const iso = criarBaseIsolada(`provar-ambitus-gui-${tema}`);
const runtime = iso.runtimeDir;
const xoppSintetico = semearRuntimeB11AmbitusGui({
  raiz: runtime, tema, marcador: MARCADOR,
  opencodePath: process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs'),
});
/* Guarda dura: a pasta semeada precisa mostrar o marcador ANTES do spawn. */
conferirSementeSintetica(runtime, MARCADOR);
console.log(`guarda: semente sintética conferida em ${runtime}`);

const appCopia = path.join(iso.base, 'SummaAmbitusGui.app');
cpSync(BUNDLE, appCopia, {recursive: true});
const binario = path.join(appCopia, 'Contents/MacOS/summa-nativo-tauri');
mkdirSync(CAPTURAS, {recursive: true});

const fakeOpencode = process.env.SUMMA_NATIVO_FAKE_OPENCODE
  || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
const ambiente = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1',
  SUMMA_NATIVO_CASCA_DIR: runtime,
  SUMMA_NATIVO_TUTOR_FAKE: '1',
  SUMMA_NATIVO_TEMA: tema,
  SUMMA_NATIVO_FAKE_OPENCODE: fakeOpencode,
  FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
  FAKE_OPENCODE_REPLY: TEXTO_TINTA_FAKE,
});
const filho = lancarAppIsolado(iso, binario, [], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
const saidaProcesso = [];
filho.stdout.on('data', (pedaco) => saidaProcesso.push(String(pedaco)));
filho.stderr.on('data', (pedaco) => saidaProcesso.push(String(pedaco)));

/** @type {import('node:child_process').ChildProcess | null} */
let cliente = null;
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

/** @param {import('node:child_process').ChildProcess} proc @returns {Promise<void>} */
async function derrubar(proc) {
  try { proc.kill('SIGTERM'); } catch { /* já saiu */ }
  await esperar(900);
  if (proc.exitCode === null && proc.signalCode === null) {
    try { proc.kill('SIGKILL'); } catch { /* já saiu */ }
    await esperar(400);
  }
}

const caminhoLog = path.join(runtime, 'desk.log');
const caminhoPonte = path.join(runtime, 'runtime', 'ambitus-bridge.json');
const caminhoCliente = path.join(iso.base, 'cliente-fake.jsonl');
let modoPonte = '';
let geometria = '';

try {
  console.log(`subiu pid=${filho.pid} tema=${tema} base=${iso.base}`);
  const limiteJanela = Date.now() + 60000;
  for (;;) {
    try { geometria = await geometriaJanela(filho.pid); break; } catch { /* janela ainda não abriu */ }
    if (Date.now() > limiteJanela) throw new Error(`janela não apareceu em 60 s. Saída:\n${saidaProcesso.join('').slice(-1500)}`);
    await esperar(500);
  }
  console.log(`janela: ${geometria}`);

  const ponteNoAr = await esperarAte(() => existsSync(caminhoPonte), 60000);
  if (!ponteNoAr) throw new Error(`ambitus-bridge.json não apareceu em 60 s em ${caminhoPonte}. Log:\n${lerSeExiste(caminhoLog).slice(-1200)}`);
  modoPonte = (statSync(caminhoPonte).mode & 0o777).toString(8);
  console.log(`ponte: ${caminhoPonte} modo=${modoPonte}`);

  /* O catálogo do tutor sobe com o boot; o cliente real só lê tinta a
     pedido da pessoa, muito depois — a prova espera o boot assentar. */
  await esperar(Number(process.env.SUMMA_AMBITUS_ESPERA_MS || '8000'));
  cliente = spawn(process.execPath, [
    path.join(RAIZ_PORT, 'testes-fakes', 'fake-ambitus-cliente.mjs'),
    '--ponte', caminhoPonte, '--xopp', xoppSintetico, '--saida', caminhoCliente,
  ], {stdio: ['ignore', 'pipe', 'pipe']});
  const saidaCliente = [];
  cliente.stdout.on('data', (pedaco) => saidaCliente.push(String(pedaco)));
  cliente.stderr.on('data', (pedaco) => saidaCliente.push(String(pedaco)));

  const marcoCliente = (/** @type {string} */ evento) => lerSeExiste(caminhoCliente).includes(`"evento":"${evento}"`);
  const leituraOk = await esperarAte(() => marcoCliente('ler-tinta'), 90000);
  console.log('marco ler-tinta:', leituraOk, JSON.stringify(saidaCliente.join('').split('\n').filter(Boolean).slice(-3)));
  const envioOk = await esperarAte(() => marcoCliente('mandar-pagina'), 30000);
  console.log('marco mandar-pagina:', envioOk);
  const transporteOk = await esperarAte(
    () => lerSeExiste(caminhoLog).includes('ambitusTransporte'), 30000);
  console.log('desk.log ambitusTransporte:', transporteOk);
  /* O marcador na tela é conferido olhando as fotos; no log ele pode não
     aparecer (o nome do curso não é logado) — a guarda dura é a da semente,
     antes do spawn. */
  console.log('marcador no log/processo:', (lerSeExiste(caminhoLog) + saidaProcesso.join('')).includes(MARCADOR));
  await fotografar(filho.pid, path.join(CAPTURAS, `porte-ambitus-${tema}-apos-mandar.png`));

  /* Ciclo do Conferir: clique real no botão → poll entrega o pedido → o
     cliente fake responde pelo /pagina-atual. */
  await ativar(filho.pid);
  await gestos(filho.pid, 'click', FRAC_CONF_X, FRAC_CONF_Y);
  const pedidoOk = await esperarAte(() => marcoCliente('passo-pedido-recebido'), 25000);
  console.log('marco pedido-recebido:', pedidoOk);
  const paginaOk = await esperarAte(() => marcoCliente('pagina-atual-enviada'), 25000);
  console.log('marco pagina-atual-enviada:', paginaOk);
  await esperar(700);
  await fotografar(filho.pid, path.join(CAPTURAS, `porte-ambitus-${tema}-apos-conferir.png`));

  const resumo = {
    tema, geometria, modoPonte,
    leituraOk, envioOk, transporteOk, pedidoOk, paginaOk,
    marcosCliente: lerSeExiste(caminhoCliente).trim().split('\n').filter(Boolean),
    linhasAmbitusNoLog: lerSeExiste(caminhoLog).split('\n').filter((l) => /ambitus/i.test(l)).slice(-25),
  };
  writeFileSync(path.join(CAPTURAS, `resumo-ambitus-${tema}.json`), `${JSON.stringify(resumo, null, 1)}\n`);
  cpSync(caminhoCliente, path.join(CAPTURAS, `cliente-fake-${tema}.jsonl`));
  console.log(JSON.stringify({
    ok: leituraOk && envioOk && pedidoOk && paginaOk && modoPonte === '600',
    ...Object.fromEntries(Object.entries(resumo).filter(([k]) => k !== 'marcosCliente' && k !== 'linhasAmbitusNoLog')),
  }));
  if (!leituraOk || !envioOk || !pedidoOk || !paginaOk || modoPonte !== '600') {
    process.exitCode = 2;
  }
} finally {
  if (cliente) await derrubar(cliente);
  await derrubar(filho);
  rmSync(appCopia, {recursive: true, force: true});
  writeFileSync(path.join(iso.base, 'saida-processo.log'), saidaProcesso.join(''));
}
