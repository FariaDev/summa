// @ts-check
/* Prova LOCAL (Mac) do fluxo Conferir ponta a ponta no PORTE: Xournal++
   real isolado (perfil vazio, `.xopp` sintético com token) ao lado do
   porte isolado com XDG_* da CÓPIA do login; a sonda `xournale2e`
   clica o #check real (captura Rust → bandeja), exige modelo grátis
   custo-zero com imagem no connect, envia e espera a resposta com o
   token. Fotos + despejo AX sanitizados na saída.
   Uso: node scripts/provar-tauri-xournal-e2e.mjs --binario <app> \
     --copia <pasta com xdg-data/xdg-config> --saida <dir PNG/texto> \
     [--tema claro|escuro] [--base <dir>] [--modelo <provider/id>]
   Fora do CI (rede + login copiado); o CI segue com fakes. */
import {execFile} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada,
  encerrarOpencodeServeDaBaseSincrono, exigirMateriaSintetica, exigirSemServeSobrevivente,
  registrarRaizDaProva,
} from './isolamento-captura.mjs';
import {
  encerrarXournalDaProva, esperarJanela, fotografarJanela, gerarXoppSintetico,
  lancarXournalIsolado, sanitizarTextoProva,
} from './xournal-sintetico.mjs';
import {modeloGratisDaCopia} from './modelo-gratis-ao-vivo.mjs';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const CURSO = 'Estudo (B.1)';
const argv = process.argv.slice(2);
/** @param {string} nome @returns {string} */
const valor = (nome) => (argv.includes(nome) ? argv[argv.indexOf(nome) + 1] : '');
const binario = valor('--binario');
const copia = valor('--copia');
const saida = valor('--saida');
const tema = valor('--tema') === 'escuro' ? 'escuro' : 'claro';
const modeloPedido = valor('--modelo');
if (!binario || !copia || !saida) {
  throw new Error('uso: --binario <app> --copia <pasta xdg> --saida <dir> [--tema claro|escuro] [--base <dir>] [--modelo <provider/id>]');
}
mkdirSync(saida, {recursive: true});
const base = valor('--base') || path.join(saida, `iso-porte-${tema}-${Date.now()}`);
const iso = criarBaseIsolada('xournal-e2e-porte', base);
const xdgDataCopia = path.join(copia, 'xdg-data');
const xdgConfigCopia = path.join(copia, 'xdg-config');
registrarRaizDaProva(iso, xdgDataCopia);
registrarRaizDaProva(iso, xdgConfigCopia);
const BINARIO_OPENCODE_REAL = path.join(process.env.HOME || '', '.opencode/bin/opencode');
if (!existsSync(BINARIO_OPENCODE_REAL)) throw new Error(`OpenCode real não achado em ${BINARIO_OPENCODE_REAL}`);
/** Grava um texto de prova já sanitizado (sem caminho da casa real). */
function gravarSanitizado(nome, texto) {
  writeFileSync(path.join(saida, nome), sanitizarTextoProva(texto));
  console.log(`texto: ${nome}`);
}
/* Portão de custo zero + imagem antes de abrir o app ou qualquer
   prompt: escolha ao vivo na cópia pelo módulo único (o filtro vivia
   duplicado aqui); também aquece o catálogo da cópia para o connect do
   app (a 1ª leitura fria no HD externo passou dos 30 s do timeout HTTP
   numa tentativa da retomada). `--modelo` segue como escolha explícita
   de quem chama; sem ele, o primeiro custo-zero com imagem em ordem
   determinística. */
const {modelo: GRATIS_AO_VIVO, candidatos: provadosCopia} = await modeloGratisDaCopia(copia, {imagem: true});
const modeloGratis = modeloPedido || GRATIS_AO_VIVO.idCompleto;
for (const provado of provadosCopia) {
  console.log(`provado custoZero+imagem ${provado.idCompleto}`);
}
if (!provadosCopia.some((p) => p.idCompleto === modeloGratis)) {
  throw new Error(`modelo ${modeloGratis} não é grátis custo-zero com imagem em /api/model da cópia; provados: ${provadosCopia.map((p) => p.idCompleto).join(', ') || '(nenhum)'}`);
}
const pastaCurso = path.join(iso.runtimeDir, 'curso');
mkdirSync(pastaCurso, {recursive: true});
writeFileSync(path.join(iso.runtimeDir, 'config.json'), JSON.stringify({
  runtimePath: iso.runtimeDir, opencodePath: BINARIO_OPENCODE_REAL,
  courses: [{id: 'curso-estudo-b1', name: CURSO, path: pastaCurso, color: '#graphite'}],
}));
writeFileSync(path.join(iso.runtimeDir, 'estado.json'), JSON.stringify({
  theme: tema === 'escuro' ? 'dark' : 'light', releaseNotesSeen: '1.5.3',
  setupCompleted: true, courseId: 'curso-estudo-b1', uiLanguage: 'pt-BR',
}));
mkdirSync(path.join(iso.runtimeDir, 'estudo'), {recursive: true});
writeFileSync(path.join(iso.runtimeDir, 'estudo', 'tutor-sessoes.json'), JSON.stringify({
  counter: 0, current: '', sessions: [], selecao: modeloGratis, resumos: {},
}));
conferirSementeSintetica(iso.runtimeDir, CURSO);
/** @type {Record<string, string>} */
const env = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_TEMA: tema, SUMMA_NATIVO_TUTOR_FAKE: '0',
  SUMMA_NATIVO_LADO_PROVA: 'xournale2e', OPENCODE_DISABLE_AUTOUPDATE: '1',
});
env.XDG_DATA_HOME = xdgDataCopia;
env.XDG_CONFIG_HOME = xdgConfigCopia;
for (const k of Object.keys(env)) {
  if (/^(LEARNING_DESK_(OPENCODE|RUNTIME)|OPENAI_API_KEY|OPENCODE_(API_KEY|CONFIG|CONFIG_DIR|CONFIG_CONTENT|MODELS_PATH|MODELS_URL|SERVER_PASSWORD|PASSWORD)|SUMMA_NATIVO_FAKE_OPENCODE)$/i.test(k)) delete env[k];
}
/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/**
 * Despejo AX da janela (melhor esforço sanitizado, como na prova do
 * opencode real): falha vira log, não erro — a prova é a sonda+foto.
 * @param {number} pid @param {string} nome
 */
async function despejarArvore(pid, nome) {
  try {
    const texto = await new Promise((resolve, reject) => {
      execFile('swift', [path.join(RAIZ, 'ax-arvore.swift'), String(pid), '500'],
        {timeout: 90000}, (erro, saida) => (erro ? reject(erro) : resolve(String(saida))));
    });
    gravarSanitizado(nome, texto);
  } catch (erro) {
    console.log(`ax indisponível para ${nome}: ${erro instanceof Error ? erro.message.slice(0, 200) : String(erro)}`);
  }
}
/**
 * Fecha o porte com ⌘Q e confere que nenhum serve da base sobreviveu.
 * @param {import('node:child_process').ChildProcess} filho
 */
async function fechar(filho) {
  const pid = /** @type {number} */ (filho.pid);
  await new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ, 'gestos.swift'), String(pid), 'activate', 'cmd', '12', 'wait', '500'],
      () => resolve(undefined));
  }).catch(() => null);
  const limite = Date.now() + 15_000;
  while (filho.exitCode === null && Date.now() < limite) await esperar(250);
  const raizes = [iso.base, iso.homeIso, xdgDataCopia, xdgConfigCopia];
  encerrarOpencodeServeDaBaseSincrono(raizes);
  if (filho.exitCode === null) filho.kill('SIGKILL');
  await esperar(500);
  exigirSemServeSobrevivente(raizes);
  console.log(`fechado: app=${filho.exitCode} e nenhum serve da base vivo`);
}

let filhoPorte;
let filhoXournal;
let sucesso = false;
try {
  /* Xournal++ real isolado primeiro: a janela precisa existir quando
     a sonda clicar o Conferir. */
  const arquivoXopp = gerarXoppSintetico(path.join(iso.base, 'caderno', 'caderno-sintetico.xopp'));
  filhoXournal = lancarXournalIsolado(iso, arquivoXopp);
  console.log(`xournal isolado pid=${filhoXournal.pid}`);
  await esperarJanela(/** @type {number} */ (filhoXournal.pid));
  await fotografarJanela(/** @type {number} */ (filhoXournal.pid), path.join(saida, `porte-${tema}-xournal.png`));

  filhoPorte = lancarAppIsolado(iso, binario, [], {env, stdio: ['ignore', 'pipe', 'pipe']});
  filhoPorte.on('error', (erro) => console.error(`spawn do porte falhou: ${erro.message}`));
  let saidaApp = '';
  filhoPorte.stdout?.on('data', (/** @type {Buffer} */ p) => { saidaApp += String(p); });
  filhoPorte.stderr?.on('data', (/** @type {Buffer} */ p) => { saidaApp += String(p); });
  filhoPorte.on('exit', (codigo, sinal) => {
    gravarSanitizado(`porte-${tema}.log`, `codigo=${codigo} sinal=${sinal}\n${saidaApp.slice(-6000)}`);
  });
  /** @returns {string} desk.log do runtime + streams do processo */
  const textoCompleto = () => {
    const deskLog = path.join(iso.runtimeDir, 'desk.log');
    return (existsSync(deskLog) ? readFileSync(deskLog, 'utf8') : '') + saidaApp;
  };
  /**
   * Espera um trecho no log da sonda até o teto; erro nomeia o trecho.
   * @param {string} trecho @param {string} rotulo @param {number} tetoMs
   * @returns {Promise<string>}
   */
  async function esperarNoLog(trecho, rotulo, tetoMs) {
    const fim = Date.now() + tetoMs;
    while (Date.now() < fim) {
      const texto = textoCompleto();
      if (texto.includes(trecho)) return texto;
      if (texto.includes('sondaXournalE2e \\"erro:')) break;
      if (filhoPorte && filhoPorte.exitCode !== null) break;
      await esperar(500);
    }
    const linhas = textoCompleto().split('\n')
      .filter((l) => l.includes('sondaXournalE2e') || l.includes('sondaDispatch') || l.includes('captureReady') || l.includes('casca_capturar'))
      .join('\n').slice(-2500);
    throw new Error(`timeout esperando ${rotulo} (${trecho}); linhas da sonda:\n${sanitizarTextoProva(linhas)}`);
  }
  const textoGuarda = await esperarNoLog('guarda sintetica visivel=', 'guarda de matéria da sonda', 600_000);
  exigirMateriaSintetica(textoGuarda, 'guarda sintetica visivel=sim');
  console.log(`[porte-${tema}] guarda sintética OK (log da sonda)`);
  const textoConnect = await esperarNoLog('connect modelo=', 'connect da sonda', 600_000);
  const linhaConnect = textoConnect.split('\n').filter((l) => l.includes('sondaXournalE2e') && l.includes('connect modelo=')).pop() || '';
  console.log(`[porte-${tema}] ${sanitizarTextoProva(linhaConnect.trim())}`);
  if (!linhaConnect.includes('custoZero=true') || !linhaConnect.includes('imagem=true')) {
    throw new Error(`connect sem modelo grátis custo-zero com imagem: ${linhaConnect.trim()}`);
  }
  await fotografarJanela(/** @type {number} */ (filhoPorte.pid), path.join(saida, `porte-${tema}-inicial.png`));
  const textoChip = await esperarNoLog('chip visivel=', 'chip da captura na bandeja', 600_000);
  const linhaChip = textoChip.split('\n').filter((l) => l.includes('sondaXournalE2e') && l.includes('chip visivel=')).pop() || '';
  console.log(`[porte-${tema}] ${sanitizarTextoProva(linhaChip.trim())}`);
  if (linhaChip.includes('chip visivel=NÃO')) {
    throw new Error(`sonda xournale2e sem chip: ${linhaChip.trim()}`);
  }
  await fotografarJanela(/** @type {number} */ (filhoPorte.pid), path.join(saida, `porte-${tema}-chip.png`));
  const textoResposta = await esperarNoLog('resposta-com-token=', 'resposta do modelo com o token', 900_000);
  const linhaResposta = textoResposta.split('\n').filter((l) => l.includes('sondaXournalE2e') && l.includes('resposta-com-token=')).pop() || '';
  console.log(`[porte-${tema}] ${sanitizarTextoProva(linhaResposta.trim())}`);
  if (linhaResposta.includes('resposta-com-token=NÃO')) {
    throw new Error(`modelo respondeu sem o token da imagem: ${linhaResposta.trim()}`);
  }
  await fotografarJanela(/** @type {number} */ (filhoPorte.pid), path.join(saida, `porte-${tema}-resposta.png`));
  await despejarArvore(/** @type {number} */ (filhoPorte.pid), `porte-${tema}-ax.txt`);
  gravarSanitizado(`porte-${tema}-sonda.txt`,
    textoResposta.split('\n').filter((l) => l.includes('sondaXournalE2e') || l.includes('captureReady')).join('\n'));
  sucesso = true;
  console.log('[provar-tauri-xournal-e2e] fim sem erro');
} finally {
  if (filhoPorte && filhoPorte.exitCode === null) {
    try { await fechar(filhoPorte); } catch (erro) {
      console.error(`AVISO fechamento porte: ${erro instanceof Error ? erro.message : String(erro)}`);
      process.exitCode = 1;
      try { filhoPorte.kill('SIGKILL'); } catch { /* já saiu */ }
    }
  } else {
    const raizes = [iso.base, iso.homeIso, xdgDataCopia, xdgConfigCopia];
    try { encerrarOpencodeServeDaBaseSincrono(raizes); exigirSemServeSobrevivente(raizes); } catch (erro) {
      console.error(`AVISO limpeza: ${erro instanceof Error ? erro.message : String(erro)}`);
      process.exitCode = 1;
    }
  }
  if (filhoXournal) await encerrarXournalDaProva(filhoXournal);
  if (!sucesso) process.exitCode = 1;
}
