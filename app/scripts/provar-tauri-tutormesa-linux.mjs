// @ts-check
/* Mesa do tutor no Linux/WebKitGTK (fatia tutor-linux-workflow, D2=b):
   sobe o binário debug do porte num Xvfb sem WM com GDK_SCALE=2 (DPR 2,
   como o par macOS), com a semente travada do módulo compartilhado
   (`plano-congelado`, lado porte) e o fake do OpenCode respondendo a
   mesma `resposta-markdown.md` do par travado. A sonda `mesacorrecao` que
   já existe roda o turno real, trava a mesa, despeja a estrutura e grava
   `ggb-kept/sonda-pre-mono.kept.json` (medirPreMono). Este harness espera
   o `fimCopia`, fotografa a janela (ImageMagick), decodifica as duas
   gravações e deixa:

     <saida>/medicao-porte-<tema>.json   medição pré/código/KaTeX da sonda
     <saida>/porte-mesa-<tema>.json      despejo estrutural da sonda
     <saida>/porte-tela-<tema>-bruta.png foto da janela (2380×1462)
     <saida>/porte-mesa-<tema>.png       a bruta com a faixa de 32 px CSS
                                         que o macOS tem (barra nativa) e o
                                         Linux (decorations off) não tem:
                                         as duas fotos ficam 2380×1526 e o
                                         comparador da mesa (região do
                                         markdown abaixo de 84 px CSS) e
                                         `analisar-traco-pre-mono.mjs`
                                         (recorte em rect+32 px CSS) rodam
                                         sem mudança de código.

   A janela lógica é 1190×731 (a área de conteúdo da fiel: 763 de janela
   macOS − 32 da barra nativa), então os retângulos do DOM e do despejo
   caem nas mesmas coordenadas da fiel; só a foto ganha a faixa.
   Não decide paridade: só mede e falha nomeadamente se a medição/foto
   não sair. Uso (Linux, dentro de Xvfb com DISPLAY):
     node scripts/provar-tauri-tutormesa-linux.mjs --binario <bin> --tema claro|escuro \
       [--saida <dir>] [--timeout-ms <ms>] */
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {PNG} from 'pngjs';

import {
  ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, lancarAppIsolado,
} from './isolamento-captura.mjs';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {validarMedicaoSemRolagem} from './comparar-fiel-porte-linux.mjs';

const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const FAKE = path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
const RESPOSTA = path.join(RAIZ_PORT, 'capturas-tutor-mesa-correcao', 'resposta-markdown.md');
/* Área de conteúdo da fiel: janela macOS 1190×763 menos a barra nativa de
   32 px CSS que o Linux não tem (decorations off). */
export const LIMITES_FIEL_CONTEUDO = Object.freeze({x: 40, y: 50, width: 1190, height: 731});
export const PAD_TITULO_BARRA = 64; // 32 px CSS × DPR 2
export const TIMEOUT_PADRAO_MS = 240000;
/* Centro da última resposta do tutor em CSS de conteúdo (aside 800..1190,
   markdown visível ~84..429): o centro da janela (595) cai na área dos PDFs
   e não dispara :hover em `.message` — em 19/12 o `travado hover=1` do
   probe veio com horaOp=0/copiarOp=0 por isso. */
export const ALVO_HOVER_RESPOSTA_CSS = Object.freeze({x: 995, y: 250});
export const ESCALA_DPR = 2;

/**
 * Ponto do hover da resposta em px de dispositivo do X (geometria do
 * xdotool já em px físicos; CSS × DPR). Puro.
 * @param {{x: number, y: number}} geometria
 * @param {number} [escala]
 * @returns {{x: number, y: number}}
 */
export function pontoHoverResposta(geometria, escala = ESCALA_DPR) {
  return {
    x: Math.round(geometria.x + ALVO_HOVER_RESPOSTA_CSS.x * escala),
    y: Math.round(geometria.y + ALVO_HOVER_RESPOSTA_CSS.y * escala),
  };
}

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Lê os argumentos do harness (puro; recusa nomeada).
 * @param {string[]} argv
 * @returns {{binario: string, tema: 'claro'|'escuro', saida: string, timeoutMs: number}}
 */
export function lerArgumentosTutorLinux(argv) {
  /** @param {string} nome @returns {string|undefined} */
  const pegar = (nome) => {
    const indice = argv.indexOf(nome);
    return indice >= 0 ? argv[indice + 1] : undefined;
  };
  const binario = pegar('--binario');
  if (!binario) {
    throw new Error(`provar-tauri-tutormesa-linux: recebido --binario=${JSON.stringify(binario ?? null)}; esperado o binário do porte compilado (tauri build --debug --no-bundle).`);
  }
  const tema = pegar('--tema') ?? 'claro';
  if (tema !== 'claro' && tema !== 'escuro') {
    throw new Error(`provar-tauri-tutormesa-linux: recebido --tema=${JSON.stringify(tema)}; esperado claro|escuro.`);
  }
  const timeoutMs = Number(pegar('--timeout-ms') ?? TIMEOUT_PADRAO_MS);
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error(`provar-tauri-tutormesa-linux: recebido --timeout-ms=${JSON.stringify(pegar('--timeout-ms'))}; esperado número de ms > 0.`);
  }
  return {binario: path.resolve(binario), tema, saida: path.resolve(pegar('--saida') ?? 'provas-tutor-linux'), timeoutMs};
}

/**
 * Decodifica a última gravação do canal `ggb-kept` (array `{b64}`) num
 * objeto JSON (puro; recusa vazio/ilegível nomeada).
 * @param {string} texto
 * @param {string} rotulo
 * @returns {any}
 */
export function decodificarKeptUltimo(texto, rotulo) {
  let itens;
  try {
    itens = JSON.parse(texto);
  } catch (erro) {
    throw new Error(`${rotulo}: JSON do kept ilegível (${String(erro && erro.message || erro)}); esperado array de {b64} gravado pela sonda.`);
  }
  const ultimo = Array.isArray(itens) ? itens[itens.length - 1] : null;
  const b64 = ultimo && ultimo.b64;
  if (typeof b64 !== 'string' || b64 === '') {
    throw new Error(`${rotulo}: última gravação sem b64 (${JSON.stringify(ultimo)}); esperado {b64} da sonda.`);
  }
  try {
    return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
  } catch (erro) {
    throw new Error(`${rotulo}: b64 não decodifica em JSON (${String(erro && erro.message || erro)}); esperado o despejo da sonda.`);
  }
}

/**
 * Resume os fatos que decidem a medição linux (puro, para o log e o
 * relatório): face 600 carregada, avanço do `const`, linha/altura do
 * `pre` e as métricas do "Menlo" que o motor resolveu no Linux.
 * @param {any} medicao
 * @returns {{face600: boolean, check600: boolean|null, avancoConst: number|null,
 *            menlo: {largura: number, subida: number, descida: number}|null,
 *            linhaPre: string|null, alturaPre: number|null, linhasPre: number|null,
 *            constRect: number[]|null, katex: number|null}}
 */
export function resumirMedicao(medicao) {
  if (!medicao || typeof medicao !== 'object') {
    throw new Error(`resumirMedicao: recebido ${JSON.stringify(medicao)}; esperado o objeto de medirPreMono.`);
  }
  const fontes = medicao.fontes || {};
  const canvas = medicao.canvas || {};
  const dom = medicao.dom || {};
  const plex600 = canvas.plexMono600 && canvas.plexMono600.const;
  const menlo = canvas.menlo && canvas.menlo.const;
  return {
    face600: Array.isArray(fontes.plexMono) && fontes.plexMono.includes('IBM Plex Mono|600|normal|loaded'),
    check600: fontes.check ? fontes.check.plexMono600 === true : null,
    avancoConst: plex600 && Number.isFinite(plex600.largura) ? plex600.largura : null,
    menlo: menlo && Number.isFinite(menlo.largura)
      ? {largura: menlo.largura, subida: menlo.subida, descida: menlo.descida} : null,
    linhaPre: dom.pre && typeof dom.pre.lineHeight === 'string' ? dom.pre.lineHeight : null,
    alturaPre: dom.pre && Array.isArray(dom.pre.rect) && Number.isFinite(dom.pre.rect[3]) ? dom.pre.rect[3] : null,
    linhasPre: Array.isArray(dom.preTexto) ? dom.preTexto.length : null,
    constRect: dom.constSpan && Array.isArray(dom.constSpan.rect) ? dom.constSpan.rect : null,
    katex: Array.isArray(medicao.katex) ? medicao.katex.length : null,
  };
}

/**
 * PNG da janela + faixa superior de 32 px CSS (64 px de dispositivo) que
 * iguala a altura da foto da fiel; a cor da faixa é o fundo do tema (o
 * comparador só olha a região do markdown, abaixo dela). Puro.
 * @param {Buffer} bytes
 * @param {string} tema
 * @returns {Buffer}
 */
export function preencherBarraTitulo(bytes, tema) {
  const imagem = PNG.sync.read(bytes);
  const cor = tema === 'escuro' ? [22, 22, 22] : [255, 255, 255];
  const saida = new PNG({width: imagem.width, height: imagem.height + PAD_TITULO_BARRA});
  for (let y = 0; y < PAD_TITULO_BARRA; y++) {
    for (let x = 0; x < imagem.width; x++) {
      const p = (y * imagem.width + x) * 4;
      saida.data[p] = cor[0];
      saida.data[p + 1] = cor[1];
      saida.data[p + 2] = cor[2];
      saida.data[p + 3] = 255;
    }
  }
  PNG.bitblt(imagem, saida, 0, 0, imagem.width, imagem.height, 0, PAD_TITULO_BARRA);
  return PNG.sync.write(saida);
}

/** @param {string} runtime @returns {string} */
function lerDeskLog(runtime) {
  try {
    return readFileSync(path.join(runtime, 'desk.log'), 'utf8');
  } catch {
    return '';
  }
}

/**
 * Geometria de uma janela X pelo id (`xdotool getwindowgeometry --shell`).
 * @param {string} id
 * @returns {{x: number, y: number, width: number, height: number}}
 */
function geometriaDaJanela(id) {
  const texto = execFileSync('xdotool', ['getwindowgeometry', '--shell', id], {encoding: 'utf8'});
  /** @param {string} nome @returns {number} */
  const numero = (nome) => {
    const achado = new RegExp(`^${nome}=(-?\\d+)$`, 'm').exec(texto);
    if (!achado) {
      throw new Error(`provar-tauri-tutormesa-linux: xdotool getwindowgeometry ${id} recebido sem ${nome} (${JSON.stringify(texto.slice(0, 200))}); esperado X/Y/WIDTH/HEIGHT.`);
    }
    return Number(achado[1]);
  };
  return {x: numero('X'), y: numero('Y'), width: numero('WIDTH'), height: numero('HEIGHT')};
}

/**
 * Maior janela visível do pid (a mesa; diálogos auxiliares ficam de fora).
 * @param {number} pid
 * @returns {string|null}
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
  let melhor = null;
  let area = -1;
  for (const id of saida.split(/\s+/).filter(Boolean)) {
    try {
      const geometria = geometriaDaJanela(id);
      const atual = geometria.width * geometria.height;
      if (atual > area) {
        area = atual;
        melhor = id;
      }
    } catch { /* janela auxiliar sem geometria completa: ignora */ }
  }
  return melhor;
}

/** @param {number} pid @param {number} timeoutMs @returns {Promise<string>} */
async function aguardarJanela(pid, timeoutMs) {
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    const id = procurarJanelaVisivel(pid);
    if (id) return id;
    await esperar(250);
  }
  throw new Error(`provar-tauri-tutormesa-linux: janela visível do pid ${pid} não apareceu em ${Math.round(timeoutMs / 1000)} s; esperado a mesa sob Xvfb (DISPLAY=${process.env.DISPLAY}).`);
}

/**
 * Mouse real sobre a resposta (como o moveabs do harness macOS): o
 * `hover-pronto` da sonda libera a sentinela no runtime; sem hover real
 * o `:hover` não muda, mas a medição pré-mono não depende dele.
 * @param {number} pid @param {string} runtime
 * @returns {{x: number, y: number}|null}
 */
function estacionarMouse(pid, runtime) {
  const id = procurarJanelaVisivel(pid);
  if (!id) return null;
  const geometria = geometriaDaJanela(id);
  const {x, y} = pontoHoverResposta(geometria);
  try {
    execFileSync('xdotool', ['mousemove', String(x), String(y)], {stdio: ['ignore', 'ignore', 'pipe']});
  } catch {
    return null;
  }
  mkdirSync(path.join(runtime, 'ggb-kept'), {recursive: true});
  writeFileSync(path.join(runtime, 'ggb-kept', 'sonda-mesa-hover.kept.json'),
    `${JSON.stringify([{origin: 'student', b64: 'eA==', at: Date.now()}])}\n`);
  return {x, y};
}

/**
 * Espera a sonda terminar (`fimCopia` no desk.log), respondendo ao
 * `hover-pronto` uma vez. Sem `fimCopia` em timeout, falha nomeada.
 * @param {import('node:child_process').ChildProcess} filho
 * @param {string} runtime
 * @param {number} timeoutMs
 * @param {() => string} lerLogApp
 * @returns {Promise<void>}
 */
async function aguardarSonda(filho, runtime, timeoutMs, lerLogApp) {
  const limite = Date.now() + timeoutMs;
  let hoverRespondido = false;
  while (Date.now() < limite) {
    const texto = `${lerDeskLog(runtime)}\n${lerLogApp()}`;
    if (!hoverRespondido && /sondaMesaCorrecao.*hover-pronto/.test(texto)) {
      hoverRespondido = true;
      const alvo = estacionarMouse(/** @type {number} */ (filho.pid), runtime);
      console.log(`[tutor-linux] hover-pronto: mouse=${alvo ? `${alvo.x},${alvo.y}` : 'xdotool falhou (sonda segue sem hover)'}`);
    }
    if (/sondaMesaCorrecao.*fimCopia/.test(texto)) return;
    if (filho.exitCode !== null) {
      throw new Error(`provar-tauri-tutormesa-linux: app saiu com código=${filho.exitCode} antes do fimCopia; recebido log ${JSON.stringify(texto.slice(-1500))}; esperado a sonda mesacorrecao concluir.`);
    }
    await esperar(300);
  }
  throw new Error(`provar-tauri-tutormesa-linux: fimCopia da sonda não saiu em ${Math.round(timeoutMs / 1000)} s; recebido log ${JSON.stringify(`${lerDeskLog(runtime)}\n${lerLogApp()}`.slice(-1800))}; esperado a mesa do tutor medida.`);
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
 * Prepara o runtime pelo módulo travado (plano congelado, sessão de mesa
 * origin `mesa`, estudo sintético) e devolve o runtime.
 * @param {import('./isolamento-captura.mjs').BaseIsolada} iso
 * @param {string} tema
 * @returns {string}
 */
function prepararRuntimeDaMesa(iso, tema) {
  const runtime = iso.runtimeDir;
  montarEstadoTravado('plano-congelado', {
    lado: 'porte',
    raiz: runtime,
    tema,
    cursoId: 'curso-b1',
    nomeCurso: 'Estudo (B.1)',
    pastaCurso: 'curso-b1',
    opencodePath: FAKE,
    bounds: LIMITES_FIEL_CONTEUDO,
    rotuloSessao: '15/12, 12:00',
    instanteMs: INSTANTE_CONGELADO_MS,
    estudo: {title: 'Lista de teste — limites', xopp: ''},
    extrasEstado: {passivityNotice: true},
  });
  conferirSementeSintetica(runtime, 'Estudo (B.1)');
  return runtime;
}

/**
 * Ambiente isolado da medição: DPR 2 (GDK_SCALE), tema, sonda
 * mesacorrecao e o fake com a resposta travada.
 * @param {import('./isolamento-captura.mjs').BaseIsolada} iso
 * @param {string} runtime
 * @param {string} tema
 * @returns {Record<string,string>}
 */
function ambienteDaMesa(iso, runtime, tema) {
  const ambienteBase = Object.fromEntries(Object.entries(process.env)
    .filter(([nome]) => !/^(LEARNING_DESK_|SUMMA_|WEBVIEW2_|DESK_TEST$|GDK_SCALE$|GDK_DPI_SCALE$|GDK_BACKEND$)/i.test(nome)));
  return ambienteIsolado(iso, {
    LEARNING_DESK_RUNTIME: runtime,
    LEARNING_DESK_OPENCODE: FAKE,
    LEARNING_DESK_LOCALE: 'pt-BR',
    SUMMA_NO_REDIRECT: '1',
    SUMMA_NATIVO_CASCA: '1',
    SUMMA_NATIVO_CASCA_DIR: runtime,
    SUMMA_NATIVO_TEMA: tema,
    SUMMA_NATIVO_LADO_PROVA: 'mesacorrecao',
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    SUMMA_NATIVO_FAKE_OPENCODE: FAKE,
    FAKE_OPENCODE_REPLY: readFileSync(RESPOSTA, 'utf8'),
    FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
    GDK_SCALE: '2',
    GDK_DPI_SCALE: '1',
    GDK_BACKEND: 'x11',
    XDG_RUNTIME_DIR: iso.tmpDir,
  }, {ambienteBase});
}

/**
 * Mede um tema: semente, app, sonda, foto, decodificação e gravação.
 * @param {{binario: string, tema: 'claro'|'escuro', saida: string, timeoutMs: number}} opcoes
 * @returns {Promise<void>}
 */
async function medirTema(opcoes) {
  const {binario, tema, saida, timeoutMs} = opcoes;
  if (!existsSync(binario)) {
    throw new Error(`provar-tauri-tutormesa-linux: binário ${JSON.stringify(binario)} não existe; esperado o build debug do porte.`);
  }
  mkdirSync(saida, {recursive: true});
  const iso = criarBaseIsolada('provar-tauri-tutormesa-linux');
  const runtime = prepararRuntimeDaMesa(iso, tema);
  const ambiente = ambienteDaMesa(iso, runtime, tema);
  console.log(`[tutor-linux] tema=${tema} bin=${binario} base=${iso.base} DISPLAY=${process.env.DISPLAY}`);
  const filho = lancarAppIsolado(iso, binario, [], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
  let logApp = '';
  /** @type {Error|null} */
  let erroSpawn = null;
  filho.on('error', (erro) => { erroSpawn = erro; });
  if (filho.stdout) filho.stdout.on('data', (pedaco) => { logApp += String(pedaco); });
  if (filho.stderr) filho.stderr.on('data', (pedaco) => { logApp += String(pedaco); });
  try {
    const janela = await aguardarJanela(/** @type {number} */ (filho.pid), 45000);
    const geometria = geometriaDaJanela(janela);
    const esperada = {width: LIMITES_FIEL_CONTEUDO.width * 2, height: LIMITES_FIEL_CONTEUDO.height * 2};
    if (geometria.width !== esperada.width || geometria.height !== esperada.height) {
      throw new Error(`provar-tauri-tutormesa-linux: janela ${geometria.width}×${geometria.height} (${JSON.stringify(geometria)}); esperado ${esperada.width}×${esperada.height} (1190×731 CSS a DPR 2 via GDK_SCALE=2). Se veio 1190×731, o DPR não subiu e a comparação de recorte não vale.`);
    }
    await aguardarSonda(filho, runtime, timeoutMs, () => `${logApp}${erroSpawn ? erroSpawn.message : ''}`);
    const caminhoPre = path.join(runtime, 'ggb-kept', 'sonda-pre-mono.kept.json');
    const caminhoEstrutura = path.join(runtime, 'ggb-kept', 'sonda-estrutura.kept.json');
    if (!existsSync(caminhoPre)) {
      throw new Error(`provar-tauri-tutormesa-linux: ${caminhoPre} ausente depois do fimCopia; recebido log ${JSON.stringify(lerDeskLog(runtime).slice(-1500))}; esperado a sonda gravar a medição pré-mono.`);
    }
    const medicao = decodificarKeptUltimo(readFileSync(caminhoPre, 'utf8'), 'medicaoPreMono');
    const resumo = resumirMedicao(medicao);
    if (resumo.alturaPre === null || resumo.linhaPre === null) {
      throw new Error(`provar-tauri-tutormesa-linux: medição sem dom.pre (${JSON.stringify(resumo)}); esperado a última resposta com pre/código/KaTeX.`);
    }
    const estrutura = decodificarKeptUltimo(readFileSync(caminhoEstrutura, 'utf8'), 'sondaEstrutura');
    /* Condição 1 da Opção A no Linux: estado SEM transbordo medido antes do
       turno (o shim não reserva os 10px) para comparar com a fiel no mesmo
       run; sem o kept a medição não saiu e o harness falha nomeado. */
    const caminhoSemRolagem = path.join(runtime, 'ggb-kept', 'sonda-mensagens-sem-rolagem.kept.json');
    if (!existsSync(caminhoSemRolagem)) {
      throw new Error(`provar-tauri-tutormesa-linux: ${caminhoSemRolagem} ausente depois do fimCopia; recebido log ${JSON.stringify(lerDeskLog(runtime).slice(-1500))}; esperado a sonda gravar a medição sem rolagem (#messages antes do turno).`);
    }
    const semRolagem = decodificarKeptUltimo(readFileSync(caminhoSemRolagem, 'utf8'), 'medidaSemRolagem');
    validarMedicaoSemRolagem(semRolagem, 'porte');
    /* A foto sai com a mesa travada e o turno liquidado, como no par. */
    await esperar(700);
    const bruta = path.join(saida, `porte-tela-${tema}-bruta.png`);
    execFileSync('import', ['-window', janela, bruta], {stdio: ['ignore', 'ignore', 'pipe']});
    const imagem = PNG.sync.read(readFileSync(bruta));
    if (imagem.width !== geometria.width || imagem.height !== geometria.height) {
      throw new Error(`provar-tauri-tutormesa-linux: foto ${imagem.width}×${imagem.height} ≠ janela ${geometria.width}×${geometria.height}; esperado a janela inteira (sem moldura, decorations off).`);
    }
    writeFileSync(path.join(saida, `porte-mesa-${tema}.png`), preencherBarraTitulo(readFileSync(bruta), tema));
    writeFileSync(path.join(saida, `medicao-porte-${tema}.json`), `${JSON.stringify(medicao)}\n`);
    writeFileSync(path.join(saida, `porte-mesa-${tema}.json`), `${JSON.stringify(estrutura)}\n`);
    writeFileSync(path.join(saida, `sem-rolagem-porte-${tema}.json`), `${JSON.stringify(semRolagem)}\n`);
    const linhas = lerDeskLog(runtime).split('\n')
      .filter((linha) => /sondaMesaCorrecao|medicaoPreMono|preMono|sondaDispatch|estrutura/.test(linha));
    writeFileSync(path.join(saida, `desk-log-${tema}.txt`), `${linhas.join('\n')}\n`);
    console.log(`[tutor-linux] tema=${tema} face600=${resumo.face600 ? 'sim' : 'NAO'} check600=${resumo.check600} `
      + `avancoConst=${resumo.avancoConst} linhaPre=${resumo.linhaPre} alturaPre=${resumo.alturaPre} `
      + `menlo=${JSON.stringify(resumo.menlo)} katex=${resumo.katex} foto=${imagem.width}×${imagem.height}+faixa `
      + `semRolagem transborda=${semRolagem.transborda} sh=${semRolagem.scrollHeight} ch=${semRolagem.clientHeight} `
      + `barra=${semRolagem.barra} util=${semRolagem.larguraUtil} paddingRight=${semRolagem.paddingRight} inline=${JSON.stringify(semRolagem.inlinePaddingRight)}`);
  } catch (erro) {
    writeFileSync(path.join(saida, `app-${tema}.log`), logApp);
    throw erro;
  } finally {
    await encerrarFilho(filho);
  }
}

async function principal() {
  if (process.platform !== 'linux') {
    throw new Error(`provar-tauri-tutormesa-linux: recebido plataforma=${JSON.stringify(process.platform)}; esperado linux com X11/Xvfb (a medição roda no CI Linux).`);
  }
  if (!process.env.DISPLAY) {
    throw new Error('provar-tauri-tutormesa-linux: recebido DISPLAY ausente; esperado o DISPLAY do Xvfb (a janela da mesa é fotografada por X11).');
  }
  const opcoes = lerArgumentosTutorLinux(process.argv.slice(2));
  await medirTema(opcoes);
}

const executadoDireto = Boolean(process.argv[1])
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executadoDireto) {
  principal().catch((erro) => {
    console.error(`provar-tauri-tutormesa-linux ERRO ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  });
}
