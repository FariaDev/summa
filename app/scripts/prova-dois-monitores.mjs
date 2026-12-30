// @ts-check
/* Prova física de 2 monitores no macOS (B9#2, Duet 17/12 11:35): abre a
   fiel 1.5.3 isolada e o porte com `bounds` semeados numa posição do
   cenário e lê onde a janela nasceu (janela.swift, coordenadas globais
   CG). Cenários: `tv` = retângulo inteiro na segunda tela; `fora` =
   fora de todas as telas (a fiel cai no `placeWindow`, `desk/lib.cjs:64`).
   As telas são lidas (NSScreen) e gravadas no resultado como parte do
   estado travado; espelhamento ou uma tela só recusa a prova. Nada muda
   arranjo/resolução. Todo lançamento pelo isolamento-captura.mjs.
   Uso: node scripts/prova-dois-monitores.mjs <fiel|porte> <claro|escuro> <tv|fora> <desk-1.5.3|binário> <saida-dir> */
import {execFile} from 'node:child_process';
import {mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {derrubarArvore} from './captura-cdp.mjs';
import {
  ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica, criarBaseIsolada, lancarAppIsolado,
} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const [lado, tema, cenario, entrada, saida] = process.argv.slice(2);
if (!['fiel', 'porte'].includes(lado) || !['claro', 'escuro'].includes(tema) || !['tv', 'fora'].includes(cenario) || !entrada || !saida) {
  throw new Error(`uso: prova-dois-monitores.mjs <fiel|porte> <claro|escuro> <tv|fora> <desk|binário> <saida>; recebido ${JSON.stringify(process.argv.slice(2))}`);
}

/** @returns {Promise<{id:number,x:number,y:number,w:number,h:number,escala:number,nome:string}[]>} telas em coordenadas CG (topo-esquerda). */
async function lerTelas() {
  const js = 'ObjC.import("AppKit"); var s=$.NSScreen.screens; var p=s.objectAtIndex(0).frame.size.height; var o=[];'
    + 'for (var i=0;i<s.count;i++){var x=s.objectAtIndex(i); var f=x.frame;'
    + 'o.push({id:x.deviceDescription.objectForKey("NSScreenNumber").js, x:f.origin.x, y:p-(f.origin.y+f.size.height), w:f.size.width, h:f.size.height, escala:x.backingScaleFactor, nome:x.localizedName.js});}'
    + 'JSON.stringify(o)';
  const {stdout} = await execFileP('osascript', ['-l', 'JavaScript', '-e', js]);
  return JSON.parse(String(stdout).trim());
}

/** Retângulo do cenário: inteiro na segunda tela (`tv`) ou fora de todas (`fora`). */
function boundsDoCenario(telas) {
  const segunda = telas[1];
  if (cenario === 'tv') return {x: segunda.x + 120, y: segunda.y + 100, width: 1100, height: 700};
  const direita = Math.max(...telas.map((t) => t.x + t.w));
  return {x: direita + 500, y: 100, width: 1100, height: 700};
}

async function infoJanela(pid) {
  const {stdout} = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)]);
  const achado = /^(\d+)\s+(-?\d+),(-?\d+),(\d+),(\d+)$/.exec(String(stdout).trim());
  if (!achado) throw new Error(`janela.swift: saída ${JSON.stringify(String(stdout).trim())}; esperado "<wid> <x>,<y>,<l>,<a>"`);
  return {wid: achado[1], x: Number(achado[2]), y: Number(achado[3]), largura: Number(achado[4]), altura: Number(achado[5])};
}

const telas = await lerTelas();
if (telas.length < 2) throw new Error(`telas=${JSON.stringify(telas)}; esperado 2 telas não espelhadas (NSScreen)`);
const bounds = boundsDoCenario(telas);
const iso = criarBaseIsolada(`dois-monitores-${lado}-${tema}-${cenario}`);
const runtime = iso.runtimeDir;
const marcador = 'Curso sintético B9';
const cursoId = 'barra-b9';
const fake = fileURLToPath(new URL('../testes-fakes/fake-opencode.mjs', import.meta.url));
const estado = {courseId: cursoId, activeCourseId: cursoId, bounds, theme: tema === 'claro' ? 'light' : 'dark',
  uiLanguage: 'pt-BR', releaseNotesSeen: '2.0.0', passivityNotice: true};
const gravar = (nome, valor) => writeFileSync(path.join(runtime, `${nome}.json`), JSON.stringify(valor));
mkdirSync(path.join(runtime, cursoId));
gravar('config', {vaultPath: runtime, runtimePath: runtime, opencodePath: fake,
  courses: [{id: cursoId, name: marcador, path: path.join(runtime, cursoId), color: '#4a4a4a'}]});
gravar('desk', estado);
gravar('estado', estado);
gravar('janela-limites', bounds);
conferirSementeSintetica(runtime, marcador);

const alvo = path.resolve(entrada);
const binario = lado === 'fiel' ? path.join(alvo, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron') : alvo;
const env = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: runtime, LEARNING_DESK_OPENCODE: fake, LEARNING_DESK_LOCALE: 'pt-BR', SUMMA_NO_REDIRECT: '1',
  SUMMA_DESK_SUPPRESS_FIRST_RUN: '1', SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: runtime, SUMMA_NATIVO_TEMA: tema,
  SUMMA_NATIVO_TUTOR_FAKE: '1', SUMMA_NATIVO_FAKE_OPENCODE: fake,
});
const args = lado === 'fiel' ? [alvo, ...argumentosElectronIsolados(iso), '--lang=pt-BR'] : ['-AppleLanguages', '(pt-BR)'];
const filho = lancarAppIsolado(iso, binario, args, {cwd: lado === 'fiel' ? alvo : path.dirname(binario), env,
  detached: true, stdio: ['ignore', 'ignore', 'ignore']});
let janela = null;
try {
  const limite = Date.now() + 45000;
  while (!janela && Date.now() < limite) {
    await new Promise((r) => setTimeout(r, 1000));
    janela = await infoJanela(filho.pid).catch(() => null);
  }
  if (!janela) throw new Error(`janela do pid ${filho.pid} não apareceu em 45 s`);
  await new Promise((r) => setTimeout(r, 4000));
  janela = await infoJanela(filho.pid);
  mkdirSync(saida, {recursive: true});
  const png = path.join(saida, `${cenario}-${lado}-${tema}.png`);
  await execFileP('screencapture', ['-x', '-o', '-l', janela.wid, png]);
  const centro = {x: janela.x + janela.largura / 2, y: janela.y + janela.altura / 2};
  const telaDaJanela = telas.find((t) => centro.x >= t.x && centro.x < t.x + t.w && centro.y >= t.y && centro.y < t.y + t.h) ?? null;
  const resultado = {lado, tema, cenario, telas, boundsSemeados: bounds, janela, telaDaJanela: telaDaJanela?.nome ?? null, png: path.basename(png)};
  writeFileSync(path.join(saida, `${cenario}-${lado}-${tema}.json`), `${JSON.stringify(resultado, null, 2)}\n`);
  console.log(JSON.stringify(resultado));
} finally {
  await derrubarArvore(filho).catch(() => null);
}
