// @ts-check
/* B.11 fatia 6 (B8#10), lado fiel: cópia isolada da 1.5.3 em
   ~/Library/Caches/summa-nativo/casca-b11f6-prova/ref153 (ditto de
   /tmp/summa-nativo-ref/desk + npm ci + install.js do electron, uma vez),
   tutor pelo fake em estágios do repo (`testes-fakes/`) e captura pela
   costura de teste do próprio produto (DESK_TEST=1 +
   LEARNING_DESK_CAPTURE_FIXTURE — sem ela `captureAvailable()` é falso
   nesta máquina e a rodada nem abre). Os gestos são cliques reais por
   coordenada (CDP Input) nos botões pintados: aba Plano → "Rodada sem
   dicas" → painel → Conferir → Entregar, com foto de cada etapa.
   Uso: node scripts/capturar-153-b11f6.mjs <claro|escuro>. */
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import url from 'node:url';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';

const RAIZ_PORT = path.dirname(path.dirname(url.fileURLToPath(import.meta.url)));
/* B11F6_BASE: base (ref153 + runtime) fora do cache interno — a cópia
   interna sumiu na limpeza e o disco interno está no piso (F2). */
const BASE = process.env.B11F6_BASE || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b11f6-prova');
const FONTE = path.join(BASE, 'ref153');
const CAPTURAS = path.join(RAIZ_PORT, 'capturas');
const tema = (process.argv[2] || '').trim().toLowerCase();
if (!['claro', 'escuro'].includes(tema)) {
  console.error('uso: node scripts/capturar-153-b11f6.mjs <claro|escuro>');
  process.exit(2);
}
const RUNTIME = path.join(BASE, `runtime153-${tema}`);
const iso = criarBaseIsolada('capturar-153-b11f6');
const HOME_ISO = path.join(BASE, `home153-${tema}`);
const PASTA_CURSO = path.join(RUNTIME, 'curso-b1');
const LOG = path.join(BASE, `log153-${tema}.txt`);
const FAKE = process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
/* PNG 160x48 válido (a mesma folha sintética das provas da B.11 no fiel). */
const PNG_1PX_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAKAAAAAwCAYAAAD8dkAAAAAAAElEQVQ4y2P4z8BQpwAAAGwAAUboS6zQAAAABJRU5ErkJggg==';
const PNG_DATA_URL = `data:image/png;base64,${PNG_1PX_B64}`;

/** @param {string} texto */
const registrar = (/** @type {string} */ texto) => { console.log(texto); fs.appendFileSync(LOG, `${texto}\n`); };

/** @param {number} inicio */
function acharPortaLivre(inicio) {
  return new Promise((/** @type {(v: number) => void} */ resolve, /** @type {(e: Error) => void} */ reject) => {
    const servidor = net.createServer();
    servidor.once('error', () => {
      servidor.close(() => acharPortaLivre(inicio + 1).then(resolve, reject));
    });
    servidor.listen(inicio, '127.0.0.1', () => {
      const endereco = servidor.address();
      const porta = endereco && typeof endereco === 'object' ? endereco.port : inicio;
      servidor.close(() => resolve(porta));
    });
  });
}

function dataRelativa(dias) {
  const data = new Date();
  data.setDate(data.getDate() + dias);
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

function preparar() {
  if (!fs.existsSync(path.join(FONTE, 'node_modules/electron/dist/Electron.app'))) {
    throw new Error(`cópia isolada da 1.5.3 não preparada em ${FONTE}. Prepare uma vez: ditto /tmp/summa-nativo-ref/desk ${FONTE} && (cd ${FONTE} && npm ci && node node_modules/electron/install.js)`);
  }
  fs.rmSync(RUNTIME, {recursive: true, force: true});
  fs.mkdirSync(HOME_ISO, {recursive: true});
  fs.mkdirSync(path.join(PASTA_CURSO, 'material'), {recursive: true});
  fs.mkdirSync(CAPTURAS, {recursive: true});
  const hoje = dataRelativa(0);
  /* A sessão nativa nasce pela fábrica do próprio produto (a semente da
     fatia 5): sem ela o boot espera a sessão e as abas não pintam. */
  const conversations = createRequire(path.join(FONTE, 'package.json'))('./src/agents/conversations.cjs');
  const sessao = conversations.createNativeConversation({runtime: RUNTIME, courseId: 'curso-b1', engine: 'opencode'});
  const desk = {
    courseId: 'curso-b1',
    session: sessao,
    studyPlan: {
      tasks: [{id: 'tarefa-b11f6', text: 'Revisar derivadas', done: false, pdf: '', page: 0}],
      notes: '',
      exams: [{id: 'prova-b11f6', date: dataRelativa(3), name: 'Simulado B.11f6'}],
      examDismissedOn: '',
    },
    courseStates: {
      'curso-b1': {
        session: sessao, sessions: [{path: sessao}],
        study: {
          title: 'Cálculo 1', name: 'Cálculo 1', code: 'MAT-1', teacher: 'Prof. Sintético',
          coursePath: PASTA_CURSO, semester: '2026/2', credits: 4,
          schedule: 'Seg 10h', ementa: 'Limites e derivadas (ementa sintética).',
          calendar: 'Prova em 3 dias (calendário sintético).',
          goals: 'Passar na prova (meta sintética).',
        },
        live: {estrutura: [{id: 'cap1', titulo: 'Capítulo 1'}, {id: 'cap2', titulo: 'Capítulo 2'}]},
        questions: {day: hoje, topic: 'Derivadas', seen: ['q1', 'q2', 'q3', 'q4', 'q5'], next: 6, generated_at: hoje, source: 'synthetic-b11f6'},
      },
    },
    theme: tema === 'escuro' ? 'dark' : 'light',
    /* Bounds 1100x700, os mesmos do lado porte (revisão de paridade
       F2: o par original media 2384x1462 fiel x 2476x1618 porte). A
       fiel lê `desk.json`; `estado.json` vai em espelho, como na F1. */
    bounds: {x: 40, y: 50, width: 1100, height: 700},
    uiLanguage: 'pt-BR',
    /* Sem isto o modal "Novidades" da primeira abertura cobre a mesa. */
    releaseNotesSeen: '1.5.3',
    passivityNotice: true,
    pdfs: [],
  };
  fs.writeFileSync(path.join(RUNTIME, 'desk.json'), JSON.stringify(desk));
  fs.writeFileSync(path.join(RUNTIME, 'estado.json'), `${JSON.stringify({bounds: desk.bounds})}\n`);
  /* Sem config.json a 1.5.3 entra na primeira abertura (needsSetup ou nenhuma
     matéria de verdade cobre a mesa); a semente declara a matéria sintética
     curso-b1, como no par da fatia 5. */
  fs.writeFileSync(path.join(RUNTIME, 'config.json'), `${JSON.stringify({
    vaultPath: RUNTIME,
    courses: [{
      id: 'curso-b1', name: 'Cálculo 1', path: PASTA_CURSO, folder: PASTA_CURSO,
      workspaceId: 'curso-b1', kind: 'course',
      live: {structure: [{id: 'leitura-1', label: 'Enunciado', type: 'pdf'}]},
    }],
    desk: {panels: {'curso-b1': [{label: 'Enunciado', toggle: 'Formulário'}]}},
  }, null, 2)}\n`);
  /* A folha do Xournal++ da costura de teste do produto: janela usable
     1200x800 com a folha sintética válida (o `ready()` do conferir-host
     decide ConfCapture para ela — verificado na fatia). */
  const fixture = {
    windows: [{id: '42', app: 'Xournal++', title: 'Simulado preenchido', bounds: {x: 0, y: 0, Width: 1200, Height: 800}, dataUrl: PNG_DATA_URL}],
    dataUrl: PNG_DATA_URL,
  };
  fs.writeFileSync(path.join(RUNTIME, 'captura-prova.json'), JSON.stringify(fixture));
  fs.writeFileSync(LOG, '');
  registrar(`semente fiel b11f6 (${tema}): desk.json com prova em +3 dias; fixture de captura do Xournal++ em runtime/captura-prova.json`);
}

/** @param {any} ws @param {number} id @param {string} method @param {object} [params] */
function enviar(ws, id, method, params = {}) {
  return new Promise((/** @type {(v: any) => void} */ resolve, /** @type {(e: Error) => void} */ reject) => {
    const pendente = enviar.pendentes;
    pendente.set(id, {resolve, reject});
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
    await new Promise((r) => setTimeout(r, 400));
  }
  registrar(`tempo esgotado esperando: ${nome}`);
  return false;
}

/** Centro do elemento pintado, em coordenadas CSS da viewport. */
async function centroDoElemento(ws, expressaoAlvo) {
  return avaliar(ws, `(() => {
    const alvo = ${expressaoAlvo};
    if (!alvo) return null;
    alvo.scrollIntoView({block: 'center', inline: 'center'});
    const r = alvo.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return {x: r.left + r.width / 2, y: r.top + r.height / 2};
  })()`);
}

/* Clique real por coordenada: mouse anda até o centro do botão e clica. */
async function clicarPorCoordenada(ws, rotulo, expressaoAlvo) {
  const centro = await centroDoElemento(ws, expressaoAlvo);
  if (!centro) throw new Error(`alvo do clique não achado: ${rotulo}`);
  const idBase = Math.floor(Math.random() * 1e9);
  await enviar(ws, idBase + 1, 'Input.dispatchMouseEvent', {type: 'mouseMoved', x: centro.x, y: centro.y});
  await enviar(ws, idBase + 2, 'Input.dispatchMouseEvent', {type: 'mousePressed', x: centro.x, y: centro.y, button: 'left', clickCount: 1});
  await enviar(ws, idBase + 3, 'Input.dispatchMouseEvent', {type: 'mouseReleased', x: centro.x, y: centro.y, button: 'left', clickCount: 1});
  registrar(`clique por coordenada em "${rotulo}" @ (${centro.x.toFixed(0)}, ${centro.y.toFixed(0)})`);
}

/* Foto do viewport por CDP (2200x1336 com bounds 1100x700: sem os
   32pt da barra da janela). O lado porte fotografa a janela inteira
   e recorta esses 64 px — par do F2 com o mesmo tamanho dos dois
   lados, no método que a corrida fiel já provava. (screencapture -l
   pela janela do pid falhou nesta máquina: janela.swift não achou
   janela on-screen do Electron.) */
/** @param {any} ws @param {string} arquivo */
async function fotografarViewport(ws, arquivo) {
  const captura = await enviar(ws, Math.floor(Math.random() * 1e9), 'Page.captureScreenshot', {format: 'png', fromSurface: true});
  const destino = path.join(CAPTURAS, arquivo);
  fs.writeFileSync(destino, Buffer.from(captura.data, 'base64'));
  registrar(`foto ${destino}`);
  return destino;
}

async function main() {
  preparar();
  const electron = path.join(FONTE, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
  const porta = await acharPortaLivre(19000 + (process.pid % 5000));
  const env = ambienteIsolado(iso, {
    LEARNING_DESK_RUNTIME: RUNTIME,
    LEARNING_DESK_OPENCODE: FAKE,
    LEARNING_DESK_OPENCODE_MODEL: 'fake-opencode-model',
    DESK_TEST: '1',
    LEARNING_DESK_CAPTURE_FIXTURE: path.join(RUNTIME, 'captura-prova.json'),
  });
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.SUMMA_NATIVO_TEMA_CLARO;
  delete env.SUMMA_NATIVO_TEMA_ESCURO;
  registrar(`fiel 1.5.3 b11f6: tema=${tema} runtime=${RUNTIME} porta=${porta} (DESK_TEST=1, fixture de captura)`);
  const filho = lancarAppIsolado(iso, electron, [FONTE, ...argumentosElectronIsolados(iso), `--remote-debugging-port=${porta}`, '--use-mock-keychain'], {
    env, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let saidaProcesso = '';
  filho.stdout?.on('data', (/** @type {Buffer} */ d) => { saidaProcesso += d.toString(); });
  filho.stderr?.on('data', (/** @type {Buffer} */ d) => { saidaProcesso += d.toString(); });
  const fotos = {};
  try {
    let alvo = null;
    const fimAlvos = Date.now() + 90000;
    while (!alvo && Date.now() < fimAlvos) {
      try {
        const alvos = await fetch(`http://127.0.0.1:${porta}/json/list`).then((r) => r.json());
        alvo = (alvos || []).find((/** @type {any} */ a) => a.type === 'page' && /index\.html/.test(a.url || ''));
      } catch { /* porta subindo */ }
      if (!alvo) await new Promise((r) => setTimeout(r, 500));
    }
    if (!alvo) throw new Error('a página do desk não apareceu no CDP');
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
    const boot = await esperarNoDom(ws, 'boot (aba Caderno)', `!![...document.querySelectorAll('button, .aba')].find((el) => (el.innerText || el.textContent || '').includes('Caderno'))`, 90000);
    if (!boot) throw new Error('boot da 1.5.3 não completou (sem aba Caderno)');
    exigirMateriaSintetica(String(await avaliar(ws, `document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), 'Cálculo 1');
    const botaoEntendi = `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Entendi' && b.offsetParent !== null)`;
    if (await avaliar(ws, `!!(${botaoEntendi})`)) {
      await clicarPorCoordenada(ws, 'Entendi (novidades)', botaoEntendi);
      await new Promise((r) => setTimeout(r, 800));
    }
    const abaPlano = `[...document.querySelectorAll('button, .aba')].find((el) => (el.innerText || el.textContent || '').trim().startsWith('Plano'))`;
    if (!await esperarNoDom(ws, 'aba Plano', `!!(${abaPlano})`, 30000)) throw new Error('aba Plano não apareceu');
    await clicarPorCoordenada(ws, 'aba Plano', abaPlano);
    const botaoRodada = `document.querySelector('[data-action="exam-round"]')`;
    if (!await esperarNoDom(ws, 'botão Rodada sem dicas', `!!(${botaoRodada})`, 30000)) throw new Error('botão Rodada sem dicas não apareceu no Plano');
    /* `newSession` recusa enquanto o boot ainda conecta (`S.connecting`):
       esperar o ponto do tutor ficar `online` antes do clique da rodada. */
    if (!await esperarNoDom(ws, 'tutor online', `document.querySelector('#status-dot')?.classList.contains('online') === true`, 60000)) throw new Error('o tutor nunca ficou online no boot fiel');
    await clicarPorCoordenada(ws, 'Rodada sem dicas', botaoRodada);
    const botaoPainel = (/** @type {string} */ rotulo) => `[...document.querySelectorAll('#exam-round button')].find((b) => b.textContent.trim() === '${rotulo}')`;
    const painelAberto = await esperarNoDom(ws, 'painel da prova', `
      (() => { const p = document.querySelector('#exam-round');
        return !!p && !p.hidden && !!(p.innerText || '').includes('Sem dicas') && !!(${botaoPainel('Conferir Xournal++')}); })()`, 120000);
    if (!painelAberto) throw new Error('painel da prova não abriu com o simulado gerado');
    fotos[`153-b11f6-painel-${tema}.png`] = await fotografarViewport(ws, `153-b11f6-painel-${tema}.png`);
    await clicarPorCoordenada(ws, 'Conferir Xournal++', botaoPainel('Conferir Xournal++'));
    const capturou = await esperarNoDom(ws, 'captura registrada', `
      (() => { const p = document.querySelector('#exam-round');
        const entregar = [...(p?.querySelectorAll('button') || [])].find((b) => b.textContent.trim() === 'Entregar');
        return !!p?.querySelector('img') && !!entregar && !entregar.disabled; })()`, 90000);
    if (!capturou) throw new Error('a captura da prova não registrou (sem folha nem Entregar liberado)');
    fotos[`153-b11f6-captura-${tema}.png`] = await fotografarViewport(ws, `153-b11f6-captura-${tema}.png`);
    await clicarPorCoordenada(ws, 'Entregar', botaoPainel('Entregar'));
    const corrigiu = await esperarNoDom(ws, 'resultado da prova', `
      (() => { const t = document.querySelector('#exam-round')?.innerText || '';
        return t.includes('Rodada entregue') && t.includes('Correto'); })()`, 120000);
    if (!corrigiu) throw new Error('o resultado da prova não apareceu após Entregar');
    fotos[`153-b11f6-resultado-${tema}.png`] = await fotografarViewport(ws, `153-b11f6-resultado-${tema}.png`);
    const textoPainel = await avaliar(ws, `document.querySelector('#exam-round')?.innerText || ''`);
    registrar(`painel final (DOM pintado): ${String(textoPainel).replace(/\s+/g, ' ').slice(0, 400)}`);
    ws.close();
  } finally {
    if (filho.pid) {
      try { process.kill(-filho.pid, 'SIGTERM'); } catch { try { filho.kill('SIGTERM'); } catch { /* já saiu */ } }
      await new Promise((r) => setTimeout(r, 2500));
      try { process.kill(-filho.pid, 'SIGKILL'); } catch { /* já saiu */ }
    }
    fs.writeFileSync(path.join(BASE, `stdout153-${tema}.txt`), saidaProcesso);
  }
  const completas = Object.keys(fotos).length === 3 && Object.values(fotos).every(Boolean);
  registrar(`veredito fiel 1.5.3 b11f6 (${tema}): ${completas ? 'rodada completa em GUI (painel, captura, resultado)' : 'INCOMPLETO — ver marcos acima'}; fotos=${JSON.stringify(fotos)}`);
  process.exitCode = completas ? 0 : 1;
}

await main();
