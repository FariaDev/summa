// @ts-check
/* Helpers da fatia acessibilidade-mac: sonda AX nativa do macOS
   (`scripts/ax-detalhe-mac.swift`), gestos reais (`gestos.swift`),
   leitura das linhas `sondaAcessMac` do desk.log, CDP da fiel e
   semente sintética única dos dois lados. Nada aqui lança app: quem
   lança usa `isolamento-captura.mjs` (lancarAppIsolado/ambienteIsolado). */
import {execFile} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {escreverSementeMesaLimpa} from './semente-estado-travado.mjs';

const execFileP = promisify(execFile);
export const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
export const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
export const DIR_TEMP = '/tmp/summa-acessibilidade-mac';
export const FIEL_REF = path.join(DIR_TEMP, 'ref153');
export const BIN_AX = path.join(DIR_TEMP, 'ax-detalhe-mac');
export const BIN_GESTOS = path.join(DIR_TEMP, 'gestos-mac');
export const BIN_JANELA = path.join(DIR_TEMP, 'janela-mac');
export const CAPTURAS = path.join(RAIZ_PORT, 'capturas-prova-acessibilidade-mac');

/** @param {number} ms @returns {Promise<void>} */
export const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/** Compila as sondas Swift uma vez em DIR_TEMP (barato e reutilizado). */
export async function prepararBinarios() {
  mkdirSync(DIR_TEMP, {recursive: true});
  const alvos = [
    [BIN_AX, path.join(RAIZ_SCRIPTS, 'ax-detalhe-mac.swift')],
    [BIN_GESTOS, path.join(RAIZ_SCRIPTS, 'gestos.swift')],
    [BIN_JANELA, path.join(RAIZ_SCRIPTS, 'janela.swift')],
  ];
  for (const [binario, fonte] of alvos) {
    const atualizado = existsSync(binario) && existsSync(fonte)
      && statSync(binario).mtimeMs >= statSync(fonte).mtimeMs;
    if (atualizado) continue;
    await execFileP('swiftc', ['-O', '-o', binario, fonte], {timeout: 180000});
  }
}

/** @param {number} pid @param {string} comando @param {(string|number)[]} args @returns {Promise<any[]>} */
export async function axLinhas(pid, comando, ...args) {
  const res = await execFileP(BIN_AX, [comando, String(pid), ...args.map(String)], {
    timeout: 120000, maxBuffer: 64 * 1024 * 1024,
  });
  return String(res.stdout).split('\n').filter((linha) => linha.trim() !== '')
    .map((linha) => JSON.parse(linha));
}

/** @param {number} pid @param {boolean} passivo @returns {Promise<any>} */
export async function axFoco(pid, passivo = false) {
  const linhas = await axLinhas(pid, 'foco', ...(passivo ? ['passivo'] : []));
  return linhas.find((item) => item.tipo === 'foco') ?? null;
}

/** @param {number} pid @param {number} maxNos @param {boolean} passivo @returns {Promise<{janelas:any[], nos:any[], fim:any}>} */
export async function axArvore(pid, maxNos = 700, passivo = false) {
  const linhas = await axLinhas(pid, 'arvore', maxNos, ...(passivo ? ['passivo'] : []));
  return {
    janelas: linhas.filter((item) => item.tipo === 'janela'),
    nos: linhas.filter((item) => item.tipo === 'no'),
    fim: linhas.find((item) => item.tipo === 'fim') ?? null,
  };
}

/** Clique absoluto sem reativar o app (para não levantar a janela errada). */
export async function clicarAbs(pid, x, y, esperaMs = 350) {
  const linhas = await axLinhas(pid, 'clicarabs', Math.round(x), Math.round(y), esperaMs);
  return linhas[0] ?? null;
}

/** @param {number} pid @returns {Promise<boolean>} */
export async function ativarApp(pid) {
  const linhas = await axLinhas(pid, 'ativar');
  return linhas[0]?.frente === 1;
}

/** @param {number} pid @param {string} alvo @returns {Promise<any>} */
export async function axPressionar(pid, alvo) {
  try {
    const linhas = await axLinhas(pid, 'pressionar', alvo);
    return linhas[0] ?? {tipo: 'pressionar', achou: false, alvo};
  } catch (erro) {
    const saida = /** @type {any} */ (erro)?.stdout;
    if (typeof saida === 'string' && saida.trim().startsWith('{')) {
      return JSON.parse(saida.trim().split('\n')[0]);
    }
    return {tipo: 'pressionar', achou: false, alvo, erro: String(/** @type {any} */ (erro)?.message ?? erro)};
  }
}

/** @param {number} pid @param {number} quantos @param {number} pausaMs @param {boolean} shift */
export async function axTabs(pid, quantos, pausaMs = 280, shift = false) {
  return axLinhas(pid, 'tabs', quantos, pausaMs, ...(shift ? ['shift'] : []));
}

/** @param {number} pid @param {(string|number)[]} args */
export async function gestos(pid, ...args) {
  return execFileP(BIN_GESTOS, [String(pid), ...args.map(String)], {timeout: 120000});
}

/** @param {number} pid @returns {Promise<string>} */
export async function geometriaJanela(pid) {
  const res = await execFileP(BIN_JANELA, [String(pid)], {timeout: 30000});
  return String(res.stdout).trim();
}

/** @param {string} caminho @returns {any[]} */
export function lerMensagensLog(caminho) {
  if (!existsSync(caminho)) return [];
  return readFileSync(caminho, 'utf8').split('\n').filter(Boolean).flatMap((linha) => {
    try {
      const item = JSON.parse(linha);
      return typeof item?.msg === 'string' ? [item.msg] : [];
    } catch {
      return [];
    }
  });
}

/** @param {string[]} mensagens @returns {string[]} */
export function extrairSondaMac(mensagens) {
  const marca = 'desk.sondaAcessMac ';
  return mensagens.filter((msg) => msg.includes(marca))
    .map((msg) => msg.slice(msg.indexOf(marca) + marca.length));
}

/** @param {number} porta @param {string} trecho @param {number} limiteMs @returns {Promise<WebSocket>} */
export async function abrirAlvoCdp(porta, trecho, limiteMs = 90000) {
  const limite = Date.now() + limiteMs;
  for (;;) {
    try {
      const lista = await (await fetch(`http://127.0.0.1:${porta}/json/list`)).json();
      const alvo = lista.find((/** @type {any} */ item) => String(item.url || '').includes(trecho));
      if (alvo?.webSocketDebuggerUrl) {
        const ws = new WebSocket(alvo.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
          ws.addEventListener('open', () => resolve(undefined), {once: true});
          ws.addEventListener('error', reject, {once: true});
        });
        return ws;
      }
    } catch { /* CDP ainda subindo */ }
    if (Date.now() > limite) throw new Error(`alvo "${trecho}" não apareceu no CDP na porta ${porta}`);
    await esperar(400);
  }
}

/** @param {WebSocket} ws @param {number} id @param {string} metodo @param {Record<string, unknown>} params @returns {Promise<any>} */
export function cdp(ws, id, metodo, params = {}) {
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

/** @param {WebSocket} ws @param {number} id @param {string} expressao @returns {Promise<any>} */
export async function avaliarCdp(ws, id, expressao) {
  const res = await cdp(ws, id, 'Runtime.evaluate', {expression: expressao, returnByValue: true, awaitPromise: true});
  if (res?.exceptionDetails) throw new Error(`CDP evaluate: ${JSON.stringify(res.exceptionDetails).slice(0, 400)}`);
  return res?.result?.value ?? null;
}

/** Os pop-ups/menus da barra e do compositor principal (gatilhos medidos). */
export const TRIGGERS = [
  {chave: 'materia', rotulo: 'Seletor de matéria', seletor: '#course-menu .nav-trigger', controls: 'course-pop',
    casa: (/** @type {any} */ n) => n.papel === 'AXPopUpButton'
      && (/Trocar de matéria/.test(n.ajuda || '') || /Curso sintético B9/.test(n.titulo || ''))},
  {chave: 'plano', rotulo: 'Plano', seletor: '#study-plan-menu .nav-trigger', controls: 'study-plan-pop',
    casa: (/** @type {any} */ n) => n.papel === 'AXPopUpButton' && /^Plano/.test(n.titulo || '')},
  {chave: 'estudar', rotulo: 'Estudar', seletor: '#study-menu .nav-trigger', controls: 'study-pop',
    casa: (/** @type {any} */ n) => n.papel === 'AXPopUpButton' && n.titulo === 'Estudar'},
  {chave: 'palette', rotulo: 'Buscar ações', seletor: '#palette-field', controls: '',
    casa: (/** @type {any} */ n) => n.domId === 'palette-field' || (n.papel === 'AXPopUpButton' && n.titulo === 'Buscar ações'), semClique: true},
  {chave: 'config', rotulo: 'Configurações', seletor: '#settings-trigger', controls: 'settings-pop',
    casa: (/** @type {any} */ n) => n.domId === 'settings-trigger' || (n.papel === 'AXPopUpButton' && n.titulo === 'Configurações')},
  {chave: 'sessao', rotulo: 'Sessão', seletor: '#session-title', controls: 'conversations-pop',
    casa: (/** @type {any} */ n) => n.domId === 'session-title' || (n.papel === 'AXPopUpButton' && /^Sessão:/.test(n.titulo || ''))},
  {chave: 'nova-sessao', rotulo: 'Sessão nova', seletor: '#new-session', controls: 'new-session-pop',
    casa: (/** @type {any} */ n) => n.domId === 'new-session' || (n.titulo === 'Nova sessão' && /^AX(Button|PopUpButton)$/.test(n.papel || '')), semClique: true},
  {chave: 'chat-more', rotulo: 'Mais opções do tutor', seletor: '#chat-more', controls: 'chat-more-pop',
    casa: (/** @type {any} */ n) => n.domId === 'chat-more' || (n.papel === 'AXPopUpButton' && n.titulo === 'Mais opções do tutor')},
  {chave: 'attach', rotulo: 'Anexar', seletor: '#attach', controls: 'attach-pop attach-pin-pop',
    casa: (/** @type {any} */ n) => n.domId === 'attach' || (n.papel === 'AXPopUpButton' && n.titulo === 'Anexar')},
  {chave: 'modelo', rotulo: 'Indicador de modelo', seletor: '#model-indicator', controls: 'model-pop',
    casa: (/** @type {any} */ n) => n.domId === 'model-indicator' || (n.papel === 'AXPopUpButton' && /^Tutor /.test(n.titulo || ''))},
];

/** Estado dos gatilhos derivado das linhas `sondaAcessMac` (porte). @param {string[]} linhas */
export function estadoDosGatilhosSonda(linhas) {
  /** @type {Record<string, Record<string, string>>} */
  const porChave = {};
  for (const linha of linhas) {
    const corpo = linha.replace(/^seq=\d+ /, '');
    const m = corpo.match(/^(?:dom=(?:inicial|novo)|mudou) ([a-z0-9-]+)#([^ ]*) (.*)$/i);
    if (!m) continue;
    /** @type {Record<string, string>} */
    const campos = {tag: m[1], id: m[2]};
    const reCampo = /([a-z-]+)=("(?:[^"\\]|\\.)*")/g;
    let achado;
    while ((achado = reCampo.exec(m[3])) !== null) campos[achado[1]] = JSON.parse(achado[2]);
    for (const t of TRIGGERS) {
      if ((campos.id && campos.id !== '-' && campos.id === t.seletor.replace(/^#/, ''))
        || (t.controls && campos['aria-controls'] === t.controls)) {
        porChave[t.chave] = campos;
      }
    }
  }
  return porChave;
}

/** @param {string[]} linhas @param {string} dialogo @returns {boolean} */
export function dialogoAbertoNaSonda(linhas, dialogo) {
  let aberto = false;
  for (const linha of linhas) {
    if (!linha.includes(`dialog#${dialogo} `)) continue;
    if (linha.includes('open="<ausente>"')) aberto = false;
    else if (/ open="[^"]*"/.test(linha)) aberto = true;
  }
  return aberto;
}

/** @param {string[]} linhas @param {number} desde @returns {any[]} */
export function focosDaSonda(linhas, desde) {
  return linhas.slice(desde).filter((l) => / foco /.test(l)).map((l) => {
    const desc = l.match(/ foco (.*?) dialogo=(\S+) dentro=(\d+)/);
    return desc ? {descritor: desc[1], dialogo: desc[2], dentro: desc[3]} : {bruto: l};
  });
}

/** Semente sintética pt-BR única (fiel e porte leem os mesmos JSONs). */
export function semearRuntime(iso, tema) {
  const runtime = path.join(iso.base, 'Summa Nativo');
  rmSync(runtime, {recursive: true, force: true});
  mkdirSync(path.join(runtime, 'estudo'), {recursive: true});
  const pastaCurso = path.join(runtime, 'curso-b9');
  mkdirSync(path.join(pastaCurso, 'material'), {recursive: true});
  const fake = process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs');
  const bounds = {x: 80, y: 80, width: 1100, height: 700};
  const {plano} = escreverSementeMesaLimpa(path.join(runtime, 'estudo'));
  const estado = {
    courseId: 'curso-b9', activeCourseId: 'curso-b9', bounds,
    theme: tema === 'escuro' ? 'dark' : 'light', uiLanguage: 'pt-BR',
    releaseNotesSeen: '2.0.0', passivityNotice: true,
    /* Mesa limpa dos dois lados: plano sem "agora" (tarefa marcada vazia)
       e revisão futura sem selo; sem isto o shim semeia B.7 e o nome do
       gatilho Plano diverge da fiel só por estado de semente. */
    studyPlan: plano,
  };
  const config = {
    vaultPath: runtime, runtimePath: runtime, piPath: '', claudePath: '', xournalPath: '',
    opencodePath: fake,
    courses: [{id: 'curso-b9', name: 'Curso sintético B9', path: pastaCurso, color: '#4a4a4a'}],
    hiddenCourses: [],
  };
  writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
  writeFileSync(path.join(runtime, 'estado.json'), `${JSON.stringify(estado, null, 2)}\n`);
  writeFileSync(path.join(runtime, 'desk.json'), `${JSON.stringify({...estado, pdfs: []}, null, 2)}\n`);
  writeFileSync(path.join(runtime, 'janela-limites.json'), JSON.stringify(bounds));
  return {runtime, pastaCurso, fake, bounds, marcador: 'Curso sintético B9'};
}

/** @param {string} caminho @returns {Promise<boolean>} */
export async function fielPreparada(caminho = FIEL_REF) {
  const binario = path.join(caminho, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
  if (!existsSync(binario)) {
    throw new Error(`fiel ausente em ${binario}; esperado a cópia preparada (Electron 45.6.1 + node_modules) em ${caminho}`);
  }
  return true;
}

/** @param {string} runtime @returns {string} */
export function caminhoDeskLog(runtime) {
  return path.join(runtime, 'desk.log');
}

/** @returns {any} createRequire do pacote da fiel (para semear sessão nativa). */
export function conversasDaFiel() {
  return createRequire(path.join(FIEL_REF, 'package.json'))('./src/agents/conversations.cjs');
}
