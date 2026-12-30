// @ts-check
/* Par fiel×porte do diálogo de Estatísticas com o relógio congelado
   igual dos dois lados (harness-relogio): mesma semente sintética
   (`study-stats.json` byte a byte, `semente-estado-travado`),
   mesmo instante em todos os relógios que calculam o resumo —
   fiel: `Date.now` do processo principal via inspector do Node
   (`--inspect`, patch e resume) e do renderer via CDP; porte: env
   `SUMMA_NATIVO_RELOGIO_PROVA` (costura inerte no Rust/shim). Nada
   força texto no despejo: os dois apps leem a semente e calculam.
   Uso: node scripts/capturar-par-estatisticas-relogio.mjs <claro|escuro>
   Saída em `capturas-prova-estatisticas-relogio/` (PNG fiel/porte,
   despejos JSON, renorm do porte e `<tema>-estrutural.txt` do
   `estrutural-comparar.mjs` escopado no diálogo). Sai 1 se os textos
   de tempo divergirem (par inválido) mesmo com o relatório gravado. */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';

import {ClienteCdp, derrubarArvore} from './captura-cdp.mjs';
import {expandirDespejo, extrairFonteDespejo, extrairTextosDeTempo, filtrarEscopo} from './estrutural.mjs';
import {
  ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica,
  criarBaseIsolada, exigirMateriaSintetica, lancarAppIsolado,
} from './isolamento-captura.mjs';
import {CURSO_ID_CONGELADO, INSTANTE_CONGELADO_MS, diaCongelado, montarEstadoTravado, conferirEstadoTravado} from './semente-estado-travado.mjs';
import {
  FAKE_OPENCODE_PADRAO, MARCADOR_PADRAO, RAIZ_SCRIPTS, RAIZ_TAURI, REF_DESK_PADRAO,
  aguardar, binarioFiel, binarioPorte, clicarTextoFiel, congelarMainFiel, contarFinsEstrutura,
  esperarEstruturaFim, execFileP, gestos, janelaPng, portaLivre, retanguloJanela,
} from './par-estrutural.mjs';

const temaBruto = process.argv[2];
if (temaBruto !== 'claro' && temaBruto !== 'escuro') {
  throw new Error(`uso: capturar-par-estatisticas-relogio.mjs <claro|escuro>; recebido ${JSON.stringify(temaBruto)}`);
}
const tema = temaBruto;
const SAIDA = path.join(RAIZ_TAURI, 'capturas-prova-estatisticas-relogio');
const REF_DESK = REF_DESK_PADRAO;
const BIN_FIEL = binarioFiel();
const FAKE_OPENCODE = FAKE_OPENCODE_PADRAO;
const MARCADOR = MARCADOR_PADRAO;
const CAMINHO_FIEL = path.join(SAIDA, `estatisticas-${tema}-fiel.json`);
const CAMINHO_PORTE = path.join(SAIDA, `estatisticas-${tema}-porte.json`);
const CAMINHO_RENORM = path.join(SAIDA, `estatisticas-${tema}-porte-renorm.json`);
const CAMINHO_RELATORIO = path.join(SAIDA, `estatisticas-${tema}-estrutural.txt`);

/** Pós-conferência: a loja gravada pelo app não pode ter somado tempo vivo. */
function conferirStatsIntocado(caminhoStats, rotulo) {
  const loja = JSON.parse(readFileSync(caminhoStats, 'utf8'));
  const hoje = String(diaCongelado());
  const segHoje = loja.activity?.[hoje]?.[CURSO_ID_CONGELADO]?.seconds;
  if (loja.meta?.timer?.seconds !== 120 || segHoje !== 1800) {
    throw new Error(`ERRO_RELOGIO_${rotulo}: recebidos timer.seconds=${loja.meta?.timer?.seconds} e hoje=${segHoje}; esperado timer=120 e hoje=1800 (o relógio não congelou igual; par inválido)`);
  }
  console.log(`pós-conferência ${rotulo}: timer.seconds=120, hoje=${segHoje} (sem tempo vivo somado)`);
}

/** Ponto do viewport sobre o título do diálogo (sem `title`): o elemento
 *  sob o ponteiro perde o `title` no despejo e ganha o tooltip nativo do
 *  motor (texto e caixa divergentes entre Chromium e WebKit), então os
 *  dois lados estacionam o ponteiro aqui antes da foto e do despejo —
 *  o par da altura-linha despejou com ponteiros diferentes (barra × ×). */
const PONTO_SEM_TITULO = {x: 300, y: 58};

/** Estaciona o ponteiro real no ponto sem título e espera o tooltip fechar. */
async function moverPonteiroSemTitulo(pid) {
  const ret = await retanguloJanela(pid);
  const telaX = ret.x + PONTO_SEM_TITULO.x;
  const telaY = ret.y + PONTO_SEM_TITULO.y;
  await gestos(pid, 'moveabs', String(telaX), String(telaY), 'wait', '1600');
  console.log(`ponteiro estacionado em (${telaX},${telaY}) de tela, sobre o título do diálogo`);
}

/** Lado fiel: lança isolado, congela main+renderer, abre Estatísticas, despeja e fotografa. */
async function capturarFiel() {
  if (!existsSync(BIN_FIEL)) {
    throw new Error(`Electron da fiel 1.5.3 não achado em ${BIN_FIEL} (recebido: ausente; esperado: fonte ref153 com node_modules)`);
  }
  const iso = criarBaseIsolada('capturar-par-estatisticas-fiel');
  const estadoMontado = montarEstadoTravado('plano-congelado', {
    lado: 'fiel', raiz: iso.runtimeDir, tema, instanteMs: INSTANTE_CONGELADO_MS,
  });
  const runtime = iso.runtimeDir;
  conferirSementeSintetica(runtime, MARCADOR);
  const portaInspector = await portaLivre();
  const ambiente = ambienteIsolado(iso, {
    LEARNING_DESK_RUNTIME: runtime,
    LEARNING_DESK_DIR: REF_DESK,
    SUMMA_DESK_SUPPRESS_FIRST_RUN: '1',
    LANG: 'pt_BR.UTF-8',
    LC_ALL: 'pt_BR.UTF-8',
    LEARNING_DESK_OPENCODE: FAKE_OPENCODE,
    LEARNING_DESK_OPENCODE_BASE: 'http://127.0.0.1:9',
  });
  const filho = lancarAppIsolado(iso, BIN_FIEL, [
    REF_DESK, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR',
    `--inspect=${portaInspector}`,
  ], {cwd: REF_DESK, env: ambiente, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe']});
  let saidaDevtools = '';
  let conferencia = null;
  const acumular = (pedaco) => { saidaDevtools += String(pedaco); };
  filho.stderr.on('data', acumular);
  filho.stdout.on('data', acumular);
  try {
    await congelarMainFiel(portaInspector);
    const wsDevtools = await new Promise((resolve, reject) => {
      const limite = Date.now() + 45000;
      const sondar = setInterval(() => {
        const achado = /DevTools listening on (ws:\/\/\S+)/.exec(saidaDevtools);
        if (achado) { clearInterval(sondar); resolve(achado[1]); return; }
        if (Date.now() > limite) {
          clearInterval(sondar);
          reject(new Error(`CDP da fiel não anunciou a porta; saída: ${saidaDevtools.slice(-400)}`));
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
        if (Date.now() > limite) throw new Error('CDP: página principal da fiel não apareceu');
        await aguardar(500);
      }
    })();
    const cdp = new ClienteCdp(alvoPrincipal.webSocketDebuggerUrl);
    cdp.ws.addEventListener('error', () => {});
    await cdp.conectar();
    await cdp.enviar('Page.enable');
    /* Foco de verdade para o ⌘K da paleta (mesmo gesto da fiel B.7):
       sem bringToFront/emulação de foco o dispatch de tecla se perde. */
    await cdp.enviar('Page.bringToFront').catch(() => null);
    await cdp.enviar('Emulation.setFocusEmulationEnabled', {enabled: true}).catch(() => null);
    await cdp.avaliar(`Date.now = () => ${INSTANTE_CONGELADO_MS}; Date.now()`);
    await cdp.esperar('matéria sintética da semente', `document.body && document.body.textContent.includes(${JSON.stringify(MARCADOR)})`, 45000).catch(() => null);
    exigirMateriaSintetica(String(await cdp.avaliar(`document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), MARCADOR);
    await cdp.esperar('botão de fechar das Novidades', `!!document.querySelector('#release-close')`, 8000).catch(() => null);
    await cdp.avaliar(`(() => {
      const fechar = document.querySelector('#release-close');
      if (fechar) { fechar.click(); return true; }
      const entendi = [...document.querySelectorAll('button')].find((el) => (el.textContent || '').trim() === 'Entendi');
      if (entendi) entendi.click();
      return !!entendi;
    })()`).catch(() => false);
    await aguardar(1200);
    await clicarTextoFiel(cdp, 'Caderno');
    await cdp.esperar('caderno aberto', `document.body.innerText.includes('Caderno de revisão')`, 30000);
    await clicarTextoFiel(cdp, 'Plano');
    await cdp.esperar('plano aberto', `document.body.innerText.includes('Plano de estudo')`, 20000);
    /* Paleta pelo botão real "Buscar… ⌘K" do cabeçalho (o mesmo
       comando do atalho); o dispatch de tecla via CDP não acorda o
       handler sem a janela como janela-chave do SO. */
    if (!await clicarTextoFiel(cdp, 'Buscar')) {
      await cdp.enviar('Input.dispatchKeyEvent', {type: 'keyDown', key: 'k', code: 'KeyK', windowsVirtualKeyCode: 75, modifiers: 4});
      await cdp.enviar('Input.dispatchKeyEvent', {type: 'keyUp', key: 'k', code: 'KeyK', windowsVirtualKeyCode: 75, modifiers: 4});
    }
    await aguardar(1200);
    await cdp.enviar('Input.insertText', {text: 'Estatísticas'});
    await aguardar(1200);
    /* O item da paleta não é button/link: clica o elemento de texto
       exato visível (ou o ancestral clicável dele); sem item, Enter
       abre o comando destacado da paleta. */
    const clicouItem = await cdp.avaliar(`(() => {
      const folhas = [...document.querySelectorAll('*')]
        .filter((el) => el.children.length === 0 && (el.textContent || '').trim() === 'Estatísticas' && el.offsetParent !== null);
      if (!folhas.length) return false;
      const alvo = folhas[0].closest('[role="option"], button, [role="tab"], a, li, [role="menuitem"]') || folhas[0];
      alvo.click();
      return true;
    })()`).catch(() => false);
    console.log(`fiel: item Estatísticas da paleta: ${clicouItem}`);
    if (!clicouItem) {
      await cdp.enviar('Input.dispatchKeyEvent', {type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13});
      await cdp.enviar('Input.dispatchKeyEvent', {type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13});
    }
    try {
      await cdp.esperar('diálogo de Estatísticas aberto',
        `(() => [...document.querySelectorAll('dialog')].some((d) => d.open && d.textContent.includes('de estudo')))()`, 30000);
    } catch (erro) {
      const diag = await cdp.avaliar(`({
        texto: (document.body?.innerText || '').slice(0, 800),
        dialogs: [...document.querySelectorAll('dialog')].map((d) => ({open: d.open, texto: (d.textContent || '').slice(0, 120)})),
      })`).catch((e) => `avaliar falhou: ${e.message}`);
      await janelaPng(filho.pid, path.join(SAIDA, `estatisticas-${tema}-fiel-diagnostico.png`), `estatísticas ${tema}`).catch(() => null);
      throw new Error(`${erro.message}; diagnóstico: ${JSON.stringify(diag)}`);
    }
    await aguardar(1600);
    /* Mesmo estado dos dois lados: ponteiro sobre o título (sem
       `title`) e foco fora do ×. O elemento sob o ponteiro perde o
       `title` no despejo e a div do tooltip nasce com texto/caixa do
       hover (barra × ×); com o ponteiro estacionado o tooltip do ×
       continuou aberto nos dois lados — o `showModal` deixa o foco no
       primeiro focável (o ×) e o tooltip nativo acompanha o foco
       quando não há hover com título. Sonda antes/depois no log. */
    const sondarTooltip = (rotulo) => cdp.avaliar(`(() => {
      const dialogos = [...document.querySelectorAll('dialog')].filter((d) => d.open);
      const alvo = dialogos.find((d) => d.textContent.includes('de estudo')) || dialogos[0];
      const divTooltip = alvo ? [...alvo.children].find((el) => el.tagName === 'DIV' && !el.className) : null;
      return {
        ativo: document.activeElement ? (document.activeElement.className || document.activeElement.tagName) : null,
        hover: [...document.querySelectorAll(':hover')].slice(-3).map((el) => el.className || el.tagName),
        tooltip: divTooltip ? (divTooltip.textContent || '').trim() : null,
      };
    })()`).then((v) => console.log(`fiel: ${rotulo}: ${JSON.stringify(v)}`)).catch(() => null);
    await sondarTooltip('antes de estacionar');
    await moverPonteiroSemTitulo(filho.pid);
    await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseMoved', x: PONTO_SEM_TITULO.x, y: PONTO_SEM_TITULO.y}).catch(() => null);
    await cdp.avaliar(`document.activeElement && document.activeElement.blur ? document.activeElement.blur() : null`).catch(() => null);
    await aguardar(1200);
    await sondarTooltip('depois de estacionar e tirar o foco');
    const marcador = await cdp.avaliar(`(() => {
      const ponto = document.querySelector('.study-stats-dot');
      if (!ponto) return null;
      const estilo = getComputedStyle(ponto);
      return {raio: estilo.borderTopLeftRadius, token: estilo.getPropertyValue('--r-round').trim()};
    })()`).catch(() => null);
    console.log(`fiel: marcador com borderTopLeftRadius=${marcador?.raio} e --r-round=${marcador?.token}`);
    const fonteShim = readFileSync(path.join(RAIZ_TAURI, 'casca-real', 'shim-boot.mjs'), 'utf8');
    const despejo = await cdp.avaliar(`(${extrairFonteDespejo(fonteShim)})()`);
    if (!String(despejo?.locale || '').startsWith('pt')) {
      throw new Error(`locale da fiel ≠ pt-BR (recebido: ${JSON.stringify(despejo?.locale)}; esperado: pt*; despejo recusado)`);
    }
    mkdirSync(SAIDA, {recursive: true});
    writeFileSync(CAMINHO_FIEL, `${JSON.stringify(despejo, null, 2)}\n`);
    console.log(`estrutura fiel salva: ${CAMINHO_FIEL} (${despejo?.linhas?.length} linhas, locale ${despejo?.locale})`);
    await janelaPng(filho.pid, path.join(SAIDA, `estatisticas-${tema}-fiel.png`), `estatísticas ${tema}`);
    conferencia = conferirEstadoTravado({
      nome: 'plano-congelado', lado: 'fiel', raiz: runtime, hashDeclarado: estadoMontado.hash,
    });
  } finally {
    await derrubarArvore(filho).catch(() => null);
  }
  conferirStatsIntocado(path.join(runtime, 'study-stats.json'), 'FIEL');
  return {runtime, hashDeclarado: estadoMontado.hash, conferencia};
}

/** Lado porte: lança isolado com o relógio congelado, gestos até o diálogo, foto e despejo. */
async function capturarPorte() {
  const binario = binarioPorte();
  const iso = criarBaseIsolada('capturar-par-estatisticas-porte');
  const estadoMontado = montarEstadoTravado('plano-congelado', {
    lado: 'porte', raiz: iso.runtimeDir, tema, instanteMs: INSTANTE_CONGELADO_MS,
  });
  const casca = iso.runtimeDir;
  conferirSementeSintetica(casca, MARCADOR);
  const finsAntes = contarFinsEstrutura(casca);
  const filho = lancarAppIsolado(iso, binario, ['-AppleLanguages', '(pt-BR)'], {
    env: ambienteIsolado(iso, {
      SUMMA_NATIVO_CASCA: '1',
      SUMMA_NATIVO_CASCA_DIR: casca,
      SUMMA_NATIVO_TEMA: tema,
      SUMMA_NATIVO_TUTOR_FAKE: '1',
      SUMMA_NATIVO_LADO_PROVA: 'estrutura',
      SUMMA_NATIVO_RELOGIO_PROVA: String(INSTANTE_CONGELADO_MS),
      LANG: 'pt_BR.UTF-8',
      LC_ALL: 'pt_BR.UTF-8',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  filho.stderr.on('data', (pedaco) => process.stderr.write(`[casca] ${pedaco}`));
  if (!filho.pid) throw new Error(`binário do porte sem pid: ${binario}`);
  let conferencia = null;
  try {
    const limiteJanela = Date.now() + 45000;
    for (;;) {
      const geo = await retanguloJanela(filho.pid).then((r) => String(r.wid)).catch(() => '');
      if (geo) break;
      if (Date.now() > limiteJanela) throw new Error('janela do porte não apareceu em 45 s');
      await aguardar(500);
    }
    await aguardar(3500);
    /* Fluxo da sonda `estrutura` (provar-tauri-b7 `estatisticas`):
       alternar Livros↔Caderno mantém a sonda acordada até a paleta
       abrir o diálogo; no fim, Plano como fundo e ⌘K → Estatísticas. */
    const ops = ['click', '0.243', '0.075', 'wait', '2500'];
    for (let ciclo = 0; ciclo < 8; ciclo++) {
      ops.push('activate', 'click', '0.459', '0.075', 'wait', '900', 'click', '0.243', '0.075', 'wait', '900');
    }
    ops.push('activate', 'click', '0.560', '0.075', 'wait', '1500');
    /* Clique no título principal do diálogo após o Enter (300,153 do
       viewport = fração 0,273×0,218 da janela 1100×700, sobre o h3
       "3 h 30 min de estudo…", sem title e bem dentro do diálogo —
       ponto na borda caía no backdrop e fechava): tira o foco do ×
       (primeiro focável do showModal, dono do tooltip que persistia
       sem hover) e estaciona o ponteiro sem título, antes que a
       sonda despeje no DOM quieto. A espera de 1,5 s deixa o diálogo
       abrir (clique imediato caía na paleta e o diálogo não abria);
       o clique limpa o foco antes dos 2,5 s de quietude da sonda.
       Substitui o moveabs fixo (800,500), que nem movia o foco nem
       vencia a sonda. */
    ops.push('cmd', '40', 'wait', '1500', 'typekey', 'Estat', 'wait', '1200',
      'key', 'return', 'wait', '1500', 'click', '0.273', '0.218', 'wait', '3000');
    /* Um lançamento só: subir o `gestos` de novo entre o Plano e a
       paleta passava dos 2,5 s de quietude e a sonda despejava antes
       de o diálogo abrir (visto em a6b1c58e, 18/12). */
    await gestos(filho.pid, ...ops);
    mkdirSync(SAIDA, {recursive: true});
    await janelaPng(filho.pid, path.join(SAIDA, `estatisticas-${tema}-porte.png`), `estatísticas ${tema}`);
    conferencia = conferirEstadoTravado({
      nome: 'plano-congelado', lado: 'porte', raiz: casca, hashDeclarado: estadoMontado.hash,
    });
    const fim = await esperarEstruturaFim(casca, finsAntes + 1);
    console.log(`sonda estrutura do porte: ${fim ? 'fim' : 'NAO concluída em 120 s'}`);
    if (!fim) throw new Error('sonda estrutura do porte não terminou (despejo ausente; par sem evidência)');
  } finally {
    try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
    await aguardar(400);
  }
  const kept = path.join(casca, 'ggb-kept', 'sonda-estrutura.kept.json');
  const origem = existsSync(kept) ? kept : path.join(casca, 'desk.log');
  await execFileP('node', [path.join(RAIZ_SCRIPTS, 'estrutural-do-log.mjs'), origem, CAMINHO_PORTE]);
  conferirStatsIntocado(path.join(casca, 'estudo', 'study-stats.json'), 'PORTE');
  return {casca, hashDeclarado: estadoMontado.hash, conferencia};
}

/** O caminho do diálogo de Estatísticas num despejo (subárvore com o resumo). */
function caminhoDoDialogo(linhas) {
  for (const linha of linhas) {
    if (linha.tag !== 'dialog') continue;
    const prefixo = linha.caminho;
    if (linhas.some((l) => l.caminho.startsWith(`${prefixo}>`) && /de estudo/.test(l.texto || ''))) {
      return prefixo;
    }
  }
  throw new Error('diálogo de Estatísticas não achado no despejo (recebido: nenhum <dialog> com "de estudo"; esperado: diálogo aberto)');
}

/** Renorm do porte: o `dialog:nth-of-type` dele vira o da fiel (como na altura-linha). */
function escreverRenormPorte(fiel, porte) {
  const prefixoFiel = caminhoDoDialogo(fiel.linhas);
  const prefixoPorte = caminhoDoDialogo(porte.linhas);
  const segmentoFiel = /^body>(dialog:nth-of-type\(\d+\))$/.exec(prefixoFiel)?.[1];
  if (!segmentoFiel || !prefixoFiel.startsWith('body>dialog:')) {
    throw new Error(`prefixo do diálogo da fiel inesperado: ${prefixoFiel}; esperado body>dialog:nth-of-type(N)`);
  }
  const renorm = {
    locale: porte.locale,
    linhas: porte.linhas.map((linha) => ({
      ...linha,
      caminho: String(linha.caminho).startsWith(prefixoPorte)
        ? prefixoFiel + String(linha.caminho).slice(prefixoPorte.length)
        : linha.caminho,
    })),
  };
  writeFileSync(CAMINHO_RENORM, `${JSON.stringify(renorm, null, 2)}\n`);
  console.log(`renorm do porte salva: ${CAMINHO_RENORM} (diálogo ${prefixoPorte} -> ${prefixoFiel})`);
  return prefixoFiel;
}

/** Compara escopado no diálogo e confere os textos de tempo dos dois lados. */
async function compararPar(temaAtual, baseFiel, basePorte, caminhoEstado) {
  const fiel = expandirDespejo(JSON.parse(readFileSync(CAMINHO_FIEL, 'utf8')));
  const porte = expandirDespejo(JSON.parse(readFileSync(CAMINHO_RENORM, 'utf8')));
  const escopo = caminhoDoDialogo(fiel.linhas);
  let saidaComparador = '';
  let codigoComparador = 0;
  try {
    const r = await execFileP('node', [
      path.join(RAIZ_SCRIPTS, 'estrutural-comparar.mjs'),
      CAMINHO_FIEL, CAMINHO_RENORM, CAMINHO_RELATORIO, baseFiel, basePorte, caminhoEstado,
    ], {env: {...process.env, ESTRUTURA_ESCOPO: escopo}});
    saidaComparador = `${r.stdout}\n${r.stderr}`;
  } catch (erro) {
    codigoComparador = erro.code ?? 1;
    saidaComparador = `${erro.stdout || ''}\n${erro.stderr || ''}`;
  }
  console.log(`comparador (${temaAtual}): ${saidaComparador.trim()} (código ${codigoComparador})`);
  const textosFiel = extrairTextosDeTempo(filtrarEscopo(fiel.linhas, escopo)).sort();
  const textosPorte = extrairTextosDeTempo(filtrarEscopo(porte.linhas, escopo)).sort();
  const iguais = JSON.stringify(textosFiel) === JSON.stringify(textosPorte);
  console.log(`textos de tempo ${temaAtual}: ${iguais ? 'IGUAIS' : 'DIFERENTES'}`);
  if (!iguais) {
    console.log(`  fiel:  ${JSON.stringify(textosFiel)}`);
    console.log(`  porte: ${JSON.stringify(textosPorte)}`);
  }
  return {iguais, codigoComparador};
}

mkdirSync(SAIDA, {recursive: true});
const ladoFiel = await capturarFiel();
const ladoPorte = await capturarPorte();
const despejoFiel = expandirDespejo(JSON.parse(readFileSync(CAMINHO_FIEL, 'utf8')));
const despejoPorte = expandirDespejo(JSON.parse(readFileSync(CAMINHO_PORTE, 'utf8')));
escreverRenormPorte(despejoFiel, despejoPorte);
const caminhoEstado = path.join(SAIDA, `estatisticas-${tema}-estado.json`);
/* Par recusado sem dizer o campo não se investiga: guarda a projeção dos dois lados. */
for (const [nomeLado, ladoPar] of /** @type {const} */ ([['fiel', ladoFiel], ['porte', ladoPorte]])) {
  if (ladoPar.conferencia?.ok) continue;
  const caminhoProjecao = path.join(SAIDA, `estatisticas-${tema}-projecao-${nomeLado}.json`);
  writeFileSync(caminhoProjecao, `${JSON.stringify(ladoPar.conferencia?.projecao ?? null, null, 2)}\n`);
  console.log(`estado do ${nomeLado} não confere: ${(ladoPar.conferencia?.divergencias ?? ['sem conferência']).join('; ')}; projeção em ${caminhoProjecao}`);
}
const metadadoEstado = {
  estado: 'plano-congelado',
  hashDeclarado: ladoFiel.hashDeclarado,
  hashFiel: ladoFiel.conferencia?.hash ?? null,
  hashPorte: ladoPorte.conferencia?.hash ?? null,
  valido: !!(ladoFiel.conferencia?.ok && ladoPorte.conferencia?.ok),
};
writeFileSync(caminhoEstado, `${JSON.stringify(metadadoEstado, null, 2)}\n`);
console.log(`estado travado (estatísticas ${tema}): hash=${metadadoEstado.hashDeclarado} valido=${metadadoEstado.valido}`);
const {iguais, codigoComparador} = await compararPar(tema, ladoFiel.runtime, ladoPorte.casca, caminhoEstado);
if (!iguais) {
  throw new Error(`PAR INVÁLIDO (${tema}): textos de tempo divergem entre fiel e porte congelados — ver ${CAMINHO_RELATORIO}`);
}
if (!existsSync(CAMINHO_RELATORIO) || !metadadoEstado.valido) {
  throw new Error(`PAR INVÁLIDO (${tema}): estado travado não confere (hashDeclarado=${metadadoEstado.hashDeclarado}, hashFiel=${metadadoEstado.hashFiel}, hashPorte=${metadadoEstado.hashPorte}); comparador código ${codigoComparador}`);
}
console.log(`par válido (estatísticas ${tema}): textos de tempo iguais; estado=${metadadoEstado.estado} hash=${metadadoEstado.hashDeclarado}; relatório em ${CAMINHO_RELATORIO}`);
// Limpeza explícita das bases não é feita aqui: o gancho de saída do
// isolamento encerra serves e apaga o armazenamento webview das bases.
