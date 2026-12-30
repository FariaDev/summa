// @ts-check
/* B.11 capturas pendentes — lado 1.5.3 isolada (cópia própria em
   /tmp/summa-b11pend-prova/ref153, HOME/runtime próprios, apagados ao
   fim da fatia). Pares mesmo tamanho: bounds 1191×763 lógicos.
   Frentes: export (SEM LEARNING_DESK_RUNTIME: o host fiel abre o
   diálogo nativo de salvar com destino no vault sintético temporário;
   foto do diálogo + Return/Salvar + toast), mini (#chat-more →
   #chat-mini-menu e #mini-back via CDP), quadro (peça semeada na loja
   da matéria com pieceCallId; abre pelo caminho do botão "Abrir no
   quadro" — import do módulo do renderer, com fallback documentado).
   Uso: node scripts/capturar-153-b11pend.mjs <export|mini|quadro> <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {promisify} from 'node:util';
import path from 'node:path';
import {presetB11pendFiel} from './semente-estado-travado.mjs';
import {lancarAppIsolado, ambienteIsolado, criarBaseIsolada, registrarRaizDaProva} from './isolamento-captura.mjs';
import {fileURLToPath} from 'node:url';

const execFileP = promisify(execFile);
const frente = process.argv[2];
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
if (!['export', 'mini', 'quadro'].includes(frente || '')) {
  throw new Error(`frente inválida: ${frente} (export|mini|quadro)`);
}
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE_PROVA = '/tmp/summa-b11pend-prova';
const ORIGEM_DESK = '/tmp/summa-nativo-ref/desk';
const FONTE = path.join(BASE_PROVA, 'ref153');
const BASE = path.join(BASE_PROVA, `153-${frente}-${tema}`);
const RUNTIME = path.join(BASE, 'runtime');
const HOME_ISO = path.join(BASE, 'home');
/* Base comum (fix-isolamento): registra a raiz para o gancho de
   saída encerrar o `opencode serve` do banco desta prova. */
const iso = criarBaseIsolada('capturar-153-b11pend', BASE);
registrarRaizDaProva(iso, BASE);
const VAULT = path.join(BASE, 'vault-sintetico');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11pend');
const PORTA = 9410 + (tema === 'escuro' ? 10 : 0) + {export: 0, mini: 1, quadro: 2}[frente];
const BIN_ELECTRON = path.join(FONTE, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const T1 = 1780000000000;

const PECA_SINTETICA = {
  kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
  codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '    if (v[i] === alvo) return i;', '  }', '  return -1;', '}'],
  entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
  roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4, 1, 5]); k.linha(1, "comeca no indice 0"); v.marcar(0, "atual"); k.linha(3, "achou o 5 no indice 4"); v.marcar(4, "achado"); }',
};

/** Caminho do fake do OpenCode do repositório. */
function ambiente_fake_path() {
  return process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
}

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Prepara a FONTE própria uma única vez (desk copiado + electron). */
async function prepararFonte() {
  if (existsSync(BIN_ELECTRON)) return;
  mkdirSync(BASE_PROVA, {recursive: true});
  rmSync(FONTE, {recursive: true, force: true});
  cpSync(ORIGEM_DESK, FONTE, {recursive: true});
  await execFileP('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], {cwd: FONTE, timeout: 240000});
  await execFileP('node', ['node_modules/electron/install.js'], {cwd: FONTE, timeout: 240000});
  console.log('fonte própria preparada em', FONTE);
}

/** Envia um comando CDP e devolve o resultado. */
function cdp(ws, id, metodo, params = {}) {
  return new Promise((resolve, reject) => {
    /** @param {MessageEvent} evento */
    const aoReceber = (evento) => {
      const msg = JSON.parse(String(evento.data));
      if (msg.id !== id) return;
      ws.removeEventListener('message', aoReceber);
      if (msg.error) reject(new Error(`${metodo}: ${JSON.stringify(msg.error)}`));
      else resolve(msg.result);
    };
    ws.addEventListener('message', aoReceber);
    ws.send(JSON.stringify({id, method: metodo, params}));
  });
}

/** Avalia uma expressão no alvo CDP. @returns {Promise<any>} */
async function avaliar(ws, idInicial, expressao) {
  const res = await cdp(ws, idInicial, 'Runtime.evaluate', {expression: expressao, returnByValue: true, awaitPromise: true});
  if (res?.exceptionDetails) return null;
  return res?.result?.value ?? null;
}

/** Abre o alvo CDP da página principal pelo trecho da URL. */
async function abrirAlvo(trecho, limiteMs = 90000) {
  const limite = Date.now() + limiteMs;
  for (;;) {
    try {
      const lista = await (await fetch(`http://127.0.0.1:${PORTA}/json/list`)).json();
      const alvo = lista.find((/** @type {any} */ a) => String(a.url || '').includes(trecho));
      if (alvo?.webSocketDebuggerUrl) {
        const ws = new WebSocket(alvo.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
          ws.addEventListener('open', () => resolve(undefined), {once: true});
          ws.addEventListener('error', reject, {once: true});
        });
        return ws;
      }
    } catch { /* CDP ainda subindo */ }
    if (Date.now() > limite) throw new Error(`alvo "${trecho}" não apareceu no CDP`);
    await esperar(400);
  }
}

/** Geometria da janela do pid via janela.swift. @param {number} pid */
async function geometriaJanela(pid) {
  const res = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], {timeout: 60000});
  return String(res.stdout).trim();
}

/** Foto só da janela via screencapture -l. @param {number} pid @param {string} destino */
async function fotografarJanela(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pid)]).catch(() => null);
  await esperar(700);
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  const dims = await execFileP('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', destino]);
  console.log(`foto-janela: ${destino} :: ${String(dims.stdout).replace(/\s+/g, ' ').trim()}`);
}

/** Tecla pelo gestos.swift (key return/escape). @param {number} pid @param {string} tecla */
async function tecla(pid, teclaNome) {
  await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), 'key', teclaNome], {timeout: 60000});
}

await prepararFonte();
mkdirSync(BASE, {recursive: true});
mkdirSync(CAPTURAS, {recursive: true});
const dialogoExport = frente === 'export';
const requireFonte = createRequire(path.join(FONTE, 'package.json'));
const {sessao} = presetB11pendFiel({
  runtime: RUNTIME, homeIso: HOME_ISO, vault: VAULT, base: BASE, tema,
  opencodePath: ambiente_fake_path(), dialogo: dialogoExport, instanteMs: T1,
  criarSessao: (opcoes) => requireFonte('./src/agents/conversations.cjs').createNativeConversation(opcoes),
});
let pecaId = '';
if (frente === 'quadro') {
  const {createActivityStore} = requireFonte('./activity-store.cjs');
  const store = createActivityStore({runtime: RUNTIME});
  const publicado = await store.publish({
    conversationId: sessao, toolCallId: 'call-quadropend',
    spec: {
      title: 'Busca linear', objective: 'Achar o alvo num vetor',
      alternativeMarkdown: 'Busca linear passo a passo', html: '', css: '', js: '',
      peca: PECA_SINTETICA,
    },
    recordPiece: async () => 1,
  });
  pecaId = publicado.id;
  console.log(`peça semeada (quadro): ${pecaId} v${publicado.version} pieceCallId=${publicado.pieceCallId || '(sem)'}`);
}
const preparado = {sessao, pecaId};
const envSpawn = ambienteIsolado(iso, {
  LEARNING_DESK_DIR: FONTE,
  LEARNING_DESK_OPENCODE: ambiente_fake_path(),
  SUMMA_NO_REDIRECT: '1',
  ...(dialogoExport ? {} : {LEARNING_DESK_RUNTIME: RUNTIME}),
});
/* userData temporário SEMPRE (não só no modo diálogo): sem a flag o
   Electron lê o userData real no macOS (incidente de 12/12). */
const argsElectron = [FONTE, `--user-data-dir=${path.join(BASE, 'userdata')}`, `--remote-debugging-port=${PORTA}`, '--no-sandbox', '--lang=pt-BR'];
const filho = lancarAppIsolado(iso, BIN_ELECTRON, argsElectron, {
  env: envSpawn, stdio: ['ignore', 'pipe', 'pipe'],
});
const log = [];
filho.stderr.on('data', (pedaco) => log.push(String(pedaco)));
filho.stdout.on('data', (pedaco) => log.push(String(pedaco)));

/** Encerra o processo da prova (SIGTERM, depois SIGKILL). */
async function derrubar() {
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await esperar(900);
  if (filho.exitCode === null && filho.signalCode === null) {
    try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
    await esperar(400);
  }
}

let ws = null;
const resumo = [];
try {
  ws = await abrirAlvo('index.html');
  const limiteMesa = Date.now() + 90000;
  let mesaPronta = false;
  while (Date.now() < limiteMesa && !mesaPronta) {
    mesaPronta = await avaliar(ws, 800, `(() => !!document.querySelector('#palette-field') && document.querySelectorAll('#course-tabs button').length > 0)()`) === true;
    if (!mesaPronta) await esperar(500);
  }
  console.log(`mesa pronta: ${mesaPronta ? 'sim' : 'NÃO (timeout)'}`);
  if (!mesaPronta) throw new Error('a mesa da 1.5.3 não ficou pronta');
  /* Guarda de isolamento: a mesa tem de mostrar a matéria sintética e
     nenhum marcador do uso real (o HOME sozinho não isolou o userData). */
  const guarda = await avaliar(ws, 799, `document.body.innerText.includes('Estudo (B.1)')`);
  console.log(`guarda de isolamento (matéria sintética visível): ${guarda === true ? 'sim' : 'NÃO'}`);
  if (guarda !== true) throw new Error('guarda de isolamento falhou: matéria sintética não visível — abortando sem fotografar');
  await esperar(2500);
  const novidades = await avaliar(ws, 801, `(() => {
    const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').trim() === 'Entendi' && x.offsetParent !== null);
    if (!b) return 'sem aviso';
    b.click();
    return 'clicou Entendi';
  })()`).catch((e) => `erro cdp: ${e.message}`);
  console.log(`aviso novidades: ${novidades}`);
  await esperar(900);

  if (frente === 'export') {
    /* Abre o ⋯ e clica "Exportar conversa..." — o host fiel abre o
       diálogo nativo de salvar (destino: <vault sintético>/Summa). */
    await avaliar(ws, 8015, `document.querySelector('#chat-more')?.click()`);
    let clicada = '';
    const limiteItem = Date.now() + 30000;
    while (Date.now() < limiteItem && !clicada) {
      clicada = await avaliar(ws, 802, `(() => {
        const item = [...document.querySelectorAll('#chat-more-pop button')]
          .find((b) => /export/i.test(b.textContent || ''));
        if (!item) return '';
        item.click();
        return 'clicou: ' + item.textContent.trim();
      })()`) || '';
      if (!clicada) await esperar(400);
    }
    if (!clicada) {
      const despejo = await avaliar(ws, 8029, `(() => {
        const pop = document.querySelector('#chat-more-pop');
        return {
          pop: pop ? pop.innerHTML.slice(0, 400) : '(sem #chat-more-pop)',
          botoes: [...document.querySelectorAll('#chat-more-pop button')].map((b) => b.textContent.trim().slice(0, 60)),
          mais: !!document.querySelector('#chat-more'),
        };
      })()`);
      console.log(`export pelo ⋯: item ausente; despejo=${JSON.stringify(despejo)}`);
      clicada = 'item exportar não apareceu';
    }
    console.log(`export pelo ⋯: ${clicada}`);
    resumo.push(`export clicado: ${clicada}`);
    if (!String(clicada).startsWith('clicou')) throw new Error(`item exportar não clicável: ${clicada}`);
    await esperar(2200);
    const cheio = path.join(BASE, `153-${tema}-export-dialogo-cheio.png`);
    await fotografarJanela(filho.pid, cheio);
    resumo.push(`foto diálogo (cheia, recorte manual depois): ${cheio}`);
    /* Salvar: clique real no botão do painel (fração calibrada na foto
       do painel compacto, bounds fixos) com Return de reserva. */
    const destinoArquivos = path.join(VAULT, 'Summa');
    const listarExportados = () => (existsSync(destinoArquivos) ? readdirSync(destinoArquivos) : []);
    await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(filho.pid), 'activate', 'click', '0.605', '0.577', 'wait', '1500'], {timeout: 60000});
    await esperar(1200);
    let arquivos = listarExportados();
    if (arquivos.length === 0) {
      await tecla(filho.pid, 'return');
      const limiteSalvar = Date.now() + 6000;
      while (arquivos.length === 0 && Date.now() < limiteSalvar) {
        await esperar(500);
        arquivos = listarExportados();
      }
    }
    resumo.push(`arquivos em vault/Summa após Salvar: ${JSON.stringify(arquivos)}`);
    console.log(resumo[resumo.length - 1]);
    const toast = await avaliar(ws, 803, `document.querySelector('#toast')?.textContent?.trim() || ''`);
    resumo.push(`toast: ${JSON.stringify(toast)}`);
    console.log(resumo[resumo.length - 1]);
    /* Foto do toast SEM a espera de ativação (o aviso expira em ~2 s):
       o app já está ativo do clique em Salvar. */
    {
      const [wid] = (await geometriaJanela(filho.pid)).split(/\s+/);
      const destinoToast = path.join(CAPTURAS, `153-${tema}-export-toast.png`);
      await execFileP('screencapture', ['-x', '-o', '-l', wid, destinoToast]);
      console.log(`foto-janela (toast, sem espera): ${destinoToast}`);
    }
    if (arquivos.length === 0) throw new Error('Return não salvou no vault sintético (painel sem foco?)');
  } else if (frente === 'mini') {
    console.log(`janela: ${await geometriaJanela(filho.pid)}`);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `153-${tema}-mini-desligada.png`));
    await avaliar(ws, 8015, `document.querySelector('#chat-more')?.click()`);
    let clicado = '';
    const limiteMiniItem = Date.now() + 30000;
    while (Date.now() < limiteMiniItem && !clicado) {
      clicado = await avaliar(ws, 802, `(() => {
        const item = document.querySelector('#chat-mini-menu');
        if (!item) return '';
        item.click();
        return 'clicou #chat-mini-menu';
      })()`) || '';
      if (!clicado) await esperar(400);
    }
    if (!clicado) clicado = '#chat-mini-menu não apareceu';
    console.log(`mini pelo ⋯: ${clicado}`);
    resumo.push(`mini clicado: ${clicado}`);
    let ligada = false;
    const limiteMini = Date.now() + 20000;
    while (Date.now() < limiteMini && !ligada) {
      ligada = await avaliar(ws, 803, `document.body.classList.contains('mini-mode') && window.innerWidth === 360`) === true;
      if (!ligada) await esperar(400);
    }
    const tamLigada = await avaliar(ws, 804, `window.innerWidth + 'x' + window.innerHeight`);
    resumo.push(`mini ligada (inner ${tamLigada}): ${ligada ? 'sim' : 'NÃO'}`);
    console.log(resumo[resumo.length - 1]);
    if (!ligada) throw new Error('mini-mode não ligou na fiel (janela não encolheu a 360)');
    await esperar(1200);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `153-${tema}-mini-ligada.png`));
    await avaliar(ws, 805, `document.querySelector('#mini-back')?.click()`);
    await esperar(1500);
    const tamDesligada = await avaliar(ws, 806, `window.innerWidth + 'x' + window.innerHeight`);
    resumo.push(`após voltar (inner ${tamDesligada})`);
    console.log(resumo[resumo.length - 1]);
  } else {
    /* quadro: registra a peça no protocolo em memória e abre pelo
       caminho do botão (módulo do renderer); fallback: host direto +
       clique na aba Livre — os marcos vão para o resumo. */
    const registro = await avaliar(ws, 802, `(async () => { try { const sc = await window.desk.activityScope(); const r = await window.desk.activityRead({id: ${JSON.stringify(preparado.pecaId)}, version: 1, scopeRef: sc.scopeRef}); return 'registrado: ' + r.item.title + ' conv=' + sc.conversationId; } catch (e) { return 'erro: ' + e.message; } })()`);
    console.log(`activityRead: ${registro}`);
    resumo.push(`activityRead: ${registro}`);
    const abertura = await avaliar(ws, 803, `(async () => {
      const id = ${JSON.stringify(preparado.pecaId)};
      for (const caminho of ['./src/study/quadro/quadro-open.mjs', './study/quadro/quadro-open.mjs']) {
        try {
          const m = await import(caminho);
          await m.openPieceInQuadro(id);
          return 'openPieceInQuadro via ' + caminho;
        } catch (e) { /* tenta o próximo caminho */ }
      }
      const r = await window.desk.quadroOpenFromCourse(id);
      document.querySelector('#course-tabs button[data-id="mesa-free"]')?.click();
      return 'host direto + aba Livre: ' + JSON.stringify(r).slice(0, 160);
    })()`);
    console.log(`abertura quadro: ${abertura}`);
    resumo.push(`abertura: ${abertura}`);
    let aberta = false;
    const limiteQuadro = Date.now() + 60000;
    while (Date.now() < limiteQuadro && !aberta) {
      aberta = await avaliar(ws, 804, `document.querySelector('#course-tabs button[aria-selected="true"]')?.dataset?.id === 'mesa-free' && document.body.innerText.includes('Atividade: Busca linear')`) === true;
      if (!aberta) await esperar(500);
    }
    resumo.push(`quadro Livre com a peça: ${aberta ? 'sim' : 'NÃO (timeout)'}`);
    console.log(resumo[resumo.length - 1]);
    if (!aberta) {
      const diag = await avaliar(ws, 809, `(() => ({
        mainClass: document.querySelector('#main')?.className || '',
        abaAtiva: document.querySelector('#course-tabs button[aria-selected="true"]')?.dataset?.id || '',
        trecho: document.body.innerText.slice(0, 600),
        iframes: [...document.querySelectorAll('iframe')].map((f) => (f.getAttribute('srcdoc') || '').slice(0, 80)),
      }))()`);
      console.log(`diagnóstico quadro: ${JSON.stringify(diag)}`);
      resumo.push(`diagnóstico: ${JSON.stringify(diag)}`);
      await fotografarJanela(filho.pid, path.join(BASE, `153-${tema}-quadro-falha.png`));
      throw new Error('a peça não apareceu no quadro da Livre (fiel)');
    }
    await esperar(1800);
    await fotografarJanela(filho.pid, path.join(CAPTURAS, `153-${tema}-quadro.png`));
  }
} finally {
  const destinoLog = path.join(CAPTURAS, `153-${tema}-${frente}.log`);
  writeFileSync(destinoLog, [`frente=${frente} tema=${tema}`, ...resumo].join('\n') + '\n');
  console.log(`--- resumo ${frente} em ${destinoLog} ---`);
  for (const linha of resumo) console.log(linha);
  await derrubar();
  try { ws?.close(); } catch { /* já fechado */ }
}


