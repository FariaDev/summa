// @ts-check
/* B.11 fatia própria de seleção/tinta — prova no PORTE Tauri (bundle
   assinado), gestos reais de ponteiro (CGEvent do `gestos.swift`:
   arrasto-seleção na linha do título, clique no botão Citar, clique no
   Enviar, ⌘⇧N, digitação e Salvar), nos dois temas.
   Livro de prova: (1) selecionar texto no leitor → botão Citar visível →
   rascunho do tutor com o texto e a origem `(livro-outline.pdf, p. 1)` →
   envio com bolha do usuário; (2) anotação digitada no diálogo salva,
   SIGKILL no processo, reabertura do MESMO runtime isolado e a
   anotação de novo na lista. A sonda `leitor-sel` do shim só lê o DOM.
   Uso: node scripts/provar-tauri-b11sel.mjs claro|escuro
   B11SEL_RECOPIA_APP=1 recopia o bundle para a área de prova. */
import {spawn, spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {gerarPdfComOutline} from './gerar-pdf-outline-b11f15.mjs';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {executarModoSeco, gravarEstadoLado} from './estado-par-captura.mjs';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';
import {
  TEXTO_OBSERVACAO, TEXTO_ORIGEM, calcularInicioArrastoSelecao, caminhoPdfSelecao, opcoesEstadoSelecao, resolverAppOrigemPorte, validarCitar, validarDialogoNotas,
  validarEnviado, validarEstadoSelecao, validarRelogioProvaCongelado, validarSelecao, validarSelecaoAntes,
  validarTintaReaberta, validarTintaSalva,
} from './par-telas/selecao-apoio.mjs';

const RAIZ_PORT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11sel');
const PROVA = '/tmp/summa-b11sel-prova';
const APP_ORIGEM = resolverAppOrigemPorte(process.env.SUMMA_PORTE_BIN, process.env.HOME || '');
const APP_NOVO = path.join(PROVA, 'SummaTauriB11Sel.app');
const BIN = path.join(APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const FAKE = path.join(RAIZ_PORT, 'testes-fakes/fake-opencode.mjs');
const GESTOS = path.join(RAIZ_PORT, 'scripts/gestos.bin');
const ATIVAR_APP = path.join(RAIZ_PORT, 'scripts/ativar-app.swift');
const TEMA = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const TEMA_NOME = TEMA === 'escuro' ? 'dark' : 'light';
const INSTANTE_MS = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CONGELADO_MS;
const RUNTIME = path.join(PROVA, `tauri-${TEMA}`, 'casca');
const HOME_PROVA = path.join(PROVA, `home-tauri-${TEMA}`);
const DESK_LOG = path.join(RUNTIME, 'desk.log');
const CAMINHO_ESTADO = path.join(CAPTURAS, `estado-${TEMA}.json`);
let estadoMontado = null;

function opcoesEstadoTravado(raiz, temaAtual) {
  return opcoesEstadoSelecao({
    lado: 'porte', raiz, tema: temaAtual === 'escuro' ? 'escuro' : 'claro',
    instanteMs: INSTANTE_MS, opencodePath: FAKE,
  });
}
if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'provar-tauri-b11sel', estado: 'mesa-limpa', lado: 'porte', tema: TEMA, montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}
const iso = criarBaseIsolada('provar-tauri-b11sel');
const OBSERVACAO = TEXTO_OBSERVACAO;
const ORIGEM = TEXTO_ORIGEM;

const esperar = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));
const resumo = (/** @type {unknown} */ valor) => JSON.stringify(valor)?.slice(0, 400);

function semearRuntime() {
  rmSync(RUNTIME, {recursive: true, force: true});
  rmSync(HOME_PROVA, {recursive: true, force: true});
  mkdirSync(HOME_PROVA, {recursive: true});
  const pdfAula = caminhoPdfSelecao({lado: 'porte', raiz: RUNTIME});
  mkdirSync(path.dirname(pdfAula), {recursive: true});
  const pdfBytes = gerarPdfComOutline(); writeFileSync(pdfAula, pdfBytes);
  estadoMontado = montarEstadoTravado('mesa-limpa', {
    ...opcoesEstadoTravado(RUNTIME, TEMA), lado: 'porte', raiz: RUNTIME, tema: TEMA,
  });
  validarEstadoSelecao({
    lado: 'porte', raiz: RUNTIME, tema: TEMA, instanteMs: INSTANTE_MS, pdfText: pdfBytes.toString('latin1'),
  });
  console.log(`estado travado B11sel: hash=${estadoMontado.hash} (sem B.7; tema=${TEMA}; instante=${INSTANTE_MS})`);
}

function prepararApp() {
  if (!existsSync(path.join(APP_ORIGEM, 'Contents/MacOS/summa-nativo-tauri'))) {
    throw new Error(`bundle não encontrado em ${APP_ORIGEM} — rode scripts/build-macos-assinado.sh antes`);
  }
  /* Sempre recopia: bundle velho na pasta de prova já mascarou fix do shim. */
  if (true) {
    mkdirSync(PROVA, {recursive: true});
    rmSync(APP_NOVO, {recursive: true, force: true});
    cpSync(APP_ORIGEM, APP_NOVO, {recursive: true});
    spawnSync('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', APP_NOVO]);
  }
}

function tamanhoLog() {
  try { return statSync(DESK_LOG).size; } catch { return 0; }
}

function lerDeskLogBoot(/** @type {number} */ deslocamento) {
  try {
    const bytes = readFileSync(DESK_LOG);
    return bytes.length > deslocamento ? bytes.subarray(deslocamento).toString('utf8') : '';
  } catch { return ''; }
}

/* Payloads fatiados da sonda: linhas `sondaLeitorSel','rotulo i/total chunk'`. */
class ColetorPayloads {
  constructor() {
    /** @type {Map<string, any>} */ this.ultimos = new Map();
    /** @type {Map<string, string[]>} */ this.buffers = new Map();
  }

  /** @param {string} texto */
  absorver(texto) {
    /* Cada linha do desk.log é um JSON; o detalhe vem do `msg` já parseado:
       SUMMA_CASCA REAL desk.sondaLeitorSel "rotulo i/total pedaco". */
    for (const linha of texto.split('\n')) {
      if (!linha.includes('sondaLeitorSel')) continue;
      let detalhe = null;
      try {
        detalhe = /sondaLeitorSel "([\s\S]*)"\s*$/.exec(JSON.parse(linha).msg || '')?.[1] ?? null;
      } catch { detalhe = null; /* linha parcial do log */ }
      if (!detalhe) continue;
      detalhe = detalhe.replaceAll('\\"', '"'); /* escape aninhado, como na fatia 15 */
      const partes = /^([\w-]+) (\d+)\/(\d+) (.*)$/.exec(detalhe);
      if (!partes) continue;
      const [, rotulo, indiceTexto, totalTexto, pedaco] = partes;
      const indice = Number(indiceTexto); const total = Number(totalTexto);
      const chave = `${rotulo}#${total}`;
      if (indice === 1) this.buffers.set(chave, []);
      const buffer = this.buffers.get(chave);
      if (!buffer || buffer.length !== indice - 1) continue;
      buffer.push(pedaco);
      if (indice === total) {
        try { this.ultimos.set(rotulo, JSON.parse(buffer.join(''))); } catch { /* parcial */ }
        this.buffers.delete(chave);
      }
    }
  }
}

const coletor = new ColetorPayloads();

async function esperarPayload(/** @type {string} */ rotulo, /** @type {number} */ deslocamento, /** @type {number} */ timeoutMs = 90000) {
  const fim = Date.now() + timeoutMs;
  while (Date.now() < fim) {
    coletor.absorver(lerDeskLogBoot(deslocamento));
    if (coletor.ultimos.has(rotulo)) return coletor.ultimos.get(rotulo);
    await esperar(500);
  }
  return null;
}

/** Como esperarPayload, mas ativa o app a cada ~2 s durante a espera:
    com a janela oculta o WKWebView estrangula e a sonda do boot nunca
    publica (medido aqui na 2ª rodada; o laço é o padrão da fatia curta
    no script da figura 11). */
async function esperarPayloadComAtivacao(/** @type {string} */ rotulo, /** @type {number} */ deslocamento,
  /** @type {number} */ pid, /** @type {number} */ timeoutMs = 120000) {
  const fim = Date.now() + timeoutMs;
  let voltas = 0;
  while (Date.now() < fim) {
    coletor.absorver(lerDeskLogBoot(deslocamento));
    if (coletor.ultimos.has(rotulo)) return coletor.ultimos.get(rotulo);
    if (voltas % 4 === 0) {
      try { spawnSync('swift', [ATIVAR_APP, String(pid)], {encoding: 'utf8', timeout: 30000}); } catch { /* helper indisponível */ }
    }
    voltas += 1;
    await esperar(500);
  }
  return null;
}

/** @param {string} texto @param {string} trecho */
const contar = (texto, trecho) => texto.split(trecho).length - 1;

async function esperarMarco(/** @type {string} */ marco, /** @type {number} */ deslocamento, /** @type {number} */ timeoutMs = 60000) {
  const fim = Date.now() + timeoutMs;
  while (Date.now() < fim) {
    if (contar(lerDeskLogBoot(deslocamento), marco) > 0) return true;
    await esperar(400);
  }
  return false;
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
  /* Fatia curta: ativa o app antes da foto — com a janela oculta o
     WKWebView não pinta e o screencapture sai preto. */
  try { spawnSync('swift', [ATIVAR_APP, String(pid)], {encoding: 'utf8', timeout: 30000}); } catch { /* helper indisponível */ }
  /* Assentamento (o script da fatia curta espera 800 ms assíncrono; aqui é
     síncrono): logo após o arrasto de seleção o frame capturado saía
     44 px mais largo (medido nas duas rodadas do par). */
  spawnSync('sleep', ['0.8']);
  const destino = path.join(CAPTURAS, nome);
  for (let tentativa = 0; tentativa < 3; tentativa += 1) {
    const info = janelaInfo(pid);
    /* Tentativas 1–2: -l (só a janela). A 3ª usa -R com o retângulo lógico
       da janela: logo após o arrasto de seleção o -l sai 44 px mais largo
       que a janela (1191×763 lógicos, PNG 2426×1526 medido aqui) mesmo
       após assentamentos repetidos, enquanto -R nos pontos da janela dá
       exato 2382×1526 (conferido nesta máquina). A janela está ativa e
       à frente (ativação acima), então o retângulo é só ela. */
    const args = tentativa < 2
      ? [`-l${info.id}`, '-o', destino]
      : [`-x`, '-o', `-R${info.x},${info.y},${info.w},${info.h}`, destino];
    const r = spawnSync('/usr/sbin/screencapture', args, {encoding: 'utf8', timeout: 20000});
    if (r.status !== 0 || !existsSync(destino)) throw new Error(`screencapture ${nome} falhou: ${r.stderr || ''}`);
    /* Confere o PNG contra a geometria lógica (nesta máquina, Retina 2×)
       em vez de aceitar tamanho errado no par. */
    const tam = spawnSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', destino], {encoding: 'utf8'});
    const px = /pixelWidth:\s*(\d+)/.exec(tam.stdout || '')?.[1];
    const py = /pixelHeight:\s*(\d+)/.exec(tam.stdout || '')?.[1];
    if (Number(px) === info.w * 2 && Number(py) === info.h * 2) break;
    console.log(`CAPTURA ${nome} tamanho inesperado ${px}x${py} (janela ${info.w}x${info.h}); recapturando após assentamento`);
    spawnSync('sleep', ['0.8']);
  }
  const infoFinal = janelaInfo(pid);
  console.log(`CAPTURA ${nome} (${infoFinal.w}x${infoFinal.h})`);
  return destino;
}

/** Ponto CSS (sonda) → fração da janela para o gestos (como na fatia 15:
    o gestos soma a origem da janela; aqui só a fração dentro dela). */
function fracaoDe(/** @type {any} */ ponto, /** @type {number} */ innerW, /** @type {number} */ innerH, /** @type {number} */ pid) {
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

/** Repete o gesto até o payload da sonda aparecer (janela curta da sonda). */
async function tentarAtePayload(/** @type {string} */ descricao, /** @type {string} */ rotuloExigido,
  /** @type {number} */ deslocamento, /** @type {() => void} */ gesto, /** @type {number} */ timeoutMs = 55000) {
  const fim = Date.now() + timeoutMs;
  let primeira = true;
  while (Date.now() < fim) {
    if (coletor.ultimos.has(rotuloExigido)) return coletor.ultimos.get(rotuloExigido);
    if (primeira || !coletor.ultimos.has(rotuloExigido)) gesto();
    primeira = false;
    const achado = await esperarPayload(rotuloExigido, deslocamento, 2500);
    if (achado) return achado;
  }
  throw new Error(`${descricao}: payload ${rotuloExigido} não apareceu em ${timeoutMs} ms`);
}

function lancarPorte() {
  const deslocamento = tamanhoLog();
  coletor.ultimos.clear(); coletor.buffers.clear();
  conferirSementeSintetica(RUNTIME, 'Curso B11 Sel');
  const filho = lancarAppIsolado(iso, BIN, ['-AppleShowScrollBars', 'WhenScrolling'], {
    detached: true,
    env: ambienteIsolado(iso, {
      SUMMA_NATIVO_CASCA: '1',
      SUMMA_NATIVO_CASCA_DIR: RUNTIME,
      SUMMA_NATIVO_LADO_PROVA: 'leitor-sel',
      SUMMA_NATIVO_RELOGIO_PROVA: String(INSTANTE_MS),
      SUMMA_NATIVO_TUTOR_FAKE: '1',
      SUMMA_NATIVO_FAKE_OPENCODE: FAKE,
      FAKE_OPENCODE_LOG: path.join(RUNTIME, 'fake-serve.jsonl'),
      SUMMA_NATIVO_TEMA: TEMA_NOME,
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  filho.stdout.on('data', (d) => process.stdout.write(`[app] ${d}`));
  filho.stderr.on('data', (d) => process.stdout.write(`[app!] ${d}`));
  filho.on('exit', (codigo, sinal) => console.log(`[app] saiu codigo=${codigo} sinal=${sinal}`));
  return {filho, deslocamento};
}

async function confirmarRelogioProva(/** @type {number} */ deslocamento) {
  const fim = Date.now() + 15000;
  let texto = '';
  while (Date.now() < fim) {
    texto = lerDeskLogBoot(deslocamento);
    if (/relogioProva[^\n]*?congelado=/i.test(texto)) break;
    await esperar(500);
  }
  const relogio = validarRelogioProvaCongelado(texto, INSTANTE_MS, {lado: 'porte'});
  console.log(`relógio congelado da prova (porte): congelado=${relogio.congelado}`);
  return relogio;
}
async function derrubar(/** @type {any} */ filho, /** @type {boolean} */ sigkill = false) {
  try { filho.kill(sigkill ? 'SIGKILL' : 'SIGTERM'); } catch { /* já saiu */ }
  await esperar(sigkill ? 1200 : 2500);
  const r = spawnSync('/usr/bin/pgrep', ['-P', String(filho.pid)], {encoding: 'utf8'});
  for (const pid of (r.stdout || '').split('\n').map(Number).filter((n) => n > 0)) {
    try { process.kill(pid, 'SIGKILL'); } catch { /* já saiu */ }
  }
  try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
}

const vereditos = {selecao: false, citar: false, envio: false, tinta: false, reaberta: false};

async function boot1() {
  const {filho, deslocamento} = lancarPorte();
  const pid = filho.pid;
  try {
    const pronta = await esperarPayloadComAtivacao('sel-pronta', deslocamento, pid, 120000);
    if (!pronta?.linha) throw new Error(`sonda sel-pronta não apareceu; log:\n${resumo(lerDeskLogBoot(deslocamento).slice(-2000))}`);
    validarSelecaoAntes(pronta, {lado: 'porte', tema: TEMA});
    await confirmarRelogioProva(deslocamento);
    console.log(`PRONTA linha=${resumo(pronta.linha)} zoom=${pronta.zoom} inner=${pronta.innerW}x${pronta.innerH}`);
    await esperar(600);
    fotografar(pid, `tauri-${TEMA}-antes.png`);
    gravarEstadoLado({estado: 'mesa-limpa', lado: 'porte', raiz: RUNTIME, hashDeclarado: estadoMontado.hash, caminhoPar: CAMINHO_ESTADO});
    const payloadSelecao = await tentarAtePayload('arrastar seleção', 'sel-botao', deslocamento,
      () => arrastarSelecao(pid, pronta.linha, pronta.innerW, pronta.innerH));
    validarSelecao(payloadSelecao, {lado: 'porte', tema: TEMA});
    console.log(`SELECAO ${resumo(payloadSelecao)}`);
    vereditos.selecao = String(payloadSelecao.selecao || '').includes('Fundamentos');
    fotografar(pid, `tauri-${TEMA}-selecao.png`);
    /* Clique no Citar: ponto da sonda publicado uma vez; um clique que erra
       o botão cai no texto e apaga a seleção, então as tentativas refeitas
       arrastam de novo antes de clicar no mesmo ponto determinístico. */
    let payloadDraft = null;
    for (let tentativa = 0; tentativa < 6 && !payloadDraft; tentativa += 1) {
      if (tentativa === 2 || tentativa === 4) {
        console.log('Citar: refazendo o arrasto (clique anterior pode ter apagado a seleção)');
        arrastarSelecao(pid, pronta.linha, pronta.innerW, pronta.innerH);
        await esperar(700);
      }
      clicarPonto(pid, payloadSelecao.botao, pronta.innerW, pronta.innerH);
      payloadDraft = await esperarPayload('sel-draft', deslocamento, 4000);
    }
    if (!payloadDraft) throw new Error('clicar Citar: sel-draft não apareceu após cliques e arrastos refeitos');
    validarCitar(payloadDraft, {lado: 'porte', tema: TEMA});
    console.log(`DRAFT ${resumo(payloadDraft)}`);
    vereditos.citar = String(payloadDraft.draft || '').includes('Fundamentos') && String(payloadDraft.draft || '').includes('> ') && String(payloadDraft.draft).includes(ORIGEM);
    fotografar(pid, `tauri-${TEMA}-citar.png`);
    const pontoEnviar = payloadDraft.enviar || pronta.enviar;
    /* Enviar: clique HID no botão primeiro; se não pegar (medido aqui: o
       clique no canto do composer não enviava), Enter com o composer focado
       pelo próprio Citar — enviar pelo teclado é caminho real do produto. */
    let payloadEnviou = null;
    for (let tentativa = 0; tentativa < 2 && !payloadEnviou; tentativa += 1) {
      clicarPonto(pid, pontoEnviar, pronta.innerW, pronta.innerH);
      payloadEnviou = await esperarPayload('sel-enviou', deslocamento, 3000);
    }
    for (let tentativa = 0; tentativa < 3 && !payloadEnviou; tentativa += 1) {
      console.log('RESERVA TECLADO: Enter no composer focado porque o clique HID no Enviar não pegou');
      gestos(pid, ['activate']);
      gestos(pid, ['key', 'return']);
      payloadEnviou = await esperarPayload('sel-enviou', deslocamento, 3000);
    }
    if (!payloadEnviou) throw new Error('clicar Enviar: sel-enviou não apareceu após clique e Enter');
    validarEnviado(payloadEnviou, {lado: 'porte', tema: TEMA});
    console.log(`ENVIOU ${resumo(payloadEnviou)}`);
    vereditos.envio = String(payloadEnviou.bolha || '').includes('Fundamentos');
    await esperar(2000);
    fotografar(pid, `tauri-${TEMA}-enviado.png`);
    /* Tinta: um arrasto por ciclo, nunca repetido sobre seleção viva no
       WKWebView (o arrasto coalescido devolveu o trecho "ca"). Antes de
       cada tentativa limpa a seleção clicando no branco à direita da
       linha (dentro de .pdf-page, fora dos spans), espera 4 s pelo
       snapshot assentar e abre com ⌘⇧N. Quote vazio/errado (ou sem
       nota/Salvar): Esc fecha, limpa, arrasta de novo e reabre — sem
       clicar no `usar`, cujo snapshot antigo não vale como passe. */
    const pontoBranco = {x: Math.round(pronta.linha.x + pronta.linha.w / 2 + 32), y: Math.round(pronta.linha.y)};
    let dialogo = null;
    let falhas = '';
    for (let ciclo = 1; ciclo <= 3 && !dialogo; ciclo += 1) {
      clicarPonto(pid, pontoBranco, pronta.innerW, pronta.innerH);
      await esperar(500);
      arrastarSelecao(pid, pronta.linha, pronta.innerW, pronta.innerH);
      await esperar(4000);
      gestos(pid, ['activate']);
      coletor.ultimos.delete('tinta-dialogo');
      const antesCiclo = tamanhoLog();
      gestos(pid, ['cmdshift', '45']);
      const achado = await esperarPayload('tinta-dialogo', antesCiclo, 30000);
      console.log(`DIALOGO ciclo=${ciclo} quote=${resumo(achado?.quote)} lista=${resumo(achado?.itens)}`);
      try {
        if (!achado) throw new Error('payload tinta-dialogo não apareceu');
        validarDialogoNotas(achado, {lado: 'porte', tema: TEMA});
        dialogo = achado;
      } catch (erro) {
        falhas = erro instanceof Error ? erro.message : String(erro);
        gestos(pid, ['key', 'esc']);
        await esperar(1500);
      }
    }
    if (!dialogo) throw new Error(`diálogo de anotações sem o trecho completo após 3 ciclos (${falhas}); log:\n${resumo(lerDeskLogBoot(deslocamento).slice(-2000))}`);
    validarDialogoNotas(dialogo, {lado: 'porte', tema: TEMA});
    fotografar(pid, `tauri-${TEMA}-tinta-dialogo.png`);
    clicarPonto(pid, dialogo.nota, pronta.innerW, pronta.innerH);
    await esperar(400);
    gestos(pid, ['typekey', OBSERVACAO]);
    await esperar(400);
    /* Reserva nomeada: typekey HID pode se perder (visto no escuro) — cada
       nova tentativa de Salvar redigita a observação antes de clicar, com
       ⌘A antes (código 0 do gestos) para a redigitação substituir o texto
       em vez de concatenar duplicado (artefato medido na rodada anterior
       desta recaptura e na fatia seleção/tinta). */
    const payloadLista = await tentarAtePayload('salvar anotação', 'tinta-lista', deslocamento,
      () => {
        clicarPonto(pid, dialogo.nota, pronta.innerW, pronta.innerH);
        gestos(pid, ['cmd', '0']);
        gestos(pid, ['typekey', OBSERVACAO]);
        clicarPonto(pid, dialogo.salvar, pronta.innerW, pronta.innerH);
      }, 45000);
    validarTintaSalva(payloadLista, {lado: 'porte', tema: TEMA});
    console.log(`LISTA ${resumo(payloadLista)}`);
    vereditos.tinta = (payloadLista.itens || []).some((/** @type {string} */ item) => item.includes(OBSERVACAO));
    fotografar(pid, `tauri-${TEMA}-tinta-salva.png`);
    const loja = readFileSync(path.join(RUNTIME, 'estudo/pdf-notes.json'), 'utf8');
    console.log(`LOJA ${loja.includes(OBSERVACAO) ? 'contém a anotação' : 'SEM a anotação'}: ${resumo(loja)}`);
    vereditos.tinta = vereditos.tinta && loja.includes(OBSERVACAO);
    await derrubar(filho, true);
    console.log('MORTO via SIGKILL (persistência posta à prova)');
  } catch (erro) {
    console.log(`BOOT1 FALHOU: ${erro instanceof Error ? erro.message : String(erro)}`);
    await derrubar(filho);
    throw erro;
  }
}

async function boot2() {
  const {filho, deslocamento} = lancarPorte();
  const pid = filho.pid;
  try {
    const pronta = await esperarPayloadComAtivacao('sel-pronta', deslocamento, pid, 120000);
    if (!pronta?.linha) throw new Error('reabertura: sel-pronta não apareceu');
    validarSelecaoAntes(pronta, {lado: 'porte', tema: TEMA});
    await confirmarRelogioProva(deslocamento);
    await esperar(800);
    gestos(pid, ['activate']);
    gestos(pid, ['cmdshift', '45']);
    const lista = await esperarPayload('tinta-lista', deslocamento, 240000);
    if (!lista) throw new Error(`reabertura: tinta-lista não apareceu; log:\n${resumo(lerDeskLogBoot(deslocamento).slice(-2000))}`);
    validarTintaReaberta(lista, {lado: 'porte', tema: TEMA});
    console.log(`REABERTA lista=${resumo(lista)}`);
    vereditos.reaberta = (lista.itens || []).some((/** @type {string} */ item) => item.includes(OBSERVACAO));
    fotografar(pid, `tauri-${TEMA}-tinta-reaberta.png`);
    await derrubar(filho);
  } catch (erro) {
    console.log(`BOOT2 FALHOU: ${erro instanceof Error ? erro.message : String(erro)}`);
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
  prepararApp();
  semearRuntime();
  await boot1();
  await boot2();
  console.log(`RESULTADO ${TEMA} selecao=${vereditos.selecao ? 'ok' : 'FALHOU'} citar=${vereditos.citar ? 'ok' : 'FALHOU'} envio=${vereditos.envio ? 'ok' : 'FALHOU'} tinta=${vereditos.tinta ? 'ok' : 'FALHOU'} reaberta=${vereditos.reaberta ? 'ok' : 'FALHOU'}`);
  const tudoOk = Object.values(vereditos).every(Boolean);
  console.log(tudoOk ? `PROVA B11SEL TAURI ${TEMA} APROVADA` : `PROVA B11SEL TAURI ${TEMA} REPROVADA (ver marcos acima)`);
  process.exitCode = tudoOk ? 0 : 1;
}

principal().catch((erro) => { console.error(erro); process.exitCode = 1; });
