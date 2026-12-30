// @ts-check
/* B.11 fatia própria de seleção/tinta — prova na FIEL 1.5.3 isolada
   (cópia descartável da tag em ~/Library/Caches/summa-nativo/b11sel-prova,
   runtime e HOME isolados; LEARNING_DESK_RUNTIME sempre definido, lição
   da fatia 15). Gestos reais de ponteiro (CGEvent do `gestos.swift`:
   arrasto-seleção, clique no Citar, clique no Enviar, ⌘⇧N, digitação e
   Salvar), com o CDP só para ler o DOM (retângulos, rascunho, lista) —
   clique via CDP só como reserva nomeada quando o HID não pega.
   Livro de prova: (1) selecionar → Citar → rascunho com origem → envio;
   (2) anotação digitada salva, SIGKILL, reabertura do MESMO runtime e
   a anotação de novo na lista. Uso: node scripts/capturar-153-b11sel.mjs claro|escuro */
import {spawn, spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {gerarPdfComOutline} from './gerar-pdf-outline-b11f15.mjs';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {executarModoSeco, gravarEstadoLado} from './estado-par-captura.mjs';
import {Cdp, esperarAlvoCdp} from './b11sel-cdp.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {congelarMainFiel, portaLivre} from './par-estrutural.mjs';
import {
  EXPRESSAO_ESTADO_FIEL, TEXTO_OBSERVACAO, TEXTO_ORIGEM, calcularInicioArrastoSelecao, caminhoPdfSelecao, expressaoCongelarRelogio, opcoesEstadoSelecao,
  resolverFonteRef, validarCitar, validarDialogoNotas, validarEnviado, validarEstadoSelecao, validarSelecao, validarSelecaoAntes,
  validarTintaReaberta, validarTintaSalva,
} from './par-telas/selecao-apoio.mjs';

const RAIZ_PORT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11sel');
const BASE = path.join(homedir(), 'Library/Caches/summa-nativo/b11sel-prova');
const REF_DESK = path.join(BASE, 'ref153');
const FONTE_REF = resolverFonteRef(process.env.SUMMA153_REF_DESK);
const ELECTRON_BIN = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const FAKE = path.join(RAIZ_PORT, 'testes-fakes/fake-opencode.mjs');
const GESTOS = path.join(RAIZ_PORT, 'scripts/gestos.bin');
const ATIVAR_APP = path.join(RAIZ_PORT, 'scripts/ativar-app.swift');
const PORTA_CDP = 9345;
const TEMA = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const TEMA_NOME = TEMA === 'escuro' ? 'dark' : 'light';
const INSTANTE_MS = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CONGELADO_MS;
const APP_ROOT = path.join(BASE, `app-${TEMA}`);
const RUNTIME = path.join(APP_ROOT, 'runtime');
const HOME_PROVA = path.join(APP_ROOT, 'home');
const PDF_AULA = caminhoPdfSelecao({lado: 'fiel', raiz: RUNTIME});
const CAMINHO_ESTADO = path.join(CAPTURAS, `estado-${TEMA}.json`);
let estadoMontado = null;

function opcoesEstadoTravado(raiz, temaAtual) {
  return opcoesEstadoSelecao({
    lado: 'fiel', raiz, tema: temaAtual === 'escuro' ? 'escuro' : 'claro',
    instanteMs: INSTANTE_MS, opencodePath: FAKE,
  });
}
if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'capturar-153-b11sel', estado: 'mesa-limpa', lado: 'fiel', tema: TEMA, montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}
const iso = criarBaseIsolada('capturar-153-b11sel');
const OBSERVACAO = TEXTO_OBSERVACAO;
const ORIGEM = TEXTO_ORIGEM;

const esperar = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));
const resumo = (/** @type {unknown} */ valor) => JSON.stringify(valor)?.slice(0, 500);

function prepararCopia() {
  if (existsSync(ELECTRON_BIN)) return;
  console.log(`cópia isolada da fiel não está pronta; copiando ${FONTE_REF} → ${REF_DESK} (uma vez)`);
  mkdirSync(BASE, {recursive: true});
  rmSync(REF_DESK, {recursive: true, force: true});
  cpSync(FONTE_REF, REF_DESK, {recursive: true, verbatimSymlinks: true});
  if (!existsSync(path.join(REF_DESK, 'node_modules/electron/dist/Electron.app'))) {
    const r = spawnSync('npm', ['ci', '--no-audit', '--no-fund'], {cwd: REF_DESK, stdio: 'inherit', timeout: 600000});
    if (r.status !== 0) throw new Error(`npm ci da cópia fiel falhou (${r.status})`);
    const install = path.join(REF_DESK, 'node_modules/electron/install.js');
    if (!existsSync(path.join(REF_DESK, 'node_modules/electron/dist/Electron.app')) && existsSync(install)) {
      const r2 = spawnSync(process.execPath, [install], {cwd: REF_DESK, stdio: 'inherit', timeout: 600000});
      if (r2.status !== 0) throw new Error(`electron/install.js da cópia fiel falhou (${r2.status})`);
    }
  }
  if (!existsSync(ELECTRON_BIN)) throw new Error(`Electron da cópia fiel não apareceu em ${ELECTRON_BIN}`);
}

function semearRuntime() {
  rmSync(RUNTIME, {recursive: true, force: true});
  rmSync(HOME_PROVA, {recursive: true, force: true});
  mkdirSync(HOME_PROVA, {recursive: true});
  mkdirSync(path.dirname(PDF_AULA), {recursive: true});
  const pdfBytes = gerarPdfComOutline();
  writeFileSync(PDF_AULA, pdfBytes);
  estadoMontado = montarEstadoTravado('mesa-limpa', {
    ...opcoesEstadoTravado(RUNTIME, TEMA), lado: 'fiel', raiz: RUNTIME, tema: TEMA,
  });
  validarEstadoSelecao({
    lado: 'fiel', raiz: RUNTIME, tema: TEMA, instanteMs: INSTANTE_MS, pdfText: pdfBytes.toString('latin1'),
  });
  console.log(`estado travado B11sel: hash=${estadoMontado.hash} (sem B.7; tema=${TEMA}; instante=${INSTANTE_MS})`);
}

/* ---- CDP mínimo (só leitura de DOM + reserva de clique nomeada) ---- */

const EXPRESSAO_ESTADO = EXPRESSAO_ESTADO_FIEL;

async function lancarFiel() {
  const env = ambienteIsolado(iso, {});
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.LEARNING_DESK_RUNTIME;
  env.LEARNING_DESK_RUNTIME = RUNTIME;
  env.LEARNING_DESK_DIR = REF_DESK;
  env.LEARNING_DESK_OPENCODE = FAKE;
  env.SUMMA_NATIVO_RUNTIME = RUNTIME;
  env.SUMMA_NATIVO_FAKE_OPENCODE = FAKE;
  env.SUMMA_NATIVO_TUTOR_FAKE = '1';
  env.FAKE_OPENCODE_LOG = path.join(RUNTIME, 'fake-serve.jsonl');
  env.SUMMA_DESK_SUPPRESS_FIRST_RUN = '1';
  /* Recaptura B.11: o idioma virgem da fiel vem do locale do sistema
     (en nesta máquina) e o do porte é pt-BR por default — o par saía
     com seed de idioma diferente dos dois lados. --lang=pt-BR alinha
     a semente fiel à do porte (só harness; o produto não muda). */
  const portaInspector = await portaLivre();
  const filho = lancarAppIsolado(iso, ELECTRON_BIN, [
    REF_DESK, ...argumentosElectronIsolados(iso), '--lang=pt-BR',
    `--remote-debugging-port=${PORTA_CDP}`, `--inspect=${portaInspector}`, '-AppleShowScrollBars', 'WhenScrolling',
  ], {detached: true, env, stdio: ['ignore', 'pipe', 'pipe']});
  filho.stdout.on('data', (d) => process.stdout.write(`[153] ${d}`));
  filho.stderr.on('data', (d) => process.stdout.write(`[153!] ${d}`));
  filho.on('exit', (codigo, sinal) => console.log(`[153] saiu codigo=${codigo} sinal=${sinal}`));
  try {
    await congelarMainFiel(portaInspector, INSTANTE_MS);
  } catch (erro) {
    await derrubar(filho);
    throw erro;
  }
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
  const fracao = (/** @type {number} */ v) => Math.min(0.99, Math.max(0.01, v));
  return {fx: fracao(ponto.x / geo.w), fy: fracao((deslocY + ponto.y) / geo.h)};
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

const vereditos = {selecao: false, citar: false, envio: false, tinta: false, reaberta: false};

class SessaoFiel {
  constructor(/** @type {any} */ filho) {
    this.filho = filho; this.pid = filho.pid; this.cdp = null;
  }

  async abrir() {
    const wsUrl = await esperarAlvoCdp(PORTA_CDP, esperar, 120000);
    this.cdp = new Cdp(wsUrl);
    await this.cdp.conectar();
    const relogio = await this.cdp.avaliar(expressaoCongelarRelogio(INSTANTE_MS));
    if (relogio?.now !== INSTANTE_MS || relogio?.newDate !== INSTANTE_MS) {
      throw new Error(`relógio do renderer da fiel não congelou no instante do seed (recebido: ${resumo(relogio)}; esperado: now=${INSTANTE_MS} newDate=${INSTANTE_MS})`);
    }
    for (let volta = 0; volta < 120; volta++) {
      const achou = await this.cdp.avaliar(`document.body && document.body.textContent.includes('Curso B11 Sel')`).catch(() => false);
      if (achou) break;
      await esperar(500);
    }
    exigirMateriaSintetica(String(await this.cdp.avaliar(`document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), 'Curso B11 Sel');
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
  const filho = await lancarFiel();
  const sessao = new SessaoFiel(filho);
  try {
    await sessao.abrir();
    const pronta = await sessao.esperarCondicao((s) => s.canvas && s.linha, 120000, 'leitor pronto');
    validarSelecaoAntes(pronta, {lado: 'fiel', tema: TEMA});
    console.log(`PRONTA linha=${resumo(pronta.linha)} zoom=${pronta.zoom}`);
    await esperar(600);
    fotografar(sessao.pid, `153-${TEMA}-antes.png`);
    gravarEstadoLado({estado: 'mesa-limpa', lado: 'fiel', raiz: RUNTIME, hashDeclarado: estadoMontado.hash, caminhoPar: CAMINHO_ESTADO});
    const selecionado = await selecionarLinha(sessao, pronta);
    validarSelecao(selecionado, {lado: 'fiel', tema: TEMA});
    console.log(`SELECAO botao=${resumo(selecionado.botao)} texto=${resumo(selecionado.selecao)}`);
    vereditos.selecao = true;
    fotografar(sessao.pid, `153-${TEMA}-selecao.png`);
    const citado = await citarTexto(sessao, pronta);
    validarCitar(citado, {lado: 'fiel', tema: TEMA});
    console.log(`DRAFT ${resumo(citado.draft)}`);
    vereditos.citar = citado.draft.includes('Fundamentos') && citado.draft.includes('> ');
    fotografar(sessao.pid, `153-${TEMA}-citar.png`);
    const enviado = await tentarAteCondicao(sessao, 'clicar Enviar',
      (s) => s.bolhas.some((/** @type {string} */ b) => b.includes('Fundamentos')),
      () => clicarPonto(sessao.pid, citado.enviar || pronta.enviar, pronta.innerW, pronta.innerH), 45000,
      {seletor: '#send', rotulo: 'Enviar'});
    validarEnviado(enviado, {lado: 'fiel', tema: TEMA});
    console.log(`ENVIOU bolhas=${resumo(enviado.bolhas)}`);
    vereditos.envio = true;
    await esperar(2000);
    fotografar(sessao.pid, `153-${TEMA}-enviado.png`);
    await selecionarLinha(sessao, pronta).catch(() => arrastarSelecao(sessao.pid, pronta.linha, pronta.innerW, pronta.innerH));
    await esperar(900);
    const dialogo = await abrirDialogoNotas(sessao);
    console.log(`DIALOGO quote=${resumo(dialogo.dialogoQuote)} itens=${resumo(dialogo.itens)}`);
    if (!dialogo.dialogoQuote.includes('Fundamentos') && dialogo.usarRect) {
      clicarPonto(sessao.pid, dialogo.usarRect, pronta.innerW, pronta.innerH);
      await esperar(800);
    }
    const dialogoAssentado = await sessao.estado();
    validarDialogoNotas(dialogoAssentado, {lado: 'fiel', tema: TEMA});
    fotografar(sessao.pid, `153-${TEMA}-tinta-dialogo.png`);
    const fresco = dialogoAssentado;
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
    validarTintaSalva(salvo, {lado: 'fiel', tema: TEMA});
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
  const filho = await lancarFiel();
  const sessao = new SessaoFiel(filho);
  try {
    await sessao.abrir();
    const pronta = await sessao.esperarCondicao((s) => s.canvas && s.linha, 120000, 'leitor pronto (reabertura)');
    validarSelecaoAntes(pronta, {lado: 'fiel', tema: TEMA});
    await abrirDialogoNotas(sessao);
    const lista = await sessao.esperarCondicao(
      (s) => s.itens.some((/** @type {string} */ item) => item.includes(OBSERVACAO)),
      60000, 'anotação reaberta');
    validarTintaReaberta(lista, {lado: 'fiel', tema: TEMA});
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
  semearRuntime();
  await boot1();
  await boot2();
  console.log(`RESULTADO ${TEMA} selecao=${vereditos.selecao ? 'ok' : 'FALHOU'} citar=${vereditos.citar ? 'ok' : 'FALHOU'} envio=${vereditos.envio ? 'ok' : 'FALHOU'} tinta=${vereditos.tinta ? 'ok' : 'FALHOU'} reaberta=${vereditos.reaberta ? 'ok' : 'FALHOU'}`);
  const tudoOk = Object.values(vereditos).every(Boolean);
  console.log(tudoOk ? `PROVA B11SEL 153 ${TEMA} APROVADA` : `PROVA B11SEL 153 ${TEMA} REPROVADA (ver marcos acima)`);
  process.exitCode = tudoOk ? 0 : 1;
}

principal().catch((erro) => { console.error(erro); process.exitCode = 1; });
