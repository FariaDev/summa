// @ts-check
/* Mede o lado PORTE Tauri do catálogo OpenCode na cópia isolada (fatia
   opencode-catalogo): lança o .app por lancarAppIsolado com XDG na cópia
   (nunca os reais) e o modo de prova `catalogo` (shim-boot + allowlist do
   Rust) faz a mesma sequência da sonda da fiel: 4 connects, seleções de 7
   modelos grátis antes/depois de settings({}) e DOM de título/Plano.
   Remove SUMMA_NATIVO_SEM_REDE só neste lançamento para a lista Zen ao vivo
   valer no aviso "pode ter saído do plano gratuito" (registrado no
   RESULTADO). Nunca envia prompt. Uso:
   node scripts/provar-tauri-opencode-catalogo.mjs --binario <app> \
     --copia <xdg> --saida <dir> [--tema claro|escuro] */
import {execFile} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada,
  encerrarOpencodeServeDaBaseSincrono, exigirSemServeSobrevivente, registrarRaizDaProva,
} from './isolamento-captura.mjs';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const CURSO = 'Curso sintético — opencode real';
const argv = process.argv.slice(2);
const valor = (nome) => (argv.includes(nome) ? argv[argv.indexOf(nome) + 1] : '');
const binario = valor('--binario');
const copia = valor('--copia');
const saida = valor('--saida');
const tema = valor('--tema') === 'escuro' ? 'escuro' : 'claro';
if (!binario || !copia || !saida) throw new Error('uso: --binario <app> --copia <pasta xdg> --saida <dir> [--tema claro|escuro]');
mkdirSync(saida, {recursive: true});
const base = path.join(copia, `base-probe-porte-${Date.now()}`);
mkdirSync(base, {recursive: true});
const iso = criarBaseIsolada('cat-porte', base);
const xdgDataCopia = path.join(copia, 'xdg-data');
const xdgConfigCopia = path.join(copia, 'xdg-config');
registrarRaizDaProva(iso, xdgDataCopia);
registrarRaizDaProva(iso, xdgConfigCopia);
const BINARIO_OPENCODE_REAL = path.join(process.env.HOME || '', '.opencode/bin/opencode');
if (!existsSync(BINARIO_OPENCODE_REAL)) throw new Error(`OpenCode ausente: ${BINARIO_OPENCODE_REAL}`);

const pastaCurso = path.join(iso.runtimeDir, 'curso');
mkdirSync(pastaCurso, {recursive: true});
writeFileSync(path.join(iso.runtimeDir, 'config.json'), JSON.stringify({
  vaultPath: iso.runtimeDir, runtimePath: iso.runtimeDir, opencodePath: BINARIO_OPENCODE_REAL,
  courses: [{id: 'curso-opencode-real', name: CURSO, path: pastaCurso, folder: pastaCurso,
    workspaceId: 'curso-opencode-real', color: '#graphite',
    live: {structure: [{id: 'leitura-1', label: 'Enunciado', type: 'pdf'}]}}],
  desk: {panels: {'curso-opencode-real': [{label: 'Formulário & apoio', toggle: 'Formulário'}]}},
}));
writeFileSync(path.join(iso.runtimeDir, 'estado.json'), JSON.stringify({
  theme: tema === 'escuro' ? 'dark' : 'light', releaseNotesSeen: '1.5.3',
  setupCompleted: true, courseId: 'curso-opencode-real', uiLanguage: 'pt-BR',
}));
writeFileSync(path.join(iso.runtimeDir, 'janela-limites.json'), JSON.stringify({x: 40, y: 50, width: 1100, height: 700}));
mkdirSync(path.join(iso.runtimeDir, 'estudo'), {recursive: true});
writeFileSync(path.join(iso.runtimeDir, 'estudo', 'tutor-sessoes.json'), JSON.stringify({
  counter: 0, current: '', sessions: [], selecao: null, resumos: {},
}));
conferirSementeSintetica(iso.runtimeDir, CURSO);
/** @type {Record<string, string>} */
const env = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_TEMA: tema, SUMMA_NATIVO_TUTOR_FAKE: '0',
  SUMMA_NATIVO_LADO_PROVA: 'catalogo', LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8',
  OPENCODE_DISABLE_AUTOUPDATE: '1', SUMMA_NATIVO_CAPTURA_FIXTURE: '0',
});
env.XDG_DATA_HOME = xdgDataCopia;
env.XDG_CONFIG_HOME = xdgConfigCopia;
/* Pedido: para medir o aviso "pode ter saído do plano gratuito" a lista Zen
   ao vivo precisa ser consultada — marcador removido só neste lançamento. */
delete env.SUMMA_NATIVO_SEM_REDE;
for (const k of Object.keys(env)) {
  if (/^(LEARNING_DESK_(OPENCODE|RUNTIME)|OPENAI_API_KEY|OPENCODE_(API_KEY|CONFIG|CONFIG_DIR|CONFIG_CONTENT|MODELS_PATH|MODELS_URL|SERVER_PASSWORD|PASSWORD)|SUMMA_NATIVO_FAKE_OPENCODE)$/i.test(k)) delete env[k];
}

/** @param {number} ms */
const esperar = (ms) => new Promise((res) => setTimeout(res, ms));
let filho;
try {
  filho = lancarAppIsolado(iso, binario, ['-AppleLanguages', '(pt-BR)'], {env, stdio: ['ignore', 'pipe', 'pipe']});
  let saidaApp = '';
  filho.stdout?.on('data', (d) => { saidaApp += String(d); });
  filho.stderr?.on('data', (d) => { saidaApp += String(d); });
  const kept = path.join(iso.runtimeDir, 'ggb-kept', 'sonda-catalogo.kept.json');
  const limite = Date.now() + 600000;
  while (Date.now() < limite && !existsSync(kept)) await esperar(1000);
  if (!existsSync(kept)) {
    writeFileSync(path.join(saida, `porte-saida-${tema}.log`), saidaApp);
    throw new Error(`sonda-catalogo não gravou em 600 s; saída: ${saidaApp.slice(-800)}`);
  }
  await esperar(1000);
  const itens = JSON.parse(readFileSync(kept, 'utf8'));
  const dados = JSON.parse(Buffer.from(String(itens?.[0]?.b64 || ''), 'base64').toString('utf8'));
  writeFileSync(path.join(saida, `porte-${tema}-catalogo.json`), `${JSON.stringify(dados, null, 2)}\n`);
  const resumo = {
    connects: dados.connects?.map((c) => ({i: c.i, count: c.count, by: c.by, freeCount: c.free?.length || 0})),
    connectSessions: dados.connectSessions,
    antesDoRefresh: dados.antesDoRefresh,
    settingsRefresh: {count: dados.settingsRefresh?.count, by: dados.settingsRefresh?.by, free: dados.settingsRefresh?.free, state: dados.settingsRefresh?.state, levels: dados.settingsRefresh?.levels, erro: dados.settingsRefresh?.erro || null},
    depoisDoRefresh: dados.depoisDoRefresh,
    dom: dados.dom,
  };
  writeFileSync(path.join(saida, `porte-${tema}-resumo.json`), `${JSON.stringify(resumo, null, 2)}\n`);
  console.log(JSON.stringify(resumo, null, 2));
  await new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ, 'gestos.swift'), String(filho.pid), 'activate', 'cmd', '12', 'wait', '500'], () => resolve(undefined));
  });
  const fim = Date.now() + 10000;
  while (filho.exitCode === null && Date.now() < fim) await esperar(250);
} finally {
  const raizes = [iso.base, iso.homeIso, xdgDataCopia, xdgConfigCopia];
  try { encerrarOpencodeServeDaBaseSincrono(raizes); } catch {}
  if (filho) {
    try { if (filho.exitCode === null) filho.kill('SIGKILL'); } catch {}
  }
  await esperar(500);
  try { encerrarOpencodeServeDaBaseSincrono(raizes); exigirSemServeSobrevivente(raizes); } catch (e) {
    console.error('AVISO limpeza:', String(e));
    process.exitCode = 1;
  }
}
