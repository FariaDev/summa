// @ts-check
/* Apoio das telas de Setup de primeira abertura no runtime virgem
   (`setup-virgem` 1200×700 e `setup-virgem-1100` 1100×700).

   Runtime virgem dos dois lados: só tema, idioma pt-BR e limites da janela
   são travados (nenhuma matéria, PDF ou sessão semeada). A tela aparece por
   ser primeira abertura: na 1.5.3 `needsSetup` nasce de config ausente
   (`desk/config.cjs:340-343`) e o núcleo decide "setup"
   (`desk/src/setup/first-run-boot.mjs:14-18`,
   `desk/src/setup/first-run.mjs:132-137`,
   `desk/src/generated/firstrun.core.js:1547-1559`); no porte, config.json
   ausente com o default `virgem` da R16 dá `precisaDeSetupConfig` verdadeiro
   (`casca-real/config-metodos.mjs:269-273`,
   `casca-real/config-shim.mjs:649-655`, `src-tauri/src/lib.rs:468-471,1605-1609`).

   Prova de isolamento própria (não usa a matéria sintética): evidência
   positiva confirmada pelo próprio app — no fiel,
   `window.desk.getConfig()` devolve `config.runtimePath` igual ao runtime da
   base isolada e `needsSetup: true` sem matérias
   (`desk/src/boot-ipc-host.mts:105-108`, `desk/config.cjs:192-198`,
   `desk/src/desk-boot-config.mts:112-115`); no porte, a sonda estrutura que o
   app grava em `<casca>/ggb-kept/sonda-estrutura.kept.json` e as linhas
   `SUMMA_CASCA REAL desk.estrutura` do `desk.log` dentro da base isolada
   (`casca-real/shim-boot.mjs:7842-7866`, `src-tauri/src/ggb.rs:335-380`,
   `src-tauri/src/lib.rs:1581-1589`). */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';

import {caminhoRealResolvido, caminhosDeDadosReais} from '../isolamento-captura.mjs';
import {escopoId} from '../par-estrutural.mjs';

export const BOUNDS_SETUP_1200 = Object.freeze({x: 40, y: 50, width: 1200, height: 700});
export const BOUNDS_SETUP_1100 = Object.freeze({x: 40, y: 50, width: 1100, height: 700});
export const JANELA_SETUP_1200 = Object.freeze({largura: 2400, altura: 1400});
export const JANELA_SETUP_1100 = Object.freeze({largura: 2200, altura: 1400});
export const ESCOPO_SETUP = escopoId('setup');

const ROTULO_SETUP = 'Primeira abertura';
const TEXTOS_PT_BR_COMUNS = Object.freeze([
  Object.freeze(['Boas-vindas à Summa.', 'título do passo Boas-vindas (setup.welcome.title, desk/src/locales/pt-BR.json:2622)']),
  Object.freeze(['Começar', 'botão principal do passo Boas-vindas (setup.start, desk/src/locales/pt-BR.json:2588)']),
  Object.freeze(['Idioma da Summa', 'rótulo do seletor de idioma (setup.language.title, desk/src/locales/pt-BR.json:2564)']),
  Object.freeze(['Português', 'opção pt-BR do seletor (desk/src/setup/setup-markup.mjs:33)']),
]);
const TEXTO_FALA_BOAS_VINDAS = Object.freeze(['Vamos preparar a Summa.', 'fala do passo Boas-vindas (setup.say.welcome, desk/src/locales/pt-BR.json:2585)']);
const CAMINHO_COLUNA_CENA = 'body>section:nth-of-type(1)>div:nth-of-type(2)>div:nth-of-type(1)';
const ABAS_FERRAMENTA = new Set(['review-tab', 'livros-tab']);
const TEXTOS_SEM_MATERIA = new Set(['Livre', 'Free', 'GeoGebra']);

/** Tema no formato do estado dos dois lados (`desk.json`/`estado.json`). */
function temaDeEstado(tema) {
  if (tema !== 'claro' && tema !== 'escuro') {
    throw new Error(`prepararRuntimeVirgem: recebido tema=${JSON.stringify(tema)}; esperado "claro" ou "escuro"`);
  }
  return tema === 'escuro' ? 'dark' : 'light';
}

/** Semeia só o que o runtime virgem pode ter: tema, idioma pt-BR e limites da
 *  janela (fiel: desk.json; porte: estado.json + janela-limites.json). Nenhum
 *  config.json, matéria, PDF, sessão ou revisão. */
export function prepararRuntimeVirgem({lado, raiz, tema, bounds}) {
  if (lado !== 'fiel' && lado !== 'porte') {
    throw new Error(`prepararRuntimeVirgem: recebido lado=${JSON.stringify(lado)}; esperado 'fiel' ou 'porte'`);
  }
  if (typeof raiz !== 'string' || raiz === '') {
    throw new Error(`prepararRuntimeVirgem: recebido raiz=${JSON.stringify(raiz)}; esperado caminho não vazio da base isolada`);
  }
  if (!bounds || typeof bounds !== 'object' || !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height)) {
    throw new Error(`prepararRuntimeVirgem: recebido bounds=${JSON.stringify(bounds)}; esperado {x, y, width, height} dos limites da janela`);
  }
  const theme = temaDeEstado(tema);
  if (lado === 'fiel') {
    writeFileSync(path.join(raiz, 'desk.json'), `${JSON.stringify({theme, uiLanguage: 'pt-BR', bounds}, null, 2)}\n`);
    return {arquivos: ['desk.json']};
  }
  writeFileSync(path.join(raiz, 'estado.json'), `${JSON.stringify({theme, uiLanguage: 'pt-BR'}, null, 2)}\n`);
  writeFileSync(path.join(raiz, 'janela-limites.json'), `${JSON.stringify(bounds, null, 2)}\n`);
  return {arquivos: ['estado.json', 'janela-limites.json']};
}

/** Recusa de caminho dos quadros virgens, nos dois lados e antes da foto:
 *  resolve symlinks com `caminhoRealResolvido` e recusa (a) caminho que
 *  coincide com ou está dentro de qualquer pasta de dados real devolvida por
 *  `caminhosDeDadosReais` (1.5.3/porte, incl. o `runtimePath` do config real)
 *  e (b) caminho fora da base criada por `criarBaseIsolada`. `casaReal`,
 *  `plataforma`, `appdata` e `xdgConfig` seguem para `caminhosDeDadosReais`
 *  (os testes usam pastas sintéticas por parâmetro). */
export function exigirCaminhoIsoladoVirgem(caminho, {base, rotulo = 'caminho', ...opcoes} = {}) {
  if (typeof caminho !== 'string' || caminho.trim() === '') {
    throw new Error(`caminho virgem recusado (${rotulo}): recebido ${JSON.stringify(caminho)}; esperado caminho não vazio sob a base criada por criarBaseIsolada e fora das pastas de dados reais`);
  }
  if (typeof base !== 'string' || base.trim() === '') {
    throw new Error(`caminho virgem recusado (${rotulo}): recebido base=${JSON.stringify(base)}; esperado caminho não vazio da base criada por criarBaseIsolada`);
  }
  const real = caminhoRealResolvido(caminho);
  const baseReal = caminhoRealResolvido(base);
  const proibidos = caminhosDeDadosReais({incluirRuntimeDoConfig: true, ...opcoes}).map((caminhoReal) => caminhoRealResolvido(caminhoReal));
  if (proibidos.some((proibido) => real === proibido || real.startsWith(`${proibido}${path.sep}`))) {
    throw new Error(`caminho virgem recusado (${rotulo}): recebido ${JSON.stringify(real)} dentro de pasta de dados real; esperado caminho sob a base isolada ${JSON.stringify(baseReal)} e fora das pastas de dados reais (1.5.3/porte e runtimePath do config real)`);
  }
  if (real !== baseReal && !real.startsWith(`${baseReal}${path.sep}`)) {
    throw new Error(`caminho virgem recusado (${rotulo}): recebido ${JSON.stringify(real)} fora da base isolada ${JSON.stringify(baseReal)}; esperado caminho sob a base criada por criarBaseIsolada e fora das pastas de dados reais`);
  }
  return real;
}

/** Recusa de caminho antes de lançar o app: runtime da base nos dois lados e
 *  user-data da 1.5.3 no fiel. */
export function exigirCaminhosDaTelaVirgem(lado, {base, runtimeDir, userDataDir} = {}, opcoes = {}) {
  if (lado !== 'fiel' && lado !== 'porte') {
    throw new Error(`exigirCaminhosDaTelaVirgem: recebido lado=${JSON.stringify(lado)}; esperado 'fiel' ou 'porte'`);
  }
  const runtime = exigirCaminhoIsoladoVirgem(runtimeDir, {base, rotulo: `runtime da base (${lado})`, ...opcoes});
  if (lado === 'fiel') exigirCaminhoIsoladoVirgem(userDataDir, {base, rotulo: 'user-data da 1.5.3', ...opcoes});
  return runtime;
}

/** Sequência obrigatória das telas virgens nos dois lados antes da foto:
 *  confirma o runtime da base isolada pelo próprio app, lê/valida o despejo
 *  (idioma/Setup/matéria criada) e só então fotografa. Confirmação ou
 *  validação falhando, `fotografar` não é chamada (nenhum PNG gravado). */
export async function confirmarValidarEFotografarVirgem({lado, confirmar, validar, fotografar}) {
  if (lado !== 'fiel' && lado !== 'porte') {
    throw new Error(`confirmarValidarEFotografarVirgem: recebido lado=${JSON.stringify(lado)}; esperado 'fiel' ou 'porte'`);
  }
  if (typeof confirmar !== 'function' || typeof validar !== 'function' || typeof fotografar !== 'function') {
    throw new Error(`confirmarValidarEFotografarVirgem (${lado}): recebido confirmar=${typeof confirmar} validar=${typeof validar} fotografar=${typeof fotografar}; esperado funções`);
  }
  const confirmacao = await confirmar();
  const despejo = await validar(confirmacao);
  await fotografar(despejo);
  return {confirmacao, despejo};
}

/** Lê o despejo do porte da sonda gravada pelo app dentro da base isolada
 *  (`ggb-kept/sonda-estrutura.kept.json` ou reserva base64 no `desk.log`). */
export async function lerDespejoPorteDaBase({casca, saida, id, tema, execFileP, raizScripts, prefixoLocale = 'pt'}) {
  const kept = path.join(casca, 'ggb-kept', 'sonda-estrutura.kept.json');
  const origem = existsSync(kept) ? kept : path.join(casca, 'desk.log');
  const caminhoPorte = path.join(saida, `${id}-${tema}-porte.json`);
  await execFileP('node', [path.join(raizScripts, 'estrutural-do-log.mjs'), origem, caminhoPorte, '--locale', prefixoLocale]);
  const despejo = JSON.parse(readFileSync(caminhoPorte, 'utf8'));
  console.log(`estrutura porte salva: ${caminhoPorte} (${despejo?.linhas?.length} linhas)`);
  return despejo;
}

/** Evidência positiva do fiel: o próprio app (`window.desk.getConfig()`,
 *  `desk/src/boot-ipc-host.mts:105-108`) confirma o runtime da base isolada
 *  (config.runtimePath semeado pelo env `LEARNING_DESK_RUNTIME`,
 *  `desk/src/desk-boot-config.mts:112-115`, `desk/config.cjs:192-198`) e
 *  nasceu em primeira abertura (`needsSetup: true`, sem matérias). Repete a
 *  recusa de caminho com o runtimePath devolvido pelo app. */
export function confirmarRuntimeFielVirgem(info, runtime, {base = path.dirname(path.resolve(String(runtime))), ...opcoes} = {}) {
  const config = info && typeof info === 'object' ? info.config : null;
  const runtimePath = config && typeof config.runtimePath === 'string' ? config.runtimePath : '';
  const visiveis = Array.isArray(info?.visibleCourses) ? info.visibleCourses : null;
  const cursosConfig = Array.isArray(config?.courses) ? config.courses : null;
  const problemas = [];
  if (runtimePath) {
    try {
      exigirCaminhoIsoladoVirgem(runtimePath, {base, rotulo: 'runtime devolvido pelo app (fiel)', ...opcoes});
    } catch (erro) {
      problemas.push(`caminho devolvido pelo app recusado: ${erro instanceof Error ? erro.message : String(erro)}`);
    }
  }
  if (!runtimePath || caminhoRealResolvido(runtimePath) !== caminhoRealResolvido(runtime)) {
    problemas.push(`config.runtimePath=${JSON.stringify(runtimePath)}; esperado ${JSON.stringify(path.resolve(String(runtime)))}`);
  }
  if (info?.needsSetup !== true) problemas.push(`needsSetup=${JSON.stringify(info?.needsSetup ?? null)}; esperado true`);
  if (!visiveis || visiveis.length !== 0) problemas.push(`visibleCourses=${JSON.stringify(visiveis)}; esperado []`);
  if (!cursosConfig || cursosConfig.length !== 0) problemas.push(`config.courses=${JSON.stringify(cursosConfig)}; esperado []`);
  if (problemas.length) {
    throw new Error(`runtime virgem fiel não confirmado pelo app: recebido ${problemas.join('; ')}; `
      + `esperado runtimePath igual ao runtime da base isolada ${JSON.stringify(path.resolve(String(runtime)))} com needsSetup=true e sem matérias, sob a base isolada e fora das pastas de dados reais`);
  }
  return {ok: true, runtimePath, base: caminhoRealResolvido(base), needsSetup: true, visibleCourses: 0, configCourses: 0};
}

/** O caminho nativo que o app do porte grava/registra (devolvido por ele):
 *  primeiro em `estado.json` (`free.sessions/workspaces[activeId].nativePath`
 *  gravado por `gravarEstadoDaMesa`, `casca_gravar_estado` em
 *  `src-tauri/src/lib.rs:1296-1334`); senão na linha `desk.livre.boot` do
 *  `desk.log` (`casca-real/shim-boot.mjs:5423`). */
function caminhoDePorteDevolvidoPeloApp(casca) {
  const estadoPath = path.join(casca, 'estado.json');
  if (existsSync(estadoPath)) {
    try {
      const estado = JSON.parse(readFileSync(estadoPath, 'utf8'));
      const free = estado && typeof estado === 'object' ? estado.free : null;
      const id = free && typeof free.activeId === 'string' ? free.activeId : '';
      const candidatos = [
        free?.sessions?.[id]?.nativePath,
        free?.workspaces?.[id]?.nativePath,
        ...Object.values(free?.sessions || {}).map((entrada) => entrada?.nativePath),
        ...Object.values(free?.workspaces || {}).map((entrada) => entrada?.nativePath),
      ];
      for (const caminho of candidatos) {
        if (typeof caminho === 'string' && caminho !== '' && path.isAbsolute(caminho)) return {caminho, fonte: 'estado.json'};
      }
    } catch { /* cai no desk.log */ }
  }
  const logPath = path.join(casca, 'desk.log');
  const log = existsSync(logPath) ? readFileSync(logPath, 'utf8') : '';
  for (const linha of log.split('\n')) {
    if (!linha.trim()) continue;
    let entrada;
    try { entrada = JSON.parse(linha); } catch { continue; }
    const msg = String(entrada?.msg || '');
    const marca = 'desk.livre.boot';
    const i = msg.indexOf(marca);
    if (i < 0) continue;
    const resto = msg.slice(i + marca.length).replace(/^\s+/, '').replace(/^"/, '').replace(/"$/, '');
    const caminho = resto.split(/\s+/).slice(1).join(' ').trim();
    if (path.isAbsolute(caminho) && /[\\/]conversations[\\/]/.test(caminho)) return {caminho, fonte: 'desk.log'};
  }
  return {caminho: '', fonte: ''};
}

function runtimeDerivadoDoNativo(caminho) {
  const achado = /^(.*)[\\/]conversations[\\/][^\\/]+$/.exec(String(caminho || ''));
  return achado ? achado[1] : '';
}

/** Evidência positiva do porte: a sonda estrutura e as linhas de estrutura do
 *  `desk.log` foram gravadas pelo próprio app dentro da base isolada
 *  (`casca-real/shim-boot.mjs:7842-7866` → `casca_ggb_guardados_gravar` em
 *  `pasta_guardadas()` = `<dir_casca>/ggb-kept`, `src-tauri/src/ggb.rs:335-380`,
 *  e `registrar_log` em `dir_casca()`, `src-tauri/src/lib.rs:1581-1589`).
 *  Repete a recusa de caminho com o caminho nativo devolvido pelo app. */
export function confirmarRuntimePorteVirgem(casca, {base = path.dirname(path.resolve(String(casca))), ...opcoes} = {}) {
  if (typeof casca !== 'string' || casca === '') {
    throw new Error(`runtime virgem porte: recebido casca=${JSON.stringify(casca)}; esperado caminho não vazio da base isolada`);
  }
  const caminhoLog = path.join(casca, 'desk.log');
  const caminhoSonda = path.join(casca, 'ggb-kept', 'sonda-estrutura.kept.json');
  const log = existsSync(caminhoLog) ? readFileSync(caminhoLog, 'utf8') : '';
  const temSonda = existsSync(caminhoSonda);
  const temReserva = /desk\.estruturaB64 \\"0:/.test(log);
  const problemas = [];
  if (!temSonda && !temReserva) problemas.push(`sonda estrutura ausente em ${JSON.stringify(caminhoSonda)} e sem reserva base64 no desk.log`);
  if (!/SUMMA_CASCA REAL desk\.estrutura \\"inicio locale=/.test(log)) problemas.push('desk.log sem a linha "SUMMA_CASCA REAL desk.estrutura \\"inicio locale=…\\"" do app');
  if (!/SUMMA_CASCA REAL desk\.estrutura \\"fim\\"/.test(log)) problemas.push('desk.log sem a linha "SUMMA_CASCA REAL desk.estrutura \\"fim\\"" do app');
  const appPath = caminhoDePorteDevolvidoPeloApp(casca);
  let runtimeDevolvido = '';
  if (!appPath.caminho) {
    problemas.push('caminho do runtime devolvido pelo app ausente em estado.json (free.sessions/workspaces.nativePath) e desk.log (livre.boot)');
  } else {
    try {
      exigirCaminhoIsoladoVirgem(appPath.caminho, {base, rotulo: `caminho devolvido pelo app (porte, ${appPath.fonte})`, ...opcoes});
      const derivado = runtimeDerivadoDoNativo(appPath.caminho);
      if (!derivado) {
        problemas.push(`caminho devolvido pelo app ${JSON.stringify(appPath.caminho)} sem /conversations/<arquivo>`);
      } else {
        runtimeDevolvido = exigirCaminhoIsoladoVirgem(derivado, {base, rotulo: `runtime devolvido pelo app (porte, ${appPath.fonte})`, ...opcoes});
        if (caminhoRealResolvido(runtimeDevolvido) !== caminhoRealResolvido(casca)) {
          problemas.push(`runtime devolvido pelo app=${JSON.stringify(runtimeDevolvido)}; esperado ${JSON.stringify(path.resolve(String(casca)))}`);
        }
      }
    } catch (erro) {
      problemas.push(`caminho devolvido pelo app recusado: ${erro instanceof Error ? erro.message : String(erro)}`);
    }
  }
  if (problemas.length) {
    throw new Error(`runtime virgem porte não confirmado pelo app: recebido ${problemas.join('; ')}; `
      + `esperado a sonda e as linhas desk.estrutura gravadas pelo app na base isolada ${JSON.stringify(path.resolve(casca))} com o caminho devolvido pelo app sob a base e fora das pastas de dados reais`);
  }
  return {ok: true, arquivoSonda: temSonda ? 'ggb-kept/sonda-estrutura.kept.json' : 'desk.log', reservaBase64: !temSonda, runtimeDevolvido, base: caminhoRealResolvido(base), fonteCaminhoApp: appPath.fonte};
}

/** Metadado do par virgem: válido só com a confirmação positiva dos dois lados. */
export function metadadoDoParVirgem(ladoFiel, ladoPorte) {
  const fiel = ladoFiel?.confirmacao ?? null;
  const porte = ladoPorte?.confirmacao ?? null;
  return {tipo: 'runtime-virgem', fiel, porte, valido: !!(fiel?.ok === true && porte?.ok === true)};
}

/** Abas de matéria real na barra atrás do Setup (a Livre e as ferramentas não
 *  contam); qualquer outra `role="tab"` em #course-tabs é matéria já criada. */
function materiasCriadasNoDespejo(todas) {
  const raiz = todas.find((l) => String(l?.attrs?.id || '') === 'course-tabs');
  if (!raiz) return [];
  const prefixo = String(raiz.caminho || '');
  if (!prefixo) return [];
  const criadas = [];
  for (const linha of todas) {
    const caminho = String(linha?.caminho || '');
    if (caminho !== prefixo && !caminho.startsWith(`${prefixo}>`)) continue;
    if (linha?.attrs?.role !== 'tab') continue;
    const id = String(linha?.attrs?.id || '');
    if (ABAS_FERRAMENTA.has(id)) continue;
    const texto = String(linha?.texto || '').trim();
    if (!texto || TEXTOS_SEM_MATERIA.has(texto)) continue;
    criadas.push(texto);
  }
  return criadas;
}

/** Validador próprio das telas `setup-virgem`/`setup-virgem-1100`, nos dois
 *  lados: reprova língua errada (locale e textos pt-BR do passo Boas-vindas),
 *  matéria já criada (aba de matéria em #course-tabs) e Setup ausente. */
export function validarSetupVirgem(linhas, contexto = {}, tela = 'setup-virgem') {
  const lista = Array.isArray(linhas) ? linhas : [];
  const todas = Array.isArray(contexto?.todas) ? contexto.todas : [];
  const lado = contexto?.lado ?? '?';
  const erro = (recebido, esperado) => new Error(`tela ${tela} (${lado}): recebido ${recebido}; esperado ${esperado}`);
  const locale = String(contexto?.locale ?? '');
  if (!locale.toLowerCase().startsWith('pt')) {
    throw erro(`locale ${JSON.stringify(locale || null)}`, 'idioma pt-BR da tela (locale pt*)');
  }
  const materias = materiasCriadasNoDespejo(todas);
  if (materias.length) {
    throw erro(`matéria já criada ${JSON.stringify(materias)} nas abas #course-tabs`,
      'nenhuma matéria no runtime virgem (só a aba Livre e as ferramentas)');
  }
  if (!lista.length) {
    throw erro('despejo sem linhas (Setup ausente)',
      `o Setup de primeira abertura em section#setup (aria-label ${JSON.stringify(ROTULO_SETUP)})`);
  }
  const raiz = lista.find((l) => String(l?.attrs?.id || '') === 'setup');
  if (!raiz || raiz.tag !== 'section') {
    throw erro(`tag=${JSON.stringify(raiz?.tag ?? null)} na raiz do escopo #setup (Setup ausente)`,
      `section#setup com aria-label ${JSON.stringify(ROTULO_SETUP)}`);
  }
  if (raiz.attrs?.['aria-label'] !== ROTULO_SETUP) {
    throw erro(`aria-label ${JSON.stringify(raiz.attrs?.['aria-label'] ?? null)} em #setup (Setup ausente ou idioma errado)`,
      `aria-label ${JSON.stringify(ROTULO_SETUP)} (Setup em pt-BR; idioma errado ou Setup ausente)`);
  }
  const textos = lista.map((l) => String(l?.texto ?? ''));
  for (const [alvo, descricao] of TEXTOS_PT_BR_COMUNS) {
    if (!textos.some((texto) => texto.includes(alvo))) {
      throw erro(`escopo sem o texto ${JSON.stringify(alvo)} (amostra: ${JSON.stringify(textos.filter(Boolean).slice(0, 6))})`,
        `${descricao} — Setup presente e em pt-BR (idioma errado ou tela trocada)`);
    }
  }
  const falaVisivel = textos.some((texto) => texto.includes(TEXTO_FALA_BOAS_VINDAS[0]));
  const cenaVisivel = lista.some((l) => {
    const caminho = String(l?.caminho || '');
    return caminho === CAMINHO_COLUNA_CENA || caminho.startsWith(`${CAMINHO_COLUNA_CENA}>`);
  });
  if (tela === 'setup-virgem-1100') {
    /* first-run.css:267-270: em @media (max-width:1100px) fora de data-step="tour",
       .setup-scene e .setup-speech ficam display:none nos dois lados (ausentes do despejo). */
    if (cenaVisivel || falaVisivel) {
      throw erro(`em 1100 px cenaVisivel=${cenaVisivel} falaVisivel=${falaVisivel}`,
        '.setup-scene e .setup-speech ocultas (display:none, first-run.css:267-270) nos dois lados');
    }
  } else if (!falaVisivel) {
    throw erro(`escopo sem o texto ${JSON.stringify(TEXTO_FALA_BOAS_VINDAS[0])} (amostra: ${JSON.stringify(textos.filter(Boolean).slice(0, 6))})`,
      `${TEXTO_FALA_BOAS_VINDAS[1]} — Setup presente e em pt-BR (idioma errado ou tela trocada)`);
  }
  return true;
}
