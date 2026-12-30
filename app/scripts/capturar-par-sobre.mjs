// @ts-check
/* Par visual fiel 1.5.3 × porte Tauri do diálogo Sobre (fatia sobre-par):
   mesma semente `plano-congelado`, base isolada por `isolamento-captura.mjs`,
   janela 1100×700, mesmo caminho do usuário (paleta → Sobre) e sem rede real
   (fetch do main da fiel trocado por recusa offline via inspector; renderer
   com http/https bloqueado pelo CDP; porte com SUMMA_NATIVO_SEM_REDE=1).
   A fiel roda no modo de app instalado/oficial DMG pelo marcador
   `release-install.json` (`kind: 'macos-dmg'`) na cópia em cache do ref153,
   restaurado ao fim. Despeja estrutura + estilo resolvido (claro e escuro)
   e fotografa a janela só no claro; o pixel compara o recorte do diálogo.
   Uso: node scripts/capturar-par-sobre.mjs <claro|escuro> [etapa]
   Saídas em capturas-par-sobre/ com prefixo `<etapa>-` quando informado. */
import {execFile} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import path from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

import {ClienteCdp, derrubarArvore} from './captura-cdp.mjs';
import {expandirDespejo, extrairFonteDespejo} from './estrutural.mjs';
import {
  ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica,
  criarBaseIsolada, exigirMateriaSintetica, lancarAppIsolado,
} from './isolamento-captura.mjs';
import {INSTANTE_CONGELADO_MS, conferirEstadoTravado, metadadoDoPar, montarEstadoTravado} from './semente-estado-travado.mjs';
import {conferirDespejoSobre, conferirModoInstaladoFiel, prepararModoInstaladoFiel} from './sobre-par-apoio.mjs';
import {recortarParDialogo} from './sobre-par-recorte.mjs';

const execFileP = promisify(execFile);
const temaBruto = process.argv[2];
if (temaBruto !== 'claro' && temaBruto !== 'escuro') {
  throw new Error(`uso: capturar-par-sobre.mjs <claro|escuro> [etapa]; tema recebido ${JSON.stringify(temaBruto)}, esperado "claro" ou "escuro"`);
}
const etapaBruta = process.argv[3] || '';
if (etapaBruta && !/^[a-z0-9][a-z0-9-]*$/.test(etapaBruta)) {
  throw new Error(`uso: capturar-par-sobre.mjs <claro|escuro> [etapa]; etapa recebida ${JSON.stringify(etapaBruta)}, esperado rótulo em minúsculas [a-z0-9-] (ex.: r2)`);
}
const tema = temaBruto;
const PREFIXO = etapaBruta ? `${etapaBruta}-` : '';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_TAURI = path.join(RAIZ_SCRIPTS, '..');
const SAIDA = path.join(RAIZ_TAURI, 'capturas-par-sobre');
const REF_DESK = process.env.SUMMA153_REF_DESK
  || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/ref153');
const BIN_FIEL = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const FAKE_OPENCODE = process.env.SUMMA_NATIVO_FAKE_OPENCODE
  || path.join(RAIZ_TAURI, 'testes-fakes/fake-opencode.mjs');
const APP_PORTE = process.env.SUMMA_PORTE_APP
  || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/sobre-par/Summa.app');
const BINARIO_PORTE = process.env.SUMMA_PORTE_BIN
  || path.join(APP_PORTE, 'Contents/MacOS/summa-nativo-tauri');
const INFO_PLIST = path.join(APP_PORTE, 'Contents/Info.plist');
const MARCADOR = 'Estudo (B.1)';
const ESTADO = 'plano-congelado';
const TEXTO_UPDATE_FALHA = 'Não foi possível verificar agora.';
const CAMINHO_FIEL = path.join(SAIDA, `${PREFIXO}${tema}-fiel.json`);
const CAMINHO_PORTE = path.join(SAIDA, `${PREFIXO}${tema}-porte.json`);
const CAMINHO_RELATORIO = path.join(SAIDA, `${PREFIXO}${tema}-estrutural.txt`);
const CAMINHO_ESTADO = path.join(SAIDA, `${PREFIXO}${tema}-estado.json`);
const CAMINHO_MODO = path.join(SAIDA, `${PREFIXO}modo-fiel.json`);

/** Espera `ms` de relógio real do harness. */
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
  console.log(`captura salva: ${destino} (sobre ${tema})`);
}

/** Gestos HID reais do porte (frações da janela, como nas provas B.7). */
async function gestos(pid, ...operacoes) {
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), ...operacoes]);
}

/** Move o ponteiro real para fora da janela (limpa :hover). */
async function moverPonteiroFora(pid, esperarMs = 1200) {
  const ret = await infoJanela(pid);
  await gestos(pid, 'moveabs', String(ret.x + ret.largura + 40), String(ret.y + 100), 'wait', String(esperarMs));
}

/** Lê versão do Info.plist, mtime e md5 do binário do bundle do porte. */
async function lerDadosDoBundle() {
  for (const [rotulo, caminho] of [['Info.plist', INFO_PLIST], ['binário', BINARIO_PORTE]]) {
    if (!existsSync(caminho)) {
      throw new Error(`bundle do porte sem ${rotulo} em ${caminho} (recebido: ausente; esperado cópia do .app em ${APP_PORTE} ou SUMMA_PORTE_APP/SUMMA_PORTE_BIN)`);
    }
  }
  const versao = String((await execFileP('/usr/libexec/PlistBuddy', ['-c', 'Print CFBundleShortVersionString', INFO_PLIST])).stdout).trim();
  const md5 = String((await execFileP('md5', ['-q', BINARIO_PORTE])).stdout).trim();
  const dados = {
    app: APP_PORTE, binario: BINARIO_PORTE, versaoInfoPlist: versao, md5Binario: md5,
    infoPlistMtime: statSync(INFO_PLIST).mtime.toISOString(),
  };
  console.log(`bundle do porte: versão=${versao} md5=${md5} Info.plist mtime=${dados.infoPlistMtime}`);
  return dados;
}

/** Congela o relógio e troca o fetch do main da fiel por recusa offline. */
async function congelarMainFiel(portaInspector) {
  const baseHttp = `http://127.0.0.1:${portaInspector}`;
  let wsUrl = '';
  const limite = Date.now() + 45000;
  for (;;) {
    const lista = await fetch(`${baseHttp}/json/list`).then((r) => r.json()).catch(() => []);
    const alvo = lista.find((t) => t.type === 'node' && t.webSocketDebuggerUrl);
    if (alvo) { wsUrl = alvo.webSocketDebuggerUrl; break; }
    if (Date.now() > limite) {
      throw new Error(`inspector da fiel não respondeu em ${baseHttp}/json/list (recebido: sem alvo node; esperado inspector vivo para bloquear a rede do main)`);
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
  const patch = `Date.now = () => ${INSTANTE_CONGELADO_MS}; globalThis.fetch = async () => { throw new Error('rede bloqueada pelo harness sobre-par (offline simulado)'); }; [Date.now(), typeof globalThis.fetch]`;
  let valor = await tolerar('patch relogio+fetch', () => cliente.avaliar(patch));
  if (!Array.isArray(valor) || valor[0] !== INSTANTE_CONGELADO_MS || valor[1] !== 'function') {
    await tolerar('resume', () => cliente.enviar('Debugger.resume'));
    valor = await cliente.avaliar(patch);
  }
  if (!Array.isArray(valor) || valor[0] !== INSTANTE_CONGELADO_MS || valor[1] !== 'function') {
    throw new Error(`congelamento/rede do main da fiel falhou (recebido: ${JSON.stringify(valor)}; esperado [${INSTANTE_CONGELADO_MS}, "function"])`);
  }
  await tolerar('resume final', () => cliente.enviar('Debugger.resume'));
  cliente.ws.close();
  console.log(`main da fiel congelado em ${INSTANTE_CONGELADO_MS} e com fetch offline simulado via inspector :${portaInspector}`);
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

/** O caminho do diálogo Sobre num despejo (subárvore com id about-dialog). */
function caminhoDoDialogoSobre(despejo) {
  const linhas = expandirDespejo(despejo).linhas;
  for (const linha of linhas) {
    const attrs = /** @type {Record<string, string>} */ (linha.attrs || {});
    if (linha.tag === 'dialog' && attrs.id === 'about-dialog') return linha.caminho;
  }
  throw new Error('diálogo Sobre não achado no despejo (recebido: nenhum <dialog id="about-dialog">; esperado o diálogo aberto)');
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

/** Lado fiel: lança isolado, bloqueia rede, abre o Sobre pela paleta, despeja e fotografa. */
async function capturarFiel() {
  if (!existsSync(BIN_FIEL)) {
    throw new Error(`Electron da fiel 1.5.3 não achado em ${BIN_FIEL} (recebido: ausente; esperado ref153 com node_modules)`);
  }
  const iso = criarBaseIsolada('capturar-par-sobre-fiel');
  const estadoMontado = montarEstadoTravado(ESTADO, {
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
  const marcadorModo = prepararModoInstaladoFiel(REF_DESK);
  let filho = null;
  let saidaDevtools = '';
  let conferencia = null;
  try {
    filho = lancarAppIsolado(iso, BIN_FIEL, [
      REF_DESK, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR',
      `--inspect=${portaInspector}`, '-AppleShowScrollBars', 'WhenScrolling',
    ], {cwd: REF_DESK, env: ambiente, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe']});
    const acumular = (pedaco) => { saidaDevtools += String(pedaco); };
    filho.stderr.on('data', acumular);
    filho.stdout.on('data', acumular);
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
    const relogioRenderer = await cdp.avaliar(`Date.now = () => ${INSTANTE_CONGELADO_MS}; Date.now()`);
    if (relogioRenderer !== INSTANTE_CONGELADO_MS) {
      throw new Error(`congelamento do relógio do renderer da fiel falhou (recebido: ${JSON.stringify(relogioRenderer)}; esperado ${INSTANTE_CONGELADO_MS})`);
    }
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
    await cdp.enviar('Network.enable');
    await cdp.enviar('Network.setBlockedURLs', {urls: ['http://*', 'https://*']});
    const onLine = await cdp.avaliar(`navigator.onLine`);
    if (onLine !== true) {
      throw new Error(`navigator.onLine da fiel=${JSON.stringify(onLine)}; esperado true para o estado UpdateFailed (não UpdateOffline)`);
    }
    console.log('fiel: rede do renderer bloqueada (http/https) e navigator.onLine=true');
    const abriu = await clicarTextoFiel(cdp, 'Buscar');
    if (!abriu) {
      await cdp.enviar('Input.dispatchKeyEvent', {type: 'keyDown', key: 'k', code: 'KeyK', windowsVirtualKeyCode: 75, modifiers: 4});
      await cdp.enviar('Input.dispatchKeyEvent', {type: 'keyUp', key: 'k', code: 'KeyK', windowsVirtualKeyCode: 75, modifiers: 4});
    }
    await cdp.esperar('paleta aberta', `(() => { const i = document.querySelector('.palette-input'); return !!i && i.offsetParent !== null; })()`, 15000);
    await aguardar(800);
    await cdp.enviar('Input.insertText', {text: 'Sobre'});
    await aguardar(1000);
    const clicouItem = await cdp.avaliar(`(() => {
      const folhas = [...document.querySelectorAll('*')]
        .filter((el) => el.children.length === 0 && (el.textContent || '').trim() === 'Sobre' && el.offsetParent !== null);
      if (!folhas.length) return false;
      const alvo = folhas[0].closest('[role="option"], button, [role="tab"], a, li, [role="menuitem"]') || folhas[0];
      alvo.click();
      return true;
    })()`).catch(() => false);
    console.log(`fiel: item Sobre da paleta: ${clicouItem}`);
    if (!clicouItem) {
      await cdp.enviar('Input.dispatchKeyEvent', {type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13});
      await cdp.enviar('Input.dispatchKeyEvent', {type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13});
    }
    await cdp.esperar('diálogo Sobre aberto', `document.querySelector('#about-dialog')?.open === true`, 30000);
    await cdp.esperar('update em falha sem rede', `(document.querySelector('#about-update')?.innerText || '').includes(${JSON.stringify(TEXTO_UPDATE_FALHA)})`, 45000);
    await cdp.esperar('componentes assentados', `(() => {
      const b = document.querySelector('#component-rows');
      return !!b && b.children.length > 0 && !(b.innerText || '').includes('Verificando');
    })()`, 30000);
    const modo = await conferirModoInstaladoFiel(cdp);
    console.log(`fiel: modo instalado/oficial confirmado: updateOrigin=${JSON.stringify(modo.origem)} updateSwitchTarget=${JSON.stringify(modo.alvoSwitch)} origem=${JSON.stringify(modo.dom.origemTexto)}`);
    await aguardar(1600);
    await moverPonteiroFora(filho.pid, 1200);
    await cdp.avaliar(`document.activeElement && document.activeElement.blur ? document.activeElement.blur() : null`).catch(() => null);
    await aguardar(600);
    const fonteShim = readFileSync(path.join(RAIZ_TAURI, 'casca-real', 'shim-boot.mjs'), 'utf8');
    const despejo = await cdp.avaliar(`(${extrairFonteDespejo(fonteShim)})()`);
    if (!String(despejo?.locale || '').startsWith('pt')) {
      throw new Error(`locale da fiel ≠ pt-BR (recebido: ${JSON.stringify(despejo?.locale)}; esperado pt*; despejo recusado)`);
    }
    conferirDespejoSobre(despejo, 'FIEL', TEXTO_UPDATE_FALHA);
    mkdirSync(SAIDA, {recursive: true});
    writeFileSync(CAMINHO_FIEL, `${JSON.stringify(despejo, null, 2)}\n`);
    writeFileSync(CAMINHO_MODO, `${JSON.stringify({
      marcador: {arquivo: marcadorModo.arquivo, conteudo: marcadorModo.conteudo, existiaAntes: marcadorModo.existiaAntes},
      ...modo,
    }, null, 2)}\n`);
    console.log(`estrutura fiel salva: ${CAMINHO_FIEL} (${despejo?.linhas?.length} linhas, locale ${despejo?.locale})`);
    if (tema === 'claro') await janelaPng(filho.pid, path.join(SAIDA, `${PREFIXO}${tema}-fiel.png`));
    conferencia = conferirEstadoTravado({
      nome: ESTADO, lado: 'fiel', raiz: runtime, hashDeclarado: estadoMontado.hash,
    });
  } finally {
    if (filho) await derrubarArvore(filho).catch(() => null);
    marcadorModo.restaurar();
  }
  return {runtime, hashDeclarado: estadoMontado.hash, conferencia, estadoDeclarado: estadoMontado.estado};
}

/** Lado porte: lança isolado, abre o Sobre pela paleta (⌘K), foto e sonda estrutura. */
async function capturarPorte() {
  if (!existsSync(BINARIO_PORTE)) {
    throw new Error(`binário do porte não achado em ${BINARIO_PORTE} (recebido: ausente; esperado cópia do .app em ${APP_PORTE} ou SUMMA_PORTE_BIN)`);
  }
  const iso = criarBaseIsolada('capturar-par-sobre-porte');
  const estadoMontado = montarEstadoTravado(ESTADO, {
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
      LEARNING_DESK_OPENCODE: FAKE_OPENCODE,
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
      const wid = await infoJanela(filho.pid).then((ret) => ret.wid).catch(() => '');
      if (wid) break;
      if (Date.now() > limiteJanela) throw new Error('janela do porte não apareceu em 45 s');
      await aguardar(500);
    }
    await aguardar(3500);
    await gestos(filho.pid, 'activate', 'cmd', '40', 'wait', '1800', 'typekey', 'Sobre', 'wait', '1200',
      'key', 'return', 'wait', '1500', 'click', '0.409', '0.271', 'wait', '800');
    await moverPonteiroFora(filho.pid, 2500);
    await aguardar(1400);
    mkdirSync(SAIDA, {recursive: true});
    if (tema === 'claro') await janelaPng(filho.pid, path.join(SAIDA, `${PREFIXO}${tema}-porte.png`));
    conferencia = conferirEstadoTravado({
      nome: ESTADO, lado: 'porte', raiz: casca, hashDeclarado: estadoMontado.hash,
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
  await execFileP('node', [path.join(RAIZ_SCRIPTS, 'estrutural-do-log.mjs'), origem, CAMINHO_PORTE]);
  const despejo = JSON.parse(readFileSync(CAMINHO_PORTE, 'utf8'));
  conferirDespejoSobre(despejo, 'PORTE', TEXTO_UPDATE_FALHA);
  return {casca, hashDeclarado: estadoMontado.hash, conferencia};
}

mkdirSync(SAIDA, {recursive: true});
const dadosBundle = await lerDadosDoBundle();
writeFileSync(path.join(SAIDA, `${PREFIXO}bundle.json`), `${JSON.stringify(dadosBundle, null, 2)}\n`);
const ladoFiel = await capturarFiel();
const ladoPorte = await capturarPorte();
const metadadoEstado = metadadoDoPar(ESTADO, ladoFiel, ladoPorte);
for (const [rotulo, lado] of [['fiel', ladoFiel], ['porte', ladoPorte]]) {
  writeFileSync(path.join(SAIDA, `${PREFIXO}${tema}-projecao-${rotulo}.json`), `${JSON.stringify(lado.conferencia?.projecao ?? null, null, 2)}\n`);
}
writeFileSync(path.join(SAIDA, `${PREFIXO}${tema}-projecao-declarada.json`), `${JSON.stringify(ladoFiel.estadoDeclarado ?? null, null, 2)}\n`);
writeFileSync(CAMINHO_ESTADO, `${JSON.stringify(metadadoEstado, null, 2)}\n`);
console.log(`estado travado (sobre ${tema}): estado=${ESTADO} hashDeclarado=${metadadoEstado.hashDeclarado} hashFiel=${metadadoEstado.hashFiel} hashPorte=${metadadoEstado.hashPorte} valido=${metadadoEstado.valido}`);
if (!metadadoEstado.valido) {
  throw new Error(`PAR INVÁLIDO (sobre ${tema}): hashDeclarado=${JSON.stringify(metadadoEstado.hashDeclarado)} hashFiel=${JSON.stringify(metadadoEstado.hashFiel)} hashPorte=${JSON.stringify(metadadoEstado.hashPorte)} divergenciaBoot=${JSON.stringify(metadadoEstado.divergenciaBoot)}; esperado hashFiel === hashPorte === hashDeclarado com valido=true`);
}
const escopo = caminhoDoDialogoSobre(JSON.parse(readFileSync(CAMINHO_FIEL, 'utf8')));
let saidaComparador = '';
let codigoComparador = 0;
try {
  const r = await execFileP('node', [
    path.join(RAIZ_SCRIPTS, 'estrutural-comparar.mjs'),
    CAMINHO_FIEL, CAMINHO_PORTE, CAMINHO_RELATORIO, ladoFiel.runtime, ladoPorte.casca, CAMINHO_ESTADO,
  ], {env: {...process.env, ESTRUTURA_ESCOPO: escopo}});
  saidaComparador = `${r.stdout}\n${r.stderr}`;
} catch (erro) {
  codigoComparador = erro.code ?? 1;
  saidaComparador = `${erro.stdout || ''}\n${erro.stderr || ''}`;
}
console.log(`comparador estrutural (sobre ${tema}, escopo ${escopo}): ${saidaComparador.trim()} (código ${codigoComparador})`);
if (!existsSync(CAMINHO_RELATORIO)) {
  throw new Error(`comparador não gerou relatório em ${CAMINHO_RELATORIO} (recebido: arquivo ausente; esperado relatório textual da página inteira)`);
}
let codigoPixel = 0;
if (tema === 'claro') {
  const caminhoPixel = path.join(SAIDA, `${PREFIXO}claro-pixel.json`);
  const caminhoRecorte = path.join(SAIDA, `${PREFIXO}claro-recorte.json`);
  try {
    const recorte = recortarParDialogo({
      pngFiel: path.join(SAIDA, `${PREFIXO}claro-fiel.png`),
      pngPorte: path.join(SAIDA, `${PREFIXO}claro-porte.png`),
      despejoFiel: JSON.parse(readFileSync(CAMINHO_FIEL, 'utf8')),
      despejoPorte: JSON.parse(readFileSync(CAMINHO_PORTE, 'utf8')),
      escopo,
      destinoFiel: path.join(SAIDA, `${PREFIXO}claro-recorte-fiel.png`),
      destinoPorte: path.join(SAIDA, `${PREFIXO}claro-recorte-porte.png`),
    });
    writeFileSync(caminhoRecorte, `${JSON.stringify(recorte, null, 2)}\n`);
    console.log(`recorte do diálogo (claro): ${JSON.stringify(recorte.recortePx)} rectFiel=${JSON.stringify(recorte.rectCssFiel)} rectPorte=${JSON.stringify(recorte.rectCssPorte)} -> ${caminhoRecorte}`);
    const r = await execFileP('node', [
      path.join(RAIZ_SCRIPTS, 'comparar-capturas.mjs'),
      recorte.destinoFiel, recorte.destinoPorte,
      '--json', '--estado', CAMINHO_ESTADO,
    ]);
    writeFileSync(caminhoPixel, String(r.stdout));
    const pixel = JSON.parse(String(r.stdout));
    console.log(`comparador de pixel (claro, recorte): diferentes=${pixel.diferentes} (${Number(pixel.percentual).toFixed(3)}%) total=${pixel.total} bbox=${pixel.bbox ? `${pixel.bbox.x0},${pixel.bbox.y0}..${pixel.bbox.x1},${pixel.bbox.y1}` : 'nenhuma'} -> ${caminhoPixel}`);
  } catch (erro) {
    codigoPixel = erro.code ?? 1;
    console.error(`comparador de pixel (claro, recorte) falhou: ${erro.stderr || erro.message}`);
  }
}
if (codigoComparador !== 0 || codigoPixel !== 0) process.exitCode = 1;
console.log(`par do Sobre (${tema}) capturado; relatório em ${CAMINHO_RELATORIO}`);
