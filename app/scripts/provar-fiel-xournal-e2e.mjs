// @ts-check
/* Prova LOCAL (Mac) do fluxo Conferir na FIEL 1.5.3: o mesmo estado do
   porte (Xournal++ real isolado com `.xopp` sintético + `<user-data-dir>`
   temporário, HOME/XDG/TMPDIR temporários), dirigido por CDP. O caminho
   real da fiel lista pelo helper `visual-check/windows` irmão do ref153
   (`desk/src/boot-host.mts:236`) e captura a janela com `screencapture -l`
   (`desk/main.cjs:395`); a fixture de captura foi removida deste roteiro.
   Uso: node scripts/provar-fiel-xournal-e2e.mjs \
     (--copia <pasta xdg da fiel> | --so-captura) --saida <dir> \
     [--tema claro|escuro] [--base <dir>] [--modelo <provider/id>]
   --copia (fluxo completo, fora do CI): connect → modelo grátis custo-zero
   com imagem no catálogo → settings → clique no #check real (host de
   captura da fiel → bandeja) → pergunta no composer → Enviar → resposta
   com o token que só existe na imagem.
   --so-captura (sem credencial): recusa --copia/--modelo, não lê login
   nem sobe OpenCode; para na prova do #check habilitado e do chip
   `xournal.png` da janela do Xournal++ isolado (helper real). */
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada,
  exigirMateriaSintetica, encerrarOpencodeServeDaBaseSincrono, exigirSemServeSobrevivente,
  registrarRaizDaProva,
} from './isolamento-captura.mjs';
import {
  encerrarXournalDaProva, esperarJanela, fotografarJanela, gerarXoppSintetico,
  lancarXournalIsolado, sanitizarTextoProva,
} from './xournal-sintetico.mjs';
import {modeloGratisDaCopia} from './modelo-gratis-ao-vivo.mjs';

const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const REF_DESK = process.env.SUMMA153_REF_DESK || 'ref153';
const BINARIO_ELECTRON = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const CURSO = 'Estudo (B.1)';
const PERGUNTA = 'O que está escrito na imagem anexada? Transcreva exatamente o texto visível, sem inventar nada.';

const argv = process.argv.slice(2);
const soCaptura = argv.includes('--so-captura');
/** @param {string} nome @returns {string} */
const valor = (nome) => (argv.includes(nome) ? argv[argv.indexOf(nome) + 1] : '');
const copia = valor('--copia');
const saida = valor('--saida');
const tema = valor('--tema') === 'escuro' ? 'escuro' : 'claro';
const modeloPedido = valor('--modelo');
const USO = 'uso: (--copia <pasta xdg> | --so-captura) --saida <dir> [--tema claro|escuro] [--base <dir>] [--modelo <provider/id>]';
if (!saida || (!soCaptura && !copia)) throw new Error(USO);
if (soCaptura && copia) throw new Error(`--so-captura não aceita --copia (prova sem credencial); ${USO}`);
if (soCaptura && modeloPedido) throw new Error(`--so-captura não aceita --modelo (prova sem credencial); ${USO}`);
if (!existsSync(BINARIO_ELECTRON)) throw new Error(`Electron da fiel não achado em ${BINARIO_ELECTRON}`);
const HELPER_FIEL = path.resolve(REF_DESK, '..', 'visual-check', 'windows');
if (soCaptura && !existsSync(HELPER_FIEL)) {
  throw new Error(`helper real ausente em ${HELPER_FIEL}; monte o ref153 com scripts/preparar-fiel-cdp.mjs antes da prova`);
}
mkdirSync(saida, {recursive: true});
const base = valor('--base') || path.join(saida, `iso-fiel-${tema}-${Date.now()}`);
const iso = criarBaseIsolada('xournal-e2e-fiel', base);
const xdgDataCopia = copia ? path.join(copia, 'xdg-data') : '';
const xdgConfigCopia = copia ? path.join(copia, 'xdg-config') : '';
if (copia) {
  registrarRaizDaProva(iso, xdgDataCopia);
  registrarRaizDaProva(iso, xdgConfigCopia);
}
const RUNTIME = path.join(iso.base, 'runtime153');
const raizesDaProva = () => [iso.base, iso.homeIso, RUNTIME, ...(copia ? [xdgDataCopia, xdgConfigCopia] : [])];
const BINARIO_OPENCODE_REAL = path.join(process.env.HOME || '', '.opencode/bin/opencode');
if (!soCaptura && !existsSync(BINARIO_OPENCODE_REAL)) throw new Error(`OpenCode real não achado em ${BINARIO_OPENCODE_REAL}`);
/** Linhas do resumo sanitizado da prova (sem caminho da casa real). */
const resumo = [];
/** @param {string} linha */
function registrarResumo(linha) {
  resumo.push(linha);
  console.log(sanitizarTextoProva(linha));
}
function semearRuntime() {
  const pastaCurso = path.join(RUNTIME, 'Estudo (B.1)');
  mkdirSync(path.join(RUNTIME, 'config'), {recursive: true});
  mkdirSync(pastaCurso, {recursive: true});
  mkdirSync(path.join(RUNTIME, 'home'), {recursive: true});
  mkdirSync(path.join(RUNTIME, 'tmp'), {recursive: true});
  /* Sem PDF na semente (como no porte): o sintético de 1000 páginas
     deixava o renderer da fiel ocupado preparando o anexo no boot
     ("Chamando o tutor" sem fim, medido na 1ª corrida da retomada). */
  const paineis = [{label: 'Formulário & apoio', toggle: 'Formulário'}];
  const cursoId = 'curso-estudo-b1';
  const config = {
    vaultPath: RUNTIME, opencodePath: soCaptura ? '' : BINARIO_OPENCODE_REAL,
    courses: [{
      id: cursoId, name: CURSO, path: pastaCurso, folder: pastaCurso, workspaceId: cursoId,
      live: {structure: [{id: 'leitura-1', label: 'Enunciado', type: 'pdf'}]},
    }],
    desk: {panels: {[cursoId]: paineis}},
  };
  writeFileSync(path.join(RUNTIME, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
  const conversations = createRequire(path.join(REF_DESK, 'package.json'))('./src/agents/conversations.cjs');
  const sessao = conversations.createNativeConversation({runtime: RUNTIME, courseId: cursoId, engine: 'opencode'});
  const desk = {
    courseId: cursoId, session: sessao,
    courseStates: {[cursoId]: {session: sessao, sessions: [{path: sessao}]}},
    theme: tema === 'escuro' ? 'dark' : 'light',
    uiLanguage: 'pt-BR',
    state: {releaseNotesSeen: '1.5.3'},
    /* sem pdfs na semente (ver semearRuntime) */
  };
  writeFileSync(path.join(RUNTIME, 'desk.json'), `${JSON.stringify(desk, null, 2)}\n`);
}
semearRuntime();
/* Sem fixture de captura: o caminho real da fiel lista pelo helper
   `visual-check/windows` irmão do ref153 (`desk/src/boot-host.mts:236`)
   e fotografa a janela com `screencapture -l` (`desk/main.cjs:395`).
   No modo sem credencial o PATH também fica restrito (nada do
   `~/.opencode` real) e XDG/HOME são os da base isolada, não a cópia
   do login. */
/** @type {Record<string, string>} */
const extraAmbiente = {
  LEARNING_DESK_RUNTIME: RUNTIME,
  LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8',
  OPENCODE_DISABLE_AUTOUPDATE: '1', SUMMA_NATIVO_TUTOR_FAKE: '0',
};
if (soCaptura) extraAmbiente.PATH = '/usr/bin:/bin:/usr/sbin:/sbin';
else extraAmbiente.LEARNING_DESK_OPENCODE = BINARIO_OPENCODE_REAL;
const ambiente = ambienteIsolado(iso, extraAmbiente);
if (!soCaptura) {
  ambiente.XDG_DATA_HOME = xdgDataCopia;
  ambiente.XDG_CONFIG_HOME = xdgConfigCopia;
}
for (const k of Object.keys(ambiente)) {
  if (/^(OPENAI_API_KEY|OPENCODE_(API_KEY|CONFIG|CONFIG_DIR|CONFIG_CONTENT|MODELS_PATH|MODELS_URL|SERVER_PASSWORD|PASSWORD)|SUMMA_NATIVO_FAKE_OPENCODE)$/i.test(k)) delete ambiente[k];
}

/** Cliente CDP mínimo (padrão provar-fiel-opencode-real-copia). */
class ClienteCdp {
  /** @param {string} url ws do alvo */
  constructor(url) {
    this.ws = new WebSocket(url);
    this.sequencia = 0;
    /** @type {Map<number, {resolve: (v: any) => void, reject: (e: Error) => void}>} */
    this.pendentes = new Map();
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pendentes.has(msg.id)) {
        const pendente = this.pendentes.get(msg.id);
        this.pendentes.delete(msg.id);
        if (msg.error) pendente.reject(new Error(`CDP ${msg.error.message}`));
        else pendente.resolve(msg.result);
      }
    });
  }
  /** @returns {Promise<void>} */
  conectar() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(), {once: true});
      this.ws.addEventListener('error', () => reject(new Error('CDP: websocket falhou ao abrir')));
    });
  }
  /**
   * @param {string} metodo @param {Record<string, unknown>} [params]
   * @param {number} [timeoutMs]
   * @returns {Promise<any>}
   */
  enviar(metodo, params = {}, timeoutMs = 60000) {
    const id = ++this.sequencia;
    const promessa = new Promise((resolve, reject) => {
      this.pendentes.set(id, {resolve, reject});
      setTimeout(() => {
        if (this.pendentes.delete(id)) reject(new Error(`CDP ${metodo} sem resposta em ${Math.round(timeoutMs / 1000)} s`));
      }, timeoutMs).unref?.();
    });
    this.ws.send(JSON.stringify({id, method: metodo, params}));
    return promessa;
  }
  /**
   * @param {string} expressao @param {number} [timeoutMs]
   * @returns {Promise<any>}
   */
  async avaliar(expressao, timeoutMs = 60000) {
    const resultado = await this.enviar('Runtime.evaluate', {expression: expressao, returnByValue: true, awaitPromise: true}, timeoutMs);
    if (resultado?.exceptionDetails) throw new Error(`CDP avaliar: ${resultado.exceptionDetails.text || JSON.stringify(resultado.exceptionDetails)}`);
    return resultado?.result?.value;
  }
  /**
   * @param {string} nome @param {string} expressao @param {number} [timeoutMs]
   * @returns {Promise<any>}
   */
  async esperar(nome, expressao, timeoutMs = 120000) {
    const limite = Date.now() + timeoutMs;
    for (;;) {
      try { const v = await this.avaliar(expressao); if (v) return v; } catch { /* alvo subindo */ }
      if (Date.now() > limite) throw new Error(`CDP: tempo esgotado esperando ${nome}`);
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  fechar() { try { this.ws.close(); } catch { /* já fechou */ } }
  /**
   * Foto do viewport via CDP (padrão b11f6): o `janela.swift` nem
   * sempre enxerga a janela on-screen do Electron nesta máquina.
   * @param {string} destino PNG @returns {Promise<void>}
   */
  async fotografarViewport(destino) {
    const captura = await this.enviar('Page.captureScreenshot', {format: 'png', fromSurface: true}, 60000);
    if (!captura?.data) throw new Error('Page.captureScreenshot sem dados');
    writeFileSync(destino, Buffer.from(captura.data, 'base64'));
    console.log(`foto: ${destino}`);
  }
}

/**
 * Dispensa o modal de novidades em laço até sumir: um clique único
 * antes de ele montar (ou durante a animação) não fechava, e o modal
 * segurava o boot do tutor ("Chamando o tutor", medido na retomada).
 * @param {ClienteCdp} cdp
 */
async function dispensarNovidades(cdp) {
  for (let tentativa = 0; tentativa < 40; tentativa++) {
    const estado = await cdp.avaliar(`(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Entendi');
      if (!b || !b.offsetParent) return 'ausente';
      b.click();
      return 'clicado';
    })()`).catch(() => 'erro');
    if (estado === 'ausente') return;
    const sumiu = await cdp.esperar('modal de novidades fechado',
      `![...document.querySelectorAll('button')].some((x) => x.textContent.trim() === 'Entendi' && x.offsetParent)`, 3000)
      .then(() => true).catch(() => false);
    if (sumiu) return;
  }
  registrarResumo('modal de novidades: Entendi clicado em laço sem sumir (segue mesmo assim)');
}

/**
 * Sobe a fiel na base e devolve o cliente CDP já com a matéria conferida.
 * @returns {Promise<{filho: import('node:child_process').ChildProcess, cdp: ClienteCdp}>}
 */
async function subir() {
  const filho = lancarAppIsolado(iso, BINARIO_ELECTRON,
    [REF_DESK, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR'],
    {cwd: REF_DESK, env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
  filhoFielLancado = filho;
  let devtools = '';
  filho.stderr?.on('data', (/** @type {Buffer} */ pedaco) => { devtools += String(pedaco); });
  filho.on('exit', (codigo, sinal) => {
    writeFileSync(path.join(saida, `fiel-${tema}.log`),
      sanitizarTextoProva(`codigo=${codigo} sinal=${sinal}\n${devtools.slice(-3000)}`));
  });
  const wsDevtools = await new Promise((resolve, reject) => {
    const limite = Date.now() + 180000;
    const sondar = setInterval(() => {
      const achado = /DevTools listening on (ws:\/\/\S+)/.exec(devtools);
      if (achado) { clearInterval(sondar); resolve(achado[1]); return; }
      if (Date.now() > limite) { clearInterval(sondar); reject(new Error(`CDP: DevTools não anunciou; stderr: ${devtools.slice(-400)}`)); }
    }, 300);
  });
  const baseHttp = wsDevtools.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');
  const alvoPrincipal = await (async () => {
    const limite = Date.now() + 180000;
    for (;;) {
      const lista = await fetch(`${baseHttp}/json/list`).then((r) => r.json()).catch(() => []);
      const achado = lista.find((/** @type {{type: string, title?: string}} */ t) => t.type === 'page' && /Summa/.test(t.title || ''));
      if (achado) return achado;
      if (Date.now() > limite) throw new Error('CDP: página principal não apareceu');
      await new Promise((r) => setTimeout(r, 500));
    }
  })();
  const cdp = new ClienteCdp(alvoPrincipal.webSocketDebuggerUrl);
  await cdp.conectar();
  await cdp.esperar('shell da fiel', `!!document.querySelector('#settings-dialog')`, 180000);
  const textoShell = String(await cdp.esperar('matéria sintética no cabeçalho',
    `document.body && document.body.textContent.includes(${JSON.stringify(CURSO)}) ? document.body.textContent : ''`, 120000));
  exigirMateriaSintetica(textoShell, CURSO);
  await dispensarNovidades(cdp);
  if (typeof filho.pid !== 'number') throw new Error('filho Electron sem pid');
  return {filho, cdp};
}
/**
 * @param {import('node:child_process').ChildProcess} filho @param {ClienteCdp} cdp
 */
async function derrubar(filho, cdp) {
  cdp.fechar();
  const raizes = raizesDaProva();
  encerrarOpencodeServeDaBaseSincrono(raizes);
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await new Promise((resolve) => {
    const limite = Date.now() + 10000;
    const sondar = setInterval(() => {
      if (filho.exitCode !== null || Date.now() > limite) { clearInterval(sondar); resolve(undefined); }
    }, 200);
  });
  if (filho.exitCode === null) filho.kill('SIGKILL');
  encerrarOpencodeServeDaBaseSincrono(raizes);
  exigirSemServeSobrevivente(raizes);
  registrarResumo('fechado: Electron encerrado e nenhum serve da base vivo');
}

/**
 * Escolhe o modelo grátis provado NA CÓPIA (custo zero + imagem via
 * `/api/model` do serve efêmero, antes de qualquer prompt) e aplica
 * via settings como a pessoa. O connect fresco da fiel tira o grátis
 * do Zen da lista (paridade com o porte), então a presença no
 * connect não é o portão — o portão é a prova direta na cópia.
 * @param {ClienteCdp} cdp
 * @param {Array<{idCompleto: string}>} provados
 * @returns {Promise<string>} id usado
 */
async function escolherModeloGratis(cdp, provados) {
  const idsProvados = new Set(provados.map((p) => p.idCompleto));
  for (const provado of provados) registrarResumo(`provado custoZero+imagem ${provado.idCompleto}`);
  const cadeia = [...new Set([modeloPedido, ...provados.map((p) => p.idCompleto)])]
    .filter((candidato) => idsProvados.has(candidato));
  const chat = await cdp.avaliar(`window.desk.connect()`, 240000).catch(() => null);
  registrarResumo(`connect: ${Array.isArray(chat?.models) ? chat.models.length : 0} modelos (fresco, sem o grátis do Zen como no porte)`);
  for (const candidato of cadeia) {
    const [provModelo, idModelo] = candidato.split('/', 2);
    try {
      await cdp.avaliar(`window.desk.settings({model: {provider: ${JSON.stringify(provModelo)}, id: ${JSON.stringify(idModelo)}}})`, 120000);
      registrarResumo(`settings aceitou: ${candidato}`);
      return candidato;
    } catch (erro) {
      registrarResumo(`settings recusou ${candidato}: ${erro instanceof Error ? erro.message.slice(0, 200) : String(erro)}`);
    }
  }
  throw new Error(`settings recusou todos os modelos grátis provados: ${cadeia.join(', ')}`);
}

let atual;
/** Filho lançado pelo subir() mesmo quando o CDP falha no meio (sem isso o Electron vaza e segura a instância única). */
let filhoFielLancado;
let filhoXournal;
let sucesso = false;
try {
  const arquivoXopp = gerarXoppSintetico(path.join(iso.base, 'caderno', 'caderno-sintetico.xopp'));
  filhoXournal = lancarXournalIsolado(iso, arquivoXopp);
  registrarResumo(`xournal isolado pid=${filhoXournal.pid}`);
  await esperarJanela(/** @type {number} */ (filhoXournal.pid));
  const fotoXournal = path.join(saida, `fiel-${tema}-xournal.png`);
  await fotografarJanela(/** @type {number} */ (filhoXournal.pid), fotoXournal);
  registrarResumo(`helper real ${HELPER_FIEL} presente=${existsSync(HELPER_FIEL) ? 'sim' : 'NÃO'} (sem fixture de captura)`);

  /* Portão de custo zero + imagem antes de qualquer prompt: escolha
     ao vivo na cópia pelo módulo único, que aborta nomeado sem grátis
     com imagem (o filtro vivia duplicado aqui). O modo --so-captura
     não lê a cópia nem sobe OpenCode. */
  /** @type {Array<{idCompleto: string}>} */
  let provados = [];
  if (!soCaptura) {
    ({candidatos: provados} = await modeloGratisDaCopia(copia, {imagem: true}));
    if (modeloPedido && !provados.some((p) => p.idCompleto === modeloPedido)) {
      throw new Error(`modelo ${modeloPedido} não é grátis custo-zero com imagem em /api/model da cópia; provados: ${provados.map((p) => p.idCompleto).join(', ')}`);
    }
  }
  atual = await subir();
  await atual.cdp.fotografarViewport(path.join(saida, `fiel-${tema}-inicial.png`));
  let modeloUsado = '';
  if (!soCaptura) {
    modeloUsado = await escolherModeloGratis(atual.cdp, provados);
  }
  /* Clique no botão REAL do Conferir: espera habilitar (busy do boot
     desabilita o botão no renderer fiel também — medido na 1ª corrida
     da retomada, igual ao porte) e registra o motivo pelo title. */
  await dispensarNovidades(atual.cdp);
  const tituloCheck = await atual.cdp.esperar('botão Conferir habilitado', `(() => {
    const b = document.querySelector('#check');
    return b && !b.disabled ? (b.title || 'habilitado') : '';
  })()`, soCaptura ? 180000 : 420000).catch(() => '(não habilitou)');
  registrarResumo(`#check antes do clique: ${String(tituloCheck).slice(0, 160)}`);
  const clique = await atual.cdp.avaliar(`(() => {
    const b = document.querySelector('#check');
    if (!b) return 'sem #check';
    if (b.disabled) return '#check desabilitado';
    b.click();
    return 'clicado';
  })()`);
  if (clique !== 'clicado') throw new Error(`clique no Conferir falhou: ${clique}`);
  const chip = await atual.cdp.esperar('chip da captura na bandeja', `(() => {
    const caixa = document.querySelector('#attachments');
    if (!caixa || caixa.hidden) return '';
    const achou = (caixa.textContent || '').includes('xournal.png')
      || [...caixa.querySelectorAll('img')].some((i) => (i.alt || '').includes('xournal.png'));
    return achou ? (caixa.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 200) : '';
  })()`, 90000);
  registrarResumo(`chip visivel=${String(chip).trim() ? 'sim' : 'NÃO'} texto=${JSON.stringify(String(chip).trim())}`);
  await atual.cdp.fotografarViewport(path.join(saida, `fiel-${tema}-chip.png`));
  if (!soCaptura) {
    /* Pergunta no composer e Enviar pela UI. */
    const envio = await atual.cdp.avaliar(`(() => {
      const f = document.querySelector('#composer-field');
      if (!f) return 'sem #composer-field';
      f.focus(); f.value = ${JSON.stringify(PERGUNTA)};
      f.dispatchEvent(new Event('input', {bubbles: true}));
      const b = document.querySelector('#send');
      if (!b) return 'sem #send';
      if (b.disabled) return '#send desabilitado';
      b.click();
      return 'ok';
    })()`);
    if (envio !== 'ok') throw new Error(`envio pela UI falhou: ${envio}`);
    registrarResumo(`prompt enviado ao modelo grátis ${modeloUsado}`);
    const respondeu = await atual.cdp.esperar('resposta final com o token',
      `(() => {
        const parar = document.querySelector('#stop');
        if (parar && !parar.hidden) return '';
        const texto = [...document.querySelectorAll('#messages article.message.assistant .body')]
          .map((el) => (el.textContent || '').replace(/\\s+/g, ' ').trim()).filter(Boolean).join(' | ');
        return /7429/.test(texto) ? texto : '';
      })()`, 360000)
      .then(() => true).catch(() => false);
    const trecho = String(await atual.cdp.avaliar(
      `[...document.querySelectorAll('#messages article.message.assistant .body')].map((el) => (el.textContent || '').replace(/\\s+/g, ' ').trim()).filter(Boolean).join(' | ').slice(-300)`).catch(() => ''));
    registrarResumo(`resposta-com-token=${respondeu ? 'sim' : 'NÃO'} trecho=${JSON.stringify(trecho)}`);
    await atual.cdp.fotografarViewport(path.join(saida, `fiel-${tema}-resposta.png`));
    if (!respondeu) throw new Error('modelo respondeu sem o token da imagem');
  } else {
    registrarResumo(`modo --so-captura (${tema}): sem --copia/connect/settings/prompt; chip xournal.png e #check habilitado provados`);
  }
  sucesso = true;
  registrarResumo('[provar-fiel-xournal-e2e] fim sem erro');
} finally {
  writeFileSync(path.join(saida, `fiel-${tema}-resumo.txt`), sanitizarTextoProva(`${resumo.join('\n')}\n`));
  if (atual) {
    try { await derrubar(atual.filho, atual.cdp); } catch (erro) {
      registrarResumo(`AVISO limpeza fiel: ${erro instanceof Error ? erro.message : String(erro)}`);
      process.exitCode = 1;
      try { atual.filho.kill('SIGKILL'); } catch { /* já saiu */ }
    }
  }
  if (filhoFielLancado && filhoFielLancado !== atual?.filho && filhoFielLancado.exitCode === null) {
    try { filhoFielLancado.kill('SIGKILL'); } catch { /* já saiu */ }
  }
  const raizes = raizesDaProva();
  try { encerrarOpencodeServeDaBaseSincrono(raizes); } catch { /* limpeza final */ }
  if (filhoXournal) await encerrarXournalDaProva(filhoXournal);
  if (!sucesso) process.exitCode = 1;
}
