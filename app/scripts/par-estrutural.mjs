// @ts-check
/* Peças comuns dos pares fiel 1.5.3 × porte Tauri com despejo estrutural:
   lançamento/gestos/janela, congelamento do relógio da fiel, escopo por id e
   renorm do prefixo do diálogo do porte. Servem ao roteiro das Estatísticas
   (`capturar-par-estatisticas-relogio.mjs`) e ao roteiro genérico por tela
   (`capturar-par-tela.mjs`); nenhum helper aqui abre o app fora de
   `isolamento-captura.mjs` nem usa dados reais. */
import {execFile} from 'node:child_process';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import path from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

import {ClienteCdp, dimensoesPng} from './captura-cdp.mjs';
import {INSTANTE_CONGELADO_MS} from './semente-estado-travado.mjs';

export const execFileP = promisify(execFile);
export const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
export const RAIZ_TAURI = path.join(RAIZ_SCRIPTS, '..');
export const REF_DESK_PADRAO = process.env.SUMMA153_REF_DESK
  || 'ref153';
export const FAKE_OPENCODE_PADRAO = process.env.SUMMA_NATIVO_FAKE_OPENCODE
  || path.join(RAIZ_TAURI, 'testes-fakes', 'fake-opencode.mjs');
export const MARCADOR_PADRAO = 'Estudo (B.1)';
export const INSTANTE = INSTANTE_CONGELADO_MS;
/** Locales do sistema forçados por processo (-AppleLanguages + LANG), como no
 *  roteiro fiel R5MENU: sem --lang, sem LEARNING_DESK_LOCALE, sem ?lang=. */
export const LOCAIS_PROCESSO = Object.freeze({
  'en-US': Object.freeze({locale: 'en-US', prefixo: 'en', env: 'en_US.UTF-8', apple: '(en-US)', ui: 'en'}),
  'pt-BR': Object.freeze({locale: 'pt-BR', prefixo: 'pt', env: 'pt_BR.UTF-8', apple: '(pt-BR)', ui: 'pt-BR'}),
});
export const LOCALE_PADRAO_TELAS = Object.freeze({
  locale: 'pt-BR', prefixo: 'pt', env: 'pt_BR.UTF-8', apple: '(pt-BR)', ui: 'pt-BR', viaProcesso: false,
});
/** Opções de idioma da tela: `localeSistema` força o locale por processo;
 *  telas sem o campo seguem o caminho pt-BR com `--lang=pt-BR` (capturas antigas). */
export function opcoesDeIdiomaDaTela(definicao) {
  const chave = definicao?.localeSistema;
  if (chave === undefined) return LOCALE_PADRAO_TELAS;
  if (!Object.hasOwn(LOCAIS_PROCESSO, chave)) {
    throw new Error(`tela ${JSON.stringify(definicao?.id ?? null)}: recebido localeSistema=${JSON.stringify(chave)}; esperado "en-US" ou "pt-BR"`);
  }
  return {...LOCAIS_PROCESSO[chave], viaProcesso: true};
}

/** Caminho do Electron da fiel 1.5.3. */
export function binarioFiel() {
  return path.join(REF_DESK_PADRAO, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
}

/** Binário do porte: env SUMMA_PORTE_BIN ou as cópias de prova no cache. */
export function binarioPorte() {
  const candidatos = [
    process.env.SUMMA_PORTE_BIN,
    path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-relogio-prova/Summa.app/Contents/MacOS/summa-nativo-tauri'),
    path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos/Summa.app/Contents/MacOS/summa-nativo-tauri'),
  ].filter(Boolean);
  const achado = candidatos.find((c) => existsSync(c));
  if (!achado) {
    throw new Error(`binário do porte não achado (recebido: ausente; esperado um de: ${candidatos.join(', ')} — build pela trava e copie o .app para o cache de prova ou defina SUMMA_PORTE_BIN)`);
  }
  return achado;
}

/** Espera `ms` de relógio real do harness (nunca o congelado). */
export function aguardar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Espera um marcador no `desk.log` do porte (ex.: boot concluído antes dos
 *  gestos) — lê o arquivo da casca isolada e recusa nomeando a cauda recebida
 *  se o limite estourar. @param {{casca: string, padrao: RegExp, rotulo?: string, limiteMs?: number, aguardar?: (ms: number) => Promise<unknown>}} opcoes */
export async function esperarMarcadorDeskLog({casca, padrao, rotulo = '', limiteMs = 30000, aguardar: esperar = aguardar}) {
  if (typeof casca !== 'string' || casca === '') {
    throw new Error(`esperarMarcadorDeskLog: recebido casca=${JSON.stringify(casca)}; esperado caminho da casca isolada`);
  }
  if (!(padrao instanceof RegExp)) {
    throw new Error(`esperarMarcadorDeskLog: recebido padrao=${JSON.stringify(padrao)}; esperado RegExp (marcador do desk.log)`);
  }
  const caminho = path.join(casca, 'desk.log');
  const fim = Date.now() + limiteMs;
  let texto = '';
  for (;;) {
    try { texto = readFileSync(caminho, 'utf8'); } catch { texto = ''; }
    padrao.lastIndex = 0;
    if (padrao.test(texto)) return texto;
    if (Date.now() >= fim) {
      throw new Error(`desk.log sem ${rotulo || String(padrao)} em ${Math.round(limiteMs / 1000)}s `
        + `(recebido cauda: ${JSON.stringify(texto.slice(-400))}; esperado ${String(padrao)} em ${JSON.stringify(caminho)})`);
    }
    await esperar(200);
  }
}

/** Porta livre para o inspector do processo principal da fiel. */
export function portaLivre() {
  return new Promise((resolve, reject) => {
    const servidor = createServer();
    servidor.once('error', reject);
    servidor.listen(0, '127.0.0.1', () => {
      const porta = servidor.address().port;
      servidor.close(() => resolve(porta));
    });
  });
}

/** Gestos HID reais do porte/fiel (frações da janela, como nas provas B.7). */
export async function gestos(pid, ...operacoes) {
  const r = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), ...operacoes]);
  return String(r.stdout || '');
}

/** Ativa o app do pid (NSRunningApplication.activate) antes de gestos/fotos. */
export async function ativarApp(pid) {
  const r = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pid)]);
  return String(r.stdout || '').trim();
}

/** Fotografa uma região fixa da tela e confere as dimensões do PNG (px 2×). */
export async function regiaoPng(args, destino, largura, altura, contexto = '') {
  if (!Array.isArray(args) || args.length === 0) {
    throw new Error(`regiaoPng: args=${JSON.stringify(args)}; esperado argumentos do screencapture (ex.: ['-R0,0,760,34'])`);
  }
  await execFileP('screencapture', ['-x', '-o', ...args, destino]);
  const dim = dimensoesPng(readFileSync(destino));
  if (!dim || dim.largura !== largura || dim.altura !== altura) {
    throw new Error(`região PNG ${destino}: recebido ${dim ? `${dim.largura}x${dim.altura}` : 'ilegível'}; esperado ${largura}x${altura}`);
  }
  console.log(`captura região salva: ${destino} (${dim.largura}x${dim.altura}${contexto ? `; ${contexto}` : ''})`);
  return dim;
}

/** Maior janela do pid ("<wid> <x>,<y>,<largura>,<altura>"). */
export async function infoJanela(pid) {
  const saida = await execFileP('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)]);
  const achado = /(\d+)\s+(-?\d+),(-?\d+),(\d+),(\d+)/.exec(String(saida.stdout).trim());
  if (!achado) {
    throw new Error(`janela.swift não deu o retângulo do pid ${pid} (recebido: ${JSON.stringify(String(saida.stdout).trim())}; esperado: "<wid> <x>,<y>,<largura>,<altura>")`);
  }
  return {wid: achado[1], x: Number(achado[2]), y: Number(achado[3]), largura: Number(achado[4]), altura: Number(achado[5])};
}

/** Retângulo da maior janela do pid (compatível com os roteiros antigos). */
export async function retanguloJanela(pid) {
  return infoJanela(pid);
}

/** Fotografa a janela do pid (PNG 2× da janela inteira, sem sombra);
 *  com `dimensoes` {largura, altura}, confere o tamanho do PNG. */
export async function janelaPng(pid, destino, contexto = '', dimensoes = null) {
  const info = await infoJanela(pid);
  await execFileP('screencapture', ['-x', '-o', '-l', info.wid, destino]);
  if (dimensoes) {
    const dim = dimensoesPng(readFileSync(destino));
    if (!dim || dim.largura !== dimensoes.largura || dim.altura !== dimensoes.altura) {
      throw new Error(`janela PNG ${destino}: recebido ${dim ? `${dim.largura}x${dim.altura}` : 'ilegível'}; esperado ${dimensoes.largura}x${dimensoes.altura}`);
    }
  }
  console.log(`captura salva: ${destino}${contexto ? ` (${contexto})` : ''}`);
}

/** Move o ponteiro real para um ponto absoluto de tela. */
export async function moverPonteiroAbsoluto(pid, x, y, esperarMs = 1600) {
  await gestos(pid, 'moveabs', String(x), String(y), 'wait', String(esperarMs));
}

/** Move o ponteiro real para fora da janela (limpa :hover dos dois lados). */
export async function moverPonteiroFora(pid, esperarMs = 1200) {
  const ret = await infoJanela(pid);
  const telaX = ret.x + ret.largura + 40;
  const telaY = ret.y + 100;
  await gestos(pid, 'moveabs', String(telaX), String(telaY), 'wait', String(esperarMs));
  console.log(`ponteiro fora da janela em (${telaX},${telaY}) de tela`);
}

/** Congela o `Date.now` do processo principal da fiel via inspector. @param {number} portaInspector @param {number} [instanteMs] */
export async function congelarMainFiel(portaInspector, instanteMs = INSTANTE) {
  const alvo = Number.isFinite(instanteMs) ? Number(instanteMs) : INSTANTE;
  const baseHttp = `http://127.0.0.1:${portaInspector}`;
  let wsUrl = '';
  const limite = Date.now() + 45000;
  for (;;) {
    const lista = await fetch(`${baseHttp}/json/list`).then((r) => r.json()).catch(() => []);
    const alvo = lista.find((t) => t.type === 'node' && t.webSocketDebuggerUrl);
    if (alvo) { wsUrl = alvo.webSocketDebuggerUrl; break; }
    if (Date.now() > limite) {
      throw new Error(`inspector da fiel não respondeu em ${baseHttp}/json/list (recebido: sem alvo node; esperado: inspector vivo para congelar o main)`);
    }
    await aguardar(300);
  }
  const cliente = new ClienteCdp(wsUrl);
  cliente.ws.addEventListener('error', () => {});
  await cliente.conectar();
  /* O inspector pausa o main ao conectar, mas a corrida com o boot
     da fiel faz enable/resume/evaluate variarem de estado (rodando
     ou pausado): cada passo tolera a recusa do outro estado e o
     patch é tentado de novo depois de retomar. */
  const tolerar = async (rotulo, fn) => {
    try { return await fn(); } catch (erro) {
      console.log(`inspector: ${rotulo} recusado (${erro.message}); seguindo`);
      return null;
    }
  };
  await tolerar('enable', () => cliente.enviar('Debugger.enable'));
  let valor = await tolerar('patch', () => cliente.avaliar(`Date.now = () => ${alvo}; Date.now()`));
  if (valor !== alvo) {
    await tolerar('resume', () => cliente.enviar('Debugger.resume'));
    valor = await cliente.avaliar(`Date.now = () => ${alvo}; Date.now()`);
  }
  if (valor !== alvo) {
    throw new Error(`congelamento do main da fiel falhou (recebido: Date.now()=${valor}; esperado: ${alvo})`);
  }
  await tolerar('resume final', () => cliente.enviar('Debugger.resume'));
  cliente.ws.close();
  console.log(`main da fiel congelado em ${alvo} via inspector :${portaInspector}`);
}

/** Clica no elemento visível cujo texto casa (fluxo da fiel via CDP). */
export async function clicarTextoFiel(cdp, texto) {
  const clicou = await cdp.avaliar(`(() => {
    const visivel = (el) => !!(el.offsetWidth || el.offsetHeight);
    const alvos = [...document.querySelectorAll('button, [role="tab"], a')]
      .filter((el) => visivel(el) && (el.textContent || '').trim().includes(${JSON.stringify(texto)}));
    const alvo = alvos.find((el) => (el.textContent || '').trim() === ${JSON.stringify(texto)}) || alvos[0];
    if (!alvo) return false;
    alvo.click();
    return true;
  })()`);
  console.log(`fiel: clique "${texto}": ${clicou}`);
  return clicou;
}

/** Dispara um atalho de teclado no renderer da fiel pelo DOM (mesmo caminho do teclado). */
export async function atalhoFiel(cdp, {key, code = '', metaKey = true, shiftKey = false}) {
  const codigo = code || (/^[a-zA-Z]$/.test(key) ? `Key${key.toUpperCase()}` : key);
  const r = await cdp.avaliar(`(() => {
    const ev = new KeyboardEvent('keydown', {key: ${JSON.stringify(key)}, code: ${JSON.stringify(codigo)},
      metaKey: ${!!metaKey}, ctrlKey: false, shiftKey: ${!!shiftKey}, bubbles: true, cancelable: true});
    (document.body || document).dispatchEvent(ev);
    return {defaultPrevented: ev.defaultPrevented};
  })()`);
  console.log(`fiel: atalho ${metaKey ? '⌘' : ''}${shiftKey ? '⇧' : ''}${key} (${codigo}) preventDefault=${r?.defaultPrevented}`);
  return r;
}

/** Clique de mouse real via CDP num elemento visível (foco/hover iguais aos do gesto). */
export async function clicarSeletorFiel(cdp, seletor) {
  const ponto = await cdp.avaliar(`(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(seletor)})]
      .find((e) => !!(e.offsetWidth || e.offsetHeight) && getComputedStyle(e).visibility !== 'hidden');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height};
  })()`);
  if (!ponto || !(ponto.w > 0 && ponto.h > 0)) {
    throw new Error(`clique fiel: seletor ${JSON.stringify(seletor)} (recebido: elemento ausente/oculto; esperado elemento visível com caixa)`);
  }
  await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseMoved', x: ponto.x, y: ponto.y, buttons: 0});
  await cdp.enviar('Input.dispatchMouseEvent', {type: 'mousePressed', x: ponto.x, y: ponto.y, button: 'left', buttons: 1, clickCount: 1});
  await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseReleased', x: ponto.x, y: ponto.y, button: 'left', buttons: 0, clickCount: 1});
  console.log(`fiel: clique mouse ${seletor} em (${Math.round(ponto.x)},${Math.round(ponto.y)})`);
  return ponto;
}

/** Conta os fins da sonda estrutura no desk.log da casca. */
export function contarFinsEstrutura(casca) {
  try {
    return (readFileSync(path.join(casca, 'desk.log'), 'utf8').match(/desk\.estrutura \\"fim\\"/g) || []).length;
  } catch { return 0; }
}

/** Espera o fim novo da sonda estrutura (o despejo sai com o DOM quieto). */
export async function esperarEstruturaFim(casca, minimo) {
  const limite = Date.now() + 120000;
  while (Date.now() < limite) {
    if (contarFinsEstrutura(casca) >= minimo) return true;
    await aguardar(500);
  }
  return false;
}

/** Escopo por id do despejo (o id vai nos attrs da linha expandida). */
export function escopoId(id) {
  return {
    descricao: `#${id}`,
    achar(linhas) {
      const achados = (Array.isArray(linhas) ? linhas : []).filter((l) => String(l?.attrs?.id || '') === id);
      if (achados.length !== 1) {
        throw new Error(`escopo #${id}: recebido ${achados.length} elemento(s) com id=${JSON.stringify(id)}; esperado exatamente 1 (${achados.map((l) => l.caminho).join(', ') || 'nenhum'})`);
      }
      return String(achados[0].caminho);
    },
  };
}

/** Resolve o caminho do escopo (string "#id" ou objeto com `achar`). */
export function caminhoDoEscopo(linhas, escopo) {
  const alvo = typeof escopo === 'string'
    ? (escopo.startsWith('#') ? escopoId(escopo.slice(1)) : {descricao: escopo, achar: (ls) => {
      const achados = ls.filter((l) => l.caminho === escopo);
      if (achados.length !== 1) throw new Error(`escopo ${escopo}: recebido ${achados.length} caminho(s); esperado 1`);
      return escopo;
    }})
    : escopo;
  if (!alvo || typeof alvo.achar !== 'function') {
    throw new Error(`escopo inválido: recebido ${JSON.stringify(escopo)}; esperado "#id" ou {descricao, achar(linhas)}`);
  }
  const caminho = String(alvo.achar(linhas) || '');
  if (!caminho) throw new Error(`escopo ${alvo.descricao || '(sem descrição)'}: recebido caminho vazio; esperado caminho DOM do despejo`);
  return caminho;
}

/** Renorm do porte: troca o prefixo do escopo do porte pelo prefixo da fiel. */
export function escreverRenormPorte({despejoFiel, despejoPorte, escopo, caminhoRenorm}) {
  const prefixoFiel = caminhoDoEscopo(despejoFiel.linhas, escopo);
  const prefixoPorte = caminhoDoEscopo(despejoPorte.linhas, escopo);
  const renorm = {
    locale: despejoPorte.locale,
    linhas: despejoPorte.linhas.map((linha) => {
      const caminho = String(linha.caminho);
      const noEscopo = caminho === prefixoPorte || caminho.startsWith(`${prefixoPorte}>`);
      return {
        ...linha,
        caminho: noEscopo ? prefixoFiel + caminho.slice(prefixoPorte.length) : caminho,
      };
    }),
  };
  writeFileSync(caminhoRenorm, `${JSON.stringify(renorm, null, 2)}\n`);
  console.log(`renorm do porte salva: ${caminhoRenorm} (${prefixoPorte} -> ${prefixoFiel})`);
  return {prefixoFiel, prefixoPorte};
}
