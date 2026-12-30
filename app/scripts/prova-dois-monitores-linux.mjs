// @ts-check
/* Prova de CI (Linux/X11 com Xvfb e dois monitores RandR) da posição da
   janela principal do porte: para cada cenário cria uma base isolada
   (isolamento-captura.mjs) com curso sintético e bounds em estado.json,
   abre o binário do porte, lê a posição real via xdotool/xwininfo e
   compara, com tolerância 0 px, com a regra pura do `placeWindow` da 1.5.3
   (geometria-dois-monitores.mjs, desk/lib.cjs:64-77). Sem WM no Xvfb a
   medição é exata; a moldura do WM, se houver, entra no relatório.
   No mesmo display, o caso ao vivo do menu Alt (B.11 N36; prova do
   `autoHideMenuBar` da 1.5.3: `desk-menu.cjs:122`, `main.cjs:181`,
   `sidechat-window-host.cjs:121,198`) dirige o teclado e o mouse só à
   janela do pid lançado (xdotool) e mede a geometria do conteúdo no X11:
   a barra nasce oculta, o Alt solto mostra, o Alt de novo esconde, o
   Alt+outra tecla não mostra, e com a barra visível o clique no conteúdo
   ou a perda de foco escondem. Cobre a janela principal e a lateral solta
   (mesa-sidechat, aberta pela sonda `detach`).
   Uso: node scripts/prova-dois-monitores-linux.mjs --binario <binário> */

import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, lancarAppIsolado,
} from './isolamento-captura.mjs';
import {
  CENARIOS_DOIS_MONITORES, interpretarListaXrandr, placeWindow,
  validarLayoutDoisMonitores,
} from './geometria-dois-monitores.mjs';
import {
  MINIMO_LINHAS_INFORMATIVAS, PASSOS_MENU_ALT, coordenadaCliqueConteudo,
  contarLinhasInformativas, descreverCaptura, interpretarGeometriaXwininfo,
  normalizarIdX11, validarBarraOculta, validarBarraVisivel,
} from './menu-alt-prova-linux.mjs';

const MARCADOR_SINTETICO = 'Curso sintético dois monitores';
const CURSO_ID = 'dois-monitores';
const FAKE_OPENCODE = fileURLToPath(new URL('../testes-fakes/fake-opencode.mjs', import.meta.url));

/** @typedef {{x: number, y: number, width: number, height: number}} Retangulo */
/** @typedef {{nome: string, primario: boolean, area: Retangulo}} MonitorLido */
/** @typedef {{x: number, y: number, width: number, height: number, mapState: string}} GeometriaJanela */

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {string[]} argv @returns {{binario: string}} */
function lerArgumentos(argv) {
  const indice = argv.indexOf('--binario');
  const valor = indice >= 0 ? argv[indice + 1] : undefined;
  if (!valor || valor.startsWith('--')) {
    throw new Error(`prova-dois-monitores-linux: recebido --binario=${JSON.stringify(valor ?? null)} (argv ${JSON.stringify(argv)}); esperado --binario <caminho do binário do porte>.`);
  }
  const binario = path.resolve(valor);
  if (!existsSync(binario)) {
    throw new Error(`prova-dois-monitores-linux: recebido binário ${JSON.stringify(binario)}; esperado arquivo existente do porte compilado.`);
  }
  return {binario};
}

/**
 * Curso sintético mínimo + bounds do cenário no estado.json do porte.
 * @param {string} runtime
 * @param {Retangulo} bounds
 * @returns {void}
 */
function prepararBaseDaProva(runtime, bounds) {
  const pastaCurso = path.join(runtime, CURSO_ID);
  mkdirSync(pastaCurso, {recursive: true});
  const estado = {
    courseId: CURSO_ID, activeCourseId: CURSO_ID, bounds,
    theme: 'light', uiLanguage: 'pt-BR', releaseNotesSeen: '2.0.0', passivityNotice: true,
  };
  writeFileSync(path.join(runtime, 'config.json'), JSON.stringify({
    vaultPath: runtime, runtimePath: runtime, opencodePath: FAKE_OPENCODE,
    courses: [{id: CURSO_ID, name: MARCADOR_SINTETICO, path: pastaCurso, color: '#4a4a4a'}],
  }));
  writeFileSync(path.join(runtime, 'estado.json'), JSON.stringify(estado));
  writeFileSync(path.join(runtime, 'desk.json'), JSON.stringify(estado));
  conferirSementeSintetica(runtime, MARCADOR_SINTETICO);
}

/** @returns {MonitorLido[]} */
function lerMonitoresDoDisplay() {
  const bruto = execFileSync('xrandr', ['--listmonitors'], {encoding: 'utf8'});
  return validarLayoutDoisMonitores(interpretarListaXrandr(bruto), bruto);
}

/**
 * @param {MonitorLido[]} monitores
 * @returns {{id: string, workArea: Retangulo}[]}
 */
function telasParaPlaceWindow(monitores) {
  return monitores.map((monitor) => ({id: monitor.nome, workArea: monitor.area}));
}

/**
 * @param {string} id
 * @returns {GeometriaJanela}
 */
function lerGeometriaDaJanela(id) {
  const texto = execFileSync('xwininfo', ['-id', id], {encoding: 'utf8'});
  return interpretarGeometriaXwininfo(texto, id);
}

/**
 * @param {number} pid
 * @returns {string | null}
 */
function procurarJanelaVisivel(pid) {
  let saida = '';
  try {
    saida = execFileSync('xdotool', ['search', '--onlyvisible', '--pid', String(pid)], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
  const ids = saida.split(/\s+/).filter(Boolean);
  if (ids.length <= 1) return ids[0] ?? null;
  let melhor = ids[0];
  let areaMelhor = -1;
  for (const id of ids) {
    try {
      const geometria = lerGeometriaDaJanela(id);
      const area = geometria.width * geometria.height;
      if (geometria.mapState === 'IsViewable' && area > areaMelhor) {
        areaMelhor = area;
        melhor = id;
      }
    } catch {
      /* janela auxiliar sem geometria completa: ignora */
    }
  }
  return areaMelhor >= 0 ? melhor : ids[0];
}

/** @returns {{presente: boolean, nome: string | null}} */
function lerGerenciadorDeJanelas() {
  try {
    const check = execFileSync('xprop', ['-root', '_NET_SUPPORTING_WM_CHECK'], {encoding: 'utf8'});
    const id = /window id # (0x[0-9a-f]+)/i.exec(check)?.[1];
    if (!id) return {presente: false, nome: null};
    const nome = execFileSync('xprop', ['-id', id, '_NET_WM_NAME'], {encoding: 'utf8'}).trim();
    return {presente: true, nome};
  } catch {
    return {presente: false, nome: null};
  }
}

/** @param {string} wid @returns {{esquerda: number, direita: number, topo: number, base: number} | null} */
function lerMolduraDoWm(wid) {
  try {
    const texto = execFileSync('xprop', ['-id', wid, '_NET_FRAME_EXTENTS'], {encoding: 'utf8'});
    const achado = /=\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+)/.exec(texto);
    if (!achado) return null;
    return {
      esquerda: Number(achado[1]), direita: Number(achado[2]),
      topo: Number(achado[3]), base: Number(achado[4]),
    };
  } catch {
    return null;
  }
}

/**
 * @param {import('node:child_process').ChildProcess} filho
 * @param {() => string} lerLog
 * @param {() => Error | null} lerErroSpawn
 * @returns {Promise<string>}
 */
async function aguardarColocada(filho, lerLog, lerErroSpawn) {
  const limite = Date.now() + 45000;
  while (Date.now() < limite) {
    const erro = lerErroSpawn();
    if (erro) throw erro;
    const log = lerLog();
    const linha = /\[casca-janela\] colocada x=-?\d+ y=-?\d+[^\n]*/.exec(log)?.[0];
    if (linha) return linha;
    if (filho.exitCode !== null) {
      throw new Error(`prova-dois-monitores-linux: app saiu com código=${filho.exitCode} antes de [casca-janela] colocada; recebido log ${JSON.stringify(log.slice(-1200))}; esperado log de colocação da janela.`);
    }
    await esperar(150);
  }
  throw new Error(`prova-dois-monitores-linux: [casca-janela] colocada não saiu em 45 s; recebido log ${JSON.stringify(lerLog().slice(-1200))}; esperado log de colocação da janela.`);
}

/**
 * @param {number} pid
 * @returns {Promise<{id: string, geometria: GeometriaJanela}>}
 */
async function aguardarPosicaoEstavel(pid) {
  const limite = Date.now() + 20000;
  /** @type {{id: string, geometria: GeometriaJanela} | null} */
  let ultima = null;
  let repeticoes = 0;
  while (Date.now() < limite) {
    const id = procurarJanelaVisivel(pid);
    if (id) {
      const geometria = lerGeometriaDaJanela(id);
      const igual = ultima && ultima.id === id && ultima.geometria.x === geometria.x
        && ultima.geometria.y === geometria.y && ultima.geometria.width === geometria.width
        && ultima.geometria.height === geometria.height;
      repeticoes = igual ? repeticoes + 1 : 0;
      ultima = {id, geometria};
      if (repeticoes >= 2) return ultima;
    }
    await esperar(200);
  }
  throw new Error(`prova-dois-monitores-linux: posição estável da janela do pid ${pid} não lida em 20 s; recebido última=${JSON.stringify(ultima)}; esperado janela visível e estável no Xvfb.`);
}

/**
 * Ambiente isolado da prova (mesma base sintética dos cenários e do caso do
 * menu Alt): sem resíduo de SUMMA_/LEARNING_DESK_ do processo pai.
 * @param {ReturnType<typeof criarBaseIsolada>} iso
 * @param {string} runtime
 * @param {Record<string, string>} [extras]
 * @returns {Record<string, string | undefined>}
 */
function montarAmbienteDaProva(iso, runtime, extras = {}) {
  /** @type {Record<string, string | undefined>} */
  const ambienteBase = Object.fromEntries(Object.entries(process.env)
    .filter(([nome]) => !/^(LEARNING_DESK_|SUMMA_|WEBVIEW2_|DESK_TEST$|GDK_SCALE$|GDK_DPI_SCALE$)/i.test(nome)));
  return ambienteIsolado(iso, {
    LEARNING_DESK_RUNTIME: runtime,
    LEARNING_DESK_OPENCODE: FAKE_OPENCODE,
    LEARNING_DESK_LOCALE: 'pt-BR',
    SUMMA_NO_REDIRECT: '1',
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_DIR: runtime,
    SUMMA_NATIVO_TEMA: 'claro',
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    SUMMA_NATIVO_FAKE_OPENCODE: FAKE_OPENCODE,
    FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
    XDG_RUNTIME_DIR: iso.tmpDir,
    GDK_BACKEND: 'x11',
    ...extras,
  }, {ambienteBase});
}

/** Lê o desk.log da base isolada (vazio enquanto ainda não existe). @param {string} runtime @returns {string} */
function lerDeskLog(runtime) {
  try {
    return readFileSync(path.join(runtime, 'desk.log'), 'utf8');
  } catch {
    return '';
  }
}

/**
 * Lança o app da prova com captura de stdout/stderr.
 * @param {ReturnType<typeof criarBaseIsolada>} iso
 * @param {string} binario
 * @param {Record<string, string>} extras
 * @returns {{filho: import('node:child_process').ChildProcess, estado: {log: string, erroSpawn: Error | null}}}
 */
function lancarAppComLog(iso, binario, extras) {
  const filho = lancarAppIsolado(iso, binario, [], {
    env: montarAmbienteDaProva(iso, iso.runtimeDir, extras),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  /** @type {{log: string, erroSpawn: Error | null}} */
  const estado = {log: '', erroSpawn: null};
  filho.on('error', (erro) => { estado.erroSpawn = erro; });
  if (filho.stdout) filho.stdout.on('data', (pedaco) => { estado.log += String(pedaco); });
  if (filho.stderr) filho.stderr.on('data', (pedaco) => { estado.log += String(pedaco); });
  return {filho, estado};
}

/**
 * Espera um marcador textual (log do app ou desk.log da base), nomeando o
 * recebido × esperado no erro e no prazo.
 * @param {import('node:child_process').ChildProcess} filho
 * @param {{log: string, erroSpawn: Error | null}} estado
 * @param {() => string} lerLog
 * @param {RegExp} padrao
 * @param {string} rotulo
 * @param {number} [limiteMs]
 * @returns {Promise<string>}
 */
async function esperarMarcadorNoLog(filho, estado, lerLog, padrao, rotulo, limiteMs = 60000) {
  const limite = Date.now() + limiteMs;
  let texto = '';
  while (Date.now() < limite) {
    if (estado.erroSpawn) throw estado.erroSpawn;
    texto = lerLog();
    if (padrao.test(texto)) return texto;
    if (filho.exitCode !== null) {
      throw new Error(`prova-dois-monitores-linux: menu Alt: app saiu com código=${filho.exitCode} antes de ${rotulo}; recebido log ${JSON.stringify(texto.slice(-1200))}; esperado ${rotulo}.`);
    }
    await esperar(150);
  }
  throw new Error(`prova-dois-monitores-linux: menu Alt: ${rotulo} não saiu em ${limiteMs} ms; recebido log ${JSON.stringify(texto.slice(-1200))}; esperado ${rotulo}.`);
}

/** Janelas visíveis do pid lançado (ids do xdotool, sem repetir). @param {number} pid @returns {string[]} */
function procurarJanelasVisiveis(pid) {
  let saida = '';
  try {
    saida = execFileSync('xdotool', ['search', '--onlyvisible', '--pid', String(pid)], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return [];
  }
  return [...new Set(saida.split(/\s+/).filter(Boolean))];
}

/** Id da janela raiz do Xvfb (alvo da perda de foco na prova da principal). @returns {string} */
function lerIdRaizX11() {
  const texto = execFileSync('xwininfo', ['-root'], {encoding: 'utf8'});
  const achado = /Window id:\s*(0x[0-9a-f]+)/i.exec(texto);
  if (!achado) {
    throw new Error(`prova-dois-monitores-linux: menu Alt: xwininfo -root recebido sem Window id (${JSON.stringify(texto.slice(0, 200))}); esperado o id da janela raiz do Xvfb.`);
  }
  return achado[1];
}

/** @param {string[]} args @returns {string} */
function xdotool(args) {
  return execFileSync('xdotool', args, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
}

/**
 * Põe o foco X na janela do pid lançado e confere pelo getwindowfocus; nada
 * de tecla global a esmo: o alvo é sempre o id da janela provada.
 * @param {string} idJanela
 * @param {string} rotulo
 * @returns {Promise<void>}
 */
async function focarJanelaDaProva(idJanela, rotulo) {
  const alvo = normalizarIdX11(idJanela);
  const limite = Date.now() + 5000;
  let ultimo = '';
  while (Date.now() < limite) {
    try { xdotool(['windowfocus', idJanela]); } catch { /* tenta de novo */ }
    try { ultimo = xdotool(['getwindowfocus']).trim(); } catch { ultimo = ''; }
    if (normalizarIdX11(ultimo) === alvo) return;
    await esperar(100);
  }
  throw new Error(`prova-dois-monitores-linux: menu Alt: xdotool getwindowfocus recebido ${JSON.stringify(ultimo)}; esperado a janela ${alvo} (${rotulo}) do pid lançado.`);
}

/**
 * Tira o foco da janela provada pondo-o na raiz do Xvfb (perda de foco da
 * principal quando não há outra janela do app).
 * @returns {Promise<void>}
 */
async function focarRaizX11() {
  const raizHex = lerIdRaizX11();
  const raiz = BigInt(raizHex).toString(10);
  const alvo = normalizarIdX11(raizHex);
  const limite = Date.now() + 5000;
  let ultimo = '';
  while (Date.now() < limite) {
    try { xdotool(['windowfocus', raiz]); } catch { /* tenta de novo */ }
    try { ultimo = xdotool(['getwindowfocus']).trim(); } catch { ultimo = ''; }
    if (normalizarIdX11(ultimo) === alvo) return;
    await esperar(100);
  }
  throw new Error(`prova-dois-monitores-linux: menu Alt: perda de foco recebido getwindowfocus=${JSON.stringify(ultimo)}; esperado a janela raiz ${alvo} do Xvfb.`);
}

/** Alt isolado (down, pausa, up) na janela provada. @param {string} idJanela @param {string} rotulo @returns {Promise<void>} */
async function enviarAltIsolado(idJanela, rotulo) {
  await focarJanelaDaProva(idJanela, rotulo);
  xdotool(['keydown', 'Alt_L', 'sleep', '0.08', 'keyup', 'Alt_L']);
}

/** Alt apertado, outra tecla no meio e solto (Alt+X). @param {string} idJanela @param {string} rotulo @returns {Promise<void>} */
async function enviarAltComOutraTecla(idJanela, rotulo) {
  await focarJanelaDaProva(idJanela, rotulo);
  xdotool(['keydown', 'Alt_L', 'sleep', '0.08', 'keydown', 'x', 'sleep', '0.08', 'keyup', 'x', 'sleep', '0.08', 'keyup', 'Alt_L']);
}

/** Clique do mouse no ponto relativo à janela provada. @param {string} idJanela @param {{x: number, y: number}} ponto */
function clicarNoConteudo(idJanela, ponto) {
  xdotool(['mousemove', '--window', idJanela, String(ponto.x), String(ponto.y), 'sleep', '0.15', 'click', '1']);
}

const SCRIPT_X11_LINHAS = fileURLToPath(new URL('./x11-linhas-janela.py', import.meta.url));

/** Prévia ASCII 64x32 da tela inteira (só diagnóstico no erro). @returns {string[]} */
function capturarPreviaRaiz() {
  try {
    const saida = execFileSync('python3', [SCRIPT_X11_LINHAS, 'root'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
    const bruto = JSON.parse(saida);
    return Array.isArray(bruto?.previa) ? bruto.previa : [];
  } catch {
    return [];
  }
}

/**
 * Captura as linhas visíveis da janela X11 (XGetImage por
 * x11-linhas-janela.py, libX11 via ctypes) no tamanho lido do xwininfo.
 * Mede o conteúdo desenhado, sem depender de janela filha do WebKitGTK.
 * @param {string} idJanela
 * @returns {Promise<{geometria: GeometriaJanela, captura: import('./menu-alt-prova-linux.mjs').CapturaJanela}>}
 */
async function capturarLinhasDaJanela(idJanela) {
  const hex = normalizarIdX11(idJanela);
  const geometria = lerGeometriaDaJanela(hex);
  if (geometria.mapState !== 'IsViewable') {
    throw new Error(`prova-dois-monitores-linux: menu Alt: janela ${hex} recebido Map State=${JSON.stringify(geometria.mapState)}; esperado IsViewable.`);
  }
  let saida = '';
  try {
    saida = execFileSync('python3', [SCRIPT_X11_LINHAS, hex, String(geometria.width), String(geometria.height)], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (falha) {
    const stderr = falha && typeof falha === 'object' && 'stderr' in falha ? String(falha.stderr) : String(falha);
    throw new Error(`prova-dois-monitores-linux: menu Alt: x11-linhas-janela.py falhou na janela ${hex} (${geometria.width}x${geometria.height}); recebido ${JSON.stringify(stderr.slice(0, 400))}; esperado a captura XGetImage da janela viewable.`);
  }
  let bruto;
  try {
    bruto = JSON.parse(saida);
  } catch {
    throw new Error(`prova-dois-monitores-linux: menu Alt: x11-linhas-janela.py devolveu saída não JSON (${JSON.stringify(saida.slice(0, 200))}); esperado {largura,altura,linhas}.`);
  }
  const linhas = Array.isArray(bruto?.linhas) ? bruto.linhas : [];
  if (bruto?.largura !== geometria.width || bruto?.altura !== geometria.height || linhas.length !== geometria.height) {
    throw new Error(`prova-dois-monitores-linux: menu Alt: captura da janela ${hex} recebido ${JSON.stringify({largura: bruto?.largura, altura: bruto?.altura, linhas: linhas.length})}; esperado ${geometria.width}x${geometria.height} com ${geometria.height} linha(s).`);
  }
  return {
    geometria,
    captura: {
      largura: bruto.largura,
      altura: bruto.altura,
      bitsPorPixel: bruto.bitsPorPixel,
      bytesPorLinha: bruto.bytesPorLinha,
      linhas,
      previa: Array.isArray(bruto.previa) ? bruto.previa : [],
    },
  };
}

/**
 * Aguarda a janela desenhada e estável: captura válida com linhas
 * informativas suficientes e duas capturas seguidas iguais no topo.
 * @param {string} idJanela
 * @param {string} rotulo
 * @param {number} [limiteMs]
 * @returns {Promise<{geometria: GeometriaJanela, captura: import('./menu-alt-prova-linux.mjs').CapturaJanela}>}
 */
async function aguardarLinhasIniciais(idJanela, rotulo, limiteMs = 15000) {
  const limite = Date.now() + limiteMs;
  /** @type {{geometria: GeometriaJanela, captura: import('./menu-alt-prova-linux.mjs').CapturaJanela} | null} */
  let anterior = null;
  let repeticoes = 0;
  let ultimoErro = null;
  while (Date.now() < limite) {
    try {
      const medida = await capturarLinhasDaJanela(idJanela);
      const informativas = contarLinhasInformativas(medida.captura);
      if (informativas < MINIMO_LINHAS_INFORMATIVAS) {
        throw new Error(`recebido ${informativas} linha(s) informativa(s); esperado >= ${MINIMO_LINHAS_INFORMATIVAS} (janela desenhada, não em branco)`);
      }
      if (anterior) {
        try {
          validarBarraOculta(anterior.captura, medida.captura, 'captura inicial estável');
          repeticoes += 1;
        } catch {
          repeticoes = 0;
        }
        if (repeticoes >= 2) return medida;
      }
      anterior = medida;
      ultimoErro = null;
    } catch (falha) {
      anterior = null;
      repeticoes = 0;
      ultimoErro = falha;
    }
    await esperar(150);
  }
  const detalhe = ultimoErro instanceof Error ? ultimoErro.message : 'captura não estabilizou';
  throw new Error(`prova-dois-monitores-linux: menu Alt: captura da janela (${rotulo}) não ficou estável em ${limiteMs} ms: ${detalhe}`);
}

/**
 * Aguarda a captura observável da barra visível: o conteúdo da linha de
 * base oculta aparece deslocado para baixo pela altura da barra.
 * @param {import('./menu-alt-prova-linux.mjs').CapturaJanela} oculta
 * @param {string} idJanela
 * @param {string} passo
 * @returns {Promise<{captura: import('./menu-alt-prova-linux.mjs').CapturaJanela, geometria: GeometriaJanela, deslocamento: number, iguais: number, total: number, taxa: number}>}
 */
async function aguardarBarraVisivel(oculta, idJanela, passo) {
  const limite = Date.now() + 10000;
  /** @type {import('./menu-alt-prova-linux.mjs').CapturaJanela | null} */
  let ultima = null;
  let erro = null;
  while (Date.now() < limite) {
    try {
      const medida = await capturarLinhasDaJanela(idJanela);
      ultima = medida.captura;
      const diferenca = validarBarraVisivel(oculta, medida.captura, passo);
      return {captura: medida.captura, geometria: medida.geometria, ...diferenca};
    } catch (falha) {
      erro = falha;
    }
    await esperar(120);
  }
  const detalhe = erro instanceof Error ? erro.message : 'barra não apareceu';
  throw new Error(`${detalhe} (última captura ${ultima ? descreverCaptura(ultima) : 'ausente'} após 10 s)`);
}

/**
 * Aguarda a captura voltar à linha de base oculta (mesmas linhas
 * informativas na mesma posição, no topo da janela).
 * @param {import('./menu-alt-prova-linux.mjs').CapturaJanela} oculta
 * @param {string} idJanela
 * @param {string} passo
 * @returns {Promise<{geometria: GeometriaJanela, captura: import('./menu-alt-prova-linux.mjs').CapturaJanela, iguais: number, total: number, taxa: number}>}
 */
async function aguardarBarraOculta(oculta, idJanela, passo) {
  const limite = Date.now() + 10000;
  /** @type {import('./menu-alt-prova-linux.mjs').CapturaJanela | null} */
  let ultima = null;
  let erro = null;
  while (Date.now() < limite) {
    try {
      const medida = await capturarLinhasDaJanela(idJanela);
      ultima = medida.captura;
      const cobertura = validarBarraOculta(oculta, medida.captura, passo);
      return {geometria: medida.geometria, captura: medida.captura, ...cobertura};
    } catch (falha) {
      erro = falha;
    }
    await esperar(120);
  }
  const detalhe = erro instanceof Error ? erro.message : 'barra não voltou a ficar oculta';
  let arvoreRaiz = '';
  try {
    arvoreRaiz = execFileSync('xwininfo', ['-root', '-tree'], {encoding: 'utf8'}).slice(0, 900);
  } catch { /* só diagnóstico */ }
  const previaRaiz = capturarPreviaRaiz().join('|');
  throw new Error(`${detalhe} (última captura ${ultima ? descreverCaptura(ultima) : 'ausente'} após 10 s${ultima?.previa?.length ? `; prévia=${ultima.previa.join('|')}` : ''}; arvoreRaiz=${JSON.stringify(arvoreRaiz)}; previaRaiz=${previaRaiz})`);
}

/**
 * Roda os seis passos do `autoHideMenuBar` na janela provada, medindo os
 * pixels da janela X11 (o conteúdo desce e volta), não só o log do shim.
 * @param {string} idJanela
 * @param {{rotulo: string, perdaDeFoco: () => Promise<void>}} opcoes
 * @returns {Promise<Record<string, unknown>>}
 */
async function provarMenuAltDaJanela(idJanela, {rotulo, perdaDeFoco, clicarAntesDaBase = false}) {
  const hex = normalizarIdX11(idJanela);
  await focarJanelaDaProva(idJanela, rotulo);
  if (clicarAntesDaBase) {
    const geomBase = lerGeometriaDaJanela(idJanela);
    const pontoBase = {x: Math.round(geomBase.width / 2), y: Math.round(geomBase.height / 2)};
    xdotool(['windowraise', idJanela]);
    await focarJanelaDaProva(idJanela, rotulo);
    clicarNoConteudo(idJanela, pontoBase);
    xdotool(['mousemove', '1', '1']);
    await esperar(300);
    console.log(`[menu-alt-linux] janela=${rotulo} passo="foco/clique pré-base" ponto=${JSON.stringify(pontoBase)}`);
  }
  const inicial = await aguardarLinhasIniciais(idJanela, rotulo);
  const oculta = inicial.captura;
  console.log(`[menu-alt-linux] janela=${rotulo} id=${hex} passo="barra oculta ao nascer" ${descreverCaptura(oculta)}`);

  await enviarAltIsolado(idJanela, rotulo);
  const mostra = await aguardarBarraVisivel(oculta, idJanela, 'Alt solto mostra');
  console.log(`[menu-alt-linux] janela=${rotulo} passo="Alt solto mostra" deslocamento=${mostra.deslocamento}px iguais=${mostra.iguais}/${mostra.total} taxa=${mostra.taxa.toFixed(3)} ${descreverCaptura(mostra.captura)}`);
  let controleNegativoReprovou = false;
  try {
    validarBarraOculta(oculta, mostra.captura, 'controle negativo: barra visível');
  } catch {
    controleNegativoReprovou = true;
  }
  if (!controleNegativoReprovou) {
    throw new Error(`prova-dois-monitores-linux: menu Alt (${rotulo}) controle negativo FALHOU — validarBarraOculta aceitou a captura com a barra visível (deslocamento=${mostra.deslocamento}px).`);
  }
  console.log(`[menu-alt-linux] janela=${rotulo} passo="controle negativo (barra visível reprova)" OK`);

  await enviarAltIsolado(idJanela, rotulo);
  const esconde = await aguardarBarraOculta(oculta, idJanela, 'Alt de novo esconde');
  console.log(`[menu-alt-linux] janela=${rotulo} passo="Alt de novo esconde" iguais=${esconde.iguais}/${esconde.total} taxa=${esconde.taxa.toFixed(3)} ${descreverCaptura(esconde.captura)}`);

  await enviarAltComOutraTecla(idJanela, rotulo);
  await esperar(700);
  const depoisAltX = await capturarLinhasDaJanela(idJanela);
  const ocultaAltX = validarBarraOculta(oculta, depoisAltX.captura, 'Alt+outra tecla não mostra');
  console.log(`[menu-alt-linux] janela=${rotulo} passo="Alt+outra tecla não mostra" iguais=${ocultaAltX.iguais}/${ocultaAltX.total} taxa=${ocultaAltX.taxa.toFixed(3)} ${descreverCaptura(depoisAltX.captura)}`);

  await enviarAltIsolado(idJanela, rotulo);
  const visivelClique = await aguardarBarraVisivel(oculta, idJanela, 'clique no conteúdo (barra visível)');
  const ponto = coordenadaCliqueConteudo(visivelClique.geometria.width, visivelClique.geometria.height, visivelClique.deslocamento);
  xdotool(['windowraise', idJanela]);
  await focarJanelaDaProva(idJanela, rotulo);
  clicarNoConteudo(idJanela, ponto);
  xdotool(['mousemove', '1', '1']);
  const aposClique = await aguardarBarraOculta(oculta, idJanela, 'clique no conteúdo esconde');
  console.log(`[menu-alt-linux] janela=${rotulo} passo="clique no conteúdo esconde" ponto=${JSON.stringify(ponto)} iguais=${aposClique.iguais}/${aposClique.total} taxa=${aposClique.taxa.toFixed(3)} ${descreverCaptura(aposClique.captura)}`);

  await enviarAltIsolado(idJanela, rotulo);
  const visivelFoco = await aguardarBarraVisivel(oculta, idJanela, 'perda de foco (barra visível)');
  console.log(`[menu-alt-linux] janela=${rotulo} passo="perda de foco: barra visível" deslocamento=${visivelFoco.deslocamento}px iguais=${visivelFoco.iguais}/${visivelFoco.total} taxa=${visivelFoco.taxa.toFixed(3)}`);
  await perdaDeFoco();
  const aposFoco = await aguardarBarraOculta(oculta, idJanela, 'perda de foco esconde');
  console.log(`[menu-alt-linux] janela=${rotulo} passo="perda de foco esconde" iguais=${aposFoco.iguais}/${aposFoco.total} taxa=${aposFoco.taxa.toFixed(3)} ${descreverCaptura(aposFoco.captura)}`);

  return {
    rotulo, janela: hex, ocultaInformativas: contarLinhasInformativas(oculta),
    deslocamento: mostra.deslocamento, passos: PASSOS_MENU_ALT,
  };
}

/** @param {import('node:child_process').ChildProcess} filho @returns {Promise<void>} */
async function encerrarFilho(filho) {
  if (filho.exitCode !== null) return;
  filho.kill('SIGTERM');
  await new Promise((resolve) => {
    const relogio = setTimeout(() => {
      try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
      resolve(undefined);
    }, 3000);
    filho.once('exit', () => { clearTimeout(relogio); resolve(undefined); });
  });
}

/**
 * @param {string} binario
 * @param {import('./geometria-dois-monitores.mjs').CenarioDoisMonitores} cenario
 * @param {MonitorLido[]} monitores
 * @returns {Promise<Record<string, unknown>>}
 */
async function medirCenario(binario, cenario, monitores) {
  const iso = criarBaseIsolada(`dois-monitores-${cenario.nome}`);
  const runtime = iso.runtimeDir;
  prepararBaseDaProva(runtime, cenario.bounds);
  const ambiente = montarAmbienteDaProva(iso, runtime);
  const filho = lancarAppIsolado(iso, binario, [], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
  let log = '';
  /** @type {Error | null} */
  let erroSpawn = null;
  filho.on('error', (erro) => { erroSpawn = erro; });
  if (filho.stdout) filho.stdout.on('data', (pedaco) => { log += String(pedaco); });
  if (filho.stderr) filho.stderr.on('data', (pedaco) => { log += String(pedaco); });
  try {
    const linhaColocada = await aguardarColocada(filho, () => log, () => erroSpawn);
    const {id: janela, geometria} = await aguardarPosicaoEstavel(/** @type {number} */ (filho.pid));
    const gerenciador = lerGerenciadorDeJanelas();
    const moldura = lerMolduraDoWm(janela);
    const displays = telasParaPlaceWindow(monitores);
    const primarioId = monitores.find((m) => m.primario)?.nome ?? null;
    const esperado = placeWindow(displays, primarioId, cenario.bounds);
    if (typeof esperado.x !== 'number' || typeof esperado.y !== 'number') {
      throw new Error(`prova-dois-monitores-linux: cenário ${cenario.nome} recebido esperado sem posição ${JSON.stringify(esperado)}; esperado {x,y} do placeWindow com workArea.`);
    }
    const diferenca = {x: geometria.x - esperado.x, y: geometria.y - esperado.y};
    const registro = {
      cenario: cenario.nome, descricao: cenario.descricao, bounds: cenario.bounds,
      esperado, recebido: {x: geometria.x, y: geometria.y, width: geometria.width, height: geometria.height},
      diferencaPx: diferenca, janela, gerenciadorDeJanelas: gerenciador, molduraDoWm: moldura,
      logDaColocacao: linhaColocada,
    };
    if (Math.abs(diferenca.x) > 0 || Math.abs(diferenca.y) > 0) {
      throw new Error(`prova-dois-monitores-linux: cenário ${cenario.nome} recebido posição x=${geometria.x} y=${geometria.y} (janela ${janela}, WM=${JSON.stringify(gerenciador)}, moldura=${JSON.stringify(moldura)}, app=${JSON.stringify(linhaColocada)}); esperado x=${esperado.x} y=${esperado.y} (placeWindow, tolerância 0 px; diferença x=${diferenca.x} y=${diferenca.y}).`);
    }
    console.log(`[dois-monitores-linux] cenário=${cenario.nome} bounds=${JSON.stringify(cenario.bounds)} esperado=${JSON.stringify({x: esperado.x, y: esperado.y})} recebido=${JSON.stringify({x: geometria.x, y: geometria.y})} tamanho=${geometria.width}x${geometria.height} janela=${janela} WM=${gerenciador.presente ? gerenciador.nome : 'ausente'} moldura=${JSON.stringify(moldura)} app=${JSON.stringify(linhaColocada)}`);
    return registro;
  } finally {
    await encerrarFilho(filho);
  }
}

/**
 * Aguarda a segunda janela visível do pid lançado (a lateral solta
 * `mesa-sidechat`, aberta pela sonda `detach`) fora da principal.
 * @param {import('node:child_process').ChildProcess} filho
 * @param {{log: string, erroSpawn: Error | null}} estado
 * @param {() => string} lerLog
 * @param {string} primeiraId
 * @param {number} limiteMs
 * @returns {Promise<{id: string, geometria: GeometriaJanela}>}
 */
async function aguardarSegundaJanela(filho, estado, lerLog, primeiraId, limiteMs) {
  const limite = Date.now() + limiteMs;
  const primeira = normalizarIdX11(primeiraId);
  let vistas = [];
  while (Date.now() < limite) {
    if (estado.erroSpawn) throw estado.erroSpawn;
    const ids = procurarJanelasVisiveis(/** @type {number} */ (filho.pid));
    vistas = ids.map((id) => normalizarIdX11(id));
    for (const id of ids) {
      if (normalizarIdX11(id) === primeira) continue;
      try {
        const geometria = lerGeometriaDaJanela(id);
        if (geometria.mapState === 'IsViewable' && geometria.width >= 200 && geometria.height >= 200) {
          return {id, geometria};
        }
      } catch {
        /* auxiliar sem geometria completa: ignora */
      }
    }
    if (filho.exitCode !== null) {
      throw new Error(`prova-dois-monitores-linux: menu Alt: app saiu com código=${filho.exitCode} antes de a janela lateral (mesa-sidechat) aparecer; recebido janelas=${JSON.stringify(vistas)} e log ${JSON.stringify(lerLog().slice(-1200))}; esperado uma segunda janela visível do pid ${filho.pid}.`);
    }
    await esperar(200);
  }
  throw new Error(`prova-dois-monitores-linux: menu Alt: segunda janela (mesa-sidechat) do pid ${filho.pid} não apareceu em ${limiteMs} ms; recebido janelas=${JSON.stringify(vistas)} e log ${JSON.stringify(lerLog().slice(-1200))}; esperado a lateral solta além da principal ${primeira}.`);
}

/**
 * Caso ao vivo do menu Alt na janela principal (sem sonda): barra oculta ao
 * nascer → Alt solto mostra → Alt de novo esconde → Alt+X não mostra →
 * clique no conteúdo esconde → perda de foco (raiz do Xvfb) esconde.
 * @param {string} binario
 * @returns {Promise<Record<string, unknown>>}
 */
async function provarMenuAltJanelaPrincipal(binario) {
  const iso = criarBaseIsolada('menu-alt-principal');
  const runtime = iso.runtimeDir;
  prepararBaseDaProva(runtime, CENARIOS_DOIS_MONITORES[0].bounds);
  /* A barra própria do renderer (1.5.3 `title-bar.mjs:79,131-142`) também
     ouve Alt isolado e abriria o menu do ≡; a janela do sistema isola a
     barra nativa do autoHideMenuBar nesta prova (mesma opção da 1.5.3). */
  const {filho, estado} = lancarAppComLog(iso, binario, {SUMMA_SYSTEM_TITLEBAR: '1'});
  const lerLog = () => `${lerDeskLog(runtime)}\n${estado.log}`;
  try {
    await aguardarColocada(filho, () => estado.log, () => estado.erroSpawn);
    const {id} = await aguardarPosicaoEstavel(/** @type {number} */ (filho.pid));
    await esperarMarcadorNoLog(filho, estado, lerLog, /desk\.sondaDispatch/, 'sondaDispatch do boot da principal');
    /* O boot do renderer muda a UI depois do sondaDispatch (espelhoUi vai
       de tutorOn=false a tutorOn=true, fontes assentam); mede só depois. */
    await esperarMarcadorNoLog(filho, estado, lerLog, /desk\.espelhoUi [^\n]*tutorOn\\?":true/, 'espelhoUi com tutorOn=true (boot assentado)');
    await esperar(1200);
    try {
      return await provarMenuAltDaJanela(id, {
        rotulo: `principal:${normalizarIdX11(id)}`,
        perdaDeFoco: focarRaizX11,
      });
    } catch (falha) {
      throw new Error(`${falha instanceof Error ? falha.message : String(falha)} [appLogTail=${JSON.stringify(lerLog().slice(-2500))}]`);
    }
  } finally {
    await encerrarFilho(filho);
  }
}

/**
 * Caso ao vivo do menu Alt na janela lateral solta (`mesa-sidechat`), aberta
 * pela sonda `detach` do próprio shim; a perda de foco é o foco indo para a
 * janela principal do mesmo pid.
 * @param {string} binario
 * @returns {Promise<Record<string, unknown>>}
 */
async function provarMenuAltJanelaSidechat(binario) {
  const iso = criarBaseIsolada('menu-alt-sidechat');
  const runtime = iso.runtimeDir;
  prepararBaseDaProva(runtime, CENARIOS_DOIS_MONITORES[0].bounds);
  const {filho, estado} = lancarAppComLog(iso, binario, {SUMMA_NATIVO_LADO_PROVA: 'detach'});
  const lerLog = () => `${lerDeskLog(runtime)}\n${estado.log}`;
  try {
    await aguardarColocada(filho, () => estado.log, () => estado.erroSpawn);
    const principal = await aguardarPosicaoEstavel(/** @type {number} */ (filho.pid));
    const lateral = await aguardarSegundaJanela(filho, estado, lerLog, principal.id, 90000);
    await esperarMarcadorNoLog(filho, estado, lerLog,
      /janela lateral solta pintada/, 'janela lateral solta pintada pelo shim do sidechat', 60000);
    /* A sonda detach também clica o ··· e o sempre-no-topo dentro da janela
       solta (abre/fecha o popover); espera esse trabalho de DOM terminar
       antes da linha de base de pixels. */
    await esperarMarcadorNoLog(filho, estado, lerLog,
      /clique sempre-no-topo \(religar\) feito/, 'fim dos cliques da sonda detach no sidechat', 30000);
    await esperar(1200);
    /* Separa X das duas janelas no Xvfb (3200x1080) para não sobrepor a
       principal (1100 px) com a lateral solta (400 px). */
    xdotool(['windowmove', principal.id, '0', '80']);
    await esperar(200);
    console.log(`[menu-alt-linux] janelas do pid=${filho.pid}: principal=${principal.id} (movida p/ 0,80) lateral=${lateral.id} (${lateral.geometria.width}x${lateral.geometria.height}+${lateral.geometria.x}+${lateral.geometria.y})`);
    try {
      return await provarMenuAltDaJanela(lateral.id, {
        rotulo: `sidechat:${normalizarIdX11(lateral.id)}`,
        perdaDeFoco: async () => { await focarJanelaDaProva(principal.id, 'principal'); },
        clicarAntesDaBase: true,
      });
    } catch (falha) {
      throw new Error(`${falha instanceof Error ? falha.message : String(falha)} [appLogTail=${JSON.stringify(lerLog().slice(-3000))}]`);
    }
  } finally {
    await encerrarFilho(filho);
  }
}

/**
 * Prova ao vivo do menu Alt no CI Linux (Xvfb): janela principal e janela
 * lateral solta do sidechat.
 * @param {string} binario
 * @returns {Promise<{principal: Record<string, unknown>, sidechat: Record<string, unknown>}>}
 */
async function provarMenuAltLinux(binario) {
  const principal = await provarMenuAltJanelaPrincipal(binario);
  const sidechat = await provarMenuAltJanelaSidechat(binario);
  console.log(`[menu-alt-linux] OK: principal=${principal.rotulo} sidechat=${sidechat.rotulo}; 6 passos medidos pela geometria do conteúdo em cada janela (barra oculta ao nascer, Alt solto mostra, Alt de novo esconde, Alt+outra tecla não mostra, clique no conteúdo esconde, perda de foco esconde).`);
  return {principal, sidechat};
}

/** @param {string} id */
function ehPopupMenuX11(id) {
  try {
    const tipo = execFileSync('xprop', ['-id', id, '_NET_WM_WINDOW_TYPE'], {encoding: 'utf8'});
    return /_NET_WM_WINDOW_TYPE_(?:POPUP|DROPDOWN)_MENU\b/.test(tipo);
  } catch {
    return false;
  }
}

/* Sonda de fora se o menu GTK detém o grab de teclado: XGrabKeyboard na
   raiz devolve AlreadyGrabbed(1) quando outro cliente já tem o grab; se
   devolver GrabSuccess(0), desfaz na hora com XUngrabKeyboard para nunca
   deixar o grab preso (e trata como ainda não pronto). */
const PY_SONDAR_GRAB_TECLADO = [
  'import ctypes, json',
  'lib = ctypes.CDLL("libX11.so.6")',
  'lib.XOpenDisplay.argtypes = [ctypes.c_char_p]',
  'lib.XOpenDisplay.restype = ctypes.c_void_p',
  'lib.XDefaultRootWindow.argtypes = [ctypes.c_void_p]',
  'lib.XDefaultRootWindow.restype = ctypes.c_ulong',
  'lib.XGrabKeyboard.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_ulong]',
  'lib.XGrabKeyboard.restype = ctypes.c_int',
  'lib.XUngrabKeyboard.argtypes = [ctypes.c_void_p, ctypes.c_ulong]',
  'lib.XUngrabKeyboard.restype = ctypes.c_int',
  'lib.XSync.argtypes = [ctypes.c_void_p, ctypes.c_int]',
  'lib.XSync.restype = ctypes.c_int',
  'lib.XCloseDisplay.argtypes = [ctypes.c_void_p]',
  'lib.XCloseDisplay.restype = ctypes.c_int',
  'd = lib.XOpenDisplay(None)',
  'if not d:',
  '    print(json.dumps({"status": -1, "nome": "XOpenDisplayNulo"}))',
  '    raise SystemExit(0)',
  'raiz = lib.XDefaultRootWindow(d)',
  'status = lib.XGrabKeyboard(d, raiz, 0, 1, 1, 0)',
  'if status == 0:',
  '    lib.XUngrabKeyboard(d, 0)',
  'lib.XSync(d, 0)',
  'lib.XCloseDisplay(d)',
  'nomes = {0: "GrabSuccess", 1: "AlreadyGrabbed", 2: "GrabInvalidTime", 3: "GrabNotViewable", 4: "GrabFrozen"}',
  'print(json.dumps({"status": status, "nome": nomes.get(status, "Desconhecido")}))',
].join('\n');

/** @returns {{pronto: boolean, status: number | string, nome: string}} */
function sondarGrabTeclado() {
  try {
    const saida = execFileSync('python3', ['-c', PY_SONDAR_GRAB_TECLADO], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    });
    const bruto = JSON.parse(saida);
    const status = typeof bruto?.status === 'number' ? bruto.status : 'formato';
    return {
      pronto: status === 1,
      status,
      nome: typeof bruto?.nome === 'string' ? bruto.nome : 'formatoInesperado',
    };
  } catch (falha) {
    return {
      pronto: false,
      status: 'erro',
      nome: String(falha instanceof Error ? falha.message : falha).slice(0, 200),
    };
  }
}

/** @returns {string} */
function lerFocoX11() {
  try {
    return xdotool(['getwindowfocus']).trim();
  } catch {
    return '';
  }
}

/**
 * Prontidão real do popup nativo do ≡ para receber Ctrl+R: janela ainda
 * existente entre as visíveis do pid, Map State IsViewable (xwininfo) e grab
 * de teclado ativo de outro cliente (o menu GTK, via AlreadyGrabbed),
 * confirmados em 2 verificações consecutivas separadas por ~100 ms. Tem
 * limite próprio (3000 ms), separado dos 5000 ms do marcador de recarga.
 * @param {number} pid
 * @param {string} rotulo
 * @param {number} [limiteMs]
 * @returns {Promise<{id: string, geometria: GeometriaJanela, grab: {pronto: boolean, status: number | string, nome: string}, verificacoes: number}>}
 */
async function aguardarPopupPronto(pid, rotulo, limiteMs = 3000) {
  const limite = Date.now() + limiteMs;
  let consecutivas = 0;
  /** @type {{popup: string | null, mapState: string | null, grab: string | null, foco: string}} */
  let ultimo = {popup: null, mapState: null, grab: null, foco: lerFocoX11()};
  while (Date.now() < limite) {
    const ids = procurarJanelasVisiveis(pid).filter(ehPopupMenuX11);
    /** @type {string | null} */
    let id = null;
    /** @type {GeometriaJanela | null} */
    let geometria = null;
    let mapState = null;
    for (const candidato of ids) {
      try {
        const lida = lerGeometriaDaJanela(candidato);
        mapState = lida.mapState;
        if (lida.mapState === 'IsViewable') {
          id = normalizarIdX11(candidato);
          geometria = lida;
          break;
        }
      } catch {
        /* janela sumiu durante a leitura */
      }
    }
    if (!id || !geometria) {
      consecutivas = 0;
      ultimo = {popup: null, mapState, grab: null, foco: lerFocoX11()};
      await esperar(100);
      continue;
    }
    const grab = sondarGrabTeclado();
    const foco = lerFocoX11();
    ultimo = {popup: id, mapState: geometria.mapState, grab: `${grab.nome}(${String(grab.status)})`, foco};
    if (!grab.pronto) {
      consecutivas = 0;
      await esperar(100);
      continue;
    }
    const aindaExiste = procurarJanelasVisiveis(pid).filter(ehPopupMenuX11)
      .some((outro) => normalizarIdX11(outro) === id);
    if (!aindaExiste) {
      consecutivas = 0;
      await esperar(100);
      continue;
    }
    consecutivas += 1;
    if (consecutivas >= 2) return {id, geometria, grab, verificacoes: consecutivas};
    await esperar(100);
  }
  throw new Error(`prova-dois-monitores-linux: menu Alt: popup nativo do ≡ (${rotulo}) não ficou pronto para Ctrl+R em ${limiteMs} ms; recebido último estado ${JSON.stringify(ultimo)}; esperado janela IsViewable + grab de teclado ativo (AlreadyGrabbed) em 2 verificações consecutivas.`);
}

/**
 * Diagnóstico para falha na sequência pós-boot do Ctrl+R (prontidão do popup
 * ou timeout do marcador): janelas visíveis do pid com Map State/geometria,
 * árvore X, foco, status do grab, cauda do desk.log e do log do app.
 * @param {number} pid
 * @param {() => string} lerLogApp
 * @param {string} runtime
 * @returns {string}
 */
function diagnosticarRecargaComMenu(pid, lerLogApp, runtime) {
  /** @type {string[]} */
  const partes = [];
  const janelas = procurarJanelasVisiveis(pid).map((id) => {
    let geometria;
    try {
      geometria = lerGeometriaDaJanela(normalizarIdX11(id));
    } catch (falha) {
      geometria = {erro: String(falha instanceof Error ? falha.message : falha).slice(0, 200)};
    }
    return {id: normalizarIdX11(id), popup: ehPopupMenuX11(id), geometria};
  });
  partes.push(`janelasVisiveis=${JSON.stringify(janelas)}`);
  partes.push(`focoX=${JSON.stringify(lerFocoX11())}`);
  partes.push(`grabTeclado=${JSON.stringify(sondarGrabTeclado())}`);
  let arvoreX = '';
  try {
    arvoreX = execFileSync('xwininfo', ['-root', '-tree'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    }).slice(0, 900);
  } catch { /* só diagnóstico */ }
  partes.push(`arvoreX=${JSON.stringify(arvoreX)}`);
  let deskLog = '';
  try {
    deskLog = lerDeskLog(runtime);
  } catch { /* só diagnóstico */ }
  partes.push(`deskLogTail=${JSON.stringify(deskLog.slice(-1200))}`);
  let appLog = '';
  try {
    appLog = lerLogApp();
  } catch { /* só diagnóstico */ }
  partes.push(`appLogTail=${JSON.stringify(appLog.slice(-1200))}`);
  return partes.join(' | ');
}

/** @param {string} binario */
async function provarRecargaComMenuAberto(binario) {
  const iso = criarBaseIsolada('recarga-menu-aberto');
  prepararBaseDaProva(iso.runtimeDir, CENARIOS_DOIS_MONITORES[0].bounds);
  const {filho, estado} = lancarAppComLog(iso, binario, {});
  const lerLog = () => estado.log;
  const boot = /desk\.espelhoUi [^\n]*tutorOn\\?":true/;
  try {
    await aguardarColocada(filho, lerLog, () => estado.erroSpawn);
    const {id} = await aguardarPosicaoEstavel(/** @type {number} */ (filho.pid));
    await esperarMarcadorNoLog(filho, estado, lerLog, boot, 'boot antes de Ctrl+R');
    const inicio = estado.log.length;
    const lerNovosLogs = () => estado.log.slice(inicio);
    const pid = /** @type {number} */ (filho.pid);
    const popups = () => procurarJanelasVisiveis(pid).filter(ehPopupMenuX11);
    try {
      await enviarAltIsolado(id, 'principal com barra própria');
      const limite = Date.now() + 5000;
      while (!popups().length && Date.now() < limite) await esperar(100);
      if (!popups().length) throw new Error('Ctrl+R: Alt não abriu o popup nativo do ≡.');
      const pronto = await aguardarPopupPronto(pid, 'após Alt', 3000);
      console.log(`[recarga-menu-linux] popup pronto (após Alt): janela=${pronto.id} mapState=${pronto.geometria.mapState} grab=${pronto.grab.nome}(${String(pronto.grab.status)}) foco=${JSON.stringify(lerFocoX11())} verificacoes=${pronto.verificacoes}`);
      xdotool(['key', 'ctrl+shift+r']);
      await esperar(200);
      if (!popups().length || /\[casca-menu\] recarregar/.test(lerNovosLogs())) {
        throw new Error('Ctrl+R: Ctrl+Shift+R não deve fechar o popup nem recarregar.');
      }
      const revalidado = await aguardarPopupPronto(pid, 'após Ctrl+Shift+R', 3000);
      console.log(`[recarga-menu-linux] popup revalidado (após Ctrl+Shift+R): janela=${revalidado.id} mapState=${revalidado.geometria.mapState} grab=${revalidado.grab.nome}(${String(revalidado.grab.status)}) foco=${JSON.stringify(lerFocoX11())} verificacoes=${revalidado.verificacoes}`);
      xdotool(['key', 'ctrl+r']);
      await esperarMarcadorNoLog(filho, estado, lerNovosLogs,
        /\[casca-barra\] menu aberto[^\n]*\n[\s\S]*?\[casca-menu\] recarregar via=eval/,
        'Ctrl+R fecha o popup antes de disparar a recarga', 5000);
      await esperarMarcadorNoLog(filho, estado, lerNovosLogs,
        /\[casca-menu\] recarregar via=eval[^\n]*\n[\s\S]*?desk\.sondaDispatch/,
        'novo boot depois de Ctrl+R');
      /* O boot novo pode chegar antes de o X terminar de tirar a janela do menu. */
      const limiteFechar = Date.now() + 2000;
      while (popups().length && Date.now() < limiteFechar) await esperar(50);
      if (popups().length || (lerNovosLogs().match(/\[casca-menu\] recarregar via=eval/g) ?? []).length !== 1) {
        throw new Error('Ctrl+R: esperado popup fechado e uma única recarga.');
      }
      console.log('[recarga-menu-linux] OK: Alt abre o popup, Ctrl+Shift+R preserva, Ctrl+R fecha e recarrega uma vez.');
    } catch (falha) {
      const diagnostico = diagnosticarRecargaComMenu(pid, () => estado.log, iso.runtimeDir);
      console.error(`[recarga-menu-linux] FALHA diagnóstico: ${diagnostico}`);
      const erro = falha instanceof Error ? falha : new Error(String(falha));
      erro.message = `${erro.message} [${diagnostico}]`;
      throw erro;
    }
  } finally {
    await encerrarFilho(filho);
  }
}

async function principal() {
  if (process.platform !== 'linux') {
    throw new Error(`prova-dois-monitores-linux: recebido plataforma=${JSON.stringify(process.platform)}; esperado linux com X11/Xvfb (esta prova roda no CI Linux).`);
  }
  if (!process.env.DISPLAY) {
    throw new Error('prova-dois-monitores-linux: recebido DISPLAY ausente; esperado DISPLAY do Xvfb com os dois monitores RandR.');
  }
  const {binario} = lerArgumentos(process.argv.slice(2));
  if (!process.argv.includes('--so-atalhos')) {
    const monitores = lerMonitoresDoDisplay();
    for (const cenario of CENARIOS_DOIS_MONITORES) await medirCenario(binario, cenario, monitores);
    console.log(`[dois-monitores-linux] OK: ${CENARIOS_DOIS_MONITORES.length} cenário(s) com posição exata (tolerância 0 px).`);
  }
  await provarRecargaComMenuAberto(binario);
  await provarMenuAltLinux(binario);
}

principal().catch((erro) => {
  console.error(`prova-dois-monitores-linux ERRO ${erro instanceof Error ? erro.message : String(erro)}`);
  process.exit(1);
});
