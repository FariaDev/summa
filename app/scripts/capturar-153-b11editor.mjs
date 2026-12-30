// @ts-check
/* B.11 capturas editor (P0/P1/P2) — prova na FIEL 1.5.3 isolada
   (cópia ditto da tag em /tmp/summa-editor-captura/ref153 a partir de
   /tmp/summa-nativo-ref, runtime e HOME sintéticos próprios).
   Fluxo: boot virgem com o painel vazio (biblioteca da matéria sem
   PDF) → botão "Abrir" da folha vazia (onOpenFile → openFile) →
   diálogo nativo do Electron dirigido por teclado (⌘⇧G + caminho
   sintético + Enter) →
   anotar com tinta logo em seguida (arrasto, ⌘⇧N, digitação, Salvar)
   → SIGKILL → reabertura do mesmo runtime com a anotação na lista.
   O clique no seletor/item e o arrasto usam o canal de entrada real
   do Chromium (CDP Input), como na fatia seleção/tinta; o CDP também
   lê o DOM. Tamanho de janela semeado igual ao porte (1191×763).
   Uso: node scripts/capturar-153-b11editor.mjs claro|escuro
   EDITOR_DIAG=1 fotografa a janela logo após o clique no "Abrir"
   (diagnóstico do gesto, sai da pasta de capturas ao fim). */
import {spawn, spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {gerarPdfComOutline} from './gerar-pdf-outline-b11f15.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, registrarRaizDaProva} from './isolamento-captura.mjs';
import {calcularInicioArrastoSelecao, resolverFonteRef} from './par-telas/selecao-apoio.mjs';
import {semearRuntimeB11Editor} from './semente-estado-travado.mjs';

const RAIZ_PORT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11editor');
const BASE = '/tmp/summa-editor-captura';
const REF_DESK = resolverFonteRef(process.env.SUMMA153_REF_DESK, '/tmp/summa-editor-captura/ref153/desk');
const ELECTRON_BIN = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const FAKE = path.join(RAIZ_PORT, 'testes-fakes/fake-opencode.mjs');
const GESTOS = path.join(RAIZ_PORT, 'scripts/gestos.bin');
const ATIVAR_APP = path.join(RAIZ_PORT, 'scripts/ativar-app.swift');
const PORTA_CDP = 9347;
const ITEM_DESLOC_Y = Number(process.env.EDITOR_ITEM_DESLOC_Y || 25);
const DIAG = process.env.EDITOR_DIAG === '1';
const TEMA = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const APP_ROOT = path.join(BASE, `app-${TEMA}`);
const RUNTIME = path.join(APP_ROOT, 'runtime');
const HOME_PROVA = path.join(APP_ROOT, 'home');
/* Base comum (fix-isolamento): registra a raiz para o gancho de
   saída encerrar o `opencode serve` do banco desta prova. */
const iso = criarBaseIsolada('capturar-153-b11editor', APP_ROOT);
registrarRaizDaProva(iso, APP_ROOT);
/* PDF sintético FORA da pasta da matéria: abrir pelo diálogo neste
   caminho é o avulso do fluxo P0 (concessão no ato, sem biblioteca). */
const PDF_AULA = path.join(RUNTIME, 'avulso/livro-outline.pdf');
const OBSERVACAO = 'rever o teorema desta pagina';
const ORIGEM = '(livro-outline.pdf, p. 1)';

const esperar = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));
const resumo = (/** @type {unknown} */ valor) => JSON.stringify(valor)?.slice(0, 500);

function prepararCopia() {
  /* A cópia ditto + npm ci é passo explícito da fatia (ver RESULTADO):
     o tarball de leitura em /tmp/summa-nativo-ref nunca é executado. */
  if (!existsSync(ELECTRON_BIN)) {
    throw new Error(`cópia isolada da fiel sem Electron em ${ELECTRON_BIN}; ditto de /tmp/summa-nativo-ref e npm ci antes`);
  }
}

/* ---- CDP mínimo (só leitura de DOM + reserva de clique nomeada) ---- */

class Cdp {
  /** @param {string} wsUrl */
  constructor(wsUrl) {
    this.wsUrl = wsUrl; this.id = 0;
    /** @type {Map<number, {res: (v: any) => void, rej: (e: Error) => void}>} */ this.pendentes = new Map();
    this.socket = null;
  }

  async conectar() {
    this.socket = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.socket.onopen = resolve; this.socket.onerror = reject;
    });
    this.socket.onmessage = (evento) => {
      const msg = JSON.parse(String(evento.data));
      if (!msg.id || !this.pendentes.has(msg.id)) return;
      const pendente = this.pendentes.get(msg.id);
      this.pendentes.delete(msg.id);
      if (msg.error) pendente.rej(new Error(JSON.stringify(msg.error)));
      else pendente.res(msg.result);
    };
  }

  /** @param {string} metodo @param {any} params */
  async enviar(metodo, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pendentes.set(id, {res: resolve, rej: reject});
      this.socket.send(JSON.stringify({id, method: metodo, params}));
      setTimeout(() => {
        if (this.pendentes.delete(id)) reject(new Error(`CDP ${metodo} sem resposta`));
      }, 30000);
    });
  }

  /** @param {string} expressao */
  async avaliar(expressao) {
    const r = await this.enviar('Runtime.evaluate', {expression: expressao, returnByValue: true, awaitPromise: true});
    if (r?.exceptionDetails) throw new Error(r.exceptionDetails.text || 'exceção no CDP');
    return r?.result?.value;
  }

  fechar() { try { this.socket?.close(); } catch { /* já fechou */ } }
}

async function esperarAlvoCdp(/** @type {number} */ timeoutMs = 90000) {
  const fim = Date.now() + timeoutMs;
  while (Date.now() < fim) {
    try {
      const resposta = await fetch(`http://127.0.0.1:${PORTA_CDP}/json/list`);
      const alvos = await resposta.json();
      const pagina = alvos.find((a) => a.type === 'page' && a.webSocketDebuggerUrl);
      if (pagina) return pagina.webSocketDebuggerUrl;
    } catch { /* porta ainda não abriu */ }
    await esperar(800);
  }
  throw new Error('CDP da fiel isolada não abriu');
}

const EXPRESSAO_ESTADO = `(() => {
  const ret = (el) => { if (!el) return null; const r = el.getBoundingClientRect();
    return r.width > 0 ? {x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2),
      w: Math.round(r.width), h: Math.round(r.height)} : null; };
  const painel = [...document.querySelectorAll('.pdf-panel')]
    .find((p) => p.querySelector('.pdf-select')?.value?.includes('livro-outline.pdf'))
    || document.querySelector('.pdf-panel');
  const spans = [...(painel?.querySelectorAll('.pdf-page .textLayer span') ?? [])]
    .filter((s) => s.getBoundingClientRect().width > 0);
  let linha = null;
  if (spans.length) {
    const r0 = spans[0].getBoundingClientRect();
    const uniao = spans.filter((s) => Math.abs(s.getBoundingClientRect().y - r0.y) < 4)
      .reduce((acc, s) => { const r = s.getBoundingClientRect();
        return {left: Math.min(acc.left, r.left), top: Math.min(acc.top, r.top),
          right: Math.max(acc.right, r.right), bottom: Math.max(acc.bottom, r.bottom)}; },
        {left: r0.left, top: r0.top, right: r0.right, bottom: r0.bottom});
    linha = {x: Math.round((uniao.left + uniao.right) / 2), y: Math.round((uniao.top + uniao.bottom) / 2),
      w: Math.round(uniao.right - uniao.left), h: Math.round(uniao.bottom - uniao.top)};
  }
  const botao = document.querySelector('#quote-btn');
  const dialogo = document.querySelector('#study-notes-dialog');
  const seletorEl = painel?.querySelector('.pdf-select');
  const abrirEl = [...(painel?.querySelectorAll('button') ?? [])]
    .find((b) => (b.textContent || '').trim() === 'Abrir');
  return {
    abrirBtn: ret(abrirEl),
    seletor: ret(seletorEl),
    seletorValor: seletorEl?.value || '',
    seletorOpcoes: [...(seletorEl?.options ?? [])]
      .map((o) => o.value + '=' + (o.textContent || '').trim()),
    canvas: !!painel?.querySelector('.pdf-page canvas'),
    foco: document.hasFocus() ? (document.activeElement?.tagName || '?') : 'sem-foco-window',
    zoom: painel?.querySelector('.zoom-label')?.textContent?.trim() || '',
    innerW: window.innerWidth, innerH: window.innerHeight, linha,
    botao: botao && !botao.hidden ? ret(botao) : null,
    selecao: String(window.getSelection()?.toString() || '').replace(/\\s+/g, ' ').trim().slice(0, 160),
    draft: document.getElementById('composer-field')?.value || '',
    enviar: ret(document.querySelector('#send')),
    bolhas: [...document.querySelectorAll('#messages .message.user')]
      .map((b) => (b.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 200)),
    dialogoAberto: !!dialogo?.open,
    dialogoQuote: document.querySelector('#study-note-quote')?.value || '',
    notaValor: document.querySelector('#study-note-note')?.value || '',
    notaRect: ret(document.querySelector('#study-note-note')),
    salvarRect: ret(document.querySelector('#study-note-save')),
    usarRect: ret(document.querySelector('#study-note-use-selection')),
    itens: [...document.querySelectorAll('#study-notes-list .study-note-card')]
      .map((c) => (c.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 250)),
  };
})()`;

function lancarFiel() {
  const env = ambienteIsolado(iso, {
    LEARNING_DESK_RUNTIME: RUNTIME,
    LEARNING_DESK_DIR: REF_DESK,
    LEARNING_DESK_OPENCODE: FAKE,
    SUMMA_NATIVO_RUNTIME: RUNTIME,
    SUMMA_NATIVO_FAKE_OPENCODE: FAKE,
    SUMMA_NATIVO_TUTOR_FAKE: '1',
    FAKE_OPENCODE_LOG: path.join(RUNTIME, 'fake-serve.jsonl'),
    SUMMA_DESK_SUPPRESS_FIRST_RUN: '1',
  });
  /* Recaptura B.11: o idioma virgem da fiel vem do locale do sistema
     (en nesta máquina) e o do porte é pt-BR por default — o par saía
     com seed de idioma diferente dos dois lados. --lang=pt-BR alinha
     a semente fiel à do porte (só harness; o produto não muda). */
  const filho = lancarAppIsolado(iso, ELECTRON_BIN, [REF_DESK, ...argumentosElectronIsolados(iso), '--lang=pt-BR', `--remote-debugging-port=${PORTA_CDP}`, '-AppleShowScrollBars', 'WhenScrolling'], {
    detached: true, env, stdio: ['ignore', 'pipe', 'pipe'],
  });
  filho.stdout.on('data', (d) => process.stdout.write(`[153] ${d}`));
  filho.stderr.on('data', (d) => process.stdout.write(`[153!] ${d}`));
  filho.on('exit', (codigo, sinal) => console.log(`[153] saiu codigo=${codigo} sinal=${sinal}`));
  return filho;
}

async function derrubar(/** @type {any} */ filho, /** @type {boolean} */ sigkill = false) {
  try { process.kill(-filho.pid, sigkill ? 'SIGKILL' : 'SIGTERM'); }
  catch { try { filho.kill(sigkill ? 'SIGKILL' : 'SIGTERM'); } catch { /* já saiu */ } }
  await esperar(sigkill ? 1200 : 2500);
  const r = spawnSync('/usr/bin/pgrep', ['-P', String(filho.pid)], {encoding: 'utf8'});
  for (const pid of (r.stdout || '').split('\n').map(Number).filter((n) => n > 0)) {
    try { process.kill(pid, 'SIGKILL'); } catch { /* já saiu */ }
  }
  try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
}

/** @param {number} pid @param {any[]} args */
function gestos(pid, args) {
  const r = spawnSync(GESTOS, [String(pid), ...args.map(String)], {encoding: 'utf8', timeout: 20000});
  if (r.status !== 0) throw new Error(`gestos ${args.join(' ')} falhou: ${r.stderr || r.stdout}`);
}

function janelaInfo(/** @type {number} */ pid) {
  /* CGWindowList via gestos (sem AppleEvents: negado ao pai desta prova). */
  const r = spawnSync(GESTOS, [String(pid), 'janela'], {encoding: 'utf8', timeout: 15000});
  const nums = (r.stdout || '').trim().split(/\s+/).map(Number);
  if (r.status !== 0 || nums.length !== 5 || !nums.every(Number.isFinite)) {
    throw new Error(`janela do pid ${pid} falhou: ${r.stdout} ${r.stderr || ''}`);
  }
  return {id: nums[0], x: nums[1], y: nums[2], w: nums[3], h: nums[4]};
}

function janelaGeo(/** @type {number} */ pid) {
  const info = janelaInfo(pid);
  return {x: info.x, y: info.y, w: info.w, h: info.h};
}

function fotografar(/** @type {number} */ pid, /** @type {string} */ nome) {
  /* Fatia curta: ativa o app antes da foto — janela oculta atrás de
     outras sai preta no screencapture (no porte WKWebView nem pinta). */
  try { spawnSync('swift', [ATIVAR_APP, String(pid)], {encoding: 'utf8', timeout: 30000}); } catch { /* helper indisponível */ }
  const info = janelaInfo(pid);
  const destino = path.join(CAPTURAS, nome);
  const r = spawnSync('/usr/sbin/screencapture', [`-l${info.id}`, '-o', destino], {encoding: 'utf8', timeout: 20000});
  if (r.status !== 0 || !existsSync(destino)) throw new Error(`screencapture ${nome} falhou: ${r.stderr || ''}`);
  console.log(`CAPTURA ${nome} (${info.w}x${info.h})`);
  return destino;
}

/** @param {any} ponto @param {number} innerW @param {number} innerH @param {number} pid */
function fracaoDe(ponto, innerW, innerH, pid) {
  const geo = janelaGeo(pid);
  const deslocY = geo.h - innerH;
  return {fx: (geo.x + ponto.x) / geo.w, fy: (geo.y + deslocY + ponto.y) / geo.h};
}

function clicarPonto(/** @type {number} */ pid, /** @type {any} */ ponto, /** @type {number} */ innerW, /** @type {number} */ innerH) {
  const {fx, fy} = fracaoDe(ponto, innerW, innerH, pid);
  gestos(pid, ['activate']);
  gestos(pid, ['drag', fx.toFixed(4), fy.toFixed(4), fx.toFixed(4), fy.toFixed(4), 'wait', '300']);
}

function arrastarSelecao(/** @type {number} */ pid, /** @type {any} */ linha, /** @type {number} */ innerW, /** @type {number} */ innerH) {
  const inicio = fracaoDe({x: calcularInicioArrastoSelecao(linha), y: linha.y}, innerW, innerH, pid);
  const fim = fracaoDe({x: linha.x + Math.round(linha.w * 0.48), y: linha.y}, innerW, innerH, pid);
  gestos(pid, ['activate']);
  gestos(pid, ['dragativado', inicio.fx.toFixed(4), inicio.fy.toFixed(4), fim.fx.toFixed(4), fim.fy.toFixed(4)]);
}

const vereditos = {aberta: false, tinta: false, reaberta: false};

/** Ponto CSS (viewport) → ponto absoluto de tela para o clickabs do
    gestos (a janela do harness é a do pid; o título desloca em Y). */
function pontoAbsoluto(/** @type {number} */ pid, /** @type {any} */ ponto, /** @type {number} */ innerH) {
  const geo = janelaGeo(pid);
  return {x: geo.x + ponto.x, y: geo.y + (geo.h - innerH) + ponto.y};
}

function clicarAbsoluto(/** @type {number} */ pid, /** @type {any} */ ponto, /** @type {number} */ innerH) {
  const abs = pontoAbsoluto(pid, ponto, innerH);
  gestos(pid, ['activate']);
  gestos(pid, ['clickabs', String(abs.x), String(abs.y)]);
}

/** Foto diagnóstica só em /tmp: o painel nativo lembra a última pasta
    do sistema (Downloads real nesta máquina) — nunca vai ao repo. */
function fotografarTmp(/** @type {number} */ pid, /** @type {string} */ nome) {
  const info = janelaInfo(pid);
  const destino = path.join(BASE, nome);
  spawnSync('/usr/sbin/screencapture', [`-l${info.id}`, '-o', destino], {encoding: 'utf8', timeout: 20000});
  console.log(`DIAG ${destino}`);
}

/* Janelas do pid via scripts/janelas.swift (bounds de TODAS as
   janelas: o painel do NSOpenPanel e a folha "Go to:" são janelas
   próprias com origem distinta da principal — coordenada de clique
   sai dos bounds delas, receita da fatia 7). */
function listarJanelasPid(/** @type {number} */ pid) {
  const fonte = path.join(RAIZ_PORT, 'scripts/janelas.swift');
  const r = spawnSync('swift', [fonte, String(pid)], {encoding: 'utf8', timeout: 45000});
  if (r.status !== 0) return [];
  return String(r.stdout || '').split('\n').map((l) => l.trim()).filter(Boolean)
    .map((linha) => {
      const [numero, limites] = linha.split(/\s+/);
      const [x, y, largura, altura] = limites.split(',').map(Number);
      return {numero: Number(numero), x, y, largura, altura};
    }).filter((j) => Number.isFinite(j.numero) && j.numero > 0);
}

/** Foto da tela inteira só em /tmp: o painel lembra a pasta do sistema
    (real do usuário) até navegar — nunca vai ao repo. */
function fotografarTelaTmp(/** @type {string} */ nome) {
  const destino = path.join(BASE, nome);
  spawnSync('/usr/sbin/screencapture', ['-x', '-o', destino], {encoding: 'utf8', timeout: 30000});
  console.log(`DIAG-TELA ${destino}`);
  return destino;
}

/** Centro em pontos da pílula destacada da folha "Go to:" na foto da
    tela (scripts/achar-pilula.swift), ou null. A região é só o topo da
    folha (campo + completion, ~170pt): os bounds incluem área
    invisível e, no tema escuro, a janela principal atrás tem faixas
    escuras mais fortes que a pílula (medido: falsa em dy≈410). */
function acharPilulaFoto(/** @type {string} */ foto, /** @type {any} */ folha) {
  const fonte = path.join(RAIZ_PORT, 'scripts/achar-pilula.swift');
  const r = spawnSync('swift', [fonte, foto, String(folha.x), String(folha.y),
    String(folha.x + folha.largura), String(folha.y + 170), '2'],
    {encoding: 'utf8', timeout: 60000});
  if (r.status !== 0) return null;
  const [x, y] = String(r.stdout || '').trim().split(/\s+/).map(Number);
  return Number.isFinite(x) && Number.isFinite(y) && x > 0 && y > 0 ? {x, y} : null;
}

/** Abre o sintético pelo diálogo nativo da fiel, com retentativas.
    Receita da fatia 7 (capturar-153-b11f7.mjs, lições das corridas
    1-6): foco no rodapé do painel → ⌘⇧G → caminho colado com ⌘V
    (type unicode não chega a campo nativo) → clique duplo na pílula
    do destino mirada por pixels (Enter sozinho no campo não confirma
    a folha) → reserva Seta+Enter → clique no segmento final em
    negrito à direita do centro da pílula com remira por foto →
    clique no Abrir do painel, habilitado após a navegação. */
async function abrirPeloDialogo(/** @type {SessaoFiel} */ sessao) {
  const pid = sessao.pid;
  for (let tentativa = 1; tentativa <= 3; tentativa += 1) {
    const vazia = await sessao.estado();
    if (!vazia.abrirBtn) throw new Error('botão Abrir sumiu antes da abertura pelo diálogo');
    clicarAbsoluto(pid, vazia.abrirBtn, vazia.innerH);
    /* Espera o painel aparecer como janela própria do pid. */
    let dialogo = null;
    let principal = null;
    for (let i = 0; i < 40 && !dialogo; i += 1) {
      const janelas = listarJanelasPid(pid);
      principal = janelas[0] || null;
      dialogo = janelas.find((j) => principal && j.numero !== principal.numero) || null;
      if (!dialogo) await esperar(600);
    }
    if (!dialogo || !principal) throw new Error('painel nativo não apareceu como janela do pid');
    if (DIAG) fotografarTmp(pid, `diag-dialogo-${TEMA}.png`);
    const aindaAberto = () => listarJanelasPid(pid).some((j) => j.numero === dialogo.numero);
    const folhaAberta = () => {
      const extra = listarJanelasPid(pid)
        .filter((j) => j.numero !== dialogo.numero && j.numero !== principal.numero);
      return extra[0] || null;
    };
    /* A pílula da completion nasce logo abaixo do campo (~55 pt do topo
       da folha, medido na corrida clara válida). Detector sem essa
       trava mira faixa escura de OUTRA janela sobreposta (outro agente
       em GUI no mesmo Mac): dy grande = pílula falsa, recolocar. */
    const pilulaValida = (/** @type {any} */ p, /** @type {any} */ folha) =>
      Boolean(p && folha && p.y - folha.y >= -40 && p.y - folha.y < 160);
    const pontoFoco = {x: Math.round(dialogo.x + 400), y: Math.round(dialogo.y + dialogo.altura - 28)};
    const pontoAbrir = {x: Math.round(dialogo.x + dialogo.largura - 70), y: Math.round(dialogo.y + dialogo.altura - 30)};
    console.log(`diálogo: foco (${pontoFoco.x},${pontoFoco.y}) Abrir (${pontoAbrir.x},${pontoAbrir.y})`);
    const clipboardAnterior = spawnSync('pbpaste', {encoding: 'utf8', timeout: 10000}).stdout || '';
    try {
      spawnSync('pbcopy', {input: PDF_AULA, encoding: 'utf8', timeout: 10000});
      gestos(pid, ['activate', 'clickabs', String(pontoFoco.x), String(pontoFoco.y),
        'wait', '700', 'cmdshift', '5', 'wait', '1500', 'cmd', '9', 'wait', '4500']);
      /* Colar pode cair com outra janela na frente (GUI paralela):
         sem pílula válida sob o campo, trazer o Electron à frente e
         recolocar o caminho até a completion aparecer. */
      let pilula = null;
      for (let vez = 1; vez <= 4 && !pilula; vez += 1) {
        const folhaAtual = folhaAberta();
        if (!folhaAtual) break;
        const fotoDigitar = fotografarTelaTmp(`diag-apos-digitar-${TEMA}.png`);
        const achada = acharPilulaFoto(fotoDigitar, folhaAtual);
        console.log(`pílula (vez ${vez}): ${JSON.stringify(achada)} folha y=${folhaAtual.y}`);
        if (pilulaValida(achada, folhaAtual)) pilula = achada;
        else if (vez < 4) {
          const campo = {x: Math.round(folhaAtual.x + folhaAtual.largura / 2),
            y: Math.round(folhaAtual.y + 45)};
          console.log(`sem pílula válida: recolocar o caminho (foco ${campo.x},${campo.y})`);
          gestos(pid, ['activate', 'clickabs', String(campo.x), String(campo.y),
            'wait', '400', 'cmd', '0', 'wait', '200', 'cmd', '9', 'wait', '2500']);
        }
      }
      if (pilula && aindaAberto()) {
        /* Um clique só ativa a completion; o segundo navega. */
        gestos(pid, ['clickabs', String(Math.round(pilula.x)), String(Math.round(pilula.y)),
          'wait', '350', 'clickabs', String(Math.round(pilula.x)), String(Math.round(pilula.y)), 'wait', '1800']);
      }
      if (folhaAberta() && aindaAberto()) {
        gestos(pid, ['key', 'down', 'wait', '600', 'key', 'return', 'wait', '1800']);
      }
      for (let vez = 1; vez <= 3 && folhaAberta() && aindaAberto(); vez += 1) {
        const fotoFolha = fotografarTelaTmp(`diag-folha-${TEMA}.png`);
        const folhaAtual = folhaAberta();
        const achadaAtual = folhaAtual ? acharPilulaFoto(fotoFolha, folhaAtual) : null;
        const pilulaAtual = pilulaValida(achadaAtual, folhaAtual) ? achadaAtual : null;
        console.log(`folha aberta (remira ${vez}): pílula ${JSON.stringify(pilulaAtual)}`);
        if (!pilulaAtual) break;
        gestos(pid, ['clickabs', String(Math.round(pilulaAtual.x + 185)),
          String(Math.round(pilulaAtual.y)), 'wait', '1500']);
      }
      if (folhaAberta() && aindaAberto()) {
        gestos(pid, ['key', 'return', 'wait', '1800']);
      }
      if (aindaAberto()) {
        gestos(pid, ['clickabs', String(pontoAbrir.x), String(pontoAbrir.y), 'wait', '1800']);
      }
      if (aindaAberto()) {
        gestos(pid, ['key', 'return', 'wait', '1800']);
      }
      console.log(`diálogo fechou pelos gestos: ${!aindaAberto()}`);
    } finally {
      spawnSync('pbcopy', {input: String(clipboardAnterior), encoding: 'utf8', timeout: 10000});
    }
    try {
      return await sessao.esperarCondicao((s) => s.canvas && s.linha, 30000, 'PDF aberto pelo diálogo');
    } catch {
      console.log(`abertura pelo diálogo: tentativa ${tentativa} sem canvas; Esc e de novo`);
      gestos(pid, ['key', 'esc']);
      await esperar(1200);
    }
  }
  throw new Error('diálogo nativo não abriu o PDF sintético após 3 tentativas');
}

class SessaoFiel {
  constructor(/** @type {any} */ filho) {
    this.filho = filho; this.pid = filho.pid; this.cdp = null;
  }

  async abrir() {
    const wsUrl = await esperarAlvoCdp(120000);
    this.cdp = new Cdp(wsUrl);
    await this.cdp.conectar();
    /* O aviso de novidades cobre a janela: fecha por seletor ANTES de
       qualquer gesto/captura (mesma reserva nomeada da fatia 15). */
    for (let i = 0; i < 12; i += 1) {
      const fechou = await this.cdp.avaliar(
        `(() => { const b = document.querySelector('.release-notes-close');
           if (!b) return false; b.click(); return true; })()`);
      if (!fechou) break;
      await esperar(500);
    }
  }

  estado() { return this.cdp.avaliar(EXPRESSAO_ESTADO); }

  /** @param {(s: any) => boolean} predicado @param {number} timeoutMs @param {string} rotulo */
  async esperarCondicao(predicado, timeoutMs, rotulo) {
    const fim = Date.now() + timeoutMs;
    let ultimo = null;
    while (Date.now() < fim) {
      ultimo = await this.estado();
      if (predicado(ultimo)) return ultimo;
      await esperar(500);
    }
    throw new Error(`${rotulo}: condição não satisfeita em ${timeoutMs} ms; último estado: ${resumo(ultimo)}`);
  }

  /** Arrasto de seleção via CDP Input como reserva nomeada: o CGEvent
      HID não registrou seleção no Chromium/Electron (medido aqui);
      o Input do CDP posta down/move/up em coordenadas CSS do viewport. */
  async arrastarSelecaoViaCdp(/** @type {any} */ linha) {
    console.log('RESERVA CDP: arrasto de seleção via Input porque o HID não selecionou');
    const x1 = calcularInicioArrastoSelecao(linha);
    const x2 = Math.round(linha.x + linha.w * 0.48);
    const y = Math.round(linha.y);
    const enviarMouse = (/** @type {string} */ tipo, /** @type {number} */ x, /** @type {number} */ yy, /** @type {number} */ buttons = 0) =>
      this.cdp.enviar('Input.dispatchMouseEvent', {type: tipo, x, y: yy, button: 'left', buttons, clickCount: tipo === 'mousePressed' ? 1 : 0});
    await enviarMouse('mouseMoved', x1, y);
    await enviarMouse('mousePressed', x1, y, 1);
    for (let i = 1; i <= 12; i += 1) {
      await enviarMouse('mouseMoved', Math.round(x1 + (x2 - x1) * (i / 12)), y, 1);
      await esperar(40);
    }
    await enviarMouse('mouseReleased', x2, y, 0);
  }

  /** @param {string} seletor @param {string} rotulo */
  async clicarReservaCdp(seletor, rotulo) {
    console.log(`RESERVA CDP: clique em ${rotulo} (${seletor}) porque o HID não pegou`);
    await this.cdp.avaliar(`document.querySelector(${JSON.stringify(seletor)})?.click(); 'ok'`);
  }

  fechar() { this.cdp?.fechar(); }
}

/** Repete o gesto HID até a condição do DOM valer; reserva CDP no fim. */
async function tentarAteCondicao(/** @type {SessaoFiel} */ sessao, /** @type {string} */ descricao,
  /** @type {(s: any) => boolean} */ predicado, /** @type {() => void} */ gesto,
  /** @type {number} */ timeoutMs = 45000, /** @type {{seletor: string, rotulo: string}|null} */ reserva = null) {
  const fim = Date.now() + timeoutMs;
  let tentativas = 0;
  while (Date.now() < fim) {
    gesto();
    tentativas += 1;
    try { return await sessao.esperarCondicao(predicado, 3000, descricao); }
    catch {
      const parcial = await sessao.estado().catch(() => null);
      console.log(`TENTATIVA ${descricao} #${tentativas}: selecao=${resumo(parcial?.selecao)} botao=${resumo(parcial?.botao)} foco=${resumo(parcial?.foco)}`);
    }
    if (reserva && tentativas >= 4 && Date.now() < fim - 6000) {
      await sessao.clicarReservaCdp(reserva.seletor, reserva.rotulo);
      try { return await sessao.esperarCondicao(predicado, 5000, descricao); }
      catch { /* segue tentando */ }
    }
  }
  try { fotografar(sessao.pid, `153-${TEMA}-diag-${descricao.replace(/\s+/g, '-')}.png`); } catch { /* diagnóstico */ }
  throw new Error(`${descricao}: condição não satisfeita após gestos (${tentativas} tentativas)`);
}

/** Seleciona a linha do título: HID primeiro; reserva CDP se não pegar. */
async function selecionarLinha(/** @type {SessaoFiel} */ sessao, /** @type {any} */ pronta) {
  const valeu = (/** @type {any} */ s) => !!s.botao && s.selecao.includes('Fundamentos');
  for (let rodada = 0; rodada < 3; rodada += 1) {
    arrastarSelecao(sessao.pid, pronta.linha, pronta.innerW, pronta.innerH);
    try { return await sessao.esperarCondicao(valeu, 3000, 'arrastar seleção (HID)'); }
    catch { console.log(`seleção HID rodada ${rodada + 1} sem pegar; tentando reserva CDP`); }
    await sessao.arrastarSelecaoViaCdp(pronta.linha);
    try { return await sessao.esperarCondicao(valeu, 3000, 'arrastar seleção (CDP)'); }
    catch { console.log(`seleção CDP rodada ${rodada + 1} sem pegar`); }
  }
  try { fotografar(sessao.pid, `153-${TEMA}-diag-selecao.png`); } catch { /* diagnóstico */ }
  throw new Error('arrastar seleção: nem HID nem CDP selecionaram a linha do título');
}

/** Clica o Citar relendo o retângulo a cada tentativa: um clique HID que
    erra o botão pequeno cai no texto e apaga a seleção (medido aqui), então
    a reserva refaz o arrasto via CDP e clica com mousePressed/Released do
    Input, que dispara o mousedown que captura a seleção (chat-quote.mjs:213). */
async function citarTexto(/** @type {SessaoFiel} */ sessao, /** @type {any} */ pronta) {
  for (let i = 0; i < 8; i += 1) {
    let atual = await sessao.estado();
    if (!atual.botao || !atual.selecao.includes('Fundamentos')) {
      console.log('RESERVA CDP: seleção perdida antes do Citar; refazendo o arrasto via Input');
      await sessao.arrastarSelecaoViaCdp(pronta.linha);
      atual = await sessao.esperarCondicao((s) => s.botao && s.selecao.includes('Fundamentos'), 8000, 'seleção refeita para o Citar');
    }
    if (i < 2) {
      clicarPonto(sessao.pid, atual.botao, atual.innerW, atual.innerH);
    } else {
      console.log('RESERVA CDP: clique no Citar via Input.dispatchMouseEvent no centro atual do botão');
      const cx = atual.botao.x; // ret() já devolve o centro do elemento
      const cy = atual.botao.y;
      await sessao.cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseMoved', x: cx, y: cy, button: 'left', buttons: 0});
      await sessao.cdp.enviar('Input.dispatchMouseEvent', {type: 'mousePressed', x: cx, y: cy, button: 'left', buttons: 1, clickCount: 1});
      await esperar(120);
      await sessao.cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseReleased', x: cx, y: cy, button: 'left', buttons: 0, clickCount: 1});
    }
    try { return await sessao.esperarCondicao((s) => s.draft.includes(ORIGEM), 3000, 'citar'); }
    catch { console.log(`citar tentativa ${i + 1} sem rascunho`); }
  }
  try { fotografar(sessao.pid, `153-${TEMA}-diag-citar.png`); } catch { /* diagnóstico */ }
  throw new Error('clicar Citar: rascunho não apareceu após refazer seleção e clicar (HID e CDP)');
}

async function abrirDialogoNotas(/** @type {SessaoFiel} */ sessao) {
  for (let i = 0; i < 3; i += 1) {
    gestos(sessao.pid, ['activate']);
    gestos(sessao.pid, ['cmdshift', '45']);
    try { return await sessao.esperarCondicao((s) => s.dialogoAberto, 7000, 'diálogo de anotações'); }
    catch { /* ⌘⇧N pode não ter pegado: tenta de novo (ainda fechado) */ }
  }
  throw new Error('diálogo de anotações não abriu após 3 ⌘⇧N');
}

async function boot1() {
  const filho = lancarFiel();
  const sessao = new SessaoFiel(filho);
  try {
    await sessao.abrir();
    const vazia = await sessao.esperarCondicao((s) => !!s.abrirBtn && !s.canvas, 120000, 'painel vazio com botão Abrir');
    console.log(`VAZIA abrir=${resumo(vazia.abrirBtn)} seletor=${resumo(vazia.seletor)} valor=${resumo(vazia.seletorValor)} opcoes=${resumo(vazia.seletorOpcoes)}`);
    await esperar(600);
    fotografar(sessao.pid, `153-${TEMA}-vazia.png`);
    /* Abrir pelo botão "Abrir" da folha vazia (onOpenFile → openFile →
       desk.openPDF): clique HID no botão, foco dentro do painel
       nativo, ⌘⇧G + caminho colado + pílula por pixels, como na fatia 7.
       Até 3 tentativas (outra frente de GUI disputa o foco). */
    const pronta = await abrirPeloDialogo(sessao);
    console.log(`ABERTA valor=${resumo(pronta.seletorValor)} linha=${resumo(pronta.linha)} zoom=${pronta.zoom}`);
    vereditos.aberta = pronta.seletorValor.includes('livro-outline.pdf');
    await esperar(600);
    fotografar(sessao.pid, `153-${TEMA}-aberta.png`);
    /* Anotar logo em seguida (o fluxo P0: sem save do painel no meio). */
    const selecionado = await selecionarLinha(sessao, pronta);
    console.log(`SELECAO botao=${resumo(selecionado.botao)} texto=${resumo(selecionado.selecao)}`);
    await esperar(900);
    await esperar(900);
    const dialogo = await abrirDialogoNotas(sessao);
    console.log(`DIALOGO quote=${resumo(dialogo.dialogoQuote)} itens=${resumo(dialogo.itens)}`);
    if (!dialogo.dialogoQuote.includes('Fundamentos') && dialogo.usarRect) {
      clicarPonto(sessao.pid, dialogo.usarRect, pronta.innerW, pronta.innerH);
      await esperar(800);
    }
    fotografar(sessao.pid, `153-${TEMA}-tinta-dialogo.png`);
    const fresco = await sessao.estado();
    const alvoNota = fresco.notaRect || dialogo.notaRect;
    clicarPonto(sessao.pid, alvoNota, pronta.innerW, pronta.innerH);
    gestos(sessao.pid, ['typekey', OBSERVACAO]);
    await esperar(400);
    const aposDigitar = await sessao.estado();
    if (!aposDigitar.notaValor.includes(OBSERVACAO)) {
      console.log('RESERVA CDP: digitar a observação via Input.insertText porque o typekey HID não entrou');
      await sessao.cdp.avaliar(`document.querySelector('#study-note-note')?.focus(); 'ok'`);
      await sessao.cdp.enviar('Input.insertText', {text: OBSERVACAO});
      await sessao.esperarCondicao((s) => s.notaValor.includes(OBSERVACAO), 8000, 'observação digitada (CDP)');
    }
    const alvoSalvar = (await sessao.estado()).salvarRect || dialogo.salvarRect;
    const salvo = await tentarAteCondicao(sessao, 'salvar anotação',
      (s) => s.itens.some((/** @type {string} */ item) => item.includes(OBSERVACAO)),
      () => clicarPonto(sessao.pid, alvoSalvar, pronta.innerW, pronta.innerH), 45000,
      {seletor: '#study-note-save', rotulo: 'Salvar'});
    console.log(`LISTA ${resumo(salvo.itens)}`);
    vereditos.tinta = true;
    fotografar(sessao.pid, `153-${TEMA}-tinta-salva.png`);
    const loja = readFileSync(path.join(RUNTIME, 'pdf-notes.json'), 'utf8');
    console.log(`LOJA ${loja.includes(OBSERVACAO) ? 'contém a anotação' : 'SEM a anotação'}: ${resumo(loja)}`);
    vereditos.tinta = vereditos.tinta && loja.includes(OBSERVACAO);
    sessao.fechar();
    await derrubar(filho, true);
    console.log('MORTO via SIGKILL (persistência posta à prova)');
  } catch (erro) {
    console.log(`BOOT1 FALHOU: ${erro instanceof Error ? erro.message : String(erro)}`);
    sessao.fechar();
    await derrubar(filho);
    throw erro;
  }
}

async function boot2() {
  const filho = lancarFiel();
  const sessao = new SessaoFiel(filho);
  try {
    await sessao.abrir();
    await sessao.esperarCondicao((s) => s.canvas && s.linha, 120000, 'leitor pronto (reabertura)');
    await abrirDialogoNotas(sessao);
    const lista = await sessao.esperarCondicao(
      (s) => s.itens.some((/** @type {string} */ item) => item.includes(OBSERVACAO)),
      60000, 'anotação reaberta');
    console.log(`REABERTA lista=${resumo(lista.itens)}`);
    vereditos.reaberta = true;
    fotografar(sessao.pid, `153-${TEMA}-tinta-reaberta.png`);
    sessao.fechar();
    await derrubar(filho);
  } catch (erro) {
    console.log(`BOOT2 FALHOU: ${erro instanceof Error ? erro.message : String(erro)}`);
    sessao.fechar();
    await derrubar(filho);
    vereditos.reaberta = false;
  }
}

function garantirGestosBin() {
  if (existsSync(GESTOS)) return;
  const fonte = path.join(RAIZ_PORT, 'scripts/gestos.swift');
  console.log('compilando gestos.bin de gestos.swift (uma vez)');
  const r = spawnSync('swiftc', ['-O', fonte, '-o', GESTOS], {encoding: 'utf8', timeout: 300000});
  if (r.status !== 0) throw new Error(`swiftc do gestos falhou: ${r.stderr || r.stdout}`);
}

async function principal() {
  mkdirSync(CAPTURAS, {recursive: true});
  garantirGestosBin();
  prepararCopia();
  semearRuntimeB11Editor({
    lado: 'fiel', raiz: RUNTIME, tema: TEMA, opencodePath: FAKE, homeProva: HOME_PROVA, pdfAula: gerarPdfComOutline(),
  });
  await boot1();
  await boot2();
  console.log(`RESULTADO ${TEMA} aberta=${vereditos.aberta ? 'ok' : 'FALHOU'} tinta=${vereditos.tinta ? 'ok' : 'FALHOU'} reaberta=${vereditos.reaberta ? 'ok' : 'FALHOU'}`);
  const tudoOk = Object.values(vereditos).every(Boolean);
  console.log(tudoOk ? `PROVA B11EDITOR 153 ${TEMA} APROVADA` : `PROVA B11EDITOR 153 ${TEMA} REPROVADA (ver marcos acima)`);
  process.exitCode = tudoOk ? 0 : 1;
}

principal().catch((erro) => { console.error(erro); process.exitCode = 1; });
