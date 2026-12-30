// @ts-check
/* Par estrutural TRAVADO do porte (lado porte da fatia
   opencode-paridade-estrutural): sobe o .app Tauri isolado com
   SUMMA_NATIVO_LADO_PROVA=estrutura (sonda despeja o DOM quando ele
   aquieta), tutor REAL sobre a CÓPIA do login (XDG só para a cópia,
   nunca os reais), semente sintética idêntica à da fiel (curso sem
   PDF, bounds 1100x700, pt-BR, seleção no modelo grátis) e gestos
   reais para travar o estado pedido antes do despejo:
   chip (sem gesto) | provedores (engrenagem > Configurações) |
   modelos (clique no chip, popover do catálogo). Um estado por
   execução; até 3 boots conferindo os textos do despejo. Uso:
   node scripts/provar-tauri-opencode-estrutural.mjs --binario <app> \
     --copia <pasta xdg do porte> --saida <dir> --estado chip|provedores|modelos \
     [--tema claro|escuro] [--base <dir>]
   Fora do CI (rede + login copiado); nunca imprime segredo. */
import {execFile} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada,
  encerrarOpencodeServeDaBaseSincrono, exigirSemServeSobrevivente, registrarRaizDaProva,
} from './isolamento-captura.mjs';
import {expandirDespejo} from './estrutural.mjs';
import {modeloGratisDaCopia} from './modelo-gratis-ao-vivo.mjs';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const CURSO = 'Curso sintético — opencode real';
const BOUNDS = {x: 40, y: 50, width: 1100, height: 700};
/* Frações medidas na janela do par (1100x700, porte-claro-chip.png):
   engrenagem no topo direito; item Configurações logo abaixo dela no
   popover (a fração antiga 0.105, da janela 1190x763, caía na faixa de
   tema e o diálogo nunca abria — medido); chip do modelo no rodapé
   direito do tutor. */
const FRACOES = {engrenagem: [0.975, 0.075], configuracoes: [0.868, 0.118], pastas: [0.082, 0.543], chip: [0.94, 0.905]};

const argv = process.argv.slice(2);
/** @param {string} nome @returns {string} */
const valor = (nome) => (argv.includes(nome) ? argv[argv.indexOf(nome) + 1] : '');
const binario = valor('--binario');
const copia = valor('--copia');
const saida = valor('--saida');
const tema = valor('--tema') === 'escuro' ? 'escuro' : 'claro';
const estado = valor('--estado');
if (!binario || !copia || !saida || !['chip', 'provedores', 'modelos'].includes(estado)) {
  throw new Error('uso: --binario <app> --copia <pasta xdg> --saida <dir> --estado chip|provedores|modelos [--tema claro|escuro] [--base <dir>] (recebido: --estado ' + JSON.stringify(estado) + ')');
}
mkdirSync(saida, {recursive: true});
mkdirSync(path.join(saida, 'logs'), {recursive: true});
const base = valor('--base') || path.join(saida, `iso-porte-estrutural-${tema}-${estado}`);
const iso = criarBaseIsolada('opencode-estrutural-porte', base);
const metaDir = path.join(copia, '..', 'meta');
mkdirSync(metaDir, {recursive: true});
writeFileSync(path.join(metaDir, `estrutural-porte-${tema}-${estado}.json`),
  `${JSON.stringify({base: iso.base, runtimeDir: iso.runtimeDir}, null, 2)}\n`);
const xdgDataCopia = path.join(copia, 'xdg-data');
const xdgConfigCopia = path.join(copia, 'xdg-config');
registrarRaizDaProva(iso, xdgDataCopia);
registrarRaizDaProva(iso, xdgConfigCopia);
const BINARIO_OPENCODE_REAL = path.join(process.env.HOME || '', '.opencode/bin/opencode');
if (!existsSync(BINARIO_OPENCODE_REAL)) throw new Error(`OpenCode real não achado em ${BINARIO_OPENCODE_REAL}`);
/* Modelo grátis escolhido AO VIVO na cópia (regra do projeto de 16/12:
   nada do mundo externo fixo no script; o antigo grátis fixo saiu do
   plano gratuito e travou capturas por horas). Mesma escolha da fiel
   (capturar-153-opencode-estrutural): custo zero no /api/model, ordem
   determinística — a semente abaixo usa esses ids. */
const {modelo: GRATIS_AO_VIVO, candidatos: GRATIS_CANDIDATOS} = await modeloGratisDaCopia(copia);
const MODELO_GRATIS = GRATIS_AO_VIVO.idCompleto;
const NOME_GRATIS = GRATIS_AO_VIVO.name;
console.log(`modelo grátis ao vivo: ${MODELO_GRATIS} (${JSON.stringify(NOME_GRATIS)}); `
  + `${GRATIS_CANDIDATOS.length} custo-zero na cópia`);

function semear() {
  const pastaCurso = path.join(iso.runtimeDir, 'curso');
  mkdirSync(pastaCurso, {recursive: true});
  writeFileSync(path.join(iso.runtimeDir, 'config.json'), JSON.stringify({
    /* Mesma semente da fiel (capturar-153-opencode-estrutural): vaultPath
       preenchido, pasta/workspace da matéria e painel sintético. Sem
       vaultPath o campo "Pasta do vault / dados" nascia vazio no par. */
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
    /* O snapshot do seletor que a fiel grava depois de picar o grátis no
       popover (`desk.json` da base fiel): recentes, favoritos, padrão e
       último, com os ids do modelo escolhido ao vivo na cópia. O estado
       MODELOS nasce travado com esse mesmo retrato, sem depender do
       pick por AX (que falhava entre boots sob contenção). */
    modelRecents: {[GRATIS_AO_VIVO.provider]: [[GRATIS_AO_VIVO.provider, GRATIS_AO_VIVO.id]]},
    modelFavorites: {},
    modelDefault: null,
    modelLast: {provider: GRATIS_AO_VIVO.provider, id: GRATIS_AO_VIVO.id, effort: 'default'},
  }));
  writeFileSync(path.join(iso.runtimeDir, 'janela-limites.json'), `${JSON.stringify(BOUNDS)}\n`);
  mkdirSync(path.join(iso.runtimeDir, 'estudo'), {recursive: true});
  /* Sinal da sonda no campo sondaSinal da loja (arquivo da lista
     fechada): o despejo só sai quando o harness gravar "pronto" com
     o estado travado confirmado (ver shim-boot). */
  const lojaSemeada = {counter: 0, current: '', sessions: [], resumos: {}, sondaSinal: 'aguardando', selecao: MODELO_GRATIS};
  writeFileSync(path.join(iso.runtimeDir, 'estudo', 'tutor-sessoes.json'), JSON.stringify(lojaSemeada));
  conferirSementeSintetica(iso.runtimeDir, CURSO);
}
/** @type {Record<string, string>} */
const env = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_TEMA: tema, SUMMA_NATIVO_TUTOR_FAKE: '0',
  SUMMA_NATIVO_LADO_PROVA: 'estrutura', LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8',
  OPENCODE_DISABLE_AUTOUPDATE: '1',
  /* A fiel roda do ref153 sem o helper `visual-check/windows`, então
     `windowCaptureAvailable` dela é false; no porte a costura de
     fixture zera a disponibilidade de captura (mesma semente do G4,
     RESULTADO-RECAPTURA-ISOLADA) para o diálogo de Configurações
     comparar o mesmo estado. */
  SUMMA_NATIVO_CAPTURA_FIXTURE: '0',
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
 * @param {number} pid @param {string} destino @returns {Promise<void>}
 */
async function despejarAx(pid, destino) {
  const texto = await arvoreAx(pid);
  if (texto) {
    writeFileSync(destino, texto);
    console.log(`ax: ${destino}`);
  } else {
    console.log(`ax indisponível para ${destino}`);
  }
  return texto;
}
/**
 * Árvore AX da janela como texto ('' quando indisponível). É a leitura
 * que o harness tem do estado travado antes de liberar a sonda.
 * @param {number} pid @returns {Promise<string>}
 */
function arvoreAx(pid) {
  return new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ, 'ax-arvore.swift'), String(pid), '500'],
      {timeout: 90000}, (erro, saidaAx) => resolve(erro ? '' : String(saidaAx)));
  });
}
/**
 * Âncoras do estado travado na árvore AX.
 * @param {string} textoAx @returns {boolean}
 */
function estadoNaAx(textoAx) {
  if (!textoAx) return false;
  /* Provedores: a lista do diálogo não aparece na árvore AX (medido:
     0 hits para ChatGPT com o diálogo aberto), então o proxy é o
     connect resolvido (nome no chip) — depois dele o harness clica
     "Verificar de novo" para buscar a lista já aquecida. */
  if (estado === 'provedores') return textoAx.includes(NOME_GRATIS);
  if (estado === 'chip') return textoAx.includes(NOME_GRATIS);
  return textoAx.includes(NOME_GRATIS) && textoAx.includes('Automático (o OpenCode escolhe)');
}
/**
 * Pressiona um botão AX por trecho do título, com retentativas (os
 * cliques por fração erravam o item entre boots — medido).
 * @param {number} pid @param {string} trecho @param {number} [tentativas]
 * @returns {Promise<boolean>}
 */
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
/**
 * Conta os botões AX visíveis com o trecho (sem pressionar).
 * @param {number} pid @param {string} trecho @returns {Promise<number>}
 */
function contarAx(pid, trecho) {
  return new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ, 'ax-pressionar.swift'), String(pid), trecho, 'contar'],
      {timeout: 90000}, (erro, saidaAx) => {
        const n = Number.parseInt(String(saidaAx).trim(), 10);
        resolve(erro || Number.isNaN(n) ? 0 : n);
      });
  });
}
/**
 * Centro (fração da janela) de um botão AX por trecho/índice.
 * @param {number} pid @param {string} trecho @param {number} indice
 * @returns {Promise<{fx: number, fy: number}|null>}
 */
async function fracaoDoBotaoAx(pid, trecho, indice) {
  const retTexto = await new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ, 'ax-pressionar.swift'), String(pid), trecho, 'retangulo', String(indice)],
      {timeout: 90000}, (erro, saidaAx) => resolve(erro ? '' : String(saidaAx)));
  });
  const partes = retTexto.trim().split(/\s+/).map(Number);
  if (partes.length !== 4 || partes.some((n) => Number.isNaN(n))) return null;
  const [rx, ry, rw, rh] = partes;
  const geo = (await geometriaJanela(pid)).split(/\s+/).slice(1).join(' ');
  const [wx, wy, ww, wh] = geo.split(',').map(Number);
  if (!ww || !wh || Number.isNaN(wx)) return null;
  return {fx: (rx + rw / 2 - wx) / ww, fy: (ry + rh / 2 - wy) / wh};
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
/** @param {string} dir @returns {number} */
function contarFinsEstrutura(dir) {
  /* O desk.log rotaciona em dumps longos: o fim pode estar no .1. */
  let texto = '';
  try { texto += readFileSync(path.join(dir, 'desk.log.1'), 'utf8'); } catch { /* sem rotação */ }
  try { texto += readFileSync(path.join(dir, 'desk.log'), 'utf8'); } catch { /* log ainda não existe */ }
  return (texto.match(/desk\.estrutura \\"fim\\"/g) || []).length;
}
/**
 * @param {string} dir @param {number} minimo @returns {Promise<boolean>}
 */
async function esperarEstruturaFim(dir, minimo) {
  const fimLog = Date.now() + 300000;
  while (Date.now() < fimLog) {
    if (contarFinsEstrutura(dir) >= minimo) return true;
    await esperar(500);
  }
  return false;
}
/**
 * @param {string} kept @param {number} [tentativa]
 * @returns {{locale: string, textos: string}|null}
 */
function lerDespejoPorte(kept, tentativa = 1) {
  try {
    const itens = JSON.parse(readFileSync(kept, 'utf8'));
    const despejo = JSON.parse(Buffer.from(String(itens?.[0]?.b64 || ''), 'base64').toString('utf8'));
    if (!String(despejo.locale || '').startsWith('pt')) {
      console.log(`locale do porte ≠ pt-BR: ${JSON.stringify(despejo.locale)}`);
      return null;
    }
    const textos = expandirDespejo(despejo).linhas.map((l) => String(l.texto || '')).join('\n');
    const nome = estadoNoDespejo(textos)
      ? `porte-${tema}-${estado}.json`
      : `porte-${tema}-${estado}-tentativa${tentativa}.json`;
    writeFileSync(path.join(saida, nome), `${JSON.stringify(despejo, null, 2)}\n`);
    console.log(`despejo do porte: ${despejo.linhas?.length} linhas -> ${nome}`);
    return {locale: despejo.locale, textos};
  } catch (erro) {
    console.log(`despejo ilegível: ${erro instanceof Error ? erro.message.slice(0, 200) : String(erro)}`);
    return null;
  }
}
/**
 * Confere os textos-âncora do estado travado no despejo do porte.
 * @param {string} textos @returns {boolean}
 */
function estadoNoDespejo(textos) {
  if (estado === 'chip') return textos.includes(NOME_GRATIS);
  if (estado === 'provedores') return textos.includes('Entrar com uma conta') && textos.includes('ChatGPT') && textos.includes('Conectado');
  return textos.includes('Recentes') && textos.includes(NOME_GRATIS) && textos.includes('DeepSeek');
}

/**
 * Sobe o porte na base isolada e espera a janela (180 s, como na prova real).
 * @returns {Promise<import('node:child_process').ChildProcess>}
 */
async function subir() {
  const filho = lancarAppIsolado(iso, binario, ['-AppleLanguages', '(pt-BR)'], {env, stdio: ['ignore', 'pipe', 'pipe']});
  let saidaApp = '';
  filho.stdout?.on('data', (/** @type {Buffer} */ pedaco) => { saidaApp += String(pedaco); });
  filho.stderr?.on('data', (/** @type {Buffer} */ pedaco) => { saidaApp += String(pedaco); });
  filho.on('exit', (codigo, sinal) => {
    writeFileSync(path.join(saida, 'logs', `porte-${tema}-${estado}.log`), `codigo=${codigo} sinal=${sinal}\n${saidaApp.slice(-4000)}`);
  });
  const limite = Date.now() + 180_000;
  for (;;) {
    try { await geometriaJanela(/** @type {number} */ (filho.pid)); break; } catch { /* ainda não abriu */ }
    if (Date.now() > limite) throw new Error(`janela do porte não apareceu em 180 s. Saída:\n${saidaApp.slice(-1500)}`);
    await esperar(500);
  }
  return filho;
}
/**
 * Fecha gracioso (⌘Q) e confere que nenhum serve da base sobreviveu.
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
 * Gestos que travam o estado pedido (o despejo sai no DOM quieto depois).
 * @param {number} pid
 */
async function travarEstado(pid) {
  if (estado === 'chip') {
    await esperar(30000); /* serve real + catálogo: o chip só resolve quente */
    return;
  }
  if (estado === 'provedores') {
    /* Abrir TARDE, com o connect resolvido: o GET da lista dispara na
       abertura da seção e, antes do aquecimento (~25 s de serve,
       medido), volta vazio e fica guardado. Com o diálogo aberto
       depois do nome no chip, a 1ª busca já vem quente. A abertura
       engrenagem→Configurações por fração falhava em 2 de 3 boots
       (medido no escuro), então cada rodada confere pela AX se o
       diálogo abriu (navegação "Pastas e programas" presente). */
    await esperar(8000);
    const limiteChip = Date.now() + 120000;
    for (;;) {
      const textoAx = await arvoreAx(pid);
      if (textoAx.includes('Tutor sem resposta') || textoAx.includes('O tutor não atendeu')) {
        console.log('provedores: tutor sem resposta no boot; recolhe para nova tentativa');
        return;
      }
      if (textoAx.includes(NOME_GRATIS)) break;
      if (Date.now() > limiteChip) { console.log('provedores: chip não resolveu na AX em 120 s; segue mesmo assim'); break; }
      await esperar(5000);
    }
    for (let rodada = 1; rodada <= 3; rodada++) {
      await gestos(pid, 'activate', 'click', String(FRACOES.engrenagem[0]), String(FRACOES.engrenagem[1]), 'wait', '2500');
      await fotografar(pid, path.join(saida, 'logs', `porte-${tema}-${estado}-pop.png`)).catch(() => null);
      await gestos(pid, 'click', String(FRACOES.configuracoes[0]), String(FRACOES.configuracoes[1]), 'wait', '3000');
      if (await pressionarAx(pid, 'Pastas e programas', 2)) {
        await esperar(8000);
        break;
      }
      await gestos(pid, 'click', String(FRACOES.pastas[0]), String(FRACOES.pastas[1]), 'wait', '6000');
      const textoAx = await arvoreAx(pid);
      console.log(`provedores rodada ${rodada}: diálogo na AX=${textoAx.includes('Pastas e programas')}`);
      if (textoAx.includes('Pastas e programas')) break;
    }
    return;
  }
  await esperar(12000);
  /* Estado MODELOS travado pela semente (seleção + recents do snapshot
     fiel): espera o connect resolver e o chip ganhar o nome real; abre o
     popover pelo centro do botão na AX (a fração fixa errava o botão
     curto), confere a busca "Buscar modelos" na AX e repete o clique se
     o popover não tiver aberto. */
  {
    const limiteChipAx = Date.now() + 120000;
    for (;;) {
      const textoAx = await arvoreAx(pid);
      if (textoAx.includes('Tutor sem resposta') || textoAx.includes('O tutor não atendeu')) {
        console.log('modelos: tutor sem resposta no boot; recolhe para nova tentativa');
        return;
      }
      if (textoAx.includes(NOME_GRATIS) && !textoAx.includes('Chamando o tutor')) break;
      if (Date.now() > limiteChipAx) { console.log('modelos: chip não resolveu na AX em 120 s; segue mesmo assim'); break; }
      await esperar(4000);
    }
  }
  let popoverAberto = false;
  for (let tentativa = 1; tentativa <= 3 && !popoverAberto; tentativa++) {
    const chipFracao = await fracaoDoBotaoAx(pid, 'Trocar modelo e esforço', 0);
    console.log(`modelos rodada ${tentativa}: fração do chip=${JSON.stringify(chipFracao)}`);
    if (chipFracao) {
      await gestos(pid, 'activate', 'click', String(chipFracao.fx.toFixed(4)), String(chipFracao.fy.toFixed(4)), 'wait', '1200');
    } else if (!await pressionarAx(pid, 'Trocar modelo e esforço', 2, 0)) {
      await gestos(pid, 'activate', 'click', String(FRACOES.chip[0]), String(FRACOES.chip[1]), 'wait', '1200');
    }
    const limiteAbre = Date.now() + 15000;
    while (Date.now() < limiteAbre) {
      const textoPop = await arvoreAx(pid);
      if (textoPop.includes('Automático (o OpenCode escolhe)')) { popoverAberto = true; break; }
      await esperar(1200);
    }
  }
  console.log(`modelos: popover aberto=${popoverAberto}`);
  await esperar(1500);
}

let filhoAtual;
let ok = false;
try {
  for (let tentativa = 1; tentativa <= 3 && !ok; tentativa++) {
    semear();
    const kept = path.join(iso.runtimeDir, 'ggb-kept', 'sonda-estrutura.kept.json');
    rmSync(kept, {force: true});
    const finsAntes = contarFinsEstrutura(iso.runtimeDir);
    filhoAtual = await subir();
    const pid = /** @type {number} */ (filhoAtual.pid);
    try {
      await travarEstado(pid);
      /* Espera o estado travado aparecer na árvore AX e só então
         libera a sonda (sinal "pronto"): sem isso a sonda despejava
         no quieto errado (connecting, popover ou diálogo fechado). */
      let prontoAx = false;
      let textoAx = '';
      /* Tetos por estado: a sonda tem teto próprio de 240 s desde o
         boot, então o poll precisa sobrar para o sinal + o despejo.
         Em provedores a AX não enxerga nem chip nem lista atrás do
         modal (medido) — poll curto só para o aquecimento passar. */
      const tetoPollAx = estado === 'provedores' ? 60000 : (estado === 'modelos' ? 15000 : 120000);
      const limiteAx = Date.now() + tetoPollAx;
      let tutorFalhou = false;
      while (Date.now() < limiteAx) {
        textoAx = await arvoreAx(pid);
        tutorFalhou = textoAx.includes('Tutor sem resposta') || textoAx.includes('O tutor não atendeu');
        prontoAx = !tutorFalhou && estadoNaAx(textoAx);
        console.log(`ax poll ${estado}: pronto=${prontoAx} (${textoAx.length} caracteres)`);
        if (prontoAx || tutorFalhou) break;
        await esperar(5000);
      }
      if (textoAx) writeFileSync(path.join(saida, 'logs', `porte-${tema}-${estado}-ax.txt`), textoAx);
      if (tutorFalhou) {
        console.log(`${estado} tentativa ${tentativa}/3: tutor sem resposta; recolhe sem despejar`);
        continue;
      }
      if (estado === 'provedores') {
        /* A 1ª busca da lista, antes do aquecimento, volta vazia e o
           renderer a guarda; "Verificar de novo" refaz o GET já
           aquecido (AX primeiro; fração medida no diag como reserva). */
        if (!await pressionarAx(pid, 'Verificar de novo', 6)) {
          await gestos(pid, 'click', '0.902', '0.73', 'wait', '25000').catch(() => null);
        } else {
          await esperar(25000);
        }
      }
      await gestos(pid, 'moveabs', '5', '5').catch(() => null);
      await esperar(800);
      await fotografar(pid, path.join(saida, `porte-${tema}-${estado}-diag.png`)).catch(() => null);
      /* Libera a sonda: sondaSinal=pronto preservando o resto da loja
         (o app pode tê-la regravado entre a semente e aqui). */
      const caminhoLoja = path.join(iso.runtimeDir, 'estudo', 'tutor-sessoes.json');
      let lojaAtual = {};
      try { lojaAtual = JSON.parse(readFileSync(caminhoLoja, 'utf8')); } catch { /* loja ilegível: recria mínima */ }
      if (!lojaAtual || typeof lojaAtual !== 'object') lojaAtual = {};
      lojaAtual.sondaSinal = 'pronto';
      if (typeof lojaAtual.selecao !== 'string') lojaAtual.selecao = MODELO_GRATIS;
      writeFileSync(caminhoLoja, JSON.stringify(lojaAtual));
      console.log(`sinal pronto gravado (ax=${prontoAx})`);
      const fim = await esperarEstruturaFim(iso.runtimeDir, finsAntes + 1);
      await fotografar(pid, path.join(saida, `porte-${tema}-${estado}.png`)).catch(() => null);
      const lido = fim ? lerDespejoPorte(kept, tentativa) : null;
      ok = Boolean(lido && estadoNoDespejo(lido.textos));
      console.log(`${estado} tentativa ${tentativa}/3: sonda fim=${fim} estadoNoDespejo=${ok}`);
    } finally {
      await fechar(filhoAtual);
      filhoAtual = undefined;
    }
  }
  if (!ok) throw new Error(`estado ${estado} não travou no despejo do porte em 3 boots (tema ${tema})`);
  rmSync(path.join(saida, `porte-${tema}-${estado}-diag.png`), {force: true});
  console.log('[provar-tauri-opencode-estrutural] fim sem erro');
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
