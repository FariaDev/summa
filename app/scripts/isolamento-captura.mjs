// @ts-check
/* Isolamento obrigatório de captura (incidente de 12/12, 05:55 BRT):
   um roteiro lançou a Summa 1.5.3 isolada SEM --user-data-dir; o
   Electron leu o userData real do Lucas, fotografou matéria real e
   salvou um export no vault real. Nunca mais: todo roteiro que lança
   a 1.5.3 (Electron) ou o porte Tauri passa por este módulo —
   --user-data-dir temporário explícito, HOME/TMPDIR temporários e,
   no porte, SUMMA_NATIVO_CASCA_DIR temporário (a pasta de dados que
   o porte já aceita; nada de env nova no Rust). HOME isolado sozinho
   NÃO basta: no Chromium/macOS o userData pode vir de outra fonte,
   então a flag é obrigatória mesmo com HOME+LEARNING_DESK_RUNTIME
   (defesa em profundidade). Antes da primeira captura, o roteiro
   confere com exigirMateriaSintetica que o DOM/log lido mostra a
   matéria SINTÉTICA semeada; sem o marcador, aborta. */

import {execFileSync, spawn} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, writeSync} from 'node:fs';
import {homedir, tmpdir} from 'node:os';
import path from 'node:path';

import {
  ErroEncerramentoCaptura, caminhoRealResolvido, caminhosDeDadosReais,
  encerrarCapturaIsoladaSincrono,
} from './encerrar-captura.mjs';

export {
  ErroEncerramentoCaptura, apagarArmazenamentoWebview,
  caminhoArmazenamentoWebview, caminhoRealResolvido, caminhosDeDadosReais,
  ehOpencodeServeDaBase, encerrarCapturaIsolada,
  encerrarCapturaIsoladaSincrono, encerrarOpencodeServeDaBase,
  encerrarOpencodeServeDaBaseSincrono, exigirSemServeSobrevivente,
  identificadorArmazenamentoWebview, pastaRuntimeDoConfigReal,
  servesSobreviventesDaBase,
  uuidDoIdentificador,
} from './encerrar-captura.mjs';

/**
 * @typedef {{base: string, userDataDir: string, homeIso: string,
 *            tmpDir: string, runtimeDir: string}} BaseIsolada
 */

/** Erro nomeado do isolamento (stderr do chamador, saída 1). */
export class ErroIsolamentoCaptura extends Error {
  /** @param {string} codigo @param {string} detalhe */
  constructor(codigo, detalhe) {
    super(`${codigo}: ${detalhe}`);
    this.codigo = codigo;
  }
}

/* Limpeza ao sair (fix-isolamento): toda base criada por
   criarBaseIsolada fica registrada com as raízes e as pastas da
   casca que o ambiente efetivamente usou (ambienteIsolado e os
   registrar* abaixo atualizam o conjunto); um único gancho de
   `exit` encerra os `opencode serve` da base e apaga o
   armazenamento webview DELA — no fim normal, no erro e no
   processo morto à força pelo próprio roteiro. Roteiro que
   prefere o controle explícito chama encerrarCapturaIsolada no
   finally (idem-potente com o gancho). */
/** @type {Map<object, {raizes: Set<string>, dirsCasca: Set<string>}>} */
const registrosDasBases = new Map();
let ganchoDeSaidaInstalado = false;

/**
 * O registro de limpeza da base (cria ao primeiro uso, com as
 * pastas do próprio objeto) e garante o gancho único de saída.
 * @param {BaseIsolada} iso
 * @returns {{raizes: Set<string>, dirsCasca: Set<string>}}
 */
function registroDaBase(iso) {
  let registro = registrosDasBases.get(iso);
  if (!registro) {
    registro = {raizes: new Set(), dirsCasca: new Set()};
    registrosDasBases.set(iso, registro);
    for (const dir of [iso.base, iso.homeIso, iso.userDataDir, iso.tmpDir]) {
      if (typeof dir === 'string' && dir !== '') registro.raizes.add(path.resolve(dir));
    }
    if (typeof iso.runtimeDir === 'string' && iso.runtimeDir !== '') {
      registro.dirsCasca.add(iso.runtimeDir);
    }
  }
  if (!ganchoDeSaidaInstalado) {
    ganchoDeSaidaInstalado = true;
    process.on('exit', () => {
      for (const registroBase of registrosDasBases.values()) {
        try {
          encerrarCapturaIsoladaSincrono(null, [...registroBase.dirsCasca],
            {raizes: [...registroBase.raizes]});
        } catch (erro) {
          /* Sobrevivente do serve da base NÃO é engolido: stderr com
             PID e base e código de saída diferente de zero. O resto
             da limpeza segue silencioso (a saída nunca falha por
             causa dela). */
          if (erro instanceof ErroEncerramentoCaptura
            && erro.codigo === 'ERRO_SERVE_SOBREVIVENTE') {
            try { writeSync(2, `${erro.message}\n`); } catch { /* sem stderr, vale o código */ }
            process.exitCode = 1;
          }
        }
      }
    });
  }
  return registro;
}

/**
 * Registra uma raiz extra da prova (o HOME próprio do roteiro
 * legado, fora da base do módulo) para o gancho de saída varrer
 * também ela atrás do banco do `opencode serve`.
 * @param {BaseIsolada} iso @param {string} raiz @returns {true}
 */
export function registrarRaizDaProva(iso, raiz) {
  if (!iso || typeof iso !== 'object' || typeof raiz !== 'string' || raiz.trim() === '') {
    throw new ErroIsolamentoCaptura('ERRO_USO',
      `raiz=${JSON.stringify(raiz)}; esperado caminho não vazio da raiz da prova, com a base de criarBaseIsolada`);
  }
  registroDaBase(iso).raizes.add(path.resolve(raiz));
  return true;
}

/**
 * Registra a pasta da casca efetiva do roteiro (a semente que ele
 * passa em SUMMA_NATIVO_CASCA_DIR por fora de ambienteIsolado)
 * para o gancho de saída apagar o armazenamento webview DELA.
 * @param {BaseIsolada} iso @param {string} dirCasca @returns {true}
 */
export function registrarDirCascaDaProva(iso, dirCasca) {
  if (!iso || typeof iso !== 'object' || typeof dirCasca !== 'string' || dirCasca.trim() === '') {
    throw new ErroIsolamentoCaptura('ERRO_USO',
      `dirCasca=${JSON.stringify(dirCasca)}; esperado caminho não vazio da pasta da casca da prova`);
  }
  registroDaBase(iso).dirsCasca.add(dirCasca);
  return true;
}

/**
 * Raiz do cache do projeto onde as bases isoladas moram: cache do
 * usuário no macOS; /tmp com prefixo claro nos outros sistemas.
 * @returns {string}
 */
function raizCacheIsolamento() {
  if (process.platform === 'darwin') {
    return path.join(homedir(), 'Library/Caches/summa-nativo');
  }
  return path.join(tmpdir(), 'summa-nativo-isolamento');
}

/**
 * Cria a base temporária própria do roteiro (user-data, HOME, TMPDIR
 * e runtime novos, via mkdtemp sob o cache do projeto) e devolve os
 * caminhos. Uso único por execução do roteiro: a mesma base serve às
 * reinicializações do mesmo roteiro, nunca a outro roteiro. Com
 * baseInformada (ex.: --base de capturar-153-cdp.mjs), usa essa pasta
 * em vez de criar uma nova — os subdiretórios são criados se faltarem.
 * @param {string} rotulo nome curto do roteiro (ex.: 'capturar-153-b11f10')
 * @param {string|null} [baseInformada]
 * @returns {BaseIsolada}
 */
export function criarBaseIsolada(rotulo, baseInformada = null) {
  if (typeof rotulo !== 'string' || rotulo.trim() === '') {
    throw new ErroIsolamentoCaptura('ERRO_USO',
      `rótulo=${JSON.stringify(rotulo)}; esperado texto curto não vazio (ex.: 'capturar-153-b11f10')`);
  }
  const rotuloSeguro = rotulo.trim().replace(/[^a-zA-Z0-9-]+/g, '-');
  /** @type {string} */
  let base;
  if (baseInformada) {
    base = path.resolve(baseInformada);
    /* Base informada é o lugar de onde o app lê/escreve: nas pastas
       de dados reais (incl. o runtimePath do config real), nem a
       base do módulo pode morar. */
    const proibidos = caminhosDeDadosReais({incluirRuntimeDoConfig: true})
      .map((caminho) => caminhoRealResolvido(caminho));
    const baseReal = caminhoRealResolvido(base);
    if (proibidos.some((proibido) => baseReal === proibido
      || baseReal.startsWith(proibido + path.sep))) {
      throw new ErroIsolamentoCaptura('ERRO_ISOLAMENTO',
        `base=${JSON.stringify(base)}; esperado base temporária fora das pastas de dados reais (Application Support/APPDATA/.config e o runtimePath do config real)`);
    }
  } else {
    const raiz = raizCacheIsolamento();
    mkdirSync(raiz, {recursive: true});
    base = mkdtempSync(path.join(raiz, `iso-${rotuloSeguro}-`));
  }
  const isolada = {
    base,
    userDataDir: path.join(base, 'user-data'),
    homeIso: path.join(base, 'home'),
    tmpDir: path.join(base, 'tmp'),
    runtimeDir: path.join(base, 'runtime'),
  };
  mkdirSync(isolada.userDataDir, {recursive: true});
  mkdirSync(isolada.homeIso, {recursive: true});
  mkdirSync(isolada.tmpDir, {recursive: true});
  mkdirSync(isolada.runtimeDir, {recursive: true});
  mkdirSync(path.join(base, 'xdg-data'), {recursive: true});
  mkdirSync(path.join(base, 'xdg-config'), {recursive: true});
  /* A base nasce registrada para a limpeza ao sair (acima). */
  registroDaBase(isolada);
  return isolada;
}

/**
 * Argumentos do Chromium para o spawn do Electron: o userData
 * temporário explícito. Sem isto o Electron pode ler o userData
 * real (incidente de 12/12) — dividir esta chamada em dois é o bug.
 * @param {BaseIsolada} iso @returns {string[]}
 */
export function argumentosElectronIsolados(iso) {
  if (!iso || typeof iso.userDataDir !== 'string' || iso.userDataDir === '') {
    throw new ErroIsolamentoCaptura('ERRO_ISOLAMENTO',
      `base isolada inválida: ${JSON.stringify(iso)}; esperado {userDataDir} de criarBaseIsolada`);
  }
  return [`--user-data-dir=${iso.userDataDir}`];
}

/**
 * Ambiente do filho isolado: HOME/TMPDIR temporários SEMPRE por cima
 * de `extra` (extra pode trazer LEARNING_DESK_RUNTIME,
 * SUMMA_NATIVO_CASCA_DIR e as demais envs do roteiro; nunca HOME),
 * ELECTRON_RUN_AS_NODE sempre fora (com ele o binário Electron roda
 * como Node puro) e, no porte, SUMMA_NATIVO_CASCA_DIR padrão na
 * pasta runtime temporária quando o roteiro não semeia a sua. No
 * Windows, APPDATA/LOCALAPPDATA/USERPROFILE também apontam para a
 * base. Função pura: não cria diretórios (criarBaseIsolada já criou).
 * @param {BaseIsolada} iso
 * @param {Record<string, string|undefined>} [extra]
 * @param {{plataforma?: string, semCascaDir?: boolean,
 *          ambienteBase?: Record<string, string|undefined>}} [opcoes]
 * @returns {Record<string, string>}
 */
export function ambienteIsolado(iso, extra = {}, opcoes = {}) {
  if (!iso || typeof iso.homeIso !== 'string' || iso.homeIso === ''
    || typeof iso.tmpDir !== 'string' || iso.tmpDir === ''
    || typeof iso.base !== 'string' || iso.base === '') {
    throw new ErroIsolamentoCaptura('ERRO_ISOLAMENTO',
      `base isolada inválida: ${JSON.stringify(iso)}; esperado {base, homeIso, tmpDir} de criarBaseIsolada`);
  }
  const plataforma = opcoes.plataforma ?? process.platform;
  const ambienteBase = opcoes.ambienteBase ?? process.env;
  /** @type {Record<string, string>} */
  const ambiente = {};
  for (const [chave, valor] of Object.entries(ambienteBase)) {
    /* O sinal do autoteste do Caderno é explícito de um caso só
       (boot-sem-regravar) e nunca é herdado do ambiente do processo: só
       entra por `extra` quando o harness o define de propósito. */
    if (valor !== undefined && chave !== 'ELECTRON_RUN_AS_NODE'
      && chave !== 'SUMMA_NATIVO_AUTOTESTE_CADERNO') ambiente[chave] = valor;
  }
  for (const [chave, valor] of Object.entries(extra)) {
    if (valor !== undefined) ambiente[chave] = valor;
  }
  ambiente.HOME = iso.homeIso;
  ambiente.TMPDIR = iso.tmpDir;
  ambiente.TEMP = iso.tmpDir;
  ambiente.TMP = iso.tmpDir;
  ambiente.XDG_DATA_HOME = path.join(iso.base, 'xdg-data');
  /* XDG_CONFIG_HOME herdado apontaria para o ~/.config real (config
     global do opencode que o porte lê): isolado como o HOME. */
  ambiente.XDG_CONFIG_HOME = path.join(iso.base, 'xdg-config');
  /* Teste/prova não sai para a rede: o porte pula a conferência ao vivo da
     lista Zen (`casca_zen_ao_vivo`, o `refreshLive` fiel) com este marcador
     (decisão do Duet 16/12 11:24). */
  ambiente.SUMMA_NATIVO_SEM_REDE = '1';
  /* Harness de janela/suíte lê stderr e `desk.log` (SUMMA_CASCA REAL etc.):
     o diagnóstico do porte só sai com SUMMA_NATIVO_DEBUG=1, então o
     ambiente isolado liga o debug por padrão; quem precisa do silêncio
     passa SUMMA_NATIVO_DEBUG:'0' no extra. */
  if (extra.SUMMA_NATIVO_DEBUG === undefined) ambiente.SUMMA_NATIVO_DEBUG = '1';
  if (!ambiente.SUMMA_NATIVO_CASCA_DIR) ambiente.SUMMA_NATIVO_CASCA_DIR = iso.runtimeDir;
  /* Sem casca de propósito (ex.: provar a migração da primeira
     abertura, que só roda sem SUMMA_NATIVO_CASCA_DIR). */
  if (opcoes.semCascaDir === true) delete ambiente.SUMMA_NATIVO_CASCA_DIR;
  /* Pacote GeoGebra compartilhado (só-leitura) no cache real: sem
     isto o HOME isolado esconde o pack que o porte descobre por
     `~/Library/Caches/.../ggb-pack-b4`. Quem já passa
     SUMMA_NATIVO_GGB_PACK no extra (fatias 14/janela) vence. */
  if (!ambiente.SUMMA_NATIVO_GGB_PACK) {
    const casaPai = typeof ambienteBase.HOME === 'string' && ambienteBase.HOME !== ''
      ? ambienteBase.HOME : homedir();
    const padrao = plataforma === 'darwin'
      ? path.join(casaPai, 'Library/Caches/summa-nativo/ggb-pack-b4')
      : path.join(casaPai, '.cache/summa-nativo/ggb-pack-b4');
    if (existsSync(path.join(padrao, 'pack.json'))) ambiente.SUMMA_NATIVO_GGB_PACK = padrao;
  }
  if (plataforma === 'win32') {
    ambiente.APPDATA = path.join(iso.base, 'roaming');
    ambiente.LOCALAPPDATA = path.join(iso.base, 'local');
    ambiente.USERPROFILE = iso.homeIso;
  }
  /* O ambiente efetivo é o que a limpeza ao sair varre: HOME/XDG
     finais (raízes do banco do serve) e a pasta da casca final
     (armazenamento webview a apagar), venham do padrão ou do extra. */
  const registro = registroDaBase(iso);
  for (const raiz of [ambiente.HOME, ambiente.XDG_DATA_HOME, ambiente.XDG_CONFIG_HOME, ambiente.USERPROFILE]) {
    if (typeof raiz === 'string' && raiz !== '') registro.raizes.add(path.resolve(raiz));
  }
  if (typeof ambiente.SUMMA_NATIVO_CASCA_DIR === 'string'
    && ambiente.SUMMA_NATIVO_CASCA_DIR !== '') {
    registro.dirsCasca.add(ambiente.SUMMA_NATIVO_CASCA_DIR);
  }
  return ambiente;
}

/**
 * Guarda dura anti-vazamento: o texto lido (DOM via CDP ou log do
 * processo) precisa mostrar o marcador da matéria SINTÉTICA semeada
 * pelo roteiro. Sem o marcador, algo real está na tela — erro fatal
 * ANTES de qualquer captura (incidente de 12/12, 05:55 BRT).
 * @param {string|null|undefined} textoDoDomOuLog @param {string} marcador
 * @returns {true}
 */
export function exigirMateriaSintetica(textoDoDomOuLog, marcador) {
  if (typeof marcador !== 'string' || marcador === '') {
    throw new ErroIsolamentoCaptura('ERRO_USO',
      `marcador=${JSON.stringify(marcador)}; esperado texto não vazio da matéria sintética semeada (ex.: nome do curso de teste)`);
  }
  const texto = typeof textoDoDomOuLog === 'string' ? textoDoDomOuLog : '';
  if (!texto.includes(marcador)) {
    throw new ErroIsolamentoCaptura('ERRO_ISOLAMENTO_MATERIA_REAL',
      `marcador sintético ${JSON.stringify(marcador)} ausente no texto lido (${texto.length} caracteres; início: ${JSON.stringify(texto.slice(0, 200))}); `
      + 'esperado o runtime sintético semeado pelo roteiro — abortando antes de qualquer captura '
      + '(se for matéria real na tela, apague a foto e investigue o isolamento)');
  }
  return true;
}

/** Arquivos da pasta semeada que a guarda do porte lê (os que os
 *  roteiros escrevem/copiam antes de lançar o binário). */
const ARQUIVOS_DA_SEMENTE = [
  'config.json', 'estado.json', 'desk.json', 'pending.json',
  'review.json', 'review-schedule.json',
];

/**
 * Guarda do porte (sem DOM legível pelo roteiro): lê os JSONs da
 * pasta semeada (config/estado/desk/pending/review) e exige o
 * marcador sintético neles, ANTES do spawn — se a pasta apontada
 * não é a semente do roteiro, aborta em vez de fotografar o que a
 * casca cair de mostrar. Casos virgem/setup (pasta vazia, sem
 * matéria) não chamam esta função; o isolamento deles é o env.
 * @param {string} dirRuntime @param {string} marcador @returns {true}
 */
export function conferirSementeSintetica(dirRuntime, marcador) {
  const partes = [];
  for (const nome of ARQUIVOS_DA_SEMENTE) {
    const caminho = path.join(dirRuntime, nome);
    if (existsSync(caminho)) partes.push(readFileSync(caminho, 'utf8'));
  }
  return exigirMateriaSintetica(partes.join('\n'), marcador);
}

/**
 * Os problemas de isolamento de um texto de roteiro, pela trava
 * anti-regressão (fix-isolamento): roteiro que lança o porte ou a
 * fiel tem de importar o módulo comum E criar a base por ele —
 * criarBaseIsolada é o ponto único que isola (base + ambiente) e
 * agenda a limpeza ao sair (armazenamento webview da base e
 * `opencode serve` dela). Lista vazia = aprovado. Pura: o teste
 * varre os arquivos reais e prova a reprovação num texto sintético
 * de roteiro novo sem o módulo.
 * @param {string|null|undefined} textoDoRoteiro
 * @returns {string[]}
 */
export function problemasDeIsolamentoDeRoteiro(textoDoRoteiro) {
  const texto = typeof textoDoRoteiro === 'string' ? textoDoRoteiro : '';
  /** @type {string[]} */
  const problemas = [];
  if (!/from\s+['"][^'"]*isolamento-captura\.mjs['"]/.test(texto)) {
    problemas.push('sem import do isolamento-captura.mjs');
  }
  if (!/criarBaseIsolada\s*\(/.test(texto)) {
    problemas.push('sem criarBaseIsolada( (isolamento e limpeza comuns)');
  }
  /* Lançamento por spawn-family cru mirando o app por fora da função
     comum que valida o ambiente em tempo de execução. Heurística
     simples (vale para o texto do roteiro); a varredura completa de
     todos os arquivos versionados é a guarda em
     tests/guardas-ci.test.mjs. */
  const lancamentoCru = [...texto.matchAll(/\b(?:spawn|spawnSync|exec|execFile|execFileSync|fork)\s*\(\s*([^\n,;]{0,160})/g)]
    .some((achado) => /(Electron|electron|BINARIO|BIN_ELECTRON|ELECTRON_BIN|\bBIN\b|binario|TauriDriver|tauri-driver|SUMMA_TESTE_BIN|summa-nativo-tauri)/.test(achado[1] ?? ''));
  if (lancamentoCru) {
    problemas.push('lançamento de app fora de lancarAppIsolado/executarAppIsoladoSincrono');
  }
  return problemas;
}

/**
 * @typedef {{casaReal?: string, plataforma?: string, appdata?: string,
 *            xdgConfig?: string, caminhosProibidos?: string[],
 *            incluirRuntimeDoConfig?: boolean,
 *            exigirCascaDir?: boolean,
 *            exigirUserDataDir?: boolean}} OpcoesValidarLancamento
 * @typedef {{env?: Record<string, string>,
 *            envExtra?: Record<string, string|undefined>,
 *            exigirUserDataDir?: boolean, exigirCascaDir?: boolean,
 *            plataforma?: string, casaReal?: string,
 *            caminhosProibidos?: string[], appdata?: string,
 *            xdgConfig?: string}} OpcoesLancarIsolado
 */

/**
 * O candidato está na pasta de dados real ou sob ela, já resolvido
 * por symlink (um atalho para o real também reprova).
 * @param {string} caminho @param {string[]} proibidosResolvidos @returns {boolean}
 */
function estaNosDadosReais(caminho, proibidosResolvidos) {
  const real = caminhoRealResolvido(caminho);
  return proibidosResolvidos.some((proibido) => real === proibido
    || real.startsWith(proibido + path.sep));
}

/**
 * O candidato está sob `raiz` (resolvidos por symlink dos dois lados).
 * @param {string} caminho @param {string} raiz @returns {boolean}
 */
function estaSobRaiz(caminho, raiz) {
  const alvo = caminhoRealResolvido(caminho);
  const base = caminhoRealResolvido(raiz);
  return alvo === base || alvo.startsWith(base + path.sep);
}

/**
 * Valida em tempo de execução o ambiente de UM lançamento do app
 * contra a base isolada: HOME/TMPDIR temporários, pasta da casca
 * temporária (é dela que sai o identificador do armazenamento
 * webview), nada de `ELECTRON_RUN_AS_NODE`, e nenhuma variável de
 * caminho apontando para as pastas de dados reais — Application
 * Support/Summa, Application Support/Mesa de Estudos, %APPDATA%
 * (Windows), ~/.config (Linux) e o `runtimePath` do config.json
 * real — nem chegando lá por symlink. Valor recebido e formato
 * esperado vão na mensagem. É a guarda que `lancarAppIsolado` chama;
 * chamá-la à mão também vale (o erro nomeado é o mesmo).
 * @param {BaseIsolada} iso
 * @param {Record<string, string|undefined>} ambiente
 * @param {string[]} [args]
 * @param {OpcoesValidarLancamento} [opcoes]
 * @returns {true}
 */
export function validarAmbienteDeLancamento(iso, ambiente, args = [], opcoes = {}) {
  if (!iso || typeof iso.base !== 'string' || iso.base === ''
    || typeof iso.homeIso !== 'string' || iso.homeIso === ''
    || typeof iso.tmpDir !== 'string' || iso.tmpDir === '') {
    throw new ErroIsolamentoCaptura('ERRO_ISOLAMENTO',
      `base isolada inválida: ${JSON.stringify(iso)}; esperado {base, homeIso, tmpDir} de criarBaseIsolada`);
  }
  if (!ambiente || typeof ambiente !== 'object') {
    throw new ErroIsolamentoCaptura('ERRO_USO',
      `ambiente=${JSON.stringify(ambiente)}; esperado objeto de ambiente de ambienteIsolado(iso, ...)`);
  }
  const plataforma = opcoes.plataforma ?? process.platform;
  const casaReal = opcoes.casaReal ?? homedir();
  const proibidos = (opcoes.caminhosProibidos
    ?? caminhosDeDadosReais({casaReal, plataforma, appdata: opcoes.appdata, xdgConfig: opcoes.xdgConfig,
      incluirRuntimeDoConfig: opcoes.incluirRuntimeDoConfig ?? true}))
    .map((caminho) => caminhoRealResolvido(caminho));
  /** @param {string} nome @param {unknown} valor @param {string} esperado */
  const recusar = (nome, valor, esperado) => {
    throw new ErroIsolamentoCaptura('ERRO_ISOLAMENTO',
      `${nome}=${JSON.stringify(valor)}; esperado ${esperado}`);
  };
  const registro = registroDaBase(iso);
  /** @param {string} valor */
  const registrado = (valor) => [...registro.raizes].some((raiz) => path.resolve(raiz) === path.resolve(valor));
  /** @param {string} valor */
  const sobABase = (valor) => estaSobRaiz(valor, iso.base);

  if ('ELECTRON_RUN_AS_NODE' in ambiente && ambiente.ELECTRON_RUN_AS_NODE !== undefined) {
    recusar('ELECTRON_RUN_AS_NODE', ambiente.ELECTRON_RUN_AS_NODE,
      'ausente do ambiente do lançamento (ambienteIsolado o remove)');
  }
  for (const nome of ['HOME', 'TMPDIR', 'TEMP', 'TMP', 'SUMMA_NATIVO_CASCA_DIR',
    'XDG_DATA_HOME', 'XDG_CONFIG_HOME', 'APPDATA', 'LOCALAPPDATA', 'USERPROFILE',
    'LEARNING_DESK_RUNTIME']) {
    const valor = ambiente[nome];
    if (typeof valor === 'string' && valor !== '' && estaNosDadosReais(valor, proibidos)) {
      recusar(nome, valor,
        `caminho temporário fora das pastas de dados reais (${proibidos.join(', ')})`);
    }
  }
  const casa = ambiente.HOME;
  if (typeof casa !== 'string' || casa === '') {
    recusar('HOME', casa, `HOME temporário da base isolada (ex.: ${iso.homeIso})`);
  }
  if (caminhoRealResolvido(/** @type {string} */ (casa)) === caminhoRealResolvido(casaReal)) {
    recusar('HOME', casa, 'HOME temporário da base isolada, nunca a casa real');
  }
  if (!(sobABase(/** @type {string} */ (casa)) || registrado(/** @type {string} */ (casa)))) {
    recusar('HOME', casa, `HOME sob a base isolada ${iso.base} (ou raiz registrada da prova)`);
  }
  const tmp = ambiente.TMPDIR;
  if (typeof tmp !== 'string' || tmp === '') {
    recusar('TMPDIR', tmp, `TMPDIR temporário da base isolada (ex.: ${iso.tmpDir})`);
  }
  if (path.resolve(/** @type {string} */ (tmp)) !== path.resolve(iso.tmpDir)
    && !sobABase(/** @type {string} */ (tmp))) {
    recusar('TMPDIR', tmp, `TMPDIR igual à pasta temporária da base (${iso.tmpDir}) ou sob ${iso.base}`);
  }
  for (const nome of ['TEMP', 'TMP']) {
    const valor = ambiente[nome];
    if (typeof valor === 'string' && valor !== '' && !sobABase(valor)) {
      recusar(nome, valor, `pasta temporária sob a base isolada ${iso.base}`);
    }
  }
  if (opcoes.exigirCascaDir !== false) {
    const casca = ambiente.SUMMA_NATIVO_CASCA_DIR;
    if (typeof casca !== 'string' || casca.trim() === '') {
      recusar('SUMMA_NATIVO_CASCA_DIR', casca,
        `pasta temporária da casca sob a base isolada ${iso.base} (o identificador do armazenamento webview sai dela)`);
    }
    const cacheDoProjeto = path.join(casaReal, 'Library', 'Caches', 'summa-nativo');
    const cascaRegistrada = [...registro.dirsCasca]
      .some((dir) => path.resolve(dir) === path.resolve(/** @type {string} */ (casca)));
    if (!(sobABase(/** @type {string} */ (casca)) || cascaRegistrada
      || estaSobRaiz(/** @type {string} */ (casca), tmpdir())
      || estaSobRaiz(/** @type {string} */ (casca), cacheDoProjeto))) {
      recusarPastaDaCasca(casca, iso, cacheDoProjeto);
    }
  }
  if (plataforma === 'win32') {
    for (const nome of ['APPDATA', 'LOCALAPPDATA', 'USERPROFILE']) {
      const valor = ambiente[nome];
      if (typeof valor === 'string' && valor !== ''
        && !(sobABase(valor) || registrado(valor))) {
        recusar(nome, valor, `caminho sob a base isolada ${iso.base} no Windows`);
      }
    }
  }
  const listaArgs = Array.isArray(args) ? args.map(String) : [];
  const achadoUserData = listaArgs.find((arg) => arg.startsWith('--user-data-dir='));
  const userData = achadoUserData?.slice('--user-data-dir='.length) ?? null;
  if (userData !== null && userData !== '' && estaNosDadosReais(userData, proibidos)) {
    recusar('--user-data-dir', userData,
      `userData temporário fora das pastas de dados reais (${proibidos.join(', ')})`);
  }
  if (userData !== null && userData !== ''
    && !(sobABase(userData) || estaSobRaiz(userData, tmpdir())
      || estaSobRaiz(userData, path.join(casaReal, 'Library', 'Caches', 'summa-nativo')))) {
    recusar('--user-data-dir', userData, `userData temporário sob a base isolada ${iso.base}`);
  }
  if (opcoes.exigirUserDataDir && (userData === null || userData === '')) {
    recusar('args', listaArgs,
      '--user-data-dir=<temporário> de argumentosElectronIsolados(iso) no lançamento do Electron');
  }
  return true;
}

/**
 * Recusa nomeada da pasta da casca fora dos lugares temporários
 * aceitos (mensagem com valor e formato esperado).
 * @param {string} casca @param {BaseIsolada} iso @param {string} cacheDoProjeto
 * @returns {never}
 */
function recusarPastaDaCasca(casca, iso, cacheDoProjeto) {
  throw new ErroIsolamentoCaptura('ERRO_ISOLAMENTO',
    `SUMMA_NATIVO_CASCA_DIR=${JSON.stringify(casca)}; esperado pasta temporária sob a base isolada ${iso.base}, na pasta temporária do sistema, no cache do projeto (${cacheDoProjeto}) ou registrada pela prova`);
}

/**
 * O comando/args têm cara de Electron (fiel ou cli.js dele)? Decide
 * se o lançamento exige `--user-data-dir` temporário explícito.
 * @param {string} comando @param {string[]} args @returns {boolean}
 */
function pareceLancamentoElectron(comando, args) {
  const texto = `${comando} ${args.join(' ')}`;
  return /Electron\.app|electron\.exe|electron\/cli\.js|(?:^|\/)electron(?:$|[\s/])|\/electron$/.test(texto);
}

/**
 * Monta o ambiente do lançamento: o `env` informado (validado
 * abaixo) ou o de `ambienteIsolado(iso, envExtra)`.
 * @param {BaseIsolada} iso @param {string} comando @param {string[]} args
 * @param {OpcoesLancarIsolado} opcoes
 * @returns {{ambiente: Record<string, string>, resto: Record<string, unknown>}}
 */
function ambienteDoLancamento(iso, comando, args, opcoes) {
  const {env, envExtra, exigirUserDataDir, exigirCascaDir, plataforma, casaReal,
    caminhosProibidos, appdata, xdgConfig, ...resto} = opcoes;
  const ambiente = env ?? ambienteIsolado(iso, envExtra ?? {});
  validarAmbienteDeLancamento(iso, ambiente, args, {
    plataforma, casaReal, caminhosProibidos, appdata, xdgConfig, exigirCascaDir,
    exigirUserDataDir: exigirUserDataDir ?? pareceLancamentoElectron(comando, args),
  });
  return {ambiente, resto};
}

/**
 * Função ÚNICA de lançamento do app (fiel, porte, driver WebDriver):
 * valida o ambiente isolado em tempo de execução e só então spawna.
 * Lançar por `spawn` cru é o que a guarda proíbe — o env errado
 * (userData real, HOME real, casca real) reprova aqui, antes do
 * processo nascer. `env` (já montado por ambienteIsolado) ou
 * `envExtra` (monta aqui); o resto das opções vai para o spawn.
 * @param {BaseIsolada} iso @param {string} comando @param {string[]} [args]
 * @param {OpcoesLancarIsolado & Record<string, unknown>} [opcoes]
 * @returns {import('node:child_process').ChildProcess}
 */
export function lancarAppIsolado(iso, comando, args = [], opcoes = {}) {
  if (typeof comando !== 'string' || comando === '') {
    throw new ErroIsolamentoCaptura('ERRO_USO',
      `comando=${JSON.stringify(comando)}; esperado caminho do binário do app (Electron, porte ou driver)`);
  }
  const {ambiente, resto} = ambienteDoLancamento(iso, comando, args, opcoes);
  return spawn(comando, args, {...resto, env: ambiente});
}

/**
 * A mesma função única, síncrona (harness do Electron via
 * execFileSync): valida e executa, devolvendo o stdout como o
 * `execFileSync` cru devolveria.
 * @param {BaseIsolada} iso @param {string} comando @param {string[]} [args]
 * @param {OpcoesLancarIsolado & Record<string, unknown>} [opcoes]
 * @returns {unknown}
 */
export function executarAppIsoladoSincrono(iso, comando, args = [], opcoes = {}) {
  if (typeof comando !== 'string' || comando === '') {
    throw new ErroIsolamentoCaptura('ERRO_USO',
      `comando=${JSON.stringify(comando)}; esperado caminho do binário do app (Electron, porte ou driver)`);
  }
  const {ambiente, resto} = ambienteDoLancamento(iso, comando, args, opcoes);
  return execFileSync(comando, args, {...resto, env: ambiente});
}
