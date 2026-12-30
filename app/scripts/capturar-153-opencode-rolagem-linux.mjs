// @ts-check
/* Fiel 1.5.3 Linux do popover de modelos (fatia linux-scrollbar-opcao-a-prep,
   condição 2 do Duet 20/12 09:21 BRT): sobe a cópia isolada da 1.5.3
   (Electron/Chromium preparada por preparar-fiel-cdp.mjs) no Xvfb, com a
   mesma semente `opencode-host` (1100×700, fake com
   `FAKE_OPENCODE_MANY_MODELS=60`) do harness do porte
   (provar-tauri-opencode-rolagem-linux.mjs), espera o tutor conectar, abre o
   popover pelo clique de mouse real no chip `#model-indicator` via CDP e mede
   no `#model-pop .model-list`: `larguraLista`, `larguraLinha` (linhas
   `.model-row[data-row]` visíveis), `paddingHorizontalLista` (computado em
   `medirTextoLinhasModelos`) e `larguraBarra = larguraLista −
   paddingHorizontalLista − larguraLinha`. O valor real medido aqui no mesmo
   dispatch é o que decide o ajuste do `.model-list` no porte (não se usa 294
   previsto). Não decide aceite: falha nomeada só se a medição não sair.
   Uso (Linux, dentro de Xvfb com DISPLAY):
     node scripts/capturar-153-opencode-rolagem-linux.mjs --desk <cópia 1.5.3> \
       --tema claro|escuro [--saida provas-rolagem-linux] [--timeout-ms 240000] */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {ClienteCdp, caminhoBinarioElectron} from './captura-cdp.mjs';
import {encerrarArvoreDoFilho} from './encerrar-arvore.mjs';
import {
  ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica, criarBaseIsolada,
  exigirMateriaSintetica, lancarAppIsolado,
} from './isolamento-captura.mjs';
import {montarEstadoTravado} from './semente-estado-travado.mjs';
import {medirTextoLinhasModelos} from '../casca-real/modelos-rolagem-shim.mjs';
import {resumirLargurasRolagem} from './provar-tauri-opencode-rolagem-linux.mjs';

const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const FAKE = path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
export const BOUNDS_ROLAGEM = Object.freeze({x: 40, y: 50, width: 1100, height: 700});
export const DPR_FIEL_ROLAGEM = 1;
export const MODELO_ROLAGEM = 'opencode/deepseek-v4.1-flash-free';
export const MODELOS_FAKE_ROLAGEM = '60';
export const MARCADOR_ROLAGEM = 'Estudo (B.1)';
export const TIMEOUT_PADRAO_MS = 240000;

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Argumentos do harness Linux da fiel para o popover (puro; recusa nomeada).
 * @param {string[]} argv
 * @returns {{desk: string, tema: 'claro'|'escuro', saida: string, timeoutMs: number}}
 */
export function lerArgumentosFielRolagemLinux(argv) {
  /** @param {string} nome @returns {string|undefined} */
  const pegar = (nome) => {
    const indice = argv.indexOf(nome);
    return indice >= 0 ? argv[indice + 1] : undefined;
  };
  const desk = pegar('--desk');
  if (!desk) {
    throw new Error(`capturar-153-opencode-rolagem-linux: recebido --desk=${JSON.stringify(desk ?? null)}; esperado a cópia isolada da 1.5.3 preparada por preparar-fiel-cdp.mjs (main.cjs na raiz).`);
  }
  const tema = pegar('--tema') ?? 'claro';
  if (tema !== 'claro' && tema !== 'escuro') {
    throw new Error(`capturar-153-opencode-rolagem-linux: recebido --tema=${JSON.stringify(tema)}; esperado claro|escuro.`);
  }
  const timeoutMs = Number(pegar('--timeout-ms') ?? TIMEOUT_PADRAO_MS);
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error(`capturar-153-opencode-rolagem-linux: recebido --timeout-ms=${JSON.stringify(pegar('--timeout-ms'))}; esperado número de ms > 0.`);
  }
  return {desk: path.resolve(desk), tema, saida: path.resolve(pegar('--saida') ?? 'provas-rolagem-linux'), timeoutMs};
}

/**
 * Semeia o runtime da fiel pelo módulo travado (`opencode-host`, a mesma
 * semente e o mesmo fake do harness do porte).
 * @param {import('./isolamento-captura.mjs').BaseIsolada} iso
 * @param {'claro'|'escuro'} tema
 * @returns {string}
 */
function prepararBaseDaRolagemFiel(iso, tema) {
  const runtime = iso.runtimeDir;
  montarEstadoTravado('opencode-host', {
    lado: 'fiel',
    raiz: runtime,
    tema,
    opencodePath: FAKE,
    modelo: MODELO_ROLAGEM,
    bounds: BOUNDS_ROLAGEM,
  });
  conferirSementeSintetica(runtime, MARCADOR_ROLAGEM);
  return runtime;
}

/**
 * Ambiente isolado da fiel no Linux: runtime semeado, fake do OpenCode com
 * catálogo largo, pt-BR e XDG temporário (Electron/GTK).
 * @param {import('./isolamento-captura.mjs').BaseIsolada} iso
 * @param {string} runtime @param {'claro'|'escuro'} tema @param {string} logFake
 * @returns {Record<string, string>}
 */
function ambienteDaFielRolagem(iso, runtime, tema, logFake) {
  const ambiente = ambienteIsolado(iso, {
    LEARNING_DESK_RUNTIME: runtime,
    LEARNING_DESK_OPENCODE: FAKE,
    LEARNING_DESK_OPENCODE_BASE: 'http://127.0.0.1:9',
    FAKE_OPENCODE_LOG: logFake,
    FAKE_OPENCODE_MANY_MODELS: MODELOS_FAKE_ROLAGEM,
    LANG: 'pt_BR.UTF-8',
    LC_ALL: 'pt_BR.UTF-8',
    XDG_RUNTIME_DIR: iso.tmpDir,
  });
  delete ambiente.SUMMA_SYSTEM_TITLEBAR;
  return ambiente;
}

/**
 * @param {string} arquivo
 * @param {import('node:child_process').ChildProcess} filho
 * @param {() => string} lerLogApp
 * @param {number} timeoutMs
 * @returns {Promise<void>}
 */
async function aguardarCatalogoFake(arquivo, filho, lerLogApp, timeoutMs) {
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    if (existsSync(arquivo) && readFileSync(arquivo, 'utf8').includes('/api/model')) return;
    if (filho.exitCode !== null) {
      throw new Error(`capturar-153-opencode-rolagem-linux: Electron saiu com código=${filho.exitCode} antes de o fake registrar /api/model; recebido log ${JSON.stringify(lerLogApp().slice(-1500))}; esperado o serve fake do tutor.`);
    }
    await esperar(250);
  }
  const log = existsSync(arquivo) ? readFileSync(arquivo, 'utf8').slice(-800) : '(arquivo ausente)';
  throw new Error(`capturar-153-opencode-rolagem-linux: fake não registrou /api/model em ${Math.round(timeoutMs / 1000)} s; recebido ${JSON.stringify(log)}; esperado o serve fake do tutor.`);
}

/**
 * Clique de mouse real pelo CDP (mouseMoved + mousePressed/mouseReleased),
 * como o gesto da pessoa: evita o anel de foco do `.click()` programático.
 * @param {ClienteCdp} cdp @param {string} seletor @returns {Promise<void>}
 */
async function clicarComMouse(cdp, seletor) {
  const ponto = await cdp.avaliar(`(() => {
    const el = document.querySelector(${JSON.stringify(seletor)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {x: r.left + r.width / 2, y: r.top + r.height / 2};
  })()`);
  if (!ponto) {
    throw new Error(`capturar-153-opencode-rolagem-linux: elemento ${seletor} ausente para o clique de mouse; esperado o chip do modelo (#model-indicator) na fiel.`);
  }
  await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseMoved', x: ponto.x, y: ponto.y});
  await cdp.enviar('Input.dispatchMouseEvent', {type: 'mousePressed', x: ponto.x, y: ponto.y, button: 'left', clickCount: 1});
  await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseReleased', x: ponto.x, y: ponto.y, button: 'left', clickCount: 1});
}

/**
 * Mede um tema da fiel no Linux: semente, Electron, CDP (viewport 1100×700 a
 * DPR 1, igual ao harness do porte), tutor conectado no fake, popover aberto
 * por clique real no chip, medição da `.model-list` e gravação do resumo.
 * @param {{desk: string, tema: 'claro'|'escuro', saida: string, timeoutMs: number}} opcoes
 * @returns {Promise<void>}
 */
async function medirFielRolagem(opcoes) {
  const {desk, tema, saida, timeoutMs} = opcoes;
  if (!existsSync(path.join(desk, 'main.cjs'))) {
    throw new Error(`capturar-153-opencode-rolagem-linux: ${desk} sem main.cjs; esperado a cópia da fiel 1.5.3 preparada por preparar-fiel-cdp.mjs.`);
  }
  const binario = caminhoBinarioElectron(desk);
  if (!existsSync(binario)) {
    throw new Error(`capturar-153-opencode-rolagem-linux: binário do Electron ausente em ${binario}; esperado a cópia preparada por preparar-fiel-cdp.mjs (npm ci + install.js do Electron no Linux).`);
  }
  mkdirSync(saida, {recursive: true});
  const iso = criarBaseIsolada('fiel-rol');
  const runtime = prepararBaseDaRolagemFiel(iso, tema);
  const logFake = path.join(iso.tmpDir, `fake153-rolagem-${tema}.log`);
  const ambiente = ambienteDaFielRolagem(iso, runtime, tema, logFake);
  console.log(`[fiel-rolagem] tema=${tema} desk=${desk} base=${iso.base} DISPLAY=${process.env.DISPLAY}`);
  const filho = lancarAppIsolado(iso, binario, [
    desk, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR',
    '--noerrdialogs', '--disable-gpu-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
  ], {cwd: desk, env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
  let logApp = '';
  const acumular = (/** @type {Buffer} */ pedaco) => { logApp += String(pedaco); };
  if (filho.stderr) filho.stderr.on('data', acumular);
  if (filho.stdout) filho.stdout.on('data', acumular);
  try {
    const wsDevtools = await new Promise((resolve, reject) => {
      const limite = Date.now() + Math.min(45000, timeoutMs);
      const sondar = setInterval(() => {
        const achado = /DevTools listening on (ws:\/\/\S+)/.exec(logApp);
        if (achado) { clearInterval(sondar); resolve(achado[1]); return; }
        if (filho.exitCode !== null) {
          clearInterval(sondar);
          reject(new Error(`capturar-153-opencode-rolagem-linux: Electron saiu com código ${filho.exitCode} antes de anunciar o CDP; saída: ${JSON.stringify(logApp.slice(-800))}; esperado a fiel 1.5.3 bootar sob Xvfb (DISPLAY=${process.env.DISPLAY}).`));
          return;
        }
        if (Date.now() > limite) {
          clearInterval(sondar);
          reject(new Error(`capturar-153-opencode-rolagem-linux: DevTools não anunciado em ${Math.round(Math.min(45000, timeoutMs) / 1000)} s; saída: ${JSON.stringify(logApp.slice(-800))}; esperado a fiel 1.5.3 bootar sob Xvfb.`));
        }
      }, 250);
    });
    const wsUrl = String(wsDevtools);
    const baseHttp = wsUrl.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');
    const alvo = await (async () => {
      const limite = Date.now() + Math.min(45000, timeoutMs);
      for (;;) {
        const lista = await fetch(`${baseHttp}/json/list`).then((r) => r.json()).catch(() => []);
        const pagina = lista.find((/** @type {any} */ t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (pagina) return pagina;
        if (Date.now() > limite) throw new Error('capturar-153-opencode-rolagem-linux: /json/list sem página da fiel em 45 s; esperado o alvo type=page do renderer.');
        await esperar(400);
      }
    })();
    const cdp = new ClienteCdp(alvo.webSocketDebuggerUrl);
    await cdp.conectar();
    await cdp.enviar('Page.enable');
    /* Viewport lógico igual ao do harness do porte (1100×700, DPR 1): a
       mesma janela da semente `opencode-host` nos dois lados. */
    await cdp.enviar('Emulation.setDeviceMetricsOverride', {
      width: BOUNDS_ROLAGEM.width, height: BOUNDS_ROLAGEM.height,
      deviceScaleFactor: DPR_FIEL_ROLAGEM, mobile: false,
    });
    await esperar(350);

    await cdp.esperar('matéria sintética da semente',
      `document.body && document.body.textContent.includes(${JSON.stringify(MARCADOR_ROLAGEM)})`, Math.min(45000, timeoutMs)).catch(() => null);
    const textoDom = String(await cdp.avaliar('document.body ? document.body.textContent : ""').catch(() => '') ?? '');
    exigirMateriaSintetica(textoDom, MARCADOR_ROLAGEM);
    await cdp.esperar('boot da casca',
      `!![...document.querySelectorAll('button, .aba')].find((el) => (el.innerText || el.textContent || '').includes('Caderno'))`, Math.min(45000, timeoutMs))
      .catch(async () => {
        const diag = await cdp.avaliar(`({
          href: location.href, titulo: document.title,
          texto: (document.body?.innerText || '').slice(0, 600),
        })`).catch((erro) => `avaliar falhou: ${erro.message}`);
        console.log(`[fiel-rolagem] diagnóstico sem boot: ${JSON.stringify(diag)}`);
        throw new Error('capturar-153-opencode-rolagem-linux: boot da 1.5.3 isolada não chegou à casca; esperado o botão/aba Caderno no DOM.');
      });
    const novidades = await cdp.avaliar(`(() => {
      const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').trim() === 'Entendi' && x.offsetParent !== null);
      if (!b) return 'sem aviso';
      b.click();
      return 'clicou Entendi';
    })()`).catch((e) => `erro cdp: ${e.message}`);
    console.log(`[fiel-rolagem] aviso novidades: ${novidades}`);
    await esperar(1200);

    /* O boot da fiel conecta o tutor sozinho (main.mjs connect inicial); o
       fake registra GET /api/model. Sem ele, o popover mostra o botão real
       "Chamar o tutor" (#model-pop-connect), clicado nas rodadas abaixo. */
    await aguardarCatalogoFake(logFake, filho, () => logApp, Math.min(120000, timeoutMs)).catch((erro) => {
      console.log(`[fiel-rolagem] fake ainda sem /api/model: ${erro instanceof Error ? erro.message : String(erro)}`);
    });
    let online = false;
    for (let rodada = 1; rodada <= 6 && !online; rodada += 1) {
      const estado = await cdp.avaliar(`(() => {
        const chip = document.querySelector('.mi-model')?.textContent || '';
        const chamando = document.body?.innerText?.includes('Chamando o tutor') ?? false;
        const pop = document.querySelector('#model-pop');
        const nota = document.querySelector('#model-pop-connect');
        return {chip, chamando, popFechado: !pop || pop.hidden,
          notaVisivel: !!nota && !nota.hidden && nota.getClientRects().length > 0};
      })()`).catch(() => null);
      console.log(`[fiel-rolagem] tutor estado ${rodada}: ${JSON.stringify(estado)}`);
      if (estado && estado.chip && !/Tutor sem resposta|Chamando o tutor/i.test(estado.chip) && !estado.chamando) {
        online = true;
        break;
      }
      if (estado?.popFechado) {
        await cdp.avaliar(`document.querySelector('#model-indicator')?.click()`).catch(() => null);
        await esperar(900);
      }
      const clicou = await cdp.avaliar(`(() => {
        const b = document.querySelector('#model-pop-connect');
        if (!b || b.hidden || !b.getClientRects().length) return 'sem-botao';
        b.click();
        return 'clicou';
      })()`).catch(() => 'erro');
      console.log(`[fiel-rolagem] reconectar rodada ${rodada}: ${clicou}`);
      await esperar(2500);
    }
    if (!online) console.log('[fiel-rolagem] tutor não confirmou online; seguindo para abrir o popover');

    const popFechado = await cdp.avaliar(
      `(() => { const pop = document.querySelector('#model-pop'); return !pop || pop.hidden; })()`).catch(() => true);
    if (!popFechado) {
      await cdp.avaliar(`document.querySelector('#model-indicator')?.click()`).catch(() => null);
      await cdp.esperar('popover fechado antes de reabrir',
        `(() => { const pop = document.querySelector('#model-pop'); return !pop || pop.hidden; })()`, Math.min(30000, timeoutMs)).catch(() => null);
      await esperar(500);
    }
    await cdp.esperar('chip de modelo (#model-indicator)',
      `(() => { const el = document.querySelector('#model-indicator'); return !!el && el.getClientRects().length > 0; })()`, Math.min(30000, timeoutMs));
    await clicarComMouse(cdp, '#model-indicator');
    console.log('[fiel-rolagem] chip clicado com mouse real via CDP');

    /* Espera o popover encher e a lista ficar estável (4 leituras iguais),
       como no script da fiel do macOS; se a lista vier vazia com o botão de
       conectar visível, clica o botão e continua. */
    let linhasLista = 0;
    let anterior = -1;
    let leiturasIguais = 0;
    const limiteLinha = Date.now() + Math.min(90000, timeoutMs);
    for (;;) {
      const estado = await cdp.avaliar(`(() => {
        const pop = document.querySelector('#model-pop');
        const aberto = !!pop && !pop.hidden;
        const nota = document.querySelector('#model-pop-connect');
        return {
          aberto,
          linhas: aberto ? pop.querySelectorAll('.model-row[data-row]').length : 0,
          notaVisivel: aberto && !!nota && !nota.hidden && nota.getClientRects().length > 0,
        };
      })()`).catch(() => ({aberto: false, linhas: 0, notaVisivel: false}));
      if (estado.linhas > 0 && estado.linhas === anterior) {
        leiturasIguais += 1;
        if (leiturasIguais >= 4) { linhasLista = estado.linhas; break; }
      } else {
        leiturasIguais = 0;
      }
      anterior = estado.linhas;
      if (estado.notaVisivel) {
        await cdp.avaliar(`document.querySelector('#model-pop-connect')?.click()`).catch(() => null);
        await esperar(2000);
      }
      if (Date.now() > limiteLinha) { linhasLista = estado.linhas; break; }
      await esperar(700);
    }
    if (!(linhasLista > 0)) {
      throw new Error('capturar-153-opencode-rolagem-linux: popover de modelos sem .model-row[data-row] depois de abrir; esperado o catálogo fake (FAKE_OPENCODE_MANY_MODELS=60) no #model-pop .model-list.');
    }
    console.log(`[fiel-rolagem] popover aberto: ${linhasLista} linhas .model-row[data-row]`);
    await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseMoved', x: 5, y: 5}).catch(() => null);
    await esperar(800);

    const medicao = await cdp.avaliar(`(() => {
      const medir = ${medirTextoLinhasModelos.toString()};
      const textoLinhas = medir(document);
      const lista = document.querySelector('#model-pop .model-list');
      if (!lista) return {textoLinhas: null};
      const caixa = lista.getBoundingClientRect();
      const rows = [...lista.querySelectorAll('.model-row[data-row]')];
      return {
        textoLinhas,
        listRect: [caixa.x, caixa.y, caixa.width, caixa.height],
        linhas: rows.length,
        visiveis: textoLinhas && Array.isArray(textoLinhas.linhas) ? textoLinhas.linhas.length : 0,
        scrollTop: Math.round(lista.scrollTop * 100) / 100,
        scrollHeight: lista.scrollHeight,
        clientHeight: lista.clientHeight,
      };
    })()`);
    if (!medicao || !medicao.textoLinhas) {
      throw new Error('capturar-153-opencode-rolagem-linux: #model-pop .model-list ausente na medição depois de abrir o popover; esperado o listbox da fiel montado.');
    }
    const larguras = resumirLargurasRolagem(medicao);
    const resumo = {
      tema,
      lado: 'fiel',
      larguraLista: larguras.larguraLista,
      larguraLinha: larguras.larguraLinha,
      larguraBarra: larguras.larguraBarra,
      paddingHorizontalLista: larguras.paddingHorizontalLista,
      paddingHorizontalMedido: larguras.paddingHorizontalMedido,
      linhas: medicao.linhas,
      visiveis: medicao.visiveis,
      uniforme: larguras.largurasLinhas.length === 1,
      largurasLinhas: larguras.largurasLinhas,
      scrollHeight: medicao.scrollHeight,
      clientHeight: medicao.clientHeight,
    };
    writeFileSync(path.join(saida, `fiel-metricas-${tema}.json`), `${JSON.stringify(medicao)}\n`);
    writeFileSync(path.join(saida, `fiel-resumo-${tema}.json`), `${JSON.stringify(resumo, null, 2)}\n`);
    console.log(`[fiel-rolagem] tema=${tema} OK lista=${resumo.larguraLista} linha=${resumo.larguraLinha} barra=${resumo.larguraBarra} paddingH=${resumo.paddingHorizontalLista} paddingMedido=${resumo.paddingHorizontalMedido} linhas=${resumo.linhas} visiveis=${resumo.visiveis} sh=${resumo.scrollHeight} ch=${resumo.clientHeight}`);
  } catch (erro) {
    writeFileSync(path.join(saida, `fiel-app-${tema}.log`), logApp);
    throw erro;
  } finally {
    await encerrarArvoreDoFilho(filho);
  }
}

async function principal() {
  if (process.platform !== 'linux') {
    throw new Error(`capturar-153-opencode-rolagem-linux: recebido plataforma=${JSON.stringify(process.platform)}; esperado linux com X11/Xvfb (a medição roda no CI Linux).`);
  }
  if (!process.env.DISPLAY) {
    throw new Error('capturar-153-opencode-rolagem-linux: recebido DISPLAY ausente; esperado o DISPLAY do Xvfb (a janela da fiel é dirigida por CDP).');
  }
  const opcoes = lerArgumentosFielRolagemLinux(process.argv.slice(2));
  await medirFielRolagem(opcoes);
}

const executadoDireto = Boolean(process.argv[1])
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executadoDireto) {
  principal().catch((erro) => {
    console.error(`capturar-153-opencode-rolagem-linux ERRO ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  });
}
