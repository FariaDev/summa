// @ts-check
/* Sonda de fonte do popover do QR — lado PORTE Tauri (fatia
   phone-sonda-fonte). Mesmo estado travado do par phonepar
   (provar-tauri-phonepar.mjs): mesma semente mesa-limpa, mesmo boot LAN,
   SUMMA_NATIVO_LADO_PROVA=phonesonda (modo em MODOS_PROVA) — a sonda do
   shim abre o popover pelo botão real #phone-photo, assenta e grava
   `medirFontePopover` em ggb-kept/sonda-phone-fonte.kept.json. Este
   roteiro decodifica e grava capturas-phone-sonda-fonte/porte-{tema}.json.
   Bundle: SUMMA_D23_BUNDLE_APP ou o padrão do cache compartilhado.
   Uso: node scripts/provar-tauri-phone-sonda-fonte.mjs [claro|escuro|ambos] */
import {execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {networkInterfaces} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {escreverSementeMesaLimpa} from './semente-estado-travado.mjs';
import {extrairUrlSonda} from './provar-tauri-b11d23phone.mjs';

const execFileP = promisify(execFile);
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.dirname(RAIZ_SCRIPTS);
const SAIDA = path.join(RAIZ, 'capturas-phone-sonda-fonte');
const BUNDLE_APP = process.env.SUMMA_D23_BUNDLE_APP
  || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos/Summa.app');
const CURSO_ID = 'curso-b1';
const NOME_CURSO = 'Estudo (B.1)';
const FAKE = path.join(RAIZ, 'testes-fakes/fake-opencode.mjs');
const inicioSessao = (() => { const d = new Date(); d.setHours(5, 57, 0, 0); return d.getTime(); })();
const argTema = process.argv[2] || 'ambos';
const TEMAS = argTema === 'ambos' ? ['claro', 'escuro']
  : (argTema === 'claro' || argTema === 'escuro') ? [argTema] : [];
if (!TEMAS.length) { console.error(`tema=${JSON.stringify(argTema)}; esperado claro|escuro|ambos`); process.exit(2); }

/** @param {number} ms @returns {Promise<void>} */
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** @returns {string} endereço IPv4 LAN da máquina (en0 preferido). */
function enderecoLan() {
  const ifaces = networkInterfaces();
  for (const preferido of ['en0', 'en1']) {
    for (const e of ifaces[preferido] || []) {
      if ((e.family === 'IPv4' || e.family === 4) && !e.internal) return e.address;
    }
  }
  throw new Error(`endereço LAN não achado em ${JSON.stringify(Object.keys(ifaces))}; esperado um IPv4 não-interno (en0)`);
}

/** @param {number} ms @returns {string} */
function rotuloDe(ms) {
  const d = new Date(ms);
  const dois = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}, ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

/** @param {{base: string, runtimeDir: string}} iso @returns {{runtime: string}} */
function semear(iso) {
  const runtime = iso.runtimeDir;
  const vault = path.join(iso.base, 'vault-sintetico');
  const pastaCurso = path.join(iso.base, 'curso-sintetico');
  mkdirSync(path.join(vault, 'Summa'), {recursive: true});
  mkdirSync(path.join(pastaCurso, 'material'), {recursive: true});
  mkdirSync(path.join(runtime, 'estudo'), {recursive: true});
  writeFileSync(path.join(runtime, 'config.json'), JSON.stringify({
    vaultPath: vault, runtimePath: runtime, opencodePath: FAKE, uiLanguage: 'pt-BR',
    courses: [{id: CURSO_ID, name: NOME_CURSO, path: pastaCurso}],
  }, null, 1));
  const mesaLimpa = escreverSementeMesaLimpa(path.join(runtime, 'estudo'));
  writeFileSync(path.join(runtime, 'estado.json'), JSON.stringify({
    theme: 'light', uiLanguage: 'pt-BR', chatWidth: 390,
    bounds: {x: 20, y: 40, width: 1191, height: 763},
    studyPlan: mesaLimpa.plano, releaseNotesSeen: '1.5.3',
  }));
  writeFileSync(path.join(runtime, 'estudo/tutor-sessoes.json'), JSON.stringify({
    counter: 2, current: 'ses_local_1',
    sessions: [{
      id: 'ses_local_1', path: 'tutor/ses_local_1',
      started: inicioSessao, label: rotuloDe(inicioSessao), preview: '', engine: 'opencode', origin: 'mesa', model: '',
    }],
  }));
  console.log(`[semente] mesa limpa: plano só marcado; revisão due=${mesaLimpa.due} (hoje=${mesaLimpa.hoje})`);
  return {runtime};
}

/** @param {import('node:child_process').ChildProcessWithoutNullStreams | null} filho */
async function derrubarFilho(filho) {
  if (!filho?.pid) return;
  try {
    const {stdout} = await execFileP('/bin/ps', ['-o', 'pid=,ppid=', '-ax'], {timeout: 15000});
    const filhos = new Map();
    for (const linha of stdout.split('\n')) {
      const m = linha.trim().match(/^(\d+)\s+(\d+)$/);
      if (m) filhos.set(Number(m[2]), Number(m[1]));
    }
    const alvos = [filho.pid];
    let achou = true;
    while (achou) {
      achou = false;
      for (const [ppid, pid] of filhos) {
        if (alvos.includes(ppid) && !alvos.includes(pid)) { alvos.push(pid); achou = true; }
      }
    }
    for (const pid of alvos) { try { process.kill(pid, 'SIGKILL'); } catch { /* já morto */ } }
  } catch { /* ps falhou: mata o filho direto abaixo */ }
  try { filho.kill('SIGKILL'); } catch { /* já morto */ }
  await dormir(800);
}

/**
 * Uma medição de um tema no porte: boot isolado com a sonda phonesonda,
 * espera do log (QR + popover assentado + medição gravada) e leitura do
 * kept JSON.
 * @param {string} bin @param {string} tema
 * @param {{base: string, runtimeDir: string}} iso
 * @param {{runtime: string}} paths @param {string} lan
 */
async function medirTema(bin, tema, iso, paths, lan) {
  const env = ambienteIsolado(iso, {
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_DIR: paths.runtime,
    SUMMA_NATIVO_LADO_PROVA: 'phonesonda',
    SUMMA_NATIVO_PHONE_HOST: lan,
    SUMMA_NATIVO_TEMA: tema,
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    SUMMA_NATIVO_FAKE_OPENCODE: FAKE,
    LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8',
    PATH: process.env.PATH || '/usr/bin:/bin:/usr/local/bin',
  });
  const caminhoDeskLog = path.join(paths.runtime, 'desk.log');
  const inicioDeskLog = existsSync(caminhoDeskLog) ? statSync(caminhoDeskLog).size : 0;
  const lerDeskLogNovo = () => {
    if (!existsSync(caminhoDeskLog)) return '';
    const buf = readFileSync(caminhoDeskLog);
    return buf.length > inicioDeskLog ? buf.subarray(inicioDeskLog).toString('utf8') : '';
  };
  const filho = lancarAppIsolado(iso, bin, ['-AppleLanguages', '(pt-BR)'], {env, stdio: ['ignore', 'pipe', 'pipe']});
  let log = '';
  filho.stdout.on('data', (/** @type {Buffer} */ c) => { log += String(c); });
  filho.stderr.on('data', (/** @type {Buffer} */ c) => { log += String(c); });
  try {
    const esperarNoLog = async (/** @type {string} */ trecho, /** @type {string} */ rotulo) => {
      const fim = Date.now() + 90000;
      while (Date.now() < fim) {
        const texto = lerDeskLogNovo() + log;
        if (texto.includes(trecho)) return texto;
        if (filho.exitCode !== null) break;
        await dormir(400);
      }
      const tail = lerDeskLogNovo().slice(-1500) || '(sem linhas novas no desk.log)';
      throw new Error(`timeout esperando ${rotulo} (${JSON.stringify(trecho)}); desk.log=${tail}; stdout=${log.slice(-800)}`);
    };
    const textoGuarda = await esperarNoLog('guarda sintetica visivel=', 'guarda de matéria da sonda');
    try {
      exigirMateriaSintetica(textoGuarda, 'guarda sintetica visivel=sim');
    } catch (erroGuarda) {
      const linhasSonda = textoGuarda.split('\n').filter((l) => l.includes('sondaPhonePop') || l.includes('sondaPhoneFonte')).join('\n').slice(-2000);
      throw new Error(`${erroGuarda instanceof Error ? erroGuarda.message : String(erroGuarda)}; linhas da sonda:\n${linhasSonda}`);
    }
    const textoPop = await esperarNoLog('popover qr=', 'popover com QR da sonda');
    const linhaPop = textoPop.split('\n').filter((l) => l.includes('popover qr=')).pop() || '';
    console.log(`[tauri-${tema}] ${linhaPop.trim()}`);
    const url = extrairUrlSonda(linhaPop);
    if (!/^http:\/\//.test(url)) throw new Error(`URL do QR inválida na sonda: recebido ${JSON.stringify(url)} (linha ${JSON.stringify(linhaPop)}); esperado url=http://<endereço>:<porta>/<token>`);
    const textoMedicao = await esperarNoLog('medicao gravada b64=', 'medição da sonda phonesonda');
    const linhasFonte = textoMedicao.split('\n').filter((l) => l.includes('sondaPhoneFonte'));
    console.log(`[tauri-${tema}] ${linhasFonte.map((l) => l.trim()).join('\n[tauri-' + tema + '] ')}`);
    const kept = path.join(paths.runtime, 'ggb-kept/sonda-phone-fonte.kept.json');
    if (!existsSync(kept)) throw new Error(`despejo da sonda ausente: recebido sem ${kept}; esperado o arquivo das guardadas após sondaPhoneFonte gravar`);
    const itens = JSON.parse(readFileSync(kept, 'utf8'));
    const medicao = JSON.parse(Buffer.from(String(itens?.[0]?.b64 || ''), 'base64').toString('utf8'));
    if (!medicao || typeof medicao !== 'object' || !medicao.fontes || !medicao.span || !medicao.pai) {
      throw new Error(`sonda de fonte vazia/inválida no porte: recebido ${JSON.stringify(medicao)?.slice(0, 300)}; esperado {locale,fontes,span,pai}`);
    }
    if (!String(medicao.locale || '').startsWith('pt')) throw new Error(`locale do porte ≠ pt-BR em ${tema} (recebido: ${JSON.stringify(medicao.locale)}; medição recusada)`);
    const destino = path.join(SAIDA, `porte-${tema}.json`);
    writeFileSync(destino, `${JSON.stringify(medicao, null, 2)}\n`);
    console.log(`[tauri-${tema}] sonda: check=${JSON.stringify(medicao.fontes.check)} face=${JSON.stringify(medicao.fontes.efetiva)} span=${JSON.stringify(medicao.span.caixa)} pai=${JSON.stringify(medicao.pai.caixa)} -> ${destino}`);
    return medicao;
  } finally {
    await derrubarFilho(/** @type {import('node:child_process').ChildProcessWithoutNullStreams} */ (filho));
  }
}

async function principal() {
  const binOrigem = path.join(BUNDLE_APP, 'Contents/MacOS/summa-nativo-tauri');
  if (!existsSync(binOrigem)) throw new Error(`bundle do porte ausente: ${binOrigem} esperado; recebido: sem o binário — build via scripts/build-macos-assinado.sh direto antes da captura`);
  const lan = enderecoLan();
  const iso = criarBaseIsolada('provar-tauri-phone-sonda-fonte');
  const paths = semear(iso);
  conferirSementeSintetica(paths.runtime, NOME_CURSO);
  const app = path.join(iso.base, 'bundle-meu.app');
  cpSync(BUNDLE_APP, app, {recursive: true});
  const bin = path.join(app, 'Contents/MacOS/summa-nativo-tauri');
  console.log(`[isolamento] base=${iso.base} casca=${paths.runtime} lan=${lan} (temporários, apagados no fim)`);
  mkdirSync(SAIDA, {recursive: true});
  try {
    for (const tema of TEMAS) await medirTema(bin, tema, iso, paths, lan);
  } finally {
    rmSync(iso.base, {recursive: true, force: true});
    console.log('[isolamento] bases e cópia do bundle apagadas');
  }
}

principal().catch((erro) => {
  console.error(`ERRO provar-tauri-phone-sonda-fonte: ${erro instanceof Error ? erro.message : String(erro)}`);
  process.exit(1);
});
