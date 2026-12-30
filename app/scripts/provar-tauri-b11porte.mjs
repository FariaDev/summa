// @ts-check
/* B.11 capturas porte — lado Tauri (WKWebView real): pares mesmo
   tamanho (bounds 1191×763 lógicos = 2382×1526 px @2x; janela mini
   360×480 lógicos = 720×960 px) nos dois temas, na base com o
   exportChat (9f24987), a R6 (47e31a9) e a R9 (b471c21) mesclados.
   Adaptado do
   script da fatia irmã `provar-tauri-b11pend.mjs` (branch
   t3/summa-tauri-b11-capturas), sem cherry-pick.
   Frentes: export (sonda exportpend: item real do ⋯; diálogo nativo
   de salvar fotografado por retângulo da janela principal e clique
   no botão Salvar por gesto — frações calibradas na foto fiel,
   sobrescrevíveis por SUMMA_B11PORTE_SAVE_RX/_RY; reserva Return),
   mini (sonda minipend: item real do ⋯ liga, botão voltar desliga
   depois da foto externa), quadro (sonda quadropend: peça sintética
   pela rota piece-publish, aberta na aba do quadro da Livre).
   Guarda dura de isolamento (incidente da fatia irmã): a semente é
   conferida em disco antes do spawn e as sondas abortam sem clicar
   se "Estudo (B.1)" não estiver visível na mesa; o script aborta sem
   fotografar se a guarda não logar `sim`. HOME/TMPDIR/CASCA_DIR são
   temporários sintéticos próprios. Cada foto é olhada antes de
   aceitar; se algo real aparecer, apagar foto+arquivo e registrar.
   Reserva sem painel: SUMMA_B11PORTE_COSTURA=1 grava direto pela
   costura SUMMA_NATIVO_CASCA_ESCOLHA em vault-sintetico/Summa (só
   toast+arquivo, sem foto do diálogo).
   Uso: node scripts/provar-tauri-b11porte.mjs <export|mini|quadro> <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {lancarAppIsolado, ambienteIsolado, criarBaseIsolada, registrarDirCascaDaProva, registrarRaizDaProva} from './isolamento-captura.mjs';
import {semearRuntimeB11Porte} from './semente-estado-travado.mjs';
import {fileURLToPath} from 'node:url';

const execFileP = promisify(execFile);
const frente = process.argv[2];
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
if (!['export', 'mini', 'quadro'].includes(frente || '')) {
  throw new Error(`frente inválida: ${frente} (export|mini|quadro)`);
}
const USAR_COSTURA = process.env.SUMMA_B11PORTE_COSTURA === '1';
const SONDA = {export: 'exportpend', mini: 'minipend', quadro: 'quadropend'}[frente];
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE_PROVA = '/tmp/summa-b11porte-prova';
const BASE = path.join(BASE_PROVA, `casca-${frente}-${tema}`);
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11porte');
const BUNDLE = path.join(BASE_PROVA, 'bundle-meu.app');
const APP_NOVO = path.join(BASE, 'SummaTauriB11Porte.app');
const BIN = path.join(APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const runtime = path.join(BASE, 'casca');
/* Base comum (fix-isolamento): raiz + pasta da casca registradas
   para o gancho de saída encerrar o serve e apagar o
   armazenamento webview desta prova. */
const iso = criarBaseIsolada('provar-tauri-b11porte', BASE);
registrarRaizDaProva(iso, BASE);
registrarDirCascaDaProva(iso, runtime);
/* `started` e `label` (só a data, formato do host fiel) alinhados à
   sessão fiel: o cabeçalho deriva "Sessão de 12/12, 05:57" nos dois
   lados (session-labels.mjs: sem assunto, usa a data de `started`). */
const T1 = frente === 'mini' ? 1797065880000 : 1797065820000;
const T2 = T1 + 300000;
const ROTULO1 = frente === 'mini' ? '12/12, 05:58' : '12/12, 05:57';
const ROTULO2 = frente === 'mini' ? '12/12, 06:03' : '12/12, 06:02';

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Nome datado fiel para a costura (`nomeArquivoExportacao` do apoio-shim). @param {Date} agora */
function nomeExportacaoCostura(agora) {
  const seguro = 'Estudo (B.1)'.replace(/[\\/:*?"<>|]+/g, '-');
  const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `Mesa — ${seguro} — ${agora.getFullYear()}-${pad(agora.getMonth() + 1)}-${pad(agora.getDate())} ${pad(agora.getHours())}.${pad(agora.getMinutes())}.md`;
}

/** Caminho do fake do OpenCode do repositório. */
function ambiente_fake_path() {
  return process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
}

/** Geometria da maior janela do pid via janela.swift. @param {number} pid @returns {Promise<string>} */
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

/** Todas as janelas do pid via janelas.swift. @param {number} pid @returns {Promise<string>} */
function listarJanelas(pid) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'janelas.swift'), String(pid)], (erro, saida) => {
      if (erro) return reject(erro);
      resolve(String(saida).trim());
    });
  });
}

/** Dimensões "L×A" de um PNG via sips. @param {string} destino @returns {Promise<string>} */
async function dimensoesPng(destino) {
  const dims = await execFileP('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', destino]);
  const largura = /pixelWidth:\s*(\d+)/.exec(String(dims.stdout))?.[1] || '?';
  const altura = /pixelHeight:\s*(\d+)/.exec(String(dims.stdout))?.[1] || '?';
  return `${largura}×${altura}`;
}

/** Foto só da maior janela (ativa o app antes — janela oculta sai preta). @param {number} pid @param {string} destino */
async function fotografarJanela(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pid)]).catch(() => null);
  await esperar(800);
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`foto-janela: ${destino} :: ${await dimensoesPng(destino)}`);
}

/** Foto rápida por retângulo da janela principal (painel modal sobre a mesa). @param {number} pid @param {string} destino */
async function fotografarRetanguloPrincipal(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pid)]).catch(() => null);
  await esperar(800);
  const partes = (await geometriaJanela(pid)).split(/\s+/);
  const retangulo = partes[1].split(',').map(Number);
  if (retangulo.length !== 4 || retangulo.some((/** @type {number} */ n) => !Number.isFinite(n))) {
    throw new Error(`geometria inesperada para o retângulo: ${JSON.stringify(partes)}`);
  }
  await execFileP('screencapture', ['-x', '-o', '-R', retangulo.join(','), destino]);
  console.log(`foto-retangulo ${retangulo.join(',')}: ${destino} :: ${await dimensoesPng(destino)}`);
}

/** Foto imediata da maior janela, sem espera de ativação (toast breve). @param {number} pid @param {string} destino */
async function fotografarRapido(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`foto-janela (rápida): ${destino} :: ${await dimensoesPng(destino)}`);
}

/** @param {number} pid @param {string[]} args uma leva do gestos.swift */
async function gestos(pid, ...args) {
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), ...args], {timeout: 60000});
}

/** Linhas do desk.log do runtime isolado (SUMMA_CASCA do shim). */
function lerDeskLog() {
  try {
    return readFileSync(path.join(runtime, 'desk.log'), 'utf8');
  } catch {
    return '';
  }
}

/** Espera um padrão no desk.log (sonda/boot) com teto. @param {RegExp} padrao @param {number} ms @returns {Promise<boolean>} */
async function esperarNoLog(padrao, ms) {
  const limite = Date.now() + ms;
  while (Date.now() < limite) {
    if (padrao.test(lerDeskLog())) return true;
    await esperar(400);
  }
  return padrao.test(lerDeskLog());
}

/** Guarda dura em disco: a semente sintética tem de conferir antes do spawn. */
function conferirSementeSintetica() {
  const config = JSON.parse(readFileSync(path.join(runtime, 'config.json'), 'utf8'));
  const estado = JSON.parse(readFileSync(path.join(runtime, 'estado.json'), 'utf8'));
  const curso = config.courses?.[0];
  const ok = curso?.id === 'curso-b1' && curso?.name === 'Estudo (B.1)'
    && config.runtimePath === runtime
    && estado.bounds?.width === 1191 && estado.bounds?.height === 763;
  console.log(`guarda de semente sintética (disco): ${ok ? 'sim' : 'NÃO'}`);
  if (!ok) throw new Error('guarda de isolamento: semente sintética não confere — abortando sem abrir o app');
}

if (!existsSync(BIN) && !existsSync(BUNDLE)) throw new Error(`bundle de prova ausente: ${BUNDLE} (build + cópia antes)`);
rmSync(APP_NOVO, {recursive: true, force: true});
cpSync(BUNDLE, APP_NOVO, {recursive: true});
mkdirSync(BASE, {recursive: true});
mkdirSync(CAPTURAS, {recursive: true});
semearRuntimeB11Porte({
  raiz: runtime, tema, opencodePath: ambiente_fake_path(),
  rotulo1: ROTULO1, rotulo2: ROTULO2, instante1Ms: T1, instante2Ms: T2,
});
conferirSementeSintetica();

const vaultSintetico = path.join(BASE, 'vault-sintetico', 'Summa');
const caminhoCostura = path.join(vaultSintetico, nomeExportacaoCostura(new Date()));
if (USAR_COSTURA) mkdirSync(vaultSintetico, {recursive: true});

const homeIso = path.join(BASE, 'home');
rmSync(homeIso, {recursive: true, force: true});
mkdirSync(homeIso, {recursive: true});
mkdirSync(path.join(BASE, 'tmp'), {recursive: true});
const ambienteSpawn = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1',
  SUMMA_NATIVO_CASCA_DIR: runtime,
  SUMMA_NATIVO_TEMA: tema,
  SUMMA_NATIVO_TUTOR_FAKE: '1',
  SUMMA_NATIVO_LADO_PROVA: SONDA,
  SUMMA_NATIVO_FAKE_OPENCODE: ambiente_fake_path(),
  CORES_FORCADAS: tema === 'escuro'
    ? 'fundo:#1f1d1a;superficie:#33302a;'
    : 'fundo:#f7f4ec;superficie:#ffffff;',
});
if (USAR_COSTURA) ambienteSpawn.SUMMA_NATIVO_CASCA_ESCOLHA = caminhoCostura;
/* Export: relógio fixo no instante da captura fiel (05:57 BRT) para o
   nome datado do arquivo e o toast casarem com o par fiel. */
if (frente === 'export') ambienteSpawn.SUMMA_NATIVO_RELOGIO_FIXO_MS = '1797065820000';
const filho = lancarAppIsolado(iso, BIN, [], {env: ambienteSpawn, stdio: ['ignore', 'pipe', 'pipe']});
const log = [];
filho.stderr.on('data', (pedaco) => log.push(String(pedaco)));
filho.stdout.on('data', (pedaco) => log.push(String(pedaco)));

/** @returns {Promise<void>} */
async function derrubar() {
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await esperar(900);
  if (filho.exitCode === null && filho.signalCode === null) {
    try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
    await esperar(400);
  }
}

/** @param {string} dir @returns {string[]} */
function listarArquivos(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

const resumo = [];
try {
  const limiteJanela = Date.now() + 45000;
  let geo = '';
  for (;;) {
    geo = await geometriaJanela(filho.pid).catch(() => '');
    if (geo) break;
    if (Date.now() > limiteJanela) throw new Error(`janela não apareceu; log: ${log.join('').slice(-600)}`);
    await esperar(500);
  }
  console.log(`janela: ${geo} frente=${frente} tema=${tema} sonda=${SONDA} modo=${USAR_COSTURA ? 'costura' : 'nativo'}`);

  /* Guarda dura de boot: a sonda só loga a guarda depois de conferir a
     matéria sintética visível; sem `sim`, aborta sem fotografar. */
  const guardaLogada = await esperarNoLog(/guarda sintetica visivel=(sim|NÃO)/, 120000);
  const guardaOk = /guarda sintetica visivel=sim/.test(lerDeskLog());
  resumo.push(`guarda sintética visível na mesa: ${guardaOk ? 'sim' : `NÃO (logada=${guardaLogada})`}`);
  console.log(resumo[resumo.length - 1]);
  if (!guardaOk) throw new Error('guarda de isolamento falhou: matéria sintética não visível — abortando sem fotografar');

  if (frente === 'export') {
    const clicado = await esperarNoLog(/item clicado/, 90000);
    resumo.push(`sondaExportPend item clicado: ${clicado ? 'sim' : 'NÃO (timeout)'}`);
    console.log(resumo[resumo.length - 1]);
    if (!clicado) throw new Error('sonda de exportar não clicou o item real do ⋯');
    const dirDestino = USAR_COSTURA ? vaultSintetico : path.join(runtime, 'exported');
    if (USAR_COSTURA) {
      /* Costura: o arquivo grava na hora do clique; o toast vem em
         seguida. Foto rápida logo após o marco do toast no log. */
      const toastLogado = await esperarNoLog(/toast=/, 90000);
      resumo.push(`sondaExportPend toast logado: ${toastLogado ? 'sim' : 'NÃO (timeout)'}`);
      console.log(resumo[resumo.length - 1]);
      await fotografarRapido(filho.pid, path.join(CAPTURAS, `tauri-${tema}-export-toast.png`));
      const arquivos = listarArquivos(dirDestino);
      resumo.push(`arquivos em vault-sintetico/Summa (costura): ${JSON.stringify(arquivos)}`);
      console.log(resumo[resumo.length - 1]);
      if (!toastLogado || arquivos.length === 0) throw new Error('costura de exportar não concluiu (toast/arquivo)');
    } else {
      await esperar(1500);
      const janelasAbertas = await listarJanelas(filho.pid).catch((e) => `erro: ${e.message}`);
      resumo.push(`janelas do pid com o diálogo aberto: ${janelasAbertas.replace(/\n/g, ' | ')}`);
      console.log(resumo[resumo.length - 1]);
      /* Instância anterior morta pelo teardown deixa o aviso "quit
         unexpectedly" do macOS pendente para o próximo lançamento, que
         sobrepõe o painel de salvar. Dispensar pelo Ignore (fração
         calibrada na foto contaminada de 2026-12-12); sem o aviso, o
         clique cai no painel e não atrapalha o Salvar. */
      await gestos(filho.pid, 'activate', 'click', '0.395', '0.482', 'wait', '1000');
      resumo.push('clique Ignore do aviso de crash pendente (0.395,0.482; inerte no painel se ausente)');
      console.log(resumo[resumo.length - 1]);
      await fotografarRetanguloPrincipal(filho.pid, path.join(CAPTURAS, `tauri-${tema}-export-dialogo.png`));
      const fracaoX = process.env.SUMMA_B11PORTE_SAVE_RX || '0.605';
      const fracaoY = process.env.SUMMA_B11PORTE_SAVE_RY || '0.577';
      await gestos(filho.pid, 'activate', 'click', fracaoX, fracaoY, 'wait', '1200');
      let arquivos = listarArquivos(dirDestino);
      if (arquivos.length === 0) {
        await gestos(filho.pid, 'key', 'return', 'wait', '1200');
        const limiteSalvar = Date.now() + 8000;
        while (arquivos.length === 0 && Date.now() < limiteSalvar) {
          await esperar(500);
          arquivos = listarArquivos(dirDestino);
        }
      }
      resumo.push(`clique Salvar em ${fracaoX},${fracaoY} (+Return reserva); arquivos em exported/: ${JSON.stringify(arquivos)}`);
      console.log(resumo[resumo.length - 1]);
      const destinoToast = path.join(CAPTURAS, `tauri-${tema}-export-toast.png`);
      await fotografarRapido(filho.pid, destinoToast).catch((e) => console.log(`foto rápida do toast falhou: ${e.message}`));
      const toastLogado = await esperarNoLog(/toast=/, 60000);
      resumo.push(`sondaExportPend toast logado: ${toastLogado ? 'sim' : 'NÃO (timeout)'}`);
      console.log(resumo[resumo.length - 1]);
      if (arquivos.length > 0) {
        const cabeca = readFileSync(path.join(dirDestino, arquivos[0]), 'utf8').split('\n').slice(0, 4).join(' | ');
        resumo.push(`cabeça do arquivo gravado: ${cabeca}`);
        console.log(resumo[resumo.length - 1]);
      }
      if (arquivos.length === 0) throw new Error('Salvar não gravou em exported/ (calibrar SUMMA_B11PORTE_SAVE_RX/_RY pela foto do diálogo)');
    }
  } else if (frente === 'quadro') {
    const ok = await esperarNoLog(/livre apos clique/, 120000);
    resumo.push(`sondaQuadroPend livre após clique: ${ok ? 'sim' : 'NÃO (timeout)'}`);
    console.log(resumo[resumo.length - 1]);
    if (!ok) throw new Error('sonda do quadro não abriu a aba Livre');
    await esperar(1800);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-quadro.png`));
  } else {
    const ligadaLogada = await esperarNoLog(/mini ligada inner=/, 120000);
    resumo.push(`sondaMiniPend mini ligada logada: ${ligadaLogada ? 'sim' : 'NÃO (timeout)'}`);
    console.log(resumo[resumo.length - 1]);
    if (!ligadaLogada) throw new Error('sonda do mini não ligou o modo mini');
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-mini-ligada.png`));
    const desligadaLogada = await esperarNoLog(/mini desligada inner=/, 120000);
    resumo.push(`sondaMiniPend mini desligada logada: ${desligadaLogada ? 'sim' : 'NÃO (timeout)'}`);
    console.log(resumo[resumo.length - 1]);
    if (!desligadaLogada) throw new Error('sonda do mini não desligou o modo mini');
    await esperar(1200);
    console.log(`janela após desligar: ${await geometriaJanela(filho.pid).catch(() => '(sem janela)')}`);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-mini-desligada.png`));
  }
} finally {
  await derrubar();
  const padrao = {
    export: /exportChat|casca-exportar|sondaExportPend|casca-dialogo/,
    mini: /casca-mini|sondaMiniPend|desk\.connect/,
    quadro: /sondaQuadroPend|quadroOpen|quadro-abrir|desk\.connect/,
  }[frente];
  const linhas = `${lerDeskLog()}\n${log.join('')}`.split('\n').filter((l) => padrao.test(l));
  const destinoLog = path.join(CAPTURAS, `tauri-${tema}-${frente}.log`);
  writeFileSync(destinoLog, [`frente=${frente} tema=${tema} modo=${USAR_COSTURA ? 'costura' : 'nativo'}`, ...resumo, ...linhas].join('\n') + '\n');
  console.log(`--- linhas ${frente} (${linhas.length}) em ${destinoLog} ---`);
  for (const linha of [`frente=${frente} tema=${tema} modo=${USAR_COSTURA ? 'costura' : 'nativo'}`, ...resumo, ...linhas]) console.log(linha);
}

