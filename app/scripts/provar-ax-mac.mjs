// @ts-check
/* Fatia acessibilidade-mac: mede um lado (fiel 1.5.3 ou porte Tauri) num
   tema, isolado por isolamento-captura.mjs, pela árvore AX nativa do
   macOS + DOM (CDP na fiel; sonda inerte `acessmac` no shim do porte) e
   pelo ciclo de Tab real (CGEvent). Grava JSONs em <saida>.
   Uso: node scripts/provar-ax-mac.mjs <fiel|porte> <claro|escuro> <saida> [bundle.app] */
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica,
  criarBaseIsolada, lancarAppIsolado,
} from './isolamento-captura.mjs';
import * as med from './medir-acessibilidade-mac.mjs';
import {TRIGGERS, estadoDosGatilhosSonda, dialogoAbertoNaSonda, focosDaSonda} from './medir-acessibilidade-mac.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const [ladoArg, temaArg, saidaArg, bundleArg] = process.argv.slice(2);
const lado = ladoArg === 'porte' ? 'porte' : 'fiel';
const tema = temaArg === 'escuro' ? 'escuro' : 'claro';
if (!saidaArg) throw new Error('uso: node scripts/provar-ax-mac.mjs <fiel|porte> <claro|escuro> <saida> [bundle.app]');
const saida = path.resolve(saidaArg);
mkdirSync(saida, {recursive: true});
const portaCdp = 19380 + (tema === 'escuro' ? 4 : 0) + (lado === 'porte' ? 8 : 0);

/** @param {any} no @returns {any} */
function resumirNo(no) {
  if (!no) return null;
  return {
    tipo: no.tipo ?? 'no', papel: no.papel, subpapel: no.subpapel, titulo: no.titulo,
    descricao: no.descricao, ajuda: no.ajuda, domId: no.domId,
    expandido: no.expandido, expandidoEmNomes: no.expandidoEmNomes,
    hasPopup: no.hasPopup, popupValue: no.popupValue, focado: no.focado,
    frente: no.frente, erro: no.erro, valor: no.valor, moldura: no.moldura,
  };
}

/** @param {any[]} nos @param {any} trigger @returns {any|null} */
function acharTrigger(nos, trigger) {
  const candidatos = nos.filter((no) => trigger.casa(no));
  return candidatos[0] ?? null;
}

/** Expressão CDP que lê o estado dos 10 gatilhos na fiel (mesmos campos da sonda). */
function expressaoEstadoFiel() {
  const mapa = Object.fromEntries(TRIGGERS.map((t) => [t.chave, t.seletor]));
  return `(() => {
    const mapa = ${JSON.stringify(mapa)};
    const attr = (el, k) => el.getAttribute(k) ?? '<ausente>';
    const saida = {};
    for (const [chave, seletor] of Object.entries(mapa)) {
      const el = document.querySelector(seletor);
      if (!(el instanceof HTMLElement)) { saida[chave] = null; continue; }
      const r = el.getBoundingClientRect();
      saida[chave] = {
        tag: el.tagName.toLowerCase(), id: el.id || '-',
        visivel: el.getClientRects().length > 0 ? '1' : '0',
        desabilitado: el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true' ? '1' : '0',
        role: attr(el, 'role'), 'aria-haspopup': attr(el, 'aria-haspopup'),
        'aria-expanded': attr(el, 'aria-expanded'), 'aria-controls': attr(el, 'aria-controls'),
        'aria-label': attr(el, 'aria-label'), title: attr(el, 'title'),
        hidden: attr(el, 'hidden'), open: attr(el, 'open'), 'data-state': attr(el, 'data-state'),
        rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)].join(','),
      };
    }
    return saida;
  })()`;
}

/** Expressão CDP do inventário DOM amplo (mesmo seletor da sonda acessmac). */
function expressaoInventarioDom() {
  return `(() => {
    const sel = '[aria-haspopup], [aria-expanded], [role="menu"], [role="dialog"], [role="listbox"], [role="combobox"], dialog';
    return [...document.querySelectorAll(sel)].map((el) => ({
      tag: el.tagName.toLowerCase(), id: el.id || '-',
      visivel: el.getClientRects().length > 0 ? '1' : '0',
      desabilitado: el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true' ? '1' : '0',
      role: el.getAttribute('role') ?? '<ausente>',
      'aria-haspopup': el.getAttribute('aria-haspopup') ?? '<ausente>',
      'aria-expanded': el.getAttribute('aria-expanded') ?? '<ausente>',
      'aria-controls': el.getAttribute('aria-controls') ?? '<ausente>',
      'aria-label': el.getAttribute('aria-label') ?? '<ausente>',
      title: el.getAttribute('title') ?? '<ausente>', hidden: el.getAttribute('hidden') ?? '<ausente>',
      open: el.getAttribute('open') ?? '<ausente>', 'data-state': el.getAttribute('data-state') ?? '<ausente>',
    }));
  })()`;
}

const esperar = med.esperar;
await med.prepararBinarios();
let filho = /** @type {any} */ (null);
let ws = /** @type {WebSocket|null} */ (null);
const logProcesso = [];
const iso = criarBaseIsolada(`acessmac-${lado}-${tema}`);
const semente = med.semearRuntime(iso, tema);
conferirSementeSintetica(semente.runtime, semente.marcador);
const deskLog = med.caminhoDeskLog(semente.runtime);

/** @returns {string[]} */
function linhasSonda() {
  return med.extrairSondaMac(med.lerMensagensLog(deskLog));
}
/** @returns {Promise<boolean>} */
async function esperarSondaPadrao(predicado, limiteMs = 90000) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    if (predicado(linhasSonda())) return true;
    await esperar(400);
  }
  return false;
}
try {
  if (lado === 'fiel') {
    await med.fielPreparada();
    filho = lancarAppIsolado(iso, path.join(med.FIEL_REF, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'), [
      med.FIEL_REF, ...argumentosElectronIsolados(iso), `--remote-debugging-port=${portaCdp}`, '--no-sandbox', '--lang=pt-BR',
    ], {
      env: ambienteIsolado(iso, {
        LEARNING_DESK_DIR: med.FIEL_REF, LEARNING_DESK_RUNTIME: semente.runtime,
        LEARNING_DESK_OPENCODE: semente.fake, SUMMA_CASCA_LOG: deskLog,
        FAKE_OPENCODE_LOG: path.join(iso.base, 'fake.log'),
      }), stdio: ['ignore', 'pipe', 'pipe'],
    });
  } else {
    const bundle = bundleArg ? path.resolve(bundleArg)
      : path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos/Summa.app');
    if (!existsSync(bundle)) throw new Error(`bundle ausente: ${bundle}; esperado Summa.app do build da fatia`);
    const app = path.join(iso.base, 'SummaAcessMac.app');
    cpSync(bundle, app, {recursive: true});
    filho = lancarAppIsolado(iso, path.join(app, 'Contents/MacOS/summa-nativo-tauri'), [], {
      env: ambienteIsolado(iso, {
        SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: semente.runtime, SUMMA_NATIVO_TEMA: tema,
        SUMMA_NATIVO_TUTOR_FAKE: '1', SUMMA_NATIVO_LADO_PROVA: 'acessmac',
        SUMMA_NATIVO_FAKE_OPENCODE: semente.fake, FAKE_OPENCODE_LOG: path.join(iso.base, 'fake.log'),
      }), stdio: ['ignore', 'pipe', 'pipe'],
    });
  }
  filho.stdout.on('data', (/** @type {Buffer} */ d) => logProcesso.push(String(d)));
  filho.stderr.on('data', (/** @type {Buffer} */ d) => logProcesso.push(String(d)));
  const pid = filho.pid;
  if (lado === 'fiel') {
    ws = await med.abrirAlvoCdp(portaCdp, 'index.html');
    let pronta = false;
    const fim = Date.now() + 90000;
    while (Date.now() < fim && !pronta) {
      pronta = await med.avaliarCdp(ws, 900, `(() => {
        const label = (document.querySelector('#course-menu-label')?.textContent || '').trim();
        return (document.querySelector('#settings-pop')?.childElementCount ?? 0) > 0
          && label !== '' && !!document.querySelector('#attach') && !!document.querySelector('#composer-field');
      })()`).catch(() => false) === true;
      if (!pronta) await esperar(500);
    }
    if (!pronta) throw new Error('fiel não ficou pronta (settings-pop vazio ou rótulo da matéria ausente)');
    await esperar(800);
    const texto = String(await med.avaliarCdp(ws, 901, `document.body ? document.body.innerText : ''`));
    conferirSementeSintetica(semente.runtime, semente.marcador);
    if (!texto.includes(semente.marcador)) throw new Error(`matéria sintética ausente no DOM da fiel: ${texto.slice(0, 120)}`);
  } else {
    const pronta = await esperarSondaPadrao((linhas) => linhas.some((l) => /pronto=1/.test(l))
      && linhas.some((l) => / dom=inicial /.test(l)), 90000);
    if (!pronta) {
      const ultimas = logProcesso.join('').slice(-1200);
      throw new Error(`porte não publicou sondaAcessMac pronto=1/dom=inicial; log: ${ultimas}`);
    }
    await esperar(800);
  }
  /* Fecha o setup de pop-ups fora de teste se houver; só registra o inventário. */
  const inventarioFiel = lado === 'fiel' ? await med.avaliarCdp(ws, 902, expressaoInventarioDom()) : null;
  const linhasIniciais = lado === 'porte' ? linhasSonda() : [];
  const domInicialPorte = linhasIniciais.filter((l) => / dom=inicial /.test(l));
  const domMapaPorteInicial = estadoDosGatilhosSonda(linhasIniciais);
  const estadoInicialFiel = lado === 'fiel' ? await med.avaliarCdp(ws, 903, expressaoEstadoFiel()) : null;
  const arvoreInicial = await med.axArvore(pid, 800);
  writeFileSync(path.join(saida, 'ax-inicial.jsonl'),
    arvoreInicial.nos.map((no) => JSON.stringify(no)).join('\n') + '\n');
  writeFileSync(path.join(saida, 'dom-inicial.json'), JSON.stringify({
    lado, tema, inventarioFiel, domInicialPorte, estadoInicialFiel, estadoInicialPorte: domMapaPorteInicial,
  }, null, 2));

  /** @type {any[]} */
  const popups = [];
  for (const trigger of TRIGGERS) {
    const noFechado = acharTrigger(arvoreInicial.nos, trigger);
    const domFechado = lado === 'fiel' ? estadoInicialFiel?.[trigger.chave]
      : domMapaPorteInicial[trigger.chave];
    const registro = {
      chave: trigger.chave, rotulo: trigger.rotulo,
      domFechado: domFechado ?? null,
      axFechado: resumirNo(noFechado),
      aberto: null, domAberto: null, axAberto: null, domFechadoDepois: null, axFechadoDepois: null,
    };
    if (!trigger.semClique && noFechado?.moldura) {
      const [x, y, largura, altura] = String(noFechado.moldura).split(',').map(Number);
      const cx = Math.round(x + largura / 2);
      const cy = Math.round(y + altura / 2);
      const inicioSonda = lado === 'porte' ? linhasSonda().length : 0;
      await med.gestos(pid, 'clickabs', cx, cy, 'wait', 500);
      await esperar(500);
      const arvoreAberta = await med.axArvore(pid, 800);
      const noAberto = acharTrigger(arvoreAberta.nos, trigger);
      let domAberto = null;
      if (lado === 'fiel') {
        domAberto = (await med.avaliarCdp(ws, 910, expressaoEstadoFiel()))?.[trigger.chave] ?? null;
      } else {
        const linhas = linhasSonda();
        domAberto = estadoDosGatilhosSonda(linhas)[trigger.chave] ?? null;
        registro.sondaAberta = linhas.slice(inicioSonda);
      }
      const menusAbertos = arvoreAberta.nos.filter((/** @type {any} */ n) => /^AX(Menu|Dialog)$/.test(n.papel || ''))
        .map((/** @type {any} */ n) => ({papel: n.papel, titulo: n.titulo, descricao: n.descricao, domId: n.domId, moldura: n.moldura}));
      registro.aberto = true;
      registro.domAberto = domAberto;
      registro.axAberto = resumirNo(noAberto);
      registro.menusAxAbertos = menusAbertos.slice(0, 12);
      /* Fecha com Escape; se não fechar, clica o gatilho de novo. */
      await med.gestos(pid, 'key', 'escape', 'wait', 350);
      await esperar(350);
      let estadoFechado = null;
      if (lado === 'fiel') estadoFechado = (await med.avaliarCdp(ws, 911, expressaoEstadoFiel()))?.[trigger.chave] ?? null;
      else estadoFechado = estadoDosGatilhosSonda(linhasSonda())[trigger.chave] ?? null;
      const aindaAberto = estadoFechado && (estadoFechado['aria-expanded'] === 'true'
        || estadoFechado['aria-haspopup'] === 'dialog' && trigger.chave === 'palette' && false);
      let arvoreFechada = null;
      if (aindaAberto) {
        await med.gestos(pid, 'clickabs', cx, cy, 'wait', 500);
        await esperar(400);
      }
      arvoreFechada = await med.axArvore(pid, 800);
      registro.axFechadoDepois = resumirNo(acharTrigger(arvoreFechada.nos, trigger));
      if (lado === 'fiel') registro.domFechadoDepois = (await med.avaliarCdp(ws, 912, expressaoEstadoFiel()))?.[trigger.chave] ?? null;
      else registro.domFechadoDepois = estadoDosGatilhosSonda(linhasSonda())[trigger.chave] ?? null;
    }
    popups.push(registro);
  }
  /* Garante foco fora de pop-up antes dos ciclos de Tab. */
  await med.ativarApp(pid);
  if (lado === 'fiel') {
    const abertos = await med.avaliarCdp(ws, 920, `[...document.querySelectorAll('dialog[open]')].map((d) => d.id)`);
    if (Array.isArray(abertos) && abertos.length > 0) {
      await med.gestos(pid, 'key', 'escape', 'wait', 450);
      await esperar(400);
    }
  }
  const instalarColetor = `(() => {
    window.__focosMac = [];
    if (!window.__ouveFocoMac) {
      window.__ouveFocoMac = true;
      document.addEventListener('focusin', () => {
        const el = document.activeElement;
        const dialogo = el?.closest?.('dialog[open]');
        window.__focosMac.push({tag: el?.tagName?.toLowerCase() || '-', id: el?.id || '-', dialogo: dialogo?.id || '-', dentro: dialogo ? 1 : 0});
      }, true);
    }
    return true;
  })()`;
  if (lado === 'fiel') await med.avaliarCdp(ws, 921, instalarColetor);

  /* Ciclo da janela principal: começa no compositor por clique real. */
  let noPrompt = null;
  for (let tentativa = 0; tentativa < 6 && !noPrompt; tentativa += 1) {
    await med.ativarApp(pid);
    await esperar(200);
    const arvore = await med.axArvore(pid, 800);
    noPrompt = arvore.nos.find((/** @type {any} */ n) => n.domId === 'prompt'
      || (n.papel === 'AXTextArea' && /Mensagem para o tutor/.test(n.titulo || ''))) ?? null;
    if (!noPrompt) await esperar(300);
  }
  if (!noPrompt?.moldura) throw new Error('compositor #prompt ausente da árvore AX antes do ciclo de Tab');
  const [px, py, pl, pa] = String(noPrompt.moldura).split(',').map(Number);
  let axPrincipal = [];
  let focosDomPrincipal = [];
  let focoInicialPrincipal = null;
  let domInicialPrincipal = null;
  let tentativasPrincipal = 0;
  for (let tentativa = 1; tentativa <= 4; tentativa += 1) {
    tentativasPrincipal = tentativa;
    const antesP = lado === 'porte' ? linhasSonda().length : 0;
    await med.ativarApp(pid);
    await med.clicarAbs(pid, px + pl / 2, py + pa / 2, 350);
    await esperar(350);
    const focoIn = await med.axFoco(pid);
    if (lado === 'fiel') {
      domInicialPrincipal = await med.avaliarCdp(ws, 922, `(() => { const el = document.activeElement; return el ? {tag: el.tagName.toLowerCase(), id: el.id || '-', dentro: 0} : null; })()`);
      await med.avaliarCdp(ws, 923, `window.__focosMac = []; true`);
    } else {
      const iniciais = focosDaSonda(linhasSonda(), antesP);
      domInicialPrincipal = iniciais.length ? iniciais.at(-1) : null;
    }
    const inicioTab = lado === 'porte' ? linhasSonda().length : 0;
    const ax = await med.axTabs(pid, 34, 260, false);
    await esperar(500);
    const focos = lado === 'fiel' ? await med.avaliarCdp(ws, 924, `window.__focosMac || []`) : focosDaSonda(linhasSonda(), inicioTab);
    const faltando = ax.filter((/** @type {any} */ t) => !t.papel).length;
    const roubados = ax.filter((/** @type {any} */ t) => t.frente !== '1').length;
    const comPrompt = ax.some((/** @type {any} */ t) => t.domId === 'prompt');
    if (ax.length === 34 && faltando === 0 && roubados === 0 && comPrompt) {
      axPrincipal = ax; focosDomPrincipal = focos; focoInicialPrincipal = focoIn; break;
    }
    console.log(`retry principal ${lado}/${tema} tentativa ${tentativa}: faltando=${faltando} frente0=${roubados} prompt=${comPrompt}`);
    await esperar(700);
  }
  if (!axPrincipal.length) throw new Error('ciclo de Tab principal não saiu limpo em 4 tentativas');
  writeFileSync(path.join(saida, 'tabs-principal.json'), JSON.stringify({
    lado, tema, tentativas: tentativasPrincipal,
    focoInicial: resumirNo(focoInicialPrincipal), domInicial: domInicialPrincipal,
    axTabs: axPrincipal.map((linha) => ({indice: linha.indice, ...resumirNo(linha)})),
    focosDom: focosDomPrincipal,
  }, null, 2));

  /* Modal de Configurações: abre como a pessoa (engrenagem → item do menu)
     e repete o ciclo de Tab; sem ⌘, para não deixar modificador preso. */
  if (lado === 'fiel') {
    await med.ativarApp(pid);
    await med.clicarAbs(pid, px + pl / 2, py + pa / 2, 300);
  }
  const arvoreAntesModal = await med.axArvore(pid, 800);
  const noConfig = acharTrigger(arvoreAntesModal.nos, TRIGGERS.find((t) => t.chave === 'config'));
  if (!noConfig?.moldura) throw new Error('gatilho Configurações ausente da árvore AX antes do modal');
  const [cxC, cyC, lC, aC] = String(noConfig.moldura).split(',').map(Number);
  await med.ativarApp(pid);
  await med.gestos(pid, 'clickabs', Math.round(cxC + lC / 2), Math.round(cyC + aC / 2), 'wait', 500);
  await esperar(450);
  const arvoreMenuModal = await med.axArvore(pid, 900);
  const itemModal = arvoreMenuModal.nos.find((/** @type {any} */ n) => (n.papel === 'AXMenuItem' || n.papel === 'AXButton')
    && (n.domId === 'settings' || /^Configura/.test(n.titulo || n.descricao || '')) && n.moldura);
  if (!itemModal?.moldura) {
    throw new Error(`item Configurações ausente do menu aberto; candidatos: ${arvoreMenuModal.nos.filter((/** @type {any} */ n) => n.papel === 'AXMenuItem').map((/** @type {any} */ n) => n.titulo || n.descricao).slice(0, 12).join('|')}`);
  }
  const [cxI, cyI, lI, aI] = String(itemModal.moldura).split(',').map(Number);
  await med.ativarApp(pid);
  await med.gestos(pid, 'clickabs', Math.round(cxI + lI / 2), Math.round(cyI + aI / 2), 'wait', 500);
  let modalAberto = false;
  const fimModal = Date.now() + 10000;
  while (Date.now() < fimModal && !modalAberto) {
    if (lado === 'fiel') {
      modalAberto = await med.avaliarCdp(ws, 931, `document.querySelector('#settings-dialog')?.open === true`) === true;
    } else {
      modalAberto = dialogoAbertoNaSonda(linhasSonda(), 'settings-dialog');
    }
    if (!modalAberto) await esperar(300);
  }
  if (!modalAberto) throw new Error('modal de Configurações não abriu pelo menu');
  await esperar(900);
  const arvoreModalAberta = await med.axArvore(pid, 900);
  const noBusca = arvoreModalAberta.nos.find((/** @type {any} */ n) => n.domId === 'settings-search'
    || (n.papel === 'AXTextField' && n.titulo === 'Buscar')) ?? null;
  if (!noBusca?.moldura) throw new Error('campo Buscar ausente na árvore AX do modal aberto');
  const [bx, by, bl, ba] = String(noBusca.moldura).split(',').map(Number);
  let axModal = [];
  let focosDomModal = [];
  let focoInicialModal = null;
  let domModalInicial = null;
  let tentativasModal = 0;
  for (let tentativa = 1; tentativa <= 4; tentativa += 1) {
    tentativasModal = tentativa;
    const antesM = lado === 'porte' ? linhasSonda().length : 0;
    await med.ativarApp(pid);
    await med.clicarAbs(pid, bx + bl / 2, by + ba / 2, 300);
    await esperar(350);
    const focoIn = await med.axFoco(pid);
    if (lado === 'fiel') {
      domModalInicial = await med.avaliarCdp(ws, 932, `(() => { const el = document.activeElement; return el ? {tag: el.tagName.toLowerCase(), id: el.id || '-', dentro: el.closest('dialog[open]') ? 1 : 0} : null; })()`);
      await med.avaliarCdp(ws, 933, `window.__focosMac = []; true`);
    } else {
      const iniciais = focosDaSonda(linhasSonda(), antesM);
      domModalInicial = iniciais.length ? iniciais.at(-1) : null;
    }
    const inicioTabM = lado === 'porte' ? linhasSonda().length : 0;
    const ax = await med.axTabs(pid, 34, 260, false);
    await esperar(500);
    const focos = lado === 'fiel' ? await med.avaliarCdp(ws, 934, `window.__focosMac || []`) : focosDaSonda(linhasSonda(), inicioTabM);
    const faltando = ax.filter((/** @type {any} */ t) => !t.papel).length;
    const roubados = ax.filter((/** @type {any} */ t) => t.frente !== '1').length;
    const comBusca = ax.some((/** @type {any} */ t) => t.domId === 'settings-search' || t.titulo === 'Buscar');
    if (ax.length === 34 && faltando === 0 && roubados === 0 && comBusca) {
      axModal = ax; focosDomModal = focos; focoInicialModal = focoIn; break;
    }
    console.log(`retry modal ${lado}/${tema} tentativa ${tentativa}: faltando=${faltando} frente0=${roubados} busca=${comBusca}`);
    await esperar(700);
  }
  if (!axModal.length) throw new Error('ciclo de Tab do modal não saiu limpo em 4 tentativas');
  writeFileSync(path.join(saida, 'tabs-modal.json'), JSON.stringify({
    lado, tema, tentativas: tentativasModal,
    focoInicial: resumirNo(focoInicialModal), domInicial: domModalInicial,
    axTabs: axModal.map((linha) => ({indice: linha.indice, ...resumirNo(linha)})),
    focosDom: focosDomModal,
  }, null, 2));

  /* Fecha o modal e mede a paleta (Buscar ações) por último: o módulo é
     preguiçoso e o diálogo aberto não pode contaminar os ciclos acima. */
  await med.gestos(pid, 'key', 'escape', 'wait', 450);
  await esperar(500);
  const registroPalette = popups.find((p) => p.chave === 'palette');
  if (registroPalette) {
    const arvorePal = await med.axArvore(pid, 800);
    const noPal = acharTrigger(arvorePal.nos, TRIGGERS.find((t) => t.chave === 'palette'));
    if (noPal?.moldura) {
      const [x, y, largura, altura] = String(noPal.moldura).split(',').map(Number);
      const inicioSondaPal = lado === 'porte' ? linhasSonda().length : 0;
      await med.gestos(pid, 'clickabs', Math.round(x + largura / 2), Math.round(y + altura / 2), 'wait', 500);
      await esperar(1500);
      const arvoreAbertaPal = await med.axArvore(pid, 800);
      registroPalette.aberto = true;
      registroPalette.axAberto = resumirNo(acharTrigger(arvoreAbertaPal.nos, TRIGGERS.find((t) => t.chave === 'palette')));
      registroPalette.menusAxAbertos = arvoreAbertaPal.nos
        .filter((/** @type {any} */ n) => /^AX(Menu|Dialog)$/.test(n.papel || '') || /palette|pi-dialog/.test(n.domId || ''))
        .map((/** @type {any} */ n) => ({papel: n.papel, titulo: n.titulo, descricao: n.descricao, domId: n.domId, moldura: n.moldura})).slice(0, 12);
      if (lado === 'fiel') {
        registroPalette.domAberto = (await med.avaliarCdp(ws, 940, expressaoEstadoFiel()))?.['palette'] ?? null;
      } else {
        const linhas = linhasSonda();
        registroPalette.domAberto = estadoDosGatilhosSonda(linhas)['palette'] ?? null;
        registroPalette.sondaAberta = linhas.slice(inicioSondaPal);
      }
      await med.gestos(pid, 'key', 'escape', 'wait', 450);
      await esperar(400);
      await med.gestos(pid, 'key', 'escape', 'wait', 450);
      await esperar(300);
      const arvoreDepoisPal = await med.axArvore(pid, 800);
      registroPalette.axFechadoDepois = resumirNo(acharTrigger(arvoreDepoisPal.nos, TRIGGERS.find((t) => t.chave === 'palette')));
      registroPalette.domFechadoDepois = lado === 'fiel'
        ? (await med.avaliarCdp(ws, 941, expressaoEstadoFiel()))?.['palette'] ?? null
        : estadoDosGatilhosSonda(linhasSonda())['palette'] ?? null;
    }
  }

  const sondaFinal = lado === 'porte' ? linhasSonda() : [];
  writeFileSync(path.join(saida, 'sonda-acessmac.log'), `${sondaFinal.join('\n')}\n`);
  writeFileSync(path.join(saida, 'resumo.json'), JSON.stringify({
    lado, tema, data: new Date().toISOString(), semente: semente.runtime,
    pid, geometria: await med.geometriaJanela(pid),
    popups, principal: {focoInicial: resumirNo(focoInicialPrincipal), domInicial: domInicialPrincipal,
      tentativas: tentativasPrincipal, tabs: axPrincipal.length, focosDom: focosDomPrincipal?.length ?? 0},
    modal: {focoInicial: resumirNo(focoInicialModal), domInicial: domModalInicial,
      tentativas: tentativasModal, tabs: axModal.length, focosDom: focosDomModal?.length ?? 0},
  }, null, 2));
  console.log(`OK ${lado}/${tema}: popups=${popups.length} tabsPrincipal=${axPrincipal.length} tabsModal=${axModal.length} saida=${saida}`);
} catch (erro) {
  writeFileSync(path.join(saida, 'erro.txt'), `${erro instanceof Error ? erro.stack || erro.message : String(erro)}\n\nLOG:\n${logProcesso.join('').slice(-4000)}\n`);
  console.error(`FALHOU ${lado}/${tema}: ${erro instanceof Error ? erro.message : String(erro)}`);
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch { /* já fechado */ }
  if (filho) {
    try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
    await esperar(900);
    if (filho.exitCode === null && filho.signalCode === null) {
      try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
      await esperar(300);
    }
  }
  /* Guarda o desk.log bruto da corrida (útil para red/green) antes de limpar. */
  try {
    if (existsSync(deskLog)) writeFileSync(path.join(saida, 'desk.log'), readFileSync(deskLog));
  } catch { /* sem log */ }
  try { rmSync(iso.base, {recursive: true, force: true}); } catch { /* base já limpa */ }
}
