// @ts-check
/* Prova LOCAL (Mac) do OpenCode real com a cópia do login: sobe o porte
   isolado com XDG_DATA_HOME/XDG_CONFIG_HOME pré-populados a partir da
   CÓPIA dos dados reais (nunca os reais), semeia matéria sintética e a
   seleção de um modelo GRÁTIS na loja de sessões, dirige por gestos
   reais (janela.swift + gestos.swift + screencapture, padrão B.11):
   Configurações/provedores → prompt curto ao modelo grátis → resposta →
   fechar (⌘Q) → reabrir na mesma base → histórico/retomada.
   Uso: node scripts/provar-opencode-real-copia.mjs --binario <app> \
     --copia <pasta com xdg-data/xdg-config> --saida <dir PNG> [--tema claro|escuro] [--base <dir>]
         --modelo <provider/id grátis>
   Fora do CI (rede + login copiado); o CI segue com fakes determinísticos. */
import {execFile} from 'node:child_process';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada,
  encerrarOpencodeServeDaBaseSincrono, exigirSemServeSobrevivente, registrarRaizDaProva,
} from './isolamento-captura.mjs';
import {modeloGratisDaCopia} from './modelo-gratis-ao-vivo.mjs';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const CURSO = 'Curso sintético — opencode real';
const PERGUNTA = 'Responda apenas: ok';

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
const iso = criarBaseIsolada('opencode-real-porte', base);
/* Sem recópia por execução: XDG_* da prova aponta DIRETO para a cópia
   exclusiva do porte (registrada como raiz da prova para a limpeza de
   saída matar o serve dela). O serve filho herda esse ambiente e
   lê/escreve só a cópia — nunca os dados reais. */
const xdgDataCopia = path.join(copia, 'xdg-data');
const xdgConfigCopia = path.join(copia, 'xdg-config');
registrarRaizDaProva(iso, xdgDataCopia);
registrarRaizDaProva(iso, xdgConfigCopia);
/* O HOME é isolado e vazio: sem isto o porte não acha o binário real
   (os candidatos sob ~ seriam os da casa isolada). Ler/executar o
   binário instalado não escreve nele; os dados vão para a cópia via XDG. */
const BINARIO_OPENCODE_REAL = path.join(process.env.HOME || '', '.opencode/bin/opencode');
if (!existsSync(BINARIO_OPENCODE_REAL)) throw new Error(`OpenCode real não achado em ${BINARIO_OPENCODE_REAL}`);
/* Modelo grátis escolhido AO VIVO na cópia (regra do projeto de 16/12:
   nada do mundo externo fixo no script; o antigo padrão fixo saiu do
   plano gratuito e travou capturas por horas). `--modelo` segue como
   escolha explícita de quem chama; sem ele, o custo-zero do /api/model
   da cópia em ordem determinística — a semente da loja abaixo usa esse
   id. */
const {modelo: GRATIS_AO_VIVO, candidatos: GRATIS_CANDIDATOS} = await modeloGratisDaCopia(copia);
const modeloGratis = modeloPedido || GRATIS_AO_VIVO.idCompleto;
console.log(`modelos custo-zero ao vivo na cópia: ${GRATIS_CANDIDATOS.map((c) => c.idCompleto).join(', ')}; `
  + `usando ${modeloGratis}`);
const pastaCurso = path.join(iso.runtimeDir, 'curso');
mkdirSync(pastaCurso, {recursive: true});
writeFileSync(path.join(iso.runtimeDir, 'config.json'), JSON.stringify({
  runtimePath: iso.runtimeDir, opencodePath: BINARIO_OPENCODE_REAL,
  courses: [{id: 'curso-opencode-real', name: CURSO, path: pastaCurso, color: '#graphite'}],
}));
writeFileSync(path.join(iso.runtimeDir, 'estado.json'), JSON.stringify({
  theme: tema === 'escuro' ? 'dark' : 'light', releaseNotesSeen: '1.5.3',
  setupCompleted: true, courseId: 'curso-opencode-real', uiLanguage: 'pt-BR',
}));
/* A loja mora em <casca>/estudo/tutor-sessoes.json (casca_estudo_ler):
   semear na raiz é ignorado e o chip nasce "automático" (padrão do
   servidor) — medido na 1ª corrida. */
mkdirSync(path.join(iso.runtimeDir, 'estudo'), {recursive: true});
writeFileSync(path.join(iso.runtimeDir, 'estudo', 'tutor-sessoes.json'), JSON.stringify({
  counter: 0, current: '', sessions: [], selecao: modeloGratis, resumos: {},
}));
conferirSementeSintetica(iso.runtimeDir, CURSO);
/** @type {Record<string, string>} */
const env = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_TEMA: tema, SUMMA_NATIVO_TUTOR_FAKE: '0',
  OPENCODE_DISABLE_AUTOUPDATE: '1',
});
env.XDG_DATA_HOME = xdgDataCopia;
env.XDG_CONFIG_HOME = xdgConfigCopia;
for (const k of Object.keys(env)) {
  if (/^(LEARNING_DESK_(OPENCODE|RUNTIME)|OPENAI_API_KEY|OPENCODE_(API_KEY|CONFIG|CONFIG_DIR|CONFIG_CONTENT|MODELS_PATH|MODELS_URL|SERVER_PASSWORD|PASSWORD)|SUMMA_NATIVO_FAKE_OPENCODE)$/i.test(k)) delete env[k];
}
/**
 * @param {number} pid @returns {Promise<string>} "id x,y,w,h"
 */
function geometriaJanela(pid) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ, 'janela.swift'), String(pid)], (erro, texto) => {
      if (erro || !String(texto).trim()) reject(new Error('janela.swift: nenhuma janela do pid'));
      else resolve(String(texto).trim());
    });
  });
}
/**
 * Despejo AX sanitizável da janela (rótulos do chip/provedores para a
 * conferência lado a lado). Melhor esforço: falha vira log, não erro —
 * a prova visual decide.
 * @param {number} pid @param {string} destino @returns {Promise<void>}
 */
async function despejarArvore(pid, destino) {
  try {
    const texto = await new Promise((resolve, reject) => {
      execFile('swift', [path.join(RAIZ, 'ax-arvore.swift'), String(pid), '500'],
        {timeout: 90000}, (erro, saida) => (erro ? reject(erro) : resolve(String(saida))));
    });
    writeFileSync(destino, texto);
    console.log(`ax: ${destino}`);
  } catch (erro) {
    console.log(`ax indisponível para ${destino}: ${erro instanceof Error ? erro.message.slice(0, 200) : String(erro)}`);
  }
}
/**
 * @param {number} pid @param {string} destino @returns {Promise<void>}
 */
async function fotografar(pid, destino) {
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await new Promise((resolve, reject) => {
    execFile('screencapture', ['-x', '-o', '-l', wid, destino], (erro) => (erro ? reject(erro) : resolve()));
  });
  console.log(`foto: ${destino}`);
}
/**
 * @param {number} pid @param {...string} operacoes @returns {Promise<void>}
 */
function gestos(pid, ...operacoes) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ, 'gestos.swift'), String(pid), ...operacoes],
      (erro, _saida, stderr) => (erro ? reject(new Error(`gestos falhou: ${stderr}`)) : resolve()));
  });
}
/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/* Frações medidas da janela 1190x763 (captura da 1ª corrida): composer
   do painel do tutor à direita, engrenagem de Configurações no topo. */
const FRACOES = {composer: [0.72, 0.70], engrenagem: [0.979, 0.071], configuracoes: [0.89, 0.105], pedirTutor: [0.30, 0.634]};
/** @type {import('node:child_process').ChildProcess | undefined} */
let filhoAtual;

/**
 * Sobe o porte na base isolada e espera a janela.
 * @returns {Promise<import('node:child_process').ChildProcess>}
 */
async function subir() {
  const filho = lancarAppIsolado(iso, binario, [], {env, stdio: ['ignore', 'pipe', 'pipe']});
  filhoAtual = filho;
  let saidaApp = '';
  filho.stdout?.on('data', (/** @type {Buffer} */ pedaco) => { saidaApp += String(pedaco); });
  filho.stderr?.on('data', (/** @type {Buffer} */ pedaco) => { saidaApp += String(pedaco); });
  filho.on('exit', (codigo, sinal) => {
    writeFileSync(path.join(saida, `app-${tema}.log`), `codigo=${codigo} sinal=${sinal}\n${saidaApp.slice(-4000)}`);
  });
  /* 180 s: compilar o janela.swift a cada sonda sob contenção de disco
     passa de 45 s (medido na 1ª corrida: o app subiu e a sonda não viu). */
  const limite = Date.now() + 180_000;
  for (;;) {
    try { await geometriaJanela(/** @type {number} */ (filho.pid)); break; } catch { /* ainda não abriu */ }
    if (Date.now() > limite) throw new Error(`janela do porte não apareceu em 180 s. Saída:\n${saidaApp.slice(-1500)}`);
    await esperar(500);
  }
  return filho;
}
/**
 * Fecha com ⌘Q (saída graciosa: o Drop do FilhoServe encerra o serve) e
 * confere que nenhum serve da base sobreviveu; se o ⌘Q não sair, o
 * encerramento da base derruba só o serve DESTA base.
 * @param {import('node:child_process').ChildProcess} filho
 */
async function fechar(filho) {
  const pid = /** @type {number} */ (filho.pid);
  await gestos(pid, 'activate', 'cmd', '12', 'wait', '500').catch(() => null);
  const limite = Date.now() + 15_000;
  while (filho.exitCode === null && Date.now() < limite) await esperar(250);
  const raizes = [iso.base, iso.homeIso, xdgDataCopia, xdgConfigCopia];
  encerrarOpencodeServeDaBaseSincrono(raizes);
  if (filho.exitCode === null) filho.kill('SIGKILL');
  await esperar(500);
  exigirSemServeSobrevivente(raizes);
  console.log(`fechado: app=${filho.exitCode} e nenhum serve da base vivo`);
}
/**
 * Escreve no composer pela árvore AX (ax-definir-valor.swift): teclado
 * sintético (typekey/type/cola) não inseriu texto no WKWebView sob
 * contenção nesta máquina — medido em 6 corridas; por AX o texto entra,
 * o botão Enviar pressiona e a resposta volta (sonda da fatia). O
 * ajudante escreve em TODOS os campos "Mensagem para o tutor" da árvore
 * (há duplicado oculto) e só aceita os visíveis; retenta enquanto o
 * painel/connect não assentam.
 * @param {import('node:child_process').ChildProcess} filho @param {string} texto
 */
async function escreverPrompt(filho, texto) {
  const pid = /** @type {number} */ (filho.pid);
  await gestos(pid, 'activate', 'click', String(FRACOES.pedirTutor[0]), String(FRACOES.pedirTutor[1]), 'wait', '6000');
  let ultimoErro = '';
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const resultado = await new Promise((/** @type {(v: {ok: boolean, saida: string}) => void} */ resolve) => {
      execFile('swift', [path.join(RAIZ, 'ax-definir-valor.swift'), String(pid),
        'Mensagem para o tutor', texto],
      (erro, saida, stderr) => resolve({ok: !erro, saida: `${String(saida)} ${String(stderr)}`.trim()}));
    });
    console.log(`ax escrever tentativa ${tentativa + 1}: ${resultado.saida.slice(0, 300)}`);
    if (resultado.ok) return;
    ultimoErro = resultado.saida;
    await esperar(10_000);
  }
  throw new Error(`ax-definir-valor não escreveu no composer: ${ultimoErro.slice(0, 400)}`);
}
/**
 * Pressiona Enviar pela AX (o ajudante regrava o mesmo valor, que é
 * idempotente, e então pressiona o botão visível).
 * @param {import('node:child_process').ChildProcess} filho @param {string} texto
 */
async function tocarEnviar(filho, texto) {
  const pid = /** @type {number} */ (filho.pid);
  /* Na retomada o botão Enviar só existe com o título padrão depois que
     o connect assenta ("Chamando o tutor" troca o botão) — retenta. */
  let ultimoErro = '';
  for (let tentativa = 0; tentativa < 6; tentativa++) {
    const resultado = await new Promise((/** @type {(v: {ok: boolean, saida: string}) => void} */ resolve) => {
      execFile('swift', [path.join(RAIZ, 'ax-definir-valor.swift'), String(pid),
        'Mensagem para o tutor', texto, 'Enviar mensagem'],
      (erro, saida, stderr) => resolve({ok: !erro, saida: `${String(saida)} ${String(stderr)}`.trim()}));
    });
    console.log(`ax enviar tentativa ${tentativa + 1}: ${resultado.saida.slice(0, 300)}`);
    if (resultado.ok) return;
    ultimoErro = resultado.saida;
    await esperar(10_000);
  }
  throw new Error(`ax-definir-valor não enviou: ${ultimoErro.slice(0, 400)}`);
}

let filho1;
let filho2;
try {
  filho1 = await subir();
  await esperar(30_000); /* serve real + catálogo de rede + connect sob contenção */
  await fotografar(filho1.pid, path.join(saida, `porte-${tema}-inicial.png`));
  await gestos(filho1.pid, 'activate', 'click', String(FRACOES.engrenagem[0]), String(FRACOES.engrenagem[1]), 'wait', '2500',
    'click', String(FRACOES.configuracoes[0]), String(FRACOES.configuracoes[1]), 'wait', '4000');
  await fotografar(filho1.pid, path.join(saida, `porte-${tema}-provedores.png`));
  await despejarArvore(filho1.pid, path.join(saida, `porte-${tema}-ax-provedores.txt`));
  /* Cancelar fecha o diálogo mesmo com o foco no campo de busca
     (ESC sozinho não fecha nesse estado); dois ESCs limpam menus. */
  await gestos(filho1.pid, 'click', '0.857', '0.957', 'wait', '2000',
    'key', 'esc', 'wait', '1000', 'key', 'esc', 'wait', '1000');
  await fotografar(filho1.pid, path.join(saida, `porte-${tema}-pos-esc.png`));
  await escreverPrompt(filho1, PERGUNTA);
  await fotografar(filho1.pid, path.join(saida, `porte-${tema}-pre-envio.png`));
  await tocarEnviar(filho1, PERGUNTA);
  console.log(`prompt enviado ao modelo grátis ${modeloGratis}: "${PERGUNTA}"`);
  await esperar(35_000);
  await fotografar(filho1.pid, path.join(saida, `porte-${tema}-chat1.png`));
  await despejarArvore(filho1.pid, path.join(saida, `porte-${tema}-ax-chat1.txt`));
  await fechar(filho1);
  /* Retomada: mesma base (mesma cópia XDG e mesma loja de sessões). */
  filho2 = await subir();
  await esperar(40_000); /* retomada sob contenção: tema claro e connect só assentam depois */
  await fotografar(filho2.pid, path.join(saida, `porte-${tema}-retomada.png`));
  await escreverPrompt(filho2, PERGUNTA);
  await fotografar(filho2.pid, path.join(saida, `porte-${tema}-pre-envio2.png`));
  await tocarEnviar(filho2, PERGUNTA);
  await esperar(35_000);
  await fotografar(filho2.pid, path.join(saida, `porte-${tema}-chat2.png`));
  await despejarArvore(filho2.pid, path.join(saida, `porte-${tema}-ax-chat2.txt`));
  await fechar(filho2);
  console.log('[provar-opencode-real-copia] fim sem erro');
} finally {
  if (filho1 && filho1.exitCode === null) filho1.kill('SIGKILL');
  if (filho2 && filho2.exitCode === null) filho2.kill('SIGKILL');
  if (filhoAtual && filhoAtual.exitCode === null) filhoAtual.kill('SIGKILL');
  const raizes = [iso.base, iso.homeIso, xdgDataCopia, xdgConfigCopia];
  try { encerrarOpencodeServeDaBaseSincrono(raizes); exigirSemServeSobrevivente(raizes); } catch (erro) {
    console.error(`AVISO limpeza: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  }
}
