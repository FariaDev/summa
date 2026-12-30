// @ts-check
/* B.11 capturas editor (P0/P1/P2) — prova no PORTE Tauri (bundle
   assinado), nos dois temas. Fluxo: boot virgem com o painel vazio →
   botão "Abrir" da folha vazia (clique HID; mesmo handler do item
   "Abrir PDF…" do seletor)
   → o caminho volta pela costura de prova `SUMMA_NATIVO_CASCA_ESCOLHA`
   (o diálogo nativo real é provado à parte no item B.6 do PARIDADE;
   aqui o gesto de abrir é o mesmo do lado fiel) → anotar com tinta
   logo em seguida (arrasto, ⌘⇧N, digitação, Salvar) → SIGKILL →
   reabertura com a anotação na lista. A sonda `leitor-sel` do shim só
   lê o DOM (fase `sel-vazia` nova nesta fatia).
   Uso: node scripts/provar-tauri-b11editor.mjs claro|escuro
   EDITOR_DIAG=1 como no script da fiel. */
import {spawn, spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {gerarPdfComOutline} from './gerar-pdf-outline-b11f15.mjs';
import {lancarAppIsolado, ambienteIsolado, criarBaseIsolada, registrarDirCascaDaProva, registrarRaizDaProva} from './isolamento-captura.mjs';
import {calcularInicioArrastoSelecao, resolverAppOrigemPorte} from './par-telas/selecao-apoio.mjs';
import {semearRuntimeB11Editor} from './semente-estado-travado.mjs';

const RAIZ_PORT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11editor');
const PROVA = '/tmp/summa-editor-prova-tauri';
const ITEM_DESLOC_Y = Number(process.env.EDITOR_ITEM_DESLOC_Y || 25);
const DIAG = process.env.EDITOR_DIAG === '1';
const APP_ORIGEM = resolverAppOrigemPorte(process.env.SUMMA_PORTE_BIN, process.env.HOME || '');
const APP_NOVO = path.join(PROVA, 'SummaTauriB11Editor.app');
const BIN = path.join(APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const FAKE = path.join(RAIZ_PORT, 'testes-fakes/fake-opencode.mjs');
const GESTOS = path.join(RAIZ_PORT, 'scripts/gestos.bin');
const ATIVAR_APP = path.join(RAIZ_PORT, 'scripts/ativar-app.swift');
const TEMA = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const TEMA_NOME = TEMA === 'escuro' ? 'dark' : 'light';
const RUNTIME = path.join(PROVA, `tauri-${TEMA}`, 'casca');
/* PDF sintético fora da matéria, devolvido pela costura de diálogo. */
const PDF_AULA = path.join(RUNTIME, 'avulso/livro-outline.pdf');
const HOME_PROVA = path.join(PROVA, `home-tauri-${TEMA}`);
/* Base comum (fix-isolamento): raiz + pasta da casca registradas
   para o gancho de saída encerrar o serve e apagar o
   armazenamento webview desta prova. */
const iso = criarBaseIsolada('provar-tauri-b11editor', PROVA);
registrarRaizDaProva(iso, PROVA);
registrarDirCascaDaProva(iso, RUNTIME);
const DESK_LOG = path.join(RUNTIME, 'desk.log');
const OBSERVACAO = 'rever o teorema desta pagina';
const ORIGEM = '(livro-outline.pdf, p. 1)';

const esperar = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));
const resumo = (/** @type {unknown} */ valor) => JSON.stringify(valor)?.slice(0, 400);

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
    const texto = readFileSync(DESK_LOG, 'utf8');
    return texto.length > deslocamento ? texto.slice(deslocamento) : '';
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
  const filho = lancarAppIsolado(iso, BIN, ['-AppleShowScrollBars', 'WhenScrolling'], {
    detached: true,
    env: ambienteIsolado(iso, {
      SUMMA_NATIVO_CASCA: '1',
      SUMMA_NATIVO_CASCA_DIR: RUNTIME,
      SUMMA_NATIVO_LADO_PROVA: 'leitor-sel',
      SUMMA_NATIVO_CASCA_ESCOLHA: PDF_AULA,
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

async function derrubar(/** @type {any} */ filho, /** @type {boolean} */ sigkill = false) {
  try { filho.kill(sigkill ? 'SIGKILL' : 'SIGTERM'); } catch { /* já saiu */ }
  await esperar(sigkill ? 1200 : 2500);
  const r = spawnSync('/usr/bin/pgrep', ['-P', String(filho.pid)], {encoding: 'utf8'});
  for (const pid of (r.stdout || '').split('\n').map(Number).filter((n) => n > 0)) {
    try { process.kill(pid, 'SIGKILL'); } catch { /* já saiu */ }
  }
  try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
}

const vereditos = {aberta: false, tinta: false, reaberta: false};

async function boot1() {
  const {filho, deslocamento} = lancarPorte();
  const pid = filho.pid;
  try {
    const vazia = await esperarPayloadComAtivacao('sel-vazia', deslocamento, pid, 120000);
    await esperar(600);
    fotografar(pid, `tauri-${TEMA}-vazia.png`);
    if (!vazia?.abrir) throw new Error(`sonda sel-vazia sem botão Abrir; log:\n${resumo(lerDeskLogBoot(deslocamento).slice(-2000))}`);
    console.log(`VAZIA abrir=${resumo(vazia.abrir)} seletor=${resumo(vazia.seletor)} paineis=${vazia.numeroPaineis}`);
    /* Abrir pelo botão "Abrir" da folha vazia (onOpenFile → openFile,
       o mesmo caminho do item "Abrir PDF…" do seletor): clique HID;
       a costura devolve o caminho sintético e o shim concede no ato
       (fluxo P0), sem save do painel no meio. */
    clicarPonto(pid, vazia.abrir, vazia.innerW, vazia.innerH);
    await esperar(1500);
    if (DIAG) fotografar(pid, `diag-dialogo-${TEMA}.png`);
    const pronta = await esperarPayloadComAtivacao('sel-pronta', deslocamento, pid, 120000);
    if (!pronta?.linha) throw new Error(`sonda sel-pronta não apareceu; log:\n${resumo(lerDeskLogBoot(deslocamento).slice(-2000))}`);
    console.log(`ABERTA linha=${resumo(pronta.linha)} zoom=${pronta.zoom} inner=${pronta.innerW}x${pronta.innerH}`);
    vereditos.aberta = true;
    await esperar(600);
    fotografar(pid, `tauri-${TEMA}-aberta.png`);
    /* Tinta: nova seleção + ⌘⇧N abre o diálogo com o trecho preenchido.
       A espera após o arrasto é longa (4 s): com 900 ms o diálogo abriu
       duas vezes com o trecho vazio nesta janela menor (o snapshot da
       seleção ainda não tinha assentado), e o preencher via
       "usar selecao" em seguida crescia o layout, deixando velhos os
       retângulos publicados no payload — digitar/Salvar caíam fora. */
    /* Um arrasto por ciclo, verificado pelo trecho do diálogo: repetir
       o arrasto às cegas degradou a seleção completa a 2 caracteres numa
       rodada (o ⌘⇧N abriu com o trecho "ca" e o Salvar nunca assentou).
       Ciclo: arrasto → ⌘⇧N → payload tinta-dialogo; trecho sem
       "Fundamentos" fecha com Esc e recomeça. */
    let dialogo = null;
    for (let ciclo = 1; ciclo <= 3 && !dialogo; ciclo += 1) {
      const antesCiclo = tamanhoLog();
      arrastarSelecao(pid, pronta.linha, pronta.innerW, pronta.innerH);
      await esperar(2000);
      gestos(pid, ['activate']);
      gestos(pid, ['cmdshift', '45']);
      const achado = await esperarPayload('tinta-dialogo', antesCiclo, 60000);
      console.log(`CICLO ${ciclo}: quote=${resumo(achado?.quote)}`);
      if (achado?.nota && String(achado.quote || '').includes('Fundamentos')) dialogo = achado;
      else {
        gestos(pid, ['key', 'esc']);
        await esperar(1500);
      }
    }
    if (!dialogo?.nota) throw new Error('diálogo de anotações não abriu com o trecho completo após 3 ciclos');
    const deslocAposDialogo = tamanhoLog();
    if (!dialogo?.nota) throw new Error(`diálogo de anotações não abriu; log:\n${resumo(lerDeskLogBoot(deslocamento).slice(-2000))}`);
    console.log(`DIALOGO quote=${resumo(dialogo.quote)} lista=${resumo(dialogo.itens)}`);
    if (!String(dialogo.quote || '').includes('Fundamentos') && dialogo.usar) {
      clicarPonto(pid, dialogo.usar, pronta.innerW, pronta.innerH);
      await esperar(800);
      /* O preencher cresce o diálogo e move os campos: aguarda a
         republicação da sonda com os retângulos assentados (a partir do
         deslocamento de antes do clique, para não perder a republicação
         que assenta sozinha) e passa a usar esses pontos. */
      coletor.ultimos.delete('tinta-dialogo');
      const fresco = await esperarPayload('tinta-dialogo', deslocAposDialogo, 30000);
      if (fresco?.nota) dialogo = fresco;
      console.log(`DIALOGO fresco quote=${resumo(dialogo.quote)}`);
    }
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
    await esperar(800);
    gestos(pid, ['activate']);
    gestos(pid, ['cmdshift', '45']);
    const lista = await esperarPayload('tinta-lista', deslocamento, 240000);
    if (!lista) throw new Error(`reabertura: tinta-lista não apareceu; log:\n${resumo(lerDeskLogBoot(deslocamento).slice(-2000))}`);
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
  semearRuntimeB11Editor({
    lado: 'porte', raiz: RUNTIME, tema: TEMA, opencodePath: FAKE, homeProva: HOME_PROVA, pdfAula: gerarPdfComOutline(),
  });
  await boot1();
  await boot2();
  console.log(`RESULTADO ${TEMA} aberta=${vereditos.aberta ? 'ok' : 'FALHOU'} tinta=${vereditos.tinta ? 'ok' : 'FALHOU'} reaberta=${vereditos.reaberta ? 'ok' : 'FALHOU'}`);
  const tudoOk = Object.values(vereditos).every(Boolean);
  console.log(tudoOk ? `PROVA B11EDITOR TAURI ${TEMA} APROVADA` : `PROVA B11EDITOR TAURI ${TEMA} REPROVADA (ver marcos acima)`);
  process.exitCode = tudoOk ? 0 : 1;
}

principal().catch((erro) => { console.error(erro); process.exitCode = 1; });
