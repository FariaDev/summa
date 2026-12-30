// Provas B.6 (parte 2) na Tauri: tema escuro/claro na Aparência, troca
// pt→en→pt do idioma em tela, salvar, e o diálogo nativo de "Abrir PDF…".
// Coordenadas do gestos.swift são frações da janela (pid primeiro).
// Uso: node scripts/provar-tauri-b6b.mjs
import {spawn, execFile} from 'node:child_process';
import {mkdirSync, existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';

const PROVA = join(homedir(), 'Library/Caches/summa-nativo/casca-b6-prova');
const APP = join(PROVA, 'SummaTauriB6.app/Contents/MacOS/summa-nativo-tauri');
const iso = criarBaseIsolada('provar-tauri-b6b');
/* Runtime SOB a iso desta execução (revisão Testes M5), semeado abaixo:
   antes era a pasta fixa compartilhada com b6/b7. */
const DIR = join(iso.runtimeDir, 'virgem');
const MARCADOR_B6B = 'Cálculo ILucas';
const GESTOS = join(process.cwd(), 'scripts/gestos.swift');
mkdirSync(join(DIR, 'curso-b6b'), {recursive: true});
writeFileSync(join(DIR, 'config.json'), `${JSON.stringify({
  vaultPath: '', runtimePath: DIR, piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
  courses: [{id: 'curso-b6b', name: MARCADOR_B6B, path: join(DIR, 'curso-b6b'), color: '#graphite'}],
  hiddenCourses: [],
})}\n`);
writeFileSync(join(DIR, 'estado.json'), `${JSON.stringify({
  theme: 'light', chatWidth: 390, pdfSplit: 0.5, releaseNotesSeen: '1.5.3',
})}\n`);
conferirSementeSintetica(DIR, MARCADOR_B6B);
console.log('runtime isolado:', DIR);

function foto(nome) {
  const caminho = join(PROVA, nome);
  return new Promise((resolve) => {
    execFile('screencapture', ['-x', caminho], () => { console.log('foto:', caminho); resolve(caminho); });
  });
}
// Compilar o gestos uma vez: cada `swift gestos.swift` leva segundos e a
// janela pode perder o foco entre a ativação e o clique.
const BIN_GESTOS = '/tmp/gestos-b6';
function gestos(pid, ...ops) {
  return new Promise((resolve, reject) => {
    execFile(BIN_GESTOS, [String(pid), ...ops], (erro, _s, stderr) => {
      if (erro) reject(new Error(`gestos falhou: ${stderr}`));
      else resolve();
    });
  });
}
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
async function esperar(fn, ms, rotulo) {
  const ate = Date.now() + ms;
  while (Date.now() < ate) { if (fn()) return true; await dormir(400); }
  console.log('timeout esperando:', rotulo);
  return false;
}

const env = ambienteIsolado(iso, {SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: DIR});
delete env.SUMMA_NATIVO_CASCA_VIRGEM;
delete env.SUMMA_NATIVO_CASCA_ESCOLHA;
delete env.SUMMA_NATIVO_CASCA_CONFIRMAR;
const proc = lancarAppIsolado(iso, APP, [], {env, stdio: ['ignore', 'pipe', 'pipe']});
const linhas = [];
proc.stdout.on('data', (d) => linhas.push(String(d)));
proc.stderr.on('data', (d) => linhas.push(String(d)));
const pid = proc.pid;

try {
  await new Promise((res, rej) => execFile('swiftc', ['-O', GESTOS, '-o', BIN_GESTOS], (e, _s, se) => e ? rej(new Error(se)) : res()));
  console.log('gestos compilado');
  // Espera por sondagem (não sleep fixo): a config semeada já está no
  // disco; o poll confirma a leitura dela e a guarda exige o marcador.
  await esperar(() => {
    const cfg = join(DIR, 'config.json');
    return existsSync(cfg) && readFileSync(cfg, 'utf8').includes(MARCADOR_B6B);
  }, 30000, 'config.json semeada legível');
  exigirMateriaSintetica(readFileSync(join(DIR, 'config.json'), 'utf8'), MARCADOR_B6B);
  await gestos(pid, 'wait', '1000');
  await gestos(pid, 'cmd', '43', 'wait', '2500'); // ⌘, abre Configurações
  await foto('tauri-b6b-01-config.png');
  await gestos(pid, 'click', '0.10', '0.45', 'wait', '1500'); // "Aparência e avisos"
  await foto('tauri-b6b-02-aparencia-claro.png');
  await gestos(pid, 'click', '0.927', '0.349', 'wait', '2000'); // pill Escuro
  await foto('tauri-b6b-03-aparencia-escuro.png');
  await gestos(pid, 'click', '0.876', '0.349', 'wait', '1500'); // pill Claro
  await gestos(pid, 'click', '0.927', '0.216', 'wait', '4500'); // pill English
  await foto('tauri-b6b-05-aparencia-en.png');
  await gestos(pid, 'cmd', '43', 'wait', '2500');
  await gestos(pid, 'click', '0.10', '0.45', 'wait', '1500');
  await gestos(pid, 'click', '0.860', '0.216', 'wait', '4500'); // pill Português
  await foto('tauri-b6b-06-aparencia-pt.png');
  await gestos(pid, 'click', '0.927', '0.972', 'wait', '3000'); // Salvar
  await foto('tauri-b6b-07-mesa.png');
  await gestos(pid, 'click', '0.263', '0.716', 'wait', '3000'); // "Abrir" → diálogo nativo
  await foto('tauri-b6b-08-dialogo-nativo.png');
  await gestos(pid, 'key', '53', 'wait', '1500'); // Esc
  await foto('tauri-b6b-09-dialogo-fechado.png');
} finally {
  const cfgPath = join(DIR, 'config.json');
  if (existsSync(cfgPath)) {
    const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
    console.log('config.json tema/idioma:', JSON.stringify({tema: cfg.theme, idioma: cfg.language}));
  }
  const logPath = join(PROVA, 'tauri-b6b.log');
  writeFileSync(logPath, linhas.join(''));
  console.log('log:', logPath);
  proc.kill('SIGTERM');
  await dormir(500);
}
