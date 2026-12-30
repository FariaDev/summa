// @ts-check
/* Porte Tauri para a mesa do tutor (fatia tutor-mesa-correcao):
   bundle .app próprio (SUMMA_TUTORMESA_APP ou cópia fresca do bundle
   de release, nunca /Applications), HOME/casca isolados, semente do
   virgem B.7 com bounds travados (1190×763, como a fiel), sessão
   datada travada (started 1797346800000, rótulo 15/12 12:00) e a
   resposta travada de `capturas-tutor-mesa-correcao/` no fake. A
   sonda `mesacorrecao` roda um turno real, sonda os fatos do rodapé,
   despeja na mesma execução e clica copiar no fim; a foto sai com o
   clique liquidado e o clipboard é lido com pbpaste (sentinela
   prévia prova a troca). Uso:
   node scripts/provar-tauri-tutormesa.mjs <claro|escuro> */
import {execFile, spawn} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ);
const BASE = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-tutormesa-prova');
const APP_NOVO = path.join(BASE, 'SummaTauriTutorMesa.app');
const BUNDLE = path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const APP_PRONTA = process.env.SUMMA_TUTORMESA_APP || '';
const BIN = path.join(APP_PRONTA || APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const VIRGEM = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b7-prova/virgem');
const RESPOSTA = readFileSync(path.join(RAIZ_PORT, 'capturas-tutor-mesa-correcao', 'resposta-markdown.md'), 'utf8');
const SENTINELA = 'sentinela-tutormesa-correcao';

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {number} pid @returns {Promise<string>} */
function geometriaJanela(pid) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ, 'janela.swift'), String(pid)], (erro, saida) => {
      if (erro) return reject(erro);
      const texto = String(saida).trim();
      if (!texto) return reject(new Error(`janela.swift: nenhuma janela do pid ${pid}`));
      resolve(texto);
    });
  });
}

/** @param {number} pid @param {string} destino @returns {Promise<void>} */
async function fotografarJanela(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`foto-janela: ${destino}`);
}

if (!existsSync(BUNDLE) && !APP_PRONTA) throw new Error(`bundle ausente: ${BUNDLE} (build pela trava antes)`);
if (APP_PRONTA) {
  if (!existsSync(path.join(APP_PRONTA, 'Contents/MacOS/summa-nativo-tauri'))) {
    throw new Error(`SUMMA_TUTORMESA_APP sem o binário esperado: ${APP_PRONTA}`);
  }
} else {
  rmSync(APP_NOVO, {recursive: true, force: true});
  cpSync(BUNDLE, APP_NOVO, {recursive: true});
}
mkdirSync(BASE, {recursive: true});

const runtime = path.join(BASE, `casca-mesa-${tema}`);
const iso = criarBaseIsolada('provar-tauri-tutormesa');
rmSync(runtime, {recursive: true, force: true});
if (existsSync(VIRGEM)) cpSync(VIRGEM, runtime, {recursive: true});
else mkdirSync(runtime, {recursive: true});

/* Travamento da semente: bounds da fiel, caminhos do runtime próprio
   e sessão do tutor estável e datada antes do clique. */
{
  const caminhoEstado = path.join(runtime, 'estado.json');
  const estado = JSON.parse(readFileSync(caminhoEstado, 'utf8'));
  estado.study = {title: 'Lista de teste — limites', xopp: ''};
  estado.passivityNotice = true;
  estado.bounds = {x: 40, y: 50, width: 1190, height: 763};
  writeFileSync(path.join(runtime, 'janela-limites.json'),
    `${JSON.stringify({x: 40, y: 50, width: 1190, height: 763})}\n`);
  writeFileSync(caminhoEstado, `${JSON.stringify(estado)}\n`);
  const caminhoConfig = path.join(runtime, 'config.json');
  const config = JSON.parse(readFileSync(caminhoConfig, 'utf8'));
  config.runtimePath = runtime;
  config.opencodePath = '';
  for (const curso of config.courses || []) {
    curso.path = path.join(runtime, 'curso-b1');
    curso.folder = curso.path;
  }
  writeFileSync(caminhoConfig, `${JSON.stringify(config, null, 2)}\n`);
  mkdirSync(path.join(runtime, 'estudo'), {recursive: true});
  writeFileSync(path.join(runtime, 'estudo', 'tutor-sessoes.json'), `${JSON.stringify({
    counter: 1, current: 'ses_local_1',
    sessions: [{
      id: 'ses_local_1', path: 'tutor/ses_local_1', label: '15/12, 12:00', preview: '',
      started: 1797346800000, engine: 'opencode', origin: 'mesa', model: '', instruida: false,
    }],
    selecao: null, resumos: {},
  })}\n`);
}

/* A cópia do virgem traz desk.log e kept de provas antigas — sem
   limpar, a espera dos marcos casa com o log velho. */
writeFileSync(path.join(runtime, 'desk.log'), '');
rmSync(path.join(runtime, 'ggb-kept', 'sonda-estrutura.kept.json'), {force: true});

const homeIso = path.join(BASE, `home-mesa-${tema}`);
const ambiente = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1',
  SUMMA_NATIVO_CASCA_DIR: runtime,
  SUMMA_NATIVO_TEMA: tema,
  SUMMA_NATIVO_LADO_PROVA: 'mesacorrecao',
  SUMMA_NATIVO_TUTOR_FAKE: '1',
  SUMMA_NATIVO_FAKE_OPENCODE: process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs'),
  FAKE_OPENCODE_REPLY: RESPOSTA,
  FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
  LANG: 'pt_BR.UTF-8',
  LC_ALL: 'pt_BR.UTF-8',
});
mkdirSync(homeIso, {recursive: true});
mkdirSync(ambiente.TMPDIR, {recursive: true});
conferirSementeSintetica(runtime, 'Estudo (B.1)');
console.log(`env sonda=${ambiente.SUMMA_NATIVO_LADO_PROVA} tema=${ambiente.SUMMA_NATIVO_TEMA} bin=${BIN}`);
/* Sentinela via spawn+stdin (execFile com `input` trava no pbcopy). */
await new Promise((resolve) => {
  const filhoPb = spawn('pbcopy', [], {stdio: ['pipe', 'ignore', 'ignore']});
  const limitePb = setTimeout(() => { filhoPb.kill('SIGKILL'); resolve(); }, 5000);
  filhoPb.on('close', () => { clearTimeout(limitePb); resolve(); });
  filhoPb.on('error', () => { clearTimeout(limitePb); resolve(); });
  filhoPb.stdin.end(SENTINELA);
}).catch(() => null);
const filho = lancarAppIsolado(iso, BIN, ['-AppleLanguages', '(pt-BR)'], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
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

/** O desk.log do runtime isolado (linhas SUMMA_CASCA do shim). */
function lerDeskLog() {
  try {
    return readFileSync(path.join(runtime, 'desk.log'), 'utf8');
  } catch {
    return '';
  }
}

/** @param {RegExp} marca @param {number} limiteMs @returns {Promise<boolean>} */
async function esperarMarco(marca, limiteMs = 240000) {
  const limite = Date.now() + limiteMs;
  while (Date.now() < limite) {
    try {
      if (marca.test(readFileSync(path.join(runtime, 'desk.log'), 'utf8'))) return true;
    } catch { /* log ainda não existe */ }
    await esperar(500);
  }
  return false;
}

try {
  const limiteJanela = Date.now() + 45000;
  let geo = '';
  for (;;) {
    geo = await geometriaJanela(filho.pid).catch(() => '');
    if (geo) break;
    if (Date.now() > limiteJanela) throw new Error(`janela não apareceu; log: ${log.join('').slice(-600)}`);
    await esperar(500);
  }
  console.log(`janela: ${geo} (modo mesacorrecao)`);
  /* Hover real do travamento: a sonda anuncia `hover-pronto` com a
     mesa assentada; o mouse estaciona sobre a resposta (moveabs do
     gestos.swift sobre o centro do artigo, viewport [812,1,366,460]
     → [995,231]) e a sentinela no runtime libera o despejo. O foco
     programático não revela hora/copiar no WKWebView (medido). */
  const hoverPronto = await esperarMarco(/hover-pronto/, 180000);
  console.log(`sonda hover-pronto no desk.log: ${hoverPronto ? 'sim' : 'NAO em 180 s'}`);
  const partesGeo = geo.split(/\s+/);
  const [gx, gy] = String(partesGeo[1] || '').split(',').map((v) => Number(v) || 0);
  const alvoX = gx + 995;
  const alvoY = gy + 28 + 231;
  try {
    await execFileP('swift', [path.join(RAIZ, 'gestos.swift'), String(filho.pid), 'moveabs', String(alvoX), String(alvoY)]);
    console.log(`hover real: moveabs ${alvoX},${alvoY}`);
  } catch (erro) {
    console.log(`hover real FALHOU: ${String(erro).slice(0, 200)}`);
  }
  mkdirSync(path.join(runtime, 'ggb-kept'), {recursive: true});
  writeFileSync(path.join(runtime, 'ggb-kept', 'sonda-mesa-hover.kept.json'),
    `${JSON.stringify([{origin: 'student', b64: 'eA==', at: Date.now()}])}\n`);
  /* A sonda combinada despeja no fim do turno e clica copiar depois;
     a foto sai com o clique liquidado, como na fiel. */
  const copiaOk = await esperarMarco(/fimCopia/);
  console.log(`sonda mesacorrecao fimCopia no desk.log: ${copiaOk ? 'sim' : 'NAO concluída em 240 s'}`);
  await esperar(700);
  const destinoPng = process.env.TUTORMESA_PNG || path.join(BASE, `porte-tutormesa-${tema}.png`);
  await fotografarJanela(filho.pid, destinoPng);
  let pbpaste = '';
  try {
    pbpaste = String((await execFileP('pbpaste', [])).stdout);
  } catch { /* pbpaste indisponível */ }
  console.log(`clipboard: len=${pbpaste.length} sentinela=${pbpaste === SENTINELA} prefixo=${JSON.stringify(pbpaste.slice(0, 40))}`);
  const destinoProbe = process.env.PROBE_SAIDA;
  if (destinoProbe) {
    const linhas = lerDeskLog().split('\n')
      .filter((l) => /sondaMesaCorrecaoFatos|sondaMesaCorrecaoCopia/.test(l));
    mkdirSync(path.dirname(destinoProbe), {recursive: true});
    writeFileSync(destinoProbe, `${JSON.stringify({
      lado: 'porte', tema, linhas,
      pbpasteEhSentinela: pbpaste === SENTINELA,
      pbpastePrefixo: pbpaste.slice(0, 40), pbpasteLen: pbpaste.length,
    }, null, 2)}\n`);
    console.log(`probe salva: ${destinoProbe} (${linhas.length} linhas do desk.log)`);
  }
  /* O despejo da sonda vem gravado no runtime (ggb-kept, b64 do JSON):
     decodifica para o arquivo do par estrutural, se pedido. */
  const dumpSaida = process.env.TUTORMESA_DUMP;
  if (dumpSaida) {
    const kept = JSON.parse(readFileSync(path.join(runtime, 'ggb-kept', 'sonda-estrutura.kept.json'), 'utf8'));
    const despejo = Buffer.from(String(kept.at(-1)?.b64 || ''), 'base64').toString('utf8');
    mkdirSync(path.dirname(dumpSaida), {recursive: true});
    writeFileSync(dumpSaida, despejo.endsWith('\n') ? despejo : `${despejo}\n`);
    console.log(`despejo porte salvo: ${dumpSaida} (${despejo.length} chars)`);
  }
  /* Medição pré/código/KaTeX (fatia tutor-pre-mono): a sonda grava em
     ggb-kept/sonda-pre-mono.kept.json no mesmo estado do despejo. */
  const metricasSaida = process.env.MEDICAO_SAIDA;
  if (metricasSaida) {
    const kept = JSON.parse(readFileSync(path.join(runtime, 'ggb-kept', 'sonda-pre-mono.kept.json'), 'utf8'));
    const metricas = Buffer.from(String(kept.at(-1)?.b64 || ''), 'base64').toString('utf8');
    mkdirSync(path.dirname(metricasSaida), {recursive: true});
    writeFileSync(metricasSaida, metricas.endsWith('\n') ? metricas : `${metricas}\n`);
    console.log(`medicao porte salva: ${metricasSaida} (${metricas.length} chars)`);
  }
  console.log(`runtime porte: ${runtime}`);
} finally {
  await derrubar();
  const linhas = `${lerDeskLog()}\n${log.join('')}`.split('\n')
    .filter((l) => /sondaMesaCorrecao|estrutura/i.test(l));
  console.log(`--- log filtrado (${linhas.length} linhas) ---`);
  for (const linha of linhas.slice(-40)) console.log(linha);
}
