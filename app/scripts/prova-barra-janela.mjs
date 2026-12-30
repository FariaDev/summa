import {spawn} from 'node:child_process';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lancarAppIsolado, 
  ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica, criarBaseIsolada,
} from './isolamento-captura.mjs';

const [lado, tema, entrada, cenario = 'curso'] = process.argv.slice(2);
if (!['fiel', 'porte'].includes(lado) || !['claro', 'escuro'].includes(tema)
  || !entrada || !['curso', 'virgem'].includes(cenario)) {
  throw new Error('Uso: node scripts/prova-barra-janela.mjs <fiel|porte> <claro|escuro> <desk-1.5.3|binário-tauri> [virgem]');
}
const windows = process.platform === 'win32';
if (!windows && process.platform !== 'linux') throw new Error('Use um desktop Windows ou Linux.');

const alvo = path.resolve(entrada);
const binario = lado === 'fiel'
  ? path.join(alvo, 'node_modules', 'electron', 'dist', windows ? 'electron.exe' : 'electron')
  : alvo;
if (!existsSync(binario)) throw new Error(`Binário ausente: ${binario}`);

const iso = criarBaseIsolada(`barra-${lado}-${tema}`);
const runtime = iso.runtimeDir;
const marcador = 'Curso sintético B9';
const cursoId = 'barra-b9';
const curso = path.join(runtime, cursoId);
const fake = fileURLToPath(new URL('../testes-fakes/fake-opencode.mjs', import.meta.url));
const bounds = {x: 80, y: 80, width: cenario === 'virgem' ? 1200 : 1100, height: 700};
const estado = {
  courseId: cursoId, activeCourseId: cursoId, bounds, theme: tema === 'claro' ? 'light' : 'dark',
  uiLanguage: 'pt-BR', releaseNotesSeen: '2.0.0', passivityNotice: true,
};
const gravar = (nome, valor) => writeFileSync(path.join(runtime, `${nome}.json`), JSON.stringify(valor));
if (cenario === 'curso') {
  mkdirSync(curso);
  gravar('config', {
    vaultPath: runtime, runtimePath: runtime, opencodePath: fake,
    courses: [{id: cursoId, name: marcador, path: curso, color: '#4a4a4a'}],
  });
  gravar('desk', estado);
  gravar('estado', estado);
  conferirSementeSintetica(runtime, marcador);
} else {
  gravar('desk', {bounds});
  gravar('estado', {uiLanguage: 'pt-BR'});
}
gravar('janela-limites', bounds);

const ambienteBase = Object.fromEntries(Object.entries(process.env).filter(
  ([nome]) => !/^(LEARNING_DESK_|SUMMA_|WEBVIEW2_|DESK_TEST$)/i.test(nome),
));
const env = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: runtime,
  LEARNING_DESK_OPENCODE: fake,
  LEARNING_DESK_LOCALE: 'pt-BR',
  SUMMA_NO_REDIRECT: '1',
  SUMMA_NATIVO_CASCA: '1',
  SUMMA_NATIVO_CASCA_DIR: runtime,
  SUMMA_NATIVO_TEMA: tema,
  SUMMA_NATIVO_TUTOR_FAKE: '1',
  SUMMA_NATIVO_FAKE_OPENCODE: fake,
  WEBVIEW2_USER_DATA_FOLDER: windows ? iso.userDataDir : undefined,
  FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
}, {ambienteBase});
const args = lado === 'fiel' ? [alvo, ...argumentosElectronIsolados(iso)] : [];
const filho = lancarAppIsolado(iso, binario, args, {cwd: lado === 'fiel' ? alvo : path.dirname(binario), env, stdio: 'inherit'});
console.log(`pid=${filho.pid} lado=${lado} tema=${tema} cenário=${cenario}`);
console.log(cenario === 'curso'
  ? `Antes de fotografar, confira "${marcador}" no título nativo da janela desse PID.`
  : 'Cenário virgem: leia o título nativo após abrir o assistente; não fotografe.');
filho.on('error', (erro) => { console.error(erro); process.exitCode = 1; });
filho.on('exit', (codigo, sinal) => {
  console.log(`fim pid=${filho.pid} código=${codigo} sinal=${sinal}`);
  process.exitCode = codigo ?? 1;
});
