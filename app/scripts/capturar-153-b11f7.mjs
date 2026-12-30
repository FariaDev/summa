// @ts-check
/* B.11 fatia 7 (DECISÃO nº 12, item B7#2), lado fiel: produz o par da
   tela de confirmação de importação da Summa 1.5.3 isolada por um
   caminho que não é o CDP no diálogo — o início do fluxo é o diálogo
   nativo do Electron (`showOpenDialog`, NSOpenPanel no macOS), que a
   fatia 3 declarou não dirigível por CDP. Aqui o clique que abre o
   diálogo é real no renderer (CDP Input por coordenada no botão
   "Adicionar livro"), e o painel nativo é dirigido de fora: foto da
   tela + da(s) janela(s) do pid (scripts/janelas.swift), tentativa de
   leitura da árvore AX (osascript/System Events, logada) e clique por
   coordenada absoluta no botão Abrir (scripts/gestos.swift clickabs),
   com reserva de teclado (Cmd+Shift+G + caminho + Enter) se o painel
   temar. A confirmação no renderer é então fotografada da janela
   (scripts/janela.swift + screencapture -l, padrão das fatias 5/6).
   Fonte isolada em ~/Library/Caches/summa-nativo/casca-b11f7-prova/
   ref153 (ditto de /tmp/summa-nativo-ref/desk + npm ci + install.js
   do electron, uma vez), HOME/runtime próprios, o mesmo PDF sintético
   da fatia 3 (importado-teste.pdf, títulos → origem `titulos` →
   confirmação). Uso: node scripts/capturar-153-b11f7.mjs <claro|escuro>
   [dialogo]. O modo `dialogo` (revisão da fatia 7 a pedido do
   orquestrador) só recaptura a foto do painel: navega o NSOpenPanel
   para uma pasta que contém SÓ o PDF sintético (pasta-dialogo-b11f7
   na BASE da prova) antes de fotografar — sem tocar nas fotos de
   confirmação — e fecha o painel no Cancelar. */
import {spawn, execFile} from 'node:child_process';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import url from 'node:url';
import {promisify} from 'node:util';

import {gerarPdfSintetico} from './gerar-pdf-sintetico.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const RAIZ_PORT = path.dirname(path.dirname(url.fileURLToPath(import.meta.url)));
const RAIZ_SCRIPTS = path.join(RAIZ_PORT, 'scripts');
const BASE = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b11f7-prova');
const FONTE = path.join(BASE, 'ref153');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas');
const tema = (process.argv[2] || '').trim().toLowerCase();
if (!['claro', 'escuro'].includes(tema)) {
  console.error('uso: node scripts/capturar-153-b11f7.mjs <claro|escuro> [dialogo]');
  process.exit(2);
}
const RUNTIME = path.join(BASE, `runtime153-${tema}`);
const iso = criarBaseIsolada('capturar-153-b11f7');
const HOME_ISO = path.join(BASE, `home153-${tema}`);
const PASTA_CURSO = path.join(RUNTIME, 'curso-b11f7');
const LOG = path.join(BASE, `log153-${tema}.txt`);
const PDF_SINTETICO = path.join(BASE, 'importado-teste.pdf');
const PASTA_DIALOGO = path.join(BASE, 'pasta-dialogo-b11f7');
const modoDialogo = (process.argv[3] || '').trim().toLowerCase() === 'dialogo';
const FOTO_DIALOGO = `153-b11f7-dialogo-nativo-${tema}.png`;
const FOTO_CONFIRMACAO = `153-b11f7-confirmacao-${tema}.png`;

/** @param {string} texto */
const registrar = (/** @type {string} */ texto) => { console.log(texto); fs.appendFileSync(LOG, `${texto}\n`); };
/** @param {number} ms */
const esperar = (/** @type {number} */ ms) => new Promise((/** @type {(v: void) => void} */ r) => setTimeout(r, ms));

/** @param {number} inicio */
function acharPortaLivre(inicio) {
  return new Promise((/** @type {(v: number) => void} */ resolve, /** @type {(e: Error) => void} */ reject) => {
    const servidor = net.createServer();
    servidor.once('error', () => { servidor.close(() => acharPortaLivre(inicio + 1).then(resolve, reject)); });
    servidor.listen(inicio, '127.0.0.1', () => {
      const endereco = servidor.address();
      const porta = endereco && typeof endereco === 'object' ? endereco.port : inicio;
      servidor.close(() => resolve(porta));
    });
  });
}

function preparar() {
  if (!fs.existsSync(path.join(FONTE, 'node_modules/electron/dist/Electron.app'))) {
    throw new Error(`cópia isolada da 1.5.3 não preparada em ${FONTE}. Prepare uma vez: ditto /tmp/summa-nativo-ref/desk ${FONTE} && (cd ${FONTE} && npm ci && node node_modules/electron/install.js)`);
  }
  fs.rmSync(RUNTIME, {recursive: true, force: true});
  fs.mkdirSync(HOME_ISO, {recursive: true});
  fs.mkdirSync(path.join(RUNTIME, 'tmp'), {recursive: true});
  fs.mkdirSync(PASTA_CURSO, {recursive: true});
  fs.mkdirSync(CAPTURAS, {recursive: true});
  fs.writeFileSync(PDF_SINTETICO, gerarPdfSintetico());
  /* Pasta do modo `dialogo`: contém SÓ o PDF sintético, para a foto do
     painel não mostrar nome/miniatura de arquivo real. */
  fs.rmSync(PASTA_DIALOGO, {recursive: true, force: true});
  fs.mkdirSync(PASTA_DIALOGO, {recursive: true});
  fs.copyFileSync(PDF_SINTETICO, path.join(PASTA_DIALOGO, 'importado-teste.pdf'));
  const conversations = createRequire(path.join(FONTE, 'package.json'))('./src/agents/conversations.cjs');
  const sessao = conversations.createNativeConversation({runtime: RUNTIME, courseId: 'curso-b1', engine: 'opencode'});
  const desk = {
    courseId: 'curso-b1', session: sessao,
    courseStates: {'curso-b1': {session: sessao, sessions: [{path: sessao}]}},
    theme: tema === 'escuro' ? 'dark' : 'light',
    uiLanguage: 'pt-BR',
    /* Sem isto o modal "Novidades" cobre a estante na primeira abertura. */
    releaseNotesSeen: '1.5.3',
    pdfs: [],
  };
  fs.writeFileSync(path.join(RUNTIME, 'desk.json'), JSON.stringify(desk));
  fs.writeFileSync(path.join(RUNTIME, 'config.json'), `${JSON.stringify({
    vaultPath: RUNTIME,
    courses: [{
      id: 'curso-b1', name: 'Cálculo ILucas', path: PASTA_CURSO, folder: PASTA_CURSO,
      workspaceId: 'curso-b1', kind: 'course',
      live: {structure: [{id: 'leitura-1', label: 'Enunciado', type: 'pdf'}]},
    }],
    desk: {panels: {'curso-b1': [{label: 'Enunciado', toggle: 'Formulário'}]}},
  }, null, 2)}\n`);
  fs.writeFileSync(LOG, '');
  registrar(`semente fiel b11f7 (${tema}): matéria curso-b1, tema ${tema}, sem livros; PDF sintético em ${PDF_SINTETICO}`);
}

/** @param {any} ws @param {number} id @param {string} method @param {object} [params] */
function enviar(ws, id, method, params = {}) {
  return new Promise((/** @type {(v: any) => void} */ resolve, /** @type {(e: Error) => void} */ reject) => {
    enviar.pendentes.set(id, {resolve, reject});
    ws.send(JSON.stringify({id, method, params}));
  });
}
/** @type {Map<number, {resolve: (v: any) => void, reject: (e: Error) => void}>} */
enviar.pendentes = new Map();

/** @param {any} ws @param {string} expressao */
async function avaliar(ws, expressao) {
  const resultado = await enviar(ws, Math.floor(Math.random() * 1e9), 'Runtime.evaluate', {
    expression: expressao, returnByValue: true, awaitPromise: true,
  });
  if (resultado?.exceptionDetails) throw new Error(`CDP evaluate falhou: ${JSON.stringify(resultado.exceptionDetails).slice(0, 300)}`);
  return resultado?.result?.value;
}

/** Espera a condição valer no DOM pintado (poll curto). */
async function esperarNoDom(ws, nome, condicao, limiteMs = 90000) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    let valor = null;
    try { valor = await avaliar(ws, condicao); } catch { /* renderer acordando */ }
    if (valor) return true;
    await esperar(400);
  }
  registrar(`tempo esgotado esperando: ${nome}`);
  return false;
}

/** Centro do elemento pintado, em coordenadas CSS da viewport.
    Espera (poll curto) o elemento ganhar tamanho: a aba pode existir
    no DOM antes de pintar (modal das Novidades por cima na 1ª vez). */
async function centroDoElemento(ws, expressaoAlvo) {
  const fim = Date.now() + 30000;
  while (Date.now() < fim) {
    const centro = await avaliar(ws, `(() => {
      const alvo = ${expressaoAlvo};
      if (!alvo) return null;
      alvo.scrollIntoView({block: 'center', inline: 'center'});
      const r = alvo.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      return {x: r.left + r.width / 2, y: r.top + r.height / 2};
    })()`);
    if (centro) return centro;
    await esperar(400);
  }
  return null;
}

/* Clique real por coordenada no renderer (CDP Input): é o gesto que
   dispara o fluxo fiel inteiro, inclusive o diálogo nativo. */
async function clicarPorCoordenada(ws, rotulo, expressaoAlvo) {
  const centro = await centroDoElemento(ws, expressaoAlvo);
  if (!centro) throw new Error(`alvo do clique não achado: ${rotulo}`);
  const idBase = Math.floor(Math.random() * 1e9);
  await enviar(ws, idBase + 1, 'Input.dispatchMouseEvent', {type: 'mouseMoved', x: centro.x, y: centro.y});
  await enviar(ws, idBase + 2, 'Input.dispatchMouseEvent', {type: 'mousePressed', x: centro.x, y: centro.y, button: 'left', clickCount: 1});
  await enviar(ws, idBase + 3, 'Input.dispatchMouseEvent', {type: 'mouseReleased', x: centro.x, y: centro.y, button: 'left', clickCount: 1});
  registrar(`clique por coordenada no renderer em "${rotulo}" @ (${centro.x.toFixed(0)}, ${centro.y.toFixed(0)})`);
}

/** @param {number} pid @returns {Promise<Array<{numero: number, x: number, y: number, largura: number, altura: number}>>} */
async function listarJanelas(pid) {
  const saida = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'janelas.swift'), String(pid)], {timeout: 30000});
  return String(saida.stdout).split('\n').map((linha) => linha.trim()).filter(Boolean).map((linha) => {
    const [numero, limites] = linha.split(/\s+/);
    const [x, y, largura, altura] = limites.split(',').map(Number);
    return {numero: Number(numero), x, y, largura, altura};
  });
}

/** @param {number} pid @returns {Promise<number>} */
async function janelaPrincipal(pid) {
  const saida = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], {timeout: 30000});
  return Number(String(saida.stdout).trim().split(/\s+/)[0]) || 0;
}

/** @param {string} destino */
async function fotografarTela(destino) {
  await execFileP('screencapture', ['-x', '-o', destino], {timeout: 30000});
  registrar(`foto da tela: ${destino}`);
}

/** @param {number} pid @param {string} destino */
async function fotografarJanela(pid, destino) {
  const wid = await janelaPrincipal(pid);
  if (!wid) throw new Error(`janela.swift não achou janela do pid ${pid}`);
  await execFileP('screencapture', ['-x', '-o', '-l', String(wid), destino], {timeout: 30000});
  registrar(`foto da janela ${wid}: ${destino}`);
}

/** Centro em pontos da pílula destacada da folha "Go to:" na foto da
    tela (scripts/achar-pilula.swift), ou null se não achar. A região
    é a janela da folha estendida para baixo: os bounds dela incluem
    área invisível acima do branco (corridas 2-5). */
async function acharPilula(foto, folha) {
  const saida = await execFileP('swift', [
    path.join(RAIZ_SCRIPTS, 'achar-pilula.swift'), foto,
    String(folha.x), String(folha.y), String(folha.x + folha.largura), String(folha.y + folha.altura + 80), '2',
  ], {timeout: 60000});
  const [x, y] = String(saida.stdout).trim().split(/\s+/).map(Number);
  return Number.isFinite(x) && Number.isFinite(y) && x > 0 && y > 0 ? {x, y} : null;
}

/** Gestos de sistema na janela do pid (scripts/gestos.swift). */
async function gestos(pid, ...operacoes) {
  const saida = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), ...operacoes], {timeout: 60000});
  const linha = String(saida.stderr).trim().split('\n').filter(Boolean).pop();
  if (linha) registrar(`gestos: ${linha}`);
}

/* Tentativa AX (caminho 3): lê a árvore do System Events para o
   processo do app isolado. O erro exato (TCC ou outro) vai ao log —
   esta tentativa nunca derruba o fluxo principal. */
async function tentarArvoreAx() {
  const script = [
    'tell application "System Events"',
    '  set procs to every process whose background only is false',
    '  set nomes to name of procs',
    '  return nomes',
    'end tell',
  ].join('\n');
  try {
    const saida = await execFileP('osascript', ['-e', script], {timeout: 30000});
    registrar(`AX/System Events: processos visíveis: ${String(saida.stdout).trim()}`);
  } catch (erro) {
    const detalhe = erro && typeof erro === 'object' && 'stderr' in erro ? String(/** @type {any} */ (erro).stderr).trim() : String(erro);
    registrar(`AX/System Events BLOQUEADO: ${detalhe.slice(0, 500)}`);
  }
}

async function main() {
  preparar();
  const electron = path.join(FONTE, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
  const porta = await acharPortaLivre(19300 + (process.pid % 4000));
  const env = ambienteIsolado(iso, {LEARNING_DESK_RUNTIME: RUNTIME});
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.SUMMA_NATIVO_TEMA_CLARO;
  delete env.SUMMA_NATIVO_TEMA_ESCURO;
  registrar(`fiel 1.5.3 b11f7: tema=${tema} runtime=${RUNTIME} porta=${porta}`);
  const filho = lancarAppIsolado(iso, electron, [FONTE, ...argumentosElectronIsolados(iso), `--remote-debugging-port=${porta}`], {env, detached: true, stdio: ['ignore', 'pipe', 'pipe']});
  let saidaProcesso = '';
  filho.stdout?.on('data', (/** @type {Buffer} */ d) => { saidaProcesso += d.toString(); });
  filho.stderr?.on('data', (/** @type {Buffer} */ d) => { saidaProcesso += d.toString(); });
  const fotos = {};
  let dialogoOk = false;
  let confirmacaoOk = false;
  try {
    let alvo = null;
    const fimAlvos = Date.now() + 90000;
    while (!alvo && Date.now() < fimAlvos) {
      try {
        const alvos = await fetch(`http://127.0.0.1:${porta}/json/list`).then((r) => r.json());
        alvo = (alvos || []).find((/** @type {any} */ a) => a.type === 'page' && /Summa/.test(a.title || ''));
      } catch { /* porta subindo */ }
      if (!alvo) await esperar(500);
    }
    if (!alvo) throw new Error('a página principal não apareceu no CDP');
    const ws = new WebSocket(alvo.webSocketDebuggerUrl);
    await new Promise((/** @type {(v: void) => void} */ resolve, /** @type {(e: Error) => void} */ reject) => {
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', (/** @type {any} */ evento) => reject(new Error(`CDP websocket: ${evento.message || 'erro'}`)));
      ws.addEventListener('message', (/** @type {any} */ evento) => {
        try {
          const mensagem = JSON.parse(String(evento.data));
          const pendente = mensagem.id && enviar.pendentes.get(mensagem.id);
          if (pendente) {
            enviar.pendentes.delete(mensagem.id);
            if (mensagem.error) pendente.reject(new Error(`CDP ${mensagem.error.message || 'erro'}`));
            else pendente.resolve(mensagem.result);
          }
        } catch { /* evento sem id */ }
      });
    });
    registrar('boot fiel ok no CDP; gestos por coordenada a partir daqui');
    const boot = await esperarNoDom(ws, 'boot (aba Livros)', `!![...document.querySelectorAll('button, .aba')].find((el) => (el.innerText || el.textContent || '').includes('Livros'))`, 90000);
    if (!boot) throw new Error('boot da 1.5.3 não completou (sem aba Livros)');
    exigirMateriaSintetica(String(await avaliar(ws, `document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), 'Cálculo ILucas');
    const botaoEntendi = `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Entendi' && b.offsetParent !== null)`;
    if (await avaliar(ws, `!!(${botaoEntendi})`)) {
      await clicarPorCoordenada(ws, 'Entendi (novidades)', botaoEntendi);
      await esperar(800);
    }
    const abaLivros = `document.querySelector('#course-tabs button[data-id="/livros"]') || [...document.querySelectorAll('button, .aba')].find((el) => (el.innerText || el.textContent || '').trim().startsWith('Livros'))`;
    if (!await esperarNoDom(ws, 'aba Livros clicável', `!!(${abaLivros})`, 30000)) throw new Error('aba Livros não apareceu');
    await clicarPorCoordenada(ws, 'aba Livros', abaLivros);
    const botaoAdicionar = `document.querySelector('.livros-adicionar')`;
    if (!await esperarNoDom(ws, 'botão Adicionar livro', `!!(${botaoAdicionar})`, 60000)) throw new Error('botão Adicionar livro não apareceu na estante');
    /* O clique real em "Adicionar livro" chama livrosImportar →
       showOpenDialog no processo principal: a partir daqui o CDP não
       dirige mais nada; quem dirige é o gesto de sistema. */
    await clicarPorCoordenada(ws, 'Adicionar livro', botaoAdicionar);
    registrar('diálogo nativo disparado pelo clique real; fotografando e procurando o painel…');

    /* Espera o painel aparecer como janela do pid (pode ser janela
       própria do NSOpenPanel ou folha anexa à principal). */
    const pid = filho.pid || 0;
    let dialogo = null;
    let janelasVistas = [];
    const fimDialogo = Date.now() + 30000;
    while (Date.now() < fimDialogo) {
      janelasVistas = await listarJanelas(pid).catch(() => []);
      const principal = janelasVistas[0];
      dialogo = janelasVistas.find((j) => principal && (j.numero !== principal.numero))
        || (janelasVistas.length > 1 ? janelasVistas[1] : null);
      if (dialogo) break;
      await esperar(600);
    }
    registrar(`janelas do pid ${pid}: ${JSON.stringify(janelasVistas)}`);
    await fotografarTela(path.join(BASE, `153-b11f7-dialogo-tela-${tema}.png`)).catch((e) => registrar(`foto da tela falhou: ${e.message}`));
    await tentarArvoreAx();

    /* Modo `dialogo`: cola o caminho da PASTA sintética (só o PDF
       dentro), para navegar até ela sem selecionar/abrir arquivo. */
    const caminhoPdf = modoDialogo ? PASTA_DIALOGO : PDF_SINTETICO;
    const aindaAberto = async () => {
      const lista = await listarJanelas(pid).catch(() => []);
      return dialogo ? lista.some((j) => j.numero === dialogo.numero) : lista.length > 1;
    };
    if (dialogo) {
      /* No modo `dialogo` a foto inicial (pasta lembrada pelo sistema,
         que pode ser real do usuário) vai só para a BASE da prova; a
         foto entregue é a posterior, já na pasta sintética. */
      const fotoDialogo = modoDialogo
        ? path.join(BASE, `153-b11f7-dialogo-antes-${tema}.png`)
        : path.join(CAPTURAS, FOTO_DIALOGO);
      const tirou = await execFileP('screencapture', ['-x', '-o', '-l', String(dialogo.numero), fotoDialogo], {timeout: 30000})
        .then(() => fs.existsSync(fotoDialogo)).catch(() => false);
      if (!modoDialogo) fotos[FOTO_DIALOGO] = tirou;
      registrar(`foto do painel (janela ${dialogo.numero}): ${fotoDialogo} (${tirou})`);
      /* O Abrir nasce desabilitado enquanto nenhum arquivo está
         selecionado (foto da fatia), então selecionar vem antes do
         clique: foco no painel (clique no rodapé vazio à direita da
         barra lateral, que não seleciona arquivo) → Cmd+Shift+G
         ("Ir para a pasta") → caminho do PDF sintético colado com
         Cmd+V (o `type` unicode do gestos.swift não chega a campo
         nativo — lição da B.10 com o WKWebView; o clipboard do usuário
         é salvo e restaurado) → Enter navega e seleciona → clique
         por coordenada no Abrir, agora habilitado. Cada etapa é
         fotografada na BASE para o log visual do caminho. */
      const pontoFoco = {x: Math.round(dialogo.x + 400), y: Math.round(dialogo.y + dialogo.altura - 28)};
      const pontoAbrir = {x: Math.round(dialogo.x + dialogo.largura - 70), y: Math.round(dialogo.y + dialogo.altura - 30)};
      registrar(`focando o painel em (${pontoFoco.x}, ${pontoFoco.y}); Abrir fica em (${pontoAbrir.x}, ${pontoAbrir.y})`);
      const clipboardAnterior = await execFileP('pbpaste', {timeout: 10000}).then((s) => String(s.stdout)).catch(() => '');
      await new Promise((/** @type {(v: void) => void} */ resolve) => {
        const copia = spawn('pbcopy', [], {stdio: ['pipe', 'ignore', 'ignore']});
        copia.on('close', () => resolve());
        copia.stdin?.end(caminhoPdf);
      });
      try {
        await gestos(pid, 'clickabs', String(pontoFoco.x), String(pontoFoco.y), 'wait', '700', 'cmdshift', '5', 'wait', '1500')
          .catch((e) => registrar(`cmdshift+G falhou: ${e.message}`));
        await fotografarTela(path.join(BASE, `153-b11f7-apos-g-${tema}.png`)).catch(() => null);
        await gestos(pid, 'cmd', '9', 'wait', '2200').catch((e) => registrar(`colar caminho falhou: ${e.message}`));
        const fotoDigitar = path.join(BASE, `153-b11f7-apos-digitar-${tema}.png`);
        await fotografarTela(fotoDigitar).catch(() => null);
        /* Enter sozinho com o foco no campo não confirma a folha
           (corrida 2: foto apos-enter idêntica à apos-digitar),
           Tab+Enter coincidiu com o Finder na frente (corrida 4) e
           Seta+Enter falhou na corrida 5. Cliques chutados na pílula
           caíam no campo de texto (bounds da folha incluem área
           invisível e variavam com a animação), então o centro da
           pílula vem dos pixels da foto recém-tirada
           (scripts/achar-pilula.swift) e o clique é único, nele. */
        const folhaAtual = (await listarJanelas(pid).catch(() => [])).find((j) => j.numero !== dialogo.numero && j.numero !== janelasVistas[0]?.numero);
        const pilula = folhaAtual ? await acharPilula(fotoDigitar, folhaAtual).catch(() => null) : null;
        registrar(`pílula do destino na foto: ${JSON.stringify(pilula)} (folha ${JSON.stringify(folhaAtual)})`);
        if (pilula && await aindaAberto()) {
          /* Um clique só ativa a completion no campo (foto
             apos-destino da corrida 6: pílula rolada, folha aberta);
             o segundo clique no mesmo ponto mirado navega. */
          await gestos(pid, 'clickabs', String(pilula.x), String(pilula.y), 'wait', '350', 'clickabs', String(pilula.x), String(pilula.y), 'wait', '1800').catch((e) => registrar(`clickabs na pílula falhou: ${e.message}`));
          registrar(`folha "Go to:" segue aberta após o clique duplo na pílula: ${(await listarJanelas(pid).catch(() => [])).length > 2}`);
        }
        if ((await listarJanelas(pid).catch(() => [])).length > 2 && await aindaAberto()) {
          await gestos(pid, 'key', 'down', 'wait', '600', 'key', 'return', 'wait', '1800').catch((e) => registrar(`down+enter falhou: ${e.message}`));
        } else if (!await aindaAberto()) {
          registrar('painel fora da tela atual antes dos gestos da folha (outra sessão/espaço na frente): gestos suprimidos');
        }
      } finally {
        await new Promise((/** @type {(v: void) => void} */ resolve) => {
          const restaura = spawn('pbcopy', [], {stdio: ['pipe', 'ignore', 'ignore']});
          restaura.on('close', () => resolve());
          restaura.stdin?.end(clipboardAnterior);
        });
        registrar('clipboard do usuário restaurado ao valor anterior à colagem');
      }
      await fotografarTela(path.join(BASE, `153-b11f7-apos-enter-${tema}.png`)).catch(() => null);
      registrar(`painel segue aberto após Enter no caminho: ${await aindaAberto()}`);
      /* Se a folha "Go to:" seguir aberta após a pílula e o
         Seta+Enter, um segundo Enter é a última reserva antes do
         Abrir (cliques chutados na pílula caíam no campo de texto —
         fotos apos-destino das corridas 2 e 3, cursor no campo). */
      if ((await listarJanelas(pid).catch(() => [])).length > 2) {
        registrar('folha "Go to:" ainda aberta: tentando Enter outra vez');
        await gestos(pid, 'key', 'return', 'wait', '1800').catch((e) => registrar(`segundo enter falhou: ${e.message}`));
        await fotografarTela(path.join(BASE, `153-b11f7-apos-destino-${tema}.png`)).catch(() => null);
      }
      if (modoDialogo && await aindaAberto()) {
        /* Com caminho de PASTA, o clique duplo no centro da pílula só
           ativa o breadcrumb (corrida 1 da revisão: folha aberta, painel
           ainda em Downloads). O alvo que navega é o segmento final em
           negrito, à direita do centro achado por pixels: clica nele
           com remira por foto a cada tentativa até a folha fechar. */
        for (let tentativaFolha = 1; tentativaFolha <= 3; tentativaFolha++) {
          const janelasAgora = await listarJanelas(pid).catch(() => []);
          if (janelasAgora.length <= 2) break;
          const folhaAberta = janelasAgora.find((j) => j.numero !== dialogo.numero && j.numero !== janelasVistas[0]?.numero);
          const fotoFolha = path.join(BASE, `153-b11f7-folha-${tema}.png`);
          await fotografarTela(fotoFolha).catch(() => null);
          const pilulaAtual = folhaAberta ? await acharPilula(fotoFolha, folhaAberta).catch(() => null) : null;
          registrar(`folha ainda aberta (tentativa ${tentativaFolha}): pílula ${JSON.stringify(pilulaAtual)}`);
          if (!pilulaAtual) break;
          const pontoSegmento = {x: Math.round(pilulaAtual.x + 185), y: Math.round(pilulaAtual.y)};
          registrar(`clicando no segmento final da pílula em (${pontoSegmento.x}, ${pontoSegmento.y})`);
          await gestos(pid, 'clickabs', String(pontoSegmento.x), String(pontoSegmento.y), 'wait', '1500').catch((e) => registrar(`clickabs no segmento falhou: ${e.message}`));
        }
        const folhaFechou = (await listarJanelas(pid).catch(() => [])).length <= 2;
        registrar(`folha "Go to:" fechou antes da foto do diálogo: ${folhaFechou}`);
        /* Folha fechada: tira eventual seleção com um clique no fundo
           vazio da área de arquivos (canto superior direito, longe do
           único ícone) e fotografa o painel já na pasta sintética.
           Folha aberta: a foto entregável NÃO é escrita (atrás dela o
           painel ainda mostra a pasta lembrada, que pode ser real). */
        const pontoVazio = {x: Math.round(dialogo.x + dialogo.largura - 80), y: Math.round(dialogo.y + 170)};
        const pontoCancelar = {x: Math.round(dialogo.x + dialogo.largura - 126), y: Math.round(dialogo.y + dialogo.altura - 30)};
        if (folhaFechou) {
          registrar(`pasta sintética no painel; tirando seleção em (${pontoVazio.x}, ${pontoVazio.y}) e fotografando`);
          await gestos(pid, 'clickabs', String(pontoVazio.x), String(pontoVazio.y), 'wait', '700').catch((e) => registrar(`clickabs no fundo vazio falhou: ${e.message}`));
          await fotografarTela(path.join(BASE, `153-b11f7-apos-navegar-${tema}.png`)).catch(() => null);
          const fotoPasta = path.join(CAPTURAS, FOTO_DIALOGO);
          const tirouFoto = await execFileP('screencapture', ['-x', '-o', '-l', String(dialogo.numero), fotoPasta], {timeout: 30000})
            .then(() => fs.existsSync(fotoPasta)).catch(() => false);
          fotos[FOTO_DIALOGO] = tirouFoto;
          registrar(`foto do painel na pasta sintética (janela ${dialogo.numero}): ${fotoPasta} (${tirouFoto})`);
        } else {
          fotos[FOTO_DIALOGO] = false;
          registrar('foto entregável do painel NÃO escrita: folha "Go to:" seguiu aberta sobre a pasta lembrada');
        }
        registrar(`fechando o painel no Cancelar em (${pontoCancelar.x}, ${pontoCancelar.y})`);
        await gestos(pid, 'clickabs', String(pontoCancelar.x), String(pontoCancelar.y), 'wait', '1800').catch((e) => registrar(`clickabs no Cancelar falhou: ${e.message}`));
        if (await aindaAberto()) {
          registrar('painel ainda aberto após o Cancelar: tentando Escape');
          await gestos(pid, 'key', 'escape', 'wait', '1500').catch((e) => registrar(`escape falhou: ${e.message}`));
        }
      }
      if (!modoDialogo && await aindaAberto()) {
        registrar(`clicando Abrir por coordenada absoluta em (${pontoAbrir.x}, ${pontoAbrir.y})`);
        await gestos(pid, 'clickabs', String(pontoAbrir.x), String(pontoAbrir.y), 'wait', '1800').catch((e) => registrar(`clickabs falhou: ${e.message}`));
      }
      if (!modoDialogo && await aindaAberto()) {
        /* Reserva: Enter aciona o botão padrão (Abrir) com o arquivo
           já selecionado pela navegação anterior. */
        registrar('painel ainda aberto após o clique: tentando Enter no botão padrão');
        await gestos(pid, 'key', 'return', 'wait', '1800').catch((e) => registrar(`enter final falhou: ${e.message}`));
        registrar(`painel segue aberto após Enter: ${await aindaAberto()}`);
      }
    } else {
      registrar('nenhuma janela extra do pid: painel pode ser folha da janela principal; tentando teclado');
      await gestos(pid, 'cmdshift', '5', 'wait', '1200', 'type', caminhoPdf, 'key', 'return', 'wait', '1500', 'key', 'return', 'wait', '1500')
        .catch((e) => registrar(`teclado falhou: ${e.message}`));
    }
    const listaFinal = await listarJanelas(pid).catch(() => []);
    dialogoOk = dialogo ? !listaFinal.some((j) => j.numero === dialogo.numero) : listaFinal.length <= 1;
    registrar(`diálogo nativo fechado por gesto: ${dialogoOk}; janelas finais: ${JSON.stringify(listaFinal)}`);
    if (!dialogoOk) {
      await fotografarTela(path.join(BASE, `153-b11f7-dialogo-aberto-${tema}.png`)).catch(() => null);
      throw new Error('o painel nativo não fechou pelos caminhos tentados (coordenada e teclado)');
    }

    if (modoDialogo) {
      registrar('modo dialogo: foto do painel recapturada na pasta sintética; confirmação não tocada');
    } else {
    /* Importação fiel: cópia do PDF escolhido + montarIndice na janela
       escondida; ao fim, o renderer pinta o cartão de confirmação. */
    const confirmou = await esperarNoDom(ws, 'cartão de confirmação', `
      (() => { const c = document.querySelector('.livros-montagem');
        return !!c && (c.innerText || '').includes('Confirmar seções'); })()`, 180000);
    if (!confirmou) throw new Error('a tela de confirmação não pintou em 180 s após fechar o diálogo');
    const pendente = await avaliar(ws, `window.desk?.livrosListar?.().then((r) => r?.pendente || null).catch((e) => 'erro: ' + e)`);
    registrar(`livrosListar.pendente: ${JSON.stringify(pendente)}`);
    const montagem = await avaliar(ws, `document.querySelector('.livros-montagem')?.innerText || ''`);
    registrar(`cartão de confirmação (DOM pintado): ${String(montagem).replace(/\s+/g, ' ').slice(0, 400)}`);
    await esperar(1200);
    await fotografarJanela(pid, path.join(CAPTURAS, FOTO_CONFIRMACAO));
    fotos[FOTO_CONFIRMACAO] = fs.existsSync(path.join(CAPTURAS, FOTO_CONFIRMACAO));
    confirmacaoOk = fotos[FOTO_CONFIRMACAO] === true;
    }
    ws.close();
  } finally {
    if (filho.pid) {
      try { process.kill(-filho.pid, 'SIGTERM'); } catch { try { filho.kill('SIGTERM'); } catch { /* já saiu */ } }
      await esperar(2500);
      try { process.kill(-filho.pid, 'SIGKILL'); } catch { /* já saiu */ }
    }
    try { fs.writeFileSync(path.join(BASE, `stdout153-${tema}.txt`), saidaProcesso); } catch { /* sem saída */ }
  }
  registrar(`veredito fiel 1.5.3 b11f7 (${tema}): dialogoNativo=${dialogoOk} confirmacao=${confirmacaoOk} fotos=${JSON.stringify(fotos)}`);
  process.exitCode = dialogoOk && (modoDialogo ? fotos[FOTO_DIALOGO] === true : confirmacaoOk) ? 0 : 1;
}

await main();
