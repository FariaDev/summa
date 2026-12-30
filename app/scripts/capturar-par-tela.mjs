// @ts-check
/* Par fiel 1.5.3 × porte Tauri de uma tela em estado travado, com despejo
   estrutural dos dois lados, relógio congelado e comparação escopada.
   Uso: node scripts/capturar-par-tela.mjs <tela> <claro|escuro>
   Telas em scripts/par-telas/ (uma definição por arquivo). Saída em
   capturas-prova-altura-linha/<tela>-<tema>-{fiel,porte,porte-renorm}.json,
   PNGs e <tema>-estrutural.txt. Código 0 só com estado válido nos dois lados
   e comparação estrutural limpa. O binário do porte vem de SUMMA_PORTE_BIN
   (ou da cópia de prova no cache). Todo lançamento passa por
   isolamento-captura.mjs e pela MESMA semente (`montarEstadoTravado`).
   A definição da tela pode declarar `ambienteFiel`/`ambientePorte` (objetos
   opcionais) para envs do próprio cenário nos dois lados — ex.: o
   `FAKE_OPENCODE_MANY_MODELS` do serve fake no popover de modelos. */
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {ClienteCdp, derrubarArvore} from './captura-cdp.mjs';
import {expandirDespejo, extrairFonteDespejo, filtrarEscopo} from './estrutural.mjs';
import {
  ambienteIsolado, argumentosElectronIsolados, conferirSementeSintetica,
  criarBaseIsolada, exigirMateriaSintetica, lancarAppIsolado,
} from './isolamento-captura.mjs';
import {INSTANTE_CONGELADO_MS, conferirEstadoTravado, metadadoDoPar, montarEstadoTravado} from './semente-estado-travado.mjs';
import {
  FAKE_OPENCODE_PADRAO, MARCADOR_PADRAO, REF_DESK_PADRAO, RAIZ_SCRIPTS, RAIZ_TAURI,
  aguardar, binarioFiel, binarioPorte, caminhoDoEscopo, congelarMainFiel, contarFinsEstrutura,
  escreverRenormPorte, esperarEstruturaFim, execFileP, gestos, janelaPng, moverPonteiroFora,
  opcoesDeIdiomaDaTela, portaLivre, retanguloJanela,
} from './par-estrutural.mjs';
import {TELAS, NOMES_TELAS} from './par-telas/index.mjs';
import {confirmarRuntimeFielVirgem, confirmarRuntimePorteVirgem, confirmarValidarEFotografarVirgem, exigirCaminhosDaTelaVirgem, lerDespejoPorteDaBase, metadadoDoParVirgem, prepararRuntimeVirgem} from './par-telas/setup-virgem-apoio.mjs';

const SAIDA_PADRAO = path.join(RAIZ_TAURI, 'capturas-prova-altura-linha');

/** Extra de ambiente declarado pela tela (`ambienteFiel`/`ambientePorte`):
 *  objeto ou função `({tema, lado, raiz}) => objeto`, só com valores texto
 *  (a env repassada ao filho por `ambienteIsolado`). */
export function extrasAmbienteDaTela(definicao, lado, contexto = {}) {
  if (lado !== 'fiel' && lado !== 'porte') {
    throw new Error(`extrasAmbienteDaTela: recebido lado=${JSON.stringify(lado)}; esperado 'fiel' ou 'porte'`);
  }
  const campo = lado === 'fiel' ? 'ambienteFiel' : 'ambientePorte';
  const bruto = definicao?.[campo];
  if (bruto === undefined) return {};
  const resolvido = typeof bruto === 'function' ? bruto(contexto) : bruto;
  if (!resolvido || typeof resolvido !== 'object' || Array.isArray(resolvido)) {
    throw new Error(`tela ${JSON.stringify(definicao?.id ?? null)}: recebido ${campo}=${JSON.stringify(bruto)}; esperado objeto ou função que devolva {VARIAVEL: texto}`);
  }
  /** @type {Record<string, string>} */
  const extra = {};
  for (const [chave, valor] of Object.entries(resolvido)) {
    if (typeof valor !== 'string') {
      throw new Error(`tela ${JSON.stringify(definicao?.id ?? null)}: recebido ${campo}.${chave}=${JSON.stringify(valor)}; esperado texto (valor de ambiente)`);
    }
    extra[chave] = valor;
  }
  return extra;
}

/** Ambiente do filho de um lado (só o `extra` passado a `ambienteIsolado`):
 *  padrão do runner para o lado + override da tela + `FAKE_OPENCODE_SEED`
 *  quando a semente gravou `fake-seed.json` na raiz. O relógio de prova do
 *  porte (`SUMMA_NATIVO_RELOGIO_PROVA`) continua no padrão e pode ser
 *  sobrescrito pela tela, como qualquer outra chave. */
export function opcoesAmbienteDaTela(definicao, lado, contexto = {}) {
  if (lado !== 'fiel' && lado !== 'porte') {
    throw new Error(`opcoesAmbienteDaTela: recebido lado=${JSON.stringify(lado)}; esperado 'fiel' ou 'porte'`);
  }
  const {tema} = contexto;
  if (tema !== 'claro' && tema !== 'escuro') {
    throw new Error(`opcoesAmbienteDaTela: recebido tema=${JSON.stringify(tema)}; esperado "claro" ou "escuro"`);
  }
  const raiz = typeof contexto.raiz === 'string' && contexto.raiz !== '' ? contexto.raiz : '';
  if (!raiz) {
    throw new Error(`opcoesAmbienteDaTela: recebido raiz=${JSON.stringify(contexto.raiz)}; esperado caminho não vazio`);
  }
  const idioma = opcoesDeIdiomaDaTela(definicao);
  const base = lado === 'fiel'
    ? {
      LEARNING_DESK_RUNTIME: raiz,
      LEARNING_DESK_DIR: REF_DESK_PADRAO,
      SUMMA_DESK_SUPPRESS_FIRST_RUN: '1',
      LANG: idioma.env,
      LC_ALL: idioma.env,
      LEARNING_DESK_OPENCODE: FAKE_OPENCODE_PADRAO,
      LEARNING_DESK_OPENCODE_BASE: 'http://127.0.0.1:9',
    }
    : {
      SUMMA_NATIVO_CASCA: '1',
      SUMMA_NATIVO_CASCA_DIR: raiz,
      SUMMA_NATIVO_TEMA: tema,
      SUMMA_NATIVO_TUTOR_FAKE: '1',
      SUMMA_NATIVO_FAKE_OPENCODE: FAKE_OPENCODE_PADRAO,
      SUMMA_NATIVO_LADO_PROVA: 'estrutura',
      SUMMA_NATIVO_RELOGIO_PROVA: String(INSTANTE_CONGELADO_MS),
      LANG: idioma.env,
      LC_ALL: idioma.env,
    };
  const extra = extrasAmbienteDaTela(definicao, lado, {tema, lado, raiz});
  const sementeFake = path.join(raiz, 'fake-seed.json');
  if (!Object.hasOwn(extra, 'FAKE_OPENCODE_SEED') && existsSync(sementeFake)) extra.FAKE_OPENCODE_SEED = sementeFake;
  return {...base, ...extra};
}

/** Ambiente do filho de uma tela: nas telas virgens tira a
 *  `SUMMA_NATIVO_CASCA_VIRGEM` herdada do terminal (não força `=1`); nas
 *  demais devolve o mesmo `ambienteIsolado` de sempre. */
export function ambienteIsoladoDaTela(iso, definicao, lado, contexto = {}, opcoes = {}) {
  const ambiente = ambienteIsolado(iso, opcoesAmbienteDaTela(definicao, lado, contexto), opcoes);
  if (definicao?.virgem === true) delete ambiente.SUMMA_NATIVO_CASCA_VIRGEM;
  return ambiente;
}

/** @param {string[]} argv */
function analisarArgumentos(argv) {
  const [tela, tema, ...extras] = argv;
  if (typeof tela !== 'string' || !Object.hasOwn(TELAS, tela)) {
    throw new Error(`uso: capturar-par-tela.mjs <tela> <claro|escuro>; recebido tela=${JSON.stringify(tela ?? null)}; esperado uma de: ${NOMES_TELAS.join(', ')}`);
  }
  if (tema !== 'claro' && tema !== 'escuro') {
    throw new Error(`uso: capturar-par-tela.mjs <tela> <claro|escuro>; recebido tema=${JSON.stringify(tema ?? null)}; esperado "claro" ou "escuro"`);
  }
  if (extras.length) {
    throw new Error(`uso: capturar-par-tela.mjs <tela> <claro|escuro>; recebido extras=${JSON.stringify(extras)}; esperado nenhum argumento extra`);
  }
  return {tela, tema};
}

/** @param {any} definicao @param {string} tema @param {'fiel'|'porte'} lado @param {string} raiz */
function opcoesDaTela(definicao, tema, lado, raiz) {
  return typeof definicao.opcoesEstado === 'function'
    ? definicao.opcoesEstado({tema, lado, raiz})
    : {...(definicao.opcoesEstado || {})};
}

/** Env extra do cenário para um dos lados (objeto opcional da definição da tela). @param {any} definicao @param {'fiel'|'porte'} lado */
export function ambienteDaTela(definicao, lado) {
  const extra = lado === 'fiel' ? definicao?.ambienteFiel : definicao?.ambientePorte;
  if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return {};
  return {...extra};
}

/** @param {{definicao: any, tema: string, lado: 'fiel'|'porte', raiz: string, destinoBackup?: string}} opcoes */
function opcoesMontagem({definicao, tema, lado, raiz, destinoBackup = ''}) {
  const opcoes = {...opcoesDaTela(definicao, tema, lado, raiz), lado, raiz, tema, instanteMs: INSTANTE_CONGELADO_MS};
  if (typeof destinoBackup === 'string' && destinoBackup !== '') opcoes.destinoBackup = destinoBackup;
  return opcoes;
}

/** Marcador sintético da matéria da tela (padrão: Estudo (B.1)). */
function marcadorDaTela(definicao) {
  return typeof definicao.marcador === 'string' && definicao.marcador !== '' ? definicao.marcador : MARCADOR_PADRAO;
}

/** Recusa despejo cujo locale (navigator.language) não é o da tela. */
function exigirLocaleDoDespejo(despejo, idioma, lado) {
  const locale = String(despejo?.locale || '');
  if (!locale.toLowerCase().startsWith(idioma.prefixo)) {
    throw new Error(`locale da ${lado} ≠ ${idioma.locale} (recebido: ${JSON.stringify(despejo?.locale)}; esperado: ${idioma.prefixo}*; despejo recusado)`);
  }
}

/** @param {any} definicao @param {any} despejo @param {'fiel'|'porte'} lado */
function validarDespejo(definicao, despejo, lado) {
  const {locale, linhas} = expandirDespejo(despejo);
  const prefixo = caminhoDoEscopo(linhas, definicao.escopo);
  const escopo = filtrarEscopo(linhas, prefixo);
  if (typeof definicao.validar === 'function') definicao.validar(escopo, {lado, todas: linhas, escopo: prefixo, locale});
  return {linhas, prefixo, escopo};
}

/** @param {() => string} lerTexto @param {string} rotulo */
async function esperarDevtoolsFiel(lerTexto, rotulo) {
  const limite = Date.now() + 45000;
  for (;;) {
    const achado = /DevTools listening on (ws:\/\/\S+)/.exec(lerTexto());
    if (achado) return achado[1];
    if (Date.now() > limite) {
      throw new Error(`CDP da fiel não anunciou a porta (${rotulo}; saída: ${lerTexto().slice(-400)})`);
    }
    await aguardar(300);
  }
}

/** @param {string} baseHttp */
async function esperarPaginaFiel(baseHttp) {
  const limite = Date.now() + 45000;
  for (;;) {
    const lista = await fetch(`${baseHttp}/json/list`).then((r) => r.json()).catch(() => []);
    const achado = lista.find((t) => t.type === 'page' && /Summa/.test(t.title || ''));
    if (achado) return achado;
    if (Date.now() > limite) throw new Error('CDP: página principal da fiel não apareceu');
    await aguardar(500);
  }
}

/** @param {any} cdp */
async function dispensarNovidadesFiel(cdp) {
  await cdp.avaliar(`(() => {
    const fechar = document.querySelector('#release-close');
    if (fechar) { fechar.click(); return true; }
    const entendi = [...document.querySelectorAll('button')].find((el) => (el.textContent || '').trim() === 'Entendi');
    if (entendi) entendi.click();
    return !!entendi;
  })()`).catch(() => false);
}

/** @param {{definicao: any, tema: string, saida: string, destinoBackup?: string}} opcoes */
async function capturarFiel({definicao, tema, saida, destinoBackup = ''}) {
  const binario = binarioFiel();
  if (!existsSync(binario)) {
    throw new Error(`Electron da fiel 1.5.3 não achado em ${binario} (recebido: ausente; esperado: fonte ref153 com node_modules)`);
  }
  const idioma = opcoesDeIdiomaDaTela(definicao);
  const ehVirgem = definicao.virgem === true;
  const marcador = ehVirgem ? '' : marcadorDaTela(definicao);
  const iso = criarBaseIsolada(`altura-linha-${definicao.id}-fiel`);
  const runtime = iso.runtimeDir;
  let estadoMontado = null;
  if (ehVirgem) {
    exigirCaminhosDaTelaVirgem('fiel', iso);
    prepararRuntimeVirgem({lado: 'fiel', raiz: runtime, tema, bounds: definicao.bounds});
  } else {
    estadoMontado = montarEstadoTravado(definicao.estado,
      opcoesMontagem({definicao, tema, lado: 'fiel', raiz: iso.runtimeDir, destinoBackup}));
    conferirSementeSintetica(runtime, marcador);
  }
  const portaInspector = await portaLivre();
  const ambiente = ambienteIsoladoDaTela(iso, definicao, 'fiel', {tema, raiz: runtime});
  /* Locale do sistema forçado por processo (telas com `localeSistema`): sem
     --lang e sem LEARNING_DESK_LOCALE herdado; o inglês/pt sai de
     -AppleLanguages no argv + LANG, como no roteiro fiel R5MENU. */
  if (idioma.viaProcesso) delete ambiente.LEARNING_DESK_LOCALE;
  const argsFiel = idioma.viaProcesso
    ? [REF_DESK_PADRAO, '-AppleLanguages', idioma.apple, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', `--inspect=${portaInspector}`]
    : [REF_DESK_PADRAO, ...argumentosElectronIsolados(iso), '--remote-debugging-port=0', '--lang=pt-BR', `--inspect=${portaInspector}`];
  argsFiel.push('-AppleShowScrollBars', 'WhenScrolling');
  const filho = lancarAppIsolado(iso, binario, argsFiel, {cwd: REF_DESK_PADRAO, env: ambiente, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe']});
  let saidaDevtools = '';
  let conferencia = null;
  let confirmacao = null;
  const acumular = (pedaco) => { saidaDevtools += String(pedaco); };
  filho.stderr.on('data', acumular);
  filho.stdout.on('data', acumular);
  try {
    await congelarMainFiel(portaInspector);
    const wsDevtools = await esperarDevtoolsFiel(() => saidaDevtools, `pid ${filho.pid}`);
    const baseHttp = wsDevtools.replace(/^ws/, 'http').replace(/\/devtools\/.*$/, '');
    const alvoPrincipal = await esperarPaginaFiel(baseHttp);
    const cdp = new ClienteCdp(alvoPrincipal.webSocketDebuggerUrl);
    cdp.ws.addEventListener('error', () => {});
    await cdp.conectar();
    await cdp.enviar('Page.enable');
    await cdp.enviar('Page.bringToFront').catch(() => null);
    await cdp.enviar('Emulation.setFocusEmulationEnabled', {enabled: true}).catch(() => null);
    const relogio = await cdp.avaliar(`Date.now = () => ${INSTANTE_CONGELADO_MS}; Date.now()`);
    if (relogio !== INSTANTE_CONGELADO_MS) {
      throw new Error(`congelamento do relógio do renderer da fiel falhou (recebido: ${JSON.stringify(relogio)}; esperado: ${INSTANTE_CONGELADO_MS})`);
    }
    if (ehVirgem) {
      await cdp.esperar('Setup de primeira abertura (runtime virgem)',
        `document.body && document.body.dataset.firstRun === 'true' && !!document.querySelector('#setup #setup-card h1')`, 90000);
    } else {
      await cdp.esperar('matéria sintética da semente', `document.body && document.body.textContent.includes(${JSON.stringify(marcador)})`, 45000).catch(() => null);
      exigirMateriaSintetica(String(await cdp.avaliar(`document.body ? document.body.textContent : ''`).catch(() => '') ?? ''), marcador);
    }
    await cdp.esperar('botão de fechar das Novidades', `!!document.querySelector('#release-close')`, 8000).catch(() => null);
    await dispensarNovidadesFiel(cdp);
    await aguardar(1200);
    mkdirSync(saida, {recursive: true});
    await definicao.fiel({
      cdp, filho, tema, saida, idioma, aguardar,
      log: (...args) => console.log(...args),
    });
    /* Limpa o :hover sintético dos cliques CDP: o ponteiro real sai da janela
       e um mouseMoved fora do viewport solta o elemento sob o cursor, como o
       moveabs do porte faz no WebKit. */
    await moverPonteiroFora(filho.pid, 1000).catch(() => null);
    await cdp.enviar('Input.dispatchMouseEvent', {type: 'mouseMoved', x: -10, y: -10}).catch(() => null);
    await aguardar(800);
    const fonteShim = readFileSync(path.join(RAIZ_TAURI, 'casca-real', 'shim-boot.mjs'), 'utf8');
    const lerDespejoFiel = () => cdp.avaliar(`(${extrairFonteDespejo(fonteShim)})()`);
    if (ehVirgem) {
      const r = await confirmarValidarEFotografarVirgem({
        lado: 'fiel',
        confirmar: async () => confirmarRuntimeFielVirgem(
          await cdp.avaliar(`window.desk && typeof window.desk.getConfig === 'function' ? window.desk.getConfig() : null`),
          runtime, {base: iso.base}),
        validar: async () => {
          const despejo = await lerDespejoFiel();
          exigirLocaleDoDespejo(despejo, idioma, 'fiel');
          mkdirSync(saida, {recursive: true});
          const caminhoFiel = path.join(saida, `${definicao.id}-${tema}-fiel.json`);
          writeFileSync(caminhoFiel, `${JSON.stringify(despejo, null, 2)}\n`);
          console.log(`estrutura fiel salva: ${caminhoFiel} (${despejo?.linhas?.length} linhas)`);
          validarDespejo(definicao, despejo, 'fiel');
          return despejo;
        },
        fotografar: async () => {
          await janelaPng(filho.pid, path.join(saida, `${definicao.id}-${tema}-fiel.png`), `${definicao.id} ${tema} fiel`, definicao.janela ?? null);
        },
      });
      confirmacao = r.confirmacao;
    } else {
      const despejo = await lerDespejoFiel();
      exigirLocaleDoDespejo(despejo, idioma, 'fiel');
      mkdirSync(saida, {recursive: true});
      const caminhoFiel = path.join(saida, `${definicao.id}-${tema}-fiel.json`);
      /* Grava antes de validar: se a tela sair noutro estado, o despejo fica
         como evidência para o diagnóstico da primeira execução. */
      writeFileSync(caminhoFiel, `${JSON.stringify(despejo, null, 2)}\n`);
      console.log(`estrutura fiel salva: ${caminhoFiel} (${despejo?.linhas?.length} linhas)`);
      await janelaPng(filho.pid, path.join(saida, `${definicao.id}-${tema}-fiel.png`), `${definicao.id} ${tema} fiel`, definicao.janela ?? null);
      validarDespejo(definicao, despejo, 'fiel');
      conferencia = conferirEstadoTravado({nome: definicao.estado, lado: 'fiel', raiz: runtime, hashDeclarado: estadoMontado.hash});
    }
  } finally {
    await derrubarArvore(filho).catch(() => null);
  }
  return {runtime, hashDeclarado: estadoMontado?.hash ?? '', conferencia, confirmacao};
}

/** @param {{definicao: any, tema: string, saida: string, destinoBackup?: string}} opcoes */
async function capturarPorte({definicao, tema, saida, destinoBackup = ''}) {
  const binario = binarioPorte();
  const idioma = opcoesDeIdiomaDaTela(definicao);
  const ehVirgem = definicao.virgem === true;
  const marcador = ehVirgem ? '' : marcadorDaTela(definicao);
  const iso = criarBaseIsolada(`altura-linha-${definicao.id}-porte`);
  const casca = iso.runtimeDir;
  let estadoMontado = null;
  if (ehVirgem) {
    exigirCaminhosDaTelaVirgem('porte', iso);
    prepararRuntimeVirgem({lado: 'porte', raiz: casca, tema, bounds: definicao.bounds});
  } else {
    estadoMontado = montarEstadoTravado(definicao.estado,
      opcoesMontagem({definicao, tema, lado: 'porte', raiz: iso.runtimeDir, destinoBackup}));
    conferirSementeSintetica(casca, marcador);
  }
  const finsAntes = contarFinsEstrutura(casca);
  const filho = lancarAppIsolado(iso, binario, ['-AppleLanguages', idioma.apple, '-AppleShowScrollBars', 'WhenScrolling'], {
    env: ambienteIsoladoDaTela(iso, definicao, 'porte', {tema, raiz: casca}),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  filho.stderr.on('data', (pedaco) => process.stderr.write(`[casca] ${pedaco}`));
  if (!filho.pid) throw new Error(`binário do porte sem pid: ${binario}`);
  let conferencia = null;
  let confirmacao = null;
  try {
    const limiteJanela = Date.now() + 45000;
    for (;;) {
      const geo = await retanguloJanela(filho.pid).catch(() => null);
      if (geo) break;
      if (Date.now() > limiteJanela) throw new Error('janela do porte não apareceu em 45 s');
      await aguardar(500);
    }
    await aguardar(3500);
    const ret = await retanguloJanela(filho.pid);
    const foraX = Math.round(ret.x + ret.largura + 40);
    const foraY = Math.round(ret.y + 100);
    const ctxPorte = {pid: filho.pid, tema, saida, casca, aguardar, log: (...args) => console.log(...args)};
    if (typeof definicao.porte?.antes === 'function') {
      mkdirSync(saida, {recursive: true});
      await definicao.porte.antes(ctxPorte);
    }
    const ops = [...definicao.porte.ops, 'moveabs', String(foraX), String(foraY), 'wait', '2500'];
    await gestos(filho.pid, ...ops);
    if (typeof definicao.porte?.depois === 'function') {
      mkdirSync(saida, {recursive: true});
      await definicao.porte.depois(ctxPorte);
    }
    mkdirSync(saida, {recursive: true});
    if (ehVirgem) {
      const fim = await esperarEstruturaFim(casca, finsAntes + 1);
      console.log(`sonda estrutura do porte: ${fim ? 'fim' : 'NAO concluída em 120 s'}`);
      if (!fim) throw new Error('sonda estrutura do porte não terminou (despejo ausente; par sem evidência)');
      const r = await confirmarValidarEFotografarVirgem({
        lado: 'porte',
        confirmar: async () => confirmarRuntimePorteVirgem(casca, {base: iso.base}),
        validar: async () => {
          const despejo = await lerDespejoPorteDaBase({casca, saida, id: definicao.id, tema, execFileP, raizScripts: RAIZ_SCRIPTS, prefixoLocale: idioma.prefixo});
          exigirLocaleDoDespejo(despejo, idioma, 'porte');
          validarDespejo(definicao, despejo, 'porte');
          return despejo;
        },
        fotografar: async () => {
          await janelaPng(filho.pid, path.join(saida, `${definicao.id}-${tema}-porte.png`), `${definicao.id} ${tema} porte`, definicao.janela ?? null);
        },
      });
      confirmacao = r.confirmacao;
    } else {
      await janelaPng(filho.pid, path.join(saida, `${definicao.id}-${tema}-porte.png`), `${definicao.id} ${tema} porte`, definicao.janela ?? null);
      conferencia = conferirEstadoTravado({nome: definicao.estado, lado: 'porte', raiz: casca, hashDeclarado: estadoMontado.hash});
      const fim = await esperarEstruturaFim(casca, finsAntes + 1);
      console.log(`sonda estrutura do porte: ${fim ? 'fim' : 'NAO concluída em 120 s'}`);
      if (!fim) throw new Error('sonda estrutura do porte não terminou (despejo ausente; par sem evidência)');
    }
  } finally {
    try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
    await aguardar(400);
  }
  if (!ehVirgem) {
    const despejo = await lerDespejoPorteDaBase({casca, saida, id: definicao.id, tema, execFileP, raizScripts: RAIZ_SCRIPTS, prefixoLocale: idioma.prefixo});
    exigirLocaleDoDespejo(despejo, idioma, 'porte');
    validarDespejo(definicao, despejo, 'porte');
  }
  return {casca, hashDeclarado: estadoMontado?.hash ?? '', conferencia, confirmacao};
}

/** @param {{definicao: any, tema: string, saida: string}} opcoes */
export async function executar({definicao, tema, saida}) {
  const id = definicao.id;
  const ehVirgem = definicao.virgem === true;
  const pastaDestino = definicao.precisaDestinoBackup === true
    ? mkdtempSync(path.join(tmpdir(), `summa-par-tela-${id}-destino-`))
    : '';
  const destinoBackup = pastaDestino ? path.join(pastaDestino, 'backup-destino') : '';
  try {
    console.log(`par estrutural da tela ${id} (${tema}) em estado travado`);
    const ladoFiel = await capturarFiel({definicao, tema, saida, destinoBackup});
    const ladoPorte = await capturarPorte({definicao, tema, saida, destinoBackup});
    const caminhoFiel = path.join(saida, `${id}-${tema}-fiel.json`);
    const caminhoPorte = path.join(saida, `${id}-${tema}-porte.json`);
    const caminhoRenorm = path.join(saida, `${id}-${tema}-porte-renorm.json`);
    const caminhoRelatorio = path.join(saida, `${id}-${tema}-estrutural.txt`);
    const caminhoEstado = path.join(saida, `${id}-${tema}-estado.json`);
    /* Par recusado sem dizer o campo não se investiga: guarda as projeções. */
    for (const [nomeLado, ladoPar] of /** @type {const} */ ([['fiel', ladoFiel], ['porte', ladoPorte]])) {
      if (ladoPar.confirmacao?.ok || ladoPar.conferencia?.ok) continue;
      const caminhoProjecao = path.join(saida, `${id}-${tema}-projecao-${nomeLado}.json`);
      writeFileSync(caminhoProjecao, `${JSON.stringify(ladoPar.conferencia?.projecao ?? null, null, 2)}\n`);
      console.log(`estado do ${nomeLado} não confere: ${(ladoPar.conferencia?.divergencias ?? ['sem conferência']).join('; ')}; projeção em ${caminhoProjecao}`);
    }
    let metadadoEstado;
    if (ehVirgem) {
      metadadoEstado = metadadoDoParVirgem(ladoFiel, ladoPorte);
      writeFileSync(caminhoEstado, `${JSON.stringify(metadadoEstado, null, 2)}\n`);
      console.log(`runtime virgem (${id} ${tema}): fiel=${metadadoEstado.fiel?.ok === true} runtimeFiel=${JSON.stringify(metadadoEstado.fiel?.runtimePath ?? null)} porte=${metadadoEstado.porte?.ok === true} sonda=${JSON.stringify(metadadoEstado.porte?.arquivoSonda ?? null)} valido=${metadadoEstado.valido}`);
      if (!metadadoEstado.valido) throw new Error(`PAR INVÁLIDO (${id} ${tema}): recebido fiel=${JSON.stringify(metadadoEstado.fiel)} porte=${JSON.stringify(metadadoEstado.porte)}; esperado confirmação positiva do runtime da base isolada pelo app nos dois lados com valido=true`);
    } else {
      metadadoEstado = metadadoDoPar(definicao.estado, ladoFiel, ladoPorte);
      writeFileSync(caminhoEstado, `${JSON.stringify(metadadoEstado, null, 2)}\n`);
      console.log(`estado travado (${id} ${tema}): estado=${definicao.estado} hash=${metadadoEstado.hashDeclarado} hashFiel=${metadadoEstado.hashFiel} hashPorte=${metadadoEstado.hashPorte} valido=${metadadoEstado.valido}`);
      if (!metadadoEstado.valido) {
        throw new Error(`PAR INVÁLIDO (${id} ${tema}): hashDeclarado=${JSON.stringify(metadadoEstado.hashDeclarado)} hashFiel=${JSON.stringify(metadadoEstado.hashFiel)} hashPorte=${JSON.stringify(metadadoEstado.hashPorte)} divergenciaBoot=${JSON.stringify(metadadoEstado.divergenciaBoot)}; esperado hashFiel === hashPorte === hashDeclarado com valido=true`);
      }
    }
    const despejoFiel = expandirDespejo(JSON.parse(readFileSync(caminhoFiel, 'utf8')));
    const despejoPorte = expandirDespejo(JSON.parse(readFileSync(caminhoPorte, 'utf8')));
    const {prefixoFiel} = escreverRenormPorte({despejoFiel, despejoPorte, escopo: definicao.escopo, caminhoRenorm});
    const isencaoFiel = Array.isArray(definicao.isencaoComparadorFiel) ? definicao.isencaoComparadorFiel : [];
    rmSync(caminhoRelatorio, {force: true});
    let saidaComparador = '';
    let codigoComparador = 0;
    try {
      const r = await execFileP('node', [
        path.join(RAIZ_SCRIPTS, 'estrutural-comparar.mjs'),
        caminhoFiel, caminhoRenorm, caminhoRelatorio, ladoFiel.runtime, ladoPorte.casca, caminhoEstado,
      ], {env: {
        ...process.env,
        ESTRUTURA_ESCOPO: prefixoFiel,
        ...(isencaoFiel.length ? {ESTRUTURA_ISENCAO_FIEL: JSON.stringify(isencaoFiel)} : {}),
      }});
      saidaComparador = `${r.stdout}\n${r.stderr}`;
    } catch (erro) {
      codigoComparador = erro.code ?? 1;
      saidaComparador = `${erro.stdout || ''}\n${erro.stderr || ''}`;
    }
    console.log(`comparador estrutural (${id} ${tema}, escopo ${prefixoFiel}): ${saidaComparador.trim()} (código ${codigoComparador})`);
    if (!existsSync(caminhoRelatorio)) {
      throw new Error(`comparador não gerou relatório em ${caminhoRelatorio} (recebido: arquivo ausente; esperado relatório textual do escopo ${prefixoFiel})`);
    }
    if (codigoComparador !== 0) {
      throw new Error(`PAR RECUSADO (${id} ${tema}): comparação estrutural com código ${codigoComparador} no escopo ${prefixoFiel}; ver ${caminhoRelatorio}`);
    }
    console.log(`par válido (${id} ${tema}): ${ehVirgem ? `runtime=virgem confirmado=${metadadoEstado.valido}` : `estado=${definicao.estado} hash=${metadadoEstado.hashDeclarado}`} escopo=${prefixoFiel}; relatório em ${caminhoRelatorio}`);
  } finally {
    if (pastaDestino) rmSync(pastaDestino, {recursive: true, force: true});
  }
}

async function principal() {
  const {tela, tema} = analisarArgumentos(process.argv.slice(2));
  const definicao = TELAS[tela];
  mkdirSync(SAIDA_PADRAO, {recursive: true});
  await executar({definicao, tema, saida: SAIDA_PADRAO});
}

const ehPrincipal = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (ehPrincipal) {
  principal().catch((erro) => {
    console.error(`ERRO capturar-par-tela: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  });
}
