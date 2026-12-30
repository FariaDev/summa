// @ts-check
/* Par de rolagem do popover de modelos (fatia opencode-popover-rolagem),
   lado porte Tauri: sobe o .app isolado com SUMMA_NATIVO_LADO_PROVA=
   modelosrolagem, tutor REAL sobre a CÓPIA do login (XDG só para a cópia),
   semente sintética idêntica à da fiel (curso sem PDF, bounds 1100x700,
   pt-BR, seleção no modelo grátis) e gestos reais para abrir o popover do
   chip. Libera a sonda (`sondaSinal=pronto`); para cada posição
   (topo, y1200, y2400, y3600, fim) a sonda grava o despejo + métricas em
   ggb-kept e espera o ack do harness, que fotografa a janela antes de
   liberar a próxima posição.
   Build da prova (meta-feature `prova-harness` + `SUMMA_SHIM_PROVA=1`, pela
   trava, só `.app`; o release normal do CI/instaladores segue sem feature):
     sh scripts/construir-prova-opencode-popover-rolagem.sh
   (wrapper fino de scripts/construir-prova-harness.sh, que fixa
   SUMMA_TAURI_FEATURES=prova-harness e delega a build-macos-assinado.sh)
   Uso:
   node scripts/provar-tauri-opencode-popover-rolagem.mjs --binario <app> \
     --copia <pasta xdg do porte> --saida <dir> [--tema claro|escuro] \
     [--prova <custo-zero.json>] [--zen <zen-models.json>] [--base <dir>]
   Fora do CI (rede + login copiado); nunca imprime segredo. */
import {execFile} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada,
  encerrarOpencodeServeDaBaseSincrono, exigirSemServeSobrevivente, registrarRaizDaProva,
} from './isolamento-captura.mjs';
import {POSICOES_ROLAGEM, lerModeloGratisDaProva} from './modelos-rolagem.mjs';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const CURSO = 'Curso sintético — opencode real';
const BOUNDS = {x: 40, y: 50, width: 1100, height: 700};
/* Fração estável do chip na janela 1100×700 (medida pelo retângulo AX;
   o clique real de mouse evita o anel de foco que o AXPress pinta na busca). */
const FRACOES = {chip: [0.9131818181818182, 0.9142857142857143]};

const argv = process.argv.slice(2);
/** @param {string} nome @returns {string} */
const valor = (nome) => (argv.includes(nome) ? argv[argv.indexOf(nome) + 1] : '');
const binario = valor('--binario');
const copia = valor('--copia');
const saida = valor('--saida');
const tema = valor('--tema') === 'escuro' ? 'escuro' : 'claro';
if (!binario || !copia || !saida) {
  throw new Error('uso: --binario <app> --copia <pasta xdg> --saida <dir> --prova <custo-zero.json> [--tema claro|escuro] [--base <dir>]');
}
mkdirSync(saida, {recursive: true});
const modeloProva = lerModeloGratisDaProva(valor('--prova') || path.join(saida, 'custo-zero.json'));
const MODELO_GRATIS = modeloProva.modelo;
const NOME_GRATIS = modeloProva.nome;
const PROVIDER_GRATIS = modeloProva.provider;
const ID_GRATIS = modeloProva.id;
console.log(`modelo grátis da prova de custo zero: ${MODELO_GRATIS} (${NOME_GRATIS})`);
mkdirSync(path.join(saida, 'logs'), {recursive: true});
const base = valor('--base') || path.join(saida, `iso-porte-rolagem-${tema}`);
const iso = criarBaseIsolada('opencode-rolagem-porte', base);
const xdgDataCopia = path.join(copia, 'xdg-data');
const xdgConfigCopia = path.join(copia, 'xdg-config');
const meta = {base: iso.base, runtimeDir: iso.runtimeDir, xdgData: xdgDataCopia, xdgConfig: xdgConfigCopia};
writeFileSync(path.join(saida, `meta-porte-${tema}.json`), `${JSON.stringify(meta, null, 2)}\n`);
const metaDir = path.join(copia, '..', 'meta');
mkdirSync(metaDir, {recursive: true});
writeFileSync(path.join(metaDir, `rolagem-porte-${tema}.json`), `${JSON.stringify(meta, null, 2)}\n`);
registrarRaizDaProva(iso, xdgDataCopia);
registrarRaizDaProva(iso, xdgConfigCopia);
const BINARIO_OPENCODE_REAL = path.join(process.env.HOME || '', '.opencode/bin/opencode');
if (!existsSync(BINARIO_OPENCODE_REAL)) throw new Error(`OpenCode real não achado em ${BINARIO_OPENCODE_REAL}`);

function semear() {
  const pastaCurso = path.join(iso.runtimeDir, 'curso');
  mkdirSync(pastaCurso, {recursive: true});
  writeFileSync(path.join(iso.runtimeDir, 'config.json'), JSON.stringify({
    vaultPath: iso.runtimeDir, runtimePath: iso.runtimeDir, opencodePath: BINARIO_OPENCODE_REAL,
    courses: [{
      id: 'curso-opencode-real', name: CURSO, path: pastaCurso, folder: pastaCurso,
      workspaceId: 'curso-opencode-real', color: '#graphite',
      live: {structure: [{id: 'leitura-1', label: 'Enunciado', type: 'pdf'}]},
    }],
    desk: {panels: {'curso-opencode-real': [{label: 'Formulário & apoio', toggle: 'Formulário'}]}},
  }));
  writeFileSync(path.join(iso.runtimeDir, 'estado.json'), JSON.stringify({
    theme: tema === 'escuro' ? 'dark' : 'light', releaseNotesSeen: '1.5.3', bounds: BOUNDS,
    setupCompleted: true, courseId: 'curso-opencode-real', uiLanguage: 'pt-BR',
    /* Recentes do estado são indexados pelo MOTOR (`opencode`), não pelo
       provedor; com a chave do provedor o grupo Recentes sumia e o popover
       rolava até o modelo no fundo da lista, materializando linhas no caminho. */
    modelRecents: {opencode: [[PROVIDER_GRATIS, ID_GRATIS]]},
    modelFavorites: {},
    modelDefault: null,
    modelLast: {provider: PROVIDER_GRATIS, id: ID_GRATIS, effort: 'default'},
  }));
  writeFileSync(path.join(iso.runtimeDir, 'janela-limites.json'), `${JSON.stringify(BOUNDS)}\n`);
  mkdirSync(path.join(iso.runtimeDir, 'estudo'), {recursive: true});
  writeFileSync(path.join(iso.runtimeDir, 'estudo', 'tutor-sessoes.json'),
    JSON.stringify({counter: 0, current: '', sessions: [], resumos: {}, sondaSinal: 'aguardando', selecao: MODELO_GRATIS}));
  conferirSementeSintetica(iso.runtimeDir, CURSO);
}
/** @type {Record<string, string>} */
const env = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_TEMA: tema, SUMMA_NATIVO_TUTOR_FAKE: '0',
  SUMMA_NATIVO_LADO_PROVA: 'modelosrolagem', LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8',
  OPENCODE_DISABLE_AUTOUPDATE: '1', SUMMA_NATIVO_CAPTURA_FIXTURE: '0',
});
env.XDG_DATA_HOME = xdgDataCopia;
env.XDG_CONFIG_HOME = xdgConfigCopia;
const zenProva = valor('--zen');
if (zenProva) {
  const zenAbs = path.resolve(zenProva);
  if (!existsSync(zenAbs)) throw new Error(`--zen: arquivo ${zenAbs} ausente; esperado resposta gravada {data:[{id}]}`);
  env.SUMMA_NATIVO_ZEN_PROVA = zenAbs;
  console.log(`zen prova: ${zenAbs} (mesma resposta gravada para fiel e porte)`);
}
for (const k of Object.keys(env)) {
  if (/^(LEARNING_DESK_(OPENCODE|RUNTIME)|OPENAI_API_KEY|OPENCODE_(API_KEY|CONFIG|CONFIG_DIR|CONFIG_CONTENT|MODELS_PATH|MODELS_URL|SERVER_PASSWORD|PASSWORD)|SUMMA_NATIVO_FAKE_OPENCODE)$/i.test(k)) delete env[k];
}
/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** @param {number} pid @returns {Promise<string>} */
function geometriaJanela(pid) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ, 'janela.swift'), String(pid)], (erro, texto) => {
      if (erro || !String(texto).trim()) reject(new Error('janela.swift: nenhuma janela do pid'));
      else resolve(String(texto).trim());
    });
  });
}
/** @param {number} pid @param {string} destino @returns {Promise<void>} */
async function fotografar(pid, destino) {
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await new Promise((resolve, reject) => {
    execFile('screencapture', ['-x', '-o', '-l', wid, destino], (erro) => (erro ? reject(erro) : resolve()));
  });
  console.log(`foto: ${destino}`);
}
/** @param {number} pid @returns {Promise<string>} */
function arvoreAx(pid) {
  return new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ, 'ax-arvore.swift'), String(pid), '500'],
      {timeout: 90000}, (erro, saidaAx) => resolve(erro ? '' : String(saidaAx)));
  });
}
/** @param {number} pid @param {string} trecho @param {number} [tentativas] @param {number} [indice] @returns {Promise<boolean>} */
async function pressionarAx(pid, trecho, tentativas = 4, indice = 0) {
  for (let tentativa = 0; tentativa < tentativas; tentativa++) {
    const okPress = await new Promise((resolve) => {
      execFile('swift', [path.join(RAIZ, 'ax-pressionar.swift'), String(pid), trecho, String(indice)],
        {timeout: 90000}, (erro, saidaAx) => {
          if (!erro) console.log(`ax pressionar ${trecho}#${indice}: ${String(saidaAx).trim()}`);
          resolve(!erro);
        });
    });
    if (okPress) return true;
    await esperar(5000);
  }
  console.log(`ax pressionar ${trecho}: NAO achado apos ${tentativas} tentativas`);
  return false;
}
/** @param {number} pid @param {...string} operacoes @returns {Promise<void>} */
function gestos(pid, ...operacoes) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ, 'gestos.swift'), String(pid), ...operacoes],
      (erro, _saida, stderr) => (erro ? reject(new Error(`gestos falhou: ${stderr}`)) : resolve()));
  });
}
/** @returns {Promise<import('node:child_process').ChildProcess>} */
async function subir() {
  const filho = lancarAppIsolado(iso, binario, ['-AppleLanguages', '(pt-BR)'], {env, stdio: ['ignore', 'pipe', 'pipe']});
  let saidaApp = '';
  filho.stdout?.on('data', (/** @type {Buffer} */ pedaco) => { saidaApp += String(pedaco); });
  filho.stderr?.on('data', (/** @type {Buffer} */ pedaco) => { saidaApp += String(pedaco); });
  filho.on('exit', (codigo, sinal) => {
    writeFileSync(path.join(saida, 'logs', `porte-${tema}-rolagem.log`), `codigo=${codigo} sinal=${sinal}\n${saidaApp.slice(-4000)}`);
  });
  const limite = Date.now() + 240_000;
  for (;;) {
    try { await geometriaJanela(/** @type {number} */ (filho.pid)); break; } catch { /* ainda não abriu */ }
    if (Date.now() > limite) throw new Error(`janela do porte não apareceu em 240 s. Saída:\n${saidaApp.slice(-1500)}`);
    await esperar(500);
  }
  return filho;
}
/** @param {import('node:child_process').ChildProcess} filho */
async function fechar(filho) {
  const pid = /** @type {number} */ (filho.pid);
  await gestos(pid, 'activate', 'cmd', '12', 'wait', '500').catch(() => null);
  const limite = Date.now() + 20_000;
  while (filho.exitCode === null && Date.now() < limite) await esperar(250);
  const raizes = [iso.base, iso.homeIso, xdgDataCopia, xdgConfigCopia];
  encerrarOpencodeServeDaBaseSincrono(raizes);
  if (filho.exitCode === null) filho.kill('SIGKILL');
  await esperar(500);
  exigirSemServeSobrevivente(raizes);
  console.log(`fechado: app=${filho.exitCode} e nenhum serve da base vivo`);
}
/**
 * Recupera o connect frio pelo botão real "Chamar o tutor" (o mesmo do
 * harness da fiel quando o serve da cópia demora a subir no disco externo):
 * abre o popover pelo chip e pressiona o botão na AX; nenhum prompt é enviado.
 * @param {number} pid @returns {Promise<boolean>}
 */
async function tentarConectarPeloBotao(pid) {
  const fx = FRACOES.chip[0].toFixed(4);
  const fy = FRACOES.chip[1].toFixed(4);
  await gestos(pid, 'activate', 'click', fx, fy, 'wait', '1200').catch(() => null);
  await esperar(1200);
  return pressionarAx(pid, 'Chamar o tutor', 2, 0);
}

/**
 * Trava o estado MODELOS: dá tempo ao serve frio, espera o chip resolver
 * (recuperando o connect pelo botão real) e abre/reabre o popover com clique
 * real de mouse no chip (mesma fração estável da janela 1100×700), sem o
 * AXPress que pintava anel de foco na busca.
 * @param {number} pid @returns {Promise<boolean>}
 */
async function travarEstado(pid) {
  await esperar(70000);
  const limiteChipAx = Date.now() + 120000;
  let recuperacoes = 0;
  for (;;) {
    const textoAx = await arvoreAx(pid);
    if (textoAx.includes('Tutor sem resposta') || textoAx.includes('O tutor não atendeu')) {
      if (recuperacoes >= 4) {
        console.log('modelos: tutor sem resposta no boot após 4 tentativas; segue para abrir o popover');
        break;
      }
      recuperacoes += 1;
      console.log(`modelos: tutor sem resposta no boot; tenta Chamar o tutor (rodada ${recuperacoes}/4)`);
      await tentarConectarPeloBotao(pid);
      await esperar(10000);
      if (Date.now() > limiteChipAx) { console.log('modelos: chip não resolveu na AX em 120 s; segue mesmo assim'); break; }
      continue;
    }
    if (textoAx.includes(NOME_GRATIS) && !textoAx.includes('Chamando o tutor')) break;
    if (Date.now() > limiteChipAx) { console.log('modelos: chip não resolveu na AX em 120 s; segue mesmo assim'); break; }
    await esperar(3000);
  }
  const fx = FRACOES.chip[0].toFixed(4);
  const fy = FRACOES.chip[1].toFixed(4);
  let popoverAberto = false;
  for (let tentativa = 1; tentativa <= 4 && !popoverAberto; tentativa++) {
    console.log(`modelos rodada ${tentativa}: clique real no chip (${fx}, ${fy})`);
    await gestos(pid, 'activate', 'click', fx, fy, 'wait', '1200').catch(() => null);
    const limiteAbre = Date.now() + 8000;
    while (Date.now() < limiteAbre) {
      const textoPop = await arvoreAx(pid);
      if (textoPop.includes('Automático (o OpenCode escolhe)')) { popoverAberto = true; break; }
      await esperar(1000);
    }
    if (!popoverAberto) await esperar(1500);
  }
  console.log(`modelos: popover aberto=${popoverAberto}`);
  await esperar(1500);
  await gestos(pid, 'moveabs', '5', '5').catch(() => null);
  /* Deixa o refreshModelCatalog (settings do renderer ao abrir) e o primeiro
     poll de saúde assentarem o fitPop antes de liberar a sonda: a altura do
     popover já foi vista assentar ~8-15 s depois da abertura (medido). */
  await esperar(18000);
  /* O refreshModelCatalog() ao abrir atualiza o chip alguns segundos depois;
     o popover ficou ancorado no retângulo antigo do chip (10px à esquerda).
     Fecha e reabre pelo mesmo gesto real de mouse no chip já assentado para
     o anchorPop usar a geometria final, igual à da fiel. */
  await gestos(pid, 'activate', 'click', fx, fy, 'wait', '1200').catch(() => null);
  await esperar(1000);
  await gestos(pid, 'activate', 'click', fx, fy, 'wait', '1200').catch(() => null);
  let reabriu = false;
  for (let tentativa = 0; tentativa < 6 && !reabriu; tentativa++) {
    const texto = await arvoreAx(pid);
    reabriu = texto.includes('Automático (o OpenCode escolhe)');
    if (!reabriu) await esperar(1000);
  }
  console.log(`modelos: popover reaberto no chip assentado=${reabriu}`);
  await gestos(pid, 'moveabs', '5', '5').catch(() => null);
  await esperar(800);
  return popoverAberto && reabriu;
}
/**
 * Lê o kept de uma posição (itens[0] = despejo, itens[1] = métricas) quando
 * completo; null enquanto não existe/ilegível.
 * @param {string} arquivo
 * @returns {{despejo: any, metricas: any}|null}
 */
function lerKeptRolagem(arquivo) {
  if (!existsSync(arquivo)) return null;
  try {
    const itens = JSON.parse(readFileSync(arquivo, 'utf8'));
    const despejo = JSON.parse(Buffer.from(String(itens?.[0]?.b64 || ''), 'base64').toString('utf8'));
    const metricas = itens?.[1]?.b64 ? JSON.parse(Buffer.from(String(itens[1].b64), 'base64').toString('utf8')) : null;
    if (!Array.isArray(despejo?.linhas) || !metricas) return null;
    return {despejo, metricas};
  } catch { return null; }
}
/** @param {string} texto @param {number} ms @returns {Promise<boolean>} */
async function esperarArquivo(arquivo, ms) {
  const limite = Date.now() + ms;
  while (Date.now() < limite) {
    if (existsSync(arquivo)) return true;
    await esperar(300);
  }
  return false;
}

let filhoAtual;
let ok = false;
try {
  for (let tentativa = 1; tentativa <= 4 && !ok; tentativa++) {
    rmSync(path.join(iso.runtimeDir, 'ggb-kept'), {recursive: true, force: true});
    semear();
    filhoAtual = await subir();
    const pid = /** @type {number} */ (filhoAtual.pid);
    try {
      const abriu = await travarEstado(pid);
      if (!abriu) {
        console.log(`tentativa ${tentativa}/4: popover não abriu; recolhe`);
        continue;
      }
      const caminhoLoja = path.join(iso.runtimeDir, 'estudo', 'tutor-sessoes.json');
      let lojaAtual = {};
      try { lojaAtual = JSON.parse(readFileSync(caminhoLoja, 'utf8')); } catch { /* loja ilegível: recria mínima */ }
      if (!lojaAtual || typeof lojaAtual !== 'object') lojaAtual = {};
      lojaAtual.sondaSinal = 'pronto';
      if (typeof lojaAtual.selecao !== 'string') lojaAtual.selecao = MODELO_GRATIS;
      writeFileSync(caminhoLoja, JSON.stringify(lojaAtual));
      console.log(`sinal pronto gravado (tentativa ${tentativa}/4)`);
      const metricas = [];
      let falhou = false;
      for (const posicao of POSICOES_ROLAGEM) {
        const kept = path.join(iso.runtimeDir, 'ggb-kept', `sonda-rolagem-${posicao.nome}.kept.json`);
        let lido = null;
        const limite = Date.now() + 180000;
        while (Date.now() < limite) {
          lido = lerKeptRolagem(kept);
          if (lido) break;
          await esperar(300);
        }
        if (!lido) {
          console.log(`posição ${posicao.nome} não chegou em 180 s`);
          falhou = true;
          break;
        }
        await esperar(250);
        await gestos(pid, 'activate', 'wait', '250').catch(() => null);
        await esperar(250);
        const png = path.join(saida, `porte-${tema}-modelos-${posicao.nome}.png`);
        await fotografar(pid, png);
        if (posicao.nome === 'topo') copyFileSync(png, path.join(saida, `porte-${tema}-modelos.png`));
        const despejo = lido.despejo;
        if (!String(despejo?.locale || '').startsWith('pt')) {
          throw new Error(`locale do porte ≠ pt-BR (recebido: ${JSON.stringify(despejo?.locale)}; esperado: pt*; despejo recusado)`);
        }
        writeFileSync(path.join(saida, `porte-${tema}-rolagem-${posicao.nome}.json`), `${JSON.stringify(despejo, null, 2)}\n`);
        const {textoLinhas, ...metricasBase} = lido.metricas || {};
        if (!textoLinhas) throw new Error(`posição ${posicao.nome}: sonda sem textoLinhas; esperado medição do corte de texto`);
        writeFileSync(path.join(saida, `texto-porte-${tema}-${posicao.nome}.json`), `${JSON.stringify(textoLinhas, null, 2)}\n`);
        metricas.push(metricasBase);
        console.log(`rolagem ${tema}/${posicao.nome}: st=${metricasBase.scrollTop} sh=${metricasBase.scrollHeight} ch=${metricasBase.clientHeight} max=${metricasBase.maxScrollTop} linhas=${metricasBase.linhas} vis=${metricasBase.visiveis} foco=${metricasBase.foco} fv=${metricasBase.focoVisivel} texto=${textoLinhas.linhas.length}`);
        const ack = path.join(iso.runtimeDir, 'ggb-kept', `sonda-rolagem-ok-${posicao.nome}.kept.json`);
        writeFileSync(ack, `${JSON.stringify([{origin: 'student', b64: 'eA==', at: Date.now()}])}\n`);
      }
      if (falhou) continue;
      await esperarArquivo(path.join(iso.runtimeDir, 'ggb-kept', 'sonda-rolagem-fim.kept.json'), 30000);
      writeFileSync(path.join(saida, `metricas-porte-${tema}.json`), `${JSON.stringify(metricas, null, 2)}\n`);
      ok = true;
    } finally {
      await fechar(filhoAtual);
      filhoAtual = undefined;
    }
  }
  if (!ok) throw new Error(`rolagem do popover não travou no porte em 4 boots (tema ${tema})`);
  console.log('[provar-tauri-opencode-popover-rolagem] fim sem erro');
} finally {
  if (filhoAtual && filhoAtual.exitCode === null) {
    try { filhoAtual.kill('SIGKILL'); } catch { /* já saiu */ }
  }
  const raizes = [iso.base, iso.homeIso, xdgDataCopia, xdgConfigCopia];
  try { encerrarOpencodeServeDaBaseSincrono(raizes); exigirSemServeSobrevivente(raizes); } catch (erro) {
    console.error(`AVISO limpeza: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  }
}
