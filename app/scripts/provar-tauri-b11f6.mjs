// @ts-check
/* B.11 fatia 6 (B8#10), lado do porte: sobe a cópia isolada do bundle sob
   a sonda `prova` (`SUMMA_NATIVO_LADO_PROVA=prova`, ver DECISÃO nº 29 da
   fatia 5), que clica os botões reais da rodada — aba Plano → "Rodada
   sem dicas" → painel → Conferir → Entregar — e fotografa as três
   etapas (painel aberto, captura registrada, resultado) no tema do
   cenário. Uso: node scripts/provar-tauri-b11f6.mjs <claro|escuro>.
   Variáveis: SUMMA_B11F6_APP (bundle pronto; padrão: o do target). */
import {execFileSync, spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';
import {encerrarArvoreDoFilho} from './encerrar-arvore.mjs';

const RAIZ_PORT = path.dirname(path.dirname(url.fileURLToPath(import.meta.url)));
/* B11F6_BASE: base fora do cache interno (disco interno no piso; F2). */
const BASE = process.env.B11F6_BASE || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b11f6-prova');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas');
const tema = (process.argv[2] || '').trim().toLowerCase();
if (!['claro', 'escuro'].includes(tema)) {
  console.error('uso: node scripts/provar-tauri-b11f6.mjs <claro|escuro>');
  process.exit(2);
}
const C = path.join(BASE, `runtime-${tema}`);
const iso = criarBaseIsolada('provar-tauri-b11f6');
const HOME_ISO = path.join(BASE, `home-${tema}`);
const SAIDA = path.join(BASE, `saida-${tema}`);
const LOG = path.join(BASE, `log-${tema}.txt`);
const BUNDLE = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos/Summa.app');
const APP_PRONTA = process.env.SUMMA_B11F6_APP || '';
const APP = path.join(BASE, 'SummaTauriB11F6.app');
const BINARIO = process.env.SUMMA_B11F6_BINARIO || path.join(APP, 'Contents/MacOS/summa-nativo-tauri');
const FAKE = process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
const PDF_SINTETICO = path.join(BASE, 'pdf-sintetico.pdf');
const PASTA_CURSO = path.join(C, 'curso-b1');

/** @param {string} texto */
const registrar = (/** @type {string} */ texto) => { console.log(texto); fs.appendFileSync(LOG, `${texto}\n`); };

function garantirPdfSintetico() {
  if (!fs.existsSync(PDF_SINTETICO)) {
    execFileSync(process.execPath, [path.join(RAIZ_PORT, 'scripts/gerar-pdf-sintetico.mjs'), PDF_SINTETICO], {stdio: 'inherit'});
  }
}

function preparar() {
  fs.rmSync(C, {recursive: true, force: true});
  fs.rmSync(SAIDA, {recursive: true, force: true});
  fs.mkdirSync(C, {recursive: true});
  fs.mkdirSync(HOME_ISO, {recursive: true});
  fs.mkdirSync(SAIDA, {recursive: true});
  fs.mkdirSync(CAPTURAS, {recursive: true});
  if (fs.existsSync(path.join(PASTA_CURSO, 'material'))) fs.rmSync(path.join(PASTA_CURSO, 'material'), {recursive: true, force: true});
  fs.mkdirSync(path.join(PASTA_CURSO, 'material'), {recursive: true});
  garantirPdfSintetico();
  /* Sem config.json, o boot cai na semente sem matérias e a tela de boas-vindas
     cobre a mesa (`wantsFirstRunScreen`: needsSetup ou nenhuma matéria de
     verdade). A semente declara a matéria sintética curso-b1, como uma
     instalação já configurada. */
  fs.writeFileSync(path.join(C, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: C, piPath: '', claudePath: '', xournalPath: '',
    opencodePath: FAKE,
    courses: [{id: 'curso-b1', name: 'Estudo (B.1)', path: PASTA_CURSO, color: '#graphite'}],
    hiddenCourses: [],
  })}\n`);
  /* O modal "Novidades" (notas da versão) cobre a mesa na primeira abertura;
     marcar a 1.5.3 como vista é o estado de uma instalação que já abriu. */
  fs.writeFileSync(path.join(C, 'estado.json'), `${JSON.stringify({releaseNotesSeen: '1.5.3'})}\n`);
  /* Janela lógica 1100x700, a mesma do lado fiel (revisão de
     paridade F2; o par original media 2476x1618 px no porte). */
  fs.writeFileSync(path.join(C, 'janela-limites.json'), `${JSON.stringify({x: 40, y: 50, width: 1100, height: 700})}\n`);
  fs.writeFileSync(LOG, '');
  registrar('semente: runtime virgem isolado (o plano com a prova nasce no boot: semearPlanoSeVazio)');
  if (!fs.existsSync(APP) && !APP_PRONTA) {
    if (!fs.existsSync(BUNDLE)) throw new Error(`bundle do porte não achado em ${BUNDLE}; rode antes: CARGO_TARGET_DIR=~/Library/Caches/summa-nativo/target-tauri npx tauri build --bundles app`);
    fs.cpSync(BUNDLE, APP, {recursive: true});
    registrar(`cópia do bundle em ${APP}`);
  }
}

/** @param {number} pid */
function janelaDoProcesso(pid) {
  try {
    const saida = execFileSync('swift', [path.join(RAIZ_PORT, 'scripts/janela.swift'), String(pid)], {encoding: 'utf8', timeout: 20000});
    const id = Number((saida.match(/^(\d+)\s/) || [])[1]);
    return Number.isFinite(id) && id > 0 ? id : 0;
  } catch { return 0; }
}

/** @param {number} wid @param {string} destino */
function fotografarJanela(wid, destino) {
  if (!wid) return false;
  try {
    execFileSync('screencapture', ['-x', '-l', String(wid), destino], {timeout: 30000});
    const ok = fs.existsSync(destino) && fs.statSync(destino).size > 0;
    if (!ok) return false;
    /* Recorta a barra da janela (32pt = 64px @2x): o par F2 mede só a
       área de conteúdo (2200x1336), igual à foto de viewport do lado
       fiel — mesma janela lógica 1100x700 dos dois lados. */
    const altura = Number(execFileSync('magick', ['identify', '-format', '%h', destino], {encoding: 'utf8', timeout: 30000}).trim());
    if (altura === 1400) {
      execFileSync('magick', [destino, '-crop', '100%x1336+0+64', '+repage', destino], {timeout: 30000});
    }
    return fs.existsSync(destino) && fs.statSync(destino).size > 0;
  } catch { return false; }
}

/** Espera o marco da sonda no desk.log (gerado pelo coração do renderer). */
async function esperarMarco(marco, limiteMs) {
  const caminhoLog = path.join(C, 'desk.log');
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    try {
      const texto = fs.readFileSync(caminhoLog, 'utf8');
      if (texto.includes(marco)) return true;
    } catch { /* boot ainda escrevendo */ }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

async function main() {
  preparar();
  const binario = APP_PRONTA ? path.join(APP_PRONTA, 'Contents/MacOS/summa-nativo-tauri') : BINARIO;
  if (!fs.existsSync(binario)) throw new Error(`binário do porte não achado: ${binario}`);
  const porta = 20000 + (process.pid % 20000);
  const env = ambienteIsolado(iso, {
    SUMMA_NATIVO_RUNTIME: C,
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_DIR: C,
    SUMMA_NATIVO_CASCA_PDF: PDF_SINTETICO,
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    SUMMA_NATIVO_FAKE_OPENCODE: FAKE,
    SUMMA_NATIVO_PORTA_TUTOR: String(porta),
    SUMMA_NATIVO_LADO_PROVA: 'prova',
    SUMMA_NATIVO_TEMA: tema,
  });
  registrar(`porte b11f6: tema=${tema} binário=${binario} runtime=${C} portaTutor=${porta}`);
  conferirSementeSintetica(C, 'Estudo (B.1)');
const filho = lancarAppIsolado(iso, binario, [], {env, stdio: ['ignore', 'pipe', 'pipe']});
  let saidaProcesso = '';
  filho.stdout.on('data', (/** @type {Buffer} */ d) => { saidaProcesso += d.toString(); });
  filho.stderr.on('data', (/** @type {Buffer} */ d) => { saidaProcesso += d.toString(); });
  const etapas = [
    {marco: 'painel da prova aberto (simulado gerado)', arquivo: `casca-b11f6-painel-${tema}.png`, limiteMs: 150000, rotulo: 'painel aberto'},
    {marco: 'captura da prova registrada', arquivo: `casca-b11f6-captura-${tema}.png`, limiteMs: 300000, rotulo: 'captura registrada'},
    {marco: 'resultado da prova visível', arquivo: `casca-b11f6-resultado-${tema}.png`, limiteMs: 150000, rotulo: 'resultado visível'},
  ];
  const fotos = {};
  try {
    for (const etapa of etapas) {
      registrar(`aguardando: ${etapa.rotulo} (${etapa.marco})…`);
      const achou = await esperarMarco(etapa.marco, etapa.limiteMs);
      const destino = path.join(CAPTURAS, etapa.arquivo);
      const wid = janelaDoProcesso(filho.pid || 0);
      const tirou = achou && fotografarJanela(wid, destino);
      fotos[etapa.arquivo] = tirou;
      registrar(`${etapa.rotulo}: marco=${achou} foto=${destino} (${tirou})`);
      if (!achou) break;
    }
  } finally {
    await encerrarArvoreDoFilho(filho);
    fs.writeFileSync(path.join(SAIDA, 'stdout.txt'), saidaProcesso);
  }
  try {
    const linhas = fs.readFileSync(path.join(C, 'desk.log'), 'utf8').split('\n')
      .filter((linha) => linha.includes('sondaProva') || linha.includes('sondaLado'));
    registrar('desk.log (sonda):\n' + linhas.join('\n'));
  } catch { /* sem log */ }
  const completas = etapas.every((etapa) => fotos[etapa.arquivo]);
  registrar(`veredito porte b11f6 (${tema}): ${completas ? 'rodada completa em GUI (painel, captura, resultado)' : 'INCOMPLETO — ver marcos acima'}; fotos=${JSON.stringify(fotos)}`);
  process.exitCode = completas ? 0 : 1;
}

await main();
