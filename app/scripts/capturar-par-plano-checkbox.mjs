// @ts-check
/* Par travado fiel 1.5.3 × porte Tauri do POPOVER PLANO com relógio
   congelado (fatia plano-checkbox): mesma semente sintética nos dois
   lados (matéria "Estudo (B.1)", revisão e plano B.7 com 3 tarefas —
   1 marcada + 2 desmarcadas — e 1 prova), pt-BR forçado por processo,
   janela 1100×700, tema claro/escuro, rota Caderno → Plano e o mesmo
   instante congelado em todos os relógios que pintam texto. A fiel
   recebe Date.now do main via inspector e do renderer via CDP; o
   porte recebe SUMMA_NATIVO_RELOGIO_PROVA (costura inerte no Rust).
   Fotografa a janela (screencapture 2200×1400), despeja a estrutura
   compacta dos dois lados e roda o comparador de página inteira.

   Uso: node scripts/capturar-par-plano-checkbox.mjs <claro|escuro> <etapa>
   (etapa vira prefixo dos artefatos em capturas-plano-checkbox/: ex.:
   antes/depois). Todo lançamento passa por isolamento-captura.mjs
   (base temporária própria, nada de dados reais). O binário do porte
   vem de SUMMA_PORTE_BIN (cópia do .app feita por esta fatia). */
import {execFile} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import path from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

import {ClienteCdp, derrubarArvore} from './captura-cdp.mjs';
import {extrairFonteDespejo} from './estrutural.mjs';
import {
  ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica,
  criarBaseIsolada, exigirMateriaSintetica, lancarAppIsolado,
} from './isolamento-captura.mjs';
import {INSTANTE_CONGELADO_MS, conferirEstadoTravado, metadadoDoPar, montarEstadoTravado} from './semente-estado-travado.mjs';

const execFileP = promisify(execFile);
const temaBruto = process.argv[2];
const etapa = process.argv[3];
if (temaBruto !== 'claro' && temaBruto !== 'escuro') {
  throw new Error(`uso: capturar-par-plano-checkbox.mjs <claro|escuro> <etapa>; tema recebido ${JSON.stringify(temaBruto)}, esperado claro ou escuro`);
}
if (!etapa || !/^[a-z0-9][a-z0-9-]*$/.test(etapa)) {
  throw new Error(`uso: capturar-par-plano-checkbox.mjs <claro|escuro> <etapa>; etapa recebida ${JSON.stringify(etapa)}, esperado rótulo em minúsculas [a-z0-9-] (ex.: antes, depois)`);
}
const tema = temaBruto;
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_TAURI = path.join(RAIZ_SCRIPTS, '..');
const SAIDA = path.join(RAIZ_TAURI, 'capturas-plano-checkbox');
const REF_DESK = process.env.SUMMA153_REF_DESK
  || 'ref153';
const BIN_FIEL = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const FAKE_OPENCODE = process.env.SUMMA_NATIVO_FAKE_OPENCODE
  || path.join(RAIZ_SCRIPTS, '..', 'testes-fakes', 'fake-opencode.mjs');
const BINARIO_PORTE = process.env.SUMMA_PORTE_BIN
  || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/plano-checkbox-prova/Summa.app/Contents/MacOS/summa-nativo-tauri');
const MARCADOR = 'Estudo (B.1)';

/** Espera `ms` de relógio real do harness (nunca o congelado). */
function aguardar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Porta livre para o inspector do processo principal da fiel. */
function portaLivre() {
  return new Promise((resolve, reject) => {
    const servidor = createServer();
    servidor.once('error', reject);
    servidor.listen(0, '127.0.0.1', () => {
      const porta = servidor.address().port;
      servidor.close(() => resolve(porta));
    });
  });
}

/**
 * Lê a geometria da maior janela do pid via janela.swift.
 * @param {number} pid
 * @returns {Promise<{wid: string, x: number, y: number, largura: number, altura: number}>}
 */
async function infoJanela(pid) {
  const saida = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)]);
  const texto = String(saida.stdout).trim();
  const achado = /^(\d+)\s+(-?\d+),(-?\d+),(\d+),(\d+)$/.exec(texto);
  if (!achado) {
    throw new Error(`janela.swift: saída recebida ${JSON.stringify(texto)}; esperado "<wid> <x>,<y>,<largura>,<altura>" do pid ${pid}`);
  }
  return {wid: achado[1], x: Number(achado[2]), y: Number(achado[3]), largura: Number(achado[4]), altura: Number(achado[5])};
}

/** Fotografa a janela do pid (PNG 2× da janela inteira, sem sombra). */
async function janelaPng(pid, destino) {
  const info = await infoJanela(pid);
  await execFileP('screencapture', ['-x', '-o', '-l', info.wid, destino]);
  console.log(`captura salva: ${destino} (${etapa} ${ladoRotulo} ${tema})`);
}

/** Gestos HID reais (frações da janela, como nas provas B.7). */
async function gestos(pid, ...operacoes) {
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), ...operacoes]);
}

/** Move o ponteiro real para fora da janela (limpa :hover de abas/linhas). */
async function moverPonteiroFora(pid, esperarMs = 1200) {
  const ret = await infoJanela(pid);
  const telaX = ret.x + ret.largura + 40;
  const telaY = ret.y + 100;
  await gestos(pid, 'moveabs', String(telaX), String(telaY), 'wait', String(esperarMs));
}

/** Congela o Date.now do processo principal da fiel via inspector. */
async function congelarMainFiel(portaInspector) {
  const baseHttp = `http://127.0.0.1:${portaInspector}`;
  let wsUrl = '';
  const limite = Date.now() + 45000;
  for (;;) {
    const lista = await fetch(`${baseHttp}/json/list`).then((r) => r.json()).catch(() => []);
    const alvo = lista.find((t) => t.type === 'node' && t.webSocketDebuggerUrl);
    if (alvo) { wsUrl = alvo.webSocketDebuggerUrl; break; }
    if (Date.now() > limite) {
      throw new Error(`inspector da fiel não respondeu em ${baseHttp}/json/list (recebido: sem alvo node; esperado: inspector vivo para congelar o main)`);
    }
    await aguardar(300);
  }
  const cliente = new ClienteCdp(wsUrl);
  cliente.ws.addEventListener('error', () => {});
  await cliente.conectar();
  const tolerar = async (rotulo, fn) => {
    try { return await fn(); } catch (erro) {
      console.log(`inspector: ${rotulo} recusado (${erro.message}); seguindo`);
      return null;
    }
  };
  await tolerar('enable', () => cliente.enviar('Debugger.enable'));
  let valor = await tolerar('patch', () => cliente.avaliar(`Date.now = () => ${INSTANTE_CONGELADO_MS}; Date.now()`));
  if (valor !== INSTANTE_CONGELADO_MS) {
    await tolerar('resume', () => cliente.enviar('Debugger.resume'));
    valor = await cliente.avaliar(`Date.now = () => ${INSTANTE_CONGELADO_MS}; Date.now()`);
  }
  if (valor !== INSTANTE_CONGELADO_MS) {
    throw new Error(`congelamento do main da fiel falhou (recebido: Date.now()=${valor}; esperado: ${INSTANTE_CONGELADO_MS})`);
  }
  await tolerar('resume final', () => cliente.enviar('Debugger.resume'));
  cliente.ws.close();
  console.log(`main da fiel congelado em ${INSTANTE_CONGELADO_MS} via inspector :${portaInspector}`);
}

/** Clica no elemento visível cujo texto casa (fluxo da fiel via CDP). */
async function clicarTextoFiel(cdp, texto) {
  const clicou = await cdp.avaliar(`(() => {
    const visivel = (el) => !!(el.offsetWidth || el.offsetHeight);
    const alvos = [...document.querySelectorAll('button, [role="tab"], a')]
      .filter((el) => visivel(el) && (el.textContent || '').trim().includes(${JSON.stringify(texto)}));
    const alvo = alvos.find((el) => (el.textContent || '').trim() === ${JSON.stringify(texto)}) || alvos[0];
    if (!alvo) return false;
    alvo.click();
    return true;
  })()`);
  console.log(`fiel: clique "${texto}": ${clicou}`);
  return clicou;
}

/** Confere que o despejo compacto mostra as 3 checkboxes do Plano. */
function conferirDespejoPlano(despejo, rotulo) {
  const linhas = despejo?.linhas;
  if (!Array.isArray(linhas)) {
    throw new Error(`despejo ${rotulo} sem linhas (recebido: ${JSON.stringify(despejo?.linhas)}; esperado array de linhas do despejo compacto)`);
  }
  const caixas = linhas.filter((l) => l?.[4]?.['aria-label'] === 'Feita').length;
  if (caixas !== 3) {
    throw new Error(`despejo ${rotulo} com ${caixas} checkbox "Feita" (recebido: ${caixas}; esperado 3 tarefas do Plano aberto)`);
  }
  if (!String(despejo.locale || '').startsWith('pt')) {
    throw new Error(`locale do despejo ${rotulo} ≠ pt-BR (recebido: ${JSON.stringify(despejo.locale)}; esperado pt*)`);
  }
}

/** Conta os fins da sonda estrutura no desk.log da casca. */
function contarFinsEstrutura(casca) {
  try {
    return (readFileSync(path.join(casca, 'desk.log'), 'utf8').match(/desk\.estrutura \\"fim\\"/g) || []).length;
  } catch { return 0; }
}

/** Espera o fim novo da sonda estrutura (o despejo sai com o DOM quieto). */
async function esperarEstruturaFim(casca, minimo) {
  const limite = Date.now() + 120000;
  while (Date.now() < limite) {
    if (contarFinsEstrutura(casca) >= minimo) return true;
    await aguardar(500);
  }
  return false;
}

/** Lado fiel: lança isolado, congela relógios, abre o Plano, despeja e fotografa. */
async function capturarFiel() {
  if (!existsSync(BIN_FIEL)) {
    throw new Error(`Electron da fiel 1.5.3 não achado em ${BIN_FIEL} (recebido: ausente; esperado: fonte ref153 com node_modules)`);
  }
  const iso = criarBaseIsolada('capturar-par-plano-fiel');
  const estadoMontado = montarEstadoTravado('plano-congelado', {
    lado: 'fiel', raiz: iso.runtimeDir, tema, instanteMs: INSTANTE_CONGELADO_MS,
  });
  const runtime = iso.runtimeDir;
  conferirSementeSintetica(runtime, MARCADOR);
  const portaInspector = await portaLivre();
  const ambiente = ambienteIsolado(iso, {
    LEARNING_DESK_RUNTIME: runtime,
    LEARNING_DESK_DIR: REF_DESK,
    SUMMA_DESK_SUPPRESS_FIRST_RUN: '1',
    LANG: 'pt_BR.UTF-8',
    LC_ALL: 'pt_BR.UTF-8',
    LEARNING_DESK_OPENCODE: FAKE_OPENCODE,
    LEARNING_DESK_OPENCODE_BASE: 'http://127.0.0.1:9',
  });
  const filho = lancarAppIsolado(iso, BIN_FIEL, [
    REF_DESK, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR',
    `--inspect=${portaInspector}`, '-AppleShowScrollBars', 'WhenScrolling',
  ], {cwd: REF_DESK, env: ambiente, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe']});
  let saidaDevtools = '';
  let conferencia = null;
  const acumular = (pedaco) => { saidaDevtools += String(pedaco); };
  filho.stderr.on('data', acumular);
  filho.stdout.on('data', acumular);
  try {
    await congelarMainFiel(portaInspector);
    const wsDevtools = await new Promise((resolve, reject) => {
      const limite = Date.now() + 45000;
      const sondar = setInterval(() => {
        const achado = /DevTools listening on (ws:\/\/\S+)/.exec(saidaDevtools);
        if (achado) { clearInterval(sondar); resolve(achado[1]); return; }
        if (Date.now() > limite) {
          clearInterval(sondar);
          reject(new Error(`CDP da fiel não anunciou a porta; saída: ${saidaDevtools.slice(-400)}`));
        }
      }, 300);
    });
    const baseHttp = wsDevtools.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');
    const alvoPrincipal = await (async () => {
      const limite = Date.now() + 45000;
      for (;;) {
        const lista = await fetch(`${baseHttp}/json/list`).then((r) => r.json()).catch(() => []);
        const achado = lista.find((t) => t.type === 'page' && /Summa/.test(t.title || ''));
        if (achado) return achado;
        if (Date.now() > limite) throw new Error('CDP: página principal da fiel não apareceu');
        await aguardar(500);
      }
    })();
    const cdp = new ClienteCdp(alvoPrincipal.webSocketDebuggerUrl);
    cdp.ws.addEventListener('error', () => {});
    await cdp.conectar();
    await cdp.enviar('Page.enable');
    await cdp.enviar('Page.bringToFront').catch(() => null);
    await cdp.enviar('Emulation.setFocusEmulationEnabled', {enabled: true}).catch(() => null);
    await cdp.avaliar(`Date.now = () => ${INSTANTE_CONGELADO_MS}; Date.now()`);
    await cdp.esperar('matéria sintética da semente', `document.body && document.body.textContent.includes(${JSON.stringify(MARCADOR)})`, 45000).catch(() => null);
    exigirMateriaSintetica(String(await cdp.avaliar(`document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), MARCADOR);
    await cdp.esperar('casca pronta', `document.body && document.body.innerText.length > 40`, 45000);
    await cdp.esperar('botão de fechar das Novidades', `!!document.querySelector('#release-close')`, 8000).catch(() => null);
    await cdp.avaliar(`(() => {
      const fechar = document.querySelector('#release-close');
      if (fechar) { fechar.click(); return true; }
      const entendi = [...document.querySelectorAll('button')].find((el) => (el.textContent || '').trim() === 'Entendi');
      if (entendi) entendi.click();
      return !!entendi;
    })()`).catch(() => false);
    await aguardar(1200);
    await clicarTextoFiel(cdp, 'Caderno');
    await cdp.esperar('caderno aberto', `document.body.innerText.includes('Caderno de revisão')`, 30000);
    await clicarTextoFiel(cdp, 'Plano');
    await cdp.esperar('plano aberto', `document.body.innerText.includes('Plano de estudo')`, 20000);
    await cdp.esperar('três checkboxes do Plano', `document.querySelectorAll('.study-plan-row>input[type=checkbox]').length === 3`, 10000);
    const marcadas = await cdp.avaliar(`[...document.querySelectorAll('.study-plan-row>input[type=checkbox]')].map((el) => !!el.checked)`);
    if (JSON.stringify(marcadas) !== JSON.stringify([true, false, false])) {
      throw new Error(`estado das tarefas da fiel inesperado (recebido: ${JSON.stringify(marcadas)}; esperado [true,false,false])`);
    }
    await aguardar(1200);
    await moverPonteiroFora(filho.pid, 1600);
    const sobHover = await cdp.avaliar(`document.querySelectorAll('.study-plan-row:hover, .study-plan-row :hover').length`);
    console.log(`fiel: linhas do Plano sob hover=${sobHover}`);
    const fonteShim = readFileSync(path.join(RAIZ_TAURI, 'casca-real', 'shim-boot.mjs'), 'utf8');
    const despejo = await cdp.avaliar(`(${extrairFonteDespejo(fonteShim)})()`);
    if (!String(despejo?.locale || '').startsWith('pt')) {
      throw new Error(`locale da fiel ≠ pt-BR (recebido: ${JSON.stringify(despejo?.locale)}; esperado: pt*; despejo recusado)`);
    }
    conferirDespejoPlano(despejo, 'FIEL');
    mkdirSync(SAIDA, {recursive: true});
    const caminhoDespejo = path.join(SAIDA, `${etapa}-fiel-${tema}.json`);
    writeFileSync(caminhoDespejo, `${JSON.stringify(despejo, null, 2)}\n`);
    console.log(`estrutura fiel salva: ${caminhoDespejo} (${despejo?.linhas?.length} linhas, locale ${despejo?.locale})`);
    await janelaPng(filho.pid, path.join(SAIDA, `${etapa}-fiel-${tema}.png`));
    conferencia = conferirEstadoTravado({
      nome: 'plano-congelado', lado: 'fiel', raiz: runtime, hashDeclarado: estadoMontado.hash,
    });
  } finally {
    await derrubarArvore(filho).catch(() => null);
  }
  return {runtime, hashDeclarado: estadoMontado.hash, conferencia, estadoDeclarado: estadoMontado.estado};
}

/** Lado porte: lança isolado com o relógio congelado, gestos até o Plano, foto e despejo. */
async function capturarPorte() {
  if (!existsSync(BINARIO_PORTE)) {
    throw new Error(`binário do porte não achado em ${BINARIO_PORTE} (recebido: ausente; esperado cópia do .app em SUMMA_PORTE_BIN ou no cache de prova da fatia)`);
  }
  const iso = criarBaseIsolada('capturar-par-plano-porte');
  const estadoMontado = montarEstadoTravado('plano-congelado', {
    lado: 'porte', raiz: iso.runtimeDir, tema, instanteMs: INSTANTE_CONGELADO_MS,
  });
  const casca = iso.runtimeDir;
  conferirSementeSintetica(casca, MARCADOR);
  const finsAntes = contarFinsEstrutura(casca);
  const filho = lancarAppIsolado(iso, BINARIO_PORTE, ['-AppleLanguages', '(pt-BR)', '-AppleShowScrollBars', 'WhenScrolling'], {
    env: ambienteIsolado(iso, {
      SUMMA_NATIVO_CASCA: '1',
      SUMMA_NATIVO_CASCA_DIR: casca,
      SUMMA_NATIVO_TEMA: tema,
      SUMMA_NATIVO_TUTOR_FAKE: '1',
      SUMMA_NATIVO_LADO_PROVA: 'estrutura',
      SUMMA_NATIVO_RELOGIO_PROVA: String(INSTANTE_CONGELADO_MS),
      LANG: 'pt_BR.UTF-8',
      LC_ALL: 'pt_BR.UTF-8',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  filho.stderr.on('data', (pedaco) => process.stderr.write(`[casca] ${pedaco}`));
  if (!filho.pid) throw new Error(`binário do porte sem pid: ${BINARIO_PORTE}`);
  let conferencia = null;
  try {
    const limiteJanela = Date.now() + 45000;
    for (;;) {
      const geo = await infoJanela(filho.pid)
        .then((ret) => ret.wid).catch(() => '');
      if (geo) break;
      if (Date.now() > limiteJanela) throw new Error('janela do porte não apareceu em 45 s');
      await aguardar(500);
    }
    await aguardar(3500);
    await gestos(filho.pid, 'click', '0.243', '0.075', 'wait', '3000');
    await gestos(filho.pid, 'click', '0.560', '0.075', 'wait', '800');
    await moverPonteiroFora(filho.pid, 2500);
    await aguardar(1600);
    mkdirSync(SAIDA, {recursive: true});
    await janelaPng(filho.pid, path.join(SAIDA, `${etapa}-porte-${tema}.png`));
    conferencia = conferirEstadoTravado({
      nome: 'plano-congelado', lado: 'porte', raiz: casca, hashDeclarado: estadoMontado.hash,
    });
    const fim = await esperarEstruturaFim(casca, finsAntes + 1);
    console.log(`sonda estrutura do porte: ${fim ? 'fim' : 'NAO concluída em 120 s'}`);
    if (!fim) throw new Error('sonda estrutura do porte não terminou (despejo ausente; par sem evidência)');
  } finally {
    try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
    await aguardar(400);
  }
  const kept = path.join(casca, 'ggb-kept', 'sonda-estrutura.kept.json');
  const origem = existsSync(kept) ? kept : path.join(casca, 'desk.log');
  const caminhoDespejo = path.join(SAIDA, `${etapa}-porte-${tema}.json`);
  await execFileP('node', [path.join(RAIZ_SCRIPTS, 'estrutural-do-log.mjs'), origem, caminhoDespejo]);
  const despejo = JSON.parse(readFileSync(caminhoDespejo, 'utf8'));
  conferirDespejoPlano(despejo, 'PORTE');
  return {casca, hashDeclarado: estadoMontado.hash, conferencia};
}

mkdirSync(SAIDA, {recursive: true});
let ladoRotulo = 'fiel';
const ladoFiel = await capturarFiel();
ladoRotulo = 'porte';
const ladoPorte = await capturarPorte();
const relatorio = path.join(SAIDA, `${etapa}-${tema}-estrutural.txt`);
const caminhoEstado = path.join(SAIDA, `${etapa}-${tema}-estado.json`);
const metadadoEstado = metadadoDoPar('plano-congelado', ladoFiel, ladoPorte);
/* Diagnóstico (captura real 17/12): grava a projeção lida do disco de cada lado para achar o campo que diverge do declarado. */
for (const [rotulo, lado] of [['fiel', ladoFiel], ['porte', ladoPorte]]) {
  writeFileSync(path.join(SAIDA, `${etapa}-${tema}-projecao-${rotulo}.json`), `${JSON.stringify(lado.conferencia?.projecao ?? null, null, 2)}\n`);
}
writeFileSync(path.join(SAIDA, `${etapa}-${tema}-projecao-declarada.json`), `${JSON.stringify(ladoFiel.estadoDeclarado ?? null, null, 2)}\n`);
writeFileSync(caminhoEstado, `${JSON.stringify(metadadoEstado, null, 2)}\n`);
console.log(`estado travado (${etapa} ${tema}): hash=${metadadoEstado.hashDeclarado} valido=${metadadoEstado.valido}`);
let saidaComparador = '';
let codigoComparador = 0;
try {
  const r = await execFileP('node', [
    path.join(RAIZ_SCRIPTS, 'estrutural-comparar.mjs'),
    path.join(SAIDA, `${etapa}-fiel-${tema}.json`),
    path.join(SAIDA, `${etapa}-porte-${tema}.json`),
    relatorio, ladoFiel.runtime, ladoPorte.casca, caminhoEstado,
  ]);
  saidaComparador = `${r.stdout}\n${r.stderr}`;
} catch (erro) {
  codigoComparador = erro.code ?? 1;
  saidaComparador = `${erro.stdout || ''}\n${erro.stderr || ''}`;
}
console.log(`comparador (${etapa} ${tema}): ${saidaComparador.trim()} (código ${codigoComparador})`);
if (!existsSync(relatorio)) {
  throw new Error(`comparador não gerou relatório em ${relatorio} (recebido: arquivo ausente; esperado relatório textual da página inteira)`);
}
console.log(`par congelado do Plano (${etapa} ${tema}) capturado; relatório em ${relatorio}`);
