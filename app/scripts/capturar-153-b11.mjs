// @ts-check
/**
 * Capturas 1:1 da B.8 no lado 1.5.3 (cópia isolada), com o MESMO fake
 * OpenCode da B.3. Uso: node scripts/capturar-153-b8.mjs <claro|escuro>
 * <turno|permissao|virgem>
 * - turno: turno com ferramenta (diário), retry e biblioteca em sequência.
 * - permissao: prompt que pede permissão; o host recusa e encerra o turno.
 * - virgem: runtime sem config (setup de primeira abertura).
 */
import {spawn} from 'node:child_process';
import {execFile} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';

const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const CASA = process.env.HOME || '';
const BASE = path.join(CASA, 'Library/Caches/summa-nativo/casca-b11-prova');
const APP = path.join(BASE, 'Summa153.app');
const BINARIO = path.join(APP, 'Contents/MacOS/Electron');
const FAKE = process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');

const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const cenario = process.argv[3] || 'turno';
if (!existsSync(BINARIO)) throw new Error(`cópia isolada ausente: ${BINARIO} (ditto de /tmp/summa-nativo-base/Summa.app)`);
if (!existsSync(FAKE)) throw new Error(`fake OpenCode ausente: ${FAKE}`);

const RUNTIME = path.join(BASE, `runtime153-b11-${tema}-${cenario}`);
const iso = criarBaseIsolada('capturar-153-b11');
const HOME_ISO = path.join(BASE, `home153-b11-${tema}-${cenario}`);
const TMP_ISO = path.join(BASE, `tmp153-b11-${tema}-${cenario}`);
const LOG_FAKE = path.join(BASE, `fake153-b11-${tema}-${cenario}.log`);
for (const dir of [RUNTIME, HOME_ISO, TMP_ISO]) {
  rmSync(dir, {recursive: true, force: true});
  mkdirSync(dir, {recursive: true});
}
rmSync(LOG_FAKE, {force: true});

const cursoId = 'curso-b11';
const cursoPasta = path.join(RUNTIME, 'curso-b11');
mkdirSync(cursoPasta, {recursive: true});

/** PDF mínimo válido de 1 página (estrutura vazia não precisa dele). */
function pdfMinimo() {
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    '<< /Length 44 >>\nstream\nBT /F1 24 Tf 72 720 Td (B8) Tj ET\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const desloc = [];
  objetos.forEach((corpo, i) => {
    desloc.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${corpo}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (const d of desloc) pdf += `${String(d).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return pdf;
}

if (cenario !== 'virgem') {
  const pdf = path.join(cursoPasta, 'sintetico-b11.pdf');
  writeFileSync(pdf, pdfMinimo());
  const config = {
    vaultPath: RUNTIME,
    courses: [{
      id: cursoId, name: 'Estudo (B.11)', path: cursoPasta, folder: cursoPasta, workspaceId: cursoId,
      live: {structure: [{id: 'leitura-1', label: 'Enunciado', type: 'pdf'}]},
    }],
    desk: {panels: {[cursoId]: [{label: 'Enunciado', document: 'sintetico-b11.pdf', page: 1}]}},
  };
  writeFileSync(path.join(RUNTIME, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
  const conversations = createRequire(path.join(APP, 'Contents/Resources/app/package.json'))('./src/agents/conversations.cjs');
  const sessao = conversations.createNativeConversation({runtime: RUNTIME, courseId: cursoId, engine: 'opencode'});
  const desk = {
    courseId: cursoId, session: sessao,
    courseStates: {[cursoId]: {session: sessao, sessions: [{path: sessao}]}},
    theme: tema === 'escuro' ? 'dark' : 'light',
    uiLanguage: 'pt-BR',
    pdfs: [{path: pdf, page: 1}],
  };
  writeFileSync(path.join(RUNTIME, 'desk.json'), `${JSON.stringify(desk, null, 2)}\n`);
} else {
  // virgem escuro: só o tema semeado; sem config.json a tela é o setup.
  writeFileSync(path.join(RUNTIME, 'desk.json'),
    `${JSON.stringify({theme: tema === 'escuro' ? 'dark' : 'light'}, null, 2)}\n`);
}

/** @param {number} pid @returns {Promise<string>} */
function idDaJanela(pid) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], (erro, saida) => {
      if (erro) return reject(erro);
      const wid = String(saida).trim().split(/\s+/)[0];
      if (!wid) return reject(new Error(`janela.swift não achou janela do pid ${pid}`));
      resolve(wid);
    });
  });
}

/**
 * @param {number} pid @param {string} destinoPng @returns {Promise<void>}
 */
function capturarJanela(pid, destinoPng) {
  return idDaJanela(pid).then((wid) => new Promise((resolve, reject) => {
    execFile('screencapture', ['-x', '-o', '-l', wid, destinoPng], (erro) => (erro ? reject(erro) : resolve()));
  }));
}

class ClienteCdp {
  /** @param {string} url ws do alvo */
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

  /** @returns {Promise<void>} */
  conectar() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(), {once: true});
      this.ws.addEventListener('error', () => reject(new Error('CDP: websocket falhou ao abrir')), {once: true});
    });
  }

  /**
   * @param {string} metodo @param {Record<string, unknown>} [params]
   * @returns {Promise<any>}
   */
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

  /** @param {string} expressao @returns {Promise<any>} */
  async avaliar(expressao) {
    const resultado = await this.enviar('Runtime.evaluate', {expression: expressao, returnByValue: true, awaitPromise: true});
    if (resultado?.exceptionDetails) {
      throw new Error(`CDP avaliar falhou: ${resultado.exceptionDetails.text || JSON.stringify(resultado.exceptionDetails)}`);
    }
    return resultado?.result?.value;
  }

  /**
   * @param {string} nome @param {string} expressao @param {number} timeoutMs
   * @returns {Promise<any>}
   */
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

const porta = 19400 + Math.floor(Math.random() * 400);
const env = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: RUNTIME,
  LEARNING_DESK_OPENCODE: FAKE,
  LEARNING_DESK_OPENCODE_BASE: 'http://127.0.0.1:9',
  FAKE_OPENCODE_LOG: LOG_FAKE,
  SUMMA_NATIVO_TEMA: tema,
});
delete env.ELECTRON_RUN_AS_NODE;
if (cenario === 'permissao') env.FAKE_OPENCODE_ASK = '1';
if (cenario === 'compactacao') env.FAKE_OPENCODE_MANUAL_COMPACT = 'ended';
const PNG_1PX_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAKAAAAAwCAIAAAAZy+Y5AAABxklEQVR4nO3R4WoOAACG0U8TLZo0kYhEpIlEE2kiEYkmkSfRtMia1haJSBPJshaRiEjWlohEk4hkeRLRJCJtkYhEJGtSbsOP99zCKRSwHxZhfxyAA7EYB+FgLMEhOBRLcRgOxxE4EkfhaByDY3EcjscJOBEn4WQswyk4FafhdJyBM7EcZ+FsnINzsQLn4XxcgAtxES7GJbgUl+FyXIGVuBJX4Wpcg2sRXIfrcQNW4Uasxk24GbdgDdbiVqzDemzAbbgdd+BO3IW7cQ/uxUbch/vxAB7EQ9iEh7EZW/AIHsVjeBxP4Ek8hafxDJ7Fc3geL2ArtmE7XsRLeBmv4FW8htfxBnbgTbyFt/EO3sV7eB8fYCc+RPERPsYn+BSfYRc+xxf4El/ha3yDb7Ebe/AdvscP+BE/4Wf8gl/xG37HH/gTf+Fv7MU+/IN/sZDgBCc4wQlOcIITnOAEJzjBCU5wghOc4AQnOMEJTnCCE5zgBCc4wQlOcIITnOAEJzjBCU5wghOc4AQnOMEJTnCCE5zgBCc4wQlOcIITnOAEJzjBCU5wghOc4AQnOMEJTnCCE5zgBCc4wQlOcIITnOAEJzjBCU5wgv/34H/6YslhKllKlQAAAABJRU5ErkJggg==';
if (cenario === 'imagem') {
  env.FAKE_OPENCODE_STEPS = JSON.stringify([{
    tool: {
      name: 'mesa_ler_pdf', id: 'call_153_img',
      input: {marcas: [{pagina: 2, arquivo: 'sintetico-b11.pdf'}], pagina: 2, caminho: path.join(cursoPasta, 'sintetico-b11.pdf')},
      content: [{type: 'text', text: 'página lida'}, {type: 'image', data: PNG_1PX_B64, mimeType: 'image/png', source: 'mesa-pdf-mark:2:sintetico-b11.pdf'}],
    },
    text: 'Vi a página marcada.',
  }]);
}

const filho = lancarAppIsolado(iso, BINARIO, [
  `--remote-debugging-port=${porta}`,
  ...argumentosElectronIsolados(iso),
  '.',
], {cwd: path.join(APP, 'Contents/Resources/app'), env, stdio: ['ignore', 'pipe', 'pipe']});
const linhas = [];
filho.stdout.on('data', (d) => linhas.push(String(d)));
filho.stderr.on('data', (d) => linhas.push(String(d)));
const matar = () => { try { filho.kill('SIGKILL'); } catch { /* já morreu */ } };
process.on('exit', matar);

/** @param {number} ms @returns {Promise<void>} */
function dormir(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function alvoCdp() {
  const limite = Date.now() + 60000;
  for (;;) {
    try {
      const resposta = await fetch(`http://127.0.0.1:${porta}/json/list`);
      const alvos = await resposta.json();
      const pagina = alvos.find((a) => a.type === 'page' && a.webSocketDebuggerUrl
        && !/devtools|about:blank/.test(a.url || ''));
      if (pagina) {
        console.log('alvos:', alvos.map((a) => `${a.type} ${a.url}`).join(' | '));
        return pagina.webSocketDebuggerUrl;
      }
    } catch { /* subindo */ }
    if (Date.now() > limite) throw new Error('CDP: /json/list nunca respondeu');
    await dormir(400);
  }
}

const urlWs = await alvoCdp();
const cdp = new ClienteCdp(urlWs);
await cdp.conectar();
await cdp.enviar('Page.enable');
await cdp.enviar('Runtime.enable');

const destino = (nome) => path.join(BASE, nome);

/**
 * @param {string} texto @returns {Promise<void>}
 */
async function enviarPrompt(texto) {
  // espera o tutor conectar (chip pronto), como na B.3
    await cdp.esperar('matéria sintética da semente', `document.body && document.body.textContent.includes('Estudo (B.11)')`, 45000).catch(() => null);
  exigirMateriaSintetica(String(await cdp.avaliar(`document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), 'Estudo (B.11)');
  await cdp.esperar('tutor conectado',
    `(() => { const t = document.body ? document.body.innerText : ''; return !t.includes('não atendeu') && (t.includes('DeepSeek') || t.includes('Pergunte aqui') || document.getElementById('composer-field') && !document.getElementById('composer-field').disabled); })()`,
    45000);
  const centroElemento = async (/** @type {string} */ seletor) => cdp.avaliar(
    `(() => { const el = document.querySelector(${JSON.stringify(seletor)}); if (!el) return null; const r = el.getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.top + r.height / 2}; })()`);
  const clicarEm = async (/** @type {{x:number,y:number}} */ ponto) => {
    await cdp.enviar('Input.dispatchMouseEvent', {type: 'mousePressed', x: ponto.x, y: ponto.y, button: 'left', clickCount: 1});
    await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseReleased', x: ponto.x, y: ponto.y, button: 'left', clickCount: 1});
  };
  const centroCampo = await centroElemento('#composer-field');
  if (!centroCampo) throw new Error('composer #composer-field ausente');
  await cdp.enviar('Page.bringToFront').catch(() => null);
  await cdp.avaliar(`document.getElementById('composer-field')?.focus()`);
  await clicarEm(centroCampo);
  await cdp.enviar('Input.insertText', {text: texto});
  await dormir(600);
  let digitado = await cdp.avaliar(`document.getElementById('composer-field')?.value || ''`);
  if (!String(digitado).includes(texto)) {
    // fallback: foco + execCommand; depois setter nativo com evento input
    await cdp.avaliar(`(() => { try { const el = document.getElementById('composer-field'); el.focus(); document.execCommand('insertText', false, ${JSON.stringify(texto)}); return el.value; } catch { return ''; } })()`).catch(() => null);
    await dormir(300);
    digitado = await cdp.avaliar(`document.getElementById('composer-field')?.value || ''`);
  }
  if (!String(digitado).includes(texto)) {
    await cdp.avaliar(`(() => { const el = document.getElementById('composer-field'); const proto = Object.getPrototypeOf(el); const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(proto), 'value')?.set; if (setter) setter.call(el, ${JSON.stringify(texto)}); else el.value = ${JSON.stringify(texto)}; el.dispatchEvent(new Event('input', {bubbles: true})); return el.value; })()`);
    await dormir(300);
    digitado = await cdp.avaliar(`document.getElementById('composer-field')?.value || ''`);
  }
  if (!String(digitado).includes(texto)) {
    const estado = await cdp.avaliar(`(() => { const el = document.getElementById('composer-field'); return {disabled: el.disabled, readOnly: el.readOnly, activeId: document.activeElement && document.activeElement.id}; })()`);
    throw new Error(`prompt não entrou no composer (veio ${JSON.stringify(digitado)}; estado ${JSON.stringify(estado)})`);
  }
  await cdp.esperar('botão enviar habilitado',
    `(() => { const b = document.querySelector('#send'); return b && !b.disabled; })()`, 20000)
    .catch(() => null);
  const centroEnvio = await centroElemento('#send');
  if (centroEnvio) await clicarEm(centroEnvio);
  await cdp.avaliar(`document.querySelector('#send')?.click()`).catch(() => null);
  const enter = {key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13};
  await cdp.enviar('Input.dispatchKeyEvent', {type: 'keyDown', ...enter});
  await cdp.enviar('Input.dispatchKeyEvent', {type: 'keyUp', ...enter});
}

const corpoContem = (/** @type {string} */ trecho) =>
  `document.body && document.body.innerText.includes(${JSON.stringify(trecho)})`;

/** Fecha o modal "Novidades" de primeira abertura, se estiver visível. */
async function dispensarNovidades() {
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const fechou = await cdp.avaliar(`(() => {
      const botoes = [...document.querySelectorAll('button')];
      const b = botoes.find((x) => x.innerText && x.innerText.trim() === 'Entendi'
        && x.offsetParent !== null);
      if (b) { b.click(); return true; }
      return false;
    })()`).catch(() => null);
    await dormir(600);
    const visivel = await cdp.avaliar(
      `(() => { const b = [...document.querySelectorAll('button')].find((x) => x.innerText && x.innerText.trim() === 'Entendi' && x.offsetParent !== null); return !!b; })()`)
      .catch(() => null);
    if (!visivel) return;
    void fechou;
  }
}

try {
  if (cenario === 'imagem' || cenario === 'compactacao') {
    await cdp.esperar('composer', `!!document.querySelector('#composer-field')`, 60000);
    await dispensarNovidades();
    await enviarPrompt(cenario === 'imagem' ? 'lê a página 2 marcada' : 'pensar profundo');
    await cdp.esperar('resposta do turno', cenario === 'imagem' ? corpoContem('Vi a página marcada') : `${corpoContem('É o OD')} || ${corpoContem('OD')}`, 45000);
    await dormir(1000);
    if (cenario === 'compactacao') {
      await enviarPrompt('/compact');
      await dormir(4000);
    }
    await dispensarNovidades();
    const resumoVisivel = await cdp.avaliar(`document.body && document.body.innerText.includes('Resumo falso da conversa.')`).catch(() => null);
    const imagensNoChat = await cdp.avaliar(`document.querySelectorAll('#messages img, .msg img, img[data-mesa]').length`).catch(() => null);
    console.log('sonda B.11:', JSON.stringify({resumoVisivel, imagensNoChat}));
    await cdp.avaliar(`window.scrollTo(0, document.body.scrollHeight)`).catch(() => null);
    await capturarJanela(filho.pid, destino(`153-b11-${cenario}-${tema}.png`));
    console.log('OK', cenario, tema);
  } else if (cenario === 'virgem') {
    await cdp.esperar('tela de setup',
      `document.body && document.body.innerText.length > 40`, 60000);
    await dormir(1500);
    await capturarJanela(filho.pid, destino(`setup-153-virgem-${tema}.png`));
    console.log('OK virgem', tema);
  } else if (cenario === 'permissao') {
    await cdp.esperar('composer', `!!document.querySelector('#composer-field')`, 60000);
    await dispensarNovidades();
    await enviarPrompt('o que e uma derivada');
    // o host recusa a permissão e encerra: a marca de erro aparece.
    await cdp.esperar('turno encerrado após recusa',
      `${corpoContem('Erro do tutor')} || ${corpoContem('interrompido')}`, 30000)
      .catch(() => null);
    await dispensarNovidades();
    await capturarJanela(filho.pid, destino(`153-b8-permissao-${tema}.png`));
    console.log('OK permissao', tema);
  } else {
    await cdp.esperar('composer', `!!document.querySelector('#composer-field')`, 60000);
    await dispensarNovidades();
    await enviarPrompt('pensar profundo');
    await cdp.esperar('resposta do turno',
      `${corpoContem('É o OD')} || ${corpoContem('OD')}`, 45000);
    await dormir(800);
    await dispensarNovidades();
    await capturarJanela(filho.pid, destino(`153-b8-turno-${tema}.png`));
    console.log('OK turno', tema);
    // retry visível: clica em .msg-retry
    const clicouRetry = await cdp.avaliar(
      `(() => { const b = document.querySelector('.msg-retry'); if (!b) return false; b.click(); return true; })()`);
    if (clicouRetry) {
      await dormir(2500);
      await dispensarNovidades();
      await capturarJanela(filho.pid, destino(`153-b8-retry-${tema}.png`));
      console.log('OK retry', tema);
    } else {
      console.log('retry: botão ausente nesta corrida');
    }
    // biblioteca de conversas
    await cdp.avaliar(`document.querySelector('#session-title')?.click()`);
    await dormir(1200);
    await dispensarNovidades();
    await cdp.avaliar(`document.querySelector('#session-title')?.click()`).catch(() => null);
    await dormir(800);
    await capturarJanela(filho.pid, destino(`153-b8-biblioteca-${tema}.png`));
    console.log('OK biblioteca', tema);
  }
} finally {
  matar();
  await dormir(500);
  const logFake = existsSync(LOG_FAKE) ? readFileSync(LOG_FAKE, 'utf8') : '(sem log)';
  console.log('--- fake log (tail) ---\n' + logFake.split('\n').slice(-8).join('\n'));
}



