// @ts-check
/* Capturas da Summa 1.5.3 isolada para a B.11 fatia 10 (pares 1:1 com o
   porte): fonte 1.5.3 copiada por ditto para o cache de prova e rodada pelo
   Electron do próprio pacote (a Summa.app instalada é 1.5.2 e nunca é
   executada), HOME/TMPDIR/`LEARNING_DESK_RUNTIME` próprios e o MESMO fake
   OpenCode determinístico das fatias B.3/B.8 via `LEARNING_DESK_OPENCODE`.
   Cenários por CDP sobre os botões reais:
   - passividade2 (DECISÃO nº 27): envios curtos até o aviso; depois o
     mtime do `.xopp` SINTÉTICO da semente avança (manipulação de fixture,
     nomeada) e um novo envio liquidado NÃO deve disparar o aviso.
   - rodada (DECISÃO nº 28): runtime semeado com a rodada em `Tentando`
     (arquivo `exam-rounds/` no formato do host fiel); enviar é recusado
     com "Sem dicas até você entregar"; sair da rodada pela UI destrava.
   Preparar a fonte uma vez (ditto + npm ci + electron install.js), depois:
   Uso: node scripts/capturar-153-b11f10.mjs <passividade2|rodada> <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {existsSync, mkdirSync, rmSync, utimesSync, readFileSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {conferirAntesDoGesto, executarModoSeco, gravarEstadoPosGestoLado} from './estado-par-captura.mjs';
import {OPCOES_RODADA_TRAVADA} from './par-telas/sidechat-apoio.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {encerrarArvoreDoFilho} from './encerrar-arvore.mjs';

const execFileP = promisify(execFile);
const cenario = process.argv[2];
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
if (cenario !== 'passividade2' && cenario !== 'rodada') {
  throw new Error(`uso: capturar-153-b11f10.mjs <passividade2|rodada> <claro|escuro>; recebido ${cenario}`);
}
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const CASA = process.env.HOME || '';
const BASE = path.join(CASA, 'Library/Caches/summa-nativo/casca-b11f10-prova');
const FONTE = path.join(BASE, 'ref153');
const BINARIO = path.join(FONTE, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const RUNTIME = path.join(BASE, `runtime153-b11f10-${tema}`);
const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-b11f10');
const FAKE = process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
const CURSO_ID = 'curso-b1';
const CURSO_NOME = 'Cálculo ILucas';
const CAMINHO_ESTADO = path.join(CAPTURAS, `estado-${cenario}-${tema}.json`);
let estadoMontado = null;
let conferenciaAntes = null;

const ESTUDO_B11F10 = Object.freeze({title: 'Lista de teste — limites', xopp: 'caderno-b11f10.xopp'});
function opcoesEstadoTravado(raiz, temaAtual) {
  const instanteMs = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CONGELADO_MS;
  /* Semente `OPCOES_RODADA_TRAVADA` (sidechat-apoio.mjs): semRevisao +
     estudoStats iniciado-congelado + estudo/sidechat + bounds 1190×763 e a
     rodada em Tentando só no cenário `rodada`. Detalhe da fatia 10: o
     caderno sintético fica em curso-b11f10 para o toque de mtime contar
     tentativa na passividade2. */
  return {
    ...OPCOES_RODADA_TRAVADA,
    ...(cenario === 'rodada' ? {} : {rodada: null}),
    instanteMs,
    cursoId: CURSO_ID, nomeCurso: CURSO_NOME, opencodePath: FAKE,
    estudo: ESTUDO_B11F10,
  };
}
if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'capturar-153-b11f10', estado: 'mesa-limpa', lado: 'fiel', tema, montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}
const iso = criarBaseIsolada('capturar-153-b11f10');

if (!existsSync(BINARIO)) {
  throw new Error(`fonte 1.5.3 isolada ausente em ${FONTE} (ditto de /tmp/summa-nativo-ref/desk + npm ci + electron install.js)`);
}
if (!existsSync(FAKE)) throw new Error(`fake OpenCode ausente: ${FAKE}`);

/** @returns {{caderno: string}} */
function semearRuntime() {
  rmSync(RUNTIME, {recursive: true, force: true});
  mkdirSync(path.join(RUNTIME, 'home'), {recursive: true});
  mkdirSync(path.join(RUNTIME, 'tmp'), {recursive: true});
  const caderno = path.join(RUNTIME, 'curso-b11f10', 'caderno-b11f10.xopp');
  estadoMontado = montarEstadoTravado('mesa-limpa', {
    ...opcoesEstadoTravado(RUNTIME, tema), lado: 'fiel', raiz: RUNTIME, tema,
  });
  conferenciaAntes = conferirAntesDoGesto({
    estado: 'mesa-limpa', lado: 'fiel', raiz: RUNTIME, hashSemente: estadoMontado.hash,
  });
  console.log(`estado travado B11f10: hash=${estadoMontado.hash}`);
  return {caderno};
}

class ClienteCdp {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.sequencia = 0;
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

  conectar() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(), {once: true});
      this.ws.addEventListener('error', () => reject(new Error('CDP: websocket falhou ao abrir')), {once: true});
    });
  }

  enviar(metodo, params = {}) {
    const id = ++this.sequencia;
    const promessa = new Promise((resolve, reject) => {
      this.pendentes.set(id, {resolve, reject});
      setTimeout(() => {
        if (this.pendentes.delete(id)) reject(new Error(`CDP ${metodo} sem resposta em 15 s`));
      }, 15000).unref?.();
    });
    this.ws.send(JSON.stringify({id, method: metodo, params}));
    return promessa;
  }

  async avaliar(expressao) {
    const resultado = await this.enviar('Runtime.evaluate', {expression: expressao, returnByValue: true, awaitPromise: true});
    if (resultado?.exceptionDetails) {
      throw new Error(`CDP avaliar falhou: ${resultado.exceptionDetails.text || JSON.stringify(resultado.exceptionDetails)}`);
    }
    return resultado?.result?.value;
  }

  async esperar(nome, expressao, timeoutMs = 60000) {
    const limite = Date.now() + timeoutMs;
    for (;;) {
      try {
        const valor = await this.avaliar(expressao);
        if (valor) return valor;
      } catch { /* alvo ainda subindo */ }
      if (Date.now() > limite) throw new Error(`CDP: tempo esgotado esperando ${nome}`);
      await new Promise((r) => setTimeout(r, 400));
    }
  }
}

/** @param {number} pid @param {string} destinoPng */
async function capturarJanela(pid, destinoPng) {
  mkdirSync(path.dirname(destinoPng), {recursive: true});
  const saida = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)]);
  const wid = String(saida.stdout).trim().split(/\s+/)[0];
  if (!wid) throw new Error(`janela.swift não achou janela do pid ${pid}`);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destinoPng]);
  console.log(`captura salva: ${destinoPng} (tema ${tema})`);
}

const semente = semearRuntime();
const ambiente = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: RUNTIME,
  LEARNING_DESK_OPENCODE: FAKE,
  LEARNING_DESK_OPENCODE_BASE: 'http://127.0.0.1:9',
  FAKE_OPENCODE_LOG: path.join(BASE, `fake153-b11f10-${tema}.log`),
});
const filho = lancarAppIsolado(iso, BINARIO, [FONTE, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '-AppleShowScrollBars', 'WhenScrolling'], {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
let saidaDevtools = '';
const despejo = (pedaco) => { saidaDevtools += String(pedaco); };
filho.stderr.on('data', despejo);
filho.stdout.on('data', despejo);

async function derrubar() {
  await encerrarArvoreDoFilho(filho);
}

try {
  const wsDevtools = await new Promise((resolve, reject) => {
    const limite = Date.now() + 45000;
    const sondar = setInterval(() => {
      const achado = /DevTools listening on (ws:\/\/\S+)/.exec(saidaDevtools);
      if (achado) { clearInterval(sondar); resolve(achado[1]); return; }
      if (Date.now() > limite) {
        clearInterval(sondar);
        reject(new Error(`CDP: DevTools não anunciou a porta; stderr: ${saidaDevtools.slice(-500)}`));
      }
    }, 300);
  });
  const baseHttp = wsDevtools.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');
  const alvoPrincipal = await (async () => {
    const limite = Date.now() + 45000;
    for (;;) {
      const lista = await fetch(`${baseHttp}/json/list`).then((r) => r.json()).catch(() => []);
      const achado = lista.find((t) => t.type === 'page' && /Summa/.test(t.title || ''));
      if (achado) return achado;
      if (Date.now() > limite) throw new Error('CDP: página principal não apareceu');
      await new Promise((r) => setTimeout(r, 500));
    }
  })();
  console.log(`alvo principal: ${alvoPrincipal.title}`);
  const cdp = new ClienteCdp(alvoPrincipal.webSocketDebuggerUrl);
  await cdp.conectar();
  await cdp.enviar('Page.enable');
  await cdp.esperar('matéria sintética da semente', `document.body && document.body.textContent.includes(${JSON.stringify(CURSO_NOME)})`, 45000).catch(() => null);
  exigirMateriaSintetica(String(await cdp.avaliar(`document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), CURSO_NOME);

  await cdp.esperar('boot da casca', `!![...document.querySelectorAll('button, .aba')].find((el) => (el.innerText || el.textContent || '').includes('Caderno'))`, 45000)
    .catch(async () => {
      const diag = await cdp.avaliar(`({
        href: location.href, titulo: document.title,
        texto: (document.body?.innerText || '').slice(0, 600),
      })`).catch((erro) => `avaliar falhou: ${erro.message}`);
      console.log(`diagnóstico sem boot: ${JSON.stringify(diag)}`);
      await capturarJanela(filho.pid, path.join(BASE, `153-b11f10-diagnostico-${tema}.png`)).catch(() => null);
      throw new Error('boot da 1.5.3 isolada não chegou à casca');
    });
  const novidades = await cdp.avaliar(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').trim() === 'Entendi' && x.offsetParent !== null);
    if (!b) return 'sem aviso';
    b.click();
    return 'clicou Entendi';
  })()`).catch((e) => `erro cdp: ${e.message}`);
  console.log(`aviso novidades: ${novidades}`);
  // Fixture nomeada: o boot da fiel restaura o caminho do caderno no dataset
  // do #pick-xopp (applyStudy), mas um save do renderer venceu a corrida nesta
  // semente e regravou '' — restauramos o dataset com o caminho semeado, como
  // o restore faria; o save seguinte (título) leva o caminho ao host.
  const datasetRestaurado = await cdp.avaliar(`(() => {
    const el = document.querySelector('#pick-xopp');
    if (!el) return 'sem campo';
    const antes = el.dataset.path || '';
    el.dataset.path = ${JSON.stringify(cenario === 'passividade2' ? semente.caderno : '')};
    return antes ? 'ja preenchido' : 'restaurado da semente';
  })()`).catch((e) => `erro cdp: ${e.message}`);
  console.log(`dataset do caderno: ${datasetRestaurado}`);
  await new Promise((r) => setTimeout(r, 900));

  /** Um envio curto "e agora?" liquidado pela conversa principal. */
  async function enviarUma(rotulo) {
    await cdp.esperar(`enviar valendo (${rotulo})`,
      `(() => { const b = document.querySelector('#send'); return b && !b.disabled; })()`, 20000)
      .catch(() => console.log(`enviar ainda ocupado (${rotulo}); seguindo`));
    const respostasAntes = await cdp.avaliar(
      `(document.body.textContent.match(/Resposta do OpenCode falso/g) || []).length`,
    ).catch(() => 0);
    const envio = await cdp.avaliar(`(() => {
      const campo = document.querySelector('.composer-field');
      if (!campo) return 'sem composer';
      campo.focus();
      document.execCommand('selectAll', false, null);
      document.execCommand('insertText', false, 'e agora?');
      const btn = document.querySelector('#send');
      if (btn) { btn.click(); return 'clicou #send'; }
      campo.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true}));
      return 'Enter no composer';
    })()`);
    console.log(`envio ${rotulo}: ${envio}`);
    await cdp.esperar(`liquidação (${rotulo})`,
      `(document.body.textContent.match(/Resposta do OpenCode falso/g) || []).length > ${respostasAntes}`, 30000)
      .catch(() => console.log(`sem resposta nova (${rotulo}); seguindo`));
    await new Promise((r) => setTimeout(r, 600));
  }

  if (cenario === 'passividade2') {
    await new Promise((r) => setTimeout(r, 4000));
    const titulo = await cdp.avaliar(`(() => {
      const campo = document.querySelector('#exercise-title');
      if (!campo) return 'sem #exercise-title';
      campo.value = 'Lista de teste — limites';
      campo.dispatchEvent(new Event('input', {bubbles: true}));
      campo.dispatchEvent(new Event('change', {bubbles: true}));
      return 'título preenchido';
    })()`);
    console.log(`título da questão: ${titulo}`);
    /* Fixture nomeada (continuação): reaplica o caminho do caderno no dataset
       depois do restore do boot e dispara um novo save do título para o host
       gravar study.xopp; sem isso o save do boot regrava '' e o stat do host
       fiel lê nulo. */
    const dataset2 = await cdp.avaliar(`(() => {
      const pick = document.querySelector('#pick-xopp');
      const campo = document.querySelector('#exercise-title');
      if (!pick || !campo) return 'sem campos';
      pick.dataset.path = ${JSON.stringify(semente.caderno)};
      campo.dispatchEvent(new Event('input', {bubbles: true}));
      return pick.dataset.path ? 'dataset reaplicado' : 'dataset vazio';
    })()`);
    console.log(`dataset do caderno (2): ${dataset2}`);
    await new Promise((r) => setTimeout(r, 2500));
    for (let vez = 0; vez < 12; vez += 1) await enviarUma(`inicial ${vez + 1}`);
    await cdp.avaliar(`document.querySelector('#context-line')?.click()`);
    await new Promise((r) => setTimeout(r, 700));
    const frasePassividade = `document.body.innerText?.includes('As 4 últimas respostas vieram sem tentativa sua.')`;
    for (let vez = 0; vez < 3; vez += 1) {
      if (await cdp.avaliar(frasePassividade).catch(() => false)) break;
      const dispensou = await cdp.avaliar(`(() => {
        const b = [...document.querySelectorAll('#context-notice button')]
          .find((x) => x.textContent.trim() === 'Dispensar');
        if (!b) return false;
        b.click(); return true;
      })()`);
      if (!dispensou) break;
      await new Promise((r) => setTimeout(r, 700));
    }
    const aviso = await cdp.esperar('aviso de passividade', frasePassividade, 30000)
      .then(() => 'apareceu')
      .catch(() => 'NÃO apareceu em 30 s');
    console.log(`aviso de passividade: ${aviso}`);
    await new Promise((r) => setTimeout(r, 1200));
    await capturarJanela(filho.pid, path.join(CAPTURAS, `153-b11f10-passividade2-aviso-${tema}.png`));
    /* Fixture nomeada (continuação): reaplica o dataset e força o save antes
       do toque; loga o xopp gravado no desk.json para diagnosticar se o host
       manteve o caminho (allowedXopp do boot) ou zerou no save. */
    const dataset3 = await cdp.avaliar(`(() => {
      const pick = document.querySelector('#pick-xopp');
      const campo = document.querySelector('#exercise-title');
      if (!pick || !campo) return 'sem campos';
      pick.dataset.path = ${JSON.stringify(semente.caderno)};
      campo.dispatchEvent(new Event('input', {bubbles: true}));
      campo.dispatchEvent(new Event('change', {bubbles: true}));
      return pick.dataset.path ? 'dataset reaplicado (3)' : 'dataset vazio (3)';
    })()`);
    console.log(`dataset do caderno (3): ${dataset3}`);
    await new Promise((r) => setTimeout(r, 3000));
    try {
      const gravado = JSON.parse(readFileSync(path.join(RUNTIME, 'desk.json'), 'utf8'));
      const cs = gravado.courseStates && gravado.courseStates[CURSO_ID];
      console.log(`desk.json study.xopp antes do toque: ${(cs && cs.study && cs.study.xopp) || '(vazio)'}`);
    } catch (e) { console.log(`desk.json ilegível: ${e.message}`); }
    /* Manipulação de fixture: avança o mtime do .xopp sintético +60 s. */
    const futuro = new Date(Date.now() + 60000);
    utimesSync(semente.caderno, futuro, futuro);
    console.log(`mtime do caderno sintético avançado para ${futuro.toISOString()}`);
    await enviarUma('depois do toque');
    await enviarUma('depois do toque 2');
    await enviarUma('depois do toque 3');
    await new Promise((r) => setTimeout(r, 1200));
    const sumiu = !(await cdp.avaliar(frasePassividade).catch(() => true));
    console.log(`aviso após o toque: ${sumiu ? 'sumiu (tentativa contada)' : 'CONTINUA visível (falha)'}`);
    await capturarJanela(filho.pid, path.join(CAPTURAS, `153-b11f10-passividade2-semaviso-${tema}.png`));
  } else {
    /* rodada (DECISÃO nº 28): o painel da rodada em Tentando já vem da
       semente; abrir a aba Plano, tentar enviar (recusa visível) e sair
       da rodada pelo botão real para destravar. */
    await new Promise((r) => setTimeout(r, 3500));
    const plano = await cdp.avaliar(`(() => {
      const b = [...document.querySelectorAll('button, .aba')]
        .find((el) => (el.innerText || el.textContent || '').trim().startsWith('Plano'));
      if (!b) return 'sem aba Plano';
      b.click();
      return 'clicou Plano';
    })()`);
    console.log(`aba Plano: ${plano}`);
    await new Promise((r) => setTimeout(r, 900));
    const textoTravado = `document.body.innerText?.includes('Sem dicas até você entregar')`;
    const travou = await cdp.esperar('painel/linha travados', textoTravado, 20000)
      .then(() => 'sim').catch(() => 'não em 20 s');
    console.log(`recusa visível ao abrir: ${travou}`);
    const tentativa = await cdp.avaliar(`(() => {
      const campo = document.querySelector('.composer-field');
      if (!campo) return 'sem composer';
      campo.focus();
      document.execCommand('selectAll', false, null);
      document.execCommand('insertText', false, 'me dá a resposta da questão 1');
      const btn = document.querySelector('#send');
      if (btn) { btn.click(); return 'clicou #send'; }
      campo.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true}));
      return 'Enter no composer';
    })()`);
    console.log(`envio travado: ${tentativa}`);
    await new Promise((r) => setTimeout(r, 1200));
    await cdp.avaliar(`document.querySelector('#context-line')?.click()`);
    await new Promise((r) => setTimeout(r, 700));
    const recusou = await cdp.avaliar(textoTravado).catch(() => false);
    console.log(`recusa após enviar: ${recusou ? 'visível' : 'NÃO visível (falha)'}`);
    await capturarJanela(filho.pid, path.join(CAPTURAS, `153-b11f10-rodada-travada-${tema}.png`));
    const saiu = await cdp.avaliar(`(() => {
      const b = [...document.querySelectorAll('#exam-round button')]
        .find((x) => (x.innerText || '').trim() === 'Sair da rodada');
      if (!b) return 'sem botão Sair da rodada';
      b.click();
      return 'clicou Sair da rodada';
    })()`);
    console.log(`sair da rodada: ${saiu}`);
    await new Promise((r) => setTimeout(r, 1200));
    await enviarUma('destravado');
    await new Promise((r) => setTimeout(r, 1000));
    /* B.11 fatia 13: a foto da rodada livre rola até a resposta estar em
       quadro (condição do Duet na revisão da fatia 10; sem isto o quadro
       mostrava só o cabeçalho da conversa e a entrada). */
    await cdp.avaliar(`document.querySelectorAll('.message').item(document.querySelectorAll('.message').length - 1)?.scrollIntoView({block: 'center'})`);
    await new Promise((r) => setTimeout(r, 600));
    const emQuadro = await cdp.avaliar(`(() => {
      const msgs = document.querySelectorAll('.message');
      const msg = msgs.item(msgs.length - 1);
      const caixa = document.querySelector('#messages')?.getBoundingClientRect();
      if (!msg || !caixa) return {emQuadro: false, total: msgs.length};
      const r = msg.getBoundingClientRect();
      return {
        emQuadro: r.top >= caixa.top && r.bottom <= caixa.bottom && r.bottom > caixa.top,
        total: msgs.length, top: Math.round(r.top), bottom: Math.round(r.bottom),
        caixaTopo: Math.round(caixa.top), caixaFim: Math.round(caixa.bottom),
        texto: (msg.innerText || '').slice(0, 40),
      };
    })()`);
    console.log(`resposta em quadro: ${JSON.stringify(emQuadro)}`);
    await capturarJanela(filho.pid, path.join(CAPTURAS, `153-b11f10-rodada-livre-${tema}.png`));
  }
  gravarEstadoPosGestoLado({
    estado: 'mesa-limpa', lado: 'fiel', raiz: RUNTIME, hashSemente: estadoMontado.hash,
    roteiro: `b11f10/${cenario}`, antes: conferenciaAntes, caminhoPar: CAMINHO_ESTADO,
  });
} finally {
  await derrubar();
}
