// @ts-check
/* Fiel 1.5.3 medida no Linux (fatia tutor-linux-fiel-json, 716 px): sobe a
   cópia isolada da 1.5.3 (Electron/Chromium preparada por
   preparar-fiel-cdp.mjs) no Xvfb, com a mesma semente da mesa do par
   (curso sintético, estudo sintético, sessão origin `mesa`), o fake do
   OpenCode respondendo a `resposta-markdown.md` travada e o viewport do
   conteúdo igual ao da fiel macOS e do porte Linux: 1190×731 CSS a DPR 2
   (Emulation.setDeviceMetricsOverride — a janela da fiel é 1190×763 com a
   barra nativa de 32 px CSS no macOS; no Linux a barra é overlay e não
   consome layout). Dirige o turno real por CDP, trava a mesa como o par
   (bolha na vista, rolagem ao fundo, hover real na resposta), despeja a
   estrutura (`extrairFonteDespejo` do shim, a mesma função que roda no
   porte), mede o `pre`/código/KaTeX (`medirPreMono`), clica o copiar e
   fotografa o viewport (Page.captureScreenshot) com a faixa de 32 px CSS
   que as duas fotos do par levam. O JSON/PNG/medição saem no MESMO run e
   na MESMA pasta do porte (`provas-tutor-linux/`), para o comparador
   comparar-fiel-porte-linux.mjs e o analisador da mesa lerem os dois lados
   do Linux.

   Não decide paridade: falha nomeada só se a medição/despejo/foto não
   sair. Uso (Linux, dentro de Xvfb com DISPLAY):
     node scripts/capturar-153-tutormesa-linux.mjs --desk <cópia 1.5.3> \
       --tema claro|escuro [--saida provas-tutor-linux] [--timeout-ms 240000] */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {ClienteCdp, ErroNomeadoCaptura, caminhoBinarioElectron, dimensoesPng} from './captura-cdp.mjs';
import {encerrarArvoreDoFilho} from './encerrar-arvore.mjs';
import {
  ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica, criarBaseIsolada,
  exigirMateriaSintetica, lancarAppIsolado,
} from './isolamento-captura.mjs';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {extrairFonteDespejo, extrairFonteMedicaoPreMono} from './estrutural.mjs';
import {LIMITES_FIEL_CONTEUDO, PAD_TITULO_BARRA, preencherBarraTitulo} from './provar-tauri-tutormesa-linux.mjs';
import {medirLarguraMensagensSemRolagem} from '../casca-real/mensagens-largura-shim.mjs';
import {validarMedicaoSemRolagem} from './comparar-fiel-porte-linux.mjs';

const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const FAKE = path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
const RESPOSTA = path.join(RAIZ_PORT, 'capturas-tutor-mesa-correcao', 'resposta-markdown.md');
export const DPR_FIEL = 2;
export const TIMEOUT_PADRAO_MS = 240000;
export const CURSO_ID = 'curso-b1';
export const CURSO_NOME = 'Estudo (B.1)';
export const PERGUNTA = 'o que é limite?';
export const MARCA_RESPOSTA = 'Limite de uma função';
export const ESPERA_WCO_MS = 5000;
export const INTERVALO_WCO_MS = 200;
export const RESERVA_FALLBACK_WCO = 138;

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Expressão CDP que lê o windowControlsOverlay e a reserva da barra de título. */
export const EXPRESSAO_ESTADO_WCO = `(() => {
  const overlay = navigator.windowControlsOverlay;
  let rect = null;
  try {
    const r = overlay?.getTitlebarAreaRect?.();
    if (r) rect = {x: r.x, y: r.y, width: r.width, height: r.height};
  } catch (erro) {
    rect = {erro: String(erro?.message || erro)};
  }
  return {
    existe: Boolean(overlay),
    visible: overlay?.visible === true,
    rect,
    innerWidth: window.innerWidth,
    titlebarReserve: getComputedStyle(document.documentElement).getPropertyValue('--titlebar-reserve').trim(),
  };
})()`;

/**
 * Retângulo numérico válido {x, y, width, height} ou null.
 * @param {any} r
 * @returns {{x: number, y: number, width: number, height: number}|null}
 */
function rectValido(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const numericos = ['x', 'y', 'width', 'height'].every((campo) => typeof r[campo] === 'number' && Number.isFinite(r[campo]));
  return numericos ? {x: r.x, y: r.y, width: r.width, height: r.height} : null;
}

/**
 * O overlay de controles da janela já está visível e a reserva
 * `--titlebar-reserve` reproduz a reserva real derivada de `innerWidth` e
 * `getTitlebarAreaRect()` (mesma fórmula de `title-bar.mjs:65`).
 * @param {{visible?: any, rect?: any, innerWidth?: any, titlebarReserve?: any}} [estado]
 * @returns {boolean}
 */
export function wcoPronto(estado) {
  if (estado?.visible !== true) return false;
  const rect = rectValido(estado?.rect);
  if (!rect || !(rect.width > 0)) return false;
  const innerWidth = estado?.innerWidth;
  if (typeof innerWidth !== 'number' || !Number.isFinite(innerWidth)) return false;
  const reservaEsperada = Math.max(0, Math.round(innerWidth - (rect.x + rect.width)));
  if (!(reservaEsperada > 0)) return false;
  const reservaCss = String(estado?.titlebarReserve ?? '').trim();
  return reservaCss === `${reservaEsperada}px`;
}

/**
 * Estado final do WCO para log/medicao-fiel-<tema>.json.
 * @param {any} estado
 * @returns {{visible: boolean, rect: {x: number, y: number, width: number, height: number}|null, titlebarReserve: string, erroCdp?: string}}
 */
export function normalizarEstadoWco(estado) {
  const erroCdp = estado?.erroCdp === undefined || estado?.erroCdp === null
    ? ''
    : String(estado.erroCdp);
  return {
    visible: estado?.visible === true,
    rect: rectValido(estado?.rect),
    titlebarReserve: String(estado?.titlebarReserve ?? '').trim(),
    ...(erroCdp === '' ? {} : {erroCdp}),
  };
}

/**
 * Diagnóstico gravado no log/wco-fallback-fiel-<tema>.json quando o WCO fica no fallback.
 * @param {string} tema
 * @param {any} estado
 * @returns {{erro: 'ERRO_WCO_FALLBACK', tema: string, visible: boolean, rect: {x: number, y: number, width: number, height: number}|null, titlebarReserve: string, erroCdp?: string}}
 */
export function diagnosticoWcoFallback(tema, estado) {
  return {erro: 'ERRO_WCO_FALLBACK', tema, ...normalizarEstadoWco(estado)};
}

/**
 * Erro nomeado `ERRO_WCO_FALLBACK` com o estado final do WCO.
 * @param {string} tema
 * @param {any} estado
 * @param {number} [esperaMs]
 * @returns {ErroNomeadoCaptura}
 */
export function erroWcoFallback(tema, estado, esperaMs = ESPERA_WCO_MS) {
  const diagnostico = diagnosticoWcoFallback(tema, estado);
  const criterio = diagnostico.erroCdp
    ? `CDP falhou ao ler o windowControlsOverlay (${JSON.stringify(diagnostico.erroCdp)}) — não é corrida de boot do sync().`
    : 'esperado visible=true, rect válido com width > 0, reserva real de innerWidth-(rect.x+rect.width) > 0 e --titlebar-reserve igual a ela — o sync() da barra de título pode ter rodado antes do overlay visível.';
  return new ErroNomeadoCaptura('ERRO_WCO_FALLBACK',
    `tema=${tema} windowControlsOverlay não ficou pronto em ${esperaMs} ms: `
    + `visible=${JSON.stringify(diagnostico.visible)} rect=${JSON.stringify(diagnostico.rect)} `
    + `--titlebar-reserve=${JSON.stringify(diagnostico.titlebarReserve)}`
    + (diagnostico.erroCdp ? ` erroCdp=${JSON.stringify(diagnostico.erroCdp)}` : '')
    + `; ${criterio}`);
}

/**
 * Aguarda por CDP o overlay visível e a reserva fora do fallback (polling curto).
 * @param {{avaliar: (expressao: string) => Promise<any>}} cdp
 * @param {{esperaMs?: number, intervaloMs?: number}} [opcoes]
 * @returns {Promise<{pronto: boolean, estado: any}>}
 */
export async function esperarWcoFiel(cdp, opcoes = {}) {
  const esperaMs = opcoes.esperaMs ?? ESPERA_WCO_MS;
  const intervaloMs = opcoes.intervaloMs ?? INTERVALO_WCO_MS;
  const limite = Date.now() + esperaMs;
  /** @type {any} */
  let estado = null;
  for (;;) {
    estado = await cdp.avaliar(EXPRESSAO_ESTADO_WCO).catch((erro) => ({
      existe: false, visible: false, rect: null, titlebarReserve: '',
      erroCdp: String(erro instanceof Error ? erro.message : erro),
    }));
    if (wcoPronto(estado)) return {pronto: true, estado};
    if (Date.now() > limite) return {pronto: false, estado};
    await esperar(intervaloMs);
  }
}

/**
 * Argumentos do harness Linux da fiel (puro; recusa nomeada).
 * @param {string[]} argv
 * @returns {{desk: string, tema: 'claro'|'escuro', saida: string, timeoutMs: number}}
 */
export function lerArgumentosFielLinux(argv) {
  /** @param {string} nome @returns {string|undefined} */
  const pegar = (nome) => {
    const indice = argv.indexOf(nome);
    return indice >= 0 ? argv[indice + 1] : undefined;
  };
  const desk = pegar('--desk');
  if (!desk) {
    throw new Error(`capturar-153-tutormesa-linux: recebido --desk=${JSON.stringify(desk ?? null)}; esperado a cópia isolada da 1.5.3 preparada por preparar-fiel-cdp.mjs (main.cjs na raiz).`);
  }
  const tema = pegar('--tema') ?? 'claro';
  if (tema !== 'claro' && tema !== 'escuro') {
    throw new Error(`capturar-153-tutormesa-linux: recebido --tema=${JSON.stringify(tema)}; esperado claro|escuro.`);
  }
  const timeoutMs = Number(pegar('--timeout-ms') ?? TIMEOUT_PADRAO_MS);
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error(`capturar-153-tutormesa-linux: recebido --timeout-ms=${JSON.stringify(pegar('--timeout-ms'))}; esperado número de ms > 0.`);
  }
  return {desk: path.resolve(desk), tema, saida: path.resolve(pegar('--saida') ?? 'provas-tutor-linux'), timeoutMs};
}

/**
 * Valida o despejo estrutural da fiel: linhas não vazias, locale pt*, corpo
 * na geometria esperada (1190×731 CSS) — o viewport emulado errado não pode
 * virar comparação.
 * @param {any} despejo
 * @param {{largura?: number, altura?: number}} [geometria]
 * @returns {true}
 */
export function validarDespejoFiel(despejo, geometria = {}) {
  const largura = geometria.largura ?? LIMITES_FIEL_CONTEUDO.width;
  const altura = geometria.altura ?? LIMITES_FIEL_CONTEUDO.height;
  if (!despejo || typeof despejo !== 'object' || !Array.isArray(despejo.linhas) || despejo.linhas.length === 0) {
    throw new Error(`capturar-153-tutormesa-linux: despejo da fiel sem linhas (recebido ${JSON.stringify(despejo === null ? null : typeof despejo)}); esperado o objeto de despejarEstrutura com linhas.`);
  }
  if (!String(despejo.locale || '').startsWith('pt')) {
    throw new Error(`capturar-153-tutormesa-linux: locale da fiel ≠ pt-BR (recebido: ${JSON.stringify(despejo.locale)}; esperado pt*, do --lang=pt-BR + LANG=pt_BR.UTF-8); despejo recusado.`);
  }
  const corpo = despejo.linhas[0];
  const tagCorpo = Array.isArray(despejo.tags) && Array.isArray(corpo) ? despejo.tags[corpo[1]] : undefined;
  const rectCorpo = Array.isArray(corpo) ? corpo[5] : null;
  const esperado = [0, 0, largura, altura];
  if (tagCorpo !== 'body' || !Array.isArray(rectCorpo) || rectCorpo.length < 4
    || rectCorpo.slice(0, 4).some((valor, i) => Number(valor) !== esperado[i])) {
    throw new Error(`capturar-153-tutormesa-linux: corpo do despejo ${JSON.stringify(rectCorpo)} (tag ${JSON.stringify(tagCorpo)}); esperado body [0,0,${largura},${altura}] — viewport emulado 1190×731 CSS a DPR 2, igual ao conteúdo da fiel macOS e do porte Linux.`);
  }
  return true;
}

/**
 * Valida a medição pré-mono da fiel: o bloco `dom.pre` com caixa e
 * line-height precisa existir para o relatório de frações de px.
 * @param {any} medicao
 * @returns {true}
 */
export function validarMedicaoFiel(medicao) {
  const pre = medicao && typeof medicao === 'object' ? medicao.dom?.pre : null;
  const rect = pre && Array.isArray(pre.rect) ? pre.rect : null;
  if (!rect || rect.length < 4 || rect.slice(0, 4).some((valor) => !Number.isFinite(Number(valor)))
    || typeof pre?.lineHeight !== 'string') {
    throw new Error(`capturar-153-tutormesa-linux: medição pré-mono sem dom.pre (recebido ${JSON.stringify(pre ?? null)}); esperado dom.pre com rect[4] e lineHeight de medirPreMono.`);
  }
  return true;
}

/**
 * Resumo da medição para o log (mesmos campos que importam para o 716 px).
 * @param {any} medicao
 * @returns {{preRect: number[], linhaPre: string, alturaPre: number, linhasPre: number|null, codePreRect: number[]|null, codePreLinha: string|null, constRect: number[]|null, katex: number|null}}
 */
export function resumirMedicaoFiel(medicao) {
  const dom = medicao?.dom ?? {};
  const pre = dom.pre ?? {};
  return {
    preRect: Array.isArray(pre.rect) ? pre.rect.map(Number) : [],
    linhaPre: String(pre.lineHeight ?? ''),
    alturaPre: Number(Array.isArray(pre.rect) ? pre.rect[3] : NaN),
    linhasPre: Array.isArray(dom.preTexto) ? dom.preTexto.length : null,
    codePreRect: Array.isArray(dom.codePre?.rect) ? dom.codePre.rect.map(Number) : null,
    codePreLinha: typeof dom.codePre?.lineHeight === 'string' ? dom.codePre.lineHeight : null,
    constRect: Array.isArray(dom.constSpan?.rect) ? dom.constSpan.rect.map(Number) : null,
    katex: Array.isArray(medicao?.katex) ? medicao.katex.length : null,
  };
}

/**
 * Semeia o runtime da fiel pelo módulo travado (`lado: 'fiel'`), a mesma
 * chamada/instante/preset do harness do porte Linux: assim o estado (sessão,
 * revisão, plano, estudo) é idêntico nos dois lados do mesmo run.
 * @param {import('./isolamento-captura.mjs').BaseIsolada} iso
 * @param {'claro'|'escuro'} tema
 * @returns {string}
 */
function prepararRuntimeDaMesaFiel(iso, tema) {
  const runtime = iso.runtimeDir;
  montarEstadoTravado('plano-congelado', {
    lado: 'fiel',
    raiz: runtime,
    tema,
    cursoId: CURSO_ID,
    nomeCurso: CURSO_NOME,
    pastaCurso: CURSO_ID,
    opencodePath: FAKE,
    bounds: LIMITES_FIEL_CONTEUDO,
    rotuloSessao: '15/12, 12:00',
    instanteMs: INSTANTE_CONGELADO_MS,
    estudo: {title: 'Lista de teste — limites', xopp: ''},
    sidechat: {passivityNotice: true, chatWidth: 390, pdfSplit: 0.5},
  });
  conferirSementeSintetica(runtime, CURSO_NOME);
  return runtime;
}

/**
 * Ambiente isolado da fiel no Linux: runtime semeado, fake/resposta do par,
 * pt-BR e XDG temporário (Electron/GTK).
 * @param {import('./isolamento-captura.mjs').BaseIsolada} iso
 * @param {string} runtime @param {'claro'|'escuro'} tema
 * @returns {Record<string, string>}
 */
function ambienteDaFiel(iso, runtime, tema) {
  const ambiente = ambienteIsolado(iso, {
    LEARNING_DESK_RUNTIME: runtime,
    LEARNING_DESK_OPENCODE: FAKE,
    LEARNING_DESK_OPENCODE_BASE: 'http://127.0.0.1:9',
    FAKE_OPENCODE_LOG: path.join(iso.tmpDir, `fake153-tutormesa-${tema}.log`),
    FAKE_OPENCODE_REPLY: readFileSync(RESPOSTA, 'utf8'),
    LANG: 'pt_BR.UTF-8',
    LC_ALL: 'pt_BR.UTF-8',
    XDG_RUNTIME_DIR: iso.tmpDir,
  });
  delete ambiente.SUMMA_SYSTEM_TITLEBAR;
  return ambiente;
}

/**
 * Mede um tema da fiel no Linux: semente, Electron, CDP (viewport 1190×731
 * a DPR 2), turno real, travamento, despejo, medição, clique no copiar e foto.
 * @param {{desk: string, tema: 'claro'|'escuro', saida: string, timeoutMs: number}} opcoes
 * @returns {Promise<void>}
 */
async function medirFielLinux(opcoes) {
  const {desk, tema, saida, timeoutMs} = opcoes;
  if (!existsSync(path.join(desk, 'main.cjs'))) {
    throw new Error(`capturar-153-tutormesa-linux: ${desk} sem main.cjs; esperado a cópia da fiel 1.5.3 preparada por preparar-fiel-cdp.mjs.`);
  }
  const binario = caminhoBinarioElectron(desk);
  if (!existsSync(binario)) {
    throw new Error(`capturar-153-tutormesa-linux: binário do Electron ausente em ${binario}; esperado a cópia preparada por preparar-fiel-cdp.mjs (npm ci + install.js do Electron no Linux).`);
  }
  const fake = FAKE;
  if (!existsSync(fake)) {
    throw new Error(`capturar-153-tutormesa-linux: fake do OpenCode ausente em ${fake}; esperado testes-fakes/fake-opencode.mjs (mesmo do par).`);
  }
  mkdirSync(saida, {recursive: true});
  const iso = criarBaseIsolada('capturar-153-tutormesa-linux');
  const runtime = prepararRuntimeDaMesaFiel(iso, tema);
  const ambiente = ambienteDaFiel(iso, runtime, tema);
  console.log(`[fiel-linux] tema=${tema} desk=${desk} base=${iso.base} DISPLAY=${process.env.DISPLAY}`);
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
      const limite = Date.now() + 45000;
      const sondar = setInterval(() => {
        const achado = /DevTools listening on (ws:\/\/\S+)/.exec(logApp);
        if (achado) { clearInterval(sondar); resolve(achado[1]); return; }
        if (filho.exitCode !== null) {
          clearInterval(sondar);
          reject(new Error(`capturar-153-tutormesa-linux: Electron saiu com código ${filho.exitCode} antes de anunciar o CDP; saída: ${JSON.stringify(logApp.slice(-800))}; esperado a fiel 1.5.3 bootar sob Xvfb (DISPLAY=${process.env.DISPLAY}).`));
          return;
        }
        if (Date.now() > limite) {
          clearInterval(sondar);
          reject(new Error(`capturar-153-tutormesa-linux: DevTools não anunciado em 45 s; saída: ${JSON.stringify(logApp.slice(-800))}; esperado a fiel 1.5.3 bootar sob Xvfb.`));
        }
      }, 250);
    });
    const baseHttp = wsDevtools.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');
    const alvo = await (async () => {
      const limite = Date.now() + 45000;
      for (;;) {
        const lista = await fetch(`${baseHttp}/json/list`).then((r) => r.json()).catch(() => []);
        const pagina = lista.find((/** @type {any} */ t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (pagina) return pagina;
        if (Date.now() > limite) throw new Error('capturar-153-tutormesa-linux: /json/list sem página da fiel em 45 s; esperado o alvo type=page do renderer.');
        await esperar(400);
      }
    })();
    const cdp = new ClienteCdp(alvo.webSocketDebuggerUrl);
    await cdp.conectar();
    await cdp.enviar('Page.enable');
    /* Viewport do conteúdo igual ao da fiel macOS (1190×763 − 32 da barra
       nativa) e do porte Linux (1190×731): a barra Linux é overlay e não
       consome layout; DPR 2 como o par. */
    await cdp.enviar('Emulation.setDeviceMetricsOverride', {
      width: LIMITES_FIEL_CONTEUDO.width, height: LIMITES_FIEL_CONTEUDO.height,
      deviceScaleFactor: DPR_FIEL, mobile: false,
    });
    await esperar(350);

    await cdp.esperar('matéria sintética da semente',
      `document.body && document.body.textContent.includes(${JSON.stringify(CURSO_NOME)})`, Math.min(45000, timeoutMs)).catch(() => null);
    const textoDom = String(await cdp.avaliar('document.body ? document.body.textContent : ""').catch(() => '') ?? '');
    exigirMateriaSintetica(textoDom, CURSO_NOME);
    await cdp.esperar('boot da casca',
      `!![...document.querySelectorAll('button, .aba')].find((el) => (el.innerText || el.textContent || '').includes('Caderno'))`, Math.min(45000, timeoutMs))
      .catch(async () => {
        const diag = await cdp.avaliar(`({
          href: location.href, titulo: document.title,
          texto: (document.body?.innerText || '').slice(0, 600),
        })`).catch((erro) => `avaliar falhou: ${erro.message}`);
        console.log(`[fiel-linux] diagnóstico sem boot: ${JSON.stringify(diag)}`);
        throw new Error('capturar-153-tutormesa-linux: boot da 1.5.3 isolada não chegou à casca; esperado o botão/aba Caderno no DOM.');
      });
    const novidades = await cdp.avaliar(`(() => {
      const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').trim() === 'Entendi' && x.offsetParent !== null);
      if (!b) return 'sem aviso';
      b.click();
      return 'clicou Entendi';
    })()`).catch((e) => `erro cdp: ${e.message}`);
    console.log(`[fiel-linux] aviso novidades: ${novidades}`);
    await esperar(1200);
    await esperar(4000);
    await cdp.avaliar(`(() => {
      const campoTitulo = document.querySelector('#exercise-title');
      if (!campoTitulo) return 'sem #exercise-title';
      campoTitulo.value = 'Lista de teste — limites';
      campoTitulo.dispatchEvent(new Event('input', {bubbles: true}));
      campoTitulo.dispatchEvent(new Event('change', {bubbles: true}));
      return 'título preenchido';
    })()`).catch(() => null);
    /* Condição 1 da Opção A no Linux (estado SEM overflow): mede #messages
       antes do turno com a mesma função que a sonda do porte roda, na mesma
       janela 1190×731 a DPR 2; o comparador cruza com o porte no mesmo run. */
    await cdp.esperar('mensagens montadas', `!!document.querySelector('#messages')`, Math.min(15000, timeoutMs)).catch(() => null);
    const semRolagem = await cdp.avaliar(`(${medirLarguraMensagensSemRolagem.toString()})(document, '#messages')`);
    validarMedicaoSemRolagem(semRolagem, 'fiel');
    writeFileSync(path.join(saida, `sem-rolagem-fiel-${tema}.json`), `${JSON.stringify(semRolagem)}\n`);
    console.log(`[fiel-linux] sem-rolagem antes do turno: transborda=${semRolagem.transborda} sh=${semRolagem.scrollHeight} ch=${semRolagem.clientHeight} barra=${semRolagem.barra} util=${semRolagem.larguraUtil} paddingRight=${semRolagem.paddingRight} inline=${JSON.stringify(semRolagem.inlinePaddingRight)} filhos=${semRolagem.filhos}`);
    let liquidou = false;
    for (let tentativa = 0; tentativa < 4 && !liquidou; tentativa += 1) {
      await cdp.esperar(`enviar valendo (tentativa ${tentativa + 1})`,
        `(() => { const b = document.querySelector('#send'); return b && !b.disabled; })()`, Math.min(20000, timeoutMs))
        .catch(() => console.log(`[fiel-linux] enviar ainda ocupado (tentativa ${tentativa + 1}); seguindo`));
      const envio = await cdp.avaliar(`(() => {
        const campo = document.querySelector('.composer-field') || document.querySelector('#composer-field');
        if (!campo) return 'sem composer';
        campo.focus();
        document.execCommand('selectAll', false, null);
        document.execCommand('insertText', false, ${JSON.stringify(PERGUNTA)});
        const btn = document.querySelector('#send');
        if (btn) { btn.click(); return 'clicou #send'; }
        campo.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true}));
        return 'Enter no composer';
      })()`);
      console.log(`[fiel-linux] envio mesa (tentativa ${tentativa + 1}): ${envio}`);
      liquidou = await cdp.esperar(`resposta da mesa (tentativa ${tentativa + 1})`,
        `document.body.innerText.includes(${JSON.stringify(MARCA_RESPOSTA)})`, Math.min(25000, timeoutMs))
        .then(() => true).catch(() => false);
    }
    if (!liquidou) {
      throw new Error(`capturar-153-tutormesa-linux: resposta da mesa não liquidou em 4 tentativas; esperado ${JSON.stringify(MARCA_RESPOSTA)} no DOM (fake/resposta do par).`);
    }
    await esperar(1500);
    /* Mesmo travamento do par: bolha na vista (render como não-última),
       rolagem ao fundo e hover real na última resposta (revela hora/copiar). */
    await cdp.avaliar(`document.querySelector('#messages .message.user')?.scrollIntoView({block: 'start'})`);
    await esperar(800);
    await cdp.avaliar(`document.querySelector('#messages')?.scrollTo(0, 1e9)`);
    await esperar(500);
    const centroResposta = await cdp.avaliar(`(() => {
      const respostas = [...document.querySelectorAll('#messages .message:not(.user)')];
      const r = respostas.at(-1)?.getBoundingClientRect();
      return r ? [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)] : null;
    })()`);
    if (!centroResposta) {
      throw new Error('capturar-153-tutormesa-linux: nenhuma resposta em #messages para o hover; esperado a última resposta do turno semeado.');
    }
    await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseMoved', x: centroResposta[0], y: centroResposta[1]});
    await esperar(600);
    const hover = await cdp.avaliar(`(() => {
      const ultima = [...document.querySelectorAll('#messages .message:not(.user)')].at(-1);
      const hora = ultima?.querySelector('.message-time');
      const copiar = ultima?.querySelector('.msg-copy');
      const bolha = document.querySelector('#messages .message.user');
      const lista = document.querySelector('#messages');
      return {
        horaOp: hora ? getComputedStyle(hora).opacity : null,
        copiarOp: copiar ? getComputedStyle(copiar).opacity : null,
        bolhaH: bolha ? Math.round(bolha.getBoundingClientRect().height) : -1,
        scrollTop: lista ? Math.round(lista.scrollTop) : -1,
      };
    })()`);

    /* Antes do despejo: o sync() da barra própria roda em rAF e pode gravar
       FALLBACK_RESERVE (138 px) antes de o windowControlsOverlay ficar
       visível; no Xvfb Linux a reserva real é 113 px (header-nav 775,
       header-actions x=797). Espera o overlay visível com rect válido e a
       reserva CSS igual à reserva real derivada de innerWidth e rect; se não
       vier, registra o estado em wco-fallback-fiel-<tema>.json e falha nomeado. */
    const esperaMsWco = Math.min(ESPERA_WCO_MS, timeoutMs);
    const esperaWco = await esperarWcoFiel(cdp, {esperaMs: esperaMsWco});
    if (!esperaWco.pronto) {
      const diagnostico = diagnosticoWcoFallback(tema, esperaWco.estado);
      console.log(`[fiel-linux] ${diagnostico.erro} ${JSON.stringify(diagnostico)}`);
      writeFileSync(path.join(saida, `wco-fallback-fiel-${tema}.json`), `${JSON.stringify(diagnostico, null, 2)}\n`);
      throw erroWcoFallback(tema, esperaWco.estado, esperaMsWco);
    }
    const wco = normalizarEstadoWco(esperaWco.estado);

    const fonteShim = readFileSync(path.join(RAIZ_PORT, 'casca-real', 'shim-boot.mjs'), 'utf8');
    const despejo = await cdp.avaliar(`(${extrairFonteDespejo(fonteShim)})()`);
    validarDespejoFiel(despejo);
    writeFileSync(path.join(saida, `fiel-mesa-${tema}.json`), `${JSON.stringify(despejo)}\n`);
    const brutoMedicao = await cdp.avaliar(`(${extrairFonteMedicaoPreMono(fonteShim)})()`);
    const medicao = {...brutoMedicao, wco};
    validarMedicaoFiel(medicao);
    writeFileSync(path.join(saida, `medicao-fiel-${tema}.json`), `${JSON.stringify(medicao, null, 2)}\n`);
    const resumo = resumirMedicaoFiel(medicao);

    /* Clique no copiar (como o par antes da foto); o estado "copiado" fica
       fora da região do markdown comparada, mas a sequência é a mesma. */
    const centroCopiar = await cdp.avaliar(`(() => {
      const r = [...document.querySelectorAll('#messages .message:not(.user)')].at(-1)?.querySelector('.msg-copy')?.getBoundingClientRect();
      return r ? [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)] : null;
    })()`);
    if (centroCopiar) {
      await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseMoved', x: centroCopiar[0], y: centroCopiar[1]});
      await esperar(300);
      await cdp.enviar('Input.dispatchMouseEvent', {type: 'mousePressed', x: centroCopiar[0], y: centroCopiar[1], button: 'left', clickCount: 1});
      await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseReleased', x: centroCopiar[0], y: centroCopiar[1], button: 'left', clickCount: 1});
    }
    await esperar(900);

    const captura = await cdp.enviar('Page.captureScreenshot', {format: 'png', fromSurface: true});
    if (!captura?.data) {
      throw new Error('capturar-153-tutormesa-linux: Page.captureScreenshot sem data; esperado PNG em base64 do viewport 1190×731 a DPR 2.');
    }
    const bytes = Buffer.from(captura.data, 'base64');
    const dimensoes = dimensoesPng(bytes);
    const esperado = {largura: LIMITES_FIEL_CONTEUDO.width * DPR_FIEL, altura: LIMITES_FIEL_CONTEUDO.height * DPR_FIEL};
    if (!dimensoes || dimensoes.largura !== esperado.largura || dimensoes.altura !== esperado.altura) {
      throw new Error(`capturar-153-tutormesa-linux: foto ${JSON.stringify(dimensoes)}; esperado ${esperado.largura}×${esperado.altura} (1190×731 CSS a DPR 2, sem barra nativa).`);
    }
    const comFaixa = preencherBarraTitulo(bytes, tema);
    const dimensoesComFaixa = dimensoesPng(comFaixa);
    if (!dimensoesComFaixa || dimensoesComFaixa.largura !== esperado.largura
      || dimensoesComFaixa.altura !== esperado.altura + PAD_TITULO_BARRA) {
      throw new Error(`capturar-153-tutormesa-linux: foto com faixa ${JSON.stringify(dimensoesComFaixa)}; esperado ${esperado.largura}×${esperado.altura + PAD_TITULO_BARRA} (conteúdo + faixa de 32 px CSS × DPR 2).`);
    }
    writeFileSync(path.join(saida, `fiel-mesa-${tema}.png`), comFaixa);
    console.log(`[fiel-linux] tema=${tema} locale=${despejo.locale} linhas=${despejo.linhas.length} `
      + `pre=${JSON.stringify(resumo.preRect)} linhaPre=${resumo.linhaPre} codePre=${resumo.codePreLinha} `
      + `linhasPre=${resumo.linhasPre} katex=${resumo.katex} wco=${JSON.stringify(wco)} hover=${JSON.stringify(hover)} `
      + `foto=${dimensoes.largura}×${dimensoes.altura}+faixa=${dimensoesComFaixa?.largura}×${dimensoesComFaixa?.altura}`);
  } catch (erro) {
    writeFileSync(path.join(saida, `fiel-app-${tema}.log`), logApp);
    throw erro;
  } finally {
    await encerrarArvoreDoFilho(filho);
  }
}

async function principal() {
  if (process.platform !== 'linux') {
    throw new Error(`capturar-153-tutormesa-linux: recebido plataforma=${JSON.stringify(process.platform)}; esperado linux com X11/Xvfb (a fiel 1.5.3 do Linux é medida no CI).`);
  }
  if (!process.env.DISPLAY) {
    throw new Error('capturar-153-tutormesa-linux: recebido DISPLAY ausente; esperado o DISPLAY do Xvfb (a janela da fiel é dirigida por CDP).');
  }
  const opcoes = lerArgumentosFielLinux(process.argv.slice(2));
  await medirFielLinux(opcoes);
}

const executadoDireto = Boolean(process.argv[1])
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executadoDireto) {
  principal().catch((erro) => {
    console.error(`capturar-153-tutormesa-linux ERRO ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  });
}
