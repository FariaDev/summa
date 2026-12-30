// @ts-check
/* Captura do assistente de primeira abertura (runtime virgem) da Summa
   1.5.3 isolada para a revisão F4: runtime vazio (sem config nem
   matéria — o gatilho do assistente é needsSetup/sem matéria), locale
   do SO forçado pt-BR por processo (`-AppleLanguages (pt-BR)` no argv,
   precedente R5MENU), bounds 1200x700 na semente mínima do desk.json
   (a janela nasce no tamanho do par) e tema clicado no seletor do
   próprio assistente. Nada além do bounds é semeado: idioma/tema vêm
   do locale forçado e do clique, como um primeiro uso real.
   Uso: node scripts/capturar-153-virgem.mjs <claro|escuro> <destino.png> */
import {spawn, execFile, execFileSync} from 'node:child_process';
import {mkdirSync, readFileSync, writeFileSync, existsSync, rmSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada} from './isolamento-captura.mjs';
import {expandirDespejo, extrairFonteDespejo} from './estrutural.mjs';

const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const destino = process.argv[3];
if (!destino) throw new Error('uso: capturar-153-virgem.mjs <claro|escuro> <destino.png>');

/* B6_BASE: base fora do cache interno (padrão F2). */
const BASE = process.env.B6_BASE || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b6-prova');
const REF_DESK = process.env.SUMMA153_REF_DESK || 'ref153';
const BINARIO = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
if (!existsSync(BINARIO)) throw new Error(`Electron da fiel 1.5.3 não achado em ${BINARIO} (ref153 sem node_modules? instale antes)`);
const RUNTIME = path.join(BASE, `runtime153-virgem-${tema}`);
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const iso = criarBaseIsolada('capturar-153-virgem');

rmSync(RUNTIME, {recursive: true, force: true});
mkdirSync(RUNTIME, {recursive: true});
// Só o bounds: o resto do desk.json é default do boot (normalizeDesk).
// SUMMA153_LARGURA: par a 1100x700 da fatia de viewport (padrão 1200x700
// da F4); espelho do SUMMA_B6_LARGURA do lado do porte.
const LARGURA_VIRGEM = Number(process.env.SUMMA153_LARGURA || 1200);
writeFileSync(path.join(RUNTIME, 'desk.json'), `${JSON.stringify({
  bounds: {x: 40, y: 50, width: LARGURA_VIRGEM, height: 700},
}, null, 2)}\n`);

const ambiente = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: RUNTIME,
  LEARNING_DESK_DIR: REF_DESK,
  LANG: 'pt_BR.UTF-8',
});
// O harness pode exportar ELECTRON_RUN_AS_NODE=1; com ele o Electron roda
// como Node puro e o main quebra (medido na fatia 15).
delete ambiente.ELECTRON_RUN_AS_NODE;
const filho = lancarAppIsolado(iso, BINARIO, [REF_DESK, '-AppleLanguages', '(pt-BR)', ...argumentosElectronIsolados(iso), '--remote-debugging-port=0'], {cwd: REF_DESK, env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
let saidaDevtools = '';
filho.stderr.on('data', (pedaco) => { saidaDevtools += String(pedaco); });

async function derrubar() {
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await new Promise((r) => setTimeout(r, 1200));
  let vivos = [];
  try {
    vivos = execFileSync('pgrep', ['-P', String(filho.pid)], {encoding: 'utf8'}).trim().split('\n').filter(Boolean);
  } catch { /* sem filhos vivos */ }
  for (const pid of vivos) { try { process.kill(Number(pid), 'SIGKILL'); } catch { /* já saiu */ } }
  if (filho.exitCode === null && filho.signalCode === null) { try { filho.kill('SIGKILL'); } catch { /* já saiu */ } }
  await new Promise((r) => setTimeout(r, 500));
}

/** @param {number} pid @returns {Promise<string>} */
function idDaJanela(pid) {
  return new Promise((resolve, reject) => {
    const limite = Date.now() + 30000;
    const tentar = () => {
      execFile('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], (erro, saida) => {
        const wid = !erro ? String(saida).trim().split(/\s+/)[0] : '';
        if (wid) return resolve(wid);
        if (Date.now() > limite) return reject(new Error(`janela.swift não achou janela do pid ${pid} em 30s`));
        setTimeout(tentar, 500);
      });
    };
    tentar();
  });
}

/**
 * Cliente CDP mínimo sobre o WebSocket do alvo da página — mesmo desenho
 * de capturar-153-b7.mjs.
 * @param {string} wsUrl
 */
function conectarCdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let seq = 0;
  /** @type {Map<number, (msg: any) => void>} */
  const pendentes = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pendentes.has(msg.id)) {
      pendentes.get(msg.id)(msg);
      pendentes.delete(msg.id);
    }
  });
  const pronta = new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve(), {once: true});
    ws.addEventListener('error', reject, {once: true});
  });
  /**
   * @param {string} metodo @param {Record<string, unknown>} [params]
   * @returns {Promise<any>}
   */
  const enviar = (metodo, params = {}) => pronta.then(() => new Promise((resolve) => {
    const id = ++seq;
    pendentes.set(id, (msg) => resolve(msg.result ?? msg.error ?? null));
    ws.send(JSON.stringify({id, method: metodo, params}));
  }));
  /** @param {string} expr @returns {Promise<unknown>} */
  const avaliar = async (expr) => {
    const res = await enviar('Runtime.evaluate', {expression: expr, returnByValue: true, awaitPromise: true});
    if (res?.exceptionDetails) throw new Error(`evaluate falhou: ${JSON.stringify(res.exceptionDetails).slice(0, 300)}`);
    return res?.result?.value;
  };
  return {ws, enviar, avaliar, pronta};
}

try {
  const wsDevtools = await new Promise((resolve, reject) => {
    const limite = Date.now() + 45000;
    const sondar = setInterval(() => {
      const achado = /DevTools listening on (ws:\/\/\S+)/.exec(saidaDevtools);
      if (achado) { clearInterval(sondar); resolve(achado[1]); return; }
      if (Date.now() > limite) { clearInterval(sondar); reject(new Error('CDP da fiel não anunciou em 45s')); }
    }, 300);
  });
  const baseHttp = wsDevtools.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');
  let alvo = null;
  const limiteAlvo = Date.now() + 45000;
  while (!alvo && Date.now() < limiteAlvo) {
    try {
      const lista = await (await fetch(`${baseHttp}/json/list`)).json();
      alvo = lista.find((/** @type {{type: string, title?: string}} */ t) => t.type === 'page' && /Summa/.test(t.title || ''));
    } catch { /* subindo */ }
    if (!alvo) await new Promise((r) => setTimeout(r, 500));
  }
  if (!alvo) throw new Error('alvo principal Summa não apareceu no CDP');
  console.log(`alvo principal: ${alvo.title}`);
  const cdp = conectarCdp(alvo.webSocketDebuggerUrl);
  await cdp.pronta;
  await cdp.enviar('Page.enable');
  await cdp.enviar('Runtime.enable');

  // Espera o assistente montar (módulo lazy de ~125 KiB: a casca aparece
  // antes; fotografar cedo demais pega a shell sem o assistente).
  const limiteWizard = Date.now() + 90000;
  let textoWizard = '';
  while (Date.now() < limiteWizard) {
    try { textoWizard = String(await cdp.avaliar(`document.body ? document.body.innerText : ''`) ?? ''); } catch { textoWizard = ''; }
    if (/Boas-vindas à Summa/.test(textoWizard)) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  if (!/Boas-vindas à Summa/.test(textoWizard)) {
    throw new Error(`assistente não montou em 90s; innerText=${JSON.stringify(textoWizard.slice(0, 200))}`);
  }

  /**
   * Clica o primeiro elemento visível cujo texto contém o alvo.
   * @param {string} alvoTexto @returns {Promise<boolean>}
   */
  async function clicarTexto(alvoTexto) {
    const expr = `(() => {
      const els = [...document.querySelectorAll('button,[role="button"],a,label')];
      const visivel = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
      const el = els.find((c) => visivel(c) && (c.textContent || '').trim().includes(${JSON.stringify(alvoTexto)}));
      if (!el) return false;
      el.scrollIntoView({block: 'center'});
      el.click();
      return true;
    })()`;
    return Boolean(await cdp.avaliar(expr));
  }

  // Idioma: garante pt-BR no seletor do próprio assistente.
  console.log(`clique "Português": ${await clicarTexto('Português')}`);
  await new Promise((r) => setTimeout(r, 1000));
  // Tema: clica Claro/Escuro no seletor do assistente (nunca Sistema).
  const alvoTema = tema === 'escuro' ? 'Escuro' : 'Claro';
  console.log(`clique "${alvoTema}": ${await clicarTexto(alvoTema)}`);
  await new Promise((r) => setTimeout(r, 1800));

  const wid = await idDaJanela(filho.pid);
  const geo = await new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(filho.pid)], (e, so) => resolve(e ? '' : String(so).trim()));
  });
  console.log(`janela: ${geo}`);
  if (!new RegExp(`,${LARGURA_VIRGEM},700$`).test(geo)) console.log(`AVISO: geometria fora de ${LARGURA_VIRGEM}x700: ${geo}`);

  /* Despejo estrutural opt-in (varredura G4, análogo ao b6): mesma
     fonte do porte, via CDP; locale ≠ pt recusa o par (exit ≠ 0). */
  if (process.env.ESTRUTURA_SAIDA) {
    const fonteShim = readFileSync(path.join(RAIZ_SCRIPTS, '..', 'casca-real', 'shim-boot.mjs'), 'utf8');
    const despejo = await cdp.avaliar(`(${extrairFonteDespejo(fonteShim)})()`);
    if (!String(despejo?.locale || '').startsWith('pt')) {
      throw new Error(`locale da fiel ≠ pt-BR (recebido: ${JSON.stringify(despejo?.locale)}; esperado: pt*; despejo recusado)`);
    }
    const textos = expandirDespejo(despejo).linhas.map((l) => String(l.texto || '')).join('\n');
    if (!textos.includes('Boas-vindas')) {
      throw new Error(`UI da fiel não está no assistente virgem (locale do motor: ${JSON.stringify(despejo?.locale)}; esperado: texto "Boas-vindas" no despejo)`);
    }
    writeFileSync(process.env.ESTRUTURA_SAIDA, `${JSON.stringify(despejo, null, 2)}\n`);
    console.log(`estrutura salva: ${process.env.ESTRUTURA_SAIDA} (${despejo?.linhas?.length} linhas, locale ${despejo?.locale})`);
  }

  /* Foco travado da varredura (G4 cromo): ativa a janela no ato da
     foto dos dois lados, para o cromo nativo ser comparável. */
  await new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(filho.pid)], () => resolve(undefined));
  });
  await execFile('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`captura salva: ${destino} (tema ${tema})`);
} finally {
  await derrubar();
}
