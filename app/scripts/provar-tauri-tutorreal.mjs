// @ts-check
/* Porte Tauri para a tela inteira do tutor (tutor-real-tela-inteira):
   bundle .app próprio (SUMMA_TUTORREAL_APP ou cópia fresca do bundle
   de release, nunca /Applications), HOME/casca isolados, semente do
   virgem B.7 com bounds travados (1190×763, como a fiel) e SEM
   SUMMA_NATIVO_CASCA_PDF — nenhum material aberto, como a semente da
   fiel (`pdfs: []`); o rodapé `leitura-teste.pdf p. 1` da G3 era essa
   divergência de semente. Cenários: `lado`/`mesa` rodam um turno real
   e despejam na mesma execução (sondas combinadas do shim);
   `desligado` boota sem SUMMA_NATIVO_TUTOR_FAKE, com PATH sem opencode
   e despeja o estado desligado. A foto sai depois do despejo, com o
   turno liquidado. Uso:
   node scripts/provar-tauri-tutorreal.mjs <lado|mesa|desligado> <claro|escuro> */
import {execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const cenario = process.argv[2];
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
if (cenario !== 'lado' && cenario !== 'mesa' && cenario !== 'desligado') {
  throw new Error(`uso: provar-tauri-tutorreal.mjs <lado|mesa|desligado> <claro|escuro>; recebido ${cenario}`);
}
const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ);
const BASE = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-tutorreal-prova');
const APP_NOVO = path.join(BASE, 'SummaTauriTutorReal.app');
const BUNDLE = path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const APP_PRONTA = process.env.SUMMA_TUTORREAL_APP || '';
const BIN = path.join(APP_PRONTA || APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const VIRGEM = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b7-prova/virgem');
const LADO_PROVA = {lado: 'ladoestrutura', mesa: 'mesaestrutura', desligado: 'estrutura'}[cenario];
const PATH_SEM_OPENCODE = '/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin';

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

if (!existsSync(BUNDLE)) throw new Error(`bundle ausente: ${BUNDLE} (build pela trava antes)`);
if (APP_PRONTA) {
  if (!existsSync(path.join(APP_PRONTA, 'Contents/MacOS/summa-nativo-tauri'))) {
    throw new Error(`SUMMA_TUTORREAL_APP sem o binário esperado: ${APP_PRONTA}`);
  }
} else {
  rmSync(APP_NOVO, {recursive: true, force: true});
  cpSync(BUNDLE, APP_NOVO, {recursive: true});
}
mkdirSync(BASE, {recursive: true});

const runtime = path.join(BASE, `casca-${cenario}-${tema}`);
const iso = criarBaseIsolada('provar-tauri-tutorreal');
rmSync(runtime, {recursive: true, force: true});
if (existsSync(VIRGEM)) cpSync(VIRGEM, runtime, {recursive: true});
else mkdirSync(runtime, {recursive: true});

/* Travamento da semente (como o par G3/b11f5): bounds da fiel, caminhos
   do runtime próprio e sessão do tutor estável antes do clique. */
{
  const caminhoEstado = path.join(runtime, 'estado.json');
  const estado = JSON.parse(readFileSync(caminhoEstado, 'utf8'));
  /* Sem título no desligado: a linha "Vai junto" nasce sem texto nos
     dois lados (na fiel o campo da questão está vazio). */
  estado.study = {title: cenario === 'desligado' ? '' : 'Lista de teste — limites', xopp: ''};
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
  /* Sessão estável e datada nos três cenários (o boot desligado lê a
     loja para o cabeçalho, como a fiel lê as conversas): rótulo só com
     data e `started` travado igual ao da fiel (15/12/2026 12:00 BRT). */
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
   limpar, a espera do marco "fim" casa com o log velho e fotografa
   antes do turno (medido na primeira corrida desta fatia). */
writeFileSync(path.join(runtime, 'desk.log'), '');
rmSync(path.join(runtime, 'ggb-kept', 'sonda-estrutura.kept.json'), {force: true});

const desligado = cenario === 'desligado';
const homeIso = path.join(BASE, `home-${cenario}-${tema}`);
const ambiente = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1',
  SUMMA_NATIVO_CASCA_DIR: runtime,
  SUMMA_NATIVO_TEMA: tema,
  SUMMA_NATIVO_LADO_PROVA: LADO_PROVA,
  LANG: 'pt_BR.UTF-8',
  LC_ALL: 'pt_BR.UTF-8',
  ...(desligado
    ? {PATH: PATH_SEM_OPENCODE, LEARNING_DESK_OPENCODE: ''}
    : {
        SUMMA_NATIVO_TUTOR_FAKE: '1',
        SUMMA_NATIVO_FAKE_OPENCODE: process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs'),
      }),
  FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
});
mkdirSync(homeIso, {recursive: true});
mkdirSync(ambiente.TMPDIR, {recursive: true});
conferirSementeSintetica(runtime, 'Estudo (B.1)');
console.log(`env sonda=${ambiente.SUMMA_NATIVO_LADO_PROVA} tema=${ambiente.SUMMA_NATIVO_TEMA} bin=${BIN}`);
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

try {
  const limiteJanela = Date.now() + 45000;
  let geo = '';
  for (;;) {
    geo = await geometriaJanela(filho.pid).catch(() => '');
    if (geo) break;
    if (Date.now() > limiteJanela) throw new Error(`janela não apareceu; log: ${log.join('').slice(-600)}`);
    await esperar(500);
  }
  console.log(`janela: ${geo} (modo ${LADO_PROVA})`);
  /* A sonda combinada despeja ao fim do turno; esperar o marco de fim
     no desk.log (a foto sai com o turno liquidado, como na fiel). */
  const limiteFim = Date.now() + 240000;
  let fim = false;
  while (Date.now() < limiteFim && !fim) {
    try { fim = /desk\.estrutura \\?"fim\\?"/.test(readFileSync(path.join(runtime, 'desk.log'), 'utf8')); } catch { /* log ainda não existe */ }
    if (!fim) await esperar(500);
  }
  console.log(`sonda estrutura no desk.log: ${fim ? 'fim' : 'NAO concluída em 240 s'}`);
  await esperar(1200);
  const destinoPng = process.env.TUTORREAL_PNG || path.join(BASE, `porte-tutorreal-${cenario}-${tema}.png`);
  await fotografarJanela(filho.pid, destinoPng);
  console.log(`runtime porte: ${runtime}`);
} finally {
  await derrubar();
  const linhas = `${lerDeskLog()}\n${log.join('')}`.split('\n')
    .filter((l) => /sondaLado|sondaMesa|estrutura|sidechat|passivity/i.test(l));
  console.log(`--- log filtrado (${linhas.length} linhas) ---`);
  for (const linha of linhas.slice(-40)) console.log(linha);
}
