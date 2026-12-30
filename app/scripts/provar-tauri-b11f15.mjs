// @ts-check
/* B.11 fatia 15 — lado porte (WKWebView real): gestos do LEITOR com CGEvent
   de verdade — ⌘+/⌃+ (zoom por teclado), Ctrl+roda (zoom pela roda),
   cliques por coordenada no menu Mais opções (página escura, girar) e no
   item do sumário. A sonda do shim (SUMMA_NATIVO_LADO_PROVA=leitor) só lê
   o DOM e publica marcos/retângulos; este script dispara os gestos entre
   um marco e outro e fotografa a janela (antes/depois por gesto).
   Bundle copiado para base própria em /tmp; HOME/runtime isolados; o PDF
   com outline é gerado aqui (gerar-pdf-outline-b11f15.mjs).
   Uso: node scripts/provar-tauri-b11f15.mjs <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {gerarPdfComOutline} from './gerar-pdf-outline-b11f15.mjs';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE_PROVA = '/tmp/summa-b11f15-prova';
const BASE = path.join(BASE_PROVA, `tauri-${tema}`);
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11f15');
const APP_NOVO = path.join(BASE_PROVA, 'SummaTauriB11F15.app');
const BUNDLE = path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const BIN = path.join(APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const PDF_OUTLINE = path.join(BASE, 'livro-outline.pdf');
// kVK_ANSI_Equal / kVK_ANSI_Minus (gestos.swift cmd/ctrlkey recebem o código).
const TECLA_IGUAL = '24';
const TECLA_MENOS = '27';

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {number} pid @returns {Promise<string>} */
function geometriaJanela(pid) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], (erro, saida) => {
      if (erro) return reject(erro);
      const texto = String(saida).trim();
      if (!texto) return reject(new Error(`janela.swift: nenhuma janela do pid ${pid}`));
      resolve(texto);
    });
  });
}

/** @param {number} pid @param {string} destino */
async function fotografarJanela(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`foto-janela: ${destino}`);
}

/** @param {number} pid @param {...string} operacoes @returns {Promise<void>} */
function gestos(pid, ...operacoes) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), ...operacoes], (erro, _saida, stderr) => {
      if (erro) reject(new Error(`gestos falhou: ${stderr}`));
      else resolve();
    });
  });
}

if (!existsSync(BUNDLE)) throw new Error(`bundle ausente: ${BUNDLE} (tauri build antes)`);
// B11F15_REUSA_APP=1 reaproveita a cópia já feita por uma corrida encadeada
// com build: o bundle compartilhado pode ser sobrescrito por outras fatias
// entre o build e a prova, e a cópia em /tmp é a que tem a sonda modo leitor.
if (!process.env.B11F15_REUSA_APP) {
  rmSync(APP_NOVO, {recursive: true, force: true});
  cpSync(BUNDLE, APP_NOVO, {recursive: true});
}
mkdirSync(BASE, {recursive: true});
mkdirSync(CAPTURAS, {recursive: true});
writeFileSync(PDF_OUTLINE, gerarPdfComOutline());

const runtime = path.join(BASE, 'casca');
const iso = criarBaseIsolada('provar-tauri-b11f15');
rmSync(runtime, {recursive: true, force: true});
mkdirSync(path.join(runtime, 'estudo'), {recursive: true});
const PASTA_CURSO = path.join(runtime, 'curso-b1');
mkdirSync(path.join(PASTA_CURSO, 'material'), {recursive: true});
/* No modo config o boot só abre pdfs[0] da biblioteca do curso
   (construirDadosIniciais); o PDF de partida da env só vale no legado.
   A cópia em material/ é a via fiel do usuário (livro na matéria). */
writeFileSync(path.join(PASTA_CURSO, 'material', 'livro-outline.pdf'), gerarPdfComOutline());
function ambiente_fake_path() {
  return process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
}
writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify({
  vaultPath: '', runtimePath: runtime, piPath: '', claudePath: '', xournalPath: '',
  opencodePath: ambiente_fake_path(),
  courses: [{id: 'curso-b1', name: 'Cálculo ILucas', path: PASTA_CURSO, color: '#graphite'}],
  hiddenCourses: [],
})}\n`);
writeFileSync(path.join(runtime, 'estado.json'), `${JSON.stringify({
  theme: tema === 'escuro' ? 'dark' : 'light',
  chatWidth: 390, pdfSplit: 0.5,
  passivityNotice: true,
  /* O portão do leitor (P1/P2) só lê PDF do conjunto concedido
     (estado/contas B.7/concessões): sem este `pdfs` a sonda morre no
     "Choose a PDF..." — a semente fiel já trazia o seu. */
  pdfs: [{
    path: path.join(PASTA_CURSO, 'material', 'livro-outline.pdf'),
    page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false,
    cursoId: 'curso-b1',
  }],
  releaseNotesSeen: '1.5.3',
})}\n`);
// Janela deslocada para x=-420: na posição 120,29 os cliques HID nos
// itens do popover caem sob janelas de sistema em camadas superiores
// (UserNotificationCenter/Wacom) e nunca chegam ao WKWebView — medido
// (diag20/21: zona morta no centro da tela; deslocada, o clique pega).
// A captura -l pega a janela inteira mesmo fora da tela.
writeFileSync(path.join(runtime, 'janela-limites.json'), `${JSON.stringify({x: Number(process.env.B11F15_SEED_X ?? -420), y: 29, width: 1100, height: 700})}\n`);

const homeIso = path.join(BASE, 'home');
rmSync(homeIso, {recursive: true, force: true});
mkdirSync(homeIso, {recursive: true});
const ambiente = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1',
  SUMMA_NATIVO_CASCA_DIR: runtime,
  SUMMA_NATIVO_TEMA: tema,
  SUMMA_NATIVO_TUTOR_FAKE: '1',
  SUMMA_NATIVO_LADO_PROVA: 'leitor',
  SUMMA_NATIVO_CASCA_PDF: PDF_OUTLINE,
  SUMMA_NATIVO_FAKE_OPENCODE: ambiente_fake_path(),
  FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
});
mkdirSync(ambiente.TMPDIR, {recursive: true});
conferirSementeSintetica(runtime, 'Cálculo ILucas');
const filho = lancarAppIsolado(iso, BIN, [], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
const log = [];
filho.stderr.on('data', (pedaco) => log.push(String(pedaco)));
filho.stdout.on('data', (pedaco) => log.push(String(pedaco)));

/** @returns {Promise<void>} */
async function derrubar() {
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await esperar(900);
  if (filho.exitCode === null && filho.signalCode === null) {
    try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
    await esperar(400);
  }
}

/** O desk.log do runtime isolado (linhas SUMMA_CASCA do shim). */
function lerDeskLog() {
  try {
    return readFileSync(path.join(runtime, 'desk.log'), 'utf8');
  } catch {
    return '';
  }
}

/** Log combinado legível: linhas JSON do desk.log viram o `msg`
    (o payload da sonda chega com escape aninhado) e o resto do
    escape (\" vira ") é desfeito para os marcos casarem. */
function textoCombinado() {
  const linhas = `${lerDeskLog()}\n${log.join('')}`.split('\n').map((linha) => {
    if (!linha.startsWith('{"area"')) return linha;
    try {
      return JSON.parse(linha).msg ?? linha;
    } catch {
      return linha;
    }
  });
  return linhas.join('\n').replaceAll('\\"', '"');
}

/** Remonta o último payload fatiado da sonda (`rótulo n/total pedaço`)
    e devolve o objeto; null enquanto incompleto ou inválido. */
function ultimoPayload(texto, rotulo) {
  const padrao = new RegExp(`sondaLeitor15 "${rotulo} (\\d+)/(\\d+) (.*)`, 'g');
  const achados = [...texto.matchAll(padrao)];
  const ultimo = achados.findLast((m) => Number(m[1]) === Number(m[2]));
  if (!ultimo) return null;
  const total = Number(ultimo[2]);
  /* Cada pedaço capturado termina com a aspa de fechamento do detalhe
     do log; tira uma por pedaço antes de remontar. */
  const pedacos = achados.slice(-total).map((m) => m[3].replace(/"$/, ''));
  if (pedacos.length !== total) return null;
  const bruto = pedacos.join('');
  try {
    return JSON.parse(bruto);
  } catch {
    return null;
  }
}

/** Espera um payload fatiado completo da sonda; devolve o objeto ou null. */
async function esperarPayload(rotulo, limiteMs = 60000) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    const payload = ultimoPayload(textoCombinado(), rotulo);
    if (payload) return payload;
    await esperar(400);
  }
  return null;
}

let janelaGeo = {wid: 0, x: 0, y: 0, w: 0, h: 0};

/** Fração (da janela) do centro CSS publicado pela sonda. */
function fracaoDe(centroCss, innerW, innerH) {
  const deslocY = janelaGeo.h - innerH;
  return [
    String(Math.min(0.99, Math.max(0.01, centroCss.x / janelaGeo.w))),
    String(Math.min(0.99, Math.max(0.01, (deslocY + centroCss.y) / janelaGeo.h))),
  ];
}

/** Espera ok ou FALHOU do marco; devolve 'ok', 'falhou' ou 'timeout'. */
const contagemMarcos = new Map();

/** Quantas vezes o marcador aparece no log combinado. */
function contarMarcador(texto, marcador) {
  return texto.split(marcador).length - 1;
}

async function esperarDesfecho(marcoOk, marcoFalha, limiteMs = 30000) {
  const fim = Date.now() + limiteMs;
  const baseOk = contagemMarcos.get(marcoOk) ?? 0;
  const baseFalha = contagemMarcos.get(marcoFalha) ?? 0;
  while (Date.now() < fim) {
    const texto = textoCombinado();
    if (contarMarcador(texto, marcoOk) > baseOk) return 'ok';
    if (contarMarcador(texto, marcoFalha) > baseFalha) return 'falhou';
    await esperar(400);
  }
  return 'timeout';
}

/** Apaga os marcos já vistos para a próxima espera não casar com o passado. */
function limparMarcos(marcadores) {
  const texto = textoCombinado();
  for (const marcador of marcadores) contagemMarcos.set(marcador, contarMarcador(texto, marcador));
}

/** Clique real no porte: drag no mesmo ponto. Medido na sonda: o `click`
    direto do gestos entrega só pointerdown/mousedown no WKWebView; o drag
    sintetiza pointerup/mouseup/click completos sobre o alvo. */
async function clicar(fracoes) {
  await gestos(filho.pid, 'drag', fracoes[0], fracoes[1], fracoes[0], fracoes[1], 'wait', '400');
}

/** Clica numa fração da janela até o desfecho da sonda (ok/falhou) ou
    esgotar as tentativas. Sob contenção de GUI o clique HID pode perder
    a janela; repetir é seguro enquanto o marco não saiu. */
async function clicarAteDesfecho(fracoes, marcoOk, marcoFalha, tentativas = 3) {
  let desfecho = 'timeout';
  for (let t = 0; t < tentativas && desfecho !== 'ok' && desfecho !== 'falhou'; t += 1) {
    await clicar(fracoes);
    desfecho = await esperarDesfecho(marcoOk, marcoFalha, 6000);
  }
  return desfecho;
}

/** Repete a ação em intervalo curto até o marco sair ou o limite acabar.
    A sonda espera cada gesto por 30 s; repetir o clique/roda dentro dessa
    janela é o que salva a prova sob contenção das outras fatias (o clique
    HID perdido não deixa rastro, mas o próximo acerta). Parar no ok evita
    toggle duplo; repetir clique em item é seguro porque o primeiro clique
    que pega fecha o popover e os seguintes caem na página. */
async function tentarAteMarco(acao, marcoOk, marcoFalha, limiteMs = 35000, intervaloMs = 2500) {
  const fim = Date.now() + limiteMs;
  let desfecho = 'timeout';
  while (desfecho === 'timeout' && Date.now() < fim) {
    await acao();
    desfecho = await esperarDesfecho(marcoOk, marcoFalha, intervaloMs);
  }
  return desfecho;
}

/** Clica no botão Mais opções até a sonda publicar o payload do menu. */
async function abrirMenu(fracoes, rotulo) {
  // Loop apertado: clicar a cada ~2 s maximiza as chances dentro da espera
  // de 45 s da sonda pelo menu aberto (a versão com espera de 6 s deixou
  // passar a janela do menu-rects2 na corrida clara anterior).
  let payload = null;
  for (let t = 0; t < 10 && !payload; t += 1) {
    await clicar(fracoes);
    payload = await esperarPayload(rotulo, 1500);
    if (!payload) await esperar(300);
  }
  return payload;
}

/* Desfechos != ok viram exit 1 (revisão Shim 2.2): método/entrada efetivos
   são marcos próprios — o fallback (Ctrl+=, p.2) nunca absolve a falha do
   gesto principal (Cmd+=, p.12). */
const falhas = [];
try {
  const limiteJanela = Date.now() + 45000;
  let geo = '';
  for (;;) {
    geo = await geometriaJanela(filho.pid).catch(() => '');
    if (geo) break;
    if (Date.now() > limiteJanela) throw new Error(`janela não apareceu; log: ${log.join('').slice(-600)}`);
    await esperar(500);
  }
  const [, limites] = geo.split(/\s+/);
  const [gx, gy, gw, gh] = limites.split(',').map(Number);
  janelaGeo = {wid: Number(geo.split(/\s+/)[0]), x: gx, y: gy, w: gw, h: gh};
  console.log(`janela: ${geo}`);
  await esperar(2000);

  const pronta = await esperarPayload('pronta', 120000);
  if (!pronta) throw new Error('sondaLeitor15 pronta não apareceu');
  if (!pronta?.viewport) throw new Error(`pronta sem viewport: ${JSON.stringify(pronta)}`);
  console.log(`sonda pronta: zoom=${pronta.zoom} pagina=${pronta.pagina} inner=${pronta.innerW}x${pronta.innerH}`);
  await esperar(1500);
  await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-antes.png`));

  // Ponto do viewport NA TELA: o centro do payload (302,428) cai fora com
  // a janela em x=-420 (zoom-tecla/roda falharam na corrida do exec-230).
  // Usa um ponto 35% à direita do centro, ainda dentro da página.
  const fracViewport = [
    (pronta.viewport.x + Math.round(pronta.viewport.w * 0.35)) / janelaGeo.w,
    ((janelaGeo.h - pronta.innerH) + pronta.viewport.y) / janelaGeo.h,
  ];
  const fracMore = fracaoDe(pronta.more, pronta.innerW, pronta.innerH);
  // Gesto 1: zoom por teclado. Clique no palco primeiro (o leitor lembrado
  // é o último clicado/rolado, pdf.mjs). ⌘= e, se o WKWebView o engolir, ⌃=.
  await clicar(fracViewport);
  limparMarcos(['zoom-tecla-ok', 'zoom-tecla FALHOU']);
  let desfechoTecla = await tentarAteMarco(
    () => gestos(filho.pid, 'cmd', TECLA_IGUAL), 'zoom-tecla-ok', 'zoom-tecla FALHOU', 20000, 3000);
  let metodoTecla = 'cmd';
  if (desfechoTecla !== 'ok') {
    falhas.push('zoom-tecla: gesto principal Cmd+= falhou (fallback Ctrl+= não é sinônimo)');
    console.log(`zoom-tecla via ⌘= : ${desfechoTecla}; tentando Ctrl+=`);
    limparMarcos(['zoom-tecla-ok', 'zoom-tecla FALHOU']);
    desfechoTecla = await tentarAteMarco(
      () => gestos(filho.pid, 'ctrlkey', TECLA_IGUAL), 'zoom-tecla-ok', 'zoom-tecla FALHOU', 20000, 3000);
    metodoTecla = 'ctrl';
  }
  console.log(`gesto zoom-tecla (${metodoTecla}=): ${desfechoTecla}`);
  if (desfechoTecla === 'ok') {
    await esperar(1500);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-zoom-tecla.png`));
    limparMarcos(['zoom-tecla-volta-ok', 'zoom-tecla-volta FALHOU']);
    const volta = await tentarAteMarco(
      () => gestos(filho.pid, metodoTecla === 'cmd' ? 'cmd' : 'ctrlkey', TECLA_MENOS),
      'zoom-tecla-volta-ok', 'zoom-tecla-volta FALHOU', 35000, 3000);
    console.log(`gesto zoom-tecla volta: ${volta}`);
    if (volta !== 'ok') falhas.push('zoom-tecla: volta ao 100% falhou');
  }

  // Gesto 2: zoom por Ctrl+roda sobre o palco. No macOS o wheel1 positivo
  // do CGEvent chega como deltaY<0 no DOM (aproxima) — medido no lado
  // fiel; o mesmo sinal vale aqui e a sonda confirma pelo rótulo.
  await clicar(fracViewport);
  limparMarcos(['zoom-roda-ok', 'zoom-roda FALHOU']);
  const desfechoRoda = await tentarAteMarco(
    () => gestos(filho.pid, 'ctrlscroll', ...fracViewport, '120', 'wait', '300'),
    'zoom-roda-ok', 'zoom-roda FALHOU', 35000, 3000);
  console.log(`gesto zoom-roda (Ctrl+roda): ${desfechoRoda}`);
  if (desfechoRoda !== 'ok') falhas.push('zoom-roda: roda não ampliou');
  if (desfechoRoda === 'ok') {
    await esperar(1500);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-zoom-roda.png`));
    limparMarcos(['zoom-roda-volta-ok', 'zoom-roda-volta FALHOU']);
    const voltaRoda = await tentarAteMarco(
      () => gestos(filho.pid, 'ctrlscroll', ...fracViewport, '-120'),
      'zoom-roda-volta-ok', 'zoom-roda-volta FALHOU', 35000, 3000);
    console.log(`gesto zoom-roda volta: ${voltaRoda}`);
    if (voltaRoda !== 'ok') falhas.push('zoom-roda: volta ao 100% falhou');
  }

  if (process.env.B11F15_SO_ZOOM === '1') {
    console.log('so-zoom: encerrando depois dos gestos de zoom');
    await derrubar();
    process.exit(falhas.length ? 1 : 0);
  }

  let menuParaSumario = null;
  // Gesto 3: página escura pelo menu Mais opções > Página escura. A sonda
  // publica os retângulos da 2ª abertura só depois da volta; a volta usa
  // os retângulos da 1ª (mesmo leiaute) e reabre para o sumário.
  const menu1 = await abrirMenu(fracMore, 'menu-rects');
  console.log(`menu-rects(1): ${menu1 ? 'ok' : 'NÃO'}`);
  if (!menu1?.invert) falhas.push('menu-rects(1): retângulos do menu ausentes');
  if (menu1?.invert) {
    limparMarcos(['escura-ok', 'escura FALHOU']);
    const desfechoEscura = await tentarAteMarco(
      () => clicar(fracaoDe(menu1.invert, menu1.innerW, menu1.innerH)),
      'escura-ok', 'escura FALHOU', 50000, 2500);
    console.log(`gesto escura (menu): ${desfechoEscura}`);
    if (desfechoEscura !== 'ok') falhas.push('página escura: clique não confirmou');
    if (desfechoEscura === 'ok') {
      await esperar(1200);
      await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-escura.png`));
      limparMarcos(['escura-volta-ok', 'escura-volta FALHOU']);
      // Duas fases: abrir o menu com um clique no more que PEGA (medido
      // pelo evento-more click no log; o par more+invert às cegas falhava
      // porque o more só entregava pointerdown e o invert caía na página),
      // depois clicar o item em loop até a sonda confirmar a volta.
      const clicksMore = () => textoCombinado().split('evento-more click').length - 1;
      const baseMore = clicksMore();
      for (let t = 0; t < 8 && clicksMore() === baseMore && !textoCombinado().includes('escura-volta-ok'); t += 1) {
        await clicar(fracaoDe(menu1.more, menu1.innerW, menu1.innerH));
        await esperar(600);
      }
      const desfechoVolta = await tentarAteMarco(
        () => clicar(fracaoDe(menu1.invert, menu1.innerW, menu1.innerH)),
        'escura-volta-ok', 'escura-volta FALHOU', 50000, 2500);
      console.log(`gesto escura volta: ${desfechoVolta}`);
      if (desfechoVolta !== 'ok') falhas.push('página escura: volta ao claro falhou (fallback menu-rects2 não é sinônimo)');
      if (desfechoVolta === 'ok') {
        // Mesmo loop do menu-rects(1): um clique único perdia a janela
        // do popover sob contenção de GUI e a falha grudava mesmo com o
        // fallback abrindo o menu logo depois (revisão paridade F1).
        menuParaSumario = await abrirMenu(fracMore, 'menu-rects2');
      }
    }
  }

  // Gesto 4: sumário — o menu já está aberto da volta (menu-rects2);
  // clique em Sumário e favoritos e na entrada da página 12.
  if (!menuParaSumario?.nav) {
    // A escura falhou antes da volta ou a reabertura perdeu a janela:
    // abre o menu para a sonda publicar os retângulos da vez do sumário.
    menuParaSumario = await abrirMenu(fracMore, 'menu-rects2');
    console.log(`menu-rects(2) via fallback: ${menuParaSumario ? 'ok' : 'NÃO'}`);
  }
  // A falha só conta se nem o caminho principal nem o fallback acharam
  // os retângulos — com o menu aberto e o sumário clicado, a checagem
  // cumpriu o papel dela (revisão paridade F1).
  if (!menuParaSumario?.nav) falhas.push('menu-rects(2): retângulos do menu ausentes para o sumário');
  const menuSumario = menuParaSumario;
  if (menuSumario?.nav) {
    let sumario = null;
    const limiteSumario = Date.now() + 50000;
    while (!sumario && Date.now() < limiteSumario) {
      if (textoCombinado().includes('popover do sumário não abriu')) break;
      await clicar(fracaoDe(menuSumario.nav, menuSumario.innerW, menuSumario.innerH));
      sumario = await esperarPayload('sumario-rects', 2500);
    }
    console.log(`sumario-rects: ${sumario ? JSON.stringify(sumario.entradas?.map((e) => `${e.titulo}#${e.pagina}`)) : 'NÃO'}`);
    if (!sumario) falhas.push('sumário: popover não abriu (sem sumario-rects)');
    if (sumario) {
      await esperar(800);
      await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-sumario-painel.png`));
      if (process.env.B11F15_DIAG_SUMARIO === '1') {
        // Diagnóstico da zona morta na faixa das entradas: captura a região
        // da tela sob a entrada p.12 (composto de cima, sem -l) e clica um
        // ponto de controle na página, na mesma altura do popover, para
        // separar "popover fechado" de "clique não chega à webview".
        const e12 = sumario.entradas?.find((e) => e.pagina === '12' && e.centro);
        if (e12) {
          const deslocY2 = janelaGeo.h - sumario.innerH;
          const rx = Math.round(janelaGeo.x + e12.centro.x);
          const ry = Math.round(janelaGeo.y + deslocY2 + e12.centro.y);
          const destinoFaixa = path.join(CAPTURAS, `tauri-${tema}-diag-faixa.png`);
          await execFileP('screencapture', ['-x', '-o', `-R${rx},${ry},${e12.centro.w},${e12.centro.h}`, destinoFaixa]);
          console.log(`diag-faixa: ${rx},${ry},${e12.centro.w},${e12.centro.h} -> ${destinoFaixa}`);
          for (let i = 0; i < 3; i += 1) {
            await clicar(fracaoDe({ x: 1200, y: e12.centro.y }, sumario.innerW, sumario.innerH));
            await esperar(700);
          }
          console.log('diag controle clicado em inner (1200, y-da-entrada)');
          for (let i = 0; i < 3; i += 1) {
            await clicar(fracaoDe({ ...e12.centro, x: e12.centro.x + 16 }, sumario.innerW, sumario.innerH));
            await esperar(700);
          }
          console.log('diag entrada p.12 dx=16 clicada 3x');
        }
        await derrubar();
        process.exit(falhas.length ? 1 : 0);
      }
      const entrada12 = sumario.entradas?.find((e) => e.pagina === '12' && e.centro);
      const entrada2 = sumario.entradas?.find((e) => e.pagina === '2' && e.centro);
      if (!entrada12) falhas.push('sumário: entrada principal p.12 ausente do outline');
      if (entrada12 || entrada2) {
        // `centro` da sonda é o retângulo (x,y,w,h) e fracaoDe usa o canto
        // dele. Com a janela em x=-420, os pontos dx=0 (tela x=14, beirada
        // do Dock) e dx=120 (tela 134,315) caíram em zona morta de tela e
        // nenhum evento chegou à webview (medido no desk.log). Sonda vários
        // dx dentro do botão (312px) e, se a p.12 seguir morta, usa a
        // entrada Capítulo 1 (p.2), que prova o mesmo salto por outline.
        limparMarcos(['sumario-ok', 'sumario FALHOU']);
        const tentativas = [];
        if (entrada12) for (const dx of [16, 60, 120, 220]) tentativas.push({ entrada: entrada12, dx, rotulo: `p.12 dx=${dx}` });
        if (entrada2) for (const dx of [16, 120, 220]) tentativas.push({ entrada: entrada2, dx, rotulo: `p.2 dx=${dx}` });
        let desfechoSumario = 'timeout';
        let vencedoraSumario = null;
        for (const tentativa of tentativas) {
          desfechoSumario = await tentarAteMarco(
            () => clicar(fracaoDe({ ...tentativa.entrada.centro, x: tentativa.entrada.centro.x + tentativa.dx }, sumario.innerW, sumario.innerH)),
            'sumario-ok', 'sumario FALHOU', 9000, 2500);
          console.log(`sumario tentativa ${tentativa.rotulo}: ${desfechoSumario}`);
          if (desfechoSumario === 'ok') { vencedoraSumario = tentativa.rotulo; break; }
        }
        console.log(`gesto sumario (clique em entrada do outline): ${desfechoSumario}`);
        if (desfechoSumario !== 'ok') falhas.push('sumário: clique na entrada não confirmou');
        if (desfechoSumario === 'ok' && vencedoraSumario?.startsWith('p.2')) {
          falhas.push('sumário: principal p.12 falhou; salto provado só pela entrada p.2 (marco próprio, não sinônimo)');
        }
        if (desfechoSumario === 'ok') {
          await esperar(1500);
          await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-sumario-depois.png`));
        }
      }
    }
    // Gesto 5: girar pelo menu Mais opções > Girar (3ª abertura).
    limparMarcos(['girar-ok', 'girar FALHOU']);
    const menu3Loop = await abrirMenu(fracaoDe(menuSumario.more, menuSumario.innerW, menuSumario.innerH), 'menu-rects3');
    console.log(`menu-rects(3): ${menu3Loop ? 'ok' : 'NÃO'}; menu1=${menu1 ? 'ok' : '—'}`);
    if (!menu3Loop?.rotate) falhas.push('menu-rects(3): retângulo de Girar ausente');
    if (menu3Loop?.rotate) {
      const desfechoGirar = await tentarAteMarco(
        () => clicar(fracaoDe(menu3Loop.rotate, menu3Loop.innerW, menu3Loop.innerH)),
        'girar-ok', 'girar FALHOU', 50000, 2500);
      console.log(`gesto girar (menu): ${desfechoGirar}`);
      if (desfechoGirar !== 'ok') falhas.push('girar: clique no item não confirmou');
      if (desfechoGirar === 'ok') {
        await esperar(1500);
        await fotografarJanela(filho.pid, path.join(CAPTURAS, `tauri-${tema}-girar.png`));
      }
    }
  }
} finally {
  await derrubar();
  const linhas = `${lerDeskLog()}\n${log.join('')}`.split('\n')
    .filter((l) => /sondaLeitor15|SUMMA_CASCA.*leitor/i.test(l));
  console.log(`--- log filtrado (${linhas.length} linhas) ---`);
  for (const linha of linhas.slice(-40)) console.log(linha);
}
if (falhas.length) {
  console.log(`FALHOU (${falhas.length}): ${falhas.join('; ')}`);
  process.exit(1);
}
