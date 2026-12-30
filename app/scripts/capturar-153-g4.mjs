// @ts-check
/* Varredura G4 (sistema/diálogos/cromo) — lado fiel 1.5.3 por CDP:
   paleta ⌘K, painel de backup, notas de versão e Sobre, com despejo
   estrutural opt-in (ESTRUTURA_SAIDA, trava de locale pt-BR análoga
   à do b6) e foco travado no ato da foto (ativar-app.swift).
   Uso: node scripts/capturar-153-g4.mjs <claro|escuro> <paleta|backup|novidades|sobre> <destino.png>
   Semente = a do b6 (matéria sintética Estudo (B.1)); novidades semeia
   releaseNotesSeen antigo, os demais '1.5.3' (sem modal). */
import {spawn, execFile} from 'node:child_process';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {montarRuntimeEstudoB1} from './semente-estado-travado.mjs';
import {lancarAppIsolado, ambienteIsolado, argumentosElectronIsolados, criarBaseIsolada, exigirMateriaSintetica} from './isolamento-captura.mjs';
import {encerrarArvoreDoFilho} from './encerrar-arvore.mjs';
import {extrairFonteDespejo} from './estrutural.mjs';

const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const cenario = process.argv[3] || 'paleta';
const destino = process.argv[4];
if (!destino) throw new Error('uso: capturar-153-g4.mjs <claro|escuro> <paleta|backup|novidades|sobre> <destino.png>');
if (!['paleta', 'backup', 'novidades', 'sobre'].includes(cenario)) {
  throw new Error(`cenário G4 desconhecido: ${cenario} (esperado paleta|backup|novidades|sobre)`);
}
const BASE = process.env.B6_BASE || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b6-prova');
const REF_DESK = process.env.SUMMA153_REF_DESK || 'ref153';
const BINARIO = path.join(REF_DESK, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const RUNTIME = path.join(BASE, `runtime153-g4-${tema}-${cenario}`);
const iso = criarBaseIsolada('capturar-153-g4');
const PDF_ORIGEM = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b2-prova/sintetico-1000.pdf');
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const MARCADOR = 'Estudo (B.1)';
if (!existsSync(BINARIO)) throw new Error(`Electron da fiel 1.5.3 não achado em ${BINARIO} (ref153 sem node_modules? instale antes)`);

const criarSessao = (opcoes) => createRequire(path.join(REF_DESK, 'package.json'))('./src/agents/conversations.cjs')
  .createNativeConversation(opcoes);

class ClienteCdp {
  /** @param {string} url ws do alvo */
  constructor(url) {
    this.ws = new WebSocket(url);
    this.sequencia = 0;
    /** @type {Map<number, {resolve: (v: any) => void, reject: (e: Error) => void}>} */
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

  /** @param {string} nome @param {string} expressao @returns {Promise<any>} */
  async esperar(nome, expressao) {
    const limite = Date.now() + 60000;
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

/**
 * @param {number} pid @returns {Promise<string>}
 */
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

/** @param {number} ms @returns {Promise<void>} */
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

montarRuntimeEstudoB1({
  raiz: RUNTIME, tema, pdfOrigem: PDF_ORIGEM, limparRaiz: true,
  releaseNotesSeen: cenario === 'novidades' ? '1.4.0' : '1.5.3', criarSessao,
});
const ambiente = ambienteIsolado(iso, {
  LEARNING_DESK_RUNTIME: RUNTIME,
  LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8',
});
const filho = lancarAppIsolado(iso, BINARIO, [REF_DESK, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR'], {cwd: REF_DESK, env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
let saidaDevtools = '';
filho.stderr.on('data', (pedaco) => { saidaDevtools += String(pedaco); });

async function derrubar() {
  await encerrarArvoreDoFilho(filho);
}

try {
  const wsDevtools = await new Promise((resolve, reject) => {
    const limite = Date.now() + 45000;
    const sondar = setInterval(() => {
      const achado = /DevTools listening on (ws:\/\/\S+)/.exec(saidaDevtools);
      if (achado) { clearInterval(sondar); resolve(achado[1]); return; }
      if (Date.now() > limite) { clearInterval(sondar); reject(new Error(`CDP: DevTools não anunciou a porta; stderr: ${saidaDevtools.slice(-400)}`)); }
    }, 300);
  });
  const baseHttp = wsDevtools.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');
  const alvoPrincipal = await (async () => {
    const limite = Date.now() + 45000;
    for (;;) {
      const lista = await (await fetch(`${baseHttp}/json/list`).catch(() => null))?.json().catch(() => []) || [];
      const achado = lista.find((t) => t.type === 'page' && /Summa/.test(t.title || ''));
      if (achado) return achado;
      if (Date.now() > limite) throw new Error('CDP: página principal não apareceu');
      await dormir(500);
    }
  })();
  console.log(`alvo principal: ${alvoPrincipal.title}`);
  const cdp = new ClienteCdp(alvoPrincipal.webSocketDebuggerUrl);
  await cdp.conectar();
  await cdp.esperar('matéria sintética da semente', `document.body && document.body.textContent.includes('Estudo (B.1)')`);
  exigirMateriaSintetica(String(await cdp.avaliar(`document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), MARCADOR);
  await dormir(2500);

  if (cenario === 'novidades') {
    await cdp.esperar('diálogo de novidades', `!!document.querySelector('#release-notes-dialog')`);
    console.log('release-notes-dialog presente');
  } else {
    /* Fecha o modal de novidades se ele aparecer (Entendi), como no b6. */
    await cdp.avaliar(`(() => {
      const entendi = [...document.querySelectorAll('button')].find((el) => (el.textContent || '').trim() === 'Entendi');
      if (entendi) entendi.click();
      return !!entendi;
    })()`).catch(() => false);
    await dormir(1200);
    if (!filho.pid) throw new Error('processo do Electron sem pid');
    if (cenario === 'paleta') {
      await new Promise((resolve, reject) => {
        execFile('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(filho.pid), 'cmd', '40', 'wait', '1800'], (erro, saida, stderr) => {
          if (erro) reject(new Error(`gestos cmd K falhou: ${stderr}`));
          else resolve(saida);
        });
      });
      await cdp.esperar('paleta aberta', `(() => { const i = document.querySelector('.palette-input'); return !!i && !i.closest('[hidden]') && i.offsetParent !== null; })()`);
      console.log('paleta aberta com ⌘K real');
    } else if (cenario === 'backup') {
      const clicouMenu = await cdp.avaliar(`(() => {
        const gatilho = document.querySelector('#study-menu .nav-trigger');
        if (!gatilho) return false;
        gatilho.click();
        return true;
      })()`);
      console.log(`menu Estudar clicado: ${clicouMenu}`);
      await cdp.esperar('item Backup no menu Estudar', `[...document.querySelectorAll('#study-menu .nav-pop button')].some((b) => (b.textContent || '').trim() === 'Backup')`);
      await cdp.avaliar(`(() => {
        const item = [...document.querySelectorAll('#study-menu .nav-pop button')].find((b) => (b.textContent || '').trim() === 'Backup');
        item?.click();
        return !!item;
      })()`);
      await cdp.esperar('painel de backup aberto', `(() => { const d = document.querySelector('#mesa-backup-panel'); return !!d && (d.open === true || d.offsetParent !== null || getComputedStyle(d).display !== 'none'); })()`);
      console.log('painel de backup aberto pelo menu Estudar');
    } else if (cenario === 'sobre') {
      await new Promise((resolve, reject) => {
        execFile('swift', [path.join(RAIZ_SCRIPTS, 'clicar-menu-ax.swift'), String(filho.pid), 'Ajuda|Help', 'Sobre a Summa'], (erro, saida, stderr) => {
          if (erro) reject(new Error(`clicar-menu-ax Sobre falhou: ${stderr} ${saida}`));
          else resolve(saida);
        });
      });
      await cdp.esperar('diálogo Sobre aberto', `document.querySelector('#about-dialog')?.open === true`);
      console.log('about-dialog aberto pelo menu Ajuda (AX)');
    }
  }
  await dormir(1800);

  if (process.env.ESTRUTURA_SAIDA) {
    const fonteShim = readFileSync(path.join(RAIZ_SCRIPTS, '..', 'casca-real', 'shim-boot.mjs'), 'utf8');
    const despejo = await cdp.avaliar(`(${extrairFonteDespejo(fonteShim)})()`);
    if (!String(despejo?.locale || '').startsWith('pt')) {
      throw new Error(`locale da fiel ≠ pt-BR (recebido: ${JSON.stringify(despejo?.locale)}; esperado: pt*; despejo recusado)`);
    }
    writeFileSync(process.env.ESTRUTURA_SAIDA, `${JSON.stringify(despejo, null, 2)}\n`);
    console.log(`estrutura salva: ${process.env.ESTRUTURA_SAIDA} (${despejo?.linhas?.length} linhas, locale ${despejo?.locale})`);
  }

  if (!filho.pid) throw new Error('processo do Electron sem pid');
  const wid = await idDaJanela(filho.pid);
  const geo = await new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(filho.pid)], (e, so) => resolve(e ? '' : String(so).trim()));
  });
  /* Foco no ato da foto (G4 cromo): ativar DEPOIS de resolver a janela. */
  await new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(filho.pid)], () => resolve(undefined));
  });
  console.log(`janela: ${geo}`);
  await new Promise((resolve, reject) => {
    execFile('screencapture', ['-x', '-o', '-l', wid, destino], (erro) => (erro ? reject(erro) : resolve(undefined)));
  });
  console.log(`captura salva: ${destino} (tema ${tema}, cenário ${cenario})`);
} finally {
  await derrubar();
}


