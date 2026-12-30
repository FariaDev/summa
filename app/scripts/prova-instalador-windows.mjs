// Prova do instalador Windows no runner do CI (fatia notificacoes-instalador-win):
// instala o NSIS e o MSI recém-gerados (silenciosos, runner descartável), lê o
// AppUserModelID do atalho do menu Iniciar que o instalador registrou e lança
// o app instalado com SUMMA_NATIVO_NOTIFICAR_PROVA/FORCAR no ambiente. Em
// release as costuras de prova não existem: o esperado é NENHUMA linha
// `prova agendada`/`prova entregou=true`, e o silêncio só vale com sentinel
// independente de debug — processo vivo + WEBVIEW2_USER_DATA_FOLDER isolado
// (nasce vazio) com conteúdo do WebView2 + MainWindowHandle via PowerShell.
// O toast WinRT direto segue provando a integração atalho/sistema sem costura.
// Uso (só Windows):
//   node scripts/prova-instalador-windows.mjs
// AUMID_FIEL é o WINDOWS_APP_ID da 1.5.3 (windows-shortcut.cjs:9), o mesmo do
// processo (main.cjs:73) e do atalho que o instalador fiel cria
// (windows-install.cjs).
import {spawn, spawnSync} from 'node:child_process';
import {appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {createInterface} from 'node:readline';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, lancarAppIsolado} from './isolamento-captura.mjs';

export const AUMID_FIEL = 'br.com.fariadev.mesa-de-estudos';
const RAIZ_TAURI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUNDLE = path.join(RAIZ_TAURI, 'src-tauri', 'target', 'release', 'bundle');
const LOG_ARQUIVO = path.join(RAIZ_TAURI, 'prova-instalador-windows.log');
const MSG_PROVA = 'Prova do instalador Windows: notificação de teste.';

const linhasResumo = [];
export function registrar(linha) {
  console.log(linha);
  appendFileSync(LOG_ARQUIVO, `${linha}\n`);
  linhasResumo.push(linha);
}

function instaladorMaisNovo(pasta, sufixo) {
  const dir = path.join(BUNDLE, pasta);
  if (!existsSync(dir)) throw new Error(`Pasta de instaladores ausente: ${dir}; esperado o build Windows antes desta prova.`);
  const achados = readdirSync(dir).filter((nome) => nome.toLowerCase().endsWith(sufixo))
    .map((nome) => path.join(dir, nome))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  if (!achados[0]) throw new Error(`Nenhum *${sufixo} em ${dir}; esperado o instalador do build Windows.`);
  return achados[0];
}

function pastasInstalacao() {
  const candidates = [];
  if (process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'Summa'));
    candidates.push(path.join(process.env.LOCALAPPDATA, 'Summa'));
  }
  if (process.env.ProgramFiles) candidates.push(path.join(process.env.ProgramFiles, 'Summa'));
  const x86 = process.env['ProgramFiles(x86)'];
  if (x86) candidates.push(path.join(x86, 'Summa'));
  return candidates;
}

export function acharExeInstalado(rotulo = 'nsis') {
  // MSI do Tauri instala em ProgramFiles\Summa (per-machine) e o atalho
  // dele é advertised (alvo vazio no WScript); sem isto a sobra do NSIS
  // em Local\Summa venceria a varredura na fase MSI.
  const pastas = rotulo === 'msi'
    ? [...pastasInstalacao()].sort((a, b) => Number(b.includes('Program Files')) - Number(a.includes('Program Files')))
    : pastasInstalacao();
  for (const pasta of pastas) {
    if (!existsSync(pasta)) continue;
    const exes = readdirSync(pasta).filter((nome) => nome.toLowerCase().endsWith('.exe')
      && !nome.toLowerCase().startsWith('uninstall'));
    const principal = exes.find((nome) => nome.includes('summa-nativo-tauri')) || exes[0];
    if (principal) return path.join(pasta, principal);
  }
  return null;
}

function acharLnkEm(dir, achados, profundidade) {
  if (profundidade < 0 || !existsSync(dir)) return;
  for (const nome of readdirSync(dir)) {
    const caminho = path.join(dir, nome);
    if (nome.toLowerCase() === 'summa.lnk') achados.push(caminho);
    else if (statSync(caminho).isDirectory()) acharLnkEm(caminho, achados, profundidade - 1);
  }
}

export function acharAtalho() {
  const raizes = [];
  if (process.env.APPDATA) raizes.push(path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'));
  if (process.env.ProgramData) raizes.push(path.join(process.env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'));
  const achados = [];
  for (const raiz of raizes) acharLnkEm(raiz, achados, 2);
  return achados[0] || null;
}

async function esperarAte(consultar, ms, rotulo) {
  const fim = Date.now() + ms;
  do {
    const valor = consultar();
    if (valor) return valor;
    await delay(400);
  } while (Date.now() < fim);
  throw new Error(`${rotulo}; pastas=${pastasInstalacao().join('; ')}`);
}

function rodarSilencioso(comando, args, ms) {
  const r = spawnSync(comando, args, {timeout: ms, encoding: 'utf8', windowsHide: true});
  if (r.error) throw r.error;
  const codigosOk = [0, 3010, 1641];
  if (!codigosOk.includes(r.status)) {
    throw new Error(`${comando} ${args.join(' ')} saiu ${r.status}; esperado 0 (3010/1641 = reinício pendente). stdout=${(r.stdout || '').slice(-600)} stderr=${(r.stderr || '').slice(-600)}`);
  }
  return r.status;
}

function instalarNsis(setupExe) {
  rodarSilencioso(setupExe, ['/S'], 300000);
}

function desinstalarNsis(exeInstalado) {
  const desinstalador = path.join(path.dirname(exeInstalado), 'uninstall.exe');
  if (!existsSync(desinstalador)) return;
  rodarSilencioso(desinstalador, ['/S'], 180000);
}

function instalarMsi(msi, logVerbosO) {
  rodarSilencioso('msiexec.exe', ['/i', msi, '/qn', '/norestart', 'REBOOT=ReallySuppress', '/l*vx', logVerbosO], 300000);
}

function desinstalarMsi(msi) {
  rodarSilencioso('msiexec.exe', ['/x', msi, '/qn', '/norestart'], 300000);
}

function semearRuntimeIsolado(runtime, marcador) {
  const cursoId = 'curso-instalador';
  const curso = path.join(runtime, cursoId);
  mkdirSync(curso, {recursive: true});
  const fake = path.join(RAIZ_TAURI, 'testes-fakes', 'fake-opencode.mjs');
  const estado = {courseId: cursoId, activeCourseId: cursoId,
    bounds: {x: 80, y: 80, width: 1100, height: 700},
    theme: 'light', uiLanguage: 'pt-BR', releaseNotesSeen: '2.0.0', passivityNotice: true};
  const gravar = (nome, valor) => writeFileSync(path.join(runtime, `${nome}.json`), JSON.stringify(valor));
  gravar('config', {vaultPath: runtime, runtimePath: runtime, opencodePath: fake,
    courses: [{id: cursoId, name: marcador, path: curso, color: '#4a4a4a'}]});
  gravar('desk', estado);
  gravar('estado', estado);
  gravar('janela-limites', estado.bounds);
  return runtime;
}

/** Conteúdo do user-data do WebView2: nasce vazio e ganha arquivos do
 *  engine real no boot — sentinel de boot que não depende de diag/debug. */
function userDataGanhouConteudo(userDataDir) {
  try {
    return readdirSync(userDataDir, {recursive: true}).length > 0;
  } catch {
    return false;
  }
}

/** Consulta o MainWindowHandle/título do processo instalado; falha vira texto. */
async function evidenciaJanela(win, pid) {
  try {
    return await win('janela', String(pid));
  } catch (erro) {
    return `erro: ${erro.message}`;
  }
}

/** Sentinela de janela principal: exige `handle=<n>` com n != 0.
 *  @param {string} evidencia @returns {boolean} */
export function janelaPrincipalVisivel(evidencia) {
  const achado = /(?:^|\s)handle=(\d+)/.exec(String(evidencia));
  return !!achado && Number(achado[1]) !== 0;
}

/** Prova negativa comportamental da sonda de notificação no release: lança o
 *  app instalado com as envs da costura presentes e exige ausência de
 *  `prova agendada`/`prova entregou=true` — mas só aceita o silêncio com o
 *  sentinel de boot independente de debug (processo vivo + user-data do
 *  WebView2 com conteúdo). SEM_REDE/TEMA/DEBUG do ambiente isolado também são
 *  inertes aqui: esta prova não é hermética e pode consultar o Zen público. */
async function lancarEProvarNotificacao(exeInstalado, rotulo, win) {
  const iso = criarBaseIsolada(`instalador-win-${rotulo}`);
  const runtime = iso.runtimeDir;
  const marcador = 'Curso sintético instalador';
  semearRuntimeIsolado(runtime, marcador);
  conferirSementeSintetica(runtime, marcador);
  const ambienteBase = Object.fromEntries(Object.entries(process.env)
    .filter(([nome]) => !/^(LEARNING_DESK_|SUMMA_|WEBVIEW2_)/i.test(nome)));
  const env = ambienteIsolado(iso, {
    LEARNING_DESK_RUNTIME: runtime,
    LEARNING_DESK_OPENCODE: path.join(RAIZ_TAURI, 'testes-fakes', 'fake-opencode.mjs'),
    LEARNING_DESK_LOCALE: 'pt-BR',
    SUMMA_NO_REDIRECT: '1',
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_DIR: runtime,
    SUMMA_NATIVO_TEMA: 'claro',
    WEBVIEW2_USER_DATA_FOLDER: iso.userDataDir,
    SUMMA_NATIVO_NOTIFICAR_PROVA: MSG_PROVA,
    SUMMA_NATIVO_NOTIFICAR_FORCAR: '1',
  }, {ambienteBase});
  const filho = lancarAppIsolado(iso, exeInstalado, [], {cwd: path.dirname(exeInstalado), env, stdio: ['ignore', 'pipe', 'pipe']});
  let logs = '';
  let falhaSpawn;
  filho.on('error', (erro) => { falhaSpawn = erro; });
  for (const stream of [filho.stdout, filho.stderr]) stream.on('data', (chunk) => { logs += chunk; });
  const fimPoll = Date.now() + 35000;
  let conteudoWebView = false;
  while (Date.now() < fimPoll) {
    if (falhaSpawn) break;
    conteudoWebView = userDataGanhouConteudo(iso.userDataDir);
    if (conteudoWebView && filho.exitCode === null) {
      if (janelaPrincipalVisivel(await evidenciaJanela(win, filho.pid))) break;
    }
    if (filho.exitCode !== null) break;
    await delay(250);
  }
  const processoVivo = filho.exitCode === null && !falhaSpawn;
  conteudoWebView = conteudoWebView || userDataGanhouConteudo(iso.userDataDir);
  const janela = processoVivo ? await evidenciaJanela(win, filho.pid) : '(processo morto)';
  const sondaAgendada = /prova agendada/.test(logs);
  const sondaEntregou = /prova entregou=true/.test(logs);
  const sondaAusente = !sondaAgendada && !sondaEntregou;
  const janelaOk = janelaPrincipalVisivel(janela);
  const sentinelOk = processoVivo && conteudoWebView && janelaOk;
  const trecho = logs.split(/\r?\n/).filter((l) => l.includes('[casca-notify]') || l.includes('prova ')).join(' | ').slice(-500);
  spawnSync('taskkill', ['/F', '/T', '/PID', String(filho.pid)], {stdio: 'ignore'});
  await delay(600);
  // A base isolada é registrada por criarBaseIsolada para limpeza ao sair.
  registrar(`PROVA|instalador=${rotulo}|sentinel=vivo:${processoVivo} webviewConteudo:${conteudoWebView} janelaOk:${janelaOk} ${janela} pid=${filho.pid} erroSpawn=${falhaSpawn ? falhaSpawn.message : ''} exit=${filho.exitCode}`);
  registrar(`PROVA|instalador=${rotulo}|sonda=agendada:${sondaAgendada} entregouTrue:${sondaEntregou} ausente:${sondaAusente} (esperado ausente:true em release) logProva=${trecho || '(nenhuma linha de prova — esperado)'}`);
  return {sondaAusente, sentinelOk, processoVivo, conteudoWebView, janela};
}

function criarAjudante() {
  const ajudante = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
    path.join(RAIZ_TAURI, 'scripts', 'prova-instalador-windows.ps1')],
  {stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true});
  const respostas = createInterface({input: ajudante.stdout})[Symbol.asyncIterator]();
  async function win(...campos) {
    ajudante.stdin.write(`${campos.join('\t')}\n`);
    const {value, done} = await respostas.next();
    if (done) throw new Error('Ajudante PowerShell encerrou');
    const [status, ...resto] = value.split('\t');
    if (status !== 'ok') throw new Error(`${campos[0]}: ${resto.join(' ')}`);
    return resto.join('\t');
  }
  return {ajudante, win};
}

/**
 * Separa os caminhos relativos de testes focados do app NSIS entre existentes e ausentes.
 * Recusa caminho absoluto, saída da raiz Tauri ou arquivo fora de tests/ para impedir execução arbitrária via env.
 * @param {string} especificacao @param {string} [raizTauri]
 */
export function resolverTestesAppNsis(especificacao, raizTauri = RAIZ_TAURI) {
  const raizAbs = path.resolve(raizTauri);
  const raizTests = path.join(raizAbs, 'tests');
  const tokens = String(especificacao ?? '').split(/[,\r\n]+/).map((item) => item.trim()).filter(Boolean);
  const existentes = [];
  const ausentes = [];
  for (const token of tokens) {
    if (path.isAbsolute(token)) {
      throw new Error(`teste NSIS recebido "${token}" é caminho absoluto; esperado caminho relativo dentro de ${raizTests}`);
    }
    const alvo = path.resolve(raizAbs, token);
    const relRaiz = path.relative(raizAbs, alvo);
    if (relRaiz === '' || relRaiz === '..' || relRaiz.startsWith('..' + path.sep) || path.isAbsolute(relRaiz)) {
      throw new Error(`teste NSIS recebido "${token}" escapa de ${raizAbs}; esperado caminho relativo em tests/`);
    }
    const relTests = path.relative(raizTests, alvo);
    if (relTests === '') {
      throw new Error(`teste NSIS recebido "${token}" é o diretório tests; esperado arquivo em tests/`);
    }
    if (relTests === '..' || relTests.startsWith('..' + path.sep) || path.isAbsolute(relTests)) {
      throw new Error(`teste NSIS recebido "${token}" não está sob ${raizTests}; esperado caminho relativo estritamente em tests/`);
    }
    if (!existsSync(alvo)) {
      ausentes.push(token);
      continue;
    }
    if (!statSync(alvo).isFile()) {
      throw new Error(`teste NSIS recebido "${token}" não é arquivo; esperado arquivo em tests/`);
    }
    existentes.push(alvo);
  }
  return {existentes, ausentes};
}

/**
 * Roda testes focados com SUMMA_TESTE_BIN apontando para o exe NSIS instalado.
 * @param {string} exeInstalado @param {string} especificacao
 * @param {{raizTauri?: string, envBase?: NodeJS.ProcessEnv, executar?: (comando: string, args: string[], opcoes: {cwd: string, env: NodeJS.ProcessEnv, encoding: 'utf8', timeout: number, windowsHide: boolean}) => {status: number | null, stdout: string, stderr: string, error?: Error}}} [deps]
 */
export function rodarTestesAppNsis(exeInstalado, especificacao, deps = {}) {
  const raizTauri = path.resolve(deps.raizTauri ?? RAIZ_TAURI);
  const {existentes, ausentes} = resolverTestesAppNsis(especificacao, raizTauri);
  if (existentes.length === 0) {
    return {ok: true, executados: [], ausentes, status: 0, stdout: '', stderr: ''};
  }
  if (!exeInstalado) {
    throw new Error('exeInstalado vazio; esperado caminho do binário NSIS instalado para SUMMA_TESTE_BIN');
  }
  const env = {...(deps.envBase ?? process.env), SUMMA_TESTE_BIN: exeInstalado};
  const executar = deps.executar ?? spawnSync;
  const res = executar(process.execPath, ['--test', ...existentes], {
    cwd: raizTauri,
    env,
    encoding: 'utf8',
    timeout: 180000,
    windowsHide: true,
  });
  if (res.error) throw res.error;
  const status = res.status ?? 1;
  return {ok: status === 0, executados: existentes, ausentes, status, stdout: res.stdout ?? '', stderr: res.stderr ?? ''};
}

/** Deixa explícito quando zero testes do app NSIS rodaram. @param {{ok: boolean, executados: string[], ausentes: string[]} | null} testesApp @returns {string} */
export function resumirTestesAppNsis(testesApp) {
  if (!testesApp) return 'nao-solicitado(0/0)';
  const executados = testesApp.executados.length;
  const total = executados + testesApp.ausentes.length;
  if (executados === 0) return `skip(${executados}/${total})`;
  return `${testesApp.ok ? 'ok' : 'falhou'}(${executados}/${total})`;
}

async function provarUmInstalador(rotulo, caminhoInstalador, win) {
  let exeInstalado = null;
  const logMsiVerbosO = path.join(RAIZ_TAURI, 'prova-msi-install.log');
  try {
    if (rotulo === 'nsis') instalarNsis(caminhoInstalador); else instalarMsi(caminhoInstalador, logMsiVerbosO);
    exeInstalado = await esperarAte(() => acharExeInstalado(rotulo), 60000, `exe instalado (${rotulo}) não apareceu`);
    const atalho = acharAtalho();
    if (atalho) {
      // O alvo do atalho é a verdade do instalador em teste (sobra de um
      // instalador anterior na mesma pasta não vale como prova do outro).
      // O atalho MSI é advertised: o alvo volta vazio e valem a preferência
      // por Program Files em acharExeInstalado(rotulo) e o log verboso.
      try {
        const alvo = await win('alvo', atalho);
        registrar(`PROVA|instalador=${rotulo}|alvoAtalho=${alvo || '(vazio)'}`);
        if (alvo && existsSync(alvo)) exeInstalado = alvo;
      } catch { /* cai para o exe descoberto por varredura */ }
    }
    if (rotulo === 'msi') {
      try {
        registrar(`PROVA|instalador=msi|tabelasMsi=${await win('msi-ca', caminhoInstalador)}`);
      } catch (erro) {
        registrar(`PROVA|instalador=msi|tabelasMsi=erro: ${erro.message}`);
      }
    }
    if (rotulo === 'msi' && existsSync(logMsiVerbosO)) {
      const linhasCa = readFileSync(logMsiVerbosO, 'utf8').split(/\r?\n/)
        .filter((l) => l.includes('DefinirAumidAtalhoSumma'))
        .map((l) => l.trim().slice(0, 240)).slice(0, 6).join(' | ');
      registrar(`PROVA|instalador=msi|logVerbosOca=${linhasCa || '(sem linha da CustomAction)'}`);
    }
    const aumidAntes = atalho ? await win('aumid', atalho) : '';
    registrar(`PROVA|instalador=${rotulo}|arquivo=${caminhoInstalador}|exe=${exeInstalado}|atalho=${atalho || '(nenhum)'}|aumidInstalador=${aumidAntes || '(vazio)'}|aumidFiel=${AUMID_FIEL}`);
    let diag = '(sem atalho)';
    if (atalho) {
      try { diag = await win('diag', atalho); } catch (erro) { diag = `erro: ${erro.message}`; }
    }
    registrar(`PROVA|instalador=${rotulo}|diagAtalho=${diag}`);
    const candidatosLog = [path.dirname(exeInstalado)];
    for (const pasta of pastasInstalacao()) if (!candidatosLog.includes(pasta)) candidatosLog.push(pasta);
    const achadosLog = candidatosLog
      .map((pasta) => path.join(pasta, 'definir-aumid.log'))
      .filter((caminho) => existsSync(caminho))
      .map((caminho) => `${caminho}=[${readFileSync(caminho, 'utf8').replace(/\s+/g, ' ').slice(0, 300)}]`);
    registrar(`PROVA|instalador=${rotulo}|logDefinirAumid=${achadosLog.join(' ') || `(ausente; procurado em ${candidatosLog.join('; ')})`}`);
    const provaSonda = await lancarEProvarNotificacao(exeInstalado, rotulo, win);
    const atalhoDepois = acharAtalho();
    const aumidDepois = atalhoDepois ? await win('aumid', atalhoDepois) : '';
    let toastAceito = false;
    let erroToast = '';
    try {
      await win('toast', AUMID_FIEL, 'Summa', 'Prova do instalador Windows: notificação de teste.');
      toastAceito = true;
    } catch (erro) { erroToast = erro.message; }
    registrar(`PROVA|instalador=${rotulo}|aumidAposLancar=${aumidDepois || '(vazio)'}|toastDiretoFiel=${toastAceito ? 'aceito' : `recusado: ${erroToast}`}`);
    // Diagnóstico da invocação: roda o mesmo comando do hook/CustomAction
    // fora do instalador. Se isto gravar e o instalador não, o problema é
    // o contexto da invocação no instalador, não o script nem o atalho.
    const dirInstalado = path.dirname(exeInstalado);
    const logDireto = path.join(dirInstalado, 'definir-aumid.log');
    const comandoDireto = `Set-Content -Path '${logDireto}' -Value 'iniciou-direto' -Encoding utf8 -Force; Get-ChildItem -Path '${dirInstalado}' -Recurse -Filter definir-aumid-atalho.ps1 | Select-Object -First 1 | ForEach-Object { $_.FullName; & $_.FullName | Add-Content -Path '${logDireto}' -Encoding utf8 }`;
    const rDireto = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', comandoDireto],
      {encoding: 'utf8', timeout: 120000, windowsHide: true});
    const logDiretoTxt = existsSync(logDireto)
      ? readFileSync(logDireto, 'utf8').replace(/\s+/g, ' ').slice(0, 400) : '(ausente)';
    registrar(`PROVA|instalador=${rotulo}|invocacaoDireta=status=${rDireto.status} erro=${rDireto.error ? rDireto.error.message : ''} log=${logDiretoTxt} saida=${(rDireto.stdout || '').replace(/\s+/g, ' ').slice(0, 200)}`);
    const atalhoDireto = acharAtalho();
    let aumidDireto = '';
    if (atalhoDireto) {
      try { aumidDireto = await win('aumid', atalhoDireto); } catch (erro) { aumidDireto = `erro: ${erro.message}`; }
    }
    registrar(`PROVA|instalador=${rotulo}|aumidAposDireto=${aumidDireto || '(vazio)'}`);
    let testesApp = null;
    if (rotulo === 'nsis' && process.env.SUMMA_TESTES_APP_NSIS) {
      // Aproveita o NSIS já instalado (e após as checagens de AUMID/notificação)
      // antes de o finally desinstalá-lo para a fase MSI.
      testesApp = rodarTestesAppNsis(exeInstalado, process.env.SUMMA_TESTES_APP_NSIS);
      const detalhe = [
        `SUMMA_TESTE_BIN=${exeInstalado}`,
        `executados=${testesApp.executados.map((p) => path.relative(RAIZ_TAURI, p)).join(',') || '(nenhum)'}`,
        `ausentes=${testesApp.ausentes.join(',') || '(nenhum)'}`,
        `status=${testesApp.status}`,
      ].join(' ');
      registrar(`PROVA|instalador=nsis|testesApp=${detalhe}`);
      if (!testesApp.ok) {
        const falha = `${testesApp.stdout}\n${testesApp.stderr}`.replace(/\s+/g, ' ').trim().slice(-500);
        registrar(`PROVA|instalador=nsis|testesAppFalha=${falha || '(sem saída)'}`);
      }
    }
    return {rotulo, aumidAntes, aumidDepois, provaSonda, toastAceito, testesApp};
  } finally {
    try {
      if (rotulo === 'nsis') { if (exeInstalado) desinstalarNsis(exeInstalado); }
      else desinstalarMsi(caminhoInstalador);
    } catch (erro) {
      registrar(`AVISO|instalador=${rotulo}|desinstalar falhou: ${erro.message}`);
    }
    await delay(1000);
  }
}

async function main() {
  if (process.platform !== 'win32') {
    throw new Error('Uso (runner Windows do CI): node scripts/prova-instalador-windows.mjs; esperado Windows, recebido ' + process.platform);
  }
  writeFileSync(LOG_ARQUIVO, '', {encoding: 'utf8'});
  const {ajudante, win} = criarAjudante();
  const resultados = [];
  try {
    registrar(`PROVA|sessao=${await win('sessao')}`);
    const autoteste = await win('autoteste');
    registrar(`PROVA|autoteste=${autoteste}`);
    assert.ok(autoteste.includes('lerDepois=[teste.autoteste]'),
      `autoteste do interop COM falhou (lerDepois); ver PROVA|autoteste acima: ${autoteste}`);
    assert.ok(autoteste.toLowerCase().includes('9f4c2855'),
      `autoteste: fmtid truncado no diagnóstico; ver PROVA|autoteste acima: ${autoteste}`);
    resultados.push(await provarUmInstalador('nsis', instaladorMaisNovo('nsis', '.exe'), win));
    resultados.push(await provarUmInstalador('msi', instaladorMaisNovo('msi', '.msi'), win));
  } finally {
    ajudante.kill();
  }
  // Decisão C do Duet (2026-12-15): a fiel só publica instalador NSIS
  // por usuário — o MSI não é entregável dela. O assert permanente é
  // só o NSIS (AUMID da fiel antes de lançar + sonda ausente com sentinel
  // de boot + toast WinRT direto); o MSI segue medido no log sem assert.
  const porRotulo = Object.fromEntries(resultados.map((r) => [r.rotulo, r]));
  const aumidOk = porRotulo.nsis.aumidAntes === AUMID_FIEL;
  const sondaAusenteOk = porRotulo.nsis.provaSonda.sondaAusente;
  const sentinelOk = porRotulo.nsis.provaSonda.sentinelOk;
  const toastDiretoOk = porRotulo.nsis.toastAceito;
  const testesAppOk = !porRotulo.nsis.testesApp || porRotulo.nsis.testesApp.ok;
  const testesAppResumo = resumirTestesAppNsis(porRotulo.nsis.testesApp);
  registrar(`PROVA-RESUMO|aumidFiel=${AUMID_FIEL}|aumidOk=${aumidOk}|aumidMsiPre=${porRotulo.msi.aumidAntes || '(vazio)'}|sondaAusenteOk=${sondaAusenteOk}|sentinelBootOk=${sentinelOk}|toastDiretoOk=${toastDiretoOk}|testesAppOk=${testesAppOk}|testesApp=${testesAppResumo}|detalhe=${resultados.map((r) => `${r.rotulo}:aumidPre=${r.aumidAntes || '(vazio)'}/aumidPos=${r.aumidDepois || '(vazio)'}/sondaAusente=${r.provaSonda.sondaAusente}/sentinel=${r.provaSonda.sentinelOk}/toastDireto=${r.toastAceito}`).join(' ')}`);
  const resumo = process.env.GITHUB_STEP_SUMMARY;
  if (resumo) {
    appendFileSync(resumo, `\nProva instalador Windows: AUMID fiel=${AUMID_FIEL} ok=${aumidOk}; sonda de notificação ausente ok=${sondaAusenteOk} com sentinel de boot ok=${sentinelOk}; toast WinRT direto ok=${toastDiretoOk}; testes app NSIS ok=${testesAppOk} resumo=${testesAppResumo} (detalhes no log do passo e no artefato prova-instalador-windows).\n`);
  }
  assert.ok(aumidOk, `AUMID do NSIS difere da fiel ${AUMID_FIEL}; ver linhas PROVA acima.`);
  assert.ok(sentinelOk, 'Sentinel de boot independente de debug falhou (processo morto, user-data do WebView2 vazio ou MainWindowHandle=0); a ausência da sonda não prova nada sem boot confirmado.');
  assert.ok(sondaAusenteOk, 'O instalador release reagiu às envs da sonda de notificação (prova agendada/entregou=true); costura de prova vazou no release.');
  assert.ok(toastDiretoOk, 'Toast WinRT direto pelo AUMID da fiel recusado; integração atalho/sistema quebrada (independe da costura).');
  assert.ok(testesAppOk, 'Teste(s) focado(s) no app NSIS instalado falharam; ver PROVA|instalador=nsis|testesApp acima.');
}

const ehPrincipal = !!process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (ehPrincipal) {
  main().catch((erro) => {
    console.error(`ERRO|${erro.stack || erro.message}`);
    process.exitCode = 1;
  });
}


